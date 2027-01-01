import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,sourceInitialState} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {sourceObjects} from '../tools/object-assets.mjs';
import {worldRegion} from '../tools/world-source.mjs';
import {sewerRescue} from '../tools/encounter-catalog.mjs';
import {encounterEntryOriginal} from '../tools/encounter-entry-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {ariaSelection} from '../tools/aria-audit.mjs';

const {data}=await input();
const maps=makeMapAssets(data,{verify:false});
const g=maps.groups,room=sewerRescue(data);
const party=sourceInitialState(data);
party[8]=3;
const surface=worldRegion(data,party);

test('BDB9 pauses during the rescue, then rolls even at rate zero in the same room',()=>{
 const c=stateCpu(data),m=c.m;
 c.banks=[46,61,62,63];m[0x78]=3;m[0x48]=room.map;
 const id=256+room.map,p=g.properties[id],tiles=g.layout[g.selection[id][0]];
 m[0xf8]=data[0x73e10+id];m[0x44]=g.collision[p[0]>>5][2*tiles[3*32+11]];
 assert.deepEqual([room.map,m[0xf8],m[0x44]&192],[86,0,64]);
 m[0xf5]=61;m[0xf7]=2;m[0x6a]=29;
 for(const [event,roll] of [[room.event,61],[0,62]]){
  m[0x6c]=event;c.call(0xbdb9);
  assert.deepEqual([m[0xab],m[0xf5],m[0xf6],m[0xf7],m[0x6a]],[0,roll,0,2,29]);
 }
});

test('F7 91 selects eight goblins and D219 hides only their slots before the dialogue',()=>{
 const {event,index,formation,operand,resumeOffset}=room;
 const ops=decodeEvent(data,data.readUInt16LE(0x58610+2*event)).commands;
 assert.deepEqual([ops[index].op,operand,formation,room.background],[247,145,401,17]);
 const entry=encounterEntryOriginal(data,formation,0,party);
 assert.deepEqual(entry.counts,[8,0,0,0]);
 assert.deepEqual(entry.ids,[0,255,255,255]);
 const {part1,part2}=sourceObjects(data,maps,3,room.map,party.subarray(128,192),0);
 const c=stateCpu(data),m=c.m;
 m.set(part1,0x7000);m.set(part2,0x7100);m[0x6c]=event;m[0x78]=3;
 m[0x72]=resumeOffset-0x50010;m[0x73]=(resumeOffset-0x50010)>>8;
 assert.equal(ops[index+1].offset,resumeOffset);
 const slots=()=>Array.from({length:12},(_,i)=>m[0x7000+16*i]);
 assert.deepEqual(slots(),[30,31,32,33,...Array(8).fill(34)]);
 for(let slot=4;slot<12;slot++){
  c.banks=[60,61,62,63];c.call(0xd219);
  assert.equal(slots()[slot],0);
 }
 assert.deepEqual(slots(),[30,31,32,33,...Array(8).fill(0)]);
 assert.equal(0x50010+m[0x72]+256*m[0x73],ops[index+9].offset);
 assert.equal(ops[index+9].op,0xf8);
});

test('BC68 uses the canoe rate between Amur and the switch-42 swamp',()=>{
 const w=surface,c=stateCpu(data),m=c.m;
 const tile=(x,y)=>w.cells[y*256+x],flags=(x,y)=>w.collision[2*tile(x,y)];
 const code=(x,y)=>w.collision[2*tile(x,y)+1];
 assert.deepEqual([w.gates[code(171,182)],w.gates[code(184,207)]],[0,91]);
 assert.equal(flags(171,186)&w.travel[0][0],1);
 assert.equal(flags(171,186)&w.travel[2][0],0);
 assert.equal(flags(171,189)&w.travel[0][0],0);
 c.banks=[46,61,62,63];m[0x78]=3;m[0x48]=255;m[0x42]=2;
 m[0xf8]=w.travel[2][5];
 for(const y of [187,188]){
  m[0x44]=flags(171,y);m[0x27]=171-7;m[0x28]=y-1-7;
  assert.equal(m[0x44]&192,64);
  let encounters=0;
  for(let i=0;i<256;i++){
   m[0xf5]=i;m[0xf6]=m[0xf7]=0;
   c.call(0xbc68);
   assert.equal(m[0xf5],(i+1)&255);
   encounters+=m[0xf7];
  }
  assert.equal(encounters,w.travel[2][5]);
 }
 const trigger=code(185,212)&127,shod=Buffer.from(party);
 shod[37]|=4;
 assert.deepEqual([trigger,ariaSelection(data,party,'tile',trigger),ariaSelection(data,shod,'tile',trigger)],[15,35,0]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,segment,sourceInitialState} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {worldRegion} from '../tools/world-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {krakenRoom} from '../tools/encounter-catalog.mjs';
import {innDirections} from '../tools/kraken-audit.mjs';

const {data}=await input();
const {groups:g}=makeMapAssets(data,{verify:false});
const room=krakenRoom(data);
const script=decodeEvent(data,data.readUInt16LE(0x58610+2*room.event)).commands;
const props=id=>g.properties[256+id];
const layout=id=>g.layout[g.selection[256+id][0]];

test('BDB9 spends five zero-rate rolls before the direct F7 ambush',()=>{
 const c=stateCpu(data),m=c.m;
 c.banks=[46,61,62,63];m[0x78]=2;m[0x48]=room.map;
 m[0xf8]=data[0x73e10+256+room.map];m[0xf5]=253;m[0xf7]=17;
 const p=props(room.map),col=g.collision[p[0]>>5];
 assert.deepEqual([room.map,p[0]&31,p[1]&31,m[0xf8]],[218,6,21,0]);
 for(const [i,expected] of [254,255,0,255,254].entries()){
  m[0x44]=col[2*layout(room.map)[(20-i)*32+6]];
  assert.equal(m[0x44]&192,64);
  c.call(0xbdb9);
  assert.deepEqual([m[0xab],m[0xf5],m[0xf6],m[0xf7]],[0,expected,i>=2?160:0,17]);
 }
 const {index,resumeOffset,formation}=room;
 assert.deepEqual(script.slice(0,index).filter(s=>s.op>=192&&s.op<=195).map(s=>s.op),[194,194,195]);
 assert.deepEqual([script[index].op,script[index].operand,formation],[247,103,359]);
 assert.deepEqual(script[index+1],{offset:resumeOffset,op:248,operand:127});
});

test('D9 and DE replace the active page before F9 and FB select different Amur entrances',()=>{
 const c=stateCpu(data),m=c.m;
 c.banks=[58,59,62,63];m.set(sourceInitialState(data),0x6000);m[0x78]=m[0x6008]=2;
 c.call(0xb5ba);c.call(0xb5ef);
 assert.deepEqual([m[0x78],m[0x6008],m[0x6011]&128],[3,2,128]);
 assert.deepEqual([...m.subarray(0x6000,0x6004)],[1,169,184,3]);
 const active=m.slice(0x6000,0x6400);
 active[8]=m[0x78];active[17]&=127;
 const w=worldRegion(data,active);
 const exit=script.find(s=>s.op===249).operand,gate=script.find(s=>s.op===251).operand;
 const x=w.exits[exit],y=w.exits[64+exit],town=w.gates[w.collision[w.cells[y*256+x]*2+1]];
 assert.deepEqual([exit,gate,x,y,w.gates[gate],town],[24,29,171,182,80,0]);
 assert.deepEqual([props(town)[0]&31,props(town)[1]&31,props(79)[11]&63],[15,29,exit]);
});

test('D219 holds the direction through FE and E39E takes the last step into Amur',()=>{
 const c=stateCpu(data),m=c.m;
 c.banks=[58,59,62,63];m[0x78]=3;m[0x48]=80;
 m.set(layout(80),0x7400);m.set(props(80),0x780);c.call(0x918a);
 // B8A6 replaces the first tile of each kind when D6/D7 open the passage.
 const passage=script.findIndex(s=>s.op===214);
 assert.deepEqual(script.slice(passage,passage+2).map(s=>s.op),[214,215]);
 for(const tile of [91,92]){
  const index=layout(80).indexOf(tile);
  assert.ok(index>=0);m[0x7400+index]=tile+2;
 }
 m[0x6c]=room.event;
 let x=props(80)[0]&31,y=props(80)[1]&31;
 const moves=innDirections(data);
 assert.deepEqual(moves,[4,4,1,1,1,1,4,4,4,4,4]);
 for(const d of moves){
  if(d===4)y++;else x++;
  m[0x84]=x;m[0x85]=y;m[0x33]=m[0x20]=d;
  c.call(0xe39e);
  assert.equal(c.p&1,0);
  assert.equal(m[0xab],y===11?128:0);
 }
 assert.deepEqual([x,y,m[0x45],m[0x7f49]],[7,11,81,131]);
 segment(c,0xe2af,0xe2b9);
 assert.deepEqual([m[0x48],props(79)[0]&31,props(79)[1]&31],[79,4,18]);
});

test('Amur south gate exits to the restored world without popping the inn',()=>{
 const c=stateCpu(data),m=c.m;
 c.banks=[58,59,62,63];m[0x78]=3;m[0x48]=79;
 m.set(layout(79),0x7400);m.set(props(79),0x780);c.call(0x918a);
 let x=props(79)[0]&31,y=props(79)[1]&31;
 for(const d of 'DDRDDDRRRDDDRRRRRRDRDDDD'){
  if(d==='D')y++;else x++;
  m[0x84]=x;m[0x85]=y;m[0x33]=m[0x20]=d==='D'?4:1;
  c.call(0xe39e);
  assert.equal(c.p&1,0);
  assert.equal(m[0xab],y===31?192:0);
 }
 assert.deepEqual([x,y,m[0x45],m[0x78b]&63],[15,31,16,24]);
});

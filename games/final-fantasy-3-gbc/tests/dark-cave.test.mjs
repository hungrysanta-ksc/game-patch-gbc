import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,sourceInitialState,segment} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {worldDoors} from '../tools/story-field-source.mjs';
import {npcOriginal} from '../tools/dialogue-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {scriptState} from '../tools/story-field-audit.mjs';
import {darkBattles,pairedCatalog} from '../tools/encounter-catalog.mjs';
import {originalTreasure,treasureCatalog} from '../tools/treasure-source.mjs';
import {statusVideoOracle} from '../tools/battle-status-video.mjs';
import {terrainAssets} from '../tools/battle-terrain.mjs';

const {data}=await input(),{groups:g}=makeMapAssets(data,{verify:false});
const state=sourceInitialState(data);
state[8]=3;state[15]=0;state[32]|=192;
const script=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
const run=(s,ops)=>scriptState(data,{fieldWorld:3},s,ops);
function room(id,s=state){
 const c=stateCpu(data),m=c.m,i=id+256;
 m.set(s,0x6000);m[0x78]=3;m[0x48]=id;
 m.set(g.properties[i],0x780);m.set(g.layout[g.selection[i][0]],0x7400);
 for(const pc of [0x918a,0xb2fd]){c.banks=[58,59,62,63];c.call(pc);}
 c.banks=[58,59,62,63];return c;
}

test('C4FC and E803 select gates 20 and 13, with the original music and encounter rate',()=>{
 for(const [x,y,gate,map,col,row,rate,music] of [[35,108,20,49,13,30,0,18],[212,94,13,137,68,13,10,56]]){
  const c=stateCpu(data),m=c.m;
  c.banks=[58,59,62,63];m.set(state,0x6000);m[0x78]=3;
  m[0x42]=m[0x46]=0;m[0x27]=x-7;m[0x28]=y-6;
  c.call(0x8f43);m[0x2c]=y;m[0x30]=6;c.call(0xcc47);c.a=8;
  segment(c,0xc4fc,0xc4ef);
  assert.deepEqual([m[0x82],m[0x83],m[0x44]&192,m[0x45]],[x,y,128,gate]);
  m[0x28]--;segment(c,0xc1e4,0xc1c0);segment(c,0xc1c3,0xc1d9);
  c.a=0;c.call(0xe803);segment(c,0xe8a5,0xe8bb);c.call(0xe8ce);
  assert.deepEqual([m[0x78],m[0x48],m[0x29]+7,m[0x2a]+7,m[0xf8],m[0x7f43]],[3,map,col,row,rate,music]);
 }
});

test('E39E and E2AF connect the Dark Cave stair chain, including rooms with a shared layout',()=>{
 const rows=worldDoors(data,true);
 for(const [id,x,y,to] of [[137,27,28,139],[139,9,31,138],[138,0,16,140],[140,23,18,141],
  [140,3,18,142],[142,26,7,143],[143,13,30,144],[144,0,31,145],[145,31,23,146],[146,27,3,147]]){
  const c=room(id),m=c.m;m[0x84]=x;m[0x85]=y;m[0x33]=8;c.call(0xe39e);
  assert.equal(m[0xab],128,'entry '+id);segment(c,0xe2af,0xe2b9);
  assert.equal(m[0x48],to);assert.ok(rows.some(d=>d.join()===[3,id,x,y,to].join()));
 }
});

test('918A assigns thirteen unique rewards to the two caves and shares switches between rooms',()=>{
 const t=treasureCatalog(data),seen=new Map();
 for(let map=136;map<=147;map++){
  for(let i=t.offsets[map+256];i<t.offsets[map+257];i++){
   const id=t.ids[i],cell=t.cells[i],open=s=>originalTreasure(data,s,3,map,cell%32,cell>>5,g);
   const result=open(state);
   assert.equal(result.item,t.items[256+id]);
   assert.equal(open(result.state),null);
   if(seen.has(id))assert.equal(open(seen.get(id)),null);
   seen.set(id,result.state);
  }
 }
 assert.deepEqual([...seen.keys()],Array.from({length:13},(_,i)=>80+i));
});

test('F6 and F5 finish the swordsman scene, F7 resumes before the Fang and switch 37',()=>{
 const {event}=npcOriginal(data,3,52,state.subarray(32,64)),ops=script(event);
 assert.equal(event,11);
 const sword=run(state,ops);
 assert.equal(sword[160+6]&16,0);assert.ok(sword.subarray(192,224).includes(51));
 const [duel,fang]=darkBattles(data);
 assert.deepEqual([duel.formation,duel.background,fang.event,fang.index,fang.map,fang.npc,fang.monster,fang.formation,fang.background],
  [382,8,165,3,147,150,195,388,12]);
 const seq=script(fang.event),c=room(147,sword),m=c.m;
 assert.deepEqual([m[0x7000],m[0x7002],m[0x7003]],[150,3,19]);
 m[0x71]=seq[fang.index].operand;c.call(0xb70f);
 assert.deepEqual([m[0xab],m[0x44],256+m[0x6a]],[32,64,388]);
 const pending=run(sword,seq.slice(0,fang.index)),after=run(pending,seq.slice(fang.index+1));
 assert.ok(pending.subarray(192,224).includes(165));assert.equal(pending[36]&32,0);
 assert.ok(!after.subarray(192,224).includes(165));assert.ok(after.subarray(192,224).includes(161));
 assert.equal(after[36]&32,32);assert.equal(after[160+18]&64,0);assert.equal(room(147,after).m[0x7000],0);
});

test('8538 changes only group 143 terrain on entry to Falgabard cave',()=>{
 const catalog=pairedCatalog(data),row=catalog.maps.find(m=>m.world===3&&m.map===136);
 assert.deepEqual([row.group,row.background],[143,8]);
 const c=stateCpu(data);c.banks=[58,57,62,63];c.m[0x78]=3;c.m[0x48]=136;c.call(0x8538);
 assert.equal(c.m[0x6b],8);
 const view=terrain=>statusVideoOracle(data,{formation:60,counts:[2,0,0,0],terrain,back:false,partyStatus:[0,0,0,0]});
 const a=terrainAssets(view(8),true),b=terrainAssets(view(12),true);
 for(const k of ['map','attributes','bindings','luts','spans'])assert.deepEqual(a[k],b[k]);
 assert.ok(!a.source.equals(b.source));
});

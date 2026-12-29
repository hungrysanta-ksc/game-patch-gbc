import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {storyHeader,worldDoors} from '../tools/story-field-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {scriptState} from '../tools/story-field-audit.mjs';

const {data}=await input();
const commands=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
test('9319 king, Cid and EB16 item selector depend on separate switches',()=>{
 const c=stateCpu(data);
 function select(id,table=0x58210){
  const p=0x50010+data.readUInt16LE(table+id*2);
  const offer=table===0x58810;
  if(offer)assert.equal(data[p],192);
  c.m.set(data.subarray(p+Number(offer),p+64),0x7b00);
  c.call(0x9319);
  return c.m[0x6c];
 }
 for(let flags=0;flags<4;flags++){
  c.m[0x6023]=flags&1?128:0;
  c.m[0x6020]=flags&2?16:0;
  assert.equal(select(183),!(flags&1)?143:flags&2?3:2);
  assert.equal(select(192),flags&2?1:2);
  assert.equal(select(156-0x98,0x58810),flags&2?14:180);
 }
 const run=(id,state)=>scriptState(data,{fieldWorld:0},state,commands(id));
 const king=run(143,Buffer.alloc(1024));
 assert.equal(king[192],156);
 assert.equal(king[224],1);
 assert.equal(king[35],128);
 const cid=run(180,king);
 assert.equal(cid[192],0);
 assert.equal(cid[224],0);
 assert.equal(cid[32],16);
 assert.equal(cid[35],128);
});
test('C2B7 allows Enterprise takeoff only between refit and loss',()=>{
 for(const bits of [0,16,32,48]){
  const c=stateCpu(data),m=c.m;
  m[0x42]=m[0x46]=3;m[0x6020]=bits;
  c.pc=0xc2b7;
  for(let i=0;i<60&&![0xc2cf,0xc370].includes(c.pc);i++)c.step();
  const lift=bits===16;
  assert.deepEqual([c.pc,m[0x42],m[0x46],m[0x7f49]],lift?[0xc370,4,4,170]:[0xc2cf,3,3,0]);
 }
});
test('E2AF room index preserves every door in both worlds',()=>{
 const header=storyHeader(data,true,true);
 const rows=name=>[...header.split(name+'[][')[1].split(';')[0].matchAll(/\{([\d,]+)\}/g)].map(m=>m[1].split(',').map(Number));
 const doors=rows('story_doors'),maps=rows('story_maps');
 for(const list of [doors,maps])assert.deepEqual(list,[...list].sort(([w,a],[v,b])=>w-v||a-b));
 assert.deepEqual(doors,worldDoors(data,true).sort(([w,a],[v,b])=>w-v||a-b));
 assert.equal(data[0x810+10],78);
 for(const [from,x,y,to] of [[78,15,27,83],[83,5,18,82],[82,5,1,81]]){
  assert.ok(doors.some(row=>row.join()===[0,from,x,y,to].join()));
  assert.ok(maps.some(([w,m])=>!w&&m===to));
 }
});

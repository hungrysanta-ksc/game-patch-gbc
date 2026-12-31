import test from 'node:test';
import assert from 'node:assert/strict';
import {argusSelection} from '../tools/argus-audit.mjs';
import {input} from '../tools/source.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {storyHeader,worldDoors} from '../tools/story-field-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {scriptState} from '../tools/story-field-audit.mjs';

const {data}=await input();
const commands=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
test('9319 king, Cid and EB16 item selector depend on separate switches',()=>{
 for(let flags=0;flags<4;flags++){
  const state=Buffer.alloc(1024);
  state[35]=flags&1?128:0;
  state[32]=flags&2?16:0;
  assert.equal(argusSelection(data,state,183),!(flags&1)?143:flags&2?3:2);
  assert.equal(argusSelection(data,state,192),flags&2?1:2);
  assert.equal(argusSelection(data,state,156,true),flags&2?14:180);
 }
});
test('Argus F6/E7 apply to the actual inventory slot before text, F2 waits until both fanfares end',()=>{
 const king=commands(143),cid=commands(180),apply=(state,ops)=>scriptState(data,{fieldWorld:0},state,ops);
 assert.deepEqual(king.slice(0,2).map(c=>c.op),[0xf6,0xf0]);
 assert.deepEqual(cid.slice(0,2).map(c=>c.op),[0xe7,0xf1]);
 for(const script of [king,cid])
  assert.deepEqual(script.slice(-5).map(c=>[c.op,c.operand]),[[248,23],[252,192],[248,126],[242,script===king?31:4],[255,undefined]]);
 for(const slot of [0,9,31]){
  const bag=Buffer.alloc(1024);
  bag.fill(166,192,192+slot);bag.fill(5,224,224+slot);
  const received=Buffer.from(bag);
  received[192+slot]=156;received[224+slot]=1;
  assert.deepEqual(apply(bag,king.slice(0,-2)),received);
  received[35]=128;
  assert.deepEqual(apply(bag,king),received);
  bag[35]=128;
  assert.deepEqual(apply(received,cid.slice(0,-2)),bag);
  bag[32]=16;
  assert.deepEqual(apply(received,cid),bag);
 }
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

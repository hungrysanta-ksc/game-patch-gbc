import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {sourceInitialState} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {scriptState} from '../tools/story-field-audit.mjs';
import {summitTrace,summitTrigger} from '../tools/tower-mirror-source.mjs';

const {data}=await input(),{groups:g}=makeMapAssets(data,{verify:false});
const pointer=id=>data.readUInt16LE(0x58610+2*id);
function party(){
 // The fourth cut back to 203 is followed by FA 00. B17C needs the
 // four old men in Amur, activated by the original earlier events.
 const state=sourceInitialState(data);state[8]=3;
 return scriptState(data,{fieldWorld:3},state,[152,82].flatMap(id=>decodeEvent(data,pointer(id)).commands));
}
test('E39E dispatches 95 only at the center of the summit without checking the two spent keys',()=>{
 for(const switch70 of [false,true])for(const keys of [false,true]){
  const s=party();
  if(switch70)s[40]|=64;else s[40]&=191;
  if(keys){s.set([163,157],192);s.set([1,1],224);}
  for(const [map,x,y,event] of [[203,9,7,95],[203,8,7,0],[203,10,7,0],[204,7,7,switch70?96:0]]){
   const {m}=summitTrigger(data,g,s,map,x,y);
   assert.equal(m[0x6c],+!!event);
   if(event)assert.equal(m[0x72]+m[0x73]*256,pointer(event));
  }
 }
});
test('D219 keeps one owner through five FD returns, including room zero, and exits at the next event boundary',()=>{
 const s=party(),before=Buffer.from(s);
 assert.equal(s[163],60);
 const {rooms,pages,pc,actors}=summitTrace(data,g,s);
 assert.deepEqual(rooms,[83,203,154,203,155,203,26,203,0,203,204]);
 assert.deepEqual(pages.map(p=>p.id),[68,69,70,71,72,73,74,75,76,149,77,78]);
 assert.deepEqual(pages.filter(p=>p.hidden).map(p=>p.map),[83,154,155,155,26,0,0]);
 const cast=id=>pages.find(p=>p.id===id).actors.map(a=>a[1]);
 assert.deepEqual(cast(68),[162]);
 assert.deepEqual(cast(69),[161,161,161,161,161,162]);
 assert.deepEqual(cast(149).slice(-4),[26,27,28,29]);
 assert.deepEqual(cast(77),[162,163,165,166,167,168]);
 assert.deepEqual(cast(78),[163,165,166,167,168]);
 // B2FD normally leaves these slots dormant. The five explicit
 // ...8 commands in D219 summon them without changing the NPC bits.
 assert.deepEqual([s[180]&0xe8,s[181]&1],[0,0]);
 const active=Buffer.from(s);active[180]|=0xe8;active[181]|=1;
 assert.deepEqual(summitTrace(data,g,active).pages.at(-1).actors,pages.at(-1).actors);
 assert.equal(pc,pointer(96)-0x8000);
 assert.deepEqual(actors,[[0,175,7,10,175]]);
 assert.deepEqual(s,before);
});
test('E8CE resolves both conditional room songs independently of explicit F8 requests and D1 flashes',()=>{
 for(const flags of [0,1,2,3]){
  const s=party();
  s[37]=(s[37]&247)|((flags&1)<<3);
  s[40]=(s[40]&191)|((flags&2)<<5);
  const {audio}=summitTrace(data,g,s);
  const byOp=op=>audio.filter(([o])=>o===op).map(([,arg])=>arg);
  assert.deepEqual(byOp(2),[61,5,5,31,31,36,36,flags&1?5:46,5,6,6,37,...(flags&2?[]:[37])]);
  assert.equal(byOp(7).filter(x=>x===89).length,14);
  assert.deepEqual(byOp(7).filter(x=>x!==89),[19,20,19,20,19,20,19,20,19,20,92,19]);
 }
});

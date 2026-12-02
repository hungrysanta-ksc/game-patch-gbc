import test from 'node:test';import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {guardConfusedReference} from '../tools/guard-confused-source.mjs';
import {initializedBattle} from '../tools/battle-transition-source.mjs';
import {partyOamInput} from '../tools/battle-party-oam-source.mjs';
import {entryState} from '../tools/battle-entry-source.mjs';

test('ABF7 guard keeps all 32 shape waits and AC3A restore; no stop-SFX request',async()=>{
 const {data}=await input();for(const back of [false,true])for(let actor=0;actor<4;actor++)for(const form of [0,1,2,4]){
  const {m}=initializedBattle(data,{formation:3,rows:[0,1,0,1],terrain:0,back});m.call(0xb469);m.call(0xb304);
  const party=partyOamInput(m.c),motion=entryState(m.c),animation=Buffer.alloc(109);animation[90]=actor;motion[5+actor]=form;
  const r=guardConfusedReference(data,{owner:21,party,motion,jobs:Buffer.from([0,1,2,3]),animation,weapons:Buffer.from([30,0])});
  assert.equal(r.frames.length,33);assert.deepEqual(r.sounds,[160]);assert.deepEqual(r.frames.at(-1).party.subarray(0,12),party.subarray(0,12));
  for(let i=0;i<32;i++){assert.equal(r.frames[i].party[8+actor],(form&5)?14:8);assert.equal(r.frames[i].raw[25],73+(i>>3));}
 }
});
test('A0C0 confused party attack flips movement/weapon and suppresses only impact repeats',async()=>{
 const {data}=await input();for(const back of [false,true])for(let actor=0;actor<4;actor++)for(const weapon of [30,6,70]){
  const {m}=initializedBattle(data,{formation:3,rows:[0,1,0,1],terrain:0,back});m.call(0xb469);m.call(0xb304);
  const party=partyOamInput(m.c),motion=entryState(m.c),animation=Buffer.alloc(109);party[actor]=176;party[8+actor]=130;motion[5+actor]=8;animation[90]=actor;animation[91]=(actor+1)%4;animation[100]=1;
  const r=guardConfusedReference(data,{owner:18,party,motion,jobs:Buffer.from([0,1,2,3]),animation,weapons:Buffer.from([weapon,0])});
  assert.equal(r.frames.length,weapon===70?34:26);assert.equal(r.frames[0].party[actor],178);assert.equal(r.frames.at(-1).party[actor],176);
  assert.deepEqual(r.sounds,weapon===70?[139]:[182,255]);
  const body=r.frames.filter(f=>f.body);assert.equal(body.length,weapon===70?16:8);for(const f of body){assert.ok(f.party[8+actor]&128);assert.ok(f.raw.subarray(40).every(v=>v===240));}
 }
});

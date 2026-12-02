import test from 'node:test';import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {commandCase,sourceCommand} from '../tools/battle-command-source.mjs';
import {fightSeed} from '../tools/battle-fight-source.mjs';
import {R} from '../tools/battle-result-source.mjs';
test('execution-time stone/death cancels a queued spell before MP, RNG and status recovery',async()=>{
 const {data}=await input();for(const actor of [0,3,128,135])for(const status of [64,128,192]){
  const row=commandCase(fightSeed({actor}),218),p=row.s[R.actor]*64;row.s[p+44]|=16;row.s[p+1]=status;row.s[p+2]=136;row.s[p+9]=5;
  const r=sourceCommand(data,row);assert.equal(r.ok,1);assert.equal(r.call[0],0);assert.equal(r.call[1],255);assert.equal(r.s[p+46],0);assert.equal(r.s[p+44]&24,0);assert.equal(r.s[p+9],5);assert.equal(r.s[p+2],136);assert.deepEqual([...r.counters],row.counters);
 }
});
test('sleep/paralysis overrides magic and target tuple, and keeps MP and damage buffers',async()=>{
 const {data}=await input();for(const actor of [0,3,128,135]){
  const row=commandCase(fightSeed({actor}),218),a=row.s[R.actor],p=a*64;row.s[p+44]|=16;row.s[p+2]=136;row.s[p+9]=5;row.s[p+(a<4?43:0)]=205;row.s[p+47]=0;
  const r=sourceCommand(data,row);assert.equal(r.call[0],1);assert.equal(r.call[6],84);assert.equal(r.call[2],255);assert.equal(r.s[p+2],0);assert.equal(r.s[p+9],5);assert.equal(r.s[p+47],128>>(a<4?a:a-4));assert.equal(r.s[p+48],a<4?0:128);assert.deepEqual([...r.f.subarray(169,173)],[255,255,255,255]);
 }
});
test('recovery preserves caller script and low status bits; success can decrement without curing',async()=>{
 const {data}=await input();for(const script of [0,1,2,3,4,5]){
  const row=commandCase();row.s[2]=0x57;row.s[43]=205;row.s[R.script]=script;const r=sourceCommand(data,row);
  assert.equal(r.s[2],0x4f);assert.equal(r.s[R.actorStatus+1],0x4f);assert.equal(r.call[6],95);assert.equal(r.s[R.script],script);
 }
});
test('8-bit recovery threshold wraps, and a zero action remains a distinct source no-effect result',async()=>{
 const {data}=await input(),row=commandCase();row.s[2]=136;row.s[43]=206;const r=sourceCommand(data,row);assert.equal(r.s[2],136);assert.equal(r.call[6],94);
 const zero=commandCase(fightSeed(),0);zero.s[47]=0;const z=sourceCommand(data,zero);assert.equal(z.ok,1);assert.equal(z.call[0],0);assert.equal(z.call[10],1);assert.deepEqual([...z.counters],zero.counters);assert.equal(z.s[47],128);assert.equal(z.s[48],0);
});

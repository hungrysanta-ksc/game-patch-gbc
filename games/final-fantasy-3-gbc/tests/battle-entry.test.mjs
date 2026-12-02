import test from 'node:test';import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';import {entryAssets,entryReference} from '../tools/battle-entry-source.mjs';
import {menuMotionReference} from '../tools/battle-menu-motion.mjs';
import {tailReference} from '../tools/battle-entry-tail-source.mjs';
test('original menu forward/back waits preserve every normal, mini and toad step in either row and facing',async()=>{
 const {data}=await input(),base=tailReference(data).terminal.state;
 for(const back of [false,true])for(const row of [0,1])for(const status of [0,1,4])for(let actor=0;actor<4;actor++){
  const seed=Buffer.from(base.subarray(0,39)),second=Buffer.alloc(4),party=Buffer.alloc(26);party[25]=1;seed[0]=back?136:0;
  seed.fill(0,1,13);seed[1+actor]=row;seed[5+actor]=status;seed.fill(208,13,17);seed.fill(208,21,25);seed[13+actor]=seed[21+actor]=208+row*16;
  const start=Buffer.from(seed),forward=menuMotionReference(data,seed,second,party,actor,false),n=(row?32:16)/(status===1?1:2)+1;
  assert.equal(forward.length,n);assert.equal(forward.at(-1).motion[13+actor],192);
  forward.at(-1).motion.copy(seed,0);const retreat=menuMotionReference(data,seed,second,party,actor,true);assert.equal(retreat.length,n);
  assert.deepEqual(retreat.at(-1).motion.subarray(13,25),start.subarray(13,25));
  for(const f of [...forward,...retreat])for(let i=0;i<4;i++)if(i!==actor)assert.equal(f.motion[13+i],start[13+i]);
 }
});
test('entry writes only four resident terrain tiles per fade wait, never monster CHR',async()=>{
 const {data}=await input(),assets=entryAssets(data),mask=assets.tables.find(t=>t.name==='masks').bytes;
 for(const back of [false,true]){
  const r=entryReference(data,{back});assert.equal(r.frames.length,30);
  const ranges=r.frames.flatMap(f=>f.ranges),chr=ranges.filter(r=>r.begin<0x2000);
  assert.equal(chr.reduce((n,r)=>n+r.writes,0),1792);assert.ok(chr.every(r=>r.begin>=0x600&&r.end<=0x700&&r.writes===64&&r.writer===0xadfb));
  assert.ok(!ranges.some(r=>r.begin>=0x2000&&r.begin<0x3f00));
  for(const f of r.frames.filter(f=>f.upload))assert.deepEqual(f.upload,Buffer.from(r.terrain.subarray(f.state[37]*64,f.state[37]*64+64)).map((v,i)=>v&mask[f.state[36]*8+(i&7)]));
  assert.equal(r.tail[35],4);assert.equal(r.tail[34],29);
 }
});
test('mini keeps its longer original movement; dead/stone do not walk; toad keeps Y motion',async()=>{
 const {data}=await input();
 for(const back of [false,true]){
  const r=entryReference(data,{back,rows:[0,0,0,0],normalized:[1,128,64,4]});
  assert.equal(r.frames.length,back?30:33); // F0 -> D0 is 32 one-pixel steps.
  for(const f of r.frames){assert.equal(f.state[14],f.state[22]);assert.equal(f.state[15],f.state[23]);assert.equal(f.state[26],0);assert.equal(f.state[27],0);}
  assert.ok(new Set(r.frames.map(f=>f.state[20])).size>1);
 }
});
test('entry tables retain source provenance and remain independent of fixture frames',async()=>{
 const {data}=await input(),a=entryAssets(data);assert.equal(a.tables.reduce((n,t)=>n+t.size,0),92);
 for(const t of a.tables){assert.ok(t.consumer&&t.asmRef&&t.sha256.length===64);assert.deepEqual(t.bytes,data.subarray(t.begin,t.begin+t.size));}
});

import test from 'node:test';import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';import {entryAssets,entryReference,entryState} from '../tools/battle-entry-source.mjs';
import {menuMotionReference,fleeReference,auditFlee} from '../tools/battle-menu-motion.mjs';
import {initializedBattle} from '../tools/battle-transition-source.mjs';
import {partyOamInput,v6PartyOam} from '../tools/battle-party-oam-source.mjs';
import {tailReference} from '../tools/battle-entry-tail-source.mjs';
test('formation 35 escape turns living actors, retains stone/death and walks each form to its own edge',async()=>{
 const {data}=await input();
 for(const back of [false,true])for(const small of [false,true]){
  const partyStatus=small?[8,32,128,64]:[0,0,0,0],published=[];
  let active=false;
  const {m}=initializedBattle(data,{formation:35,back,terrain:0,rows:[0,1,0,1],partyStatus,capture(row,c){
   if(active&&row.reason==='before-NMI-wait')published.push(v6PartyOam(c.m.subarray(0x2a0,0x300),back));
  }});
  m.call(0xb469);
  const party=partyOamInput(m.c),seed=Buffer.concat([entryState(m.c),Buffer.alloc(4)]);
  // Replay the complete action dispatcher from its public inputs and
  // independently continue from the private NES battle RAM at AF24.
  const {frames,sounds,hash}=fleeReference(data,seed,party);
  active=true;m.begin();m.call(0xaf24);m.finish();
  assert.deepEqual(frames.map(f=>f.native),published);
  assert.deepEqual(sounds,[[32,0xb3]]);assert.equal(frames.length,small?64:48);
  for(let t=0;t<32;t++)for(let i=0;i<4;i++)
   assert.equal(frames[t].motion[25+i],party[8+i]|(t>i*8&&!(seed[5+i]&192)?128:0));
  for(let t=32;t<frames.length;t++)for(let i=0;i<4;i++){
   const speed=seed[5+i]&192?0:seed[5+i]&1?1:2;
   const x=Math.min(240,party[i]+speed*(t-31));
   assert.equal(frames[t].motion[13+i],back?240-x:x);
   if(!speed)assert.deepEqual(frames[t].native.subarray(i*24,i*24+24),frames[0].native.subarray(i*24,i*24+24));
   if(x===240)assert.equal(frames[t].motion[25+i],0);
  }
  if(small)assert.ok(new Set(frames.slice(32).map(f=>f.motion[18])).size>1);
  assert.deepEqual(fleeReference(data,seed,party,6,0),{frames:[],sounds:[],hash:0});
  const line='world-flee:1:35:6:'+frames.length+':80:3:8:1:'+hash+':0:'+seed.toString('hex')+':'+party.toString('hex')+'\nworld-flee-count:1';
  assert.equal(auditFlee(data,line)[0].back,back);
  assert.throws(()=>auditFlee(data,line.replace(':'+hash+':',':0:')),/Original escape/);
 }
});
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

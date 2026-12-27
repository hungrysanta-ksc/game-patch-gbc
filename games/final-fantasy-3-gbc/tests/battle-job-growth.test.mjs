import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {input,ROOT} from '../tools/source.mjs';
import {stateAssets} from '../tools/state-source.mjs';
import {livePartyAssets,livePartyOriginal} from '../tools/live-party-source.mjs';
import {scriptReference,scriptSeed} from '../tools/battle-script-source.mjs';
import {victoryHeader,victoryReference} from '../tools/battle-victory-source.mjs';

const {data}=await input();
const modifiers=livePartyAssets(data).live_party_modifiers;

// Original A400/A482 and AA16 initialize +35h once per actor. Change
// starting jobs so each one is observed at every physical party offset.
function party(first){
 const state=Buffer.alloc(1024);
 for(let i=0;i<4;i++){
  const c=256+i*64;
  state[c]=(first+i)%22;
  state[c+12]=state[c+14]=30;
  state[c+16]=i+1;
  state[c+20]=10;
  state[512+i*64+15]=i&1;
 }
 return livePartyOriginal(data,state);
}
test('31/A435 keeps the job multiplier through equipment refresh and separate from attacker flags',()=>{
 for(let j=0;j<22;j++){
  const {records,state}=party(j);
  for(let b=0;b<256;b+=64){
   const c=256+b,at=state[c]*5;
   assert.deepEqual(records.subarray(b+40,b+44),modifiers.subarray(at,at+4));
   assert.equal(records[b+53],modifiers[at+4]);
   assert.equal(records[b+44],b/64);
   assert.equal(records[b+15],state[c+16]);
  }
 }
});

test('BD9B..BF70 orders skill then level per eligible actor, with independent A waits',()=>{
 const {state,records}=party(0),uses=Buffer.alloc(16);
 for(let b=0;b<256;b+=64){
  state[256+b+17]=99;
  uses[b/16]=1;
 }
 records[1]=2;records[65]=64;records[129]=128;records[193]=8;
 records[194]=0x90; // sleep/mini do not block settlement
 const r=victoryReference(data,{state,records,uses,counts:[1,0,0,0],ids:[210,0,0,0],rng:Buffer.alloc(259,255)});
 assert.deepEqual(r.messages.map(([m,a])=>[m,a]),[[45,255],[46,255],[64,255],[34,0],[32,0],[34,3],[32,3]]);
 for(const i of [1,2])assert.deepEqual(r.state.subarray(256+i*64,320+i*64),state.subarray(256+i*64,320+i*64));
 for(const [id,actor] of r.messages.slice(3))for(const speed of [0,4,7]){
  const seed=scriptSeed(4,{speed,effect:2,result:64,names:[actor,255,255,255],messages:[id]});
  const events=scriptReference(data,seed).map(e=>[e.state[23],e.state[24]]);
  assert.deepEqual(events,[[1,5],[1,9],[3,9],...Array(8*(8-speed)).fill([2,10]),[1,4],[1,0],[5,255]]);
 }
});

function* cases(){
 for(let j=0;j<22;j++){
  const {state,records}=party(j);
  for(let slot=0;slot<4;slot++)for(const mode of ['below','exact','excess','carry','last','cap','blocked','level']){
   const s=Buffer.from(state),r=Buffer.from(records),uses=Buffer.alloc(16);
   for(let i=0;i<4;i++){
    const b=i*64,c=256+b,cmd=(slot+i)&3;
    const gain=((r[b+53]>>(6-2*cmd))&3)*4;
    s[c+16]=mode==='last'?97:mode==='cap'?98:i+2;
    s[c+17]=mode==='exact'&&gain?100-gain:mode==='below'?99-gain:99;
    uses[i*4+cmd]=mode==='excess'?22:1;
    if(mode==='carry')uses.fill(255,i*4,i*4+4);
    if(mode==='blocked')r[b+1]=[128,64,192,2][(slot+i)&3];
    if(mode==='level'){r[b+1]=[2,8,16,32][i];r[b+2]=[0x90,0x48,0x20,1][i];}
   }
   const result=mode==='level'?1:0;
   yield {state:s,records:r,uses,ids:Buffer.from([210,0,0,0]),counts:Buffer.from([result,0,0,0]),rng:Buffer.alloc(259,255),j,slot,mode};
  }
 }
}

if(process.env.FF3_HOST_CC)test('BB49 vs native settlement for 22 jobs, four slots, 16-bit carries, threshold and rank cap',async t=>{
 const inputChunks=[],answers=[];
 for(const v of cases()){
  const {state,records,uses,counts,ids,rng,j,slot,mode}=v;
  const r=victoryReference(data,v);
  for(let b=0;b<256;b+=64){
   const c=256+b,old=state[c+16];
   if(records[b+1]&192){
    assert.deepEqual(r.state.subarray(c,c+64),state.subarray(c,c+64));continue;
   }
   const flags=records[b+53];
   let xp=state[c+17];
   for(let k=0;k<4;k++)xp+=uses[b/16+k]*4*((flags>>(6-2*k))&3);
   assert.equal(r.state[c+17],xp>=100?0:xp);
   assert.equal(r.state[c+16],Math.min(98,old+(xp>=100?1:0)));
   assert.equal(r.messages.filter(([id,a])=>id===34&&a===b/64).length,Number(xp>=100&&old<98));
  }
  inputChunks.push(state,records,ids,counts,uses,rng);
  const calls=Buffer.from(r.messages.flatMap(([id,a,n])=>[id,a,n&255,n>>8]));
  answers.push({j,slot,mode,expected:Buffer.concat([calls,Buffer.alloc(1),r.state,r.counter])});
 }
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-growth-'));
 try{
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'growth.exe':'growth';
  const files=[ROOT+'/tests/victory-host.c',ROOT+'/src/game-state.c'];
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))
   ?['/nologo','/std:c11','/DSTATE_HOST','/I.','/I'+ROOT+'/src',...files,'/Fe:'+exe]
   :['-std=c11','-DSTATE_HOST','-I.','-I'+ROOT+'/src',...files,'-o',exe];
  await fs.writeFile(path.join(dir,'state-assets.h'),stateAssets(data).header);
  await fs.writeFile(path.join(dir,'battle-victory-assets.h'),victoryHeader(data));
  await fs.writeFile(path.join(dir,'cases.bin'),Buffer.concat(inputChunks));
  execFileSync(cc,args,{cwd:dir});
  execFileSync(path.join(dir,exe),['cases.bin','results.bin'],{cwd:dir});
  const result=await fs.readFile(path.join(dir,'results.bin'));
  let offset=0;
  for(const {j,slot,mode,expected} of answers){
   const pos=expected.findIndex((value,k)=>result[offset+k]!==value);
   assert.equal(pos,-1,'job '+j+' slot '+slot+' '+mode+' byte '+pos);
   offset+=expected.length;
  }
  assert.equal(result.length,offset);
  t.diagnostic(answers.length+' settlements, '+offset+' message, state and RNG bytes');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

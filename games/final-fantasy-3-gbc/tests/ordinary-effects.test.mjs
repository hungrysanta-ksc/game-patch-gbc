import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {input,ROOT} from '../tools/source.mjs';
import {stateAssets} from '../tools/state-source.mjs';
import {R,RESULT_BYTES} from '../tools/battle-result-source.mjs';
import {Q,commandCastAssets,commandCastSeed,sourceCommandCast} from '../tools/battle-command-cast-source.mjs';
import {C,statusCastSeed,sourceStatusCast,validStatusCast} from '../tools/battle-status-cast-source.mjs';
import {physicalRng} from '../tools/battle-physical-source.mjs';

import {ordinaryProof} from '../tools/battle-job-proof.mjs';
import {liveStatusMagic,learnedSpellAssets} from '../tools/live-command-assets.mjs';

const {data}=await input(),table=physicalRng(data);
const ids=[1,2,3,4,7,8,9,10,11,12,16,18,19,22,23,24,25,26,30,31,32,38,39,46,47,51,52,53,54];
const cast=(b,counter=0)=>sourceStatusCast(data,b,[17,counter,239],table);
test('9DE4 accepts the 29 ordinary command IDs and spends one MP at the selected tier',()=>{
 const {properties}=commandCastAssets(data).t;
 for(const id of ids){
  const flags=properties[id*8+5],level=flags&7,enemy=!(flags&128),mask=flags&64?255:64;
  const b=commandCastSeed(data,id,{enemy,mask});
  b[Q.level]=level;b[7+level]=5;b[48]=(enemy?128:0)|(mask===255?64:0);
  const x=sourceCommandCast(data,b,[17,0,239],table);
  assert.equal(x.ok,1,'command '+(200+id));
  assert.equal(x.state[7+level],4);
  assert.equal(x.state[Q.cast+C.spell],id);
  assert.equal(x.state[Q.cast+C.mask],mask);
  assert.deepEqual(x.state.subarray(Q.bag,Q.bag+64),b.subarray(Q.bag,Q.bag+64));
 }
});
test('29 ordinary entries reach the original AF77 dispatcher, including the HP payload and the empty effect',()=>{
 const effects=new Set();
 for(const id of ids){
  const b=statusCastSeed(data,id,{enemy:true}),x=cast(b);
  assert.equal(x.ok,1,'id '+id);
  effects.add(b[RESULT_BYTES+4]);
  assert.equal(x.state[RESULT_BYTES+C.effect],20);
  if(id===31)assert.deepEqual(x.state.subarray(RESULT_BYTES+C.messages+10,RESULT_BYTES+C.messages+14),b.subarray(323,327));
  if(id===54)assert.deepEqual(x.state.subarray(0,768),b.subarray(0,768));
  b[RESULT_BYTES+4]=14;
  assert.equal(validStatusCast(b),false);
 }
 assert.equal(new Set(ids).size,29);
 assert.deepEqual([...effects].sort((a,b)=>a-b),Array.from({length:14},(_,i)=>i));
});

// AF77 boundary tests include direct requests wider than the menu permits.
// The command/menu owner enforces job, inventory, MP and target eligibility.
function* cases(){
 // Branch through BCF5 with Y=2 versus Y=3. Undead drain temporarily
 // switches the subtraction pointer to the caster before restoration.
 for(const id of [2,7,9])for(const inverse of id===9?[false,true]:[false]){
  const b=statusCastSeed(data,id,{enemy:true}),target=inverse?0:320;
  b[2]=b[322]=6;b[338]=inverse?128:0;
  const n=cast(b).state.readUInt16LE(RESULT_BYTES+C.numbers+2)&32767;
  for(const delta of [-1,0,1]){
   const state=Buffer.from(b);
   state.writeUInt16LE(n+delta,target+3);state.writeUInt16LE(9999,target+5);
   assert.equal(cast(state).state[target+2],delta===0?0:6);
   yield {tag:[id,inverse,'KO',delta].join('/'),b:state,counter:0};
  }
 }
 for(const id of ids)for(let actor=0;actor<4;actor++)for(const enemy of [false,true]){
  for(const mode of ['single','all','undead','status','cap','boss','reflect','low','silence']){
   const single=mode==='single'||mode==='low'||mode==='undead'||mode==='silence';
   const mask=single?128>>((actor+1)%4):enemy?255:240;
   const b=statusCastSeed(data,id,{actor,enemy,mask}),a=actor*64;
   b[a]=[20,39,61,99][actor];b[a+15]=[1,32,64,99][actor];b[a+16]=[5,66,98,128][actor];b[a+17]=[8,52,97,110][actor];
   if(mode==='low'){b[a]=b[a+15]=b[a+16]=b[a+17]=1;b[a+1]=4;}
   if(mode==='silence')b[a+1]=actor%2?16:32;
   if(mode==='boss')b[R.flags]=128;
   for(let i=0;i<(enemy?8:4);i++){
    const t=((enemy?4:0)+i)*64;
    b.writeUInt16LE([2,43,500,9999][i%4],t+3);b.writeUInt16LE(9999,t+5);
    b[t+21]=i%3;b[t+32]=0xae;
    if(mode==='undead')b[t+18]=128;
    if(mode==='reflect')b[t+38]=i%2?1:0;
    if(mode==='low'){b[t+19]=9;b[t+20]=100;}
    if(mode==='status'&&t!==a){
     b[t+1]=[128,64,32,8,4,16,2,0][(i+actor)%8];
     b[t+2]=[0,1,32,6][i%4];
     if(b[t+1]&128)b.writeUInt16LE(0,t+3);
    }
    if(mode==='cap'){
     b[t+25]=b[t+35]=[255,254,1,255][i%4];b[t+30]=b[t+21]=[255,1,0,0][i%4];
     b[t+23]=[2,15,16,13][i%4];b[t+28]=[2,1,7,16][i%4];b[t+38]=255;
    }
   }
   yield {tag:[id,actor,enemy?'enemy':'ally',mode].join('/'),b,counter:(actor*67+id*17)&255};
  }
 }
}

if(process.env.FF3_HOST_CC)test('C matches A367 and AF77 through B129 for 29 IDs, four casters, both sides, HP pages, statuses, caps and RNG',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-ordinary-'));
 try{
  const rows=[],answers=[];
  for(const {tag,b,counter} of cases()){
   const x=cast(b,counter);
   assert.equal(x.ok,1,tag);
   rows.push(b,Buffer.from([17,counter,239]));
   answers.push({tag,expected:Buffer.concat([x.state,x.counters,Buffer.from([x.ok])])});
  }
  await fs.writeFile(path.join(dir,'cases.bin'),Buffer.concat(rows));
  await fs.writeFile(path.join(dir,'command-cast-assets.h'),commandCastAssets(data).header);
  await fs.writeFile(path.join(dir,'state-assets.h'),stateAssets(data).header);
  await fs.writeFile(path.join(dir,'test.c'),`
#include "battle-status-cast.h"
#include <stdio.h>
int main(void){
 FF3BattleRng rng={{${[...table]}},{0}};
 Ff3BattleResult s;Ff3Fight f;Ff3StatusCast v;uint8_t ok;
 FILE *in=fopen("cases.bin","rb"),*out=fopen("answers.bin","wb");
 if(!in||!out)return 1;
 while(fread(&s,1,sizeof s,in)==sizeof s){
  if(fread(&v,1,sizeof v,in)!=sizeof v||fread(rng.counter,1,3,in)!=3)return 2;
  ok=ff3_status_cast(&s,&rng,&f,&v);
  fwrite(&s,1,sizeof s,out);fwrite(&v,1,sizeof v,out);
  fwrite(rng.counter,1,3,out);fputc(ok,out);
 }
 return fclose(out);
}`);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'effects.exe':'effects';
  const files=['test.c',...['battle-status-cast','battle-fight','battle-physical','battle-ailment','game-state'].map(s=>ROOT+'/src/'+s+'.c')];
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/std:c11','/DSTATE_HOST','/DFF3_PAIRED','/DFF3_WORLD','/I.','/I'+ROOT+'/src',...files,'/Fe:'+exe]:
   ['-std=c11','-DSTATE_HOST','-DFF3_PAIRED','-DFF3_WORLD','-I.','-I'+ROOT+'/src',...files,'-o',exe];
  for(const [cmd,argv] of [[cc,args],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,argv,{cwd:dir,encoding:'utf8'});
   if(r.error)throw r.error;
   assert.equal(r.status,0,r.stdout+r.stderr);
  }
  const bytes=await fs.readFile(path.join(dir,'answers.bin')),size=answers[0].expected.length,errors=[];
  assert.equal(bytes.length,size*answers.length);
  for(const [i,{expected,tag}] of answers.entries()){
   const actual=bytes.subarray(i*size,i*size+size),j=expected.findIndex((v,n)=>v!==actual[n]);
   if(j>=0)errors.push(tag+' byte '+j+' expected '+expected[j]+' got '+actual[j]);
  }
  assert.equal(errors.length,0,errors.slice(0,20).join('\n'));
  t.diagnostic(answers.length+' original executions, '+bytes.length+' compared bytes');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('the integrated catalog enables exactly the additional actions, diagnostic builds do not advertise absent renderers',()=>{
 const live=liveStatusMagic(data),subset=liveStatusMagic(data,false);
 const header=learnedSpellAssets(data,false),rows=header.match(/\{([\d,]+)\}/)[1].split(',').map(Number);
 assert.deepEqual([...live].flatMap((v,i)=>v===2?[i]:[]),ids);
 assert.equal(live.filter(Boolean).length,48);assert.equal(subset.filter(Boolean).length,19);
 for(const id of ids)assert.deepEqual(rows.slice(id*5+2,id*5+5),[0,0,0]);
});
test('ordinary evidence rejects duplicates, stale builds, wrong jobs, missing effects, double debit and timer gaps',()=>{
 const report={verified:true,romSha256:'same',results:ids.map(id=>({
  id,level:8-Math.floor(id/7),mode:[2,7,22].includes(id)?9:6,job:({1:17,3:18,7:4,10:3,30:5,38:6,39:14})[id]??20,
  formation:327,owner:29,mp:[4,4,4,3,3],hit:128,mask:128,flags:192,post:id===8?34:[46,47].includes(id)?35:0,
  exit:'choice',window:{selectable:1,pixels:6080},queued:{id,pixels:592},frames:1,stack:1,sampledLine:10,
  writes:1,sfx:1,timerSpreadMs:0.4}))};
 assert.equal(ordinaryProof(report,'same',data).count,29);
 const ai=structuredClone(report);ai.results[0].opponents=[{spell:3,serial:1}];
 assert.equal(ordinaryProof(ai,'same',data).opponents,1);
 ai.results[0].opponents[0].spell=72;
 assert.throws(()=>ordinaryProof(ai,'same',data),/AI spell/);
 ai.results[0].mixture={};
 assert.throws(()=>ordinaryProof(ai,'same',data),/Invalid ordinary/);
 assert.throws(()=>ordinaryProof(report,'other',data));
 for(const [id,key,v] of [[8,'post',0],[46,'hit',0],[22,'flags',128],[7,'job',0],[12,'mp',[4,4,4,3,2]],
   [25,'timerSpreadMs',0.5],[23,'sampledLine',11],[24,'writes',0],[53,'sfx',0],[54,'id',53]]){
  const invalid=structuredClone(report);
  invalid.results.find(t=>t.id===id)[key]=v;
  assert.throws(()=>ordinaryProof(invalid,'same',data),/Invalid ordinary/);
 }
});

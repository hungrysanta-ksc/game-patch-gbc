import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {input,ROOT} from '../tools/source.mjs';
import {stateAssets} from '../tools/state-source.mjs';
import {R,RESULT_BYTES} from '../tools/battle-result-source.mjs';
import {commandCastAssets} from '../tools/battle-command-cast-source.mjs';
import {C,statusCastSeed,sourceStatusCast,validStatusCast} from '../tools/battle-status-cast-source.mjs';
import {physicalRng} from '../tools/battle-physical-source.mjs';

const {data}=await input(),table=physicalRng(data);
const ids=Array.from({length:56},(_,i)=>i).filter(i=>i%7!==6);
const cast=(b,counter)=>sourceStatusCast(data,b,[17,counter,239],table);

test('9E84 permits a confused enemy reservation, never a sleeping, paralyzed or jumping caster',()=>{
 for(const actor of [0,4])for(const id of ids){
  const b=statusCastSeed(data,id,{actor,enemy:true}),a=actor*64;
  if(actor){b[a+44]|=16;b[a+46]=id;}
  assert.ok(validStatusCast(b));
  for(const status of [1,32,64,128,160]){
   b[a+2]=status;
   assert.equal(validStatusCast(b),actor===4&&status===32);
  }
 }
 for(const id of [57,58,59,61,67])assert.ok(!validStatusCast(statusCastSeed(data,id)));
});

test('B1F0 divisor, BD70 sign, B37A undead reversal and B3F1 forms depend on earlier targets or their side',()=>{
 for(const actor of [0,4])for(const id of [7,9,4,46,47,14]){
  const b=statusCastSeed(data,id,{actor,enemy:!actor,mask:192}),t=actor?0:256,u=t+64;
  if(actor){b[actor*64+44]|=16;b[actor*64+46]=id;}
  for(const i of [t,u]){b[i+19]=0;b.writeUInt16LE(4000,i+3);b.writeUInt16LE(9999,i+5);}
  if(id===7){b[u+36]=1;b[u+32]=64;}
  if(id===9)b[t+18]=128;
  if(id===4){b[t+1]=0xaa;b.writeUInt16LE(0,t+3);b[t+18]=b[u+18]=128;}
  if(id===46||id===47)b[t+1]=40;
  if(id===14){b[t+38]=1;b[u+18]=128;b[u+32]=255;b[u+36]=1;}
  const {state:s,reflect}=cast(b,0),hp=i=>s.readUInt16LE(i+3);
  if(id===7){
   assert.ok(hp(t)<4000);assert.equal(hp(u),9999);
   assert.equal(s.readUInt16LE(RESULT_BYTES+C.numbers+2),65535);
  }
  if(id===9){
   assert.equal(hp(t),4000);assert.ok(hp(u)<4000);
   assert.equal(s.readUInt16LE(RESULT_BYTES+C.numbers+2),0x8000|(4000-hp(u)));
  }
  if(id===4){
   assert.equal(s[t+1],42);assert.equal(hp(t),actor?9999:0);
   assert.equal(hp(u),0);assert.equal(s[R.targetStatus+2],128);
  }
  if(id===46||id===47){
   assert.equal(s[t+1],id===46?8:32);
   assert.equal(hp(t),actor?4000:0);
   assert.equal(hp(u),actor||id===47?4000:0);
  }
  if(id===14){
   assert.equal(reflect[0],128);assert.ok(reflect[1]);
   assert.equal(s[t+38],0);assert.equal(hp(t),4000);assert.ok(hp(u)>4000);
  }
 }
});

// Exercise AF77 directly. Some deliberately wide masks cannot be entered
// on the normal command menu, where B979 independently restricts targeting.
function* cases(){
 // Force the only legal rebound to slot 7 and let evasion or B18D reject
 // the hit. B129 keeps the redirected pointer for the remaining iterations.
 for(const id of [28,43,60])for(const mask of [128,192,240])for(const boss of [0,128]){
  const b=statusCastSeed(data,id,{actor:11,enemy:false,mask});
  b[R.flags]=boss;b[11*64+44]|=16;b[11*64+46]=id;b[38]=1;
  for(let i=4;i<11;i++)b[i*64+1]=128;
  b[11*64+19]=16;b[11*64+20]=100;
  yield {tag:'miss/'+id+'/'+mask+'/'+boss,b,counter:0};
 }
 // Rotate resistance, absorption, undead, partial stone and small forms
 // while alternating single, group, boss and high-evasion targets.
 for(const id of [...ids,57,58,59,60,61])for(const actor of (id>=56?[4,11]:[0,3,4,11]))for(const enemy of [false,true])for(let phase=0;phase<6;phase++){
  const mask=phase===0?64:enemy?255:240;
  const b=statusCastSeed(data,id,{actor,enemy,mask}),a=actor*64;
  if(actor>=4){b[a+44]|=16;b[a+46]=id;}
  if(phase>0)b[a+48]|=64;
  if(phase===4)b[R.flags]=128;
  for(let i=0;i<12;i++){
   const t=i*64,k=(i+phase)%8;
   b[t+1]=[0,4,8,0,32,2,64,128][k];
   b[t+2]=[0,4,6,2,0,0,32,0][k];
   b.writeUInt16LE(k===7?0:[50,4978,3,9999][k%4],t+3);b.writeUInt16LE(9999,t+5);
   b[t+38]=phase===0||phase===2||i%2===1?1:0;
   b[t+18]=[0,128,128,255,128,0,0,128][k];
   b[t+32]=[255,2,0,255,255,0,0,128][k];
   b[t+36]=[1,32,0,0,254,32,0,255][k];
   b[t+19]=phase===5?16:1;b[t+20]=phase===5?100:10;
   if(i>=4)b[R.dead+i-4]=b[t+1]&192;
  }
  b[a+1]=0;b[a+2]=actor>=4&&enemy&&phase===3?32:0;
  if(actor>=4)b[R.dead+actor-4]=0;
  b.writeUInt16LE(9999,a+3);
  yield {tag:[id,actor,enemy?'enemy':'ally',phase].join('/'),b,counter:(actor*67+id*17+phase*31)&255};
 }
}

if(process.env.FF3_HOST_CC)test('A367 → AF77 with mixed reflect, resist, undead, revival and forms for party and enemy casters',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-mixed-'));
 try{
  const rows=[],answers=[];
  for(const {tag,b,counter} of cases()){
   const x=cast(b,counter);
   assert.equal(x.ok,1,tag);
   rows.push(b,Buffer.from([17,counter,239]));
   answers.push({tag,expected:Buffer.concat([x.state,x.counters,Buffer.from([x.ok]),x.reflect])});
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
  fwrite(rng.counter,1,3,out);fputc(ok,out);fwrite(f.actor,1,9,out);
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

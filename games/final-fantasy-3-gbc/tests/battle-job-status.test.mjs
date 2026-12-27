import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {input,ROOT} from '../tools/source.mjs';
import {stateAssets} from '../tools/state-source.mjs';
import {jobHeader,sourceJob} from '../tools/battle-job-source.mjs';
import {R,sourceResult} from '../tools/battle-result-source.mjs';
import {commandCase,sourceCommand} from '../tools/battle-command-source.mjs';
import {ailmentSeed,sourceAilment} from '../tools/battle-ailment-source.mjs';
import {fightSeed} from '../tools/battle-fight-source.mjs';
import {physicalRng} from '../tools/battle-physical-source.mjs';
import {equipmentProperties} from '../tools/battle-equipment-source.mjs';

const {data}=await input(),table=physicalRng(data);
const commands=[2,3,8,9,11,12,13,14,15,16,17,18];
function row(cmd,a=1,one=0,two=0,chance=0){
 const q=commandCase(fightSeed({actor:a,target:128}),cmd),b=a*64;
 q.s[b+1]=one;q.s[b+2]=two;q.s[b+43]=chance;q.s[b+51]=0xa0|(a&1);
 if(one&128)q.s.writeUInt16LE(0,b+3);
 if([2,3,15,17,18].includes(cmd))q.s[b+47]=0; // stale side is intentional
 if(cmd===11)q.s.set([255,192],b+47);
 if(cmd===9){q.s[b+2]|=1;q.s[b+39]=2;}
 if(cmd===15)q.s[b+39]=2;
 q.s[R.script]=a&1;
 q.bag=Buffer.alloc(64);q.bag[0]=152;q.bag[32]=7;
 q.loadout=Buffer.alloc(128);q.loadout[67]=q.f[128];q.loadout[69]=q.f[129];q.loadout[79]=a&1;
 return q;
}
// A separate action has already landed on party slot 1. Commit its
// staged status before passing that slot to 9DE4, as the turn loop does.
function priorAction(q,op,param){
 q.prior={s:Buffer.from(q.s),op,param};
 const p=ailmentSeed(q.s[65],q.s[66]);
 p.set(q.s.subarray(64,128),64);
 const hit=sourceAilment(data,p,op,param,q.counters,table);
 q.s.set(hit.state.subarray(64,128),64);q.s.set(hit.state.subarray(163,165),R.targetStatus+2);
 q.s[R.actor]=0;q.s[R.target]=q.s[48]=0;q.s[47]=64;
 q.s=sourceResult(data,q.s,0,hit.counters,table).state;q.s[R.actor]=1;
 return q;
}
test('BC66 cancels terrain on infliction, retaining both target bytes and the entire group label',()=>{
 const q=priorAction(row(11),1,0x21);
 assert.equal(q.s[66],32);assert.deepEqual([...q.s.subarray(110,113)],[0,255,192]);
 const x=sourceCommand(data,q,table);
 assert.equal(x.ok,1);assert.deepEqual([...x.call],[0,1,136,64,255,255,255,255,0,0,1]);
 assert.deepEqual([...x.counters],q.counters);
 // 9E81 itself is not a confusion gate. An intact ID still dispatches.
 const intact=sourceJob(data,row(15,1,0,32),table);
 assert.equal(intact.call[0],15);assert.equal(intact.s[103],0);
});
test('B827 clears sleep but not the queued A68A action, including the zero duration wrap',()=>{
 for(const chance of [0,206]){
  const q=priorAction(row(1,1,0,72,chance),2,255);
  assert.equal(q.s[66],0);assert.equal(q.s[110],1);
  const x=sourceCommand(data,q,table);
  assert.equal(x.ok,1);assert.equal(x.call[0],1);assert.equal(x.call[6],94);
  assert.equal(x.s[66],chance?0:248);assert.deepEqual([...x.counters],[17,1,239]);
 }
});
function* cases(){
 for(const cmd of commands){
  for(let a=0;a<4;a++){
   for(const [one,two] of [[128,0],[64,0],[192,248],[64,72],[128,136],[0,72],[0,136],[0,216],[40,184]]){
    for(const chance of two&192&&!(one&192)?[0,206]:[0])yield row(cmd,a,one,two,chance);
   }
  }
  for(const effect of [0x21,0x39,0x49,0x89,0x40,0x80])yield priorAction(row(cmd),1,effect);
 }
 for(const chance of [0,206]){
  for(const two of [72,136])yield priorAction(row(1,1,0,two,chance),2,255);
 }
 for(const [mask,flags] of [[0,192],[240,64],[0x85,192],[160,0],[0x03,128],[255,192]]){
  const q=row(0,3,0,32);q.s.set([mask,flags],3*64+47);yield q;
 }
 // A previously reserved cast or item also loses its dispatch flags.
 for(const flags of [8,16])for(const [one,two] of [[128,0],[64,0],[0,136]]){
  const q=row(200,1,one,two);q.s[108]|=flags;yield q;
 }
 // An intact job ID survives confusion alone. A living lander still
 // needs AA11/A300 retargeting when its original victim is gone.
 for(const cmd of [8,9,12,13,14,15,16,17,18])yield row(cmd,1,0,32);
 for(const one of [64,128]){
  const q=row(9);q.s[257]=one;q.s.writeUInt16LE(0,259);yield q;
 }
}

function* splitCases(){
 for(const full of [false,true])for(const status of [0,8,32,4])for(const dark of [0,1,2,3]){
  const q=row(4,0);
  q.s[312]=79;q.s[257]=status;q.s.writeUInt16LE(12000,259);
  q.s[24]=q.s[29]=100;q.s[22]=(dark&1)*2;q.s[27]=dark&2;
  q.s.fill(0,R.types,R.types+6);q.s[R.types]=2;
  if(!full){q.s[R.types+1]=255;q.s[R.dead+1]=128;}
  q.split=true;yield q;
 }
}
test('BF53 tests both dark blades, the staged ailment and six occupied slots',()=>{
 let copies=0;
 for(const q of splitCases()){
  const x=sourceCommand(data,q,table);
  assert.equal(x.ok,1);
  if(x.f[173]!==255){
   copies++;assert.equal(x.f[173],2);assert.equal(x.s[R.dead+1],0);
   assert.equal(x.s.readUInt16LE(323),x.s.readUInt16LE(259));
   assert.equal(x.s.readUInt16LE(321),0);assert.equal(x.f[139+x.f[159]],111);
  }
 }
 assert.equal(copies,6);
});
if(process.env.FF3_HOST_CC)test('9DE4 and 9369 vs C job/status dispatch, target, numbers, inventory, counters and committed records',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-job-status-'));
 try{
  const input=[],answers=[];
  for(const q of [...cases(),...splitCases()]){
   const b=q.s[R.actor]*64,blocked=(q.s[b+1]&192)||(q.s[b+2]&192)||q.s[b+46]<=1;
   const x=blocked||q.split?sourceCommand(data,q,table):sourceJob(data,q,table);
   if(blocked){
    assert.equal(x.ok,1);assert.equal(x.call[0],+(!!(q.s[b+2]&192||q.s[b+46]===1)&&!(q.s[b+1]&192)));
    assert.equal(x.s[b+44]&24,0);
   }
   const committed=sourceResult(data,x.s,0,x.counters,table).state;
   input.push(q.prior?.s??q.s,q.f,q.bag,q.loadout,Buffer.from(q.counters),
    Buffer.from(q.prior?[q.prior.op,q.prior.param]:[0,0]));
   answers.push(Buffer.concat([x.s,x.call,x.bag??q.bag,x.loadout??q.loadout,x.counters,
    x.messages??x.f.subarray(139,160),x.numbers??x.f.subarray(169,173),committed,Buffer.from([q.split?x.f[173]:255])]));
  }
  await fs.writeFile(path.join(dir,'cases.bin'),Buffer.concat(input));
  await fs.writeFile(path.join(dir,'battle-job-assets.h'),jobHeader(data));
  await fs.writeFile(path.join(dir,'state-assets.h'),stateAssets(data).header);
  await fs.writeFile(path.join(dir,'test.c'),`
#include "battle-job.h"
#include "battle-ailment.h"
#include <stdio.h>
const uint8_t equipment_properties[]={${[...equipmentProperties(data).bytes]}};
int main(void){
 FF3BattleRng rng={{${[...table]}},{0}};
 Ff3BattleResult s;Ff3Fight f;Ff3BattleCommand call;
 uint8_t bag[64],loadout[128],jobs[4]={0},cover[2],kind,*actor;
 FILE *in=fopen("cases.bin","rb"),*out=fopen("answers.bin","wb");
 if(!in||!out)return 1;
 while(fread(&s,1,sizeof s,in)==sizeof s){
  if(fread(&f,1,sizeof f,in)!=sizeof f||fread(bag,1,64,in)!=64||fread(loadout,1,128,in)!=128||fread(rng.counter,1,3,in)!=3)return 2;
  int op=fgetc(in),param=fgetc(in);
  if(op){
   Ff3Fight hit={0};uint8_t *t=s.records[1];
   hit.target_mask=64;hit.target_slot=1;hit.target_status[0]=t[1];hit.target_status[1]=t[2];
   if(op==1)ff3_ailment_apply(&hit,s.records[0],t,param);
   else ff3_ailment_remove(&hit,s.records[0],t,param);
   s.target_status[2]=hit.target_status[0];s.target_status[3]=hit.target_status[1];
   s.actor=s.target=s.records[0][48]=0;s.records[0][47]=64;
   if(!ff3_result_status(&s,0,0))return 5;
   s.actor=1;
  }
  actor=s.records[s.actor];kind=2;
  if(!(actor[1]&192)&&!(actor[2]&192)&&actor[46]>=8)kind=ff3_job_execute(&s,&rng,&f,&call,bag);
  if(!kind||(kind==2&&!ff3_command_execute(&s,&rng,&f,&call,jobs,cover,loadout)))return 3;
  fwrite(&s,1,sizeof s,out);fwrite(&call,1,sizeof call,out);
  fwrite(bag,1,64,out);fwrite(loadout,1,128,out);fwrite(rng.counter,1,3,out);
  fwrite(f.messages,1,20,out);fputc(f.message_count,out);
  fwrite(f.target_number,1,2,out);fwrite(f.actor_number,1,2,out);
  if(!ff3_result_status(&s,0,0))return 4;
  fwrite(&s,1,sizeof s,out);fputc(f.split_id,out);
 }
 return fclose(out);
}`);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'jobs.exe':'jobs';
  const files=['test.c',...['battle-job','battle-command','battle-fight','battle-result','battle-physical','battle-ailment','battle-equipment-stats','game-state'].map(s=>ROOT+'/src/'+s+'.c')];
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/std:c11','/DSTATE_HOST','/DFF3_PAIRED','/I.','/I'+ROOT+'/src',...files,'/Fe:'+exe]:
   ['-std=c11','-DSTATE_HOST','-DFF3_PAIRED','-I.','-I'+ROOT+'/src',...files,'-o',exe];
  for(const [cmd,argv] of [[cc,args],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,argv,{cwd:dir,encoding:'utf8'});
   if(r.error)throw r.error;
   assert.equal(r.status,0,r.stdout+r.stderr);
  }
  const bytes=await fs.readFile(path.join(dir,'answers.bin')),size=answers[0].length;
  assert.equal(bytes.length,size*answers.length);
  for(const [i,a] of answers.entries()){
   const actual=bytes.subarray(i*size,i*size+size),j=a.findIndex((v,n)=>v!==actual[n]);
   assert.equal(j,-1,'case '+i+' byte '+j+' expected '+a[j]+' got '+actual[j]);
  }
  t.diagnostic(answers.length+' original executions, '+bytes.length+' compared bytes');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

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
import {commandCase} from '../tools/battle-command-source.mjs';
import {fightSeed} from '../tools/battle-fight-source.mjs';
import {physicalRng} from '../tools/battle-physical-source.mjs';
import {equipmentProperties} from '../tools/battle-equipment-source.mjs';

const {data}=await input(),table=physicalRng(data);
function row(cmd,a=0,target=128){
 const q=commandCase(fightSeed({actor:a,target}),cmd),b=a*64;
 if([15,17,18].includes(cmd))q.s[b+47]=q.s[b+48]=0;
 if(cmd===9){q.s[b+2]=1;q.s[b+39]=2;}
 q.s[b]=q.s[b+15]=99;
 q.s[R.script]=a&1;
 q.bag=Buffer.alloc(64);
 return q;
}
const exec=q=>sourceJob(data,q,table);
test('A9D8 stages jump and preserves the enemy reservation until AA11',()=>{
 for(let a=0;a<4;a++){
  const start=row(8,a,135),j=exec(start),p=64*a;
  assert.equal(j.s[p+2],0);assert.equal(j.s[R.actorStatus+2*a+1],1);
  assert.deepEqual([...j.s.subarray(p+46,p+49)],[9,1,128]);
  const next=sourceResult(data,j.s,0,j.counters).state;
  assert.equal(next[p+2]&1,1);
  const down=exec({...start,s:next});
  assert.equal(down.call[0],9);assert.equal(down.s[p+2]&1,0);
  assert.equal(down.s[R.script],j.s[R.script]);
  assert.ok(down.numbers.readUInt16LE(0)!==65535);
 }
});
test('AB0C accumulator and AD16 slot-zero subtraction are preserved',()=>{
 const q=row(13);q.s[256+18]=0xff;
 const v=exec(q);assert.equal(v.messages[0],72);assert.equal(v.messages[20],1);
 const scare=row(17);scare.s[256]=2;
 const x=exec(scare);for(let i=4;i<12;i++)assert.equal(x.s[i*64],0);
 scare.s[R.flags]=1;assert.equal(exec(scare).messages[0],59);
});
test('AC6F third charge can kill, with death committed by the script',()=>{
 const q=row(15,1);q.s[64+39]=2;q.s.writeUInt16LE(1,64+3);
 const x=exec(q);assert.equal(x.overload,1);assert.equal(x.s[65],0);
 assert.equal(x.s[R.actorStatus+2],128);
 assert.equal(sourceResult(data,x.s,0,x.counters).state[65],128);
});

function* cases(){
 for(let a=0;a<4;a++){
  const b=a*64;
  for(const cmd of [8,9,12,13,14,15,16,17,18])for(const form of [0,8,32,40]){
   const q=row(cmd,a,128+2*a);q.s[b+1]=form;yield q;
  }
  for(const id of [69,70,71,72,73,74])for(const hand of [0,1]){
   const q=row(16,a);q.f[128+hand]=id;q.f[129-hand]=0;yield q;
  }
  for(const cmd of [9,16]){
   for(const status of [0,128,64]){
    const q=row(cmd,a);q.f[128]=71;q.f[129]=0;q.s[257]=status;
    if(status)q.s.writeUInt16LE(0,259);
    else q.s.writeUInt16LE(1,259);
    yield q;
   }
  }
  for(const hp of [1,2,255,256,9999])for(const n of [0,1,2]){
   const q=row(15,a);q.s[b+39]=n;q.s.writeUInt16LE(hp,b+3);yield q;
  }
  for(const cmd of [12,13,14,16]){
   const q=row(cmd,a,(a+1)%4);yield q;
   const d=row(cmd,a);d.s[257]=128;yield d;
  }
  for(const boss of [0,1])for(const n of [0,1,2,3,4,99,255]){
   const q=row(17,a);q.s[256]=n;q.s[R.flags]=boss;yield q;
  }
  for(const n of [0,150,245,246,255]){const q=row(18,a);q.s[64*((a+1)%4)+25]=n;yield q;}
 }
 for(let bits=0;bits<256;bits++){const q=row(13);q.s[274]=bits;yield q;}
 for(let id=0;id<32;id++)for(let cursor=0;cursor<16;cursor++){
  const q=row(14);q.s[310]=id;q.counters[1]=cursor;
  yield q;
 }
 const pick=row(14);pick.s[310]=5;
 const item=exec(pick).messages[10];assert.ok(item&&item<255);
 for(const n of [1,98,99]){const q=row(14);q.s[310]=5;q.bag[31]=item;q.bag[63]=n;yield q;}
 const full=row(14);full.s[310]=5;full.bag.fill(item===1?2:1);yield full;
}

if(process.env.FF3_HOST_CC)test('9DE4 vs live C job dispatch, both physical continuations, exact records, names, bag, RNG and digits',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-job-'));
 try{
  const input=[],answers=[];
  for(const q of cases()){
   const x=exec(q);
   input.push(q.s,q.f,q.bag,Buffer.from(q.counters));
   answers.push(Buffer.concat([x.s,x.call,x.bag,x.counters,x.messages,x.numbers,Buffer.from([x.overload])]));
  }
  await fs.writeFile(path.join(dir,'cases.bin'),Buffer.concat(input));
  await fs.writeFile(path.join(dir,'battle-job-assets.h'),jobHeader(data));
  await fs.writeFile(path.join(dir,'state-assets.h'),stateAssets(data).header);
  await fs.writeFile(path.join(dir,'test.c'),`
#include "battle-job.h"
#include <stdio.h>
const uint8_t equipment_properties[]={${[...equipmentProperties(data).bytes]}};
int main(void){
 FF3BattleRng rng={{${[...table]}},{0}};
 Ff3BattleResult s;Ff3Fight f;Ff3BattleCommand call;
 uint8_t bag[64],jobs[4]={0},cover[2],kind;
 FILE *in=fopen("cases.bin","rb"),*out=fopen("answers.bin","wb");
 if(!in||!out)return 1;
 while(fread(&s,1,sizeof s,in)==sizeof s){
  if(fread(&f,1,sizeof f,in)!=sizeof f||fread(bag,1,64,in)!=64||fread(rng.counter,1,3,in)!=3)return 2;
  kind=ff3_job_execute(&s,&rng,&f,&call,bag);
  if(!kind||(kind==2&&!ff3_command_execute(&s,&rng,&f,&call,jobs,cover,NULL)))return 3;
  fwrite(&s,1,sizeof s,out);fwrite(&call,1,sizeof call,out);
  fwrite(bag,1,64,out);fwrite(rng.counter,1,3,out);
  fwrite(f.messages,1,20,out);fputc(f.message_count,out);
  fwrite(f.target_number,1,2,out);fwrite(f.actor_number,1,2,out);
  fputc(call.effect==15&&f.critical,out);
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

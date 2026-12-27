import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {input,ROOT} from '../tools/source.mjs';
import {sourceInitialState} from '../tools/state-source.mjs';
import {jobLeaveReference} from '../tools/battle-job-leave-source.mjs';
import {equipmentProperties} from '../tools/battle-equipment-source.mjs';
import {sourceJob} from '../tools/battle-job-source.mjs';
import {sourceResult} from '../tools/battle-result-source.mjs';
import {commandCase} from '../tools/battle-command-source.mjs';
import {fightSeed} from '../tools/battle-fight-source.mjs';

const {data}=await input(),base=sourceInitialState(data);
function action(cmd){
 const q=commandCase(fightSeed({actor:0,target:128}),cmd);
 q.s[0]=q.s[15]=99;
 if(cmd>=15)q.s[47]=q.s[48]=0;
 if(cmd===15){q.s[39]=2;q.s.writeUInt16LE(1,3);}
 q.s[310]=5;q.bag=Buffer.alloc(64);
 const hit=sourceJob(data,q),records=sourceResult(data,hit.s,0,hit.counters).state;
 const state=Buffer.from(base);state.set(hit.bag,192);
 return {state,records};
}
test('811C keeps theft, HP and death but drops temporary jump, charge and cheer on victory and escape',()=>{
 for(const result of [64,2]){
  const jump=action(8),steal=action(14),charge=action(15),cheer=action(18);
  const exit=q=>jobLeaveReference(data,{...q,result}).state;
  assert.ok(jump.records[2]&1);
  const land=exit(jump);assert.equal(land[258],jump.records[1]&254);
  assert.ok(steal.state[192]);assert.equal(exit(steal)[192],steal.state[192]);
  assert.equal(exit(steal)[224],1);
  assert.equal(exit(charge).readUInt16LE(268),0);assert.equal(exit(charge)[258]&128,128);
  const clean=exit(cheer),again=exit({...cheer,records:Buffer.alloc(256)});
  for(let i=0;i<4;i++){
   const k=256+i*64;
   assert.deepEqual(clean.subarray(k+23,k+48),again.subarray(k+23,k+48));
  }
 }
});

function* cases(){
 for(let job=0;job<22;job++)for(const first of [0,8])for(const result of [64,2,128]){
  const state=Buffer.from(base),records=Buffer.alloc(256);
  // Loot and theft can contribute to the same inventory stack.
  state.fill(0,192,256);state.set([160,161,160],192);state.set([98,1,3],224);
  for(let i=0;i<4;i++){
   const p=64*i,c=256+p,e=512+p;
   state[c]=(job+i)%22;state[c+1]=15+i;state[c+16]=[3,4,31,98][i];
   state[c+17]=[94,0,30,0][i];state.fill(0xee,c+23,c+48);
   state[e+3]=[0,0x46,0x4a,0x1e][i];state[e+5]=[0,0,0x4f,0x58][i];state[e+15]=0xe0|(i&1);
   records[p+1]=[0x03,0x40,0x8a,0x21][i];records[p+2]=[1,0xe0,4,0x88][i];
   records.writeUInt16LE(i===2?0:7+i,p+3);records.writeUInt16LE(400+i,p+5);
   for(let j=0;j<8;j++)records[p+7+j]=j+i;
   records[p+25]=255;records[p+39]=2;records[p+51]=(i&1)^(first>>3);
  }
  yield {state,records,first,result,battle:36};
 }
 for(const [battle,result] of [[0x173,64],[0x178,64],[0x179,128]]){
  yield {...action(18),battle,result,first:0};
 }
}

if(process.env.FF3_HOST_CC)test('811C/8306 and BEBF vs C end requests and full field state',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-job-leave-'));
 try{
  const inputs=[],answers=[];
  for(const row of cases()){
   const {state,records,battle,first,result}=row;
   const ref=jobLeaveReference(data,row);
   assert.equal(ref.updated,result===128?0:4);assert.equal(ref.rows,result===128?0:first>>3);
   if(result===128){
    // 815D skips 816D. NES leaves temporary row orientation on the
    // abandoned party. GBC kept that orientation in battle RAM only.
    if(first&8)for(let i=0;i<4;i++)ref.state[527+i*64]^=1;
    assert.deepEqual(ref.state.subarray(256),state.subarray(256));
   }else if(battle===36){
    assert.equal(ref.state[224+1],99);
    assert.notDeepEqual(ref.state.subarray(279,304),state.subarray(279,304));
   }
   inputs.push(Buffer.from([battle&255,battle>>8,result,first]),state,records.subarray(0,256));
   answers.push(Buffer.concat([ref.state,Buffer.from([ref.result,ref.updated,ref.rows])]));
  }
  await fs.writeFile(path.join(dir,'in.bin'),Buffer.concat(inputs));
  const src=await fs.readFile(ROOT+'/src/battle-defeat-video.c','utf8');
  const funcs=src.slice(src.indexOf('static void settle_party('),src.indexOf('static void palette_snapshot('));
  await fs.writeFile(path.join(dir,'main.c'),`#include <string.h>
#include <stdio.h>
#include <stdlib.h>
#include "battle-end.h"
#include "battle-equipment.h"
#include "battle-ailment.h"
static uint8_t ff3_game_state[1024];
static struct {uint8_t map[256];} battle_workspace;
static void ff3_native_service(void){}
uint8_t ff3_battle_random(FF3BattleRng*r,uint8_t a,uint8_t b,uint8_t c,uint8_t*d){abort();}
const uint8_t equipment_properties[]={${[...equipmentProperties(data).bytes]}};
${funcs}
int main(void){
 FILE *in=fopen("in.bin","rb"),*out=fopen("out.bin","wb");
 uint8_t arg[4],records[256];
 if(!in||!out)return 1;
 while(fread(arg,1,4,in)==4){
  Ff3BattleEnd e={0};uint8_t updated=0,rows=0;
  e.battle=arg[0]+256u*arg[1];e.result=arg[2];e.first=arg[3];
  if(fread(ff3_game_state,1,1024,in)!=1024||fread(records,1,256,in)!=256)return 2;
  if(!ff3_end_start(&e))return 3;
  while(!e.done){
   if(e.request==FF3_END_PARTY){settle_party(records);updated+=4;}
   if(e.request==FF3_END_ROWS)rows++;
   if(e.request==FF3_END_INVENTORY)consolidate();
   if(e.ticket>16||!ff3_end_ack(&e,e.ticket))return 4;
  }
  fwrite(ff3_game_state,1,1024,out);fputc(e.result,out);fputc(updated,out);fputc(rows,out);
 }
 return fclose(out);
}`);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'leave.exe':'leave';
  const files=['main.c',...['battle-end','battle-equipment-stats','battle-ailment'].map(s=>ROOT+'/src/'+s+'.c')];
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/std:c11','/DSTATE_HOST','/I'+ROOT+'/src',...files,'/Fe:'+exe]:
   ['-std=c11','-DSTATE_HOST','-I'+ROOT+'/src',...files,'-o',exe];
  for(const [cmd,argv] of [[cc,args],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,argv,{cwd:dir,encoding:'utf8'});
   if(r.error)throw r.error;
   assert.equal(r.status,0,r.stdout+r.stderr);
  }
  const bytes=await fs.readFile(path.join(dir,'out.bin')),size=1027;
  assert.equal(bytes.length,size*answers.length);
  for(const [i,a] of answers.entries()){
   const actual=bytes.subarray(i*size,i*size+size),j=a.findIndex((v,n)=>v!==actual[n]);
   assert.equal(j,-1,'case '+i+' byte '+j+' expected '+a[j]+' got '+actual[j]);
  }
  t.diagnostic(answers.length+' exit snapshots, 1024 state bytes and three dispatch checks each');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

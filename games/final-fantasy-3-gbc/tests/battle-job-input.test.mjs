import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {input,ROOT} from '../tools/source.mjs';
import {selectionTables} from '../tools/battle-select-source.mjs';
import {jobText} from '../tools/battle-job-assets.mjs';

test('job text fits the reserved page and the two live window widths',async()=>{
 const {data,local}=await input(),h=await jobText(data,local.text);
 const lookup=name=>h.split(name+'[]={')[1].split('}')[0].split(',').map(Number);
 const keys=lookup('job_keys'),items=lookup('job_items'),glyphs=lookup('job_glyphs');
 const lines=[...h.split('job_text[][14]=')[1].matchAll(/\{([0-9,]+)\}/g)].map(m=>m[1].split(',').map(Number));
 const status=lookup('job_status');
 assert.equal(status.length,20);
 assert.deepEqual(status.flatMap((key,i)=>key<lines.length?[i]:[]),[0,1,6,7,9,17]);
 for(const key of status)if(key!==255)assert.ok(lines[key][0]<=6);
 const special=lookup('job_special');
 assert.equal(special.length,24);
 assert.deepEqual(special.flatMap((key,i)=>key<lines.length?[i+56]:[]),[56,61,62,65,66,70,71,74,77,78]);
 assert.ok(keys[88]<lines.length);
 assert.equal(keys.length,89);assert.equal(items.length,256);
 assert.equal(glyphs.length%16,0);
 for(const k of [47,49,50,53,66,67,...Array.from({length:7},(_,i)=>72+i),...Array.from({length:8},(_,i)=>80+i)])
  assert.ok(keys[k]<lines.length);
 assert.ok(items.some(x=>x!==255));
 for(const [n,...ids] of lines){
  assert.ok(n&&n===ids.length&&n<=13);
  assert.ok(ids.every(x=>x<12+glyphs.length/16));
  assert.ok(ids.reduce((w,x)=>w+(x?8:3),0)<=97);
 }
 for(const key of keys.slice(80))assert.ok(lines[key].slice(1).reduce((w,x)=>w+(x?8:3),0)<=65);
});

if(process.env.FF3_HOST_CC)test('34/9B21 all job slots route to a collector and preserve cancelled reservations',async()=>{
 const {data}=await input(),cmds=selectionTables(data).tables.ff3_job_commands;
 assert.equal(cmds.length,22*4);
 assert.deepEqual([...new Set(cmds)].sort((a,b)=>a-b),[4,5,6,7,8,11,12,13,14,15,16,17,18,20,21]);
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-collect-'));
 try{
  await fs.writeFile(path.join(dir,'input.c'),`
#include <string.h>
#include "battle-party.h"
static const uint8_t jobs[]={${[...cmds]}};
int main(void){
 Ff3Party ui,before;
 unsigned i,cmd,a,n,mask,flags;
 for(i=0;i<sizeof(jobs);i++)for(a=0;a<4;a++){
  cmd=jobs[i];
  memset(&ui,0,sizeof(ui));ui.actor=a;
  ff3_party_pick(&ui,i%4,cmd);
  if(ui.command[a]!=cmd||ui.slot[a]!=i%4||ui.actor!=a)return 1;
  memcpy(&before,&ui,sizeof(ui));
  ff3_party_enter(&ui);
  if(ui.actor!=a||ui.command[a]!=255||ui.action[3*a])return 2;
  if(cmd==20||cmd==21)continue; /* inventory and learned spell callers */
  for(n=0;n<8;n++){
   ui=before;
   mask=(cmd==4||cmd==8||(cmd>=11&&cmd<=14)||cmd==16)?128>>n:0;
   flags=mask?128:0;
   if(!ff3_party_accept(&ui,cmd,mask,flags)||ui.actor!=a+1||ui.action[3*a]!=cmd||
      ui.action[3*a+1]!=mask||ui.action[3*a+2]!=flags)return 3;
  }
  if(cmd<8)continue;
  ui=before;
  if(ff3_party_accept(&ui,cmd,255,192)!=(cmd==11))return 4;
  if(cmd!=11&&memcmp(&ui,&before,sizeof(ui)))return 5;
  ui=before;
  if(ff3_party_accept(&ui,cmd,128,0)!=(cmd==12||cmd==13||cmd==14||cmd==16))return 6;
  ui=before;
  if(ff3_party_accept(&ui,cmd,192,128)||memcmp(&ui,&before,sizeof(ui)))return 7;
 }
 return 0;
}`);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'collect.exe':'collect';
  const files=['input.c',ROOT+'/src/battle-party.c'];
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/std:c11','/DSTATE_HOST','/DFF3_PAIRED','/I'+ROOT+'/src',...files,'/Fe:'+exe]:
   ['-std=c11','-DSTATE_HOST','-DFF3_PAIRED','-I'+ROOT+'/src',...files,'-o',exe];
  for(const [cmd,argv] of [[cc,args],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,argv,{cwd:dir,encoding:'utf8'});
   if(r.error)throw r.error;
   assert.equal(r.status,0,r.stdout+r.stderr);
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

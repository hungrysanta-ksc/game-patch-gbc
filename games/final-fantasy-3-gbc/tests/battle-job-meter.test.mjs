import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {input,ROOT} from '../tools/source.mjs';
import {battleCpu} from '../tools/battle-placement-source.mjs';
import {segment} from '../tools/state-source.mjs';
import {sourceParty} from '../tools/battle-party-source.mjs';

const {data}=await input();
test('99D4 -> 80A3 -> 8271 counts final command slots, including the row aliases',()=>{
 const c=battleCpu(data,0x1a);
 let p=Buffer.alloc(55);p.fill(255,6,10);
 for(const [actor,slot,id] of [[0,1,15],[0,5,3],[1,1,15],[2,4,2],[3,5,3]]){
  p[0]=actor;p=sourceParty(data,p,3,[slot,id]);
 }
 c.m.set(p.subarray(6,10),0x7ac3);
 assert.deepEqual([...p.subarray(6,10)],[5,1,4,5]);
 c.m[0x78ba]=0x88;segment(c,0x80a3,0x80ab);
 assert.equal(c.m.slice(0x78f0,0x7902).some(Boolean),false);
 c.m[0x78ba]=8;segment(c,0x80a3,0x80ab);
 assert.deepEqual([...c.m.slice(0x78f0,0x7900)],[0,0,0,0, 0,2,0,0, 0,0,0,0, 1,0,0,0]);
 // The fourth actor touches NES display scratch, outside the skill inputs.
 assert.deepEqual([...c.m.slice(0x7900,0x7902)],[0,1]);
 c.call(0x81c3);
 assert.deepEqual([...c.m.slice(0x7ac3,0x7ac7)],[255,255,255,255]);
 segment(c,0x80a3,0x80ab);
 assert.equal(c.m[0x78f5],2);
});

if(process.env.FF3_HOST_CC)test('all 7^4 confirmed slot combinations agree with ROM, wrap on byte overflow and leave adjacent WRAM cache untouched',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-meter-'));
 try{
  const c=battleCpu(data,0x1a),cases=[],expected=[];
  const domain=[0,1,2,3,4,5,255];
  for(const a of domain)for(const b of domain)for(const d of domain)for(const e of domain){
   const slots=[a,b,d,e],start=Buffer.from(Array.from({length:16},(_,i)=>(cases.length+i)%3?255:254));
   c.m.set(start,0x78f0);c.m.set(slots,0x7ac3);
   c.call(0x8271);
   cases.push(Buffer.from([...slots,...start]));
   expected.push(Buffer.from(c.m.subarray(0x78f0,0x7900)));
  }
  await fs.writeFile(path.join(dir,'rows.bin'),Buffer.concat(cases));
  await fs.writeFile(path.join(dir,'meter.c'),`#include <stdio.h>
#include "battle-party.h"
int main(void){
 FILE*in=fopen("rows.bin","rb"),*out=fopen("result.bin","wb");
 uint8_t slots[4],space[19]={42};
 if(!in||!out)return 1;
 while(fread(slots,1,4,in)==4){
  if(fread(space+1,1,16,in)!=16)return 2;
  space[17]=85;space[18]=170;
  ff3_party_count_slots(space+1,slots);
  if(space[0]!=42||space[17]!=85||space[18]!=170)return 3;
  if(fwrite(space+1,1,16,out)!=16)return 4;
 }
 return fclose(in)||fclose(out);
}`);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'meter.exe':'meter';
  const files=['meter.c',ROOT+'/src/battle-party.c'];
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/std:c11','/DSTATE_HOST','/I'+ROOT+'/src',...files,'/Fe:'+exe]:
   ['-std=c11','-DSTATE_HOST','-I'+ROOT+'/src',...files,'-o',exe];
  for(const [cmd,argv] of [[cc,args],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,argv,{cwd:dir,encoding:'utf8'});
   if(r.error)throw r.error;
   assert.equal(r.status,0,r.stdout+r.stderr);
  }
  const actual=await fs.readFile(path.join(dir,'result.bin'));
  assert.equal(actual.length,2401*16);
  for(const [i,b]of expected.entries())assert.deepEqual(actual.subarray(i*16,i*16+16),b,'Slots '+[...cases[i].subarray(0,4)]);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

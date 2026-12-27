import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {input,ROOT} from '../tools/source.mjs';
import {scriptAssets,scriptReference,scriptCases} from '../tools/battle-script-source.mjs';
import {battleCpu} from '../tools/battle-placement-source.mjs';
import {physicalRng} from '../tools/battle-physical-source.mjs';

// Run the turn boundary and attack dispatch in the supplied ROM. Only the
// graphics/death owners and playback wait are external to this calculation.
function afterPoison(data,second){
 const c=battleCpu(data,0x1a),r=0x7575;
 c.m.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
 c.m.set(physicalRng(data),0x7be3);c.m.set([17,73,239],0x15);
 for(let i=0;i<12;i++){
  const p=r+i*64;
  c.m[p+44]=i<4?i:(i-4)|128;c.m[p+3]=100;c.m[p+5]=160;
 }
 c.m[r+1]=2;
 const step=c.step.bind(c);
 c.step=function(){
  if([0x8ff7,0x8411,0xa458].includes(this.pc)){
   this.pc=((this.pop()|(this.pop()<<8))+1)&65535;return;
  }
  step();
 };
 c.call(0xba41);
 assert.equal(c.m[r+3],90);assert.equal(c.m[0x78d5],5);
 c.call(0x81c3);c.call(0x82ce);c.call(0x8213);
 c.m[r+2]=second;c.m.set([11,255,192],r+46);
 c.m[0x7acb]=c.m[0x7ac2]=0;c.call(0x9de4);
 assert.deepEqual([...c.m.slice(r+46,r+49)],[1,128,0]);
 return Buffer.from([c.m[0x78d5],c.m[0x7ec2],4,c.m[0x78d3],c.m[0x72],
  ...c.m.slice(0x78d6,0x78e4),...Array(10).fill(0)]);
}
const barrier=e=>e.state[23]===4&&[13,14].includes(e.state[24]);
test('BA41 -> 81C3/8213 -> 9DE4 sleep/paralysis inherits an action without a 9369 barrier',async()=>{
 const {data}=await input();
 for(const status of [0x98,0x58]){
  const seed=afterPoison(data,status),trace=scriptReference(data,seed);
  assert.deepEqual([...seed.slice(0,2)],[5,1]);
  assert.equal(trace.some(barrier),false);
  assert.deepEqual(trace.filter(e=>e.state[23]!==2).map(e=>e.state[24]),[9,12,4,255]);
 }
});

if(process.env.FF3_HOST_CC)test('live release agrees with the NES dispatcher for every script, escape, zero action and inherited status',async()=>{
 const {data}=await input(),cases=scriptCases(data);
 for(const status of [0x98,0x58])cases.push({seed:afterPoison(data,status)});
 const rows=cases.map(row=>{
  const events=scriptReference(data,row.seed,row);
  return '{ {' + [...row.seed] + '},'+events.filter(barrier).length+','+Number(!!row.early)+'}';
 });
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-chain-'));
 try{
  await fs.writeFile(path.join(dir,'battle-script-assets.h'),scriptAssets(data).header);
  await fs.writeFile(path.join(dir,'chain.c'),`#include <string.h>
#include <stdio.h>
#include "battle-script.h"
static const struct { uint8_t bytes[29],expects,early; } rows[]={
${rows.join(',\n')}
};
int main(void){
 for(unsigned i=0;i<sizeof(rows)/sizeof(rows[0]);i++){
  Ff3ActionScript s;
  unsigned seen=0;
  memcpy(&s,rows[i].bytes,sizeof(s));
  uint8_t required=ff3_script_commits(&s);
  if(!ff3_script_start(&s))return 1;
  while(!s.done){
   if(s.ticket>2048||s.error)return 2;
   if(s.kind==FF3_SCRIPT_GRAPHICS&&(s.op==13||s.op==14)){
    if(!required)return 5;
    seen++;required=ff3_script_commits(&s);
   }
   if(!ff3_script_ack(&s,s.ticket,s.kind==FF3_SCRIPT_BUTTON||rows[i].early))return 3;
  }
  if(required||seen!=rows[i].expects){
   fprintf(stderr,"case %u expected %u actual %u pending %u",i,rows[i].expects,seen,required);
   return 4;
  }
 }
 return 0;
}`);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'chain.exe':'chain';
  const files=['chain.c',ROOT+'/src/battle-script.c'];
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/std:c11','/DSTATE_HOST','/Zp1','/I'+ROOT+'/src','/I.',...files,'/Fe:'+exe]:
   ['-std=c11','-DSTATE_HOST','-fpack-struct=1','-I'+ROOT+'/src','-I.',...files,'-o',exe];
  for(const [cmd,argv] of [[cc,args],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,argv,{cwd:dir,encoding:'utf8'});
   if(r.error)throw r.error;
   assert.equal(r.status,0,r.stdout+r.stderr);
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

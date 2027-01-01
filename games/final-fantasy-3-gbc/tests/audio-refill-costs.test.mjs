import test from 'node:test';import assert from 'node:assert/strict';import {refillCosts} from '../tools/audio-refill-costs.mjs';
test('refill bursts partition audio service and retain worst wait phase',()=>{
 const p=[{costs:{audioService:1000}}],s='refill-cost:1,25,10,8388608,4194304,100,140,2,31';
 const [r]=refillCosts(s+'\n'+s,p);assert.equal(r.maxMs,500);assert.equal(r.phases[0].phase,9);assert.equal(r.phases[0].transfer,true);
 assert.throws(()=>refillCosts('',p),/Complete/);assert.throws(()=>refillCosts(s,[{costs:{audioService:1001}}]),/Complete/);
 assert.throws(()=>refillCosts(s.replace('4194304','8388609'),p),/domain/);
});

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

test('B7A9 and BCB1 stop polling only until refill, request or OAM publication',{skip:!process.env.FF3_HOST_CC},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-wait-'));
 try{
  const source=await fs.readFile('src/audio-native.c','utf8');
  const fn=source.match(/^void ff3_effect_wait\(void\)[\s\S]*?^\}/m)[0].replace('__asm halt __endasm;','irq();');
  await fs.writeFile(path.join(dir,'wait.c'),`
#include <assert.h>
#include <stdint.h>
#define NONBANKED
#define FF3_AUDIO_AHEAD 205
static uint16_t now,prepare_due,lead,stop,request_at,elapsed,service_at[80];
static uint8_t party_pending,native_request,cache_request,calls,flip,held;
static uint16_t ff3_clock_now(void){return now;}
static void irq(void){
 now++;elapsed++;assert(elapsed<=stop);
 if(elapsed==request_at)native_request=1;
 if(elapsed==stop)party_pending=0;
}
static void ff3_native_service(void){
 assert(calls<80);
 service_at[calls++]=elapsed;
 if((int16_t)(prepare_due-now)<=lead)prepare_due+=34;
 if(!held)native_request=0;
 if(flip)party_pending=0;
}
${fn}
int main(void){
 for(cache_request=2;cache_request<=3;cache_request++){
  lead=cache_request==2?205:274;
  for(int wrap=0;wrap<2;wrap++)for(stop=1;stop<=73;stop++)for(request_at=1;request_at<=74;request_at++){
   party_pending=1;calls=elapsed=native_request=0;
   now=wrap?65521:100;prepare_due=now+lead+3;
   ff3_effect_wait();
   int next=0;
   for(int n=0;n<stop;n++)if(!n||n==request_at||n%34==3)assert(next<calls&&service_at[next++]==n);
   assert(calls==next&&elapsed==stop);
  }
 }
 // A request already seen by the producer may remain posted through
 // several sweep-only packets. Do not wake on every timer IRQ.
 held=party_pending=native_request=1;calls=elapsed=0;request_at=0;
 now=65522;stop=72;cache_request=2;lead=205;prepare_due=now+lead+4;
 ff3_effect_wait();assert(calls==3&&service_at[1]==4&&service_at[2]==38);
 party_pending=flip=1;elapsed=calls=0;ff3_effect_wait();assert(calls==1&&!elapsed);
 return 0;
}`);
  const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc)),exe=msvc?'wait.exe':'wait';
  for(const [cmd,args]of [[cc,msvc?['/nologo','/std:c11','wait.c','/Fe:'+exe]:['-std=c11','wait.c','-o',exe]],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});
   assert.equal(r.status,0,r.stdout+r.stderr+(r.error??''));
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

// Exercise the real mapped converter beside the unbanked scalar model.
// Both see the same channel writes, including clocks with no new VM tick.
test('paired pitch page restores the caller, preserves sweep clocks and all writes',{skip:!process.env.FF3_HOST_CC},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-pitch-'));
 try{
  const native=await fs.readFile('src/audio-native.c','utf8');
  const masks=native.match(/^const uint8_t ff3_output_masks.*$/m)[0];
  const backend=await fs.readFile('src/audio-output.c','utf8');
  const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc));
  const outputs=[];
  for(const mode of [0,1,2]){
   const mapped=mode!==0,sparse=mode===2;
   const stem=sparse?'sparse':mapped?'mapped':'scalar',exe=stem+(msvc?'.exe':'');
   await fs.writeFile(path.join(dir,stem+'.c'),`
#include <assert.h>
#include <stdio.h>
#include <stdint.h>
#include "audio-engine.h"
#define NONBANKED
static unsigned bank,changes;
#define CURRENT_BANK bank
#define SWITCH_ROM(b) (changes++,bank=(b))
${mapped?'#define FF3_AUDIO_FAST\n#define FF3_PAIRED\n'+masks:''}
${sparse?'#define FF3_SCENE_LAYOUT':''}
FF3AudioState ff3_state;
${backend}
const uint8_t text_audio_bank6[]={${Array.from({length:4128},(_,i)=>(i*57+(i>>3))&(i<4096&&i%2?7:255))}};
uint16_t ff3_pitch_lookup(uint16_t t){assert(t<2048);return text_audio_bank6[2*t]|(text_audio_bank6[2*t+1]<<8);}
uint8_t ff3_noise_lookup(uint8_t p){assert(p<16);return text_audio_bank6[4096+p];}
static uint32_t trace,seen,repeats;
static uint8_t last[20];
void ff3_gb_repeat(void){
 assert(bank==6);repeats++;trace=trace*65599u+65536u;
}
void ff3_gb_write(uint8_t r,uint8_t v){
 assert(bank==${mapped?6:93});
 if((r==3||r==8||r==12||r==13)&&(seen&(1u<<r))&&last[r]==v){
  assert(!${Number(sparse)});trace=trace*65599u+65536u;
 }else trace=trace*65599u+r*256u+v;
 last[r]=v;seen|=1u<<r;
}
int main(void){
 uint32_t state=123;
 bank=93;ff3_backend_reset();
 for(unsigned i=0;i<65536;i++){
  if(!(i&1023)){ff3_backend_reset();seen=0;}
  state=state*1664525u+1013904223u;
  if(i%3){
   unsigned r=(state>>16)%24;
   uint8_t v=state>>24;
   ff3_state.apu[r]=v;ff3_backend_write(r,v);
  }
  if(i%29==0)ff3_backend_restore();
  ff3_backend_sweep();
  changes=0;
  unsigned swaps=dirty?${mapped?2:0}:0;
  ff3_backend_flush(i%31==0);
  assert(bank==93&&changes==swaps&&!dirty&&!trigger);
  printf("%u %u %u %u %u %u %u %u\\n",trace,period_lo[0],period_hi[0],period_lo[1],period_hi[1],divider[0],divider[1],ff3_pop_seen);
  ff3_pop_seen=0;
 }
 assert(${Number(sparse)} ? repeats>1000 : repeats==0);
 return 0;
}`);
   const inc=path.resolve('src');
   const build=spawnSync(cc,msvc?['/nologo','/std:c11','/I'+inc,stem+'.c','/Fe:'+exe]:['-std=c11','-I'+inc,stem+'.c','-o',exe],{cwd:dir,encoding:'utf8'});
   assert.equal(build.status,0,build.stdout+build.stderr+(build.error??''));
   const r=spawnSync(path.join(dir,exe),[],{cwd:dir,maxBuffer:8e6});
   assert.equal(r.status,0,String(r.stderr));
   outputs.push(r.stdout);
  }
  assert.ok(outputs[0].length&&outputs[0].equals(outputs[1])&&outputs[0].equals(outputs[2]));
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

import {input} from '../tools/source.mjs';
import {makeEngineFixtures} from '../tools/engine-fixtures.mjs';

// Compare the actual paired dispatch and the callback path against the same
// 6502 execution, including each RAM byte, APU shadow and ordered write.
test('81E6 and 857D direct channel calls retain the 8003 trace',{skip:!process.env.FF3_HOST_CC},async()=>{
 const {data,rom}=await input(),f=makeEngineFixtures(data);
 const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc));
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-tick-'));
 try{
  assert.ok(f.cases.length>0&&f.cases.length<65536);
  const fixture=path.join(dir,'ticks.bin');
  await fs.writeFile(fixture,f.data);
  const files=['engine-test','engine','control','channel','music'].map(x=>path.resolve('src/audio-'+x+'.c'));
  for(const direct of [false,true]){
   const stem=direct?'paired':'callbacks',exe=stem+(msvc?'.exe':'');
   const defs=['ENGINE_HOST',...(direct?['FF3_PAIRED','FF3_SINGLE_ENGINE','FF3_EFFECTS','FF3_AUDIO_FAST']:[])];
   const args=msvc?['/nologo','/std:c11',...defs.map(x=>'/D'+x),...files,'/Fe:'+exe]:
    ['-std=c11',...defs.map(x=>'-D'+x),...files,'-o',exe];
   const opts={cwd:dir,encoding:'utf8'};
   const build=spawnSync(cc,args,opts);
   assert.equal(build.status,0,build.stdout+build.stderr+(build.error??''));
   const r=spawnSync(path.join(dir,exe),[path.resolve(rom),fixture,String(f.cases.length)],opts);
   assert.equal(r.status,0,stem+' '+r.stdout+r.stderr);
   assert.ok(r.stdout.startsWith('PASS '+f.cases.length+'/'));
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

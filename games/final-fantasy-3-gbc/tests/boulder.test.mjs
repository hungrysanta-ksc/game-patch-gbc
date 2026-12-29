import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {input} from '../tools/source.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {auditBoulder,boulderFrames,boulderHeader} from '../tools/boulder.mjs';

test('B6B4 / 9AB8 preserve all 128 DMAs and dismount after the final update',async()=>{
 const {data}=await input(),cases=[];
 const header=boulderHeader(data);
 let maximum=0;
 for(const y of [54,55])for(const d of [1,2,4,8])for(const clock of [0,1,4,5]){
  const c=stateCpu(data),m=c.m;
  m[0x6020]=0xa5;m[0x602f]=5;
  c.y=m[0x42]=m[0x46]=5;m[0x33]=d;m[0xf0]=clock;
  m[0x27]=82-7;m[0x28]=y-7;c.call(0xd8d3);c.call(0xd537);
  const initial=Buffer.alloc(160);
  for(let i=0;i<m[38];i+=4){
   const [py,t,a,px]=m.subarray(512+i,516+i);
   initial.set([py-31,px-32,t>=192?t-64:t>=144?t-132:t,12+((a&192)>>1)],i);
  }
  const pages=boulderFrames(data,initial);
  assert.equal(pages.length,128);
  for(const page of pages){
   const line=new Uint8Array(168);
   for(let i=0;i<160;i+=4){
    if(!page[i])continue;
    assert.ok(page[i]>8&&page[i]<160&&page[i+1]&&page[i+1]<168);
    for(let k=0;k<8;k++)line[page[i]+k]++;
   }
   maximum=Math.max(maximum,...line.subarray(16,160));
  }
  c.banks[0]=58;c.call(0x9acc);
  assert.equal(m[0x42]|m[0x46],0);
  cases.push(initial,...pages,Buffer.from(m.subarray(0x6000,0x6400)));
 }
 assert.equal(maximum,9);
 if(process.env.FF3_HOST_CC)await compareC(header,Buffer.concat(cases));
});

test('FF46 audit checks the last pending propeller pose, holds, and lost or damaged pages',async()=>{
 const {data}=await input();
 const flight=clock=>{
  const c=stateCpu(data),m=c.m,o=Buffer.alloc(160);
  c.y=m[0x42]=5;m[0xf0]=clock;m[0x33]=2;m[0x6020]=1;
  m[0x27]=75;m[0x28]=48;c.call(0xd8d3);c.call(0xd537);
  for(let i=0;i<m[38];i+=4){
   const [y,t,a,x]=m.subarray(512+i,516+i);
   o.set([y-31,x-32,t>=192?t-64:t>=144?t-132:t,12+((a&192)>>1)],i);
  }
  return o;
 };
 const old=flight(214),current=flight(216),frames=boulderFrames(data,current);
 assert.notDeepEqual(old,current);
 const run=rows=>auditBoulder(data,'boulder-prior:'+old.toString('hex')+'\nboulder-dma:1:'+
  rows.map(([t,page])=>'239:'+t+':'+page.toString('hex')).join(','));
 const rows=[[216,current],...frames.map((o,t)=>[t,o]),[128,frames[127]]];
 rows.splice(2,0,rows[1]);
 assert.deepEqual(run(rows),{frames:128,held:2,peak:9});
 assert.throws(()=>run(rows.filter(([t])=>t!==47)),/9B5D transfer/);
 const damaged=Buffer.from(current);damaged[0]++;
 assert.throws(()=>run([[216,damaged],...rows.slice(1)]),/D8D3/);
 const broken=Buffer.from(frames[0]);broken[159]^=1;
 assert.throws(()=>run([rows[0],rows[1],[0,broken],...rows.slice(3)]),/9B5D transfer/);
});

// The host shim replaces only GBC registers, DMA and the external
// callbacks. Compare the production state updates and all OAM bytes.
async function compareC(header,bytes){
 const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc));
 const root=await fs.realpath(os.tmpdir()),dir=await fs.mkdtemp(path.join(root,'ff3-blast-'));
 const exe=process.platform==='win32'?'blast.exe':'blast';
 function run(program,args){
  const result=spawnSync(program,args,{cwd:dir,encoding:'utf8'});
  if(result.error)throw result.error;
  assert.equal(result.status,0,result.stdout+result.stderr);
 }
 try{
  const unit=await fs.readFile(new URL('../src/boulder.c',import.meta.url),'utf8');
  const body=unit.slice(unit.indexOf('static void advance_pieces'));
  assert.ok(body.includes('void ff3_boulder(void) BANKED'));
  await fs.writeFile(path.join(dir,'frames.bin'),bytes);
  await fs.writeFile(path.join(dir,'blast.c'),`#include <stdio.h>
#include <stdint.h>
#include <string.h>
#include <stdlib.h>
#define BANKED
${header}
struct{uint8_t world,vehicle,oam_page,render_busy,frame,error,render_dirty,camera_x,camera_y,draws;}field;
uint8_t world_oam_clock,field_oam[160],shadow_OAM[160],text_staging[256],ff3_game_state[1024],
 _shadow_OAM_base,object_oam_count,object_line_peak;
FILE *in;
void ff3_native_service(void){}
void ff3_guest_reset(void){}
void ff3_field_flush(void){}
void ff3_field_publish(uint8_t page,uint8_t x,uint8_t y){
 uint8_t expected[160],*actual=page==0xdc?field_oam:shadow_OAM;
 if(fread(expected,1,160,in)!=160||world_oam_clock!=field.draws||page==_shadow_OAM_base||
    field.vehicle!=5||!field.render_busy||object_line_peak>10||object_oam_count>40)exit(2);
 int n=0,peak=0,lines[168]={0};
 for(int i=0;i<160;i+=4)if(actual[i]){
  n++;for(int y=actual[i];y<actual[i]+8;y++)if(y>=16&&y<160&&++lines[y]>peak)peak=lines[y];
 }
 if(n!=object_oam_count||peak!=object_line_peak)exit(8);
 for(int i=0;i<160;i++)if(expected[i]!=actual[i]){
  printf("clock=%d byte=%d expected=%d actual=%d",field.draws,i,expected[i],actual[i]);exit(3);
 }
 _shadow_OAM_base=page;
}
${body}
int main(void){
 uint8_t state[1024];
 in=fopen("frames.bin","rb");if(!in)return 1;
 for(int i=0;i<32;i++){
  field.vehicle=5;field.draws=0;
  field.oam_page=_shadow_OAM_base=i&1?0xdc:0xc0;
  if(fread(i&1?field_oam:shadow_OAM,1,160,in)!=160)return 4;
  memset(ff3_game_state,0,1024);ff3_game_state[32]=0xa5;ff3_game_state[47]=5;
  ff3_boulder();
  if(field.error||field.vehicle||field.render_busy||field.draws!=128||field.frame!=128)return 5;
  if(fread(state,1,1024,in)!=1024||memcmp(state,ff3_game_state,1024))return 6;
 }
 return fgetc(in)==EOF?0:7;
}`);
  run(cc,msvc?['/nologo','/std:c11','blast.c','/Fe:'+exe]:['-std=c11','blast.c','-o',exe]);
  run(path.join(dir,exe),[]);
 }finally{
  assert.equal(path.dirname(await fs.realpath(dir)),root);
  await fs.rm(dir,{recursive:true});
 }
}

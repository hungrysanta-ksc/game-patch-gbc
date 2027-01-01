import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import test from 'node:test';import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {R,resultSeed,sourceResult} from '../tools/battle-result-source.mjs';
import {fightSeed,sourceFight} from '../tools/battle-fight-source.mjs';
test('source commit retains failed-spell flags while rejecting wrong actor identity',async()=>{
 const {data}=await input(),s=resultSeed();s[R.actor]=4;s[R.target]=0;s[4*64+48]=0;
 const plain=sourceResult(data,s,0);
 for(const flag of [8,16,24]){const marked=Buffer.from(s);marked[4*64+44]|=flag;const actual=sourceResult(data,marked,0),expected=Buffer.from(plain.state);expected[4*64+44]|=flag;assert.deepEqual(actual.state,expected);assert.deepEqual(actual.counters,plain.counters);}
 for(const flag of [129,160]){const bad=Buffer.from(s);bad[4*64+44]=flag;assert.throws(()=>sourceResult(data,bad,0),/caller record flags/);}
 s[4*64+44]|=16;assert.throws(()=>sourceResult(data,s,2),/caller record flags/);
});
test('source outcomes preserve escape and defeat precedence, and use committed status rather than HP',async()=>{
 const {data}=await input();const s=resultSeed();s[R.remaining]=0;assert.equal(sourceResult(data,s,4).state[R.result],64);
 for(let i=0;i<4;i++){s[i*64+1]=i%2?64:128;s.writeUInt16LE(9999,i*64+3);}assert.equal(sourceResult(data,s,4).state[R.result],128);
 s[R.result]=2;assert.equal(sourceResult(data,s,4).state[R.result],2);
 s[R.result]=0;s[R.remaining]=1;s[1]=0;s.writeUInt16LE(0,3);assert.equal(sourceResult(data,s,4).state[R.result],0);
});
test('source run checks confusion in every slot; unconditional escape still obeys the battle flag',async()=>{
 const {data}=await input();for(const op of [2,3])for(let i=0;i<4;i++){
  const s=resultSeed();s[R.first]=1;s[i*64+2]=32;const r=sourceResult(data,s,op);assert.equal(r.state[R.message],31);assert.equal(r.state[R.result],0);
 }
 const s=resultSeed();assert.equal(sourceResult(data,s,3).state[R.result],2);s[R.flags]=1;assert.equal(sourceResult(data,s,3).state[R.message],31);
});
test('escape consumes no probability roll, normal run consumes rng1 even when first-strike bypasses failure',async()=>{
 const {data}=await input(),s=resultSeed();s[R.first]=1;
 assert.deepEqual([...sourceResult(data,s,3).counters],[17,0,239]);assert.deepEqual([...sourceResult(data,s,2).counters],[17,1,239]);
});
test('lethal source calculation stages status; victory waits for original graphics removal count',async()=>{
 const {data}=await input(),f=fightSeed();f[48]=128;f[23]=f[28]=8;f[24]=f[29]=100;f[97]=f[98]=f[40]=0;f.writeUInt16LE(1,67);
 const hit=sourceFight(data,f),s=resultSeed();s.set(hit.state.subarray(0,64));s.set(hit.state.subarray(64,128),256);s.set(hit.state.subarray(161,163),R.actorStatus);s.set(hit.state.subarray(163,165),R.targetStatus);
 assert.equal(s[257]&128,0);assert.equal(sourceResult(data,s,4).state[R.result],0);
 const committed=sourceResult(data,s,0).state;assert.ok(committed[257]&128);assert.ok(committed[R.dead]&128);assert.equal(sourceResult(data,committed,4).state[R.result],0);
 committed[R.remaining]=0;assert.equal(sourceResult(data,committed,4).state[R.result],64);
});
test('monster status commit retains the original destructive E8 mask and cannon skips near-fatal refresh',async()=>{
 const {data}=await input(),s=resultSeed();s[257]=0x17;s[R.targetStatus]=0x20;s[R.near]=0xa5;
 const r=sourceResult(data,s,1).state;assert.equal(r[257],0xa0);assert.equal(r[R.dead],0xa0);assert.equal(r[R.near],0xa5);
 s[R.actor]=255;assert.deepEqual(sourceResult(data,s,1).state.subarray(0,816),r.subarray(0,816));
});

// Exercise the actual staging helper with poisoned scratch, not a
// second implementation of the sparse read and write offsets.
test('9369 sparse commit matches a full record round trip including HP, summon and cannon',
 {skip:!process.env.FF3_HOST_CC},async()=>{
 const src=async name=>fs.readFile('src/battle-'+name+'.c','utf8');
 const [live,result,command,ailment]=await Promise.all(['live-command','result','command','ailment'].map(src));
 const section=(s,re)=>{const match=s.match(re);assert.ok(match);return match[0];};
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-status-'));
 try{
  await fs.writeFile(path.join(dir,'status.c'),`
#define STATE_HOST
#include <assert.h>
#include <stddef.h>
#include <string.h>
#include "battle-result.h"
#include "battle-animation.h"
static Ff3BattleResult store,scratch;
#define battle_result (&scratch)
static unsigned bytes[2];
static uint8_t transfer(uint16_t offset,void *p,uint16_t n,uint8_t write){
 assert(offset+n<=sizeof store&&write<=1);
 uint8_t *q=(uint8_t*)&store+offset;
 if(write)memcpy(q,p,n);else memcpy(p,q,n);
 bytes[write]+=n;return 1;
}
${section(live,/^static uint8_t status_io\([\s\S]*?^\}/m)}
${section(result,/^static void status\([\s\S]*?^uint8_t ff3_result_status\([\s\S]*?^\}/m)}
${section(ailment,/^void ff3_status_normalize\([\s\S]*?^\}/m)}
${section(command,/^static void display\(.*$/m)}
${section(command,/^uint8_t ff3_command_commit\([\s\S]*?^\}/m)}
int main(void){
 for(int v=0;v<256;v++)for(int actor=0;actor<12;actor++)
 for(int mode=0;mode<8;mode++){
  Ff3Animation a={0},b={0};
  for(unsigned i=0;i<sizeof store;i++)((uint8_t*)&store)[i]=(uint8_t)(i*37+v);
  store.actor=actor;store.target=(mode&1)?128:0;store.result=v==255?2:0;
  a.summon=b.summon=(mode>>1)&1;
  Ff3BattleResult full=store;
  memset(&scratch,v^0xff,sizeof scratch);bytes[0]=bytes[1]=0;
  assert(status_io(0));
  for(int j=0;j<4;j++)assert(!memcmp(scratch.records[j]+3,full.records[j]+3,4));
  assert(ff3_command_commit(&full,&a,mode>>2));
  assert(ff3_command_commit(&scratch,&b,mode>>2));
  assert(status_io(1));
  assert(bytes[0]==96&&bytes[1]==33);
  assert(!memcmp(&a,&b,sizeof a)&&!memcmp(&full,&store,sizeof store));
 }
 return 0;
}
`);
  const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc));
  const exe=msvc?'status.exe':'status',inc=path.resolve('src');
  const args=msvc?['/nologo','/std:c11','/I'+inc,'status.c','/Fe:'+exe]:['-std=c11','-I'+inc,'status.c','-o',exe];
  for(const [cmd,options]of [[cc,args],[path.join(dir,exe),[]]]){
   const run=spawnSync(cmd,options,{cwd:dir,encoding:'utf8'});
   assert.equal(run.status,0,run.stdout+run.stderr);
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

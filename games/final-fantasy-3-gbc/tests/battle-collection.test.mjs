import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import test from 'node:test';import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';import {collectionCases,collectionSeed,sourceCollection,COLLECTION as K} from '../tools/battle-collection-source.mjs';
import {sourceCommand} from '../tools/battle-command-source.mjs';
import {sourceCommandCast,commandCastSeed,Q} from '../tools/battle-command-cast-source.mjs';
import {R} from '../tools/battle-result-source.mjs';
test('learned selection leaves MP untouched until 9E5F chooses cancellation or 9F33',async()=>{
 const {data}=await input();
 for(let actor=0;actor<4;actor++)for(const id of [37,43]){
  const at=actor*64,level=7-Math.floor(id/7),mp=at+7+level;
  const b=collectionSeed(),cast=commandCastSeed(data,id,{actor,enemy:true,mask:128});
  b.set(cast.subarray(0,828));b.fill(0,at+46,at+49);
  b[K.ui]=actor;b[K.ui+1]=0;b[K.ui+2+actor]=21;b[K.op]=9;b.set([id,128,128],K.args);
  b[mp]=0;assert.deepEqual(sourceCollection(data,b),{ok:0,state:b});
  b[mp]=3;
  const r=sourceCollection(data,b);assert.equal(r.ok,1);assert.equal(r.state[mp],3);
  assert.deepEqual([...r.state.subarray(at+46,at+49)],[id+200,128,128]);
  cast.set(r.state.subarray(0,828));cast[R.actor]=actor;cast[Q.level]=level;
  const live=sourceCommandCast(data,cast);assert.equal(live.ok,1);assert.equal(live.state[mp],2);
  const s=cast.subarray(0,828);s[at+1]=128;s.writeUInt16LE(0,at+3);
  const dead=sourceCommand(data,{s,f:r.state.subarray(K.fight,K.ui),counters:[17,0,239]});
  assert.equal(dead.ok,1);assert.equal(dead.s[at+46],0);assert.equal(dead.call[0],0);
  assert.deepEqual(dead.s.subarray(at+7,at+15),s.subarray(at+7,at+15));
  assert.deepEqual([...dead.counters],[17,0,239]);
 }
});
test('collector uses current records, restores guard defense and returns a pending item once',async()=>{
 const {data}=await input(),b=collectionSeed();b[35]=99;b[K.fight+130]=10;b[63]=152;b[K.bag]=152;b[K.bag+32]=1;
 const r=sourceCollection(data,b);assert.equal(r.ok,1);assert.equal(r.state[35],10);assert.equal(r.state[K.fight+130],0);assert.equal(r.state[63],0);assert.equal(r.state[K.bag+32],2);
 r.state[K.op]=1;const twice=sourceCollection(data,r.state);assert.equal(twice.state[K.bag+32],2);assert.deepEqual(twice.state.subarray(3,35),b.subarray(3,35));
});
test('all asleep reaches ready without inventing individual automatic actions',async()=>{
 const {data}=await input(),b=collectionSeed();for(let i=0;i<4;i++)b[i*64+2]=64;const r=sourceCollection(data,b);assert.equal(r.state[K.ui+1],1);assert.equal(r.state[K.ui],4);
 const other=collectionSeed();other[2]=32;const a=sourceCollection(data,other);assert.equal(a.state[K.ui+1],2);a.state[K.op]=4;assert.equal(sourceCollection(data,a.state).ok,0);
});
test('full inventory rejects return before any canonical or UI mutation; equipped return does not add stock',async()=>{
 const {data}=await input(),b=collectionSeed();b[63]=199;for(let i=0;i<32;i++){b[K.bag+i]=i+1;b[K.bag+32+i]=1;}
 const bad=sourceCollection(data,b);assert.equal(bad.ok,0);assert.deepEqual(bad.state,b);b[62]=1;const r=sourceCollection(data,b);assert.equal(r.ok,1);assert.deepEqual(r.state.subarray(K.bag,K.op),b.subarray(K.bag,K.op));assert.equal(r.state[62],0);assert.equal(r.state[63],0);
});
test('confirmation returns every reservation, counts run commands, and cannot be repeated',async()=>{
 const {data}=await input(),b=collectionSeed();b[K.ui+1]=1;b[K.ui+54]=255;b[K.op]=5;b[63]=152;b[127]=152;b[46]=6;b[110]=7;
 const r=sourceCollection(data,b);assert.equal(r.ok,1);assert.equal(r.state[K.bag],152);assert.equal(r.state[K.bag+32],2);assert.equal(r.state[K.fight+134],2);assert.equal(r.state[K.ui+54],0);assert.equal(r.state[K.ui+1],5);assert.equal(sourceCollection(data,r.state).ok,0);
});

test('turn entry restores all four guards before skipping dead, stone, asleep or jumping members',async()=>{
 const {data}=await input();for(const [s1,s2]of [[128,0],[64,0],[0,64],[0,1],[0,32]]){const b=collectionSeed();b[K.op]=6;for(let i=0;i<4;i++){b[i*64+1]=s1;b[i*64+2]=s2;b[i*64+35]=99;b[K.fight+130+i]=i?i*40:0;}
  const r=sourceCollection(data,b);assert.equal(r.ok,1);assert.deepEqual([0,1,2,3].map(i=>r.state[i*64+35]),[99,40,80,120]);assert.deepEqual([...r.state.subarray(K.fight+130,K.fight+134)],[0,0,0,0]);
 }
});
test('turn entry restores skipped suffix unlike local collector reentry and rejects repeats',async()=>{
 const {data}=await input(),b=collectionSeed();b[193]=64;b[227]=99;b[K.fight+133]=42;const local=sourceCollection(data,b);assert.equal(local.state[227],99);b[K.op]=6;const turn=sourceCollection(data,b);assert.equal(turn.state[227],42);assert.equal(sourceCollection(data,turn.state).ok,0);
});
test('failed turn entry leaves all saved defenses and records atomic',async()=>{
 const {data}=await input(),b=collectionSeed();b[K.op]=6;b[63]=199;b[K.fight+133]=42;b[227]=99;for(let i=0;i<32;i++){b[K.bag+i]=i+1;b[K.bag+32+i]=1;}
 const r=sourceCollection(data,b);assert.equal(r.ok,0);assert.deepEqual(r.state,b);
});

test('986F manual selection keeps enemies and hit scratch resident in WRAM5',{skip:!process.env.FF3_HOST_CC},async()=>{
 const {data}=await input(),cases=collectionCases(data);
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-selection-'));
 try{
  const extract=async(file,name)=>(await fs.readFile('src/'+file+'.c','utf8')).match(
   new RegExp('^(?:static )?(?:void|uint8_t) '+name+'\\([\\s\\S]*?^\\}','m'))[0];
  const fixture=[];
  for(const {state} of cases){
   const {ok,state:expected}=sourceCollection(data,state);
   fixture.push(state,Buffer.from([ok]),expected);
  }
  await fs.writeFile(path.join(dir,'cases.bin'),Buffer.concat(fixture));
  await fs.writeFile(path.join(dir,'manual.c'),`
#include <assert.h>
#include <stdio.h>
#include <stddef.h>
#include <string.h>
#define STATE_HOST
#define FF3_PAIRED
#define NONBANKED
#include "battle-collection.c"
#include "battle-party.c"
#include "inventory.c"
${await extract('battle-ailment','ff3_status_normalize')}
${await extract('battle-command-cast','ff3_command_reservations')}
static Ff3BattleResult work;
static Ff3Fight hit;
#define battle_result (&work)
#define fight (&hit)
static uint8_t ram[1024];
static uint8_t transfer(uint16_t at,void*p,uint16_t n,uint8_t write){
 assert(at+n<=sizeof ram);
 if(write)memcpy(ram+at,p,n);else memcpy(p,ram+at,n);
 return 1;
}
${await extract('battle-live-command','selection_io')}
int main(void){
 FILE*f=fopen("cases.bin","rb");
 uint8_t b[1126],expected[1126],ok;
 assert(f&&sizeof(work)==828&&sizeof(hit)==175&&sizeof(Ff3Party)==55);
 for(int i=0;i<${cases.length};i++){
  assert(fread(b,1,1126,f)==1126);
  int want=fgetc(f);assert(fread(expected,1,1126,f)==1126);
  memcpy(ram,b,828);memcpy(ram+832,b+828,175);
  memset(&work,0xa5,sizeof work);memset(&hit,0xa5,sizeof hit);
  assert(selection_io(0));
  assert(work.records[4][0]==0xa5&&hit.target[0]==0xa5);
  ok=ff3_collection(&work,&hit,b+1058,(Ff3Party*)(b+1003),b[1122],b+1123);
  assert(ok==want);
  if(ok&&b[1122]!=3)assert(selection_io(1));
  memcpy(b,ram,828);memcpy(b+828,ram+832,175);
  assert(!memcmp(b,expected,sizeof b));
 }
 fclose(f);return 0;
}
`);
  const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc)),exe=msvc?'manual.exe':'manual';
  const src=path.resolve('src');
  for(const [cmd,args]of [[cc,msvc?['/nologo','/std:c11','/I'+src,'manual.c','/Fe:'+exe]:['-std=c11','-I'+src,'manual.c','-o',exe]],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});assert.equal(r.status,0,r.stdout+r.stderr);
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

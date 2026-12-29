import {test} from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {storageArt} from '../tools/field-menu-source.mjs';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {makeMapAssets,convertTiles} from '../tools/map-assets.mjs';
import {placement} from '../tools/object-assets.mjs';
import {urAssets,itemMasks,shopMasks,surfaceShopKey,dogaShops} from '../tools/ur-town.mjs';
import {eventTextHeader} from '../tools/battle-victory-source.mjs';

const {data,local}=await input();
const {groups}=makeMapAssets(data,{verify:false});
const record=id=>0x50010+data.readUInt16LE(0x58410+2*id);
const script=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
function event(id,...bits){
 const c=stateCpu(data),p=record(id);
 c.m.set(data.subarray(p,p+64),0x7b00);
 for(const bit of bits)c.m[0x6020+(bit>>3)]|=1<<(bit&7);
 c.call(0x9319);
 return c.m[0x6c];
}
function objects(room){
 const rows=placement(data,groups.properties[256+room][4]).data;
 return Array.from({length:rows.length/4},(_,i)=>[...rows.subarray(4*i,4*i+3)]);
}

test('Doga vendors use B220 stock and prices, excluding the four storage objects',()=>{
 const {shops,beds}=urAssets(data,dogaShops);
 assert.deepEqual(beds,[]);
 assert.equal(surfaceShopKey(58),255);
 assert.deepEqual(objects(58).filter(r=>r[0]>=227),[
  [252,21,20],[253,22,20],[254,21,21],[255,22,21],[247,14,25],[227,2,25]
 ]);
 assert.deepEqual(shops.map(s=>[s.map,s.id,s.type]),[[255,247,10],[255,227,9]]);
 const masks=shopMasks(data,shops);
 for(const [i,s] of shops.entries()){
  const c=stateCpu(data),m=c.m,p=record(s.id);
  m.set(data.subarray(p,p+9),0x7b00);
  c.call(0xb220);
  assert.deepEqual(s.list,[...m.subarray(0x7b80,0x7b88)]);
  c.banks=[52,53,62,63];
  for(const [j,item] of s.list.entries()){
   assert.equal(m[0x7ba8+j]+256*m[0x7bb0+j]+65536*m[0x7bb8+j],data.readUInt16LE(0x21e10+2*item));
   for(let job=0;job<22;job++){
    m[0x6100]=job;c.a=item;c.x=0;c.call(0x8009);
    assert.equal(!!(masks[i*24+j*3+(job>>3)]&(1<<(job&7))),!c.a);
   }
  }
 }
});

test('Doga water pots select revival and HP/MP separately, retaining original status rules',()=>{
 assert.deepEqual(objects(59).filter(r=>r[0]>=192),[[193,5,4],[192,5,3]]);
 const revive=event(192),restore=event(193);
 assert.deepEqual([revive,restore],[148,149]);
 assert.deepEqual(script(revive).map(o=>o.op),[240,248,239,248,232,223,226,226,255]);
 assert.deepEqual(script(restore).map(o=>o.op),[240,248,239,248,212,213,226,226,255]);
 for(const resurrect of [false,true]){
  const c=stateCpu(data),m=c.m;c.banks=[58,59,62,63];
  for(const [i,status] of [0x82,0x46,0x02,0].entries()){
   const a=0x6100+64*i;m[a+2]=status;
   m[a+12]=i?19:0;m[a+14]=i+1;m[a+15]=2;
   for(let j=0;j<8;j++)m[a+49+2*j]=8-j;
  }
  if(resurrect){
   m[0x71]=script(revive).find(o=>o.op===232).operand;
   c.call(0xb7b0);c.call(0xb5fc);
  }else{
   c.call(0xb881);c.call(0xb862);
  }
  for(const [i,status] of [0x82,0x46,0x02,0].entries()){
   const a=0x6100+64*i;
   assert.equal(m[a+2],resurrect?status&63:status);
   const hp=m[a+12]+256*m[a+13];
   assert.equal(hp,resurrect?(i?19:1):i<2?(i?19:0):513+i);
   for(let j=0;j<8;j++)assert.equal(m[a+48+2*j],resurrect?0:8-j);
  }
 }
});

test('Moogle advice changes only for two actors after the magic circle, and all active lines resolve',async()=>{
 const header=await eventTextHeader(local.text,true,data,true);
 const ids=new Set([...header.matchAll(/\{(\d+),\d+,\d+\}/g)].map(m=>Number(m[1])));
 for(const bit of [false,true]){
  const texts=[125,127,128,129,130,131,132,192,193,222].map(id=>{
   let p=record(id);
   while(data[p]!==255)p=data.indexOf(255,p)+2;
   const op=script(bit?event(id,7):event(id)).find(o=>o.op===240);
   return 768+data[p+2+op.operand];
  });
  assert.deepEqual(texts,[930,932,933,934,935,bit?940:936,bit?940:937,994,995,1004]);
  for(const id of texts)assert.ok(ids.has(id),'Unbound F0 '+id);
 }
 for(const e of [73,86,179])for(const cmd of script(e))if(cmd.op===241)assert.ok(ids.has(cmd.operand),'Unbound F1 '+cmd.operand);
});

test('EAEC greens use 179 and only show the four resident objects, with F1/120',()=>{
 const p=0x50010+data.readUInt16LE(0x58842),c=stateCpu(data);
 assert.equal(data[p],222);
 c.m.set(data.subarray(p+1,p+65),0x7b00);c.call(0x9319);
 assert.equal(c.m[0x6c],179);
 const ops=script(179);
 assert.deepEqual(ops.filter(o=>o.op===231).map(o=>o.operand),[153]);
 assert.deepEqual(ops.filter(o=>o.op===248).map(o=>o.operand),[127,25]);
 assert.deepEqual(ops.filter(o=>o.op<192).map(o=>o.op),[8,24,40,56]);
 assert.deepEqual(ops.filter(o=>o.op===241).map(o=>o.operand),[120]);
});

test('B383 storage animation preserves all 16 parts in both 80D9 phases',()=>{
 const {storageTiles,storageColors}=storageArt(data);
 assert.equal(storageTiles.length,320);
 assert.equal(storageColors.length,8);
 const c=stateCpu(data),m=c.m;
 for(let clock=0;clock<16;clock++){
  m[0x40]=16;m[0x41]=8;m[0x26]=0;m[0xf0]=clock;c.call(0x80d9);
  for(let i=0;i<16;i++){
   const t=m[513+i*4],src=16+8192*(t<192?10:13)+(t<192?0xa00:0xe00)+(t&15)*16;
   const index=i>=8?i:(i&1)+((i&2)<<1)+((i&4)>>1);
   const dst=16*(index+(index<4&&clock>=8?16:0));
   assert.deepEqual(storageTiles.subarray(dst,dst+16),convertTiles(data.subarray(src,src+16)));
  }
 }
});

test('B4AE and B504 storage stacks, shared item masks and save boundary',async()=>{
 const {masks,index}=itemMasks(data),c=stateCpu(data),m=c.m;
 c.banks=[52,53,62,63];
 for(let item=1;item<=255;item++)for(let job=0;job<22;job++){
  c.x=0;m[0x6100]=job;c.a=item;c.call(0x8009);
  assert.equal(!!(masks[index[item]][job>>3]&(1<<(job&7))),!c.a);
 }
 c.banks=[60,61,62,63];
 const cases=[];
 for(const take of [false,true])for(const id of [1,153,154,163,164,167,255])
 for(const n of [0,1,38,98,99])for(const held of [1,38,98,99])for(const full of [false,true]){
  const slot=23;
  m.fill(0,0x6000,0x6400);m.fill(full?99:0,0x60c0,0x60e0);
  m.fill(full?2:0,0x60e0,0x6100);
  if(n||!full){m[0x60c0+slot]=n?id:0;m[0x60e0+slot]=n;}
  m[0x7af0]=0;m[0x7a02]=0;m[0x7a03]=slot;m[0x7c00+slot]=id;m[0x6300+id]=held;
  const before=Buffer.from(m.subarray(0x6000,0x6400));
  c.pc=take?0xb504:0xb4ae;
  for(let k=0;!([0xb4c3,0xb513,0xb4de,0xb4ff,0xb528,0xb549,0xb56b].includes(c.pc));k++){
   assert.ok(k<700);c.step();
  }
  const result=c.pc===0xb4c3||c.pc===0xb513?0:c.a;
  cases.push(Buffer.of(take?255:slot,take?id:before[192+slot],result),before,Buffer.from(m.subarray(0x6000,0x6400)));
 }
 if(!process.env.FF3_HOST_CC)return;
 const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc));
 const root=await fs.realpath(os.tmpdir()),dir=await fs.mkdtemp(path.join(root,'ff3-storage-'));
 const exe=process.platform==='win32'?'storage.exe':'storage';
 const run=(name,args)=>{
  const p=spawnSync(name,args,{cwd:dir,encoding:'utf8'});
  assert.equal(p.status,0,[p.error,p.stdout,p.stderr].join('\n'));
 };
 try{
  await fs.writeFile(path.join(dir,'cases.bin'),Buffer.concat(cases));
  await fs.copyFile(new URL('../src/field-storage.c',import.meta.url),path.join(dir,'field-storage.c'));
  await fs.writeFile(path.join(dir,'compare.c'),`#define FF3_STORAGE_HOST
#include "field-storage.c"
#include <stdio.h>
#include <string.h>
int main(void){
 FILE *f=fopen("cases.bin","rb");uint8_t state[1024],expected[1024],cmd[3];
 if(!f)return 1;
 while(fread(cmd,1,3,f)==3){
  if(fread(state,1,1024,f)!=1024||fread(expected,1,1024,f)!=1024)return 2;
  if(store_stack(state,cmd[0],cmd[1])!=cmd[2]||memcmp(state,expected,1024))return 3;
 }
 return fclose(f);
}`);
  run(cc,msvc?['/nologo','/std:c11','compare.c','/Fe:'+exe]:['-std=c11','compare.c','-o',exe]);
  run(path.join(dir,exe),[]);
 }finally{
  assert.equal(path.dirname(await fs.realpath(dir)),root);
  await fs.rm(dir,{recursive:true});
 }
});

test('920D scroll stops on both sides of a terminated storage list and uses D529',()=>{
 for(const [slot,d,expected] of [[0,2,0],[0,8,0],[1,8,1],[14,4,14],[15,4,15],[15,1,15],[5,4,7],[5,2,4]]){
  const c=stateCpu(data),m=c.m;
  m[0x57]=60;m[0x7af1]=64;m[0x7af0]=4*slot;m[5]=m[6]=8;
  m[0x7afe]=m[0x7aff]=1; // both directions encounter zero-terminated text
  c.call(0xd213);c.a=d;c.call(0x9214);
  assert.deepEqual([m[0x7af0]/4,m[0x7f49]],[expected,slot===expected?0x86:0x98]);
 }
});

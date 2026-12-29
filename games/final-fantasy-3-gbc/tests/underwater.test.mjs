import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {input} from '../tools/source.mjs';
import {sourceInitialState} from '../tools/state-source.mjs';
import {worldRegion,seaRows,seaHeader} from '../tools/world-source.mjs';
import {pairedCatalog} from '../tools/encounter-catalog.mjs';
import {enemyDictionary} from '../tools/live-command-assets.mjs';

const {data}=await input(),s=sourceInitialState(data);
s[8]=4;s[15]=6;s[32]|=192;
const sea=worldRegion(data,s);
test('BC68 selects the page 4 terrain, airship speed and eight weighted slots',()=>{
 const {travel,collision,cells}=sea;
 assert.deepEqual(travel[6],[16,1,8,21,171,7,99]);
 assert.deepEqual([...new Set([...cells].filter(x=>collision[2*x]&64).map(x=>collision[2*x+1]))],[18]);
 const catalog=pairedCatalog(data);
 assert.deepEqual(catalog.groups.find(g=>g.page===256&&g.id===99).slots,[271,272,274,274,271,272,272,274]);
 assert.deepEqual(catalog.maps.filter(m=>m.world===4&&m.map===255),[{map:255,world:4,vehicle:6,group:99,background:18}]);
});
test('CC47 seek table preserves each inclusive run through column 255',()=>{
 const {index,runs}=seaRows(sea.cells),seen=new Set();
 for(let y=0;y<256;y++){
  let p=index.readUInt16LE(y*2);
  seen.add(p);
  for(let x=0;x<256;x++){
   assert.equal(runs[p+1],sea.cells[y*256+x]);
   if(x===runs[p])p+=2;
  }
 }
 assert.equal(seen.size,233);
 assert.equal(runs.length,5970);
});
test('A400 enemy prototypes cross pages, retain slot bytes and guard capacity',()=>{
 const d=enemyDictionary(),groups=new Map(),refs=[];
 for(let n=0;n<96;n++){
  const records=Buffer.alloc(520);
  for(let j=0;j<8;j++){
   records.writeUInt16LE(n*8+j,j*64);
   records[64*j+44]=128|j;records[512+j]=j;
  }
  const packed=d.pack(records);
  assert.deepEqual(packed,d.pack(records));
  assert.deepEqual(packed.subarray(16),records.subarray(512));
  refs.push(packed);
 }
 d.emit(groups);
 assert.deepEqual([...groups.keys()],[121,122,196]);
 for(const [n,b]of refs.entries())for(let j=0;j<8;j++){
  const at=b[2*j]*64,page=groups.get(b[2*j+1])[0].records;
  assert.equal(page.readUInt16LE(at),n*8+j);
  assert.equal(page[at+44],128|j);
 }
 assert.throws(()=>d.pack(Buffer.alloc(520,99)),/prototype page/);
});

test('Native wrapped reads and in-place loading of all eight combatants',{skip:!process.env.FF3_HOST_CC},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-sea-'));
 const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc)),exe=msvc?'sea.exe':'sea';
 try{
  const loader=(await fs.readFile('src/battle-live-command.c','utf8')).match(/static void load_enemies[^]*?(?=#endif)/)[0];
  await fs.writeFile(path.join(dir,'expected.bin'),sea.cells);
  await fs.writeFile(path.join(dir,'sea.c'),`
#define FF3_SEA_TEST
#define BANKED
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <assert.h>
${seaHeader(data)}
${await fs.readFile('src/underwater.c','utf8')}
typedef struct {const uint8_t *records;uint8_t bank,flags;} LiveCommandAsset;
typedef struct {uint8_t records[12][64],dead[8];} Ff3BattleResult;
static int calls;
static void ff3_native_service(void){calls++;}
static void ff3_party_copy(uint8_t bank,const void *src,void *dst,uint16_t n){
 if(bank==219)memcpy(dst,src,n);
 else {
  int slot=(int)(((uintptr_t)src-0x4000)/64);
  assert(slot>=248&&slot<=255&&bank==121+(slot&1)&&n==64);
  memset(dst,slot,n);
 }
}
${loader}
static uint8_t expected[65536];
int main(void){
 FILE *f=fopen("expected.bin","rb");
 uint8_t buf[130],tuple[24];
 Ff3BattleResult b;
 LiveCommandAsset asset={tuple,219,0};
 assert(f&&fread(expected,1,65536,f)==65536);fclose(f);
 for(int count=32;count<=128;count*=4)for(int y=0;y<256;y++)for(int x=0;x<256;x++){
  memset(buf,254,sizeof buf);
  ff3_sea_row(x,y,buf+1,count);
  assert(buf[0]==254&&buf[1+count]==254);
  for(int j=0;j<count;j++)assert(buf[1+j]==expected[256*y+((x+j)&255)]);
 }
 memset(&b,99,sizeof b);
 for(int i=0;i<8;i++){tuple[2*i]=248+i;tuple[2*i+1]=121+(i&1);tuple[16+i]=i;}
 load_enemies(&asset,&b);
 assert(calls==8);
 for(int i=0;i<12;i++)for(int j=0;j<64;j++)assert(b.records[i][j]==(i<4?99:244+i));
 assert(!memcmp(tuple+16,b.dead,8));
 return 0;
}`);
  for(const [cmd,args]of [[cc,msvc?['/nologo','/std:c11','sea.c','/Fe:'+exe]:['-std=c11','sea.c','-o',exe]],[path.join(dir,exe),[]]]){
   const p=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});
   assert.equal(p.status,0,p.stdout+p.stderr+(p.error??''));
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

import {spawnSync} from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {profilePool,flashPatches} from '../tools/profile-pool.mjs';
import {expandProfile} from '../tools/verify-profile-pool.mjs';

test('Blank suffixes restore the entire transfer including interior holes and extended pages',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-suffix-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const pool=profilePool(true),pages=new Map(),cases=[];
 for(const [tiles,last,count] of [[128,0,1],[128,17,18],[128,127,128],[138,127,138],[224,222,224]]){
  const raw={patterns:Buffer.alloc(16*tiles),maps:Buffer.alloc(1232),hit_maps:Buffer.alloc(704),
   hit_normal:Buffer.alloc(64),hit_attributes:Buffer.alloc(64),hit_objects:Buffer.alloc(64)};
  if(last)raw.patterns[16*last]=3;
  const fields={...raw};pool.pack(fields);
  assert.equal(fields.patterns[0],count);assert.equal(fields.patterns.length,1+2*count);
  cases.push({raw,fields});
 }
 for(const file of (await pool.emit(dir)).files){
  const text=await fs.readFile(file,'utf8'),bank=Number(text.match(/bank (\d+)/)[1]);
  pages.set(bank,Buffer.from(text.match(/\[\]=\{([0-9,]+)\}/)[1].split(',').map(Number)));
 }
 for(const {raw,fields} of cases){
  assert.deepEqual(expandProfile(fields,pages,true),raw);
  fields.patterns[0]--;
  assert.throws(()=>expandProfile(fields,pages,true),/CHR extent/);
 }
});

test('Compact and wide rows have independent keys and bounded pages',()=>{
 const pool=profilePool();
 for(const wide of [true,false]){
  const limit=wide?700:16*341+272;
  function pack(i){
   const maps=Buffer.alloc(1232);
   for(let j=0;j<11;j++){
    maps.writeUInt16LE(i===limit?i:(i+j)%limit,j*56);
    maps.fill(8,616+j*56+32,616+j*56+56);
    if(wide)maps[j*56+55]=1;
   }
   const v={maps,hit_maps:Buffer.alloc(704),hit_normal:Buffer.alloc(64),hit_attributes:Buffer.alloc(64),patterns:Buffer.alloc(16)};
   pool.pack(v);return v.maps;
  }
  for(let i=0;i<limit;i+=11){
   const keys=pack(i);
   for(let j=0;j<11;j++){
    const row=(i+j)%limit;
    const id=row<192?0x8000+row:row<313?0x8100+row-192:row<505?0x8200+row-313:0x8300+row-505;
    assert.equal(keys.readUInt16LE(j*2),wide?id:Math.floor(row/341)*512+row%341);
   }
  }
  assert.throws(()=>pack(limit),/No free page/);
 }
});

test('A new compact row can use a wide page without renumbering existing rows',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-rollover-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const pool=profilePool(),pages=new Map();
 let fields,raw;
 for(let i=0;i<5729;i+=11){
  const maps=Buffer.alloc(1232);
  for(let j=0;j<11;j++){
   maps.writeUInt16LE((i+j)%5729,56*j);
   maps.fill(8,616+j*56+32,616+j*56+56);
  }
  raw={patterns:Buffer.alloc(16),maps,hit_maps:Buffer.alloc(704),hit_normal:Buffer.alloc(64),
   hit_attributes:Buffer.alloc(64),hit_objects:Buffer.alloc(64)};
  fields={...raw};pool.pack(fields);
 }
 assert.equal(fields.maps.readUInt16LE(2*(5728%11)),0x8000);
 assert.equal(fields.maps.readUInt16LE(2*(5728%11+1)),0);
 for(const file of (await pool.emit(dir)).files){
  const text=await fs.readFile(file,'utf8'),bank=Number(text.match(/bank (\d+)/)[1]);
  pages.set(bank,Buffer.from(text.match(/\[\]=\{([0-9,]+)\}/)[1].split(',').map(Number)));
 }
 assert.deepEqual(expandProfile(fields,pages),raw);
});

test('Wide ring extension owns the full third page and preserves every row at capacity',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-rings-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const pool=profilePool(),views=[],pages=new Map();
 for(let i=0;i<700;i+=11){
  const maps=Buffer.alloc(1232);
  for(let j=0;j<11;j++){
   maps.writeUInt16LE((i+j)%700,56*j+54);
   maps[616+j*56+55]=15;
  }
  const raw={patterns:Buffer.alloc(16),maps,hit_maps:Buffer.alloc(704),hit_normal:Buffer.alloc(64),
   hit_attributes:Buffer.alloc(64),hit_objects:Buffer.alloc(64)};
  const fields={...raw};pool.pack(fields);views.push({fields,raw});
 }
 for(const file of (await pool.emit(dir)).files){
  const text=await fs.readFile(file,'utf8'),bank=Number(text.match(/bank (\d+)/)[1]);
  pages.set(bank,Buffer.from(text.match(/\[\]=\{([0-9,]+)\}/)[1].split(',').map(Number)));
 }
 assert.equal(pages.get(156).length,192*84);
 assert.equal(pages.get(157).length,121*84);
 assert.equal(pages.get(154).length,192*84);
 assert.equal(pages.get(232).length,195*84);
 assert.ok(pages.get(154).length<=16384);
 for(const {fields,raw}of views)assert.deepEqual(expandProfile(fields,pages),raw);
 for(const key of [0x80c0,0x8179,0x82c0,0x83c3,0x8400]){
  views[0].fields.maps.writeUInt16LE(key);
  assert.throws(()=>expandProfile(views[0].fields,pages),/Wide ring key/);
 }
});

test('Shared tile and row IDs leave palette, wrapped columns and attack slots exact',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-pool-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const raw={patterns:Buffer.alloc(48),maps:Buffer.alloc(1232),hit_maps:Buffer.alloc(704*3),
  hit_objects:Buffer.alloc(3*64),hit_normal:Buffer.alloc(64),hit_attributes:Buffer.alloc(192),palette:Buffer.of(17,9)};
 raw.patterns[16]=128;raw.maps[0]=1;raw.maps[55]=1;raw.maps[671]=9;
 raw.hit_maps[0]=1;raw.hit_maps[352]=12;raw.hit_maps[2111]=10;
 raw.upper_maps=Buffer.from(raw.maps);raw.upper_maps[55]=2;
 raw.upper_hit_normal=Buffer.alloc(64);raw.upper_hit_attributes=Buffer.alloc(64);
 raw.upper_hit_maps=Buffer.alloc(704);raw.upper_hit_objects=Buffer.alloc(64);
 const pool=profilePool(),fields={...raw};
 pool.pack(fields);
 assert.deepEqual([...fields.patterns],[0,0,1,0,0,0]);
 const {files,stats}=await pool.emit(dir);
 assert.equal(stats.tiles,2);assert.equal(stats.rows,3);
 const pages=new Map();
 for(const file of files){
  const text=await fs.readFile(file,'utf8'),bank=Number(text.match(/bank (\d+)/)[1]);
  pages.set(bank,Buffer.from(text.match(/\[\]=\{([0-9,]+)\}/)[1].split(',').map(Number)));
 }
 assert.deepEqual(expandProfile(fields,pages),raw);
});
test('Last CHR and row pages never alias and decode at the 8-bit bank register',()=>{
 const pool=profilePool(),patterns=Buffer.alloc(11265*16);
 for(let i=0;i<11265;i++)patterns.writeUInt16LE(i,16*i);
 let values;
 for(let n=0;n<303;n++){
  const maps=Buffer.alloc(1232);
  for(let j=0;j<11;j++)maps.fill(8,616+j*56+32,616+j*56+56);
  for(let j=0;j<11;j++)maps.writeUInt16LE(n*11+j,j*56);
  values={patterns:n?patterns.subarray(-16):patterns,maps,hit_maps:Buffer.alloc(704),hit_normal:Buffer.alloc(64),hit_attributes:Buffer.alloc(64)};
  pool.pack(values);
 }
 assert.equal(128+(values.patterns.readUInt16LE(0)>>10),165);
 assert.equal(137+(values.maps.readUInt16LE(20)>>9),146);
});

test('No silent shortening on an oversized A738 difference or CHR pool',()=>{
 const all=Buffer.alloc(704,1);
 assert.throws(()=>flashPatches(Buffer.alloc(1232),all),/extent/);
 assert.throws(()=>flashPatches(Buffer.alloc(1232),Buffer.alloc(703)),/extent/);
 // 128..136, 159..162, 165, 153, 33, 229 and 249 hold 18 full CHR pages.
 const limit=18*1024+8*512+384,patterns=Buffer.alloc((limit+1)*16);
 for(let i=0;i<=limit;i++)patterns.writeUInt16LE(i,16*i);
 assert.throws(()=>profilePool().pack({patterns}),/No free page/);
});

test('Extension CHR keys skip every unused half-page and round trip at capacity',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-chr-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const pool=profilePool(),patterns=Buffer.alloc(22912*16);
 for(let i=0;i<22912;i++)patterns.writeUInt16LE(i,16*i);
 const raw={patterns,maps:Buffer.alloc(1232),hit_maps:Buffer.alloc(704),hit_normal:Buffer.alloc(64),hit_attributes:Buffer.alloc(64),hit_objects:Buffer.alloc(64)};
 const fields={...raw};pool.pack(fields);
 for(let i=12288;i<14720;i++)assert.equal(fields.patterns.readUInt16LE(i*2),
  (38+((i-12288)>>9))*1024+(i&511));
 const pages=new Map();
 for(const file of (await pool.emit(dir)).files){
  const text=await fs.readFile(file,'utf8'),bank=Number(text.match(/bank (\d+)/)[1]);
  pages.set(bank,Buffer.from(text.match(/\[\]=\{([0-9,]+)\}/)[1].split(',').map(Number)));
 }
 for(const b of [203,204,208,197])assert.equal(pages.get(b).length,8192);
 assert.equal(pages.get(202).length,6144);
 assert.equal(pages.get(215).length,8192);
 assert.equal(pages.get(153).length,16384);
 assert.equal(pages.get(155).length,8192);
 assert.equal(pages.get(33).length,16384);
 assert.equal(fields.patterns.readUInt16LE(18815*2),45*1024+511);
 assert.equal(fields.patterns.readUInt16LE(18816*2),46*1024);
 assert.equal(fields.patterns.readUInt16LE(19839*2),47*1024-1);
 for(const [i,b]of [44,75].entries()){
  assert.equal(pages.get(b).length,8192);
  assert.equal(fields.patterns.readUInt16LE((19840+512*i)*2),(47+i)*1024);
 }
 for(const [i,b]of [229,249].entries()){
  assert.equal(pages.get(b).length,16384);
  assert.equal(fields.patterns.readUInt16LE((20864+1024*i)*2),(49+i)*1024);
  assert.equal(fields.patterns.readUInt16LE((20864+1024*i+1023)*2),(50+i)*1024-1);
 }
 for(const b of [161,162])assert.equal(pages.get(b).length,16384);
 assert.deepEqual(expandProfile(fields,pages),raw);
 assert.throws(()=>pool.pack({...raw,patterns:Buffer.alloc(16,255)}),/No free page/);
});

// Read the exact runtime decoder with ROM banking replaced by a checked copy.
test('Ring origins and page ends preserve both planes, merged CHR reads preserve audio service',{skip:!process.env.FF3_HOST_CC},async()=>{
 const code=await fs.readFile('src/battle-profile.c','utf8');
 const upload=code.slice(code.indexOf('static const uint8_t*tile_source('),code.indexOf('/* Read only the requested nibbles.'));
 const part=code.slice(code.indexOf('static void attributes('),code.indexOf('extern volatile uint16_t scene_formation;'));
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-row-'));
 const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc));
 const exe=process.platform==='win32'?'row.exe':'row';
 try{
  await fs.writeFile(path.join(dir,'row.c'),`#include <assert.h>
#include <stdint.h>
#include <string.h>
#define BANKED
static uint8_t pg[16384],keys[22],owner;
#define FF3_ROW_BASE(bank) ((bank)==52?pg+3328:pg)
static uint16_t storage[17];
#define ids (storage+1)
static struct {uint8_t bank;const uint8_t* maps,*patterns;} ff3_current_bg={26,keys,(const uint8_t*)ids-1};
static uint8_t resident_profile=4,text_staging[256],served,until,draws;
#define FF3_TILE_BASE(b) pg
#define FF3_TILE_BANK(b) 33
static void ff3_party_copy(uint8_t b,const uint8_t*p,void*out,uint16_t n){
 if(p==(const uint8_t*)ids-1)assert(b==26&&n==1);
 else if(p==(const uint8_t*)ids)assert(b==26&&n==2*ff3_current_bg.patterns[0]);
 else if(b==33){
  assert(!served&&out==text_staging+16*until&&n%16==0);
  served=(until>>2)!=((until+n/16)>>2);
  until+=n/16;
 }else if(b==26)assert(p==keys+20&&n==2);
 else assert(b==owner&&p>=pg&&p+n<=pg+sizeof pg);
 memcpy(out,p,n);
}
static void ff3_native_service(void){served=0;}
static void ff3_text_rom_copy(int b,int a,int source,const uint8_t*p,int n){assert(0);}
static void ff3_text_copy(int b,int a,const uint8_t*p,int n){
 assert(!served&&until==ff3_current_bg.patterns[0]&&b==1&&a==0x9000&&n==256);
 for(int i=0;i<16;i++)assert(!memcmp(p+16*i,pg+16*(i<until?ids[i]:0),16));
 draws++;
}
#undef ids
${upload}
#define ids (storage+1)
${part.replaceAll('(const uint8_t*)0x4000u','pg')}
int main(void){
 uint8_t dst[386],*p;
 /* Every partition into adjacent runs, including reads that end
  * just past the 4th, 8th and 12th tile of the staging buffer. */
 for(int i=0;i<32;i++)memset(pg+16*i,i,16);
 ((uint8_t*)ids)[-1]=16;
 for(unsigned mask=0;mask<32768;mask++){
  for(int i=1;i<16;i++)ids[i]=ids[i-1]+1+((mask>>(i-1))&1);
  until=draws=0;ff3_pool_upload(0x9000,256);assert(draws==1);
 }
 for(int i=1;i<=16;i++){
  ((uint8_t*)ids)[-1]=i;
  memset(text_staging,0xff,256);
  until=draws=0;ff3_pool_upload(0x9000,256);assert(draws==1);
  memset(dst,0xff,16);ff3_pool_tile(i,dst);assert(!memcmp(dst,pg,16));
 }
 for(int b=0;b<21;b++){
  int w=b<17?32:56,last=b<16?340:b==16?271:b==17?191:b==18?120:b==19?191:194;
  owner=b<16?137+b:b==16?52:b==19?154:b==20?232:156+b-17;
  int id=b<17?512*b+last:32768+256*(b-17)+last;
  keys[20]=id&255;keys[21]=id>>8;
  memset(pg,0,sizeof pg);
  p=(owner==52?pg+3328:pg)+last*(w+w/2);
  for(int j=0;j<w;j++){p[j]=j+178;p[w+j/2]|=((j*7+2)&15)<<(4*(j&1));}
  for(int origin=0;origin<56;origin++){
   memset(dst,254,sizeof dst);
   ff3_pool_row(10,origin,dst+1);
   for(int j=0;j<32;j++){
    int x=(origin+j)%56;
    assert(dst[1+j]==(x<w?178+x:0));
    assert(dst[353+j]==(x<w?(x*7+2)&15:8));
   }
   assert(dst[0]==254&&dst[385]==254);
   for(int j=33;j<353;j++)assert(dst[j]==254);
  }
 }
 return 0;
}`);
  for(const [cmd,args]of [[cc,msvc?['/nologo','/std:c11','row.c','/Fe:'+exe]:['-std=c11','row.c','-o',exe]],[path.join(dir,exe),[]]]){
   const p=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});
   assert.equal(p.status,0,p.stdout+p.stderr+(p.error??''));
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

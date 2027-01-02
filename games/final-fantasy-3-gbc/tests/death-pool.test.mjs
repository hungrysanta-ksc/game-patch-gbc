import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {deathBandTable,maskDirectory} from '../tools/death-assets.mjs';

import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {DeathPool,maskBanks} from '../tools/death-pool.mjs';
import {deathOwnership,deathCells,deathBounds,deathStamps,deathPictures,deathSourceVisible,sourceCoordinate} from '../tools/battle-death-resources.mjs';

test('Death mask pointers use the logical page even when ROM banks wrap',()=>{
 const key=i=>'death_mask_'+i;
 const physical=[15,10,11,12,13,14,0,1,2,3,4,5,6,7,8,9].map(key);
 assert.equal(maskDirectory(physical),'static const uint8_t*const death_masks[]={'+Array.from({length:16},(_,i)=>key(i)).join(',')+'};');
 for(const names of [[],[key(1)],[key(0),key(0)],[key(19)]])assert.throws(()=>maskDirectory(names));
});

test('Shared row pages, masks and mixed records preserve each 256-record boundary',()=>{
 const pool=new DeathPool();
 const fill=(dict,count,width)=>{
  const record=i=>{const v=Buffer.alloc(width);v.writeUInt16LE(i,width-2);return v;};
  for(let i=0;i<count;i++)assert.equal(dict.intern(record(i)),i);
  assert.throws(()=>dict.intern(record(count)),/capacity/);
 };
 fill(pool.single,23296,16);fill(pool.dual,1440,34);
 pool.limits.intern(Buffer.alloc(26));
 const pages=new Map(pool.finish().map(p=>[p.bank,p.arrays]));
 const banks=[...Array.from({length:50},(_,i)=>172+Math.floor(i/5)),
  ...Array(6).fill(31),...Array(6).fill(123),25,25,25,26,26,26,27,27,27,
  73,182,9,207,79,5,157,54,219,208,7,...Array(6).fill(152),...Array(3).fill(157)];
 for(const [i,b] of banks.entries()){
  const data=pages.get(b)['death_mask_'+i];
  assert.equal(data.length,256*10);
  assert.equal(data.readUInt16LE(0),0);
  assert.equal(data.readUInt16LE(8),i*256);
  assert.equal(data.readUInt16LE(2558),i*256+255);
 }
 assert.equal(pages.get(163).death_rows.length,8);
 assert.equal(pages.get(68).death_duals.length,480*34);
 assert.equal(pages.get(158).death_duals_extra.readUInt16LE(480*34-2),959);
 assert.equal(pages.get(156).death_duals_tail.readUInt16LE(32),960);
 assert.equal(pages.get(156).death_duals_tail.readUInt16LE(480*34-2),1439);
});

test('All source row bits survive a 16 KiB table, reject overflow',()=>{
 const pool=new DeathPool();
 pool.limits.intern(Buffer.alloc(26));
 function row(i){const bytes=Buffer.alloc(16);bytes.writeUInt16LE(i);return bytes;}
 for(let i=0;i<2048;i++)pool.single.intern(row(i));
 const arrays=Object.assign({},...pool.finish().map(p=>p.arrays));
 assert.equal(arrays.death_rows.length,16384);
 assert.equal(arrays.death_mask_7.readUInt16LE(2550),2047);
 assert.equal(arrays.death_rows.readUInt16LE(16376),2047);
 const extra=new DeathPool();
 extra.single.entries=pool.single.entries.concat(row(2048));
 assert.throws(()=>extra.finish(),/source rows capacity/);
});

function unpack(arrays,profile,i){
 const bytes=arrays['death_cells'+profile],pos=bytes[i*4],owners=bytes[i*4+1],id=bytes.readUInt16LE(i*4+2);
 const parts=[];
 if(id<12288||id>=16384){
  const n=id>=16384?id-4096:id;
  const masks=arrays['death_mask_'+(n>>8)],at=(n&255)*10,row=masks.readUInt16LE(at)*8;
  parts.push({owner:owners,sy:arrays.death_rows.subarray(row,row+8),bits:masks.subarray(at+2,at+10)});
 }else{
  const masks=id<12768?arrays.death_duals:id<13248?arrays.death_duals_extra:arrays.death_duals_tail;
  for(let n=0;n<2;n++){
   const at=(id-(id<12768?12288:id<13248?12768:13248))*34+n*17;
   parts.push({owner:masks[at],sy:masks.subarray(at+1,at+9),bits:masks.subarray(at+9,at+17)});
  }
 }
 assert.equal(parts.reduce((v,p)=>v|p.owner,0),owners);
 return {x:pos%20,y:Math.floor(pos/20),parts};
}

test('pooled mixed cells and both edge directions follow the 37 NES PPU/OAM publications',async()=>{
 const {data}=await input(),pool=new DeathPool(),views=[];
 for(const back of [false,true]){
  const options={formation:0,counts:[4,0,0,0],back},a=deathOwnership(data,options),cells=deathCells(a),bounds=deathBounds(a);
  const dx=Math.abs(a.p.enemyXOffset),stamps=Buffer.concat([deathStamps(false,a.glyphs,dx),deathStamps(true,a.glyphs,-dx)]);
  const profile=back?281:4,stamp=pool.stamp(dx,stamps);
  pool.view(profile,cells,bounds);
  views.push({options,a,cells,bounds,profile,stamp});
 }
 const arrays=Object.assign({},...pool.finish().map(p=>p.arrays));
 for(const {options,a,cells,bounds,profile,stamp} of views){
  const slots=arrays['death_bounds'+profile],edges=arrays['death_edges_'+stamp.bank],indices=arrays[stamp.name];
  assert.deepEqual(Buffer.concat(Array.from({length:8},(_,i)=>{const offset=slots.readUInt16LE(i*2)*26;return arrays.death_limits.subarray(offset,offset+26);})),bounds);
  const decoded=cells.map((_,i)=>unpack(arrays,profile,i));
  assert.deepEqual(decoded,cells.map(({x,y,parts})=>({x,y,parts})));
  assert.ok(decoded.some(c=>c.parts.length===2));
  const mask=170,{frames}=deathPictures(data,options,mask);
  assert.equal(frames.length,37);
  for(const frame of frames)for(const {x,y,parts} of decoded)for(const {owner,sy,bits} of parts){
   for(let r=0;r<8;r++)if(bits[r]){
    const cursor=frame.x[(sy[r]-48)>>3];
    const edge=edges[indices[(cursor+(options.back?32:0))*20+x]*8+(sy[r]&7)];
    for(let u=0;u<8;u++)if(bits[r]&(128>>u)){
     const [sx]=sourceCoordinate(a.p,x*8+u,y*8+r);
     assert.equal(!(owner&mask)||!!(edge&(128>>u)),deathSourceVisible(frame,sx,sy[r]));
    }
   }
  }
 }
});

test('shared mask IDs cross four pages and preserve independent owners and positions',()=>{
 const pool=new DeathPool(),cells=[];
 for(let n=0;n<1025;n++){
  const bits=Buffer.alloc(8);bits.writeUInt16LE(n+1);
  const i=n%200;cells.push({x:i%20,y:Math.floor(i/20),parts:[{owner:128,sy:Buffer.alloc(8,48),bits}]});
 }
 for(let i=0;i<6;i++)pool.view(4+i,cells.slice(i*200,i*200+200),Buffer.alloc(208));
 const moved={x:19,y:10,parts:[{...cells[1024].parts[0],owner:1}]};
 pool.view(255,[moved],Buffer.alloc(208));
 const arrays=Object.assign({},...pool.finish().map(p=>p.arrays));
 assert.equal(arrays.death_mask_0.length,2560);
 assert.equal(arrays.death_mask_4.length,10);
 assert.deepEqual(unpack(arrays,9,23),cells[1023]);
 assert.deepEqual(unpack(arrays,9,24),cells[1024]);
 assert.deepEqual(unpack(arrays,255,0),moved);
});

test('A page boundary preserves owners across the mixed-key gap',()=>{
 const pool=new DeathPool();
 for(let i=0;i<16383;i++){
  const bytes=Buffer.alloc(16);bytes.writeUInt16LE(i,8);
  pool.single.intern(bytes);
 }
 const cells=[0,1].map(x=>({x,y:1,parts:[{owner:128>>x,sy:Buffer.alloc(8,55),bits:Buffer.alloc(8,128>>x)}]}));
 pool.view(4,cells,Buffer.alloc(208));
 const pages=pool.finish(),arrays=Object.assign({},...pages.map(p=>p.arrays));
 assert.equal(pages.find(p=>p.bank===25).arrays.death_mask_63.length,2560);
 assert.equal(pages.find(p=>p.bank===25).arrays.death_mask_64.length,10);
 assert.deepEqual(cells.map((_,i)=>unpack(arrays,4,i)),cells);
});

test('Undersea cells straddle the first shared bank and the third mixed page',()=>{
 const pool=new DeathPool();
 for(const [dict,n,size] of [[pool.single,16639,16],[pool.dual,959,34]]){
  for(let k=0;k<n;k++){
   const bytes=Buffer.alloc(size);bytes.writeUInt16LE(k,8);
   dict.intern(bytes);
  }
 }
 const cells=[0,1,2,3].map(x=>({x,y:1,parts:(x<2?[32]:[4,2]).map(owner=>
  ({owner,sy:Buffer.alloc(8,52+x),bits:Buffer.alloc(8,owner)}))}));
 pool.view(909,cells,Buffer.alloc(208));
 const pages=pool.finish(),arrays=Object.assign({},...pages.map(p=>p.arrays));
 assert.deepEqual(cells.map((_,i)=>arrays.death_cells909.readUInt16LE(i*4+2)),[20735,20736,13247,13248]);
 assert.equal(pages.find(p=>p.bank===26).arrays.death_mask_65.length,10);
 assert.equal(pages.find(p=>p.bank===156).arrays.death_duals_tail.length,34);
 assert.deepEqual(cells.map((_,i)=>unpack(arrays,909,i)),cells);
});

test('Death views split the audio tail with the summit bank and preserve the field script bank',()=>{
 const pool=new DeathPool(),part={owner:1,sy:Buffer.alloc(8),bits:Buffer.alloc(8,255)};
 // Pack 20-byte views so every tail is reached, including the last
 // boss and audio tails. The final full page in 9 is reserved for masks.
 let n=0;
 const add=()=>pool.view(n++,[{x:0,y:0,parts:[part]}],Buffer.alloc(208));
 while(!pool.pages.has(9)&&n<20000)add();
 for(const [bank,limit] of [[3,4096],[254,4096],[4,2304],[196,1024],[207,11776],[42,768],[9,1536]]){
  const page=pool.pages.get(bank);
  assert.ok(page&&page.bytes<=limit);
  if(bank!==9)assert.ok(page.bytes+20>limit);
  if(bank===3||bank===254)for(const key in page.arrays)if(key.startsWith("death_cells"))
   assert.equal(page.arrays[key.replace("cells","bounds")].length,16);
 }
 while(!pool.pages.has(250))add();
 assert.equal(pool.pages.get(232).bytes,16380);
 while(!pool.pages.has(251))add();
 assert.equal(pool.pages.get(250).bytes,4080);
 while(pool.pages.get(251).bytes+20<=4096)add();
 assert.equal(pool.pages.get(251).bytes,4080);
 assert.ok(!pool.pages.has(52));
 assert.throws(add,/Death cell index bank capacity/);
 assert.equal(maskBanks.filter(b=>b===5).length*256*10,2560);
});

test('Stamp handles survive reuse and crossing the seven-set bank boundary',()=>{
 const pool=new DeathPool();
 for(let pass=0;pass<2;pass++)for(let i=0;i<8;i++){
  const s=pool.stamp(i,Buffer.alloc(10240,i));
  assert.equal(s.index,i);assert.equal(s.bank,i<7?17:18);
 }
 for(let i=8;i<30;i++){
  const s=pool.stamp(i,Buffer.alloc(10240,i));
  assert.equal(s.bank,i<28?17+Math.floor(i/7):i===28?17:19);
 }
 for(let i=30;i<40;i++)assert.equal(pool.stamp(i,Buffer.alloc(10240,i)).bank,255);
 assert.equal(pool.stampSets.size,40);
 assert.throws(()=>pool.stamp(40,Buffer.alloc(10240)),/edge bank capacity/);
});

test('An odd number of edge patterns preserves the next party DMA alignment',()=>{
 const pool=new DeathPool();
 pool.stamp('single',Buffer.alloc(10240,7));
 pool.limits.intern(Buffer.alloc(26));
 const page=pool.finish().find(p=>p.bank===17);
 assert.equal(page.bytes%16,0);
 assert.deepEqual(page.arrays.death_edges_17,Buffer.concat([Buffer.alloc(8,7),Buffer.alloc(8)]));
});

test('invalid owners, colliding stamp keys and exhausted slot dictionaries fail before linking',()=>{
 const pool=new DeathPool(),part={owner:128,sy:Buffer.alloc(8),bits:Buffer.alloc(8,255)},cell={x:0,y:0,parts:[part]};
 assert.throws(()=>pool.view(4,[{...cell,parts:[part,part]}],Buffer.alloc(208)),/owner/);
 pool.stamp('pair',Buffer.alloc(10240));
 assert.throws(()=>pool.stamp('pair',Buffer.alloc(10240,255)),/collision/);
 for(let i=0;i<32;i++)pool.view(i+4,[cell],Buffer.concat(Array.from({length:8},(_,j)=>Buffer.alloc(26,i*8+j))));
 const extra=i=>{const b=Buffer.alloc(26);b.writeUInt16LE(i);return b;};
 const row=pool.view(36,[cell],Buffer.concat(Array.from({length:8},(_,j)=>extra(256+j))));
 assert.equal(pool.pages.get(row.bank).arrays.death_bounds36.readUInt16LE(0),256);
 for(let i=264;i<Math.floor(16384/26);i++)pool.limits.intern(extra(i));
 assert.throws(()=>pool.limits.intern(extra(630)),/slot bounds capacity/);
});

test('Native cell reader expands both owners in place and skips rows for erased owners',{skip:!process.env.FF3_HOST_CC},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-mask-'));
 try{
  const text=await fs.readFile('src/battle-death-video.c','utf8');
  const reader=text.match(/^static void read_cell\([\s\S]*?^\}/m)[0];
  const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc)),exe=msvc?'read.exe':'read';
  await fs.writeFile(path.join(dir,'read.c'),`
#define FF3_PAIRED
#define NONBANKED
#include <stdint.h>
#include <string.h>
#include <assert.h>
typedef struct {uint8_t bank,*cells;} DeathAsset;
static uint8_t cell[41],resident_dead,calls,banks[3],storage[2560],death_rows[16384];
static uint8_t death_duals[16320],death_duals_extra[16320],death_duals_tail[16320];
static uint8_t *death_masks[91],death_mask_banks[]={${maskBanks.join(',')}};
static uint8_t selected=124,returns;
#define CURRENT_BANK selected
static void SWITCH_ROM(uint8_t bank){
 selected=bank;
 if(bank==124){returns++;return;}
 assert(calls<3);banks[calls++]=bank;
}
static void ff3_party_copy(uint8_t bank,const void*src,void*dst,uint16_t size){
 assert(selected==124);SWITCH_ROM(bank);memcpy(dst,src,size);SWITCH_ROM(124);
}
${reader}
int main(void){
 uint8_t entries[8]={0,0,0,0,219,8,0,0};
 DeathAsset a={183,entries};
 for(int i=0;i<91;i++)death_masks[i]=storage;
 for(int n=0;n<23296;n++){
  int key=n+(n>=12288?4096:0),row=n&2047,at=(n&255)*10;
  a.bank=n%3==0?183:n%3==1?250:251;
  entries[6]=key;entries[7]=key>>8;
  storage[at]=row;storage[at+1]=row>>8;
  for(int j=0;j<8;j++){storage[at+2+j]=j+n;death_rows[row*8+j]=j+(n>>8);}
  for(int dead=0;dead<2;dead++){
   returns=calls=0;resident_dead=dead?8:0;memset(cell,0xaa,sizeof cell);read_cell(&a,1);
   assert(cell[0]==19&&cell[1]==10&&cell[6]==8&&cell[23]==0&&cell[40]==0xaa);
   assert(selected==124&&returns==2);
   assert(calls==3-dead&&banks[0]==a.bank&&banks[1]==death_mask_banks[n>>8]);
   if(!dead)assert(banks[2]==163&&!memcmp(cell+7,death_rows+row*8,8));
   assert(!memcmp(cell+15,storage+at+2,8));
  }
 }
 for(int n=0;n<1440;n++){
  int key=n+12288;
  uint8_t *pair=(n<480?death_duals:n<960?death_duals_extra:death_duals_tail)+(n%480)*34;
  for(int j=0;j<34;j++)pair[j]=j+n;
  pair[0]=8;pair[17]=4;entries[5]=12;entries[6]=key;entries[7]=key>>8;
  returns=calls=0;read_cell(&a,1);
  assert(selected==124&&returns==2);
  assert(calls==2&&banks[1]==(n<480?68:n<960?158:156));
  assert(!memcmp(cell+6,pair,34)&&cell[40]==0xaa);
 }
 return 0;
}`);
  for(const [cmd,args]of [[cc,msvc?['/nologo','/std:c11','read.c','/Fe:'+exe]:['-std=c11','read.c','-o',exe]],[path.join(dir,exe),[]]]){
   const p=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});
   assert.equal(p.status,0,p.stdout+p.stderr+(p.error??''));
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

// Run the actual paired bounds builder. A false "untouched" or "cleared"
// classification loses dots, even if the next frame happens to look right.
test('BB94 fast spans preserve all 37 pictures and both orientations',{skip:!process.env.FF3_HOST_CC},async()=>{
 const {data}=await input(),chunks=[],sets=[];
 for(const back of [false,true])for(const formation of [0,401]){
  const a=deathOwnership(data,{formation,back,counts:[formation?8:4,0,0,0]});
  const cells=deathCells(a),p=a.p;
  const stamps=deathStamps(back,a.glyphs,p.enemyXOffset,p.gap,p.columns);
  const unused=Buffer.alloc(stamps.length,255);
  sets.push({source:Buffer.concat(back?[unused,stamps]:[stamps,unused])});
  // A complete owner mask is a proof of an empty BG glyph only for a
  // sole owner. Test both planes, not the rectangle of the source sprite.
  for(const {tile,parts} of cells)if(parts.length===1){
   const glyph=a.base.patterns.subarray(tile*16,tile*16+16);
   assert.equal(glyph.length,16);
   for(let y=0;y<8;y++)assert.equal((glyph[2*y]|glyph[2*y+1])&~parts[0].bits[y],0);
  }
  const edges=[],keys=Buffer.alloc(640);
  for(let k=0;k<640;k++){
   const rows=Buffer.from(Array.from({length:8},(_,j)=>stamps[Math.floor(k/20)*160+k%20+j*20]));
   let id=edges.findIndex(e=>e.equals(rows));
   if(id<0){id=edges.length;edges.push(rows);}
   keys[k]=id;
  }
  const {frames}=deathPictures(data,{formation,back,counts:[formation?8:4,0,0,0]},255);
  chunks.push(Buffer.from([+back,cells.length,edges.length]),keys,...edges,...frames.map(f=>f.x));
  for(const {x,parts} of cells){
   const c=Buffer.alloc(40);c[0]=x;
   parts.forEach(({owner,sy,bits},i)=>{c[6+17*i]=owner;c.set(sy,7+17*i);c.set(bits,15+17*i);});
   chunks.push(c);
  }
 }
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-spans-'));
 try{
  const text=await fs.readFile('src/battle-death.c','utf8');
  const fn=name=>text.match(new RegExp('^(?:void|uint8_t) '+name+'\\([\\s\\S]*?^\\}','m'))[0];
  await fs.writeFile(path.join(dir,'cases.bin'),Buffer.concat(chunks));
  await fs.writeFile(path.join(dir,'spans.c'),`
#include <stdio.h>
#include <string.h>
#include <stdint.h>
#include <assert.h>
#define BANKED
static uint8_t first[20],after[20],tail_bits[20],text_staging[256];
static struct {uint8_t map[704];} battle_workspace;
void ff3_native_service(void){}
void ff3_party_copy(uint8_t b,const void*s,void*d,uint16_t n){memcpy(d,s,n);}
${deathBandTable(sets)}
${fn('ff3_death_bands')}
${fn('ff3_death_span')}
int main(void){
 FILE*f=fopen("cases.bin","rb");
 uint8_t stamps[640],edges[2048],x[37][13],c[40];
 int kept=0,cleared=0,mixed=0;
 for(int n=0;n<4;n++){
  int back=fgetc(f),cells=fgetc(f),count=fgetc(f);
  assert(fread(stamps,1,640,f)==640&&fread(edges,8,count,f)==count&&fread(x,13,37,f)==37);
  ff3_death_bands(n,back);
  for(int k=0;k<cells;k++){
   assert(fread(c,1,40,f)==40);
   int span=ff3_death_span(c),start=span&31;
   if(c[23]){assert(span==255);mixed++;}
   if(span==255)continue;
   for(int t=0;t<37;t++)for(int j=0;j<8;j++)if(c[15+j]){
    int sy=c[7+j],v=edges[8*stamps[x[t][(sy-48)>>3]*20+c[0]]+(sy&7)];
    if(t<start){assert(v==255);kept++;}
    if(span<224&&t>=start+(span>>5)){assert(!(v&c[15+j]));cleared++;}
   }
  }
 }
 assert(kept&&cleared&&mixed&&fgetc(f)==EOF);fclose(f);return 0;
}`);
  const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc)),exe=msvc?'spans.exe':'spans';
  for(const [cmd,args]of [[cc,msvc?['/nologo','/std:c11','spans.c','/Fe:'+exe]:['-std=c11','spans.c','-o',exe]],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});
   assert.equal(r.status,0,r.stdout+r.stderr+(r.error??''));
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

// Execute the paired C code itself. Keep a separate physical map for
// each page, including the frame skipped while the other page is live.
test('BB94 intervals and alternating page updates preserve skipped edges',{skip:!process.env.FF3_HOST_CC},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-wipe-pages-'));
 try{
  const text=await fs.readFile('src/battle-death.c','utf8');
  const fn=name=>text.match(new RegExp('^(?:static )?(?:void|uint8_t) '+name+'\\([\\s\\S]*?^\\}','m'))[0];
  const spanSeed=(await fs.readFile('src/battle-death-video.c','utf8')).match(/^static void seed_spans[\s\S]*?^\}/m)[0];
  const dma=(await fs.readFile('src/text-vblank.c','utf8')).match(/^void ff3_wipe_rows[\s\S]*?^\}/m)[0];
  await fs.writeFile(path.join(dir,'wipe.c'),`
#include <assert.h>
#include <stdint.h>
#include <string.h>
#define BANKED
static uint8_t redraw[37],edge_spans[156],cursor,live_head,live_count,low[2],high[2],text_staging[256];
static struct {uint8_t map[704];} battle_workspace;
#define heads (battle_workspace.map+352)
#define links (heads+32)
#define originals (links+156)
static uint8_t pages[2][352],table[624],frame,resident_dead;
void ff3_native_service(void){}
void ff3_party_copy(uint8_t bank,const void*s,void*d,uint16_t n){memcpy(d,s,n);}
#define NONBANKED
#define FF3_VIDEO_BATTLE 2
static int scene_video_owner=2,pending,text_transfer_fault,transfer_bank;
static uint16_t transfer_source,transfer_address,transfer_count;
void finish(void){
 int page=transfer_address>=0x9c40;
 int offset=transfer_address-(page?0x9c40:0x9840);
 assert(pending==13&&offset>=0&&!(offset%32)&&!(transfer_count%32)&&transfer_count&&offset+transfer_count<=352);
 assert(transfer_source==0xd200+352*transfer_bank+offset);
 if(!transfer_bank)memcpy(pages[page]+offset,battle_workspace.map+offset,transfer_count);
 pending=0;
}
${dma}
void ff3_cell_pool_bound(uint8_t n){
 int count=0;
 for(int i=live_head;i!=255;i=links[i])assert(++count<=156);
 assert(count==n);
}
uint8_t ff3_wipe_edge(uint8_t i,uint8_t id,uint8_t clear){
 int k=table[4*i];
 assert(id==i+1);
 battle_workspace.map[k/20*32+k%20]=clear?0:id+frame%3;
 return k/20;
}
typedef struct {uint8_t count,bank;const uint8_t*cells;} DeathAsset;
static const DeathAsset death_assets[]={{156,1,table}};
static struct {uint8_t mask;} animation_state;
static uint8_t resident_profile=4,seed_cell,cell[1],spans[156];
static int visited;
static uint8_t next_cell(uint8_t bank,const uint8_t*p,uint8_t i,uint8_t count,uint8_t mask){
 while(i<count&&!(p[i]&mask))i++;
 return i;
}
static void read_cell(const DeathAsset*a,uint8_t i){cell[0]=i;visited++;}
static uint8_t ff3_death_span(const uint8_t*c){return *c;}
${spanSeed}
static int seeded,full_map;
void ff3_pool_row(uint8_t row,uint8_t origin,uint8_t*out){
 assert(row==seeded&&row<11&&!origin&&out==battle_workspace.map+32*row);seeded++;
 memset(out,row+1,32);memset(out+352,20+row,32);
}
${fn('ff3_wipe_seed')}
${fn('interval')}
${fn('schedule')}
${fn('update_edges')}
${fn('send_rows')}
#define CRITICAL if(1)
static uint8_t LY_REG,STAT_REG,LCDC_REG,party_pending,resident_page,death_video_picture,phase;
static uint16_t party_serial,death_preparations;
static void ff3_pool_map(uint8_t*out,uint8_t flash){
 assert(out==battle_workspace.map);full_map=flash+1;
}
${fn('ff3_wipe_base')}
static struct {uint8_t wait;} preview_source;
${fn('can_latch').replace('((Ff3Death*)0xd800)->wait','preview_source.wait')}
${fn('latch_map')}
int main(void){
 /* Every prefix length, including no idle blank and a long hold. */
 for(int prefix=0;prefix<=74;prefix++){
  seed_cell=visited=0;animation_state.mask=3;resident_dead=2;
  memset(spans,255,156);
  for(int i=0;i<156;i++)table[i]=1<<(i%3);
  for(int i=0;i<prefix;i++){seed_spans(0);assert(visited==(i<52?i+1:52));}
  seed_spans(1);assert(seed_cell==156&&visited==52);
  for(int i=0;i<156;i++)assert(spans[i]==(i%3?255:i));
  cursor=seeded=0;memset(battle_workspace.map,0,704);
  for(int i=0;i<prefix;i++){ff3_wipe_seed(0);assert(seeded==(i<11?i+1:11));}
  phase=4;full_map=0;ff3_wipe_base(0,1);
  assert(!full_map&&phase==1&&cursor==11&&seeded==11);
  for(int i=0;i<352;i++)assert(battle_workspace.map[i]==1+i/32&&battle_workspace.map[352+i]==20+i/32);
 }
 resident_dead=0;memset(table,0,sizeof(table));
 /* The scratch byte can still hold 4 for a different owner. */
 phase=4;cursor=0;ff3_wipe_base(5,0);assert(!cursor&&phase==4&&full_map==6);
 phase=1;ff3_wipe_base(0,1);assert(!cursor&&phase==1&&full_map==1);
 for(int page=0;page<=1;page++)for(int line=0;line<154;line++){
  LY_REG=line;preview_source.wait=1;
  assert(can_latch(1)==(line>0&&line<144));
  assert(!can_latch(0));party_pending=1;assert(!can_latch(1));party_pending=0;
  preview_source.wait=2;assert(!can_latch(1));
  for(int mode=0;mode<4;mode++)for(int fault=0;fault<2;fault++){
   int ok=line>=144&&line<=151&&mode==1&&!fault;
   STAT_REG=mode;text_transfer_fault=fault;phase=2;resident_page=1-page;
   LCDC_REG=0xf7|(resident_page<<3);death_video_picture=11;
   party_serial=death_preparations=0;
   latch_map(page,12);latch_map(page,12);
   assert(resident_page==(ok?page:1-page)&&phase==2+ok);
   assert(LCDC_REG==(0xf7|(resident_page<<3))&&death_video_picture==11+ok);
   assert(party_serial==ok&&death_preparations==ok);
  }
 }
 text_transfer_fault=0;
 for(int back=0;back<2;back++)for(int r=0;r<13;r++)
 for(int lo=0;lo<32;lo++)for(int hi=lo;hi<32;hi++){
  memset(redraw,0,37);interval(r,lo,hi,back);
  int old=back?6:25;
  for(int t=0;t<37;t++){
   int cur=old+(t>r&&t<=r+25?(back?1:-1):0);
   int dirty=t==0?(back?lo<=cur+3:hi+3>=cur):
    cur!=old&&(back?(old<=hi&&cur+3>=lo):(old>=lo&&cur<=hi+3));
   assert(redraw[t]==dirty);old=cur;
  }
 }
 for(int old=0;old<=255;old++)for(int n=1;n<=156;n+=5){
  resident_dead=old;
  memset(pages,0xee,sizeof(pages));memset(battle_workspace.map,0,704);
  for(int i=0;i<n;i++){
   int k=i*37%220;
   table[i*4]=k;table[i*4+1]=i%5?1<<(i%8):i%10?3:10;
   battle_workspace.map[k/20*32+k%20]=i+1;
   edge_spans[i]=i%17&&i%5?i%32+32*(i%8):255;
  }
  schedule(1,table,n,0xb5);
  int page=1;
  for(frame=2;frame<37;frame++){
   if(frame%6==3)continue;
   update_edges(frame);
   send_rows(page,0,low[page],high[page]);low[page]=11;high[page]=0;
   for(int i=0;i<n;i++){
    int k=table[i*4],span=edge_spans[i],v=i+1;
    if(!(table[4*i+1]&~old))v=0;
    else if((table[4*i+1]&(0xb5|old))&&(span==255||frame>=(span&31)))
     v=span<224&&frame>=(span&31)+(span>>5)?0:v+frame%3;
    assert(pages[page][k/20*32+k%20]==v);
   }
   page^=1;
  }
 }
 return 0;
}`);
  const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc)),exe=msvc?'wipe.exe':'wipe';
  for(const [cmd,args]of [[cc,msvc?['/nologo','/std:c11','wipe.c','/Fe:'+exe]:['-std=c11','wipe.c','-o',exe]],[path.join(dir,exe),[]]]){
   const p=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});
   assert.equal(p.status,0,p.stdout+p.stderr+(p.error??''));
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

// Compile the actual cache and stencil code with counted, bounded reads.
// A repeated source may be masked differently on every call.
test('A247 source lifetime, BB13 bands and B711 pattern dependencies',{skip:!process.env.FF3_HOST_CC},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-partial-'));
 try{
  const fn=async(file,name)=>{
   const source=await fs.readFile('src/battle-'+file+'.c','utf8');
   return source.match(new RegExp('^(?:static )?(?:void|uint8_t) '+name+'\\([\\s\\S]*?^\\}','m'))[0];
  };
  await fs.writeFile(path.join(dir,'partial.c'),`
#include <assert.h>
#include <stdint.h>
#include <string.h>
#define BANKED
#define NONBANKED
#define FF3_PAIRED
#define CURRENT_BANK bank_id
#define SWITCH_ROM(b) (bank_id=(b))
#define FF3_TILE_BANK(b) 33
#define FF3_CELL_POOL_LIMIT 54
typedef struct {uint8_t x[13];} Ff3Death;
typedef struct {uint8_t stamp;} DeathAsset;
typedef struct {uint8_t bank; uint8_t *stamps;} DeathStamp;
static uint8_t stamps[1280],edges[2048],*death_edge_pages[]={edges};
static DeathStamp death_stamp_pages[]={{17,stamps}};
static uint8_t bank_id=124,resident_profile,resident_dead,cell[40],erase[8];
static int scene_formation;
${await fn('death-video','mask_cell')}
static uint8_t src[256][16],directory[67];
static struct {int bank;uint8_t *patterns;} ff3_current_bg={26,directory};
static int reads[34];
static uint8_t* tile_source(uint16_t key){assert(key<256);return src[key];}
static void ff3_party_copy(int b,const void*p,void*out,int n){
 if(b==26)assert((const uint8_t*)p+n<=directory+1+2*directory[0]);
 else assert(b==33&&n==16);
 reads[b]++;memcpy(out,p,n);
}
${await fn('profile','ff3_pool_tile')}
${await fn('profile','ff3_pool_directory')}
${await fn('profile','ff3_pool_source')}
static uint8_t base,limit,used,active,batch,cell_pool_error,signatures[64],comparison[16];
${await fn('cell-pool','ff3_cell_pool_begin')}
${await fn('cell-pool','ff3_cell_pool_bound')}
${await fn('cell-pool','ff3_cell_source_local')}
static uint8_t effect_glyph[16],text_staging[256];
static int effect_glyph_hits,effect_glyph_reads,recorded[512];
static void read_vram(int bank,int addr,uint8_t*p,int n){memset(p,(addr-32768)/16+bank,n);}
static void cache_glyph(int key){recorded[key]++;assert(effect_glyph[0]==(uint8_t)(key+(key>>8)));}
${await fn('effect-freeze','glyph')}
int main(void){
 uint16_t aligned[33];uint8_t *dir=(uint8_t*)aligned+1,g[16];
 for(int i=0;i<32;i++){directory[1+2*i]=i;memset(src[i],i,16);}
 for(int i=0;i<=32;i++){directory[0]=i;ff3_pool_directory(dir);assert(*dir==i);}
 reads[26]=0;
 assert(ff3_cell_pool_begin(160,4,1));ff3_cell_pool_bound(4);
 for(int j=0;j<8;j++){
  ff3_cell_source_local(3,g,dir);assert(!memcmp(g,src[3],16));memset(g,0,16);
 }
 assert(!reads[26]&&reads[33]==1);
 ff3_cell_source_local(7,g,dir);assert(g[0]==7);
 ff3_cell_source_local(3,g,dir);assert(g[0]==3&&reads[33]==3);
 active=0;src[3][0]=91;
 assert(ff3_cell_pool_begin(160,4,0));ff3_cell_source_local(3,g,0);assert(g[0]==91&&reads[26]==2);
 active=0;assert(ff3_cell_pool_begin(160,4,1));ff3_cell_pool_bound(5);
 memset(signatures,77,64);memset(comparison,88,16);
 ff3_cell_source_local(3,g,dir);assert(g[0]==91&&signatures[48]==77&&comparison[3]==88);
 ff3_cell_source_local(32,g,dir);assert(!g[0]&&reads[26]==3);
 directory[0]=33;directory[65]=7;ff3_pool_directory(dir);assert(*dir==32);
 ff3_cell_source_local(32,g,dir);assert(g[0]==7);
 memset(text_staging,255,256);
 for(int i=0;i<10;i++){glyph(1,0);assert(effect_glyph[0]==1);glyph(0,8);assert(effect_glyph[0]==8);}
 assert(recorded[256]==1&&recorded[8]==1&&effect_glyph_hits==18);
 Ff3Death d;DeathAsset a={0};
 for(int i=0;i<1280;i++)stamps[i]=i*17;
 for(int i=0;i<2048;i++)edges[i]=i*11+(i>>3);
 for(int k=0;k<4096;k++){
  int back=k&1;resident_profile=4+back;resident_dead=k&2;cell[0]=k%20;cell[6]=2;
  for(int i=0;i<13;i++)d.x[i]=(k+3*i)%32;
  for(int i=0;i<8;i++){cell[15+i]=(k+i)%5?k*9+i:0;cell[7+i]=cell[15+i]?48+(k+i*3)%104:0;}
  mask_cell(&d,2,&a);assert(bank_id==124);
  uint8_t removed=0,surviving=0;
  for(int i=0;i<8;i++){
   int y=cell[7+i],v=cell[15+i];
   if(v&&!resident_dead)v&=~edges[8*stamps[back*640+20*d.x[(y-48)/8]+cell[0]]+y%8];
   assert(erase[i]==v);
   removed|=v;surviving|=cell[15+i]^v;
  }
  if(!resident_dead)assert(cell[2]==removed&&cell[3]==surviving);
 }
 return 0;
}`);
  const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc)),exe=msvc?'partial.exe':'partial';
  for(const [cmd,args]of [[cc,msvc?['/nologo','/std:c11','partial.c','/Fe:'+exe]:['-std=c11','partial.c','-o',exe]],[path.join(dir,exe),[]]]){
   const p=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});
   assert.equal(p.status,0,p.stdout+p.stderr+(p.error??''));
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('B1F8 bubble update matches full raw and projected shadows in both directions',{skip:!process.env.FF3_HOST_CC},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-bubbles-'));
 try{
  const {data}=await input(),at=16+0x33*8192+(0xaeb2&8191);
  const code=await fs.readFile('src/battle-strike-video.c','utf8');
  const shot=code.match(/^static uint8_t pre_shot\([\s\S]*?^}/m)[0];
  const grid=code.match(/^static void black_grid\([\s\S]*?^}/m)[0];
  const project=code.match(/^static uint8_t project\([\s\S]*?^}/m)[0];
  await fs.writeFile(path.join(dir,'grid.c'),`
#include <assert.h>
#include <stdint.h>
#include <string.h>
static const uint8_t pre_bubbles[]={${[...data.subarray(at,at+32)]}};
static uint8_t party_page,animation_source[160],party_oam0[160],party_oam1[160];
void ff3_native_service(void){}
${project}
${grid}
// Compare the paired reader with per-slot reads through arrival.
static struct {uint8_t map[704];} battle_workspace;
static struct {uint8_t magic_targets;} animation_state;
static struct {uint8_t x[4],y[4];} party_state;
static uint8_t actor,center[4],strike_angles[64],strike_centers[64];
static unsigned reads;
#define ANGLE_BANK 29
#define FF3_CENTER_BANK 54
#define ANGLE_PROFILE 1
#define FF3_CENTER_PROFILE 0
void ff3_party_copy(uint8_t bank,const void*p,void*q,uint16_t n){reads++;memcpy(q,p,n);}
uint8_t component(uint8_t a,uint8_t d){return (a&64)?-(d/2+(a&7)):d/8;}
void mirror(uint8_t*q){q[3]=247-q[3];q[2]^=64;}
${shot.replace('pre_shot','scalar_shot')}
#define FF3_PAIRED
${shot}
static void missiles(void){
 uint8_t out[2][160],src[2][160],active[2],n[2];
 for(int i=0;i<32;i++)strike_angles[32+i]=i;
 for(int i=0;i<8;i++)strike_centers[4*i]=86+12*i;
 for(actor=0;actor<4;actor++)for(int back=0;back<2;back++)for(int mask=1;mask<256;mask++){
  party_state.x[actor]=200;party_state.y[actor]=44+actor*22;
  animation_state.magic_targets=active[0]=active[1]=mask;
  memset(src,240,sizeof(src));
  for(int t=0;t<15;t++){
   memset(out,0,sizeof(out));
   for(int j=0;j<2;j++){
    memcpy(animation_source,src[j],160);battle_workspace.map[72]=active[j];reads=0;
    n[j]=j?pre_shot(out[j],back,t,6):scalar_shot(out[j],back,t,6);
    active[j]=battle_workspace.map[72];memcpy(src[j],animation_source,160);
   }
   assert(n[0]&&n[0]==n[1]&&reads==(t?0:2)&&active[0]==active[1]);
   assert(!memcmp(out[0],out[1],160)&&!memcmp(src[0],src[1],160));
  }
 }
}
int main(void){
 missiles();
 uint8_t expected[160],out[160],raw[160];
 for(int back=0;back<2;back++)for(int actor=0;actor<4;actor++)for(party_page=0;party_page<2;party_page++){
  uint8_t*front=party_page?party_oam1:party_oam0;
  memset(front,0xa5,160);memset(animation_source,0xe2,160);
  for(int step=0;step<3;step++){
   for(int i=0;i<16;i++){
    uint8_t *q=animation_source+40+4*i,b=pre_bubbles[(step&1)*16+i];
    q[0]=40+actor*28+8*(i>>2);q[3]=170+8*(i&3);
    q[1]=73+(b&15);q[2]=3|(b&192);
    if(back){q[3]=247-q[3];q[2]^=64;}
   }
   if(!step){
    assert(project(front,10,10,26,back?-16:-80,-33-actor*4)==26);

   }else{
    assert(!memcmp(raw,animation_source,160));
    memcpy(expected,front,160);
    assert(project(expected,10,10,26,back?-16:-80,-33-actor*4)==26);
    assert(!memcmp(out,expected,160));
    memcpy(front,out,160);
   }
   black_grid(out,back,step?0:16);memcpy(raw,animation_source,160);
  }
 }
 return 0;
}`);
  const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc)),exe=msvc?'grid.exe':'grid';
  for(const [cmd,args]of [[cc,msvc?['/nologo','/std:c11','grid.c','/Fe:'+exe]:['-std=c11','grid.c','-o',exe]],[path.join(dir,exe),[]]]){
   const p=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});
   assert.equal(p.status,0,p.stdout+p.stderr+(p.error??''));
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

// Exercise the real foreground/IRQ handoff. A simulated blank can end after
// any chunk, including the last tile, before the first map row is visible.
test('BB13 chains CHR before map DMA and services audio at the existing deadlines',{skip:!process.env.FF3_HOST_CC},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-chain-'));
 try{
  const extract=async(file,name)=>{
   const s=await fs.readFile('src/'+file+'.c','utf8');
   return s.match(new RegExp('^(?:static )?(?:void|uint8_t|uint16_t) '+name+'\\([^;]*?\\)[^;{]*\\{[\\s\\S]*?^\\}','m'))[0];
  };
  // VBK is restored before measured(). Sample it at the DMA command.
  const pump=(await extract('text-vblank','pump')).replace(/__asm[\s\S]*?__endasm;/g,'')
   .replace('HDMA5_REG=(n>>4)-1;', '(dmaBank=VBK_REG,HDMA5_REG=(n>>4)-1);');
  const batch=(await extract('text-vblank','ff3_wipe_batch')).replace('__asm halt __endasm;','irq();');
  await fs.writeFile(path.join(dir,'chain.c'),`
#include <assert.h>
#include <stdint.h>
#define FF3_PAIRED
#define FF3_EFFECTS
#define BANKED
#define NONBANKED
#define CRITICAL
#define CURRENT_BANK 124
#define SWITCH_ROM(n) assert(0)
#define HIDE_WIN assert(0)
#define FF3_VIDEO_BATTLE 2
#define FF3_AUDIO_AHEAD 205
static uint8_t pending,owner,transfer_bank,transfer_rom_bank,transfer_dma_length;
static uint16_t transfer_source,transfer_address,transfer_count,prepare_due,now;
static uint8_t cache_request,native_request,scene_video_owner=2,text_transfer_fault;
static int VBK_REG,HDMA1_REG,HDMA2_REG,HDMA3_REG,HDMA4_REG,HDMA5_REG;
static int BCPS_REG,OCPS_REG,BCPD_REG,WX_REG,WY_REG,LCDC_REG;
static int text_transfer_chunks,text_transfer_bytes,frozen_bytes;
static uint8_t text_staging[256],effect_palettes[128],cell_pool_error,active,base,used,batch;
static int budget,quota,tiles,rows,first,dest,offset,calls,frozen,dmaBank;
static void water_upload(void){assert(0);}
static void restore_next(void){assert(0);}
static void palette_batch(void){assert(frozen&&pending==5&&transfer_count==4);}
static uint16_t ff3_clock_now(void){return now;}
static int ready(void){return budget>0;}
static void measured(void){
 int src=HDMA1_REG*256+HDMA2_REG,addr=HDMA3_REG*256+HDMA4_REG,n=16*(HDMA5_REG+1);
 assert(owner&&budget>0);budget--;
 if(frozen){
  if(pending==11)assert(!transfer_bank&&transfer_address==0x9800-transfer_count);
  else if(pending==10)assert(!transfer_bank&&transfer_rom_bank==3&&transfer_address==0x9000);
  else assert(pending==5&&transfer_bank);
  return;
 }
 assert(n>0&&n<=256);
 if(pending==11){
  assert(!VBK_REG&&dmaBank==1&&transfer_bank==1&&src==0xd950+tiles&&addr==0x8000+16*first+tiles);
  tiles+=n;
 }else{
  int attr=rows>=352;
  assert(pending==(transfer_dma_length==22&&!attr?14:13)&&transfer_bank==attr&&tiles==16*used);
  assert(!VBK_REG&&dmaBank==attr&&offset+rows%352+n<=352);
  assert(src==0xd200+offset+rows&&addr==dest+offset+rows%352);
  rows+=n;
 }
}
${await extract('audio-native','ff3_wipe_audio_due')}
${await extract('battle-cell-pool','ff3_cell_pool_tail')}
${await extract('text-vblank','wipe_continue')}
${await extract('text-vblank','pattern_continue')}
${pump}
static void ff3_text_service(void){
 assert(!owner&&pending&&ff3_wipe_audio_due());calls++;prepare_due+=34;
}
static void irq(void){assert(!owner&&pending);now++;budget=quota;pump();}
${batch}
int main(void){
 for(int mode=1;mode<=3;mode++){
  int lead=mode==1?136:mode==2?205:274;
  cache_request=mode;now=65535;
  for(int d=-1;d<=1;d++){prepare_due=now+lead+d;assert(!!ff3_wipe_audio_due()==(d<=0));}
  native_request=7;assert(ff3_wipe_audio_due());native_request=0;
 }
 for(int page=0;page<2;page++)for(int y=0;y<11;y++)for(int end=y+1;end<=22;end++)
 for(int n=0;n<=16;n++)for(quota=1;quota<=5;quota++){
  if(end>11&&(end!=22||y))continue;
  dest=page?0x9c40:0x9840;offset=y*32;first=256-n;
  base=first;active=1;used=batch=n;tiles=rows=calls=0;budget=quota;
  now=65535;prepare_due=now+274;text_transfer_bytes=text_transfer_chunks=0;
  uint16_t tail=ff3_cell_pool_tail();
  assert(!active&&!batch&&!cell_pool_error);
  ff3_wipe_batch(tail,page,y,end);
  assert(!pending&&!owner&&!text_transfer_fault&&tiles==16*n&&rows==(end-y)*32);
  assert(text_transfer_chunks==(n!=0)+(end==22?4:(rows+255)/256));
  assert(text_transfer_bytes==tiles+rows&&calls==(text_transfer_chunks>quota));
 }
 // The same command in VRAM bank 0 still restores the frozen layer
 // followed by its palette, even with just one transfer per blank.
 frozen=1;transfer_source=0xd950;transfer_address=0x9700;transfer_count=256;
 transfer_bank=0;transfer_rom_bank=3;pending=11;frozen_bytes=128;
 budget=1;pump();assert(pending==11&&transfer_count==128);
 budget=1;pump();assert(pending==10&&transfer_source==0xdb00&&transfer_count==128);
 budget=1;pump();assert(pending==5&&transfer_count==4);
 budget=1;pump();assert(!pending&&!owner);frozen=0;
 for(int end=12;end<=23;end++){
  ff3_wipe_batch(0,0,end==22?1:0,end);
  assert(text_transfer_fault&&!pending);text_transfer_fault=0;
 }
 ff3_wipe_batch(0xff02,0,0,1);assert(text_transfer_fault&&!pending);
 text_transfer_fault=0;scene_video_owner=1;
 ff3_wipe_batch(0x8001,0,0,1);assert(text_transfer_fault&&!pending);
 return 0;
}`);
  const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc)),exe=msvc?'chain.exe':'chain';
  for(const [cmd,args]of [[cc,msvc?['/nologo','/std:c11','chain.c','/Fe:'+exe]:['-std=c11','chain.c','-o',exe]],[path.join(dir,exe),[]]]){
   const p=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});
   assert.equal(p.status,0,p.stdout+p.stderr+(p.error??''));
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

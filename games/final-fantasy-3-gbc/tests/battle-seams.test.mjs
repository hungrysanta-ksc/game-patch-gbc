import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {input} from '../tools/source.mjs';
import {deathMachine} from '../tools/battle-death-resources.mjs';
import {residentEnemy} from '../tools/battle-resident-bg.mjs';
import {v6PartyOam} from '../tools/battle-party-oam-source.mjs';
import {reinforcementAssets} from '../tools/reinforcement-source.mjs';
import {magicSource} from '../tools/battle-magic-source.mjs';
import {itemUseTables} from '../tools/battle-item-use-source.mjs';
import {strikeSliceAnchor} from '../tools/battle-strike-assets.mjs';
import {checkSeamAlias} from '../tools/encounter-screen-assets.mjs';

test('Sealed Cave B68D preserves projected enemy colors across the whole count range and both orientations',async()=>{
 const {data}=await input(),cases=[];
 for(const formation of [7,8,10])for(const count of [2,3,4])for(const back of [false,true]){
  const counts=formation===10?[1,count+1,0,0]:[count,0,0,0];
  const {p}=deathMachine(data,{formation,counts,back}),bg=residentEnemy(p);
  if(formation!==7){
   checkSeamAlias(bg);
   const palette=Buffer.from(bg.palette);palette[56]^=1;
   assert.throws(()=>checkSeamAlias({...bg,palette}),/seam palette mismatch/);
  }
  cases.push(borrowCase(formation,bg));
 }
 assert.equal(cases.length,18);
 if(process.env.FF3_HOST_CC)await checkBorrow(cases);
});

function borrowCase(formation,bg,poses=Buffer.alloc(192)){
 const attr=Buffer.alloc(576),oam=Buffer.alloc(32);
 for(let y=0;y<11;y++)bg.maps.copy(attr,64+y*32,616+y*56,648+y*56);
 let countObj=0;
 for(let i=0;i<bg.objects.length;i++){
  const row=bg.residual.subarray(i*5),x=row.readUInt16LE(0);
  if(x>=160&&x<=440)continue;
  oam.set([row[2]+16,x>440?x-440:x+8,row[3],row[4]],countObj++*4);
 }
 assert.ok(countObj<=8);
 return Buffer.concat([Buffer.from([formation&255,formation>>8,countObj]),attr,bg.palette.subarray(32,64),oam,poses]);
}

// Derive the nonblank 8x16 rows from B765, independently of the C
// pair packer. B7AD targets use different anchors on the two sides.
function caveGrids(frames,back,offset){
 const hits=frames.filter(f=>f.pc===0xb7ad),grids=new Map();
 for(const f of hits){
  const rows=[new Set(),new Set(),new Set()];
  const y=f.y-(f.enemy?16:(f.props&32?24:12));
  const top=f.enemy?strikeSliceAnchor(f.x,f.y,back,offset)[1]-16:
   Math.max(0,Math.min(96,y-33-4*f.target));
  for(let i=0;i<36;i++){
   const tile=f.raw[4*i+1];
   if(!tile||!f.chr.subarray(16*tile,16*tile+16).some(Boolean))continue;
   const dy=f.raw[4*i]-y;
   assert.ok(dy>=0&&dy<48&&dy%8===0);
   rows[dy>>4].add(f.raw[4*i+3]);
  }
  const grid=rows.flatMap((r,j)=>[top+16*j,r.size]);
  grids.set(grid.join(),grid);
 }
 return {grids,targets:[...new Set(hits.map(f=>f.target))]};
}

test('Sealed Cave 10 preserves B3, B2 and returning enemy spell 43 within the B765 line budget',async()=>{
 const {data}=await input(),cases=[];
 const {itemSpells}=itemUseTables(data).tables;
 assert.equal(itemSpells[0xb3-0x98],37);
 assert.equal(itemSpells[0xb2-0x98],36);
 for(const back of [false,true]){
  // Select the two campaign profiles by source formation and party.
  for(const item of [0xb3,0xb2,null]){
   const opts={formation:10,counts:[1,5,0,0],back,rows:[0,0,0,0],jobs:[1,1,1,item===0xb3?1:5]};
   const {p,m}=deathMachine(data,opts),bg=residentEnemy(p),poses=Buffer.alloc(192);
   v6PartyOam(m.physicalOam.subarray(160),back).copy(poses);
   let caster;
   const cast=magicSource(data,{...opts,profile:back?2:0,...(item?
    {spell:itemSpells[item-0x98],itemActor:0,mask:0xfc,enemy:true,
     traceCast:f=>{if(f.pc===0xb31b)caster=f.raw;}}:
    {spell:43,mask:0xf0})});
   const {grids,targets}=caveGrids(cast.frames,back,p.enemyXOffset);
   if(item){
    // B31B advances the first actor only. Preserve the three idle rows.
    const advanced=v6PartyOam(Buffer.concat([caster.subarray(0,24),Buffer.alloc(72,240)]),back);
    assert.equal(advanced[1]-poses[1],back?16:-16);
    advanced.copy(poses,0,0,24);
    assert.deepEqual(targets,[0,1,2,3,4,5]);
    assert.equal(grids.size,6);
    assert.ok(grids.has(item===0xb3?'13,4,29,5,45,4':'13,6,29,6,45,6'));
   }else{
    // Enemy 81 used 2B on the second actor. Exercise every party row.
    assert.deepEqual(targets,[0,1,2,3]);
    assert.deepEqual(cast.sounds,[255,201,201,201,201]);
    assert.equal(grids.size,4);
    assert.ok(grids.has('23,6,39,3,55,4'));
   }
   poses.set([...grids.values()].flat(),96);
   const view=borrowCase(10,bg,poses);
   assert.equal(view[2],6);
   cases.push(view);
  }
 }
 if(process.env.FF3_HOST_CC)await checkBorrow(cases);
});

test('340 reserve Breakga retains every seam color across replacements, prone poses and both directions',async()=>{
 const {data}=await input(),cases=[];
 // A4FE materializes a fresh caster. Spell 8 enters B68D even though
 // its B7AD objects are transparent, and must preserve all seven waits.
 assert.deepEqual([...reinforcementAssets(data,340).record.subarray(55)],[99,7,8,9,7,8,9,7,8]);
 for(const back of [false,true]){
  const opts={formation:340,counts:[1,0,0,0],back,terrain:79};
  const {frames,sounds}=magicSource(data,{...opts,profile:back?2:0,spell:8,enemySpecial:7,mask:64});
  assert.deepEqual(frames.map(f=>f.pc),[0xac40,0xb7ad,0xb7ad,0xb7ad,0xb7ad,0xb70e,0xbb12]);
  assert.deepEqual(sounds,[255,154]);
  const poses=Buffer.concat([0,128].map(status=>{
   const {m}=deathMachine(data,{...opts,partyStatus:Array(4).fill(status)});
   return v6PartyOam(m.physicalOam.subarray(160),back);
  }));
  for(const [count,replaced] of [[1],[2],[2,0],[2,1]]){
   const {p}=deathMachine(data,{...opts,counts:[count,0,0,0],reserve:true,replaced});
   const bg=residentEnemy(p);
   const seams=new Set();
   for(let i=0;i<616;i++)if(i%56<20&&(bg.maps[616+i]&4))seams.add(bg.maps[616+i]&7);
   assert.deepEqual([...seams].sort(),count===1||replaced===1?[5,6,7]:[5,6]);
   assert.notDeepEqual(bg.palette.subarray(40,48),bg.palette.subarray(56,64));
   cases.push(borrowCase(340,bg,poses));
  }
 }
 assert.equal(cases.length,8);
 if(process.env.FF3_HOST_CC)await checkBorrow(cases);
});

// Compile the production palette allocator and retained-pair packing.
// Each 8px glyph holds a unique token so both halves can be compared
// at their original Y, regardless of blank-half placement.
async function checkBorrow(cases){
 const read=f=>fs.readFile(new URL('../src/'+f,import.meta.url),'utf8');
 const freeze=await read('battle-effect-freeze.c'),magic=await read('battle-magic-video.c');
 const keep=freeze.match(/^static uint8_t keep\([\s\S]*?^\s*\|\|.*?;\}/m)[0];
 const remap=freeze.match(/^static uint8_t remap_seams\([\s\S]*?^\}/m)[0];
 const policy=magic.match(/^static uint8_t seam_policy\([\s\S]*?^\}/m)[0];
 const single=magic.match(/^static uint8_t single_policy\([\s\S]*?^\}/m)[0];
 const select=magic.match(/^ \{extern volatile uint16_t scene_formation;\r?\n  \/\* A confused actor[\s\S]*?^ \}/m)[0];
 const capacity=magic.match(/^static uint8_t capacity\([\s\S]*?^\}/m)[0];
 const pack=magic.slice(magic.indexOf(' retained=paired=0;'),magic.indexOf(' /* B589 ownership:'));
 assert.ok(pack.includes('retained==18'));
 const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc));
 const dir=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'ff3-seams-'));
 const exe=process.platform==='win32'?'seams.exe':'seams';
 const run=(program,args)=>{
  const r=spawnSync(program,args,{cwd:dir,encoding:'utf8'});
  if(r.error)throw r.error;
  assert.equal(r.status,0,r.stdout+r.stderr);
  return r.stdout;
 };
 try{
  await fs.writeFile(path.join(dir,'cases.bin'),Buffer.concat(cases));
  await fs.writeFile(path.join(dir,'seams.c'),`#include <stdint.h>
#include <string.h>
#include <stdio.h>
#define FF3_PAIRED
#define FF3_SCENE_LAYOUT
${(await read('battle-effect-freeze.h')).match(/^#define FF3_FREEZE_(?:BLIZZARD|PRONE|SINGLE) .*$/gm).join('\n')}
${magic.match(/^#define FF3_FREEZE_COAST .*$/m)[0]}
uint8_t animation_base[160],effect_keep_head,stone_live,effect_members[320],text_staging[256],
 effect_palettes[128],effect_freeze_error,cells,effect_retained,retained,base[72],packed[144],
 glyph[16],backup[32],attr[576],ink[576],poses[192];
uint16_t effect_keys[112];
volatile uint16_t scene_formation;
unsigned peak_before,peak_after,peak_line,cave_peak;
uint8_t grid_rows[6],prepared_kind,magic_prepare_stage;
void ff3_native_service(void){}
uint8_t store(int a,void*p,int n,int w){if(a!=1312||n!=32||w)return 0;memcpy(p,backup,n);return 1;}
uint8_t ff3_live_stone_overlap(uint8_t x,uint8_t y){return 0;}
void read_vram(int b,int addr,uint8_t*d,int length){memset(d,(addr-0x8000)/16,length);}
void ff3_text_copy(int b,int addr,const uint8_t*s,int length){memcpy(ink+addr-0x84a0,s,length);}
void orient(uint8_t*out,uint8_t flags){memcpy(out,glyph,16);}
${policy}
${single}
${capacity}
${keep}
${remap}
static int pack_retained(uint8_t residual){
 uint8_t i,ok,step,*q,*below,paired,*tile,*dst,lower=0;
 int16_t y,end;
 for(i=40-residual;i<40;i++)if(animation_base[4*i]==16+88)lower++;
${pack}
 return 1;
}
static int one(int colors,int residual,int prone){
 uint8_t original[160],mapped[576],used=0,i,*q;
 unsigned n=0;cells=0;
 memset(animation_base,0,128);
 memset(effect_palettes,0xAA,64);
 for(int actor=0,a=colors;actor<4;actor++,a/=3)for(int j=0;j<6;j++){
  uint8_t*q=animation_base+32+actor*24+4*j;
  if(scene_formation==340||(scene_formation==10&&poses[0]))memcpy(q,poses+((prone>>actor)&1)*96+actor*24+j*4,4);
  else{q[0]=26+24*actor+8*(j/2);q[1]=136+8*(j%2);q[2]=1+actor*6+j;}
  q[3]=(q[3]&248)|(a%3);
 }
 effect_keep_head=1;
 ${select}
 if(scene_formation==340){
  int tally[3]={0},chosen=effect_keep_head-FF3_FREEZE_SINGLE;
  if(chosen<0||chosen>=3)return 14;
  for(int i=0;i<4;i++)if(!(prone&(1<<i)))tally[animation_base[35+24*i]&7]++;
  for(int i=0;i<3;i++)if(tally[i]>tally[chosen])return 15;
 }
 for(int i=0;i<40;i++){
  const uint8_t*q=animation_base+4*i;
  if(!q[0])continue;
  if(i>=32||keep(q)){memcpy(original+n*4,q,4);n++;}
  else{
   if(scene_formation==340&&(((prone>>((i-8)/6))&1)||(q[3]&7)+FF3_FREEZE_SINGLE!=effect_keep_head))return 12;
   effect_keys[cells++]=(4+(q[3]&7))<<10;
  }
 }
 if(n>(scene_formation==340?32:20))return 1;
 for(int off=0;off<576;off+=256){
  int bytes=off==512?64:256;memcpy(text_staging,attr+off,bytes);
  if(!remap_seams(bytes,&used))return 2;
  memcpy(mapped+off,text_staging,bytes);
 }
 for(int i=0;i<cells;i++)if(effect_palettes[(effect_keys[i]>>10)*8]!=0xAA)return 3;
 for(int i=0;i<576;i++){
  uint8_t a=attr[i],b=mapped[i];if((a&248)!=(b&248))return 4;
  if(!(a&4)){if(a!=b)return 5;continue;}
  int row=(scene_formation==8||scene_formation==10)&&(a&7)==5?7:a&7;
  if(memcmp(backup+(row-4)*8,effect_palettes+(b&7)*8,8))return 6;
 }
 effect_retained=n;memset(animation_base,0,160);
 memcpy(animation_base+160-n*4,original,n*4);
 if(!pack_retained(residual)||retained>18)return 7;
 for(unsigned i=0;i<n;i++){
  uint8_t*q=original+4*i;int found=0;
  for(int j=0;j<retained;j++)for(int half=0;half<=1;half++){
   uint8_t*p=base+4*j;
   if(p[0]+8*half==q[0]&&p[1]==q[1]&&p[3]==(q[3]&7)&&ink[j*32+half*16]==q[2])found++;
  }
  if(found!=1)return 8;
 }
 // A full B68D row has six nonblank cells. Formation 8 retains
 // one actor without reducing this worst-case row budget.
 if(scene_formation==8)for(int y=0;y<144;y++)if(packed[y]>4)return 9;
 if(scene_formation==10&&poses[0]){
  if(n+cells!=24+residual)return 16;
  for(int g=0;g<6;g++){
   memcpy(grid_rows,poses+96+g*6,6);
   prepared_kind=grid_rows[1]!=0;
   if(!capacity()||retained+grid_rows[1]+grid_rows[3]+grid_rows[5]>40)return 17;
   for(int r=0;r<6;r+=2)for(int y=grid_rows[r];y<grid_rows[r]+16;y++){
    unsigned load=packed[y]+grid_rows[r+1];
    if(load>cave_peak)cave_peak=load;
   }
  }
 }
 if(scene_formation==340){
  if(n>peak_before)peak_before=n;
  if(retained>peak_after)peak_after=retained;
  for(int y=0;y<144;y++)if(packed[y]>peak_line)peak_line=packed[y];
  if(peak_line>10)return 13;
 }
 return 0;
}
int main(void){
 FILE*f=fopen("cases.bin","rb");uint8_t h[3],oam[32];int i=0;if(!f)return 10;
 while(fread(h,1,3,f)==3){
  if(fread(attr,1,576,f)!=576||fread(backup,1,32,f)!=32||fread(oam,1,32,f)!=32||fread(poses,1,192,f)!=192)return 11;
  scene_formation=h[0]+256*h[1];
  for(int c=0;c<81;c++)for(int prone=0;prone<(scene_formation==340?16:1);prone++){
   memcpy(animation_base+128,oam,32);
   int error=one(c,h[2],prone);
   if(error){printf("view=%d colors=%d prone=%d error=%d",i,c,prone,error);return error;}
  }
  i++;
 }
 if(peak_before)printf("340 retained peak before=%u after=%u per-line=%u",peak_before,peak_after,peak_line);
 if(cave_peak)printf("10 peak per-line=%u",cave_peak);
 return i!=${cases.length};
}`);
  run(cc,msvc?['/nologo','/std:c11','seams.c','/Fe:'+exe]:['-std=c11','seams.c','-o',exe]);
  const report=run(path.join(dir,exe),[]);
  if(report)console.log(report);
 }finally{
  assert.equal(path.dirname(await fs.realpath(dir)),await fs.realpath(os.tmpdir()));
  await fs.rm(dir,{recursive:true});
 }
}

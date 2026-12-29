import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {input} from '../tools/source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {npcOriginal} from '../tools/dialogue-source.mjs';
import {scriptState} from '../tools/story-field-audit.mjs';
import {stateCpu,segment} from '../tools/state-source.mjs';
import {urAssets,ruinShops,sleepPalette,townHeader} from '../tools/ur-town.mjs';
import {nautilusHeader} from '../tools/nautilus.mjs';

const {data}=await input();
const script=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
test('141 checks switch 68. Only the first visit reveals the ship and dismisses Une',()=>{
 const before=Buffer.alloc(1024),ops=script(162);
 const after=scriptState(data,{fieldWorld:3},before,ops);
 const first=npcOriginal(data,3,141,before.subarray(32,48));
 assert.equal(first.event,162);
 assert.deepEqual([...first.dialogue.subarray(0,2)],[185,180]);
 const args=op=>ops.filter(row=>row.op===op).map(row=>row.operand);
 assert.deepEqual(args(0xf0),[1]);
 assert.deepEqual(args(0xf1),[114,115,116,117,112,118,113]);
 assert.deepEqual(args(0xf8),[49,35,35,43,33]);
 assert.deepEqual(args(0xef),[9]);
 assert.deepEqual(args(0xfb),[0]);
 assert.deepEqual(args(0xee),[0]);
 assert.deepEqual([after[40],after[43],after[166]],[16,128,32]);
 assert.equal(npcOriginal(data,3,141,after.subarray(32,48)).event,163);
 assert.deepEqual(script(163).map(x=>x.op),[240,203,253,255]);
 const c=stateCpu(data),m=c.m;
 c.banks=[58,59,62,63];m[0x71]=args(0xf9)[0];c.call(0xb750);
 assert.deepEqual([m[0x730],m[0x45],m[0xab]],[25,0,192]);
 c.banks=[0,1,62,63];segment(c,0xe2df,0xe2f5);
 assert.deepEqual([m[0x27]+7,m[0x28]+7],[12,65]);
 const start=ops.findIndex(x=>x.op===0xc1);
 assert.deepEqual([ops[start+1].op,ops[start+1].operand],[0xfe,16]);
 assert.equal((m[0x27]+7-17)&255,251);
 assert.equal(data[0x850],180);
});
const cabin=urAssets(data,[180]);
test('918A/9319 bed selection and B220 cabin shops persist across the world boundary',()=>{
 const surface=urAssets(data,[436]),ruins=urAssets(data,ruinShops);
 assert.deepEqual(cabin.shops,surface.shops);
 assert.deepEqual(cabin.shops.map(s=>[s.id,s.type,s.list.length]),[[228,9,8],[235,7,8],[241,8,8],[251,10,6]]);
 assert.deepEqual(cabin.beds,[[180,7,11,81,62]]);
 assert.deepEqual(surface.beds,[[436,7,11,81,62]]);
 assert.deepEqual(ruins.beds,[6,7,8,11].map(x=>[267,x,3,36,62]));
 assert.deepEqual(sleepPalette(data,436),sleepPalette(data,180));
 assert.deepEqual(sleepPalette(data,267),sleepPalette(data,8));
});

// Execute EF 09. Capture each preceding page at A870 DMA and substitute
// RTS only for display/audio service, restoring the caller's PRG pair.
function reveal(){
 const c=stateCpu(data),m=c.m,frames=[];
 c.banks=[58,59,62,63];m[0x71]=9;c.pc=0xb6b4;
 assert.equal(c.read(0xa1c8),0x60);
 for(let budget=2000000;c.pc!==0xa6ae;){
  if(!--budget)throw Error('Timeout at '+c.pc.toString(16));
  if(c.pc===0xa870){frames.push(Buffer.from(m.subarray(0x200,0x300)));m[0xf0]++;c.pc=0xa1c8;}
  if(c.pc===0xc021){c.banks=[58,59,62,63];c.pc=0xa1c8;}
  if(c.pc===0xa68b||c.pc===0xa68e)c.banks=[58,59,62,63];
  c.step();
 }
 assert.deepEqual([frames.length,m[0x33],m[0x42],m[0x46],m[0x6004]],[320,2,7,7,1]);
 return frames;
}
function packed(frame){
 const rows=[];
 for(let i=0;i<256;i+=4){
  const [y,t,a,x]=frame.subarray(i,i+4);
  if(y>=240)continue;
  rows.push([y-31,x-32,t>=192?t-64:t-183,8|(a&3?4:0)|((a&192)>>1)|((a&32)?128:0)]);
 }
 if(rows.length===44){
  // Earliest opaque mask through final mask row. A whole shadow
  // below the edge is hidden, otherwise the unused bottom row goes.
  const bottom=rows[23][0],shadow=rows[40][0];
  if(shadow>=rows[4][0]&&shadow<=bottom)rows.splice(40,4);
  else{assert.ok(bottom>=shadow+8);rows.splice(20,4);}
 }
 assert.ok(rows.length<=40);
 const lines=new Uint8Array(160);
 for(const [y] of rows)for(let i=0;i<8;i++)lines[y+i]++;
 assert.ok(Math.max(...lines)<=8);
 const page=Buffer.alloc(160);
 page.set(rows.flat());
 return page;
}
test('A66A launch DMA fits 40 objects, 8 per line including visible shadow',async()=>{
 const frames=reveal().map(packed);
 assert.equal(frames.filter(p=>p[156]).length,255);
 const header=nautilusHeader(data);
 if(process.env.FF3_HOST_CC)await compareC(header,Buffer.concat(frames));
});

async function compareC(header,frames){
 const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc));
 const root=await fs.realpath(os.tmpdir()),dir=await fs.mkdtemp(path.join(root,'ff3-claim-'));
 const exe=process.platform==='win32'?'ship.exe':'ship';
 function run(program,args){
  const result=spawnSync(program,args,{cwd:dir,encoding:'utf8'});
  if(result.error)throw result.error;
  assert.equal(result.status,0,result.stdout+result.stderr);
 }
 try{
  const src=await fs.readFile(new URL('../src/nautilus.c',import.meta.url),'utf8');
  const start=src.indexOf('static void emerge(void)'),end=src.indexOf('uint8_t ff3_claim_event',start);
  assert.ok(start>0&&end>start);
  const town=await fs.readFile(new URL('../src/town.c',import.meta.url),'utf8');
  const shops=town.slice(town.indexOf('static uint8_t merchant;'),town.indexOf('static uint32_t multiply'));
  const dim=town.slice(town.indexOf('static void darken('),town.indexOf('/* A8A9.')).replace('__asm halt __endasm','sys_time++');
  const samples=[];
  for(const map of [180,436,267]){
   if(map!==267)for(const s of cabin.shops)samples.push(Buffer.from([s.id,s.type,s.list.length,...s.list]));
   samples.push(sleepPalette(data,map).bytes,Buffer.alloc(32));
  }
  await fs.writeFile(path.join(dir,'frames.bin'),Buffer.concat([frames,...samples]));
  await fs.writeFile(path.join(dir,'ship.c'),`#include <stdio.h>
#include <stdint.h>
#include <string.h>
#include <stdlib.h>
${header}
${townHeader(data)}
#define BANKED
#define FF3_LOGIC_STEP 1
static uint8_t shadow_OAM[160],field_oam[160],_shadow_OAM_base,ff3_game_state[1024];
static uint8_t object_oam_count,object_line_peak,text_staging[256];
static struct {int world,map,camera_x,camera_y,oam_page,render_busy,render_dirty,draws,frame,direction,vehicle,deadline,fraction;} field;
static int services,copies;
static FILE *in;
static void ff3_field_flush(void){}
static void ff3_text_drain(void){}
static int ff3_clock_now(void){return 0;}
static void ff3_native_service(void){services++;}
static void ff3_text_copy(int bank,int addr,uint8_t *p,int n){
 if(bank!=1||addr!=32768||n!=144||memcmp(p,claim_tiles,n))exit(10);
 copies++;
}
static void ff3_field_publish(uint8_t page,uint8_t x,uint8_t y){
 uint8_t expected[160],*actual=page==0xc0?shadow_OAM:field_oam;
 if(page==_shadow_OAM_base||fread(expected,1,160,in)!=160||!field.render_busy)exit(11);
 int visible=0;
 for(int j=0;j<160;j+=4){
  if(!expected[j]&&!actual[j])continue;
  if(memcmp(expected+j,actual+j,4)){
   printf("frame %d cell %d expected %d,%d,%d,%d got %d,%d,%d,%d",field.frame,j/4,
    expected[j],expected[j+1],expected[j+2],expected[j+3],actual[j],actual[j+1],actual[j+2],actual[j+3]);
   exit(12);
  }
  visible++;
 }
 if(visible!=object_oam_count||object_line_peak>8)exit(13);
 _shadow_OAM_base=page;
}
${src.slice(start,end)}
static uint16_t sys_time;
static struct {uint8_t palette[32];} map_workspace;
static void ff3_text_palette_range(int bg,int first,int count,uint8_t *bytes){
 uint8_t expected[32];sys_time++;
 if(bg!=1||first||count!=4||fread(expected,1,32,in)!=32||memcmp(expected,bytes,32))exit(31);
}
${shops}
${dim}
int main(void){
 in=fopen("frames.bin","rb");if(!in)return 20;
 emerge();
 if(field.frame!=320||services!=320||copies!=1)return 21;
 if(field.direction!=2||field.vehicle!=7||ff3_game_state[4]!=1||field.render_busy||!field.render_dirty)return 22;
 for(int map=0;map<3;map++){
  field.world=map?3:0;field.map=map==2?11:180;
  if(map<2)for(int i=0;i<4;i++){
   if(!ff3_merchant(fgetc(in))||shop_type!=fgetc(in)||shop_count!=fgetc(in))return 23;
   for(int j=0;j<shop_count;j++)if(ff3_stock(j)!=fgetc(in))return 24;
  }
  darken(0);darken(1);
 }
 return fgetc(in)==EOF?0:32;
}`);
  run(cc,msvc?['/nologo','/std:c11','ship.c','/Fe:'+exe]:['-std=c11','ship.c','-o',exe]);
  run(path.join(dir,exe),[]);
 }finally{
  assert.equal(path.dirname(await fs.realpath(dir)),root);
  await fs.rm(dir,{recursive:true});
 }
}

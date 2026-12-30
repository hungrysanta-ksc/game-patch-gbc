import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import {auditMountainParty} from '../tools/campaign-resume.mjs';
import {auditWaterfall} from '../tools/desch-audit.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {input} from '../tools/source.mjs';
import {sourceInitialState,stateCpu,segment} from '../tools/state-source.mjs';
import {worldRegion} from '../tools/world-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {bahamutRoom} from '../tools/encounter-catalog.mjs';
import {flightHeader,flightSamples} from '../tools/dragon-flight.mjs';
import {sleepPalette,urAssets} from '../tools/ur-town.mjs';
const {data:r}=await input();
const record=(table,id)=>0x50010+r.readUInt16LE(table+id*2);
const commands=id=>decodeEvent(r,r.readUInt16LE(0x58610+2*id)).commands;

test('Canaan B220 counters, 8E27 inn pricing and 8ED0 continuation',()=>{
 const {shops,beds}=urAssets(r,[36,38,39,41]);
 assert.deepEqual(shops.map(s=>[s.map,s.id,s.type]),[[36,239,8],[38,245,10],[39,232,7],[41,227,9]]);
 assert.deepEqual(beds.map(b=>b[4]),[62,62,62,62]);
 assert.deepEqual(sleepPalette(r,41),sleepPalette(r,8));
 const at=record(0x58210,224);
 assert.equal(r[at+1],175);
 for(let mask=0;mask<16;mask++){
  const c=stateCpu(r);
  c.m[0x7b00]=r[at];
  let fee=0;
  for(let i=0;i<4;i++){
   c.m[0x6102+64*i]=mask&(1<<i)?i&1?64:128:1;
   if(!(mask&(1<<i)))fee+=10;
  }
  c.call(0x8e27);
  assert.equal(c.m[97]+256*c.m[98]+65536*c.m[99],fee);
 }
});

test('92F3 wife, Cid, both switches and EB16 once-only Elixir',()=>{
 const c=stateCpu(r),m=c.m;
 for(const flag of [0,32]){
  m[0x6022]=flag;
  for(const id of [67,68,66,2]){
   const a=record(0x58210,id);
   m.set(r.subarray(a,a+64),0x7b00);c.call(0x92f3);
   assert.equal(m[108],id===67?flag?193:1:id===68?flag?3:1:113);
  }
  const a=record(0x58810,168-152);
  assert.equal(r[a],68);
  m.set(r.subarray(a+1,a+65),0x7b00);c.call(0x9319);
  assert.equal(m[108],flag?14:181);
 }
 assert.deepEqual(commands(181).filter(t=>[231,242].includes(t.op)).map(t=>t.operand),[168,21]);
});

test('C911 mountain gates, EF flight, F7 and guest before F9',()=>{
 const s=sourceInitialState(r),w=worldRegion(r,s);
 for(const id of [2,3]){
  const prop=w.collision[w.cells[256*(id===2?69:66)+88]*2+1];
  assert.equal(prop,128+id);
  for(const cid of [0,64])for(const nest of [0,1])for(const cure of [0,32]){
   const c=stateCpu(r),m=c.m,at=record(0x58890,id);
   m.set(s,0x6000);m[0x6025]=cid;m[0x6024]=nest;m[0x6022]=cure;
   m.set(r.subarray(at,at+64),0x7b00);c.call(0x9274);c.call(0x9319);
   assert.equal(m[108],nest?0:id===3?19:cid?18:0);
  }
  const gate=commands(16+id).find(t=>t.op===251);
  assert.equal(w.gates[gate.operand],id===2?92:94);
 }
 assert.match(flightHeader(r),/#define END_FLIGHT 528/);
 const event=commands(124),site=bahamutRoom(r);
 assert.equal(event[site.index].operand,85);
 assert.deepEqual(event.filter(t=>[246,247,238,250,249].includes(t.op)).map(t=>t.operand),[247,85,3,193,21]);
 assert.deepEqual([w.exits[21],w.exits[85]],[90,81]);
});

test('EA56 after EE 03 distinguishes the introduction and current advice',()=>{
 const c=stateCpu(r),m=c.m;
 m.set(sourceInitialState(r),0x6000);m[0x600b]=3;m[0x6020]|=14;m[0x6024]|=1;
 for(const expected of [180,181,181]){
  c.banks=[60,61,62,63];m[0x7e]=m[0xe1]=0;
  segment(c,0xea56,0xe9dd);
  const [line,...tail]=commands(m[0x6c]);
  assert.deepEqual([line.op,line.operand],[241,expected]);
  c.banks[1]=59;
  for(const {op,operand} of tail){
   if(op===255)break;
   assert.deepEqual([op,operand],[242,102]);m[0x71]=operand;c.call(0xb6e0);
  }
 }
});

test('FF46 distinguishes repeated report batches from repeated physical transfers',()=>{
 const row='18:192:1:271828';
 const partial='dragon-dma:2:1:'+row+','+row+'\n';
 const log=partial+partial+'dragon-dma:3:3:19:220:1:42';
 assert.deepEqual(flightSamples(log),[[18,192,1,271828],[18,192,1,271828],[19,220,1,42]]);
 assert.throws(()=>flightSamples(log+'\ndragon-dma:3:2:18:220:1:7'),/index/);
 assert.throws(()=>flightSamples(partial+'dragon-dma:4:4:19:220:1:42'),/Incomplete/);
});

test('E55B palettes survive line_peak in both directions, including the final restoration',
 {skip:!process.env.FF3_HOST_CC},async()=>{
 const cc=process.env.FF3_HOST_CC;
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-waterfall-'));
 const colors=makeMapAssets(r,{verify:false}).groups.palette[31];
 async function body(file,name){
  const src=await fs.readFile(new URL('../src/'+file,import.meta.url),'utf8');
  const start=src.indexOf(name),end=src.indexOf('\n}',start);
  assert.ok(start>=0&&end>start);
  return src.slice(start,end+2);
 }
 try{
  await fs.writeFile(path.join(dir,'floor.c'),`#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static uint8_t ff3_game_state[1024],text_staging[256],story_world,sounds;
static struct {uint16_t palette[16];} map_workspace;
static struct {uint8_t next,property,subx,suby,speed,frame;} field;
static void ff3_text_palette_range(int bg,int first,int count,const uint8_t *p){
 if(!bg||first||count!=4||p<text_staging||p>text_staging+224)exit(2);
 printf("waterfall:%u:%u:%u:",field.frame,field.speed,field.frame);
 for(int i=0;i<32;i++)printf("%02x",(unsigned)p[i]);
 puts("");
}
static void ff3_event_audio(uint8_t s){if(s!=0xc0)exit(3);sounds++;}
${await body('exploration.c','static void step_damage(')}
${await body('exploration-render.c','static uint8_t line_peak(')}
int main(void){
 uint8_t oam[]={16,8,0,0,159,88,1,0},colors[]={${[...colors]}};
 memcpy(map_workspace.palette,colors,32);field.next=58;
 for(int step=0;step<4;step++)for(int i=1;i<=16;i++){
  field.frame++;field.speed=i!=16;
  field.suby=(step<2?i:16-i)&15;
  step_damage();
  if(line_peak(oam,2)!=1)return 4;
 }
 return sounds!=4;
}`);
  const exe=process.platform==='win32'?'floor.exe':'floor';
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/std:c11','/Fe:'+exe,'floor.c']:['floor.c','-o',exe];
  const build=spawnSync(cc,args,{cwd:dir,encoding:'utf8'});
  assert.equal(build.status,0,String(build.error||build.stdout+build.stderr));
  const result=spawnSync(path.resolve(dir,exe),[],{cwd:dir,encoding:'utf8'});
  assert.equal(result.status,0,String(result.error||result.stderr));
  assert.deepEqual(auditWaterfall(result.stdout,colors,4),{writes:64,flashes:32,restores:4});
  assert.throws(()=>auditWaterfall(result.stdout.replace(/16:0:16:[a-f0-9]+/,'16:0:16:'+'0'.repeat(64)),colors,4),/palette 16/);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('A death on the climb persists through recovery and both mountain landings',()=>{
 const field=Buffer.alloc(80).toString('hex'),living=Buffer.alloc(1024);
 living[460]=96;
 const fallen=Buffer.from(living);fallen[450]=128;fallen[460]=0;
 const storyShots=['outside-town','mountain','medicine-1-0','treated-1-0','summit','nest'].map((label,i)=>
  ({label,frames:i<2?i:i+2,field,state:(i<2?living:fallen).toString('hex')}));
 const shots=[{label:'random',frames:2,cycles:0,field,party:living.toString('hex')},
  {label:'return',frames:3,cycles:1,field,party:fallen.toString('hex')}];
 const q={storyShots,shots,commands:[]};
 assert.equal(auditMountainParty(r,q).encounters,1);
 storyShots.at(-1).state=living.toString('hex');
 assert.throws(()=>auditMountainParty(r,q),/Mountain party/);
});

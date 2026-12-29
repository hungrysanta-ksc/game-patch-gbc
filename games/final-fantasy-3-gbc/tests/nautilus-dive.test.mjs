import test from 'node:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,sourceInitialState,segment} from '../tools/state-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {scriptState} from '../tools/story-field-audit.mjs';

const {data}=await input();
const script=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
const ship=scriptState(data,{fieldWorld:3},sourceInitialState(data),script(159));
const finale=script(86),at=finale.findIndex(t=>t.op===242&&t.operand===7);
const won=scriptState(data,{fieldWorld:3},ship,finale.slice(0,at+1));

// The cave unlocks a precise vehicle command. D219 updates the save
// before the return trip activates the new world page.
test('D219 grants diving before EE removes Doga and before the eight FD returns',()=>{
 const c=stateCpu(data),m=c.m;
 const pc=finale[at].offset-0x50010;
 assert.equal(finale[at-1].op,239);
 assert.equal(finale[at-1].operand,13);
 assert.deepEqual(finale.slice(at,at+4).map(t=>[t.op,t.operand]),[[242,7],[238,0],[245,126],[248,127]]);
 assert.equal(finale.slice(at+4).findIndex(t=>t.op!==253),8);
 m.set(ship,0x6000);m[0x600b]=7;m[0x60af]|=64;
 m[0x78]=3;m[0x6c]=86;m[0x72]=pc;m[0x73]=pc>>8;
 const expected=Buffer.from(m.subarray(0x6000,0x6400));
 assert.equal(expected[32]&192,64);
 for(const [i,[offset,value]]of [[32,expected[32]|128],[11,0],[175,expected[175]&191]].entries()){
  c.call(0xd219);expected[offset]=value;
  assert.equal(m[0x72]+m[0x73]*256,pc+2*(i+1));
  assert.deepEqual(Buffer.from(m.subarray(0x6000,0x6400)),expected);
 }
 assert.equal(won[32],expected[32]);
 c.call(0xd219);
 assert.equal(m[0x7f42],4);
 for(let i=0;i<8;i++){
  m[0xab]=0;c.call(0xd219);
  assert.deepEqual([m[0x6c],m[0x44],m[0xab]],[86,0,64]);
  assert.equal(m[0x72]+m[0x73]*256,pc+9+i);
  assert.deepEqual(Buffer.from(m.subarray(0x6000,0x6400)),expected);
 }
});

// C1E4 dispatches the edge decoded by D29A. C7A5 fetches the current
// metatile from row seven of CC47, then consults the 8F43 collision table.
function press(world,x,y,state=won,key=128,tile){
 const c=stateCpu(data),m=c.m;
 c.banks=[58,59,62,63];m.set(state,0x6000);
 m[0x78]=world;m[0x27]=x-7;m[0x28]=y-7;m[0x42]=m[0x46]=6;
 c.call(0x8f43);m[0x2c]=y;m[0x30]=7;c.call(0xcc47);
 if(tile!==undefined)m[0x7700+x]=tile;
 m[0x20]=key;c.call(0xd29a);
 c.push(0x4f);c.push(255);c.pc=0xc1e4;
 for(let n=0;n<300;n++){
  if([0xd710,0xd6a7,0xd6f2,0x5000].includes(c.pc))return c;
  c.step();
 }
 assert.fail('Unhandled C1E4 route');
}

test('C7A5 requires A, $6020.7 and raw sea tile $1E, not just matching collision',()=>{
 const sea=press(3,44,1);
 assert.equal(sea.m[0x772c],30);
 assert.deepEqual([sea.pc,sea.m[0x7f49]],[0xd6f2,169]);
 const before=press(3,44,1,ship),coast=press(3,30,25);
 assert.equal(coast.m[0x771e],46);
 assert.equal(sea.m[0x400+60],coast.m[0x400+92]);
 for(const c of [before,coast])assert.deepEqual([c.pc,c.p&1,c.m[0x7f49]],[0xd710,1,0]);
 const grass=press(3,126,192);
 assert.deepEqual([grass.pc,grass.p&1,grass.m[0x7f49]],[0xd710,0,164]);
 for(const w of [3,4])assert.equal(press(w,44,1,won,64).pc,0x5000);
 assert.equal(press(4,200,64).pc,0x5000); // C786 refuses to surface through a solid ceiling.
});

// Exhaust both source collision pages, including same-mask tiles and
// synthetic pits not visible from this one parked position. Compare at
// the exact animation entry. D73E itself is checked in the flight suite.
test('C786/C7A5 against world action() for all metatiles, A/B edges and both switch states',{skip:!process.env.FF3_HOST_CC},async()=>{
 const rows=[];
 for(const world of [3,4])for(const state of [ship,won])for(const key of [128,64])for(let t=0;t<128;t++){
  const c=press(world,44,1,state,key,t),m=c.m;
  const mode=c.pc===0xd710?(c.p&1?6:4):c.pc===0xd6a7?8:c.pc===0xd6f2?7:0;
  const dest=mode===7?4:mode===8?3:0;
  rows.push([world,state[32],+(key===64),t,m[0x400+2*t],mode,m[0x7f49],dest,mode===4?0:6]);
 }
 const text=await fs.readFile('src/story-world.inc','utf8');
 const action=text.slice(text.indexOf('static void action('),text.indexOf('/* D622/D97E'));
 const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc));
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-dive-')),exe=process.platform==='win32'?'dive.exe':'dive';
 try{
  await fs.writeFile(path.join(dir,'rows.bin'),Buffer.from(rows.flat()));
  await fs.writeFile(path.join(dir,'dive.c'),`#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#define FF3_PAIRED
#define TRAVEL_BASE 0
static struct {uint8_t world,vehicle,direction,x,y;} field;
static struct {uint8_t collision[256];} map_workspace;
static uint8_t ff3_game_state[1024],story_destination,story_transition,world_jump,fast,story_world_x,story_world_y;
static uint8_t tile,mode,fx;
static uint8_t ground(uint8_t ahead){if(ahead)exit(1);return tile;}
static void region(uint16_t at,uint8_t*out,uint8_t size){if(at!=44||size!=1)exit(2);*out=${data[0x7c861+6]};}
static void ff3_nautilus(uint8_t which){mode=7+which;}
static void ff3_enterprise(uint8_t which){mode=which;}
static void ff3_event_audio(uint8_t arg){if(fx)exit(3);fx=arg;}
static void park(void){}
static void select_ride(uint8_t v,uint8_t play){if(v||!play)exit(4);}
static uint8_t here(uint8_t slot){exit(5);return 0;}
static void embark(uint8_t terrain){exit(6);}
${action}
int main(void){
 uint8_t r[9];
 FILE *fp=fopen("rows.bin","rb");
 if(!fp)return 7;
 for(int i=0;i<${rows.length};i++){
  if(fread(r,1,9,fp)!=9)return 8;
  mode=fx=story_transition=story_destination=0;
  field.world=r[0];field.vehicle=6;ff3_game_state[32]=r[1];
  tile=r[3];map_workspace.collision[2*tile]=r[4];
  action(r[2]);
  if(mode!=r[5]||fx!=r[6]||story_destination!=r[7]||story_transition!=(r[7]?192:0)||field.vehicle!=r[8]){
   printf("row %d world %d tile %d mode %d/%d fx %d/%d",i,r[0],tile,mode,r[5],fx,r[6]);return 9;
  }
 }
 return 0;
}`);
  for(const [cmd,args] of [[cc,msvc?['/nologo','/std:c11','dive.c','/Fe:'+exe]:['-std=c11','dive.c','-o',exe]],[path.join(dir,exe),[]]]){
   const p=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});
   assert.equal(p.status,0,p.stdout+p.stderr+(p.error??''));
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

// D73E normally waits for VBlank and refreshes the water, controls and
// sound. Advance its clock once. Run ship/shadow, BEB7 splash and the
// height loop itself, stopping before C165 or after C18A.
function flight(c,clock){
 const m=c.m,heights=[],splashes=[],sounds=[];
 const write=c.write.bind(c);
 c.write=(k,v)=>{if(k===0x7f49)sounds.push(v);write(k,v);};
 m[0xf0]=clock;
 for(let n=0;n<30000;n++){
  if(c.pc===0x5000||c.pc===0xc108)return {heights,splashes,sounds};
  if(c.pc===0xd73e){
   heights.push(m[0x8a]);m[0xf0]++;m[38]=0;c.pc=0xd761;
  }
  if(c.pc===0xd779)c.pc+=3; // D85A independently-owned world objects
  if(c.pc===0xbee8)splashes.push(m[0x8a]);
  c.step();
 }
 assert.fail('Unbounded Nautilus animation');
}

test('D6F2 retains camera and vehicle, D697 rises before D6D4 on the surface',()=>{
 for(const clock of [0,1]){
  for(const world of [3,4]){
   const c=press(world,44,1),m=c.m;
   assert.equal(m[0x7f49],world===3?169:173);
   const {heights,splashes}=flight(c,clock);
   assert.deepEqual([heights.length,heights[0],heights.at(-1),splashes.length],
    world===3?[34-clock,95,111,12]:[80,95,16,0]);
   assert.deepEqual([...m.subarray(0x79,0x7c)],[37,250,7-world]);
   assert.deepEqual([m[0x44],m[0x7e],m[0x42],m[0x46]],[192,192,6,6]);
   segment(c,0xc16c,world===3?0xc19a:0xc182);
   assert.equal(m[0x78],7-world);
   c.call(0xc93a);
   assert.deepEqual([m[0x7f43],m[0x7f49]],world===3?[21,171]:[10,167]);
  }
  const c=press(3,44,1);c.pc=0xc18a;
  const {heights,splashes,sounds}=flight(c,clock);
  assert.deepEqual([heights.length,heights[0],heights.at(-1),splashes.length],[32-clock,111,96,12-clock]);
  assert.deepEqual(sounds,[210,167]);
 }
});

test('Underwater CD7E speed and BC68 group are independent of the wind flag',()=>{
 const c=press(4,44,1),m=c.m;
 assert.equal(m[0x772c],64);
 assert.deepEqual([...m.subarray(0x480,0x482)],[77,18]);
 c.call(0xcd7e);
 assert.equal(m[0x34],1);
 c.banks=[46,61,62,63];
 const group=c.read(0x9d46),offset=0x5d500+8*group;
 assert.equal(group,99);
 const ids=[...new Set(data.subarray(offset,offset+8))].sort((a,b)=>a-b);
 assert.deepEqual(ids,[15,16,18]);
 for(const flag of [0,1]){
  let hits=0;
  m[0x602f]=flag;
  for(let i=0;i<256;i++){
   m[0xf5]=m[0xf7]=i;m[0xf6]=0;m[0x44]=64;
   c.call(0xbc68);
   if(m[0xf7]!==i){hits++;assert.ok(ids.includes(m[0x6a]));}
  }
  assert.equal(hits,7);
 }
});

test('The magic circle takes 64 spin draws including D844, retains Mini, and unwinds the room music',()=>{
 const c=stateCpu(data),m=c.m,{groups}=makeMapAssets(data,{verify:false});
 const pc=finale[at-2].offset-0x50010;
 c.banks=[58,59,62,63];m.set(ship,0x6000);m.set(groups.properties[317],0x780);
 m[0x78]=3;m[0x27]=120;m[0x28]=184;m[0x600b]=7;
 for(let i=0;i<4;i++)m[0x6102+64*i]=8;
 m[0x33]=8;m[0x602f]=1;m[0x7e]=64;m[0x6c]=86;m[0x72]=pc;m[0x73]=pc>>8;
 c.call(0xb2fd);
 // DF08 selects the $9500 page on this world, unlike the fire crystal.
 assert.deepEqual([m[0x700a],data[0x1510+m[0x700a]]],[190,79]);
 m[0xf0]=180;c.call(0xd219);segment(c,0xd844,0xd849);
 assert.deepEqual([m[0x19],m[0x602f]],[4,65]);
 segment(c,0xd219,0xa209);
 assert.equal(m[0xf0],0); // B6B4 resets the animation clock, not the spin accumulator.
 let draws=0;
 do{
  m[0xf0]++;draws++; // A85A advances at the VBlank boundary.
  segment(c,0xa20c,0xa22d);
  assert.deepEqual([m[0x19],m[0x602f]],draws<63?[4*(draws+1),65]:[0,1]);
  const d=draws<=63?c.read(0xdd02+((draws>>3)&3)):8;
  assert.deepEqual([m[0x200],m[0x201],m[0x203]],[108,({1:9,2:8,4:0,8:4})[d],112]);
 }while(m[0x65]>=12);
 assert.equal(draws,112);
 segment(c,0xa22d,0xd275);
 for(let i=0;i<4;i++)c.call(0xd219); // F2, EE, F5, F8
 assert.deepEqual([m[0x6020]&192,m[0x600b],m[0x7f42]],[192,0,4]);

 // Direct route, including the extra parent from 58 to 59. E217 consumes
 // $AB indoors. On the surface C1E4 consults $44 instead.
 const log=[];
 for(const room of [103,101,100,59,58,57,255,null]){
  m[0xab]=m[0x7f42]=m[0x7f43]=m[0x7f49]=0;
  c.call(0xd219);
  assert.deepEqual([m[0x6c],m[0x44],m[0xab]],[86,0,64]);
  if(room!==null){
   segment(c,0xe217,0xe292);
   assert.equal(m[0x7f49],148);
   if(room===255)segment(c,0xc8a9,0xc8e0);
   else{m[0x4d]=groups.properties[256+room][10];c.call(0xe8ce);}
  }
  log.push([m[0x7f42],m[0x7f43],m[0x7f49]]);
 }
 assert.deepEqual(log,[...[29,29,29,38,38,38].map(song=>[1,song,148]),[1,30,255],[0,0,0]]);
 // E2 enters the same 17-blank loop as D1 but bypasses its SFX store.
 for(let i=0;i<3;i++){
  segment(c,0xd219,0xb913);
  assert.equal(m[0x7f49],0);
  segment(c,0xb921,0xd275); // stop outside the separate PPU delay owner
 }
 c.call(0xd219);
 assert.deepEqual([m[0x7f42],m[0x7f43]],[1,30]);
 c.call(0xd219);
 assert.deepEqual([m[0x6c],m[0x27]+7,m[0x28]+7,m[0x33],m[0x602f]],[0,127,191,4,1]);
 for(let i=0;i<4;i++)assert.equal(m[0x6102+64*i],8);
});

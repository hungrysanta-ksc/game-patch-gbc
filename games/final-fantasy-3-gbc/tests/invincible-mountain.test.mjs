import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {input} from '../tools/source.mjs';
import {sourceInitialState,stateCpu,segment} from '../tools/state-source.mjs';
import {worldRegion,vehiclePose} from '../tools/world-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {placement} from '../tools/object-assets.mjs';
import {eventTextHeader} from '../tools/battle-victory-source.mjs';

const {data,local}=await input();
const directions=[[1,1,0],[2,-1,0],[4,0,1],[8,0,-1]];
const worlds=[0,3].map(world=>{
 const s=sourceInitialState(data);s[8]=world;s[15]=7;
 return worldRegion(data,s);
});

test('E9BB/AF55 route the four cabin slots to B383 on both pages, with distinct A and shared B records',async()=>{
 const {groups}=makeMapAssets(data,{verify:false});
 const header=await eventTextHeader(local.text,true,data,true);
 for(const {world,gates} of worlds){
  const room=(world?256:0)+gates[0],obj=placement(data,groups.properties[room][4]).data;
  assert.equal(gates[0],180);
  for(let i=0;i<4;i++){
   const c=stateCpu(data),m=c.m;
   assert.deepEqual([...obj.subarray(i*4,i*4+3)],[252+i,12+(i&1),13+(i>>1)]);
   c.x=i*16;m[0x7000+c.x]=252+i;m[0x78]=world;
   c.call(0xe9bb);assert.equal(m[0x50],1);
   c.banks=[60,61,62,63];segment(c,0xaf55,0xb383);
   assert.equal(m[0xa0],252+i);
  }
  assert.deepEqual([...obj.subarray(24,27)],[222,11,15]);
  const record=offset=>0x50010+data.readUInt16LE(0x58010+offset);
  const a=record((world?0x400:0x200)+222*2),b=record((world?0x830:0x800)+2);
  assert.deepEqual([data[a],data[a+1],data[b]],[255,1,222]);
  const id=(world?768:512)+data[a+2];
  assert.equal(id,world?1004:517);
  const c=stateCpu(data);
  c.m.set(data.subarray(b+1,b+65),0x7b00);c.call(0x9319);
  assert.equal(c.m[0x6c],179);
  for(const text of [id,120])assert.ok(header.includes('{'+text+','),'Unmapped cabin text '+text);
 }
});

// Use two real blocked mountain tiles, then an open or rejected landing.
function ridge({cells,collision},dx,dy,accept){
 for(let y=12;y<115;y++)for(let x=12;x<115;x++){
  const [a,b,c,d]=[0,1,2,3].map(j=>collision[2*cells[(y+dy*j)*256+x+dx*j]]);
  if(!(a&48)&&(b&208)===16&&(c&208)===16&&!!(d&48)!==accept&&!(d&128))return [x,y];
 }
 assert.fail('No matching terrain');
}

// C389 advances the camera before C148 consumes input. D83C updates
// the pose after movement, including both writes of AF at pose 15.
function trace({world,cells,collision,travel},[d,dx,dy],[x,y],clock,gate=false){
 const c=stateCpu(data),m=c.m,frames=[];
 const poses=[0,1].map(phase=>vehiclePose(data,13,d,phase));
 c.banks=[58,59,62,63];m[0x78]=world;m[0x42]=m[0x46]=7;
 m[0x27]=x-7;m[0x28]=y-7;m[0x33]=d;m[0xf0]=clock;
 m.set(collision,0x400);
 for(let j=0;j<15;j++)m.set(cells.subarray((y+j-7)*256,(y+j-6)*256),0x7000+j*256);
 m[0x20]=128;c.call(0xd29a);m[0x20]=0;
 for(let i=0;i<120;i++){
  m[0x7f49]=0;c.call(0xc389);m[0xf0]++;
  if(!m[0x34]&&(m[0x44]&128)){
   assert.ok(gate);segment(c,0xc148,0xc1c0);
   segment(c,0xc1c3,0xc1d9); // omit only CF79's PPU fade
   assert.deepEqual([m[0x42],m[0x45],m[0x48],m[0xaf]],[7,13,85,0]);
   break;
  }
  segment(c,0xc148,0xc112);
  frames.push([m[0xa6],m[0xaf],m[0x34],m[0x27]+7-x,m[0x28]+7-y,m[0x35],m[0x36],m[0x7f49]]);
  if(!m[0xa6])break;
  const j=m[0xa6]&31,pose=poses[(m[0xf0]>>2)&1];
  assert.equal(pose.length,d<4?16:14);
  for(const [k,[px,py,t,a]]of pose.entries()){
   const addr=0x200+k*4;
   assert.equal(m[addr],111+py-(j<16?j:31-j));
   assert.equal(m[addr+1],t+64);
   assert.equal(m[addr+3],px+112);
   assert.equal((m[addr+2]&192)>>1,a&96);
  }
 }
 const tiles=[0,1,2,3].flatMap(j=>{
  const t=2*cells[(y+dy*j)*256+x+dx*j];return [collision[t],collision[t+1]];
 });
 const accept=!(tiles[6]&48),distance=gate?Math.abs(x-38):accept?3:0;
 assert.deepEqual([m[0x27]+7,m[0x28]+7],[x+dx*distance,y+dy*distance]);
 assert.deepEqual(frames.map(row=>row[7]).filter(Boolean),gate?[172]:[172,168]);
 if(!gate)assert.equal(frames.length,(accept?107:61)+clock);
 return Buffer.from([world,x,y,d,dx,dy,clock,+gate,frames.length,...travel[7],...tiles,...frames.flat()]);
}

let samples;
function traces(){
 if(samples)return samples;
 const rows=[];
 for(const w of worlds)for(const dir of directions)for(const accepted of [true,false]){
  const xy=ridge(w,dir[1],dir[2],accepted);
  for(const parity of [0,1])rows.push(trace(w,dir,xy,parity));
 }
 for(const [i,x]of [37,40].entries())rows.push(trace(worlds[0],directions[i],[x,30],0,true));
 return samples=rows;
}
test('B66F/C21E/D97E cross three cells, reject unsafe landings and stop on a cave mouth',()=>{
 assert.equal(traces().length,34);
});

test('GBC jump ticks, sounds and sustained flight through timer wrap',{skip:!process.env.FF3_HOST_CC},async()=>{
 const viewer=await fs.readFile('src/exploration-viewer.c','utf8');
 const input=(await fs.readFile('src/story-world.inc','utf8')).replaceAll('\r',''),explore=await fs.readFile('src/exploration.c','utf8');
 const slice=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
 const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc));
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-ridge-')),exe=process.platform==='win32'?'ride.exe':'ride';
 try{
  await fs.writeFile(path.join(dir,'frames.bin'),Buffer.concat(traces()));
  await fs.writeFile(path.join(dir,'ride.c'),`#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define BANKED
#define FF3_PAIRED
#define TRAVEL_BASE 0
static struct {uint8_t x,y,subx,suby,current,next,steps,z,world,vehicle,direction,speed,frame,pressed,keys,
 render_dirty,npc_tile,trigger,mode,property,error;uint16_t deadline;} field;
static uint8_t story_world;
static uint16_t now;
static uint16_t ff3_clock_now(void){return now;}
${slice(viewer,'static uint8_t field_due(','static void advance(')}
static struct {uint8_t tiles[1024],collision[256];} map_workspace;
static uint8_t ff3_game_state[1024],story_destination,story_transition,story_world_x,story_world_y;
static uint8_t fast,riding=7,ride_wait,jump_steps,world_jump,gate_x,gate_y,fx,ride[7],npc_active,npc_event;
static void region(uint16_t at,uint8_t *out,uint8_t size){
 if(at==49&&size==7)memcpy(out,ride,7);
 else if(at==0x544d&&size==1)*out=85;
 else exit(1);
}
static int find_map(uint8_t world,uint8_t id){return !world&&id==85;}
static void ff3_event_audio(uint8_t arg){if(fx)exit(2);fx=arg;}
static void ff3_field_encounter(uint8_t active){exit(3);}
static void ff3_nautilus(uint8_t mode){exit(4);}
static void ff3_enterprise(uint8_t mode){exit(5);}
static void park(void){exit(6);}
static void select_ride(uint8_t v,uint8_t play){exit(7);}
static uint8_t here(uint8_t slot){exit(8);return 0;}
static void embark(uint8_t terrain){exit(9);}
static uint8_t ff3_npc_trigger(uint8_t w,uint8_t t,uint8_t *g){exit(10);return 0;}
static uint8_t ff3_npc_frame(void){exit(11);return 0;}
static void ff3_field_step(uint8_t d);
${slice(input,'static uint8_t ground(','/* C2B7')}
${slice(input,'static void action(','#ifdef FF3_PAIRED\nvoid ff3_launch_ride')}
${slice(input,'static uint8_t travel(','/* BCE6')}
${slice(explore,'void ff3_field_pixel(','void ff3_field_init(')}
static void ff3_field_step(uint8_t d){
 uint8_t t=ground(1);
 field.next=map_workspace.collision[2*t];field.property=map_workspace.collision[2*t+1];
 if(!travel(story_world_x+field.x+7+(d==1)-(d==2),story_world_y+field.y+7+(d==4)-(d==8)))exit(12);
}
int main(void){
 FILE *fp=fopen("frames.bin","rb");
 if(!fp)return 13;
 for(int row=0;row<${traces().length};row++){
  uint8_t r[24],expected[8];
  if(fread(r,1,24,fp)!=24)return 14;
  memset(&field,0,sizeof(field));
  field.world=r[0];story_world_x=r[1]-16;story_world_y=r[2]-16;
  field.direction=r[3];field.frame=r[6];field.x=field.y=9;field.vehicle=7;field.pressed=128;
  memcpy(ride,r+9,7);memcpy(map_workspace.collision,r+16,8);
  for(int i=0;i<4;i++)map_workspace.tiles[528+i*((int8_t)r[4]+32*(int8_t)r[5])]=i;
  for(int tick=0;tick<r[8];tick++){
   if(fread(expected,1,8,fp)!=8)return 15;
   fx=0;ff3_field_pixel();field.frame++;ff3_ride_tick();
   uint8_t actual[]={world_jump,jump_steps,field.speed,field.x-9,field.y-9,field.subx,field.suby,fx};
   for(int k=0;k<8;k++)if(expected[k]!=actual[k]){
    printf("route %d tick %d field %d expected %u got %u",row,tick,k,expected[k],actual[k]);return 16;
   }
  }
  if(r[7]){
   ff3_field_pixel();
   if(ff3_ride_tick()||field.trigger!=128||story_destination!=85||gate_x!=38||gate_y!=30)return 17;
  }
  if(world_jump||jump_steps||field.error||field.vehicle!=7)return 18;
 }
 /* Camera work at two display frames per tick used to stall a signed
  * deadline for 478 frames. The schedule may wrap repeatedly, including
  * a genuinely future deadline on the other side of tick zero. */
 story_world=1;field.vehicle=7;field.deadline=now=0xffe0;
 for(int i=0;i<4096;i++){
  if(!field_due()||(uint16_t)(now-field.deadline)>=0x4000)return 19;
  field.deadline+=68;now+=137;
 }
 now=0xfff0;field.deadline=52;
 if(field_due()||field.deadline!=52)return 20;
 now=0x5000;story_world=0;
 if(!field_due()||field.deadline!=52)return 21;
 story_world=1;field.vehicle=0;
 if(!field_due()||field.deadline!=52)return 22;
 return 0;
}`);
  for(const [cmd,args]of [[cc,msvc?['/nologo','/std:c11','ride.c','/Fe:'+exe]:['-std=c11','ride.c','-o',exe]],[path.join(dir,exe),[]]]){
   const p=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});
   assert.equal(p.status,0,p.stdout+p.stderr+(p.error??''));
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

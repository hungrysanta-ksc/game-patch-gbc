import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {input} from '../tools/source.mjs';
import {stateCpu,sourceInitialState,segment} from '../tools/state-source.mjs';
import {worldRegion,vehicleHeader,vehicleGraphics,saroniaShots} from '../tools/world-source.mjs';
import {boulderHeader,boulderTiles,saroniaFrames,auditShoots} from '../tools/boulder.mjs';
import {convertTiles} from '../tools/map-assets.mjs';
import {nautilusHeader} from '../tools/nautilus.mjs';
const {data}=await input();

test('C2D0 and C7A5 gate the animation before A006 changes engine sound and music',()=>{
 const state=sourceInitialState(data);state[8]=3;
 const {collision,travel}=worldRegion(data,state);
 for(const flags of [0,16,32,48]){
  const c=stateCpu(data),m=c.m;
  m[0x42]=m[0x46]=3;m[0x6020]=flags;m[0x78]=3;
  if(flags!==16){
   c.call(0xc2b7);
   assert.deepEqual([m[0x42],m[0x46],m[0x7f49]],[3,3,0]);
   continue;
  }
  segment(c,0xc2b7,0xd6a7);
  assert.deepEqual([m[0x42],m[0x46],m[0x7f49]],[4,4,170]);
  c.call(0xc93a);
  assert.deepEqual([m[0x7f43],m[0x7f49]],travel[4].slice(3,5));
 }
 for(let tile=0;tile<128;tile++){
  const c=stateCpu(data),m=c.m;
  m[0x42]=m[0x46]=4;m[0x6020]=16;m[0x78]=3;
  m[0x27]=67;m[0x28]=77;m[0x7700+74]=tile;m.set(collision,0x400);
  segment(c,0xc2b7,0xd710);
  const blocked=!!(collision[tile*2]&travel[4][2]);
  assert.equal(!!(c.p&1),blocked);
  assert.deepEqual([m[0x6001],m[0x6002],m[0x6003],m[0x7f49]],blocked?[0,0,0,0]:[74,84,3,211]);
  if(!blocked){
   c.pop();c.pop(); // D710 RTS, leaving C83D's vehicle on the stack
   segment(c,0xc842,0xc84e);
   assert.deepEqual([m[0x42],m[0x46],m[0x7f43],m[0x7f49]],[3,3,...travel[3].slice(3,5)]);
  }
 }
});

test('C4FC / C911: Enterprise over all 18 artillery tiles, separate southern foot gate',()=>{
 const state=sourceInitialState(data);state[8]=3;state[32]=16;state[47]=0;
 const world=worldRegion(data,state);
 const pc=id=>data.readUInt16LE(0x58610+id*2);
 assert.equal(world.cells.filter(v=>v===112).length,18);
 assert.deepEqual([world.gates[31],world.gates[27]],[73,48]);
 for(let y=68;y<=74;y++)for(let x=81;x<=83;x++){
  if(y===74&&x!==82)continue;
  const gate=y===74,tile=world.cells[y*256+x];
  assert.equal(tile,gate?113:112);
  for(const v of [0,1,4,5,6,7]){
   const c=stateCpu(data),m=c.m;
   m.set(state,0x6000);m[0x78]=3;m[0x27]=x-6;m[0x28]=y-7;
   m[0x42]=m[0x46]=v;m[0x33]=c.a=2;
   m[0x7700+x]=tile;m.set(world.collision,0x400);c.call(0xc4fc);
   const event=gate?(v===0||v===5?38:15):(v===4?37:15);
   assert.deepEqual([m[0x45],m[0x6c],m[0x602f]&8,m[0x72]+256*m[0x73]],
    [gate?146:145,1,v===4?8:0,pc(event)]);
   if(event!==37)continue;
   assert.equal(m[0x34],4);
   for(let t=0;t<4;t++){
    assert.equal(m[0x7f49],0);
    c.call(0xc389);segment(c,0xc148,0xc153);
   }
   assert.deepEqual([m[0x27]+7,m[0x28]+7,m[0x34],m[0x7f49],m[0x72]+256*m[0x73]],[x,y,0,208,pc(37)+2]);
  }
 }
 const tiles=vehicleGraphics(data,state);
 assert.deepEqual(tiles.whirlpool.subarray(80,96),convertTiles(data.subarray(0x17f60,0x17f70)));
 const chr=boulderTiles(data).subarray(0,160);
 assert.ok(chr.some(v=>v)&&tiles.continent.length===256);
});

function page(m){
 const o=Buffer.alloc(160);
 for(let j=0;j<m[0x26];j+=4){
  const [y,t,a,x]=m.subarray(512+j,516+j);
  o.set([y-31,x-32,t===192?128:t,12+((a&192)>>1)],j);
 }
 return o;
}
function start(direction,clock,v){
 const c=stateCpu(data),m=c.m;
 m[0x33]=direction;m[0xf0]=clock;m[0x78]=3;m[0x42]=m[0x46]=c.y=v;
 c.call(0xd8d3);
 return c;
}
// D73E and D799 publish before updating the ship. Execute the actual
// D81E PPU loop. The isolated camera has no island or other vehicles;
// skip the independent water, input and audio owners at their boundaries.
function transform(mode,d,clock){
 const nautilus=mode>=4;
 mode&=3;
 const c=start(d,clock,nautilus?6:mode===1?3:4),m=c.m;
 const frames=[],step=c.step.bind(c),write=c.write.bind(c),chr=Buffer.alloc(64);
 m[0x42]=m[0x46]=nautilus?6:4;c.p=(c.p&254)|+(mode===2);
 let at=0;
 c.write=(k,v)=>{
  if(k===0x2006)at=((at*256)+v)&65535;
  else if(k===0x2007)chr[at++-0x1600]=v;
  else write(k,v);
 };
 c.step=()=>{
  if(c.pc===0xd7b9||c.pc===0xd73e){
   frames.push({o:page(m)});m[0xf0]++;m[38]=0;
   c.pc=c.pc===0xd7b9?0xd7c3:0xd761;
  }
  if(c.pc===0xd7c6){
   assert.equal(at,0x1640);
   frames.at(-1).chr=convertTiles(chr);
   c.pc=0xd7df;
  }
  if(c.pc===0xd81a||c.pc===0xd779)c.pc+=3;
  step();
 };
 c.call(mode===1?0xd6a7:0xd710);
 assert.equal(m[51],nautilus&&mode===0?1:2);
 assert.equal(frames.length,(nautilus?[34,34,70]:[146,148,38])[mode]-(clock&1));
 const writes=frames.filter(f=>f.chr);
 if(nautilus||mode===2)assert.equal(writes.length,0);
 else{
  assert.equal(writes.length,128);
  assert.deepEqual(writes.at(mode?0:-1).chr,convertTiles(data.subarray(0x16c10,0x16c50)));
 }
 return frames;
}

// D73E consumes the previous shadow page. The sea route reinstalls
// 3A before the ambient actors, and 3C before the optional BEB7 splash.
function divePage(m){
 const row=Buffer.alloc(160);let n=0;
 for(let i=512;i<512+m[38];i+=4){
  const [y,t,a,x]=m.subarray(i,i+4);
  if(x>32&&x<200&&y>39&&y<191){
   assert.equal(a&3,3);
   row.set([y-31,x-32,t>=192?t-64:t>=176?t-176:t,12|((a&192)>>1)|((a&32)<<2)],n);n+=4;
  }
 }
 return row;
}

function diveFrames(mode,d,clock){
 const c=start(d,clock,6),m=c.m,step=c.step.bind(c),frames=[];
 m[0x78]=mode===8?4:3;
 c.step=()=>{
  if(c.pc===0xd73e){
   frames.push({o:divePage(m)});m[0xf0]++;m[38]=0;
   c.pc=0xd761;
  }
  if(c.pc===0xd779&&mode!==8)c.pc+=3; // no independent surface landmarks
  step();
 };
 c.call([0xd6f2,0xd697,0xd6d4][mode-7]);
 assert.equal(frames.length,mode===8?80:(mode===7?34:32)-(clock&1));
 return frames;
}

function ambientFrames(){
 const c=stateCpu(data),m=c.m,rows=[];
 c.banks=[58,59,62,63];m[0x78]=4;m[0x42]=6;
 for(let i=0;i<8192;i++){
  m[0xf0]=i&255;m[0xf1]=i>>8;
  m[0x33]=1<<((i>>6)&3);
  m[0x34]=i<2816?0:(i&47)<28?1:0;
  m[38]=0;c.y=6;c.call(0xd8d3);c.call(0x9442);
  rows.push(Buffer.from([m[0x33],m[0x34]]),divePage(m),Buffer.from(m.subarray(0x110,0x152)),Buffer.of(m[0xee]));
 }
 return Buffer.concat(rows);
}

test('A520 / A433 / 9A7B: 325 shots and 127 fire transfers including all four fragments',()=>{
 const arcs=saroniaShots(data);
 assert.deepEqual([0,4,8,12].map(i=>Math.ceil((arcs[i+2]-31)/(arcs[i+3]&15))),[112,101,56,56]);
 const initial=page(start(1,250,4).m),frames=saroniaFrames(data,1,250);
 const rows=[[250,initial],...frames.map((o,i)=>[i<325?(251+i)&255:i-325,o])];
 rows.splice(138,0,rows[137]);
 const run=()=>auditShoots(data,'boulder-prior:'+initial.toString('hex')+'\nboulder-dma:1:'+
   rows.map(([clock,o])=>'239:'+clock+':'+o.toString('hex')).join(','));
 assert.deepEqual(run(),{frames:453,shots:325,fire:127,held:1,walk:0,peak:6});
 rows[370][1][159]=1;
 assert.throws(run,/A520 transfer/);
 rows[370][1][159]=0;rows.splice(61,1);
 assert.throws(run,/A520/);
});

test('D6A7 / D77D / D710 / D6F2 / D697 / D6D4 / 9442: Enterprise and Nautilus flight, denied landing and A520 against host C',async()=>{
 const cases=[];
 for(const d of [1,2,4,8])for(const clock of [0,7])for(let mode=0;mode<10;mode++){
  const frames=mode>=7?diveFrames(mode,d,clock):mode===3?[page(start(d,clock,4).m),...saroniaFrames(data,d,clock)].map(o=>({o})):transform(mode,d,clock);
  cases.push(Buffer.from([d,clock,mode,frames.length&255,frames.length>>8]));
  for(const {o,chr}of frames)cases.push(o,Buffer.from([+!!chr]),...(chr?[chr]:[]));
 }
 if(process.env.FF3_HOST_CC)await compareC(Buffer.concat([...cases,ambientFrames()]));
});

// Keep the production fleet, trajectory, blast and publication loops.
// Verify every byte against the NES, including unchanged CHR holds.
async function compareC(bytes){
 const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc));
 const root=await fs.realpath(os.tmpdir()),dir=await fs.mkdtemp(path.join(root,'ff3-saronia-'));
 const exe=process.platform==='win32'?'ship.exe':'ship';
 function run(program,args){
  const result=spawnSync(program,args,{cwd:dir,encoding:'utf8'});
  if(result.error)throw result.error;
  assert.equal(result.status,0,result.stdout+result.stderr);
 }
 try{
  const read=async path=>(await fs.readFile(new URL('../src/'+path,import.meta.url),'utf8')).replaceAll('\r\n','\n');
  const render=await read('exploration-render.c'),map=await read('map-display.c'),blast=await read('boulder.c'),sea=await read('nautilus.c');
  const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j);};
  await fs.writeFile(path.join(dir,'frames.bin'),bytes);
  await fs.writeFile(path.join(dir,'ship.c'),`#include <stdio.h>
#include <stdint.h>
#include <string.h>
#include <stdlib.h>
#define FF3_PAIRED
#define BANKED
#define FF3_LOGIC_STEP 68
#define LY_REG 0
#define __asm
#define halt
#define __endasm
${vehicleHeader(data,true)}
${boulderHeader(data)}
#define FF3_ENTERPRISE_TILES
${boulderHeader(data)}
struct{uint8_t world,vehicle,oam_page,render_busy,frame,error,render_dirty,camera_x,camera_y,draws,
  x,y,subx,suby,direction,npc_tile,speed;uint16_t deadline;uint32_t fraction;}field;
uint8_t field_oam[160],shadow_OAM[160],text_staging[256],ff3_game_state[1024],world_jump,
 story_world_x,story_world_y,_shadow_OAM_base,object_oam_count,object_line_peak;
FILE *in;
int clock0,mode,dma,frames,changed,ppu;
uint8_t previous[64],display[64];
void ff3_native_service(void){}
void ff3_guest_reset(void){}
void ff3_field_flush(void){if(ppu&&memcmp(display,previous,64))exit(14);}
void ff3_text_drain(void){}
int ff3_clock_now(void){return 70;}
void ff3_text_copy(int bank,int addr,uint8_t *p,int n){
 if(bank!=1||addr!=0x8600||n!=64||memcmp(p,previous,64))exit(8);
 memcpy(display,p,64);changed++;
}
${part(render,'static uint8_t parts(','\n#endif\n/* Separate composition')}
${part(render,'static uint8_t line_peak(','\n#ifdef FF3_WORLD')}
void ff3_field_publish(uint8_t page,uint8_t x,uint8_t y){
 uint8_t expected[160],*actual=page==0xdc?field_oam:shadow_OAM;
 if(fread(expected,1,160,in)!=160||field.vehicle!=(mode>=4?6:4)||!field.render_busy||dma>=frames)exit(2);
 if(dma&&mode==3&&world_oam_clock!=(dma>325?dma-326:((clock0+dma)&255)))exit(3);
 if(dma&&(object_line_peak>10||object_oam_count>40))exit(4);
 for(int i=0;i<160;i++)if(expected[i]!=actual[i]){
  printf("mode=%d direction=%d clock=%d page=%d byte=%d expected=%d actual=%d",mode,field.direction,clock0,dma,i,expected[i],actual[i]);exit(5);
 }
 ppu=fgetc(in);if(ppu&&fread(previous,1,64,in)!=64)exit(6);
 _shadow_OAM_base=page;dma++;
}
${blast.slice(blast.indexOf('static void advance_pieces'))}
${part(render,'static int16_t projection(','\n#endif\n/* 3B/A1F7')}
#endif
${part(map,'void ff3_enterprise(uint8_t mode)','\n#endif')}
#define FF3_SEA_HOST
${nautilusHeader(data)}
static int sounds;
uint8_t object_part2[192];
void ff3_event_audio(uint8_t id){if(mode!=9||id!=(sounds++?167:210))exit(15);}
${sea}
int main(void){
 in=fopen("frames.bin","rb");if(!in)return 1;
 for(int i=0;i<80;i++){
  memset(&field,0,sizeof(field));memset(ff3_game_state,0,1024);
  field.direction=fgetc(in);clock0=field.frame=fgetc(in);mode=fgetc(in);
  frames=fgetc(in);frames+=256*fgetc(in);changed=dma=ppu=0;
  memset(object_part2,0,192);sounds=0;field.world=mode==8?4:3;field.vehicle=mode>=7?6:4;field.oam_page=_shadow_OAM_base=0xdc;
  if(fread(field_oam,1,160,in)!=160||fseek(in,-160,SEEK_CUR))return 9;
  ff3_game_state[0]=1;ff3_game_state[32]=mode>=4?64:16;ff3_game_state[47]=mode>=4?16:8;
  if(mode==3){
   ff3_shootdown();
   if(field.vehicle||ff3_game_state[0]||ff3_game_state[1]!=83||ff3_game_state[2]!=71||
    ff3_game_state[3]!=3||ff3_game_state[47]!=72)return 10;
  }else if(mode>=7){
   ff3_nautilus(mode-7);
   if(sounds!=(mode==9?2:0)||field.deadline!=138)return 16;
  }else{
   ff3_enterprise(mode);
   if(changed!=(mode==2||mode>=4?0:17)||field.direction!=(mode==4?1:2)||field.deadline!=138)return 11;
  }
  if(field.error||field.render_busy||dma!=frames||changed>17)return 12;
 }
 memset(object_part2,0,192);field.world=4;field.vehicle=6;
 for(int i=0;i<8192;i++){
  uint8_t expected[160],state[66],rng,o[160]={0};
  field.direction=fgetc(in);field.speed=fgetc(in);field.frame=i;
  if(fread(expected,1,160,in)!=160||fread(state,1,66,in)!=66)return 17;
  rng=fgetc(in);
  uint8_t n=fleet(o,0,255);
  if(field.error||n>40||line_peak(o,n)>10)return 18;
  if(rng!=object_part2[137])return 19;
  for(int j=0;j<66;j++)if(state[j]!=object_part2[j]){
   printf("ambient state %d index %d expected %d actual %d",i,j,state[j],object_part2[j]);return 20;
  }
  for(int j=0;j<160;j++)if(expected[j]!=o[j]){
   printf("ambient OAM %d index %d expected %d actual %d",i,j,expected[j],o[j]);return 21;
  }
 }
 return fgetc(in)==EOF?0:13;
}`);
  run(cc,msvc?['/nologo','/std:c11','ship.c','/Fe:'+exe]:['-std=c11','ship.c','-o',exe]);
  run(path.join(dir,exe),[]);
 }finally{
  assert.equal(path.dirname(await fs.realpath(dir)),root);
  await fs.rm(dir,{recursive:true});
 }
}

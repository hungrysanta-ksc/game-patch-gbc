import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {ROOT,input} from '../tools/source.mjs';
import {jobVideoHeader} from '../tools/battle-job-video-assets.mjs';
import {jumpAssets} from '../tools/battle-jump-assets.mjs';
import {motionSpriteAssets} from '../tools/battle-motion-sprites.mjs';
import {partyOamTables} from '../tools/battle-party-oam-source.mjs';
import {entryAssets} from '../tools/battle-entry-source.mjs';
import {initializedBattle} from '../tools/battle-transition-source.mjs';

test('A440, BF1E and A1B3 supply all job/dragoon tiles and colors',async()=>{
 const {data}=await input();
 for(const [header,lengths] of [[jobVideoHeader(data),[384,24]],[jumpAssets(data),[96,8,24,4]]]){
  const arrays=[...header.matchAll(/\{([\d,]+)\}/g)].map(m=>m[1].split(',').map(Number));
  assert.deepEqual(arrays.map(a=>a.length),lengths);
  assert.ok(arrays.every(a=>a.some(Boolean)));
 }
});

// Compile the actual C owners, motion and scanline planner. Only bank
// switches, VRAM transfers, sound delivery and VBlank waits are mocked.
// The paired emulator run covers delivery and LCD timing separately.
if(process.env.FF3_HOST_CC)test('job owners preserve NES facing, waits, SFX and borrowed stone slots across mixed party states',async()=>{
 const {data}=await input(),cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc));
 // Exercise the selectors even when a new status can prevent the
 // scheduler from dispatching the original reservation.
 const {m}=initializedBattle(data,{formation:3,rows:[0,1,0,1],terrain:0}),c=m.c;
 c.banks=[0x32,0x33,0x3e,0x3f];c.m[0x7cf6]=0x19;c.m[0x95]=0;
 const statuses=[0,1,4,8,9,12];
 const poses=statuses.map(status=>[[8,14],[4,15],[5,14],[1,10],[3],[7],[8]].map(([large,small])=>{
  c.m[0x7d9b]=status;c.a=large;c.x=small??0;
  m.call(small===undefined?0xa3dd:0xa972);
  return c.m[0x7d83];
 }));
 const read=n=>fs.readFileSync(ROOT+'/src/'+n,'utf8').replaceAll('\r\n','\n');
 const dense=read('battle-dense-oam.c').match(/^uint8_t ff3_dense_begin\([\s\S]*?^\}/m)[0];
 const body=read('battle-job-video.c').match(/^typedef struct \{Ff3EntryDisplay[\s\S]*?(?=^#endif)/m)[0];
 const jump=read('battle-jump-video.inc').replace('#include "strike-assets.h"','');
 const command=read('battle-live-party.c').match(/^void ff3_live_party_command\(void\) BANKED \{[\s\S]*?^\}/m)[0];
 const icon=read('battle-ailment.c').match(/^uint8_t ff3_status_icon\([\s\S]*?^\}/m)[0];
 const code=`
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#define BANKED
#define FF3_PARTY_SHARED(x) 0
#include "battle-entry-tail.h"
#include "battle-animation.h"
#include "battle-party-oam.h"
#include "battle-status-oam.h"
#include "battle-motion-sprites.h"
#include "battle-profile.h"
#include "battle-job-video-assets.h"
#define NUMBER_SEED(i) 0
uint8_t dense_state,dense_error,dense_index,dense_count,menu_enabled;
uint8_t animation_base[160],animation_source[160],number_template[160],animation_linework[144],animation_lines[144];
uint8_t dense_initial[32],dense_records[144],party_page,party_pending,party_work,native_request,native_argument,next_page;
uint8_t party_oam0[160],party_oam1[160],text_staging[256],strike_restore[512],strike_restore_pal[8],strike_jobs[5632],hit_job_tiles[2112];
uint8_t animation_video_owner,animation_video_probe,animation_video_gate,effect_signed,stone_error,stone_live;
uint16_t animation_video_frames;
uint8_t strike_centers[32],effect_seeds[96];
volatile Ff3Profile party_profile;
/* The harness builds a single 32-byte strike center row for each case. */
uint8_t ff3_center_profile(void){return 0;}
Ff3EntryDisplay party_motion;
Ff3EntryTail status_tail;
Ff3PartyOam party_state;
Ff3Animation animation_state;
Ff3StatusOam status_state;
uint8_t raw_status[4][2],live_party_icons[512],action_enabled,live_party_error;
uint8_t ff3_wram_copy(uint8_t b,uint16_t pos,void*dst,uint16_t n,uint8_t write){
 if(b!=5||pos>=256||pos%64!=1||n!=2||write)return 0;
 memcpy(dst,raw_status[pos/64],n);return 1;
}
void ff3_live_stone_objects(uint8_t*a,uint8_t b){}
void ff3_text_rom_copy(uint8_t b,uint16_t addr,uint8_t c,const void *src,uint16_t n){}
void ff3_text_palette_range(uint8_t b,uint8_t c,uint8_t t,const void*src){}
void ff3_text_copy(uint8_t b,uint16_t addr,const void*src,uint16_t n){}
void ff3_party_copy(uint8_t b,const void*src,void*dest,uint16_t n){memcpy(dest,src,n);}
uint8_t sounds[16],ns;
void ff3_native_service(void){
 if(party_pending){party_page=next_page;party_pending=0;}
 if(native_request){sounds[ns++]=native_argument;native_request=0;}
}
void ff3_dense_stop(void){dense_state=0;}
${icon}
${command}
${dense}
${body.replaceAll('__asm halt __endasm;','')}
${jump.replaceAll('__asm halt __endasm;','')}
int one(int back,int actor,int row,int status,int owner,int extras,int mixed) {
 static const uint8_t states[]={${statuses}};
 static const uint8_t poses[][7]={${poses.map(p=>'{'+p+'}')}};
 int ailment=states[status],flip=ailment&8,small=ailment&5;
 int i,t,ok,walk=(flip?8:row?16:8)*(small==1?2:1),rise=(42+actor*28)>>3;
 int jump=owner==24||owner==25,tag=-1,idx;
 static const uint8_t sfx[]={0x21,0x21,0x44,0x36,0x0f,0x4b};
 int waits=owner==27?33:owner==24?walk+17+rise:owner==25?26+32+rise+walk+1:walk*2+34+(owner==23?8:0);
 uint8_t *p;
 animation_video_owner=owner;animation_video_frames=0;animation_state.actor=actor;animation_state.target=0;
 dense_state=dense_error=ns=0;
 party_state.battle_type=party_motion.battle_type=back?0x88:0;party_state.mirror=1;
 memset(animation_base,0,160);
 for(i=0;i<4;i++){
  party_motion.rows[i]=row;party_motion.x[i]=party_motion.destination[i]=party_state.x[i]=i==actor&&flip?176:row?224:208;
  party_motion.y[i]=party_state.y[i]=44+28*i;
  party_motion.status[i]=i==actor?ailment:0;
  party_motion.pose[i]=party_state.pose[i]=i==actor?((small?11:2)+mixed|(flip?128:0)):2;
  party_state.hidden[i]=i==actor&&owner==25;
  raw_status[i][0]=i==actor?((small<<3)|(mixed?2:0)):0;
  raw_status[i][1]=i==actor?((flip<<2)|party_state.hidden[i]):0;
  if(mixed&&i!=actor){
   int role=(i+4-actor)%4;
   party_state.hidden[i]=role==3;
   party_motion.pose[i]=party_state.pose[i]=role==1?9:role==2?0:2;
   raw_status[i][0]=2|(role==1?128:role==2?64:0);
   raw_status[i][1]=party_state.hidden[i];
  }
 }
 action_enabled=0;ff3_live_party_command();action_enabled=1;
 if(owner==25&&status_state.status[actor]!=255)return 6;
 if(!ff3_party_oam(&party_state,animation_source)||!ff3_party_oam_v6(animation_source,back,animation_base+32))return 2;
 if(mixed&&!jump&&small){
  /* A stone residual from another member can be assigned to an
   * otherwise transparent slot in this miniature actor's strip. */
  for(i=8+6*actor;i<14+6*actor;i++)if(!animation_base[i*4+2]){tag=i*4;break;}
  if(tag<0)return 3;
  p=animation_base+tag;p[0]=24;p[1]=80;p[2]=212;p[3]=23;
 }
 for(i=0;i<extras;i++){
  p=animation_base+128+i*4;p[0]=30+i*10;p[1]=8+8*i;p[2]=i?100+i:0;p[3]=i?3:11;
 }
 strike_centers[2]=back?135:24;strike_centers[3]=65;effect_seeds[32]=112;
 for(t=0;t<150;t++){
  ok=jump?jump_motion():ff3_job_video();
  if(ok==3||dense_error){printf("FAIL back=%d actor=%d row=%d ailment=%d owner=%d extras=%d frame=%d err=%d dense=%d\\n",back,actor,row,ailment,owner,extras,t,ok,dense_error);return 1;}
  /* Enemy bank 1 has a visible tile zero, unlike the party's
   * transparent tile. The final eight residuals are in fixed slots. */
  if(extras){
   p=party_page?party_oam1:party_oam0;
   for(i=0;i<40;i++)if(!memcmp(p+i*4,animation_base+128,4))break;
   if(i==40)return 1;
  }
  if(tag>=0){
   p=party_page?party_oam1:party_oam0;
   for(i=0;i<40;i++)if(!memcmp(p+i*4,animation_base+tag,4))break;
   if(i==40)return 4;
  }
  idx=-1;
  if(owner==27)idx=t<32?2+!!(t&8):-1;
  else if(owner==24)idx=t<walk||t>=walk+16+rise?-1:t<walk+16?4:5;
  else if(owner==25)idx=t>=58&&t<58+rise?6:-1;
  else if(t>=walk&&t<walk+32)idx=0;
  else if(owner==23&&t>=walk+32&&t<walk+40)idx=1;
  if(idx>=0){
   uint8_t actual=jump?((JumpVideo*)(animation_source+32))->view.pose[actor]:((JobVideo*)animation_linework)->actor.pose[actor];
   if(actual!=poses[status][idx]){printf("pose %d vs NES %d for owner %d status %d frame %d\\n",actual,poses[status][idx],owner,ailment,t);return 5;}
  }
  if(ok==1)break;
 }
 if(t+1!=waits||animation_video_frames!=waits||dense_state||sounds[0]!=sfx[owner-22]||(owner==23&&sounds[1]!=0x30)||ns!=(owner==23?2:1)||party_state.hidden[actor]!=(owner==24)){printf("completion failure %d %d %d\\n",owner,t,ns);return 1;}
 /* AAB8 hides the actor before the combat record commits. AA15
  * restores it before commit. Both must survive the CHR reload. */
 for(i=0;i<4;i++){
  int expected=i!=actor||owner==24?255:flip?2:mixed?5:255;
  if(status_state.status[i]!=expected||status_state.x[i]!=party_motion.x[i]||status_state.y[i]!=party_motion.y[i])return 7;
 }
 raw_status[actor][1]=(flip<<2)|(owner==24);
 action_enabled=0;ff3_live_party_command();
 if(live_party_error||party_state.hidden[actor]!=(owner==24))return 8;
 return 0;
}
int main(){
 int back,a,row,status,own,extra,mixed,errs=0,n=0;
 for(mixed=0;mixed<2;mixed++)for(back=0;back<2;back++)for(a=0;a<4;a++)for(row=0;row<2;row++)for(status=0;status<6;status++)for(own=22;own<28;own++)for(extra=0;extra<=8;extra+=2) {
  if((own==24||own==25)&&status%3)continue;
  errs+=one(back,a,row,status,own,extra,mixed);n++;
 }
 printf("total %d errors %d\\n",n,errs);return !!errs;
}
`;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ff3-job-video-'));
 const exe=process.platform==='win32'?'job-video.exe':'job-video';
 const run=(program,args)=>{
  const r=spawnSync(program,args,{cwd:dir,encoding:'utf8'});
  if(r.error)throw r.error;
  assert.equal(r.status,0,r.stdout+r.stderr);
  return r.stdout;
 };
 try{
  for(const [name,text] of Object.entries({
   'job-video.c':code,
   'battle-job-video-assets.h':jobVideoHeader(data),
   'jump-assets.h':jumpAssets(data),
   'battle-entry-assets.h':entryAssets(data).header,
   'battle-motion-sprites-assets.h':motionSpriteAssets(data).header,
   'battle-party-oam-assets.h':partyOamTables(data).header
  }))fs.writeFileSync(path.join(dir,name),text);
  const sources=['job-video.c',...['battle-party-oam','battle-entry','battle-motion-sprites'].map(n=>ROOT+'/src/'+n+'.c')];
  const flags=['STATE_HOST','FF3_PAIRED','FF3_EFFECTS'].map(flag=>(msvc?'/D':'-D')+flag);
  run(cc,msvc?['/nologo','/std:c11','/I'+ROOT+'/src','/I.',...flags,...sources,'/Fe:'+exe]:
   ['-std=c11','-I'+ROOT+'/src','-I.',...flags,...sources,'-o',exe]);
  assert.match(run(path.join(dir,exe),[]),/total 4480 errors 0/);
 }finally{fs.rmSync(dir,{force:true,recursive:true});}
});

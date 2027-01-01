import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {ROOT,input} from '../tools/source.mjs';
import {initializedBattle} from '../tools/battle-transition-source.mjs';
import {partyOamTables} from '../tools/battle-party-oam-source.mjs';

// 2F/B23C includes the no-hit return and dispatches 33/A8B8 after the
// character graphics load. Hit poses bypass the A456 confusion flip.
test('owner 20 accepts incapacitated living targets and restores their poses after the NES shake',async()=>{
 const {data}=await input(),{m}=initializedBattle(data,{formation:3,terrain:0,rows:[0,1,0,1]});
 m.call(0xb469);
 const ram=m.c.m,rows=[];
 for(const raw of [2,10,34])for(const temporary of [0x80,0x40,0x20,0xe0])for(const kind of [0,1,2]){
  const normalized=(raw>>3)|(temporary>>2),pose=(raw===2?3:12)|(temporary&32?128:0);
  ram[0x95]=0;ram[0xc0]=208;ram[0x7d83]=pose;ram[0x7f49]=0;
  ram[0x7d9b]=normalized;ram[0x7d9c]=64;
  ram[0xbb]=kind?1:0;ram[0xbc]=0;ram[0xcb]=kind===2?1:0;
  m.waits.length=0;m.begin();m.call(0xb23c);m.finish();
  const trace=m.waits.filter(w=>w.reason==='before-NMI-wait');
  assert.equal(trace.length,kind?20:0);
  assert.equal(ram[0x7d83],pose);assert.equal(ram[0xc0],208);
  const frames=trace.flatMap(w=>[w.partyX[0]-208,w.poses[0]]);
  rows.push([raw,temporary,kind,normalized,pose,ram[0x7f49]&127,trace.length,...frames]);
 }
 const cc=process.env.FF3_HOST_CC;
 if(!cc)return;
 const read=n=>fs.readFileSync(ROOT+'/src/'+n,'utf8').replaceAll('\r\n','\n');
 const hit=read('battle-hit-video.c').split('uint8_t hit_cover[2]')[1];
 const planner=read('battle-action-oam.c').split('static uint8_t retained[128]')[1];
 const status=read('battle-ailment.c').split('void ff3_status_normalize(')[1];
 const refresh=read('battle-party-video.c').match(/ if\(status_stage==1&&\(status_tail\.chunk&128\)[\s\S]*?goto projected;\n \}/)[0];
 const code=`
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define BANKED
#define NONBANKED
#define __at(x)
#include "battle-party-oam.h"
#include "battle-entry-tail.h"
#include "battle-animation.h"
#include "battle-context.h"
#include "battle-action-oam.h"
typedef struct {uint8_t bank,*maps,*objects,*attributes,*normal;} HitFlashAsset;
#define FF3_CURRENT_HIT 0
Ff3PartyOam party_state;
Ff3EntryTail status_tail;
Ff3Animation animation_state;
volatile uint8_t party_page,party_pending,party_work,native_request,native_argument;
uint8_t next_page,animation_video_probe,animation_video_gate,animation_video_frames,sounds;
uint8_t animation_base[160],animation_source[160],party_oam0[160],party_oam1[160];
uint8_t animation_lines[144],animation_linework[144],effect_signed,resident_page,resident_scroll;
uint8_t text_staging[256],hit_job_tiles[22*96],strike_critical;
void ff3_native_service(void){
 if(native_request){native_request=0;sounds++;}
 if(party_pending){party_pending=0;party_page=next_page;}
}
void ff3_terrain_prepare(uint8_t p){}
void ff3_resident_fix(void){}
void ff3_text_rom_copy(uint8_t b,uint16_t a,uint8_t c,const void*p,uint16_t n){}
void ff3_text_copy(uint8_t b,uint16_t a,const void*p,uint16_t n){}
void ff3_party_copy(uint8_t b,const void*p,void*q,uint16_t n){}
void ff3_status_normalize(${status}
static uint8_t retained[128]${planner}
#define FF3_PAIRED
uint8_t stone_live,resident_profile;
struct {uint8_t map[704];} battle_workspace;
void ff3_pool_map(uint8_t*p,uint8_t i){abort();}
void ff3_pool_objects(uint8_t i,uint8_t*p){abort();}
uint8_t hit_cover[2]${hit.replaceAll('__asm halt __endasm;','').replace('#include "battle-profile.h"','')}
// Compare the B5B8 slot path with full 90D8 and V6 projections.
static uint8_t party_source[96],party_error;
static Ff3EntryDisplay party_motion;
static int update(uint8_t *target,uint8_t menu_enabled,uint8_t dense_state){
 uint8_t i,status_stage=1;
 ${refresh}
 return 0;
 projected:return 1;
}
static int check_slots(void){
 uint8_t raw[96],expected[96],i,back,p,*target;
 status_tail.phase=FF3_TAIL_STATUS;status_tail.chunk=128;
 for(back=0;back<2;back++)for(p=0;p<21;p++){
  party_state.mirror=1;party_state.battle_type=back?0x88:0;
  for(i=0;i<4;i++){
   party_state.x[i]=208;party_state.y[i]=44+28*i;party_state.pose[i]=2;
  }
  party_page=0;status_tail.actor=0;
  if(update(party_oam1,3,0)||!ff3_party_oam(&party_state,party_source)||
     !ff3_party_oam_v6(party_source,back,party_oam0))return 0;
  for(i=1;i<4;i++){
   status_tail.actor=i;target=party_page?party_oam0:party_oam1;
   party_motion.x[i]=176;party_motion.y[i]=44+28*i;party_motion.pose[i]=p|((i&1)<<7);
   if(update(target,1,0)||update(target,3,1))return 0;
   stone_live=1;if(update(target,3,0))return 0;stone_live=0;
   if(!update(target,3,0)||party_error||party_state.pose[i]!=party_motion.pose[i]||
      !ff3_party_oam(&party_state,raw)||memcmp(raw,party_source,96)||
      !ff3_party_oam_v6(raw,back,expected)||memcmp(expected,target,96))return 0;
   party_page^=1;
  }
 }
 return 1;
}
static const uint8_t oracle[][47]={${rows.map(row=>'{'+row+'}')}};
int main(void){
 int a,i,b,r,j,t,rc,total=0;
 uint8_t images[28][160],sources[28][160];
 if(!check_slots())return 5;
 for(i=0;i<sizeof(oracle)/sizeof(*oracle);i++)for(a=0;a<4;a++)for(b=0;b<2;b++)for(r=0;r<2;r++){
  const uint8_t *e=oracle[i];Ff3StatusView v;uint8_t home;
  v.raw[0]=e[0];v.raw[1]=e[1];ff3_status_view(&v);
  if(v.normalized[0]!=e[3]||v.pose!=e[4])return 1;
  for(int protect=0;protect<=1;protect++){
   int length=e[6]+8*protect;
   hit_cover[0]=protect?128>>a:0;
   hit_cover[1]=protect?128>>((a+1)&3):0;
   // First force the complete path, then compare every raw and LCD slot.
   for(int full=1;full>=0;full--){
    stone_live=full;
    ff3_hit_reset();animation_state.actor=a;animation_state.hits[0]=!!e[2];strike_critical=e[2]==2;
    animation_video_frames=native_argument=sounds=0;
    party_state.battle_type=b?0x88:0;party_state.mirror=1;
    for(j=0;j<4;j++){party_state.x[j]=r?224:208;party_state.y[j]=44+28*j;party_state.pose[j]=2;}
    home=party_state.x[a]=(e[3]&8)?176:r?224:208;
    party_state.pose[a]=v.pose;status_tail.motion.status[a]=v.normalized[0];
    for(t=0;t<=length;t++){
     rc=ff3_hit_video(20);
     if(rc!=(t==length)||hit_error||party_work){printf("case %d actor %d back %d row %d frame %d ack %d error %d\\n",i,a,b,r,t,rc,hit_error);return 2;}
     if(!rc){
      uint8_t *oam=party_page?party_oam1:party_oam0;
      if(full){memcpy(images[t],oam,160);memcpy(sources[t],animation_source,160);}
      else if(memcmp(images[t],oam,160)||memcmp(sources[t],animation_source,160))return 6;
     }
     if(!protect&&!rc&&(party_state.x[a]!=home+e[7+t*2]||party_state.pose[a]!=e[8+t*2]))return 3;
    }
    if(party_state.pose[a]!=v.pose||party_state.x[a]!=home||animation_video_frames!=length||sounds!=!!e[2]||native_argument!=e[5])return 4;
   }
   total++;
  }
 }
 printf("verified %d\\n",total);return 0;
}
`;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ff3-hit-')),exe=process.platform==='win32'?'hit.exe':'hit';
 const run=(file,args)=>{
  const result=spawnSync(file,args,{cwd:dir,encoding:'utf8'});
  if(result.error)throw result.error;
  assert.equal(result.status,0,result.stdout+result.stderr);
  return result.stdout;
 };
 try{
  fs.writeFileSync(path.join(dir,'hit.c'),code);
  fs.writeFileSync(path.join(dir,'battle-party-oam-assets.h'),partyOamTables(data).header);
  const sources=['hit.c',ROOT+'/src/battle-party-oam.c'];
  run(cc,/^cl(\.exe)?$/i.test(path.basename(cc))?
   ['/nologo','/std:c11','/DSTATE_HOST','/DFF3_EFFECTS','/I'+ROOT+'/src','/I.',...sources,'/Fe:'+exe]:
   ['-std=c11','-DSTATE_HOST','-DFF3_EFFECTS','-I'+ROOT+'/src','-I.',...sources,'-o',exe]);
  assert.match(run(path.join(dir,exe),[]),/verified 1152/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

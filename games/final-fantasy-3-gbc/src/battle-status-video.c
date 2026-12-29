#pragma bank 11
#include <gb/cgb.h>
#include <string.h>
#include "battle-status-video.h"
#include "battle-status-oam.h"
#include "battle-entry-tail.h"
#include "battle-party-oam.h"
#include "status-video-assets.h"
#include "platform.h"
#ifdef FF3_SCENE_LAYOUT
#include "scene-loop.h"
#include "battle-live-party.h"
#include "live-party-assets.h"
#include "battle-live-stone.h"
#endif
void ff3_party_copy(uint8_t bank,const void*source,void*dest,uint16_t n) NONBANKED;
void ff3_party_palette(uint8_t bg,uint8_t first,uint8_t count,const uint8_t*data) NONBANKED;
#include "memory.h"
#include "text-vblank.h"
#ifdef FF3_EFFECTS
void ff3_resident_fix(void) NONBANKED;
#endif
#ifdef FF3_BOSS
#include "battle-boss.h"
void ff3_resident_fix(void) NONBANKED;
#endif
#ifdef FF3_STONE
#include "battle-stone.h"
#include "job-assets.h"
void ff3_resident_fix(void) NONBANKED;
static uint8_t job_raw[64],job_bytes[64];
#endif
extern Ff3EntryDisplay party_motion;
extern Ff3PartyOam party_state;
extern uint8_t party_source[96];
void ff3_native_service(void) NONBANKED;
uint8_t status_stage;
Ff3EntryTail status_tail;
Ff3StatusOam status_state;
#ifdef FF3_PAIRED
/* Between the last effect_member and terrain_pixels in WRAM1.
 * Only the main thread reads this NES OAM mirror. Field data at this
 * address is suspended in WRAM7 before the first status update. */
uint8_t __at(0xd4c0) status_source[64];
#else
uint8_t status_source[64];
#endif
volatile uint8_t status_load;
static uint8_t profile_id;
#ifdef FF3_STONE
static uint8_t refreshed;
#endif
static uint8_t work[8],native[32];
/* B304 restores system colors as well as the hand and icon patterns.
 * AD2B borrows OBJ palette 3 until the next selection boundary. */
void ff3_status_command_palette(void) BANKED {
 const StatusVideoAsset*a=status_assets+profile_id;
 ff3_party_copy(a->bank,a->palette+24,text_staging,8);
 ff3_party_palette(0,3,1,text_staging);
}
void ff3_status_video_reset(Ff3Profile profile) BANKED {
#ifdef FF3_PAIRED
 const EncounterStatus *entry=profile>=4?encounter_status_rows+profile-4:0;
 const StatusVideoAsset *a=status_assets+FF3_PARTY_SHARED(profile);
#else
 const StatusVideoAsset *a=status_assets+profile;
#endif
 profile_id=profile;
#ifdef FF3_SCENE_LAYOUT
 profile_id=FF3_PARTY_SHARED(profile);
#endif
 status_stage=status_load=0;
#ifdef FF3_SCENE_LAYOUT
 ff3_live_stone_reset();
#endif
#ifdef FF3_PAIRED
 if(entry){
  ff3_party_copy(entry->bank,entry->tail,(uint8_t*)&status_tail,75);
  ff3_party_copy(entry->bank,entry->status,(uint8_t*)&status_state,35);
 }else
#endif
 {
  ff3_party_copy(a->bank,a->tail,(uint8_t*)&status_tail,75);
  ff3_party_copy(a->bank,a->status,(uint8_t*)&status_state,35);
 }
 memset(status_source,240,64);
#ifdef FF3_BOSS
 ff3_boss_reset(profile);
#endif
#ifdef FF3_STONE
 ff3_stone_reset(profile);
 refreshed=0;
#endif
}
uint8_t ff3_status_video_advance(void) BANKED {
 const StatusVideoAsset*a=status_assets+profile_id;uint16_t at=0,dest;uint8_t n;
 if(!status_stage){memcpy(&status_tail.motion,&party_motion,39);if(!ff3_entry_tail_start(&status_tail))return 1;status_stage=1;
#if defined(FF3_STONE) || defined(FF3_BOSS) || defined(FF3_EFFECTS)
 ff3_resident_fix();
#endif
 }
 else if(status_stage==1){if(!ff3_entry_tail_ack(&status_tail,status_tail.ticket))return 2;}
 else return 0; /* same command wait: original counter advances in objects() */
#ifdef FF3_STONE
 if(status_tail.phase==FF3_TAIL_DONE&&a->clear_after&&!refreshed){
  if(a->clear_after==2||a->clear_after==3){for(n=0;n<4;n++)status_tail.motion.status[n]&=a->clear_after==3?191:247;}
  else {memset(status_tail.motion.status,0,4);memset(status_tail.status2,0,4);}
  if(!ff3_entry_tail_refresh(&status_tail))return 4;refreshed=1;
 }
#endif
 memcpy(&party_motion,&status_tail.motion,39);
#ifdef FF3_WORLD
 extern volatile uint16_t scene_formation;
 /* ff3_resident_prepare consumes this exact work ticket before ack. */
 if(status_tail.phase==FF3_TAIL_BOSS&&(scene_formation==85||scene_formation==82||scene_formation==77||scene_formation==78||scene_formation==79||scene_formation==80||scene_formation==81||scene_formation==359||scene_formation==360||scene_formation==361||scene_formation==381))return 0;
#endif
#ifdef FF3_BOSS
 if(status_tail.phase==FF3_TAIL_BOSS)return ff3_boss_queue(status_tail.graphic&31,status_tail.chunk,status_tail.shift)?0:5;
#endif
 if(status_tail.phase==FF3_TAIL_DONE){
#ifdef FF3_SCENE_LAYOUT
  /* B3D3 -> B5B8 returns without B304/B52A. Do not reload unrelated
   * selection graphics or re-enable its status objects during an action. */
  if(status_tail.chunk&128){status_stage=2;return 0;}
#endif
  while(at<a->bytes){status_load++;ff3_party_copy(a->bank,a->blocks+at,work,3);dest=0x8000+work[0]+((uint16_t)work[1]<<8);n=work[2];at+=3;
   if(!n||n>64||at+n>a->bytes||dest<0x8000||dest+n>0x9000)return 3;
#ifdef FF3_SCENE_LAYOUT
   /* B52A uses the current status ID, not the diagnostic icon set. */
   if(scene_mode>=2&&dest<0x8590&&dest+n>0x8490){if(dest<0x8490||dest+n>0x8590)return 3;at+=n;continue;}
#endif
   ff3_party_copy(a->bank,a->blocks+at,text_staging,n);ff3_text_copy(0,dest,text_staging,n);ff3_native_service();at+=n;
  }
#ifdef FF3_SCENE_LAYOUT
  if(scene_mode>=2)ff3_live_party_command();
#endif
  status_load=254;ff3_status_command_palette();status_load=0;status_stage=2;return 0;
 }
 if(status_tail.phase==FF3_TAIL_CANONICAL)return 0;
#ifdef FF3_SCENE_LAYOUT
 if(status_tail.phase==FF3_TAIL_HIDE||status_tail.phase==FF3_TAIL_MOVE)return 0;
 if(status_tail.phase==FF3_TAIL_LOAD){uint8_t variant= status_tail.jobs[status_tail.actor];
  if(!ff3_entry_tail_work(&status_tail,work)||work[0]!=2)return 4;
  if(status_tail.graphics[status_tail.actor]==1)variant+=22;
  else if(status_tail.graphics[status_tail.actor]>=2)variant=42+status_tail.graphics[status_tail.actor];
  /* AA00 assets already contain the exact six-tile dead overwrite. B651
   * still selects/cache-checks it and B5C3 still hides, loads and publishes. */
  ff3_text_rom_copy(0,0x8010+(uint16_t)status_tail.actor*224+(uint16_t)status_tail.loaded*16,
   78,live_party_patterns+(uint16_t)variant*224+(uint16_t)status_tail.loaded*16,work[4]);
  ff3_native_service();return 0;
 }
 if(status_tail.phase==FF3_TAIL_INNER||status_tail.phase==FF3_TAIL_STATUS){if(!ff3_entry_tail_work(&status_tail,work)||!ff3_live_stone_change(status_tail.actor,work))return 4;return 0;}
#endif
#ifdef FF3_STONE
 if(status_tail.phase==FF3_TAIL_HIDE)return 0;
 if(status_tail.phase==FF3_TAIL_MOVE)return 0;
 if(status_tail.phase==FF3_TAIL_LOAD){uint8_t t,y;
  if(!ff3_entry_tail_work(&status_tail,work)||work[0]!=2)return 4;
  at=work[2]+((uint16_t)work[3]<<8);n=work[4];
  if(work[1]<22){if(at+n>672)return 4;at+=(uint16_t)work[1]*672;}
  else if(work[1]==24||work[1]==25){if(at+n>128)return 4;at+=14784+(uint16_t)(work[1]-24)*128;}else return 4;
  ff3_party_copy(29,ff3_job_patterns+at,job_raw,n);if(!ff3_entry_tail_bytes(&status_tail,job_raw,job_bytes))return 4;
  for(t=0;t<n;t+=16)for(y=0;y<8;y++){text_staging[t+y*2]=job_bytes[t+y];text_staging[t+y*2+1]=job_bytes[t+y+8];}
  dest=0x8000+(work[5]+((uint16_t)work[6]<<8))-0x1000;ff3_text_copy(0,dest,text_staging,n);ff3_native_service();return 0;
 }
 if(status_tail.phase==FF3_TAIL_STATUS||status_tail.phase==FF3_TAIL_INNER){party_state.hidden[status_tail.actor]=0;
  if(!ff3_entry_tail_work(&status_tail,work)||!ff3_stone_change(status_tail.actor,work,party_motion.battle_type==0x88))return 4;return 0;
 }
#endif
 // Only a proven pristine, cache-hit, non-stone tail is supported here.
 // A stone/cache-miss/boss route must not masquerade as a completed display.
 if(status_tail.phase!=FF3_TAIL_STATUS||!ff3_entry_tail_work(&status_tail,work)||work[0]!=3||work[1]!=3)return 4;
 return 0;
}
uint8_t ff3_status_video_hold(void) BANKED {return status_stage==1&&(status_tail.phase==FF3_TAIL_BOSS||status_tail.phase==FF3_TAIL_CANONICAL||status_tail.phase==FF3_TAIL_LOAD);}
void ff3_status_video_source(void) BANKED {
 // Canonical entry prepared the new shadow without DMA. HIDE publishes
 // that shadow with only the loading actor's six records replaced by F0.
 if(status_stage==1&&status_tail.phase==FF3_TAIL_HIDE)memset(party_source+status_tail.actor*24,240,24);
}
uint8_t ff3_status_video_objects(uint8_t*out) BANKED {
 uint8_t i,j,n=0,y,x,a,dy=17,dx=party_state.battle_type==0x88?8:72;
 if(status_stage!=2)return 1;
 if(!ff3_status_oam(&status_state,status_source))return 0;
#ifndef FF3_SCENE_LAYOUT
 for(i=0;i<4;i++)if(status_state.targets[i])return 0;
#endif
 for(i=0;i<4;i++,dy+=4)for(j=0;j<2;j++){
  const uint8_t*s=status_source+(i*2+j)*4;x=s[3]-dx;y=s[0]-dy;a=s[2];
  native[n++]=s[0]>=239||!x||x>=168||y<=8||y>=160?0:y;native[n++]=x;native[n++]=s[1];native[n++]=(a&3)|((a&64)>>1)|((a&128)>>1);
 }
#ifdef FF3_SCENE_LAYOUT
 {extern volatile uint8_t action_enabled;if(action_enabled)memset(native,0,32);}
#endif
 // Source priority: icons precede party; retained residuals follow party.
 // Current resident formation has <= 6 objects, leaving eight icon slots.
 for(i=32;i<40;i++)if(out[i*4])return 0;
 memmove(out+32,out,128);memcpy(out,native,32);return 1;
}
#ifdef FF3_SCENE_LAYOUT
uint8_t ff3_status_video_move_objects(uint8_t*out,uint8_t mask) BANKED {
 uint8_t i,j,y,x,a,dy=17,dx=party_state.battle_type==0x88?8:72;
 if(status_stage!=2)return 0;
 /* 9F11 also refreshes $0260 when a selection changes mid-phase. */
 if(!(status_state.counter&7)||status_state.targets[0]||status_state.targets[1]||status_state.targets[2]||status_state.targets[3])mask=15;
 if(mask==15){if(!ff3_status_oam(&status_state,status_source))return 0;}
 else if(!ff3_status_oam_move(&status_state,status_source,mask))return 0;
 /* A retained prone pair replaces only its own empty icon. Source
  * counter and confirmation numerals above still update every time. */
 if(out[2]==1&&out[6]==2&&party_state.pose[0]==9&&status_state.status[0]==255)mask&=254;
 /* BE9A's status counter still advances once per original picture. Write
  * directly to the retained prefix instead of shifting all 32 objects. */
 for(i=0;i<4;i++,dy+=4)if(mask&(1<<i))for(j=0;j<2;j++){
  const uint8_t*s=status_source+(i*2+j)*4;uint8_t*d=out+(i*2+j)*4;
  x=s[3]-dx;y=s[0]-dy;a=s[2];
  d[0]=s[0]>=239||!x||x>=168||y<=8||y>=160?0:y;d[1]=x;d[2]=s[1];d[3]=(a&3)|((a&64)>>1)|((a&128)>>1);
 }return 1;
}
#endif

#ifdef FF3_PAIRED
#pragma bank 197
#include <gb/cgb.h>
#include <string.h>
#include "battle-ordinary-video.h"
#include "battle-animation-video.h"
#include "battle-action-oam.h"
#include "battle-death-video.h"
#include "battle-effect-freeze.h"
#include "battle-live-command.h"
#include "battle-live-stone.h"
#include "battle-party-oam.h"
#include "battle-resident-bg.h"
#include "battle-terrain.h"
#include "battle-workspace.h"
#include "text-vblank.h"
#include "strike-assets.h"
#include "ordinary-video-assets.h"
extern Ff3PartyOam party_state;
extern uint8_t __at(0xd600) animation_source[160];
extern uint8_t __at(0xd6a0) animation_base[160];
extern uint8_t __at(0xd740) animation_lines[144];
extern uint8_t __at(0xd7d0) animation_linework[144];
extern uint8_t __at(0xdc00) party_oam0[160];
extern uint8_t __at(0xdd00) party_oam1[160];
extern volatile uint8_t party_page,party_pending,party_work;
extern uint8_t next_page;
void ff3_native_service(void) NONBANKED;
void ff3_resident_fix(void) NONBANKED;
void ff3_party_copy(uint8_t bank,const void*source,void*dest,uint16_t n) NONBANKED;
/* 33/B994 attack 61. The same lease as Quake but a separate B589 page.
 * The caller copies the palette before the wave borrows map scratch. */
void ff3_ordinary_quake(uint8_t *ink) BANKED {
 memcpy(text_staging,form_quake_tiles,192);ff3_text_copy(0,0x8390,text_staging,192);
 memcpy(ink,form_quake_palette,8);
}
/* B385 can coincide with a split-colour OBJ on every row of a 16px
 * band. After school release, the unused projectile scratch can hold
 * the ring census. Evaluate the two directions before moving any cell.
 * The normal path has already passed the hardware check and never
 * enters here. Always validate the final page through the same owner. */
uint8_t ff3_ordinary_ring(uint8_t*out,uint8_t n) BANKED {
 uint8_t *ring=battle_workspace.map+72,i,j,y,lo=144,hi=0;
 int8_t d;
 if(n<=6||!ff3_action_oam_finish(out,0,6,0))return 0;
 memset(ring,0,144);
 for(i=6;i<n;i++){
  y=out[i*4]-16;if(y>136)return 0;
  if(y<lo)lo=y;if(y+8>hi)hi=y+8;
  for(j=0;j<8;j++)ring[y+j]++;
 }
 for(i=1;i<=48;i++){
  d=(i+1)>>1;if(!(i&1))d=-d;
  if((int16_t)lo+d<0||(int16_t)hi+d>144)continue;
  if(!(i&3))ff3_native_service();
  for(y=lo;y<hi;y++)if(ring[y]+animation_linework[(uint8_t)(y+d)]>10)break;
  if(y!=hi)continue;
  for(j=6;j<n;j++)out[j*4]+=d;
  return ff3_action_oam_finish(out,0,n,1);
 }
 return 0;
}
/* D200 is the map compositor's until both pages have been settled.
 * The form owner can then borrow it through the last BE71 wait. */
#define old_chr battle_workspace.map
#define old_ink (battle_workspace.map+32)
#define centre (battle_workspace.map+40)
static void show(uint8_t page){
 next_page=page;party_pending=1;
 while(party_pending){ff3_native_service();__asm halt __endasm;}
 animation_video_frames++;if(animation_video_probe)animation_video_gate=1;
}
static uint8_t submit(uint8_t page){
 uint8_t*out=page?party_oam1:party_oam0;
 if(!ff3_action_oam_begin(out,0,40)||!ff3_action_oam_finish(out,0,40,0))return 0;
 show(page);return 1;
}
/* 2F/AFFF does one A738 palette update, unlike the eight B024 flashes.
 * 2F/BABA replaces both maps without running the ordinary death wipe. */
static uint8_t plane(uint8_t flash){
 uint8_t page=party_page^1,*out=page?party_oam1:party_oam0;
 if(!ff3_enemy_build(resident_page^1,flash,0,0))return 0;
 memcpy(out,animation_base,160);memcpy(out,animation_lines,32);memcpy(out+128,animation_lines+32,32);
 resident_page^=1;ff3_live_stone_objects(out,1);ff3_terrain_prepare(resident_page);
 if(stone_error||!submit(page))return 0;
 if(!flash)memcpy(animation_base,out,160);
 return 1;
}
static void begin_form(uint8_t toad){
 uint8_t i,ok;
 ff3_party_copy(FF3_CENTER_BANK,strike_centers+(uint16_t)party_profile*32+animation_state.target*4,centre,4);
 for(i=0;i<8;i++){
  ok=0;while(!ok){while(STAT_REG&3);CRITICAL{if(!(STAT_REG&3)){OCPS_REG=24+i;old_ink[i]=OCPD_REG;ok=1;}}}
 }
 ff3_effect_read(0,0x8490,old_chr,32);
 memcpy(text_staging,toad?form_toad:form_mini,32);ff3_text_copy(0,0x8490,text_staging,32);
 memcpy(text_staging,form_palette,8);ff3_text_palette_range(0,3,1,text_staging);
}
/* BE17 waits before drawing. BE6E clears the last construction before
 * VBlank, so the visible sequence has an empty head and tail. */
static uint8_t form(uint8_t t,uint8_t toad){
 uint8_t i,back=party_state.battle_type==0x88,page=party_page^1,*out=page?party_oam1:party_oam0;
 uint8_t dx=toad&&t>=8?8:t+1,dy=0,tile=toad?form_steps[(dx-1)&7]:73+((t>>2)&1);
 int16_t x=centre[2]+(back?(int16_t)dx-8:-(int16_t)dx),y;
 if(toad)for(i=0;i<dx;i++)dy+=form_dy[i];
 y=(int16_t)centre[3]+(int8_t)dy;
 memcpy(out,animation_base,160);memset(animation_source,240,160);
 if(t!=15){
  animation_source[0]=centre[1]+dy;animation_source[1]=tile;animation_source[2]=back?67:3;
  animation_source[3]=back?247-centre[0]+dx:centre[0]-dx;
  for(i=0;i<32&&out[i];i+=4);
  if(i==32)return 0;
  out[i]=16+(y<0?0:y>136?136:y);out[i+1]=8+(x<0?0:x>152?152:x);
  out[i+2]=tile;out[i+3]=back?35:3;
 }
 return submit(page);
}
uint8_t ff3_ordinary_video(uint8_t owner,uint8_t *phase) BANKED {
 uint8_t mask=animation_state.flash_mask,slot=0,toad=animation_state.magic==8;
 if(effect_signed)return 2;
 party_work=2;ff3_native_service();
 if(owner==34){
  if(!mask){show(party_page);goto done;}
  /* 30/98C5 bit 5 restricts Brak2 to one selected target. */
  if(mask&(mask-1))goto fault;
  if(!*phase){
   while(!(mask&(128>>slot)))slot++;
   if(!plane(slot+1))goto fault;
  }else{
   resident_page^=1;ff3_terrain_prepare(resident_page);ff3_resident_fix();
   show(party_page^1);goto done;
  }
 }else if(owner==35){
  if(!*phase){
   if(animation_state.target>=8||!ff3_live_command_remove(animation_state.mask,1))goto fault;
   resident_dead|=animation_state.mask;effect_freeze_cache_valid=0;
   if(!plane(0))goto fault;
  }else if(*phase==1){
   if(!plane(0))goto fault;
   ff3_resident_retain();
  }else if(*phase==2){
   begin_form(toad);memset(animation_source,240,160);show(party_page);
  }else{
   if(!form(*phase-3,toad))goto fault;
   if(*phase==18){
    memcpy(text_staging,old_chr,32);ff3_text_copy(0,0x8490,text_staging,32);
    memcpy(text_staging,old_ink,8);ff3_text_palette_range(0,3,1,text_staging);
    goto done;
   }
  }
 }else goto fault;
 (*phase)++;party_work=0;return 0;
 done:*phase=0;party_work=0;return 1;
 fault:party_work=0;return 3;
}
#endif

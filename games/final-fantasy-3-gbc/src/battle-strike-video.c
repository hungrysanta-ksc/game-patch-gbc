#pragma bank 55
#ifdef FF3_WORLD
#include <stdint.h>
#include "strike-layouts.h"
#ifdef FF3_PAIRED
static uint8_t strike_angle_profile(uint16_t profile){
 return strike_layouts[profile>>1]+(profile<4?0:(profile&1));
}
#define ANGLE_PROFILE strike_angle_profile(party_profile)
#else
#define ANGLE_PROFILE strike_layouts[party_profile]
#endif
#define CONTACT_PROFILE(ranged,kind) ((ranged)||(kind)!=1?ANGLE_PROFILE:FF3_CENTER_PROFILE)
#define CONTACT_BANK(ranged,kind) ((ranged)||(kind)!=1?29:FF3_CENTER_BANK)
#else
#define CONTACT_BANK(ranged,kind) 54
#define ANGLE_PROFILE party_profile
#define CONTACT_PROFILE(ranged,kind) party_profile
#endif
#ifdef FF3_ROUTE
#define ANGLE_BANK 29
#else
#define ANGLE_BANK 54
#endif
#include <string.h>
#ifdef FF3_SCENE_LAYOUT
#include "scene-loop.h"
#include <gb/cgb.h>
#include "quake-assets.h"
uint8_t ff3_summon_tail(uint8_t t) BANKED;
uint8_t ff3_summon_body(uint8_t t) BANKED;
void ff3_summon_charge(uint8_t*color) BANKED;
uint8_t ff3_summon_wand(uint8_t frame) BANKED;
#include "spiral-assets.h"
#include "precast-assets.h"
#include "battle-dense-oam.h"
#include "battle-effect-freeze.h"
#include "battle-workspace.h"
#ifdef FF3_PAIRED
#include "battle-ordinary-video.h"
extern uint8_t ff3_charge_plan(uint8_t caster,uint8_t join) BANKED;
extern void ff3_charge_pairs(uint8_t*out,uint8_t tick,uint8_t wand,uint8_t back) BANKED;
#endif
extern volatile uint8_t quake_next;
/* Phase 15 reuses the item cast frame counter. */
#include "battle-live-party.h"
#include "battle-live-command.h"
extern uint8_t ff3_game_state[1024];
#endif
#include "battle-animation-video.h"
#include "battle-strike-video.h"
#include "battle-bow-video.h"
#include "battle-thrown-video.h"
#include "battle-motion-sprites.h"
#include "battle-action-oam.h"
#include "battle-party-oam.h"
#include "battle-entry.h"
#include "battle-entry-tail.h"
#include "text-vblank.h"
#include "strike-assets.h"
uint8_t strike_weapons[2]={30,0},strike_error;
uint8_t strike_critical;
Ff3BattleRngCursor battle_rng_cursor;
uint8_t strike_rng_ready;
static uint8_t hit_point[2],bow_pair;
uint16_t strike_prepares,strike_reuses;
static uint8_t center[4],raw_actor[24];
uint8_t strike_picture; /* Existing picture-valid state, also observable without reading stale scratch. */
static uint8_t last_weapon,last_slice,last_x,last_y,last_pose,last_hand;
static uint8_t phase,actor,hand,frame,left,hits[2],kind[2],home,saved[4],pose;
extern Ff3PartyOam party_state;
extern Ff3EntryDisplay party_motion;
extern Ff3EntryTail status_tail;
extern uint8_t __at(0xd600) animation_source[160];
extern uint8_t __at(0xd6a0) animation_base[160];
extern uint8_t __at(0xd740) animation_lines[144];
extern uint8_t __at(0xdc00) party_oam0[160];
extern uint8_t __at(0xdd00) party_oam1[160];
#include "battle-profile.h"
extern volatile uint8_t party_page,party_pending,party_work,native_request,native_argument;
extern uint8_t next_page;
void ff3_party_copy(uint8_t bank,const void*source,void*dest,uint16_t n) NONBANKED;
void ff3_native_service(void) NONBANKED;
#ifdef FF3_PAIRED
/* All strike publications hold the normal three-tick producer lease. */
void ff3_effect_wait(void) NONBANKED;
#define strike_wait ff3_effect_wait
#else
static void strike_wait(void){while(party_pending){ff3_native_service();__asm halt __endasm;}}
#endif
/* 33/A389..A38B posts $B6 and immediately prepares the next picture.
 * Producer acknowledgement is not playback synchronization. Preserve an
 * occupied mailbox, but do not stall the caller after posting a new request;
 * bounded rendering checkpoints continue servicing the same timed queue. */
static void sound(uint8_t v){while(native_request){ff3_native_service();__asm halt __endasm;}native_argument=v&127;native_request=v==255?8:7;}
/* GBC projection is separate from the original actor/weapon and hit owners.
 * Preserve raw OAM order and the existing global-index audio checkpoints. */
static uint8_t project(uint8_t*out,uint8_t n,uint8_t first,uint8_t end,int16_t dx,int16_t dy){
 uint8_t i,a,*dst=out+n*4;const uint8_t*q=animation_source+first*4;int16_t x,y;
 /* The first six entries are the party shape, just as in movement().
  * Mini pose 14 uses five blank tiles. Keep the six positions for
  * B129's star origin and B295's projectile list. Only effect records
  * use a zero tile as a request to suppress a moving particle. */
 for(i=first;i<end;i++,q+=4){
  if(!(i&7))ff3_native_service();if((i>=6&&!q[1])||q[0]>=239)continue;
  x=(int16_t)q[3]+dx;y=(int16_t)q[0]+dy;
  if(n==40||x<0||x>152||y<0||y>136)return 255;
  a=q[2];*dst++=y+16;*dst++=x+8;*dst++=q[1];*dst++=(a&3)|((a&64)>>1)|((a&128)>>1);n++;
 }return n;
}
static uint8_t movement(uint8_t*out){uint8_t i,x,y,a,*dst;const uint8_t*q;
  memcpy(out,animation_base,160);dst=out+32+actor*24;q=raw_actor;
  for(i=0;i<6;i++,q+=4){x=q[3]-(party_state.battle_type==0x88?8:72);y=q[0]-17-actor*4;a=q[2];
   *dst++=(!x||x>=168||y<=8||y>=160)?0:y;*dst++=x;*dst++=q[1];*dst++=(a&3)|((a&64)>>1)|((a&128)>>1);
  }
  return ff3_action_oam_finish(out,8+actor*6,6,0);
}
static uint8_t publish(uint8_t weapon,uint8_t slice){uint8_t n=0,limit=22,page=party_page^1,*out=page?party_oam1:party_oam0,x,y,reverse;int16_t dx,dy;
 /* Identical source state still owns a source wait and VBlank publication.
  * Keep the current immutable shadow; never skip a frame or recompose it. */
 if(weapon!=255&&kind[hand]!=0&&kind[hand]!=9&&strike_picture&&last_weapon==weapon&&last_slice==slice&&last_x==party_state.x[actor]&&last_y==party_state.y[actor]&&last_pose==party_state.pose[actor]&&last_hand==hand){page=party_page;strike_reuses++;goto ready;}
 strike_prepares++;
 if(!ff3_party_actor_oam(&party_state,actor,raw_actor)){strike_error=2;return 0;}
 if(weapon!=255){
  /* A05E clears attack scratch, not the independent movement shadow. */
  memset(animation_source,240,160);
  /* A1BE/A1C8: harp reverses the usual actor/weapon OAM ordering. */
  reverse=(kind[hand]==0||kind[hand]==9)?0:hand^(kind[hand]==4);
  memcpy(animation_source+(reverse?16:0),raw_actor,24);
  if(kind[hand]==0||kind[hand]==9){if(!ff3_motion_fist(party_state.x[actor],party_state.y[actor],hand,party_state.battle_type==0x88,!!(party_motion.status[actor]&8),party_state.palette[actor]|party_state.override[actor],&battle_rng_cursor,animation_source+24)){strike_error=3;return 0;}/* A340 draws no fist for toad/mini, but retains both RNG draws. */if(party_motion.status[actor]&5)memset(animation_source+24,240,16);}
  else if(!ff3_motion_sprite(weapon,party_state.x[actor],party_state.y[actor],!!(party_motion.status[actor]&8),party_state.battle_type==0x88,3,animation_source+(reverse?0:24))){strike_error=3;return 0;}
  if(slice!=255){
#ifdef FF3_SCENE_LAYOUT
   /* 32/97B2 enters only on a real hit. $B7 suppresses the second
    * flash across hands. A8B8 owns the independent ally reaction. */
   if(strike_critical&&animation_state.target_enemy){
    void ff3_critical_flash(void) BANKED;
    ff3_critical_flash();strike_critical=0;
   }
#endif
   if(kind[hand]==0||kind[hand]==9){limit=14;if(!ff3_motion_claw_hit(slice,center[0],center[1],hand,party_state.battle_type==0x88,&battle_rng_cursor,hit_point,animation_source+40)){strike_error=3;return 0;}}
   else if(kind[hand]!=1){limit=14;if(!ff3_motion_impact(slice,center[0],center[1],hand,party_state.battle_type==0x88,&battle_rng_cursor,hit_point,animation_source+40)){strike_error=3;return 0;}}
   else if(!ff3_motion_slice(slice,center[0],center[1],hand,party_state.battle_type==0x88,animation_source+40)){strike_error=3;return 0;}
  }
  n=project(out,0,0,10,party_state.battle_type==0x88?-16:-80,-33-actor*4);
  if(n==255){strike_error=4;return 0;}
  if(slice!=255){
   if(kind[hand]!=1){x=((uint8_t)(hit_point[0]-center[0])*7u)>>3;y=((uint8_t)(hit_point[1]-center[1])*7u)>>3;
    dx=(int16_t)center[2]+(party_state.battle_type==0x88?-(int16_t)x:x)-(party_state.battle_type==0x88?255-hit_point[0]:hit_point[0]);dy=(int16_t)center[3]+y-hit_point[1]+1;
   }else{dx=(int16_t)center[2]-(party_state.battle_type==0x88?255-center[0]:center[0]);dy=(int16_t)center[3]-center[1]+1;}
   n=project(out,n,10,limit,dx,dy);if(n==255){strike_error=4;return 0;}
  }
  if(!ff3_action_oam_finish(out,0,n,1)){strike_error=5;return 0;}
 }else{
  if(!movement(out)){strike_error=5;return 0;}
 }
 strike_picture=weapon!=255;last_weapon=weapon;last_slice=slice;last_x=party_state.x[actor];last_y=party_state.y[actor];last_pose=party_state.pose[actor];last_hand=hand;
 ready:next_page=page;party_pending=1;strike_wait();animation_video_frames++;if(animation_video_probe)animation_video_gate=1;return 1;
}
void ff3_strike_reset(void) BANKED {phase=strike_error=strike_picture=0;strike_prepares=strike_reuses=0;}
#ifdef FF3_SCENE_LAYOUT
static void item_palette(const uint8_t*palette){
 uint8_t i,ok;
 for(i=0;i<8;i++){ok=0;while(!ok){while(STAT_REG&3);CRITICAL{if(!(STAT_REG&3)){OCPS_REG=24+i;battle_workspace.map[64+i]=OCPD_REG;ok=1;}}}}
 memcpy(text_staging,palette,8);ff3_text_palette_range(0,3,1,text_staging);
}
/* BF6F..BFFC. Negative sine uses EOR FF before the unsigned
 * multiplication, then negates the high byte. Preserve this asymmetry. */
static uint8_t component(uint8_t angle,uint8_t distance){
 uint8_t s=spiral_sine[angle];
 if(s&128)return -(uint8_t)(((uint16_t)(255-s)*distance)>>7);
 return (uint8_t)(((uint16_t)s*distance)>>7);
}
/* 33/B09B..B31B. The caster keeps its job page. Only the school
 * page and OBJ palette 3 are borrowed until the common AC40 restore.
 * Static actors and monster fragments use the numeral HBlank scheduler. */
extern uint8_t __at(0xd7d0) animation_linework[144];
static uint8_t pre_begin(uint8_t white){
#ifdef FF3_PAIRED
 if(!ff3_charge_plan(actor,!white&&!animation_state.summon&&!(party_motion.status[actor]&8)))return 0;
#else
 uint8_t i,j,n=0,*fixed=battle_workspace.map+160;
 /* The largest B0D8 page takes 26 slots. Pin the next six in
  * source order, leaving only the tail for HBlank replacement. */
 memset(fixed,0,24);
 for(i=0;i<40;i++)if(animation_base[i*4]&&(i<8+actor*6||i>=14+actor*6)){
  /* Stone has already moved to the map at 9369. Its six transparent
   * party placeholders are not drawable rows in the HBlank tail. */
  if(i>=8&&i<32&&!animation_base[4*i+2]&&!(animation_base[4*i+3]&8))continue;
  if(n==32)return 0;
  memcpy(fixed+4*n++,animation_base+4*i,4);
 }
 if(!ff3_dense_begin(fixed+24,n>6?n-6:0))return 0;
 for(i=0;i<6&&i<n;i++){
  uint8_t y=fixed[i*4];
  if(y<16||y>152||!fixed[i*4+2])return 0;
  for(j=0;j<8;j++)if(++animation_lines[y-16+j]>10)return 0;
 }
#endif
 party_state.pose[actor]=(party_motion.status[actor]&5)?14:8;
 ff3_effect_read(0,0x8490,battle_workspace.map+320,256);
 if(!animation_state.summon){memcpy(text_staging,pre_tiles+(uint16_t)white*256,256);ff3_text_copy(0,0x8490,text_staging,256);}
 if(animation_state.summon){
  uint8_t color[8];ff3_summon_charge(color);item_palette(color);sound(0x9f);
 }else{item_palette(pre_colors+(uint16_t)animation_state.spell*8);sound(0xa1);}
 return 1;
}
static void mirror(uint8_t*q){q[3]=247-q[3];q[2]^=64;}
static uint8_t pre_charge(uint8_t white,uint8_t back){
 uint8_t i,a,b,*q=animation_source+24,x=party_state.x[actor],y=party_state.y[actor];
 if(animation_state.summon){
  uint8_t d=frame<40?0:frame-40;
  if(!ff3_motion_sprite(d||frame==40?91:ff3_summon_wand(frame),x,y,!!(party_motion.status[actor]&8),back,3,q))return 0;
  /* B02A: release all four quadrants. Project their origins into
   * the V6 viewport without shrinking the original 8x8 cells. */
  if(d)for(i=0;i<4;i++,q+=4){
   int16_t xx=q[3]+(((i&1)!=back)?2*d:-2*d),yy=q[0]+((i&2)?2*d:-2*d);
   int16_t gx=q[3]-(back?16:80)+(((i&1)!=back)?d:-d);
   int16_t gy=q[0]-33-actor*4+((i&2)?d:-d);
   if(xx<8||xx>=248||yy<8||yy>=144){q[1]=0;continue;}
   q[1]=85+((d>32?31:d-1)>>3);
   q[3]=(back?16:80)+(gx<0?0:gx>152?152:gx);
   q[0]=33+actor*4+(gy<0?0:gy>96?96:gy);
  }
  return 10;
 }
 if(frame<48){
  if(!ff3_motion_sprite(pre_wands[(white?11:0)+(frame>>2)],x,y,!!(party_motion.status[actor]&8),back,3,q))return 0;
  q+=16;
 }
 for(i=0;i<(white?8:16);i++,q+=4){
  if(!(i&3))ff3_native_service();
  if(white){
   a=frame*4+i*32;b=frame<48?16:64-frame;
   q[0]=y+6+component(a,b);q[3]=x+4+component(a+64,b);
   q[1]=73;q[2]=3|((((frame>>1)^i)&1)<<7);
  }else{
   b=pre_bubbles[(frame&2?16:0)+i];
   q[0]=y-4+8*(i>>2);q[3]=x-8+8*(i&3);
   q[1]=73+(b&15);q[2]=3|(b&192);
  }
  if(back)mirror(q);
 }
 return white?(frame<48?18:14):26;
}
/* B295 locks each projectile independently. Keep its last OAM, including
 * the alternating flip, for slower siblings and all ten B31B waits. */
static uint8_t pre_shot(uint8_t*out,uint8_t back,uint8_t t,uint8_t n){
 uint8_t *active=battle_workspace.map+72,i,bit,a,x,y,*q=animation_source+24;
 uint16_t sy;
#ifdef FF3_PAIRED
 /* B295 keeps one angle and destination per target until B31B.
  * Map bytes 74..113 are private between the active bits and pins.
  * Bind both current profiles at t=0, including the back-attack view. */
 if(!t){
  ff3_party_copy(ANGLE_BANK,strike_angles+(uint16_t)ANGLE_PROFILE*32+actor*8,active+2,8);
  ff3_party_copy(FF3_CENTER_BANK,strike_centers+(uint16_t)FF3_CENTER_PROFILE*32,active+10,32);
 }
#endif
 for(i=0,bit=128;i<8;i++,bit>>=1,q+=4){
  if(!(animation_state.magic_targets&bit))continue;
  if(!(i&1))ff3_native_service();
  if(*active&bit){
#ifdef FF3_PAIRED
   a=active[2+i];center[0]=active[10+4*i];
#else
   ff3_party_copy(ANGLE_BANK,strike_angles+(uint16_t)ANGLE_PROFILE*32+actor*8+i,&a,1);
   ff3_party_copy(FF3_CENTER_BANK,strike_centers+(uint16_t)FF3_CENTER_PROFILE*32+i*4,center,4);
#endif
   sy=(uint16_t)party_state.y[actor]+component(a,t*16);
   q[0]=sy+8+(sy>>8);q[3]=party_state.x[actor]+component(a+64,t*16)-16;
   q[1]=88;q[2]=3|((t&1)<<7);
   if(q[3]<=center[0])*active&=~bit;
   if(back)mirror(q);
  }
  /* B308, distance zero. Every selected slot has the identical tile,
   * flip and origin. Keep all eight logical positions and arrival
   * checks, but publish their common ink once instead of eight times. */
  if(!t&&n>6)continue;
  x=back?247-q[3]:q[3];y=q[0];
  x=x<160?x>>1:x>232?152:x-80;
  y=y<44?y>>2:11+(((y-44)*7)>>3);
  if(y>136)return 0;
  out[n*4]=16+y;out[n*4+1]=8+(back?152-x:x);
  out[n*4+2]=88;out[n*4+3]=3|(q[2]>>1&96);n++;
 }
 return n;
}
#ifdef FF3_PAIRED
/* B1F8 at tick 4k+2 keeps the cast pose, wand and all 16 bubble
 * positions. Update the tile and flips of the checked grid, including
 * the raw source shadow. Reproject and check every new wand at 4k. */
static void black_grid(uint8_t*out,uint8_t back,uint8_t offset){
 uint8_t *src=animation_source+40,*dst=out+40,i,b;
 /* Explicit copies keep SDCC from reusing the selected source
  * register for the destination in memcpy. */
 if(party_page)memcpy(out,party_oam1,160);
 else memcpy(out,party_oam0,160);
 for(i=0;i<16;i++,src+=4,dst+=4){
  b=pre_bubbles[offset+i];
  dst[2]=src[1]=73+(b&15);src[2]=(3|(b&192))^(back?64:0);
  dst[3]=3|((src[2]&192)>>1);
 }
 ff3_native_service();
}
#endif
static uint8_t precast(void){
 uint8_t white=animation_state.summon?0:pre_school[animation_state.spell],limit=animation_state.summon?81:white?64:44,*active=battle_workspace.map+72;
 uint8_t page=party_page^1,*out=page?party_oam1:party_oam0,back=party_state.battle_type==0x88,i,j,n=6;
 if(!frame&&!pre_begin(white))return 0;
#ifdef FF3_PAIRED
 /* 33/B0D8..B0E6. Black bubbles change on bit 1 and the wand on bit 2.
  * The second NMI still publishes the full checked shadow. Neither
  * white stars nor summon particles share this period. */
 if(frame&&frame<44&&!white&&!animation_state.summon){
  if(frame&1){page=party_page;goto charge_ready;}
  /* Finish the short inactive shadow on the script's two-tick budget.
   * Refill the third tick with the page already queued for VBlank. */
  party_work=1;
  /* B1F8 fixes all bubble positions and the caster for 44 waits.
   * On wand steps replace just entries 6..9 before validating the
   * complete line census. Keep both original and hardware shadows. */
  black_grid(out,back,(frame&2)?16:0);
  if(!(frame&2)){
   if(!ff3_motion_sprite(pre_wands[frame>>2],party_state.x[actor],party_state.y[actor],!!(party_motion.status[actor]&8),back,3,animation_source+24))return 0;
   if(project(out,6,6,10,back?-16:-80,-33-actor*4)!=10)return 0;
   n=26;goto check_charge;
  }
  if(battle_workspace.map[152])ff3_charge_pairs(out,frame,pre_wands[frame>>2],back);
  goto pins;
 }
#endif
 if(animation_state.summon&&frame==81){ff3_dense_stop();return ff3_action_oam_begin(animation_base,8+actor*6,6)?2:0;}
 if(frame>=limit){
  if(frame==limit){
   *active=animation_state.magic_targets;
   /* B308 is a do-while wait even when A3D7 removed every target.
    * Keep its empty publication before the ten B31B waits. */
   active[1]=*active?10:11;
  }
  /* B385 and B911 do not go through B937's projectile. Their own
   * vector, wave or particle loop follows the school animation. */
  if(!(animation_state.flags&64)||(animation_state.magic&&animation_state.magic<=4)||(!*active&&!active[1])){
   ff3_dense_stop();
   return ff3_action_oam_begin(animation_base,8+actor*6,6)?2:0;
  }
 }
#ifdef FF3_PAIRED
 /* B31B holds the final projectile page for ten waits. B308's
  * zero-distance page can merge several origins, so let t=1
  * expand the slots even if they all locked on the first tick. */
 if(frame>limit+2&&!*active){active[1]--;page=party_page;goto charge_ready;}
 if(frame>limit)party_work=1;
#endif
 memset(out,0,128);memcpy(out+128,dense_initial,32);
 if(frame<=limit){
  memset(animation_source,240,160);
  if(!ff3_party_actor_oam(&party_state,actor,animation_source))return 0;
  if(frame<limit)n=pre_charge(white,back);
 }
#ifdef FF3_PAIRED
 if(white&&frame>=56&&frame<limit){
  extern uint8_t ff3_white_grid(uint8_t*,uint8_t,uint8_t) BANKED;
  if(project(out,0,0,6,back?-16:-80,-33-actor*4)!=6)return 0;
  n=ff3_white_grid(out,frame-56,back);
#else
 /* The last four B129 waits retain eight raw stars. Publish their
  * lossless 16x16 composite in the released school page. */
 /* Keep tiles 73 and 88 intact. Transfer two full DMA blocks: the
  * local SDCC emits a 144-byte PUSH AF for a literal 208-byte copy. */
 if(white&&frame==52){memcpy(text_staging,pre_stars,256);ff3_text_copy(0,0x8490,text_staging,256);}
 if(white&&frame>=60&&frame<limit){
  n=project(out,0,0,6,back?-16:-80,-33-actor*4);
  if(n!=6)return 0;
  for(i=0;i<(frame==63?1:4);i++,n++){
   j=frame==63?4:0;
   out[n*4]=out[0]+3+j+(i>>1)*8;
   out[n*4+1]=out[1]+(back?-1-j-8*(i&1):j+8*(i&1));
   out[n*4+2]=74+(frame-60)*4+i;out[n*4+3]=back?35:3;
  }
#endif
 }else if(animation_state.summon){
  n=project(out,0,0,n,back?-16:-80,-33-actor*4);if(n<6||n>10)return 0;
 }else if(!n||project(out,0,0,n,back?-16:-80,-33-actor*4)!=n)return 0;
 if(frame>limit){
  if(!*active)active[1]--;
  n=pre_shot(out,back,frame-limit-1,n);if(!n)return 0;
 }
#ifdef FF3_PAIRED
 check_charge:
 if(frame<44&&battle_workspace.map[152])ff3_charge_pairs(out,frame,pre_wands[frame>>2],back);
#endif
 memcpy(out+104,battle_workspace.map+160,24);
 memcpy(animation_linework,animation_lines,144);
 for(i=0;i<n;i++){
  if(!(i&3))ff3_native_service();
  /* Pose 14 keeps six logical entries for B129/B295. As in pre_begin,
   * a blank party tile must not consume a hardware scanline slot.
   * Do this after projection so stars and missiles retain their origin. */
  if(i<6&&!out[i*4+2]&&!(out[i*4+3]&8)){out[i*4]=0;continue;}
  if(!out[i*4])continue;
  {uint8_t *row=animation_linework+(out[i*4]-16);
   if(++row[0]>10||++row[1]>10||++row[2]>10||++row[3]>10||
      ++row[4]>10||++row[5]>10||++row[6]>10||++row[7]>10)return 0;
  }
 }
#ifdef FF3_PAIRED
 pins:
 if(battle_workspace.map[152]){
  memcpy(out+56,battle_workspace.map+144,4);
  memcpy(out+72,battle_workspace.map+148,4);
 }
 charge_ready:
 party_work=2;
#endif
 next_page=page;party_pending=1;strike_wait();
 animation_video_frames++;if(animation_video_probe)animation_video_gate=1;
 frame++;return 1;
}
static void pre_restore(void){
 memcpy(text_staging,battle_workspace.map+320,256);ff3_text_copy(0,0x8490,text_staging,256);
 memcpy(text_staging,battle_workspace.map+64,8);ff3_text_palette_range(0,3,1,text_staging);
}
/* 33/B385. Eight angles differ by 32 and share the same pair of radii.
 * Reconstruct those from the preceding B6. B417 freezes the last radii
 * and uses a ninth vector to move the origin. No persistent WRAM. */
static uint8_t spiral_picture(void){
 uint8_t page=party_page^1,*out=page?party_oam1:party_oam0,back=party_state.battle_type==0x88;
 uint8_t i,j=24,angle,b,rx=0,ry=0,x0=party_state.x[actor]-8,y0=party_state.y[actor]+8;
 uint8_t t=frame-2,dist,n=6,x,y,*q;int16_t sx,sy;
 memset(animation_source,240,160);
 if(!ff3_party_actor_oam(&party_state,actor,animation_source))return 0;
 if(project(out,0,0,6,back?-16:-80,-33-actor*4)!=6)return 0;
 if(frame>=2){
  if(t){
   b=t<60?127+t:187;
   rx=((uint16_t)spiral_sine[(b*2)&127]*(b>>1))>>8;
   ry=((uint16_t)spiral_sine[((b>>1)+64)&127]*(b>>1))>>8;
  }
  if(t>=60){
   dist=(t-60)*4;angle=spiral_angles[actor];
   x0+=component(angle+64,dist);y0+=component(angle,dist);
  }
  angle=0-t*4;
  for(i=0;i<8;i++,angle+=32){
   if(i==4)ff3_native_service();
   sx=(int16_t)x0+(int8_t)component(angle+64,rx);
   sy=(int16_t)y0+(int8_t)component(angle,ry);
   /* B519 clips the signed displacement before B19B mirrors the cell. */
   if(sx<0||sx>255||sy<0||sy>=144)continue;
   animation_source[j++]=sy;animation_source[j++]=73+((t>>1)&1);
   animation_source[j++]=back?67:3;animation_source[j++]=back?247-sx:sx;
   /* Keep full tiles. The party side follows the 80 px V6 offset,
    * the far half compresses travel, never the sprite itself. */
   x=sx<160?sx>>1:sx>232?152:sx-80;
   y=sy<44?sy>>2:11+(((sy-44)*7)>>3);
   q=out+n*4;q[0]=16+y;q[1]=8+(back?152-x:x);q[2]=57+((t>>1)&1);q[3]=back?35:3;n++;
  }
 }
 if(!ff3_action_oam_finish(out,0,n,1)){
#ifdef FF3_PAIRED
  if(!ff3_ordinary_ring(out,n))return 0;
#else
  return 0;
#endif
 }
 next_page=page;party_pending=1;strike_wait();
 animation_video_frames++;if(animation_video_probe)animation_video_gate=1;
 return 1;
}
/* 33/B994. After pose 8 releases the 16 job patterns at 39..48, pose
 * 3/12 uses resident cells. Map the 12 new patterns there, keeping the
 * party in OBJ so that only monsters move when the BG scroll changes. */
static uint8_t quake_begin(void){
 uint8_t i,page=party_page^1,*out=page?party_oam1:party_oam0,back=party_state.battle_type==0x88;
 int16_t dy=-33-actor*4;
 party_state.pose[actor]=(party_motion.status[actor]&5)?12:3;
 memset(animation_source,240,160);
 if(!ff3_party_actor_oam(&party_state,actor,animation_source))return 0;
 for(i=0;i<3;i++)if(!ff3_motion_sprite(92+i,party_state.x[actor],party_state.y[actor],0,back,3,animation_source+24+i*16))return 0;
 if(project(out,0,0,6,back?-16:-80,dy)!=6)return 0;
 /* Keep the lowest user's wave above the fixed V6 footer. */
 if(animation_source[24]+dy>90)dy=90-animation_source[24];
 if(project(out,6,6,18,back?-16:-80,dy)!=18)return 0;
 for(i=6;i<18;i++)out[i*4+2]-=16;
 if(!ff3_action_oam_finish(out,0,18,1))return 0;
#ifdef FF3_PAIRED
 if(animation_state.spell==61){ff3_ordinary_quake(battle_workspace.map+72);item_palette(battle_workspace.map+72);}
 else
#endif
 {memcpy(text_staging,quake_tiles,192);ff3_text_copy(0,0x8390,text_staging,192);
 item_palette(quake_palette);}
 next_page=page;return 1;
}
#endif
/* 2F/B15E -> B38E; 33/B0BC..B0D1, AC35; then 2F/B25B.
 * The CC item caller owns 32 casting waits, no spell bubbles/projectile.
 * Reuse the resident job poses and the weapon owner's exclusive workspace. */
uint8_t ff3_item_pose_video(uint8_t closing) BANKED {
#ifdef FF3_SCENE_LAYOUT
 uint8_t i;
#endif
#ifdef FF3_PAIRED
 /* B994 selects the party pose by $95 even on a confused enemy turn.
  * B163 skips B38E/B25B, so retain the actor's actual home position. */
 if(!phase&&(animation_state.flags&128)){
  actor=animation_state.actor;
  if(actor>=4||animation_state.magic!=2||!(animation_state.flags&64))return 2;
  party_work=2;if(!ff3_action_oam_begin(animation_base,8+actor*6,6)){strike_error=5;goto fault;}
  memcpy(saved,party_state.pose,4);sound(255);
  if(!publish(255,255))goto fault; /* B911 -> AC40 initial hold */
  phase=animation_state.hit?14:18;goto pending;
 }
#endif
 if(!phase){actor=animation_state.actor;if(actor>=4||status_tail.jobs[actor]>=22||party_motion.status[actor]&~0x17)return 2;
  party_work=2;if(!ff3_action_oam_begin(animation_base,8+actor*6,6)){strike_error=5;goto fault;}
  home=party_state.x[actor];memcpy(saved,party_state.pose,4);memcpy(party_motion.x,party_state.x,4);memcpy(party_motion.y,party_state.y,4);memcpy(party_motion.pose,party_state.pose,4);memcpy(party_motion.destination,party_state.x,4);
  ff3_entry_step(&party_motion,actor,0);phase=10;frame=0;
 }
 party_work=2;
 if(closing&&phase==12){party_motion.destination[actor]=home;party_motion.frame=0;phase=13;
  if(!ff3_action_oam_begin(animation_base,8+actor*6,6)){strike_error=5;goto fault;}}
 if(phase==10||phase==13){
  if(party_motion.x[actor]!=party_motion.destination[actor]){ff3_entry_motion_direction(&party_motion,phase==13);memcpy(party_state.x,party_motion.x,4);memcpy(party_state.y,party_motion.y,4);memcpy(party_state.pose,party_motion.pose,4);if(!publish(255,255))goto fault;goto pending;}
  memcpy(party_state.pose,saved,4);
  if(phase==13){
   /* The item's job tiles stop before the status icon reservation. Keep
    * prior icons until the script's status-commit boundary. */
   if(!publish(255,255))goto fault;
#ifdef FF3_SCENE_LAYOUT
   if(animation_state.summon&&!animation_state.summon_kind&&(animation_state.summon_id==3||animation_state.summon_id==5||animation_state.summon_id==7)){phase=20;frame=0;goto pending;}
#endif
   phase=0;party_work=0;return 1;}
  ff3_text_rom_copy(0,0x8390,54,strike_jobs+(uint16_t)status_tail.jobs[actor]*256,256);
  phase=11;
 }
 if(phase==11){
#ifdef FF3_SCENE_LAYOUT
  if(!animation_state.item){
   uint8_t result=precast();if(!result){strike_error=6;goto fault;}if(result==1)goto pending;
  }else
#endif
  if(frame<32){party_state.pose[actor]=(party_motion.status[actor]&5)?14:8;if(!publish(255,255))goto fault;frame++;goto pending;}
#ifdef FF3_SCENE_LAYOUT
  if(!animation_state.summon&&animation_state.magic==1&&animation_state.hit){
   sound(animation_state.sound);phase=17;frame=0;goto spiral;
  }
#endif
  if(!animation_state.summon)sound(255);memcpy(party_state.pose,saved,4);if(!publish(255,255))goto fault;
#ifdef FF3_SCENE_LAYOUT
  /* Release the old OAM first. A DMA during the final wait must never
   * turn a visible star or projectile into an icon. */
  if(!animation_state.item)pre_restore();
#endif
  /* The body retains the actor at the advanced position, not the entry
   * shadow. It restores this exact snapshot before backward movement. */
  memcpy(animation_base,party_page?party_oam1:party_oam0,160);phase=12;
#ifdef FF3_SCENE_LAYOUT
  if(animation_state.summon){phase=19;frame=0;goto pending;}
  if(animation_state.magic==1){phase=18;goto pending;}
#ifdef FF3_PAIRED
  /* B9C2 calls 8C8D directly. No debris load or palette ownership. */
  if(animation_state.magic==14){if(animation_state.hit){phase=15;frame=0;}goto pending;}
#endif
#ifdef FF3_PAIRED
  if(animation_state.magic==3){phase=animation_state.hit?21:18;frame=0;goto pending;}
#endif
  if(animation_state.magic==2&&(animation_state.flags&64)){if(animation_state.hit)phase=14;goto pending;}
#endif
 }
#ifdef FF3_SCENE_LAYOUT
#ifdef FF3_PAIRED
 if(phase==21){
  uint8_t ff3_landslide(uint8_t t) BANKED;
  i=ff3_landslide(frame++);if(!i){strike_error=9;goto fault;}
  if(i==2)phase=12;
  goto pending;
 }
#endif
 if(phase==20){
  i=ff3_summon_tail(frame++);if(!i)goto fault;
  if(i==2){phase=0;party_work=0;return 1;}goto pending;
 }
 if(phase==19){
  i=ff3_summon_body(frame);if(frame<33||animation_state.summon_id==4)frame++;if(!i){strike_error=8;goto fault;}
  if(i==3){party_state.x[actor]=home;memcpy(party_state.pose,saved,4);phase=0;party_work=0;return 1;}
  if(i==2){if(!ff3_action_oam_begin(animation_base,8+actor*6,6))goto fault;phase=12;}
  goto pending;
 }
 if(phase==18){
  /* BB0F..BB12 clears the transient animation cells and waits once
   * more after AC40, including the no-hit path, before stepping back. */
  memset(animation_source,240,160);
  if(!publish(255,255))goto fault;
#ifdef FF3_PAIRED
  if(animation_state.flags&128){phase=0;party_work=0;return 1;}
#endif
  phase=12;goto pending;
 }
 if(phase==17){
  spiral:
  /* B395 and B3A0 hold pose 8. Its patterns are 43..48, so borrow
   * only the unused first pair of job patterns at 39..3A. */
  /* B395 retired the school page. Restore it before item_palette()
   * takes the same eight bytes of scratch for B398's new palette. */
  if(frame==1){if(!animation_state.item)pre_restore();memcpy(text_staging,spiral_tiles,32);ff3_text_copy(0,0x8390,text_staging,32);item_palette(spiral_palette);}
  if(!spiral_picture()){strike_error=7;goto fault;}
  if(++frame==110)phase=16;
  goto pending;
 }
 if(phase==14){
  if(!quake_begin()){strike_error=6;goto fault;}sound(animation_state.sound);phase=15;frame=0;
 }
 if(phase==15){
  /* 32/8C8D. Sixteen waits, 64 wait-then-draw iterations, zero scroll
   * and one final wait. The last draw is consumed but never displayed. */
  if(frame==16)sound(animation_state.sound);
  if(frame==80)quake_next=0;
  frame++;party_pending=1;strike_wait();
  animation_video_frames++;if(animation_video_probe)animation_video_gate=1;
  if(frame>16&&frame<=80){
   i=battle_rng_cursor.counter[0]++;
   if(frame==17||!(i&63))ff3_motion_rng_copy(battle_rng_cursor.variant,i&192,battle_workspace.map);
   if(frame<80)quake_next=battle_workspace.map[i&63]&3;
  }
  if(frame==81){
#ifdef FF3_PAIRED
   if(animation_state.magic==14)phase=12;else
#endif
   phase=16;
  }
  goto pending;
 }
 if(phase==16){
  frame=0;sound(255);memcpy(party_state.pose,saved,4);
  if(!publish(255,255))goto fault;
  memcpy(animation_base,party_page?party_oam1:party_oam0,160);
  memcpy(text_staging,battle_workspace.map+64,8);ff3_text_palette_range(0,3,1,text_staging);
  phase=(animation_state.magic==1||(animation_state.flags&128))?18:12;goto pending;
 }
#endif
 party_work=0;return 1;
 pending:party_work=0;return 0;
 fault:party_work=0;return 3;
}
#ifndef FF3_PAIRED
#include "strike-ready.inc"
#endif
/* 2F/B246 -> 33/ABF7: guard shares the exclusive action workspace with
 * weapons, not persistent RAM. Four source shapes hold for eight waits each;
 * AC3A restores the prior pose for one final wait, without a stop-SFX write. */
uint8_t ff3_guard_video(void) BANKED {uint8_t page,*out,n;int16_t dx,dy;
 if(!phase){actor=animation_state.actor;if(actor>=4||status_tail.jobs[actor]>=22||party_motion.status[actor]&~0x17)return 2;
  party_work=2;if(!ff3_action_oam_begin(animation_base,8+actor*6,6)){strike_error=5;goto fault;}
  memcpy(saved,party_state.pose,4);frame=0;
  ff3_text_rom_copy(0,0x8390,54,strike_jobs+(uint16_t)status_tail.jobs[actor]*256,256);
  ff3_text_rom_copy(0,0x8490,54,strike_guard_tiles,64);ff3_party_copy(54,strike_guard_pal,text_staging,8);ff3_text_palette_range(0,3,1,text_staging);sound(0xa0);phase=9;
 }
 party_work=2;ff3_native_service();
 if(frame==33){phase=0;party_work=0;return 1;}
 if(frame==32){memcpy(party_state.pose,saved,4);if(!publish(255,255))goto fault;}
 else if(!(frame&7)){
  party_state.pose[actor]=(party_motion.status[actor]&5)?14:8;
  memset(animation_source,240,160);if(!ff3_party_actor_oam(&party_state,actor,animation_source)){strike_error=2;goto fault;}
  if(!ff3_motion_sprite(56+(frame>>3),party_state.x[actor],party_state.y[actor],0,party_state.battle_type==0x88,3,animation_source+24)){strike_error=3;goto fault;}
  page=party_page^1;out=page?party_oam1:party_oam0;dx=party_state.battle_type==0x88?-16:-80;
  n=project(out,0,0,6,dx,-33-actor*4);if(n==255){strike_error=4;goto fault;}
  /* Keep all four source effect tiles at rear-row viewport edges. The
   * actor and canonical coordinates stay put; translate the effect only. */
  if(party_state.x[actor]>216)dx+=party_state.battle_type==0x88?8:-8;
  dy=-33-actor*4;if((int16_t)party_state.y[actor]+32+dy>106)dy=74-(int16_t)party_state.y[actor];
  n=project(out,n,6,10,dx,dy);if(n==255){strike_error=4;goto fault;}
  if(!ff3_action_oam_finish(out,0,n,1)){strike_error=5;goto fault;}
  next_page=page;party_pending=1;strike_wait();animation_video_frames++;if(animation_video_probe)animation_video_gate=1;
 }else{next_page=party_page;party_pending=1;strike_wait();animation_video_frames++;if(animation_video_probe)animation_video_gate=1;}
 frame++;party_work=0;return 0;
 fault:party_work=0;return 3;
}
/* The source owner completes only supported weapon kinds. Other bodies
 * remain pending before changing party/resource state, never successful no-ops. */
uint8_t ff3_strike_video(void) BANKED {uint8_t i,w,s,page,*out;
 if(!phase){
#ifdef FF3_SCENE_LAYOUT
  if(scene_mode==3&&!command_phase&&animation_state.actor<4){const uint8_t*e=ff3_game_state+512+(uint16_t)animation_state.actor*64;strike_weapons[0]=e[3];strike_weapons[1]=e[5];}
#endif
#ifndef FF3_SCENE_LAYOUT
  if(strike_critical)return 2;
#endif
  if(animation_state.actor>=4||animation_state.target>=(animation_state.target_enemy?8:4))return 2;
  for(i=0;i<2;i++){if(strike_weapons[i]>=88)return 2;ff3_party_copy(53,strike_props+strike_weapons[i]*3,kind+i,1);}
  bow_pair=(kind[0]==3&&kind[1]==8)||(kind[0]==8&&kind[1]==3);
  for(i=0;i<2;i++)if(!bow_pair&&kind[i]>2&&kind[i]!=4&&kind[i]!=5&&kind[i]!=6&&kind[i]!=7&&kind[i]!=9)return 2;
  if((kind[0]>1||kind[1]>1||(!kind[0]&&!kind[1]))&&(!strike_rng_ready||battle_rng_cursor.variant>1))return 2;
  actor=animation_state.actor;if(party_motion.status[actor]&~0x1f)return 2;
  if((party_motion.status[actor]&5)&&(strike_weapons[0]||strike_weapons[1]))return 2;
  if((!animation_state.target_enemy||(party_motion.status[actor]&8))&&!ff3_strike_party_ready(strike_weapons[0],strike_weapons[1]))return 2;
  party_work=2;if(!ff3_action_oam_begin(animation_base,8+actor*6,6)){strike_error=5;party_work=0;return 3;}
  ff3_party_copy(CONTACT_BANK(bow_pair,kind[0]),(bow_pair||(kind[0]>=5&&kind[0]<=7)?strike_arrow_centers:kind[0]!=1?strike_impact_centers:strike_centers)+(uint16_t)CONTACT_PROFILE(bow_pair,kind[0])*32+animation_state.target*4,center,4);
  home=party_state.x[actor];memcpy(saved,party_state.pose,4);memcpy(party_motion.x,party_state.x,4);memcpy(party_motion.y,party_state.y,4);memcpy(party_motion.pose,party_state.pose,4);memcpy(party_motion.destination,party_state.x,4);
  party_motion.destination[actor]-=(party_motion.status[actor]&8)?240:party_motion.rows[actor]?32:16;party_motion.frame=0;phase=1;hand=bow_pair?(kind[0]==3?0:1):0;
  /* 33/A077,A094: each original kind owns its hit cap, even an empty
   * hand whose A2F2 body subsequently returns without drawing. */
  /* A0F8..A10C/A24C copies right hits to left before either hand is capped. */
  for(i=0;i<2;i++){ff3_party_copy(53,strike_caps+kind[i],&w,1);s=animation_state.hits[kind[0]==4||kind[1]==4?0:i];hits[i]=s>=w?w-1:s;}
  if(bow_pair){hits[0]=hits[1]=animation_state.hits[0];ff3_party_copy(53,strike_caps+3,&w,1);if(hits[hand]>=w)hits[hand]=w-1;}
  if(party_motion.status[actor]&8)hits[0]=hits[1]=0; /* 33/A0C0, not arithmetic damage. */
 }
 party_work=2;ff3_native_service();
 if(phase==1||phase==5){if(party_motion.x[actor]!=party_motion.destination[actor]){ff3_entry_motion_direction(&party_motion,(phase==5)^!!(party_motion.status[actor]&8));memcpy(party_state.x,party_motion.x,4);memcpy(party_state.y,party_motion.y,4);memcpy(party_state.pose,party_motion.pose,4);if(!publish(255,255))goto fault;goto pending;}
  memcpy(party_state.pose,saved,4);
  if(phase==5){
#ifdef FF3_SCENE_LAYOUT
  ff3_text_rom_copy(0,0x8390,54,strike_restore+(uint16_t)FF3_PARTY_SHARED(party_profile)*512,512);if(scene_mode>=2)ff3_live_party_command();ff3_party_copy(54,strike_restore_pal+(uint16_t)FF3_PARTY_SHARED(party_profile)*8,text_staging,8);
#else
  ff3_text_rom_copy(0,0x8390,54,strike_restore+(uint16_t)party_profile*512,512);ff3_party_copy(54,strike_restore_pal+(uint16_t)party_profile*8,text_staging,8);
#endif
ff3_text_palette_range(0,3,1,text_staging);if(!publish(255,255))goto fault;phase=6;goto pending;}
  ff3_text_rom_copy(0,0x8390,54,strike_jobs+(uint16_t)status_tail.jobs[actor]*256,256);
  for(i=0;i<2;i++)ff3_text_rom_copy(0,0x8490+(uint16_t)i*128,53,strike_patterns+(uint16_t)strike_weapons[i]*128,128);
  phase=2;
 }
 if(phase==2){while(hand<2&&!kind[hand]&&(kind[0]||kind[1]))hand++;if(hand==2){party_motion.destination[actor]=home;party_motion.frame=0;phase=5;goto pending;}
  if(!bow_pair&&hand&&kind[0]!=kind[1])ff3_party_copy(CONTACT_BANK(0,kind[hand]),(kind[hand]>=5&&kind[hand]<=7?strike_arrow_centers:kind[hand]!=1?strike_impact_centers:strike_centers)+(uint16_t)CONTACT_PROFILE(0,kind[hand])*32+animation_state.target*4,center,4);
  ff3_party_copy(53,strike_palettes+(uint16_t)strike_weapons[bow_pair?hand^1:hand]*8,text_staging,8);ff3_text_palette_range(0,3,1,text_staging);frame=0;left=hits[hand]?hits[hand]:1;phase=3;
  if(bow_pair){
   party_state.pose[actor]=(hand?6:1)^((party_motion.status[actor]&8)?128:0);
   if(!ff3_party_actor_oam(&party_state,actor,raw_actor)){strike_error=2;goto fault;}
   ff3_party_copy(ANGLE_BANK,strike_angles+(uint16_t)ANGLE_PROFILE*32+actor*8+animation_state.target,&w,1);
   if(!ff3_bow_begin(actor,party_state.x[actor],party_state.y[actor],hand,(party_state.battle_type==0x88)|((party_motion.status[actor]&8)?6:!animation_state.target_enemy?4:0),hits[hand],w,center)){strike_error=6;goto fault;}phase=7;
  }
  if(kind[hand]>=5&&kind[hand]<=7){
   ff3_party_copy(ANGLE_BANK,strike_angles+(uint16_t)ANGLE_PROFILE*32+actor*8+animation_state.target,&w,1);
   if(!ff3_thrown_begin(actor,party_state.x[actor],party_state.y[actor],hand,(party_state.battle_type==0x88)|((party_motion.status[actor]&8)?6:!animation_state.target_enemy?4:0),kind[hand],hits[hand],w,center)){strike_error=6;goto fault;}phase=8;
  }
  if(kind[hand]==4)sound(0x8b); /* A1AD: once per hand, not per repeat. */
 }
 if(phase==7||phase==8){
  s=phase==7?ff3_bow_next(raw_actor,&battle_rng_cursor,animation_source):ff3_thrown_next(raw_actor,&battle_rng_cursor,animation_source);
  if(!s){phase=4;goto pending;}if(s==255){strike_error=6;goto fault;}
  w=phase==7?bow_sound:thrown_sound;if(w)sound(w);page=party_page;
  if(s==1){page^=1;out=page?party_oam1:party_oam0;w=phase==7?ff3_bow_project(animation_source,out):ff3_thrown_project(animation_source,out);if(w==255){strike_error=4;goto fault;}if(!ff3_action_oam_finish(out,0,w,1)){strike_error=5;goto fault;}strike_prepares++;}else strike_reuses++;
  strike_picture=phase==7?2:3;next_page=page;party_pending=1;strike_wait();animation_video_frames++;if(animation_video_probe)animation_video_gate=1;goto pending;
 }
 if(phase==3){
  if(kind[hand]==0||kind[hand]==9){if(!frame)sound(0x8a);pose=(party_motion.status[actor]&5)?((frame&2)?10:13):(hand?6:5);w=hand?13:4;s=hits[hand]?frame:255;}
  else if(kind[hand]==4){pose=hand?6:7;w=hand?15:14;s=frame>=8&&hits[hand]?frame:255;}
  else{if(!frame)sound(0xb6);pose=hand?(frame<4?7:6):(frame<4?5:1);w=hand?(frame<4?2:3):(frame<4?0:1);s=frame>=4&&hits[hand]?frame-4:255;}
  party_state.pose[actor]=pose^((party_motion.status[actor]&8)?128:0);if(!publish(w,s))goto fault;
  if(++frame==(kind[hand]==4?16:8)){frame=0;if(!--left)phase=4;}goto pending;
 }
 if(phase==4){if(kind[hand]!=4)sound(255);memcpy(party_state.pose,saved,4);if(!publish(255,255))goto fault;hand=bow_pair?2:hand+1;phase=2;goto pending;}
 if(phase==6){memcpy(animation_state.hits,hits,2);phase=0;party_work=0;return 1;}
 pending:party_work=0;return 0;
 fault:party_work=0;return 3;
}

/* 2F/B1AF (cheer), B1B5 (scare), B1D8 (build up), B1E0 (overload).
 * The 33/A92B, A988 and AB27 loops share one 32-wait graphics owner. */
#pragma bank 46
#ifdef FF3_PAIRED
#include <string.h>
#include "battle-animation-video.h"
#include "battle-party-oam.h"
#include "battle-entry-tail.h"
#include "battle-profile.h"
#include "battle-live-party.h"
#include "battle-motion-sprites.h"
#include "battle-dense-oam.h"
#include "battle-job-video-assets.h"
#include "strike-assets.h"
#include "hit-assets.h"
#include "text-vblank.h"
extern uint8_t __at(0xd600) animation_source[160];
extern uint8_t __at(0xd6a0) animation_base[160];
extern uint8_t __at(0xd740) animation_lines[144];
extern uint8_t __at(0xd7d0) animation_linework[144];
extern uint8_t __at(0xd200) number_template[160];
extern uint8_t __at(0xdc00) party_oam0[160];
extern uint8_t __at(0xdd00) party_oam1[160];
extern Ff3EntryDisplay party_motion;
extern Ff3EntryTail status_tail;
extern Ff3PartyOam party_state;
extern volatile uint8_t party_page,party_pending,party_work,native_request,native_argument;
extern uint8_t next_page;
void ff3_native_service(void) NONBANKED;
void ff3_party_copy(uint8_t bank,const void*source,void*dest,uint16_t n) NONBANKED;
typedef struct {Ff3EntryDisplay walk;Ff3PartyOam actor;uint8_t phase,dir,t;} JobVideo;
typedef char job_fit[(sizeof(JobVideo)<=144)?1:-1];
static void sound(uint8_t value){
 while(native_request){ff3_native_service();__asm halt __endasm;}
 native_argument=value&127;native_request=7;
}
/* Slots 0..21 cover the entire four-quadrant burst plus its actor.
 * If the other actors and residuals exceed 18, reuse the last eight
 * slots between their visible rows as in the cannon and numeral owners.
 * Count every visible object, including those beyond the first DMA. */
static uint8_t prepare(uint8_t a,uint8_t id){
 uint8_t i,n=0,k=0,y,t,*p,slots=id==2?22:10;
 memset(number_template,0,160);
 for(i=0;i<40;i++){
  /* A stone residual may occupy an unused tile in the actor's six
   * slots. Its bit 4 tag belongs to the resident set, even here. */
  if(i>=8+6*a&&i<14+6*a&&!(animation_base[i*4+3]&16))continue;
  /* Bank 1 tile zero can be a visible enemy residual. */
  p=animation_base+i*4;if(!p[0]||(!p[2]&&!(p[3]&8)))continue;
  if(n>=32)return 0;
  memcpy(animation_source+n*4,p,4);n++;
 }
 if(n+slots>40){
  /* Leave at most ten unchanged objects beside the dynamic prefix. */
  k=n-10;memcpy(number_template+88,animation_source+k*4,40);
  if(!ff3_dense_begin(animation_source,k))return 0;
  memcpy(number_template+128,animation_source+128,32);
 }else memcpy(number_template+slots*4,animation_source,n*4);
 memset(animation_lines,0,144);
 for(i=0;i<40;i++){
  if(i>=8+6*a&&i<14+6*a&&!(animation_base[i*4+3]&16))continue;
  p=animation_base+i*4;if(!p[0]||(!p[2]&&!(p[3]&8)))continue;
  for(t=0;t<8;t++){y=p[0]+t-16;if(y<144&&++animation_lines[y]>10)return 0;}
 }
 return 1;
}
static uint8_t project(uint8_t *out,uint8_t n,uint8_t count,uint8_t a,uint8_t id){
 uint8_t i,k,y,x,t,back=party_state.battle_type==0x88,*p,dy=17+4*a;
 /* Translate the entire source shape once at viewport edges. Keep all
  * 16 overload tiles through t=7, including the bottom pair of sparks. */
 if(id==2){if(a==0)dy-=5;if(a==3)dy+=16;}
 if(id==0&&party_motion.x[a]>216)t=back?8:248;else t=0;
 for(i=0;i<count;i++){
  p=animation_source+24+i*4;if(!p[1])continue;
  x=p[3]-(back?8:72)+t;y=p[0]-dy;
  if(x<8||x>160||y<16||y>152)return 0;
  out[n*4]=y;out[n*4+1]=x;out[n*4+2]=p[1];out[n*4+3]=(p[2]&3)|((p[2]&192)>>1);n++;
 }
 /* Check only affected lines against the immutable resident histogram. */
 for(i=0;i<n;i++){
  if(!(i&7))ff3_native_service();
  if(!out[i*4])continue;
  y=out[i*4]-16;
  for(k=0;k<8;k++)if(++animation_lines[y+k]>10)return 0;
 }
 for(i=0;i<n;i++)if(out[i*4]){y=out[i*4]-16;for(k=0;k<8;k++)animation_lines[y+k]--;}
 return 1;
}
uint8_t ff3_job_video(void) BANKED {
 JobVideo *s=(JobVideo*)animation_linework;
 uint8_t owner=animation_video_owner,id=owner==27?0:owner==26?1:2,a=animation_state.actor;
 uint8_t done=0,page=party_page^1,*out=page?party_oam1:party_oam0,t,pose,small,i,dx,dy,frames=0,shape=0,flip;
 if(a>=4||status_tail.jobs[a]>=22)return 3;
 party_work=2;ff3_native_service();
 if(!animation_video_frames){
  if(dense_state)goto fault;
  memcpy(&s->actor,&party_state,sizeof(s->actor));memcpy(&s->walk,&party_motion,sizeof(s->walk));
  s->phase=s->t=0;
  if(id)s->dir=ff3_entry_step(&s->walk,a,0);else s->phase=1;
  ff3_text_rom_copy(0,0x8390,54,strike_jobs+(uint16_t)status_tail.jobs[a]*256,256);
  if(id==2)ff3_text_rom_copy(0,0x8390,59,hit_job_tiles+(uint16_t)status_tail.jobs[a]*96,96);
  memcpy(text_staging,job_fx_tiles+64*id,id==2?256:64);ff3_text_copy(0,0x8490,text_staging,id==2?256:64);
  memcpy(text_staging,job_fx_palettes+8*id,8);ff3_text_palette_range(0,3,1,text_staging);
  if(!prepare(a,id))goto fault;
 }
 memcpy(out,number_template,160);
 if(s->phase==0||s->phase==3){
  ff3_entry_motion_direction(&s->walk,s->dir);pose=s->walk.pose[a];
  if(s->walk.x[a]==s->walk.destination[a])s->phase++;
 }else if(s->phase==1){
  t=s->t++;small=s->walk.status[a]&5;flip=!!(s->walk.status[a]&8);
  if(!t)sound(id==0?0xcb:id==1?0x8f:0xa1);
  pose=small?14:8;frames=1;dy=0;
  if(!id){shape=!!(t&8);pose=small?(shape?10:14):(shape?1:5);}
  else if(id==1){shape=1;dy=t&2?255:1;}
  else {frames=4;shape=60+(t&4);
   if(t>=32){if(t==32)sound(0xb0);shape=68;pose=small?15:4;}
  }
  /* 33/A972 -> A3DD -> A456 also reverses the body under confusion. */
  if(flip)pose^=128;
  for(i=0;i<frames;i++){
   dx=0;
   if(t>=32){dx=(i&1)?t-32:32-t;dy=(i&2)?t-32:32-t;if(flip)dx^=255;}
   if(!ff3_motion_sprite(shape+i,s->walk.x[a]+dx,s->walk.y[a]+dy,flip,party_state.battle_type==0x88,3,animation_source+24+i*16))goto fault;
  }
  if(s->t==(owner==23?40:32))s->phase++;
 }else{
  pose=party_motion.pose[a];
  if(s->phase==2&&id){s->dir=ff3_entry_step(&s->walk,a,1);s->phase++;}
  else done=1;
 }
 if(done){
  if(dense_state)ff3_dense_stop();
  memcpy(out,animation_base,160);
 }else{
  s->actor.pose[a]=pose;s->actor.x[a]=s->walk.x[a];s->actor.y[a]=s->walk.y[a];
  if(!ff3_party_actor_oam(&s->actor,a,animation_source)||
     !ff3_party_actor_oam_v6(animation_source,party_state.battle_type==0x88,a,out)||
     !project(out,6,frames*4,a,id))goto fault;
 }
 next_page=page;party_pending=1;
 while(party_pending){ff3_native_service();__asm halt __endasm;}
 animation_video_frames++;if(animation_video_probe)animation_video_gate=1;
 if(done){
  ff3_text_rom_copy(0,0x8390,54,strike_restore+(uint16_t)FF3_PARTY_SHARED(party_profile)*512,512);
  ff3_party_copy(54,strike_restore_pal+(uint16_t)FF3_PARTY_SHARED(party_profile)*8,text_staging,8);
  ff3_text_palette_range(0,3,1,text_staging);ff3_live_party_command();
 }
 party_work=0;return done;
 fault:party_work=0;return 3;
}
#endif

#pragma bank 49
#include <string.h>
#include "battle-animation-video.h"
#include "battle-numerals.h"
#include "battle-party-oam.h"
#include "battle-effect-freeze.h"
#include "battle-strike-video.h"
#include "battle-hit-video.h"
#include "battle-magic-video.h"
#include "effect-assets.h"
#ifdef FF3_WORLD
#include "number-seeds.h"
#define NUMBER_SEED(i) number_seeds[i]
#else
#define NUMBER_SEED(i) (i)
#endif
#include "text-vblank.h"
#include "platform.h"
#ifdef FF3_SCENE_LAYOUT
#include "battle-entry.h"
#include "battle-entry-tail.h"
#include "battle-status-oam.h"
extern Ff3EntryTail status_tail;
extern Ff3StatusOam status_state;
extern volatile uint8_t party_error;
void ff3_party_refresh_present(void) BANKED;
#include "battle-live-command.h"
#include "battle-death-video.h"
#include "battle-live-party.h"
#include "battle-live-stone.h"
#include "battle-dense-oam.h"
extern Ff3EntryDisplay party_motion;
extern volatile uint8_t native_request,native_argument;
#endif
Ff3Animation animation_state;
volatile uint8_t animation_video_error,animation_video_owner;
volatile uint16_t animation_video_frames;
volatile uint8_t animation_video_probe,animation_video_gate;
static Ff3Numerals numbers;
/* Exclusive action owner; neither entry nor stone preparation may run here. */
uint8_t __at(0xd600) animation_source[160];
uint8_t __at(0xd6a0) animation_base[160];
uint8_t __at(0xd740) animation_lines[144];
uint8_t __at(0xd7d0) animation_linework[144];
static uint8_t active,number_active,resources,anchors[16];
/* Freeze composition ends before the first numeral commit. These bytes
 * remain owned by the numeral until its 32 original waits finish. */
uint8_t __at(0xd200) number_template[160];
uint8_t __at(0xd2a0) group_first[8];
uint8_t __at(0xd2a8) group_size[8];
int16_t __at(0xd2b0) group_adjust[8];
#include "battle-profile.h"
extern volatile uint8_t party_page,party_pending,party_work;
extern uint8_t next_page;
extern uint8_t __at(0xdc00) party_oam0[160];
extern uint8_t __at(0xdd00) party_oam1[160];
extern Ff3PartyOam party_state;
void ff3_party_copy(uint8_t bank,const void*source,void*dest,uint16_t n) NONBANKED;
void ff3_native_service(void) NONBANKED;
static void lines(void){uint8_t i,j,y;
#ifdef FF3_SCENE_LAYOUT
 if(dense_state)return;
#endif
 memset(animation_lines,0,144);
 for(i=0;i<40;i++)if(animation_base[i*4])for(j=0;j<8;j++){y=animation_base[i*4]-16+j;if(y<144)animation_lines[y]++;}}
static void capture(void){uint8_t i;if(party_page)memcpy(animation_base,party_oam1,160);else memcpy(animation_base,party_oam0,160);
 for(i=0;i<8;i++){
#ifdef FF3_SCENE_LAYOUT
 if(stone_live&&(animation_base[i*4+3]&16))continue;
#endif
 memset(animation_base+i*4,0,4);}
 lines();}
/* Publish all nonblank source numeral glyphs. Capacity failure is explicit,
 * before changing the visible page; dense fallback is a separate owner. */
static uint8_t present(uint8_t commit){uint8_t i,j,target=0,count=0,page=party_page^1,*out=page?party_oam1:party_oam0,*p,x,y,t;int16_t dx,dy,left,right;uint8_t slot,limit=32;
 if(number_active){memcpy(out,number_template,160);memcpy(animation_linework,animation_lines,144);
  for(i=0;i<numbers.count/4;i++)if(group_size[i]){dy=(int16_t)animation_source[i*16]+group_adjust[i];if(dy<0)dy=0;if(dy>136)dy=136;y=dy;
   p=out+group_first[i]*4;for(j=0;j<group_size[i];j++,p+=4)p[0]=y+16;
   /* AD91 moves a whole group together. Charge all eight rows
    * for every visible glyph, including a full four-digit value. */
   p=animation_linework+y;t=group_size[i];
   if((p[0]+=t)>10||(p[1]+=t)>10||(p[2]+=t)>10||(p[3]+=t)>10||
      (p[4]+=t)>10||(p[5]+=t)>10||(p[6]+=t)>10||(p[7]+=t)>10)return 0;
   /* Raster-retained objects keep drawing while this source group is
    * prepared. Yield between groups, not after all eight targets. */
#ifdef FF3_SCENE_LAYOUT
   if(dense_state)ff3_native_service();
#endif
  }goto publish;
 }
 memcpy(out,animation_base,160);memcpy(animation_linework,animation_lines,144);
 /* 33/AD59's numeral objects precede the retained party. Use all free GBC
  * slots before changing the background: nine poison digits plus the party
  * need not enter the palette-constrained freeze compositor. Repack only
  * immutable retained objects; source digits and original priority survive. */
 if(!effect_signed){limit=40;for(i=0;i<40;i++)if(animation_base[i*4])limit--;}
 for(i=0;i<numbers.count/4;i++){
  if(numbers.enemy){while(target<8&&numbers.types[target]==255)target++;slot=target++;if(slot>=8)return 0;}else slot=i;
  p=animation_source+i*16;
  if(numbers.enemy){dx=(int16_t)anchors[slot*2]-p[3];dy=(int16_t)anchors[slot*2+1]-(numbers.bottom[slot]+1);}
  else{dx=numbers.back?-16:-80;dy=10+slot*24-(44+slot*28);
   /* Keep the complete visible numeral group inside V6. In a back attack,
    * a rear-row four-digit group starts 2px left of the smaller viewport. */
   left=255;right=-255;for(j=0;j<4;j++)if(p[j*4+1]&&p[j*4]<239){int16_t px=(int16_t)p[j*4+3]+dx;if(px<left)left=px;if(px>right)right=px;}
   if(left<0)dx-=left;else if(right>152)dx-=right-152;
   /* AD91: displacement is 6 on the first frame, 0..31 over both
    * bounces. Reserve the whole 39-row swept band of a four-digit
    * ally hit. A prone ally above can share a row with four enemy
    * fragments. Move the entire trajectory by at most one tile,
    * including its newly exposed bottom rows, before publishing. */
   if(p[1]&&p[0]<239){
    uint8_t row=p[0]+dy+1-25,shift=0;
    for(j=0;j<39+shift;j++,row++)if(row<144&&animation_lines[row]>6){
     if(j>=8)return 0;
     shift=j+1;
    }
    dy+=shift;
   }
  }
  group_adjust[i]=dy+1;group_first[i]=count;
  /* Clamp a whole glyph vertically, never discard the clipped rows. */
  dy+=p[0]+1;if(dy<0)dy=0;if(dy>136)dy=136;y=(uint8_t)dy+16;
  for(j=0;j<4;j++,p+=4){t=p[1];if(!t||p[0]>=239)continue;if(t<0x56||t>0x76)return 0;
   if(count==limit)return 0;x=(uint8_t)(p[3]+dx);if(x>152)return 0;
   out[count*4]=y;out[count*4+1]=x+8;out[count*4+2]=223+t-0x56;out[count*4+3]=3;count++;
  }
  group_size[i]=count-group_first[i];
#ifdef FF3_SCENE_LAYOUT
  if(dense_state)ff3_native_service();
#endif
 }
 for(i=0;i<count;i++)for(j=0;j<8;j++){y=out[i*4]-16+j;if(++animation_linework[y]>10)return 0;}
 if(!effect_signed&&count>8){j=count;for(i=0;i<40;i++)if(animation_base[i*4]){memcpy(out+j*4,animation_base+i*4,4);j++;}if(j<40)memset(out+j*4,0,(40-j)*4);}
 if(!commit)return 1;
 memcpy(number_template,out,160);
 publish:
 next_page=page;party_pending=1;
#ifdef FF3_PAIRED
 {extern void ff3_effect_wait(void) NONBANKED;ff3_effect_wait();}
#else
 while(party_pending){ff3_native_service();__asm halt __endasm;}
#endif
 animation_video_frames++;if(animation_video_probe)animation_video_gate=1;return 1;
}
#ifdef FF3_WORLD
#include <gb/cgb.h>
#include "battle-workspace.h"
#include "battle-motion-sprites.h"
#include "cannon-assets.h"
/* Cannon and summon/magic rows are mutually exclusive actions. */
#define cannon_frame animation_state.rows[0]
#define cannon_error animation_state.rows[1]
/* 84C9 owns the shared numeral CHR range until AD2B replaces it.
 * D200..D302 holds the live RNG, D310..D3AF the retained object page.
 * Neither is needed after the last palette restore. */
#define shot_rng ((FF3BattleRng*)battle_workspace.map)
#define shot_page (battle_workspace.map+272)
#define shot_saved (battle_workspace.map+432)
#define blast_x animation_state.rows[2]
#define blast_y animation_state.rows[3]
static void salvo_point(uint8_t visible){
 uint8_t x,y;
 ff3_battle_random(shot_rng,0,16,128,&x);ff3_battle_random(shot_rng,0,47,111,&y);
 if(visible){blast_x=x;blast_y=y;}
}
/* Use the original sprites, including transparent and reflected quadrants.
 * Only translate their common origin into the 120 x 102 effect area. */
static uint8_t salvo_plan(void){
 uint8_t i,n=0,k=16,*o;
 memset(shot_page,0,160);
 for(i=0;i<40;i++){
  o=animation_base+4*i;if(!o[0])continue;
  if((i>=8&&i<16)||(i>=26&&i<32)){
   memcpy(animation_source+4*n,o,4);n++;
  }else{
   if(k==32)return 0;
   memcpy(shot_page+4*k,o,4);k++;
  }
 }
 /* Eight initial slots and the bottom actor reuse the same hardware
  * records after their final scanline. Keep enemy accents fixed. */
 if(!ff3_dense_begin(animation_source,n))return 0;
 memcpy(shot_page+128,animation_source+128,32);
 memset(animation_lines,0,144);
 for(i=0;i<40;i++)if(animation_base[4*i]){
  uint8_t y=animation_base[4*i]-16,j;
  if(y>136)return 0;
  for(j=0;j<8;j++)animation_lines[y+j]++;
 }
 return 1;
}
static void salvo_publish(uint8_t page,uint8_t colors){
 next_page=page;party_pending=1;
 if(colors)ff3_text_palette_range(1,0,2,text_staging);
 while(party_pending){ff3_native_service();__asm halt __endasm;}
}
static uint8_t salvo(void){
 uint8_t i,j,t,x,y,n,ok,page,*out,*o,shape,flash=0;
 const uint8_t *q;
 party_work=2;ff3_native_service();
 if(!cannon_frame){
  if(!strike_rng_ready||effect_signed||dense_state||!salvo_plan()){cannon_error=1;return 3;}
  for(i=0;i<4;i++){ff3_motion_rng_copy(battle_rng_cursor.variant,i*64,shot_rng->table+(uint16_t)i*64);ff3_native_service();}
  memcpy(shot_rng->counter,battle_rng_cursor.counter,3);
  for(i=0;i<16;i++){
   ok=0;while(!ok){while(STAT_REG&3);CRITICAL{if(!(STAT_REG&3)){BCPS_REG=i;shot_saved[i]=BCPD_REG;ok=1;}}}
  }
  memcpy(text_staging,cannon_shot,8);ff3_text_palette_range(0,3,1,text_staging);
  memcpy(text_staging,cannon_tiles,256);ff3_text_copy(0,0x8df0,text_staging,256);
  memcpy(text_staging,cannon_tiles+256,128);ff3_text_copy(0,0x8ef0,text_staging,128);
  while(native_request){ff3_native_service();__asm halt __endasm;}
  native_argument=0;native_request=7;
 }
 page=party_page^1;out=page?party_oam1:party_oam0;
 if(cannon_frame==96){
  memcpy(battle_rng_cursor.counter,shot_rng->counter,3);
  ff3_dense_stop();memcpy(out,animation_base,160);
  memcpy(text_staging,shot_saved,16);salvo_publish(page,1);
  party_work=0;return 1;
 }
 t=cannon_frame;memcpy(out,shot_page,160);
 if(t<32){
  n=4;x=(uint16_t)(173-3*t)*104/240;
  y=(uint16_t)(uint8_t)(97+cannon_angle[t])*87/137;
  for(i=0;i<4;i++){
   o=out+4*i;o[0]=y+16+((i&2)?7:0);o[1]=x+8+((i&1)<<3);o[2]=243+i;o[3]=3;
  }
 }else{
  if(t==32){
   memcpy(text_staging,cannon_blast,8);ff3_text_palette_range(0,3,1,text_staging);
   salvo_point(1);
  }
  /* 854D advances both phase counters on even frames. The second
   * vector is not drawn by the cannon, but it still consumes RNG 0. */
  shape=((t-32)/2+3)&3;
  if(!(t&1)){if(!shape)salvo_point(1);if(shape==2)salvo_point(0);}
  n=shape?16:4;q=cannon_shapes+cannon_indices[shape];
  x=(uint16_t)(blast_x+(shape?0:8))*(shape?88:104)/(shape?224:240);
  y=(uint16_t)(blast_y+(shape?1:9))*(shape?70:86)/(shape?120:136);
  for(i=0;i<n;i++,q+=4){
   o=out+4*i;o[0]=y+16+q[0]-(shape?0:8);o[1]=x+8+q[1]-(shape?0:8);
   o[2]=q[2];o[3]=q[3];
  }
  /* 87AD advances the two enemy palettes together. */
  memcpy(text_staging,shot_saved,16);
  for(i=0;i<2;i++)memcpy(text_staging+i*8+2,cannon_wheel+(t&3)*8+2,6);
  flash=1;
 }
 /* 848E places the bottom pair seven lines below the top pair.
  * Both pairs count on their shared line. Blast rows are disjoint. */
 for(i=0;i<n;i+=n==16?4:2){
  y=out[i*4]-16;if(y>136){cannon_error=2;return 3;}
  if(t<32&&!i&&animation_lines[y+7]>6){cannon_error=3;return 3;}
  for(j=0;j<8;j++)if(animation_lines[y+j]>(n==16?6:8)){cannon_error=3;return 3;}
 }
 ff3_native_service();salvo_publish(page,flash);cannon_frame++;party_work=0;
 return 0;
}
#endif
#ifdef FF3_SCENE_LAYOUT
#ifdef FF3_PAIRED
#include "battle-jump-video.inc"
uint8_t ff3_job_video(void) BANKED;
#endif
/* 2F/B42A,B443 -> B45C -> 33/BE9A, then B58F. The active actor owns
 * only its destination. Reuse the entry motion clock for each published
 * walk/hop, preserving the other actors, enemy residuals and status CHR. */
static uint8_t row_motion(void){
 uint8_t a=animation_state.actor,back=animation_video_owner==3,done;
 if(a>=4)return 3;
 if(!animation_video_frames){
  party_motion.destination[a]+=back?16:240;party_motion.rows[a]=back;party_motion.frame=0;
 }
 done=party_motion.x[a]==party_motion.destination[a];
 if(!done)ff3_entry_motion_direction(&party_motion,back);
 else{
  memcpy(&status_tail.motion,&party_motion,sizeof(party_motion));
  ff3_entry_tail_pose(&status_tail,a);party_motion.pose[a]=status_tail.motion.pose[a];
 }
 status_state.x[a]=party_motion.x[a];status_state.y[a]=party_motion.y[a];
 ff3_party_refresh_present();
 if(party_error)return 3;
 animation_video_frames++;if(animation_video_probe)animation_video_gate=1;
 return done;
}
/* 34/84D7 -> 2F/AF24 -> 33/BC89. The turnaround borrows the numeral
 * scanline scratch, never the canonical party records. In particular the
 * temporary confusion flag used by BD45 must not follow us to the field.
 * The following script $0C captures the final page before reusing it. */
static uint8_t flee(void){
 Ff3EntryDisplay*s=(Ff3EntryDisplay*)animation_lines;
 Ff3PartyOam*p=(Ff3PartyOam*)animation_linework;
 uint8_t i,t=animation_video_frames,page=party_page,done=0,*out;
 uint8_t back=party_state.battle_type==0x88;
 party_work=2;ff3_native_service();
 if(!t){
  if(dense_state||effect_signed)goto fault;
  memcpy(s,&party_motion,sizeof(*s));memcpy(p,&party_state,sizeof(*p));
  memcpy(s->x,p->x,4);memcpy(s->y,p->y,4);memcpy(s->pose,p->pose,4);
 }
 if(t<32){
  /* BC8C waits BEFORE flipping. Reuse the visible OAM on unchanged
   * waits, including the very first and all dead/stone slots. */
  if((t&7)!=1)goto publish;
  i=t>>3;if(s->status[i]&192)goto publish;
  s->pose[i]|=128;
 }else{
  if(t==32){
   while(native_request){ff3_native_service();__asm halt __endasm;}
   native_argument=0x33;native_request=7; /* BCB7 writes $B3 to $7F49. */
   for(i=0;i<4;i++){
    if(back){s->x[i]=240-s->x[i];s->confused_position[i]++;}
    if(s->status[i]&192){
     s->destination[i]=s->x[i];if(back)s->pose[i]^=128;
    }else{
     s->destination[i]=back?0:240;s->pose[i]&=127;s->status[i]|=8;
    }
   }
   p->mirror=0; /* BD22 disables the second back-attack reflection. */
  }
  /* BD27/BE74 use the current $7CF4 walk phase, not the reset $B6. */
  ff3_entry_motion_direction(s,!back);done=1;
  for(i=0;i<4;i++){
   if(!s->x[i]||s->x[i]==240)s->pose[i]=0;
   if(s->x[i]!=s->destination[i])done=0;
  }
 }
 memcpy(p->x,s->x,4);memcpy(p->y,s->y,4);memcpy(p->pose,s->pose,4);
 page^=1;out=page?party_oam1:party_oam0;memcpy(out,animation_base,160);
 if(!ff3_party_oam(p,animation_source))goto fault;
 ff3_native_service();
 if(!ff3_party_oam_v6(animation_source,back,out+32))goto fault;
 if(stone_live){ff3_live_stone_objects(out,1);if(stone_error)goto fault;}
 publish:
 next_page=page;party_pending=1;
 while(party_pending){ff3_native_service();__asm halt __endasm;}
 animation_video_frames++;if(animation_video_probe)animation_video_gate=1;
 party_work=0;return done;
 fault:party_work=0;animation_video_error=10;return 3;
}
#endif
void ff3_animation_video_reset(void) BANKED {
#ifdef FF3_SCENE_LAYOUT
 dense_state=dense_count=dense_error=0;
#endif
 active=number_active=resources=0;animation_video_error=animation_video_owner=animation_video_gate=0;animation_video_frames=0;ff3_strike_reset();ff3_hit_reset();ff3_magic_reset();}
uint8_t ff3_animation_video(uint8_t op,uint8_t effect,uint8_t result) BANKED {uint8_t page;(void)result;
 if(animation_video_error)return 3;
#ifdef FF3_SCENE_LAYOUT
 if(dense_error){animation_video_error=9;return 3;}
#endif
 if(animation_video_gate)return 0;
 /* 13/14 own status commit before death. Never replace it by effect 22. */
 if(op!=11&&op!=12){
#ifdef FF3_SCENE_LAYOUT
  if((op!=13&&op!=14)||!command_phase)return 2;
  if(!active&&resources&&animation_video_owner==28&&!effect_signed){
   /* Status commit borrows D600, including animation_base. End the numeral
    * OAM lease BEFORE that calculation, then capture the restored page for
    * death/status graphics. No pointer into that scratch survives commit. */
   page=party_page^1;if(page)memcpy(party_oam1,animation_base,160);else memcpy(party_oam0,animation_base,160);
   next_page=page;party_pending=1;while(party_pending){ff3_native_service();__asm halt __endasm;}resources=0;
  }
  if(!active&&!ff3_live_command_commit(op==14)){animation_video_error=7;return 3;}
  effect=22;
#else
  return 2;
#endif
 }
 if(!active){memset((uint8_t*)&animation_state+88,0,sizeof(animation_state)-88);animation_state.effect=op==12?23:effect;
  if(!ff3_animation_start(&animation_state)){animation_video_error=1;return 3;}active=1;capture();
 }
 if(animation_state.done){active=0;return 1;}
 animation_video_owner=animation_state.request;
#ifdef FF3_SCENE_LAYOUT
#ifdef FF3_PAIRED
 if(animation_video_owner==24||animation_video_owner==25){
  uint8_t r=jump_motion();if(!r)return 0;if(r!=1){animation_video_error=12;return 3;}
  if(!ff3_animation_ack(&animation_state,animation_state.ticket)){animation_video_error=6;return 3;}
  capture();resources=0;return 0;
 }
#endif
 if(animation_video_owner==3||animation_video_owner==4){
  uint8_t r=row_motion();if(!r)return 0;if(r!=1){animation_video_error=11;return 3;}
  if(!ff3_animation_ack(&animation_state,animation_state.ticket)){animation_video_error=6;return 3;}
  capture();resources=0;return 0;
 }
 if(animation_video_owner==33){uint8_t r=flee();if(r!=1)return r;
  if(!ff3_animation_ack(&animation_state,animation_state.ticket)){animation_video_error=6;return 3;}return 0;}
 if(animation_video_owner==7){if(!ff3_live_party_refresh(animation_state.status)){animation_video_error=8;return 3;}
  if(!ff3_animation_ack(&animation_state,animation_state.ticket)){animation_video_error=6;return 3;}capture();resources=0;return 0;}
 if(animation_video_owner==10||animation_video_owner==13||animation_video_owner==12){uint8_t r=ff3_death_video(animation_video_owner);if(r==1){if(!ff3_animation_ack(&animation_state,animation_state.ticket)){animation_video_error=6;return 3;}capture();resources=0;return 0;}return r;}
#endif
#ifdef FF3_WORLD
 if(animation_video_owner==36){
  uint8_t r=salvo();if(r==1){if(!ff3_animation_ack(&animation_state,animation_state.ticket)){animation_video_error=6;return 3;}capture();resources=0;return 0;}
  return r;
 }
#endif
 if(animation_video_owner==18){uint8_t r=ff3_strike_video();if(r==1){if(!ff3_animation_ack(&animation_state,animation_state.ticket)){animation_video_error=6;return 3;}capture();resources=0;return 0;}return r;}
#ifdef FF3_PAIRED
 if(animation_video_owner==22||animation_video_owner==23||animation_video_owner==26||animation_video_owner==27){
  uint8_t r=ff3_job_video();if(!r)return 0;if(r!=1){animation_video_error=13;return 3;}
  if(!ff3_animation_ack(&animation_state,animation_state.ticket)){animation_video_error=6;return 3;}
  capture();resources=0;return 0;
 }
#endif
 if(animation_video_owner==21){uint8_t r=ff3_guard_video();if(r==1){if(!ff3_animation_ack(&animation_state,animation_state.ticket)){animation_video_error=6;return 3;}capture();resources=0;return 0;}return r;}
 if(animation_video_owner==20||animation_video_owner==31){uint8_t r=ff3_hit_video(animation_video_owner);if(r==1){if(!ff3_animation_ack(&animation_state,animation_state.ticket)){animation_video_error=6;return 3;}capture();resources=0;return 0;}return r;}
#ifdef FF3_SCENE_LAYOUT
 if(animation_video_owner==30){
  uint8_t r=ff3_item_pose_video(1);
  if(r==1){if(!ff3_animation_ack(&animation_state,animation_state.ticket)){animation_video_error=6;return 3;}capture();resources=0;return 0;}
  return r;
 }
#endif
 if(animation_video_owner==29
#ifdef FF3_PAIRED
    ||animation_video_owner==34||animation_video_owner==35
#endif
 ){uint8_t r=ff3_magic_video();if(r==1){if(!ff3_animation_ack(&animation_state,animation_state.ticket)){animation_video_error=6;return 3;}capture();resources=0;return 0;}return r;}
 if(animation_video_owner!=28)return 2;
 party_work=2;ff3_native_service();
 if(!number_active){
  ff3_party_copy(50,effect_seeds+(uint16_t)NUMBER_SEED(party_profile)*96,&numbers,96);memcpy(numbers.values,animation_state.numbers,16);numbers.enemy=animation_state.target_enemy;
#ifdef FF3_SCENE_LAYOUT
  memcpy(numbers.types,animation_state.types,8); /* AD5B uses live removed slots. */
#endif
  memcpy(numbers.x,party_state.x,4);memcpy(numbers.y,party_state.y,4);
#ifdef FF3_PAIRED
  ff3_number_xy(party_profile,anchors);
#else
#ifdef FF3_WORLD
  ff3_party_copy(FF3_NUMBER_BANK,effect_anchors+
#else
  ff3_party_copy(50,effect_anchors+
#endif
   (uint16_t)party_profile*16,anchors,16);
#endif
  if(!ff3_numerals_start(&numbers,animation_source)){animation_video_error=2;goto fault;}
  if(numbers.done){if(!ff3_animation_ack(&animation_state,animation_state.ticket)){animation_video_error=3;goto fault;}party_work=0;return 0;}
  if(!present(0)){if(!effect_signed&&ff3_effect_freeze())lines();if(!effect_signed||!present(0)){animation_video_error=4;goto fault;}}
  if(!resources){ff3_text_rom_copy(0,0x8df0,50,effect_tiles,528);ff3_party_copy(50,effect_palette,text_staging,8);ff3_text_palette_range(0,3,1,text_staging);resources=1;}
  if(!present(1)){animation_video_error=4;goto fault;}number_active=1;party_work=0;return 0;
 }
 /* AD91/F8C5 waits for one NMI after preparing OAM. Prepare the next
  * picture while this one is visible; present() owns the next VBlank.
  * A second foreground timer wait here would double the frame period. */
 if(!ff3_numerals_ack(&numbers,numbers.ticket,animation_source)){animation_video_error=5;goto fault;}
 if(numbers.done){number_active=0;if(!ff3_animation_ack(&animation_state,animation_state.ticket)){animation_video_error=6;goto fault;}}
 else{if(!present(1)){animation_video_error=4;goto fault;}}
 party_work=0;return 0;
 fault:party_work=0;return 3;
}

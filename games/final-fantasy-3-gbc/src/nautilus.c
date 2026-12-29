/* 3F/C786, D697 and D6D4. The resident ship, shadow and waves
 * use the same CHR as flight. Only the OAM and engine change. */
#ifndef FF3_SEA_HOST
#pragma bank 4
#include <gb/cgb.h>
#include <string.h>
#include "exploration.h"
#include "platform.h"
#include "text-vblank.h"
#include "story-field.h"
#include "nautilus-data.h"
#include "field-guest.h"
extern uint8_t ff3_game_state[1024];
void ff3_native_service(void) NONBANKED;
void ff3_dragon_gate(uint8_t gate) BANKED;

/* 3B/A66A. A870 sends the preceding page, then A6AF builds a
 * fragment or A734 + A7E2 overlay the emerging Invincible. Preserve
 * the source's 64 ticks + 64 four-tick states and rotor parity. */
static void emerge(void){
 uint16_t i;
 uint8_t page,*o,t,x,y,k,n;
 const uint8_t *ship;
 ff3_field_flush();ff3_text_drain();field.render_busy=1;
 /* No island is in the reveal viewport. FB 00 releases these nine
  * tiles before the regular world loader next owns VBK1 00..0F. */
 memcpy(text_staging,claim_tiles,144);ff3_text_copy(1,0x8000,text_staging,144);
 for(i=0;i<320;i++){
  page=_shadow_OAM_base==0xc0?0xdc:0xc0;
  o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;
  if(i<=64){
   memset(o,0,160);n=0;
   if(i&&!((i-1)&4)){
    t=(i-1)>>3;memcpy(o,claim_cracks+t*12u,12);n=t<2?2:3;
   }
   object_line_peak=n;
  }else{
   t=(i-65)>>2;x=135-t;y=87-(t>>1);ship=claim_ship+((t&2)<<3);
   /* The NES starts at OAM byte 16. Remove the four inactive slots.
    * When the shadow crosses the opaque mask edge, its four cells
    * reuse the last mask row, far below the entire visible ship.
    * At all other times the shadow is fully behind the opaque row. */
   n=((i&1)&&y+32<89)?20:24;
   for(k=0;k<n;k++){
    *o++=81+((k&28)<<1);*o++=x+((k&3)<<3);
    *o++=claim_masks[k];*o++=136;
   }
   for(k=0;k<16;k++){
    *o++=y+((k&12)<<1);*o++=x+((k&3)<<3);
    *o++=*ship++;*o++=12;
   }
   if(n==20)for(k=0;k<4;k++){
    *o++=y+32;*o++=x+(k<<3);*o++=(!k||k==3)?128:129;*o++=k==3?44:12;
   }
   n=40;object_line_peak=8;
  }
  object_oam_count=n;
  ff3_field_publish(page,(uint8_t)field.camera_x,(uint8_t)field.camera_y);
  field.oam_page=page;field.draws++;field.frame++;
  ff3_native_service();ff3_field_flush();
 }
 field.direction=2;field.vehicle=7;ff3_game_state[4]=1;
 field.render_busy=0;field.render_dirty=1;field.deadline=ff3_clock_now()+FF3_LOGIC_STEP;field.fraction=0;
}
uint8_t ff3_claim_event(uint8_t op,uint8_t arg) BANKED {
 if(op==0xcd)ff3_guest_hide(1);
 else if(op==0xee)ff3_guest_set(arg);
 else if(op==0xf9){story_destination=arg;story_transition=192;}
 else if(op==0xfb)ff3_dragon_gate(arg);
 else if(op==0xef)emerge();
 else return 0;
 return 1;
}
void ff3_enterprise_frame(uint8_t pose,uint8_t copy) BANKED;
#endif

/* D73E publishes the previous OAM before updating $8A. D697 moves
 * one pixel per blank. Both splash passes use the original parity. */
void ff3_nautilus(uint8_t mode) BANKED {
 uint8_t t,pose=255;
 ff3_field_flush();ff3_text_drain();field.render_busy=field.render_dirty=1;
 if(mode==2)ff3_event_audio(210);
 t=mode==2?111:95;
 do{
  ff3_enterprise_frame(pose,0);
  pose=t;
  if(mode==1||!(field.frame&1)){
   if(mode)t--;else t++;
  }
 }while(mode==1?t>=16:mode==2?t>=96:t<112);
 if(mode==2)ff3_event_audio(167);
 field.render_busy=0;field.deadline=ff3_clock_now()+FF3_LOGIC_STEP;field.fraction=0;
}

/* BEB7. Its OAM order is spray, optional shadow, ship. */
void ff3_spray(uint8_t*o,uint8_t clock) BANKED {
 memcpy(o,spray+((clock&3)?16:0),16);
}

/* 3A/9442 has no indoor actors. Reuse their idle page for $110..151,
 * including the independent clocks and random indices. Never consume
 * encounter or combat RNG. The previous 66 bytes are the state that
 * produced the current DMA, for the same one-frame delay as D73E. */
#define sea object_part2
#define index0 sea[0]
#define shoal sea[16]
#define ticks sea[136]
#define high_ticks sea[133]
#define fish_rng sea[137]

static uint8_t draw(uint8_t*o,uint8_t n,uint8_t x,uint8_t y,uint8_t tile,uint8_t flags){
 if(x>32&&x<200&&y>39&&y<191){
  o+=n*4;o[0]=y-31;o[1]=x-32;o[2]=tile;o[3]=flags;n++;
 }
 return n;
}
static uint8_t bubbles(uint8_t*o,uint8_t n,uint8_t large,int8_t dx,int8_t dy){
 uint8_t *b=sea+(large?12:1),count=large?1:5,r;
 int16_t x;
 do{
  if(!*b){
   if(!(ticks&(large?255:63))&&(!large||!(high_ticks&1))){
    r=currents[index0++];b[1]=r;
    b[0]=large?216+(r&31):184+(r&63);
   }
  }else{
   if(!(--*b)&&dy<0)continue;
   if(dy<0)--*b;
   if(large&&++b[1]==0){*b=0;continue;}
   r=b[1]+dx;
   if(r>=252){*b=0;continue;}
   x=b[1]=r;
   if(*b&32)x-=drift[*b&31];else x+=drift[*b&31];
   if(x<0||x>255){*b=0;continue;}
   n=draw(o,n,x,*b,large?((ticks&16)?3:4):0,large?140:12);
  }
 }while(b+=2,--count);
 return n;
}
static uint8_t fish(uint8_t*o,uint8_t n,int8_t dx,int8_t dy){
 uint8_t i,*p=sea+18,left=shoal&1,active=0,r;
 if(!shoal){
  if(!ticks&&!(high_ticks&7)){
   r=currents[++fish_rng];left=r&1;shoal=128|left;
   for(i=0;i<8;i++,p+=6){
    p[0]=school[24+i];p[1]=0;
    p[2]=(school[i+(left?16:0)]+(r&60))|(r&3);p[3]=left?1:255;
    p[4]=(school[i+8]+(r&60))|(r&3);p[5]=0;
    r=(r&252)|((r+1)&3);
   }
  }
  return n;
 }
 if(!dy&&!(ticks&7)){
  if(ticks>=208)dy=1;else if(ticks>=80&&ticks<128)dy=-1;
 }
 for(i=0;i<8;i++,p+=6){
  uint16_t age,x,y;
  uint8_t sign,tile;
  if(!++p[0])p[1]++;
  age=p[0]+((uint16_t)p[1]<<8);
  sign=left^(age>=256&&age<384);
  x=p[2]+((uint16_t)p[3]<<8)+dx;
  if(swim[age&63]){if(sign)x--;else x++;}
  y=p[4]+((uint16_t)p[5]<<8)+dy;
  p[2]=x;p[3]=x>>8;p[4]=y;p[5]=y>>8;
  if(p[3]||p[5])continue;
  active=1;
  tile=((age>=246&&age<266)||(age>=374&&age<394))?2:1;
  n=draw(o,n,p[2],p[4],tile,(left^(age<256||age>=384))?172:140);
 }
 if(!active&&sea[19])shoal=0;
 return n;
}
uint8_t ff3_abyss(uint8_t*o,uint8_t n,uint8_t clock) BANKED {
 int8_t dx=0,dy=0;
 uint8_t d=field.direction;
 memcpy(sea+66,sea,66);sea[132]=field.speed;sea[134]=fish_rng;sea[135]=d;
 if(clock<ticks)high_ticks++;
 ticks=clock;
 if(field.speed){
  if(d&1)dx=-1;else if(d&2)dx=1;else dy=d&4?-1:1;
 }
 if(clock&1)n=fish(o,n,dx,dy);else n=bubbles(o,n,0,dx,dy);
 n=bubbles(o,n,1,dx,dy);
 return (clock&1)?bubbles(o,n,0,dx,dy):fish(o,n,dx,dy);
}

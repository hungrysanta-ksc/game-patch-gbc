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

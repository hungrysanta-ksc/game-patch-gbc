/* 3B/B5DF -> 1F/B146. The field keeps ownership of the clock and audio.
 * Exchange only the dormant map scratch with the retired WRAM7 snapshot.
 * D000..D25F = 19 map rows, D260..D64F = 63 private composite tiles,
 * D650..D78A = the 63 B413 records. D7F0 and the event arena stay live. */
#pragma bank 255
#include <gb/cgb.h>
#include <string.h>
#include "exploration.h"
#include "scene-loop.h"
#include "memory.h"
#include "text-vblank.h"
#include "epilogue.h"
void ff3_native_service(void) NONBANKED;
void ff3_event_audio(uint8_t) BANKED;
extern const uint8_t roll_logo[];
void ff3_party_copy(uint8_t bank,const void *src,void *dst,uint16_t n) NONBANKED;
typedef struct {uint8_t life,speed,phase,angle,age;} Particle;
#define STARS ((Particle *)0xd650)
#define MAP ((uint8_t *)0xd000)
#define TILES ((uint8_t *)0xd260)
#define NEXT (*(uint8_t *)0xd790)
#define ANGLE (*(uint8_t *)0xd791)
typedef char star_extent[sizeof(Particle)==5&&sizeof(sky_letters)<=128*16?1:-1];

static uint8_t exchange(uint8_t save){
 uint16_t off;
 for(off=0;off<0x800;off+=64){
  if(!ff3_wram_copy(7,off,(void*)(0xd000u+off),64,save))return 0;
  ff3_native_service();
 }
 return 1;
}
static void hold(uint8_t n){
 uint16_t start=sys_time;
 while((uint16_t)(sys_time-start)<n){ff3_native_service();__asm halt __endasm;}
}
/* B413 always advances all 63, even as B1CC retires the visible prefix. */
static void advance(void){
 uint8_t i,k;
 Particle *p=STARS;
 for(i=0;i<63;i++,p++){
  p->phase+=p->speed;
  if(p->phase<p->speed){
   p->age++;
   if(!--p->life){
    k=NEXT++&15;p->life=sky_life[k];p->speed=sky_speed[k];
    p->age=0;p->angle=sky_rng[++ANGLE];
   }
  }
 }
}
static int8_t project(uint8_t angle,const uint8_t *row){
 uint8_t n=sky_angle[angle];
 return (n&128)?-row[n&127]:row[n];
}
/* WRAM1 remains selected throughout HDMA. Never arm a channel in mode 0.
 * The inactive map selects its own VRAM bank, including the base text. */
static void transfer(uint16_t source,uint16_t dest,uint8_t blocks){
 HDMA1_REG=source>>8;HDMA2_REG=(uint8_t)source;
 HDMA3_REG=(dest>>8)&31;HDMA4_REG=(uint8_t)dest;
 /* A timer IRQ between STAT and the store could enter mode 0. The
  * beginning of OAM search or VBlank leaves at least mode 3 in hand. */
 blocks+=127;
 for(;;){
  uint8_t mode;
  __asm di __endasm;
  mode=STAT_REG&3;
  if(mode==1||mode==2){HDMA5_REG=blocks;__asm ei __endasm;break;}
  __asm ei __endasm;
 }
}
static void drain(void){while(HDMA5_REG!=255)ff3_native_service();}

static void picture(uint16_t scroll,uint8_t count,uint8_t speed){
 uint8_t i,x,y,n=0,objects=0,mask,*cell,*b,*o;
 const uint8_t *r;
 uint8_t other=(LCDC_REG&8)?0:1,page=_shadow_OAM_base==0xc0?0xdc:0xc0;
 uint8_t end=scroll==0xffff;
 Particle *p=STARS;
 if(end)scroll=0;
 o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;
 memset(o,0,160);
 memcpy(MAP,sky_pages+(scroll>>3)*32,608);
 if(end)for(i=0;i<3;i++)memcpy(MAP+261+i*32,(void*)(0xd7a0u+i*10),10);
 ff3_native_service();
 for(i=0;i<count;i++,p++){
  if(i==31)ff3_native_service();
  r=sky_polar+((const uint16_t*)sky_offset)[p->life];
  x=80+project(p->angle+64,r);y=72+project(p->angle,r);
  if(p->age>=60){
   /* B370 #1..3. Keep each pattern at native size and center it. */
   if((uint8_t)(y+4)>=152||(uint8_t)(x+4)>=168)continue;
   if(objects==40){field.video_fault=1;return;}
   *o++=y+12;*o++=x+4;*o++=p->age>=120?1:p->age>=100?2:3;*o++=((i&15)?1:0)|(end?128:0);
   objects++;
  }else{
   /* CHR #4 is one pixel. Merge into a copy of the glyph, including
    * when multiple stars occupy one cell. No 40-object truncation. */
   if(x>=160||y>=144)continue;
   y+=(uint8_t)scroll&7;
   cell=MAP+((uint16_t)(y>>3)<<5)+(x>>3);
   /* Common cyan point over black. The 64 sub-tile positions are
    * resident on both pages. Promote only collisions to private CHR. */
   if(!*cell&&(i&15)){*cell=128+(y&7)*8+(x&7);continue;}
   if(*cell<192){
    b=TILES+(uint16_t)n*16;
    if(end&&*cell&&*cell<128)ff3_party_copy(148,roll_logo+((uint16_t)(*cell-5)<<4),b,16);
    else if(*cell<128)memcpy(b,sky_letters+(uint16_t)*cell*16,16);
    else{memset(b,0,16);b[((*cell>>2)&14)+1]=0x80>>(*cell&7);}
    *cell=192+n++;
   }
   b=TILES+(uint16_t)(*cell-192)*16+2*(y&7);
   mask=0x80>>(x&7);
   /* B38B priority bit 5 protects only opaque logo pixels. */
   if(end&&((b[0]|b[1])&mask))continue;
   b[0]&=~mask;b[1]&=~mask;b[(i&15)!=0]|=mask;
  }

 }
 /* Both tile maps live in bank 0. Their bank-1 attributes stay
  * immutable and select the private glyph page in the second map. */
 VBK_REG=0;
 transfer(0xd000,other?0x9c00:0x9800,38);
 if(speed)for(i=0;i<63;i++)STARS[i].angle+=2;
 drain();VBK_REG=other;
 if(n)transfer(0xd260,0x8c00,n);
 do{advance();ff3_native_service();}while(speed&&--speed);
 drain();VBK_REG=0;
 ff3_field_publish(page,0,scroll&7);ff3_field_flush();

}

/* B9EF keeps the same B413 engine behind the final emblem forever. */
void ff3_end_picture(void) BANKED {picture(0xffff,63,0);}

uint8_t ff3_epilogue(void) BANKED {
 uint8_t i,j,k,level,visible=63;
 uint16_t off,scroll=0;
 ff3_field_flush();ff3_text_drain();field.render_busy=2;
 if(!exchange(1))return 0;
 DISPLAY_OFF;HIDE_WIN;_shadow_OAM_base=0;SCX_REG=SCY_REG=0;
 for(i=0;i<2;i++){
  VBK_REG=i;
  for(j=0;j<8;j++){
   memset((void*)(0x9800u+((uint16_t)j<<8)),i&&j>=4?8:0,256);
   ff3_native_service();
  }
  for(j=0;j<64;j++){
   uint8_t *dot=(uint8_t*)(0x8800u+((uint16_t)j<<4));
   memset(dot,0,16);dot[(j>>3)*2+1]=0x80>>(j&7);
   if(!(j&15))ff3_native_service();
  }
  for(off=0;off<sizeof(sky_letters);off+=128){
   memcpy((void*)(0x8000u+off),sky_letters+off,sizeof(sky_letters)-off>128?128:sizeof(sky_letters)-off);
   ff3_native_service();
  }
 }
 VBK_REG=0;
 memset(text_staging,0,24);set_bkg_palette(0,1,(palette_color_t*)text_staging);
 set_sprite_palette(0,2,(palette_color_t*)text_staging);
 memset(STARS,0,63*sizeof(Particle));
 for(i=0;i<63;i++){STARS[i].life=1;STARS[i].speed=255;}
 LCDC_REG=0x93;ff3_event_audio(60);
 NEXT=0;ANGLE=112;
 /* B3EA takes one step, A10A resets B6/B7 to 112/0. */
 picture(0,63,0);
 for(i=0;i<14;i++){
  level=13-i;if(level>4)level=4;
  memcpy(text_staging,sky_colors+level*24,24);
  ff3_text_palette_range(1,0,1,text_staging);
  ff3_text_palette_range(0,0,2,text_staging+8);
  hold(6);
 }
 for(i=0;i<6;i++){
  /* B178 plus the six B239 copies. Project each 240-line scroll
   * onto 144 lines without skipping any calls to the star engine. */
  for(j=0;j<7;j++)picture(scroll,63,0);
  k=0;
  for(j=0;j<240;j++){
   k+=3;if(k>=5){k-=5;scroll++;}
   picture(scroll,63,0);
  }
  hold(1);
  if(i<5)for(j=0;j<100;j++)picture(scroll,63,0);
 }
 for(i=1;i<=7;i++)for(j=0;j<32;j++)picture(scroll,63,i);
 while(--visible)picture(scroll,visible,8);
 ff3_field_flush();ff3_text_drain();
 if(!exchange(0))return 0;
 field.render_busy=0;
 return ff3_field_restore_display();
}

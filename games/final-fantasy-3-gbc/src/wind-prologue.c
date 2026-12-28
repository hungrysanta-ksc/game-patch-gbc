/* 3B/B5DA -> 1F/A326. Reuse the field VBlank owner and both shadow
 * pages. No map workspace, active NPC or text reader is overwritten. */
#pragma bank 79
#include <gb/cgb.h>
#include <string.h>
#include "exploration.h"
#include "scene-loop.h"
#include "text-vblank.h"
#include "prologue.h"
void ff3_native_service(void) NONBANKED;
void ff3_event_audio(uint8_t) BANKED;

static void frames(uint16_t start,uint16_t n){
 while((uint16_t)(sys_time-start)<n){ff3_native_service();__asm halt __endasm;}
}
static void wait_for(uint16_t n){frames(sys_time,n);}
static void pose(uint8_t part,uint8_t dy,uint8_t star){
 uint8_t page=_shadow_OAM_base==0xc0?0xdc:0xc0,i;
 uint8_t *o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;
 if(part==3)memset(o,0,160);
 else{
  memcpy(o,intro_poses+(uint16_t)part*120,120);memset(o+120,0,40);
  if(dy)for(i=8;i<120;i+=4)if(o[i])o[i]-=dy;
  if(star<8)memcpy(o,intro_sparkle+4*star,4);
 }
 ff3_field_publish(page,0,0);ff3_field_flush();
}
/* A10A/A0E8 change the palette every eight VBlanks. The CGB lacks
 * NES emphasis bits. Repeat the tint half-step at unchanged RGB555. */
static void palette(uint8_t level,uint8_t all){
 memcpy(text_staging,intro_colors+(uint16_t)level*40,40);
 ff3_text_palette_range(1,0,1,text_staging);
 if(all)ff3_text_palette_range(0,0,4,text_staging+8);
}
static void fade(uint8_t in,uint8_t all){
 uint8_t i,level,n=in?14:10;
 uint16_t start=sys_time;
 for(i=0;i<n;i++){
  level=in?13-i:i+1;
  if(all&&in)level=(level+1)>>1;
  palette(level>4?4:level,all);
  frames(start,8*(i+1));
 }
}
static void upload(uint16_t dest,const uint8_t *p,uint16_t size){
 uint16_t n;
 while(size){
  n=size>256?256:size;memcpy((void*)dest,p,n);
  dest+=n;p+=n;size-=n;ff3_native_service();
 }
}
void ff3_stone_tiles(void) BANKED {
 VBK_REG=1;upload(0x8900,intro_rocks,sizeof(intro_rocks));VBK_REG=0;
}
uint8_t ff3_prologue(void) BANKED {
 uint8_t i,step;
 uint16_t start;
 ff3_field_flush();ff3_text_drain();field.render_busy=1;
 DISPLAY_OFF;HIDE_WIN;_shadow_OAM_base=0;SCX_REG=SCY_REG=0;
 for(i=0;i<2;i++){
  VBK_REG=i;
  for(step=0;step<3;step++){memset((void*)(0x9800u+((uint16_t)step<<8)),0,256);ff3_native_service();}
 }
 upload(0x8000,intro_crystal,sizeof(intro_crystal));VBK_REG=0;
 upload(0x8000,intro_letters,sizeof(intro_letters));
 memcpy(text_staging,intro_colors,40);set_bkg_palette(0,1,(const palette_color_t*)text_staging);
 set_sprite_palette(0,4,(const palette_color_t*)(text_staging+8));
 LCDC_REG=0x93;ff3_event_audio(20);
 for(i=0;i<3;i++){wait_for(60);pose(0,0,8);wait_for(3);pose(1,0,8);wait_for(3);pose(3,0,8);wait_for(60);}
 pose(2,0,8);fade(1,1);
 for(i=0;i<64;i+=4){start=sys_time;pose(2,0,(i>>2)&7);frames(start,4);}
 palette(4,0);
 memcpy(text_staging,intro_pages,192);
 ff3_text_copy(0,0x9840,text_staging,32);
 ff3_text_copy(0,0x99e0,text_staging+160,32);
 fade(1,0);wait_for(340);fade(0,0);
 memset(text_staging,0,32);
 ff3_text_copy(0,0x9840,text_staging,32);ff3_text_copy(0,0x99e0,text_staging,32);
 for(i=1;i<=48;i++)pose(2,(uint16_t)i*28/48,8);
 wait_for(1);
 for(i=1;i<10;i++){
  memcpy(text_staging,intro_pages+(uint16_t)i*192,192);
  ff3_text_copy(0,0x9940,text_staging,192);
  fade(1,0);wait_for(236);fade(0,0);
 }
 ff3_event_audio(125);wait_for(120);fade(0,1);
 ff3_field_flush();ff3_text_drain();field.render_busy=0;
 return ff3_field_restore_display();
}

#ifdef FF3_PAIRED
/* Event dictionary page after bank 32. */
#define FF3_RETURN_FINAL
#include "event-return-text.h"
#endif

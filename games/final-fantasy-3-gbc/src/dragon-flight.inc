/* A31F/A377. The floating continent's unused VBK1 00..1F can
 * replace the boulder. The invincible shadow is resident at 80. */
#include <gb/cgb.h>
#include <string.h>
#include "platform.h"
#include "exploration.h"
#include "text-vblank.h"
void ff3_native_service(void) NONBANKED;
static uint8_t *part(uint8_t *o,uint8_t x,uint8_t y,uint8_t tile,uint8_t attr){
 if(y>39&&y<191&&x>32&&x<200){
  *o++=y-31;*o++=x-32;*o++=tile;*o++=attr;
 }
 return o;
}
void ff3_dragon_flight(uint8_t grab) BANKED {
 uint16_t i=grab?GRAB:0,stop=grab?END_FLIGHT:GRAB;
 uint8_t page,t=0,j,x,y,*o,*base;
 const uint8_t *p;
 ff3_field_flush();
 memcpy(text_staging,wings,256);ff3_text_copy(1,0x8000,text_staging,256);
 memcpy(text_staging,wings+256,256);ff3_text_copy(1,0x8100,text_staging,256);
 memcpy(text_staging,_shadow_OAM_base==0xc0?(uint8_t*)shadow_OAM:field_oam,16);
 field.render_busy=1;
 for(;i<stop;i++){
  page=_shadow_OAM_base==0xc0?0xdc:0xc0;
  base=o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;
  x=path_xy[2*i];y=path_xy[2*i+1];t++;
  for(j=0;j<16;j++)o=part(o,x-8+((j&3)<<3),y-8+((j&12)<<1),(t&16?0:16)+j,12);
  if(t&1)for(j=0;j<4;j++)o=part(o,x-8+(j<<3),y+24,j==0||j==3?128:129,j==3?44:12);
  if(i<LIFT){memcpy(o,text_staging,16);o+=16;}
  else{
   p=carried+(t&8);
   for(j=0;j<4;j++,p+=2)o=part(o,x-4-((t&1)<<4)+((j&1)<<3),y+14+((j&2)<<2),p[0],p[1]);
  }
  memset(o,0,160-(o-base));
  ff3_field_publish(page,(uint8_t)field.camera_x,(uint8_t)field.camera_y);
  field.oam_page=page;field.frame++;field.draws++;
  ff3_native_service();ff3_field_flush();
 }
 field.render_busy=0;field.render_dirty=1;
}

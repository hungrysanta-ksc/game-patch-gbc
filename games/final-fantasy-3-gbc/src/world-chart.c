#include <gb/cgb.h>
/* The chart has its own lifetime and no private state. Share the
 * active world's row reader without pinning the chart in the door bank. */
#ifdef FF3_PAIRED
#pragma bank 151
void ff3_flooded_row(uint8_t x,uint8_t y,uint8_t *dst,uint8_t count) BANKED;
#else
#pragma bank 77
#endif
#include <string.h>
#include "exploration.h"
#include "story-field.h"
#include "text-vblank.h"
void ff3_party_copy(uint8_t bank,const void*src,void*dst,uint16_t n) NONBANKED;
#include "text-window.h"
extern const uint8_t field_menu_chart[];
extern uint8_t __at(0xda60) text_lookup[256];
/* 8A4E: the CGB consumes the same 128x112 alternating bit pairs.
 * The dialogue arena is idle. Keep the terrain LUT and one wrapped
 * source row in text_cells. Merge the one-pixel 8190 markers by tile
 * before OAM publication so no village has to flicker or disappear. */
void ff3_world_chart(void) BANKED {
 uint8_t *lut=(uint8_t*)text_cells,*row=lut+128,*o,*p;
 uint8_t page=(_shadow_OAM_base==0xc0)?0xdc:0xc0;
 uint8_t left=story_world_x+field.x-56,top=story_world_y+field.y-49;
 uint8_t n=left>128?(uint8_t)(0-left):128,x,y,k,j,dot,count=4,col,wy;
 uint16_t a;
 o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;
 ff3_field_flush();memset(o,0,160);
 ff3_party_copy(13,field_menu_chart,lut,128);
 if(field.world)ff3_party_copy(13,field_menu_chart+128,lut+64,64);
 ff3_party_copy(13,field_menu_chart+192,text_staging,16);
 ff3_text_copy(1,0x8200,text_staging,16);
 ff3_party_copy(13,field_menu_chart+208,o,16);
 for(k=0;k<16;k+=4){
  /* NES Y,tile,attributes,X -> CGB Y,X,tile,attributes. */
  col=o[k+2];o[k]-=47;o[k+1]=o[k+3]-40;o[k+2]=32;o[k+3]=((col&192)>>1)|15; /* flip bits move down one */
 }
 ff3_party_copy(13,field_menu_chart+224+(field.world?8:0),text_staging,8);
 ff3_text_palette_range(1,7,1,text_staging);
 /* 8CA9 inner frame, cropped to NES columns 6..25, rows 8..25. */
 ff3_party_copy(13,field_menu_chart+304,text_staging,88);
 ff3_text_palette_range(1,6,1,text_staging+80);
 ff3_text_copy(1,0x9700,text_staging,80);
 for(k=0;k<18;k++){
  memset(text_staging,14,32);
  if(k>=2&&k<16)memset(text_staging+2,15,16);
  ff3_text_copy(1,0x9c00u+k*32,text_staging,32);
  if(k>=2&&k<16)continue;
  memset(text_staging,112,32);
  if(k==1||k==16)memset(text_staging+2,k==1?115:116,16);
  ff3_text_copy(0,0x9c00u+k*32,text_staging,32);
 }
 for(y=0;y<112;y++){
  if(!(y&7)){memset(text_staging,0,256);memset(text_lookup,0,256);}
  wy=top+y;
#ifdef FF3_PAIRED
  if(field.world==4)ff3_sea_row(left,wy,row,128);
  else if(field.world==2)ff3_flooded_row(left,wy,row,128);
  else
#endif
  {a=0x4000u+((uint16_t)(wy&63)<<8);
  ff3_party_copy(FF3_WORLD_ROWS+(wy>>6),(const void*)(a+left),row,n);
  if(n<128)ff3_party_copy(FF3_WORLD_ROWS+(wy>>6),(const void*)a,row+n,128-n);}
  for(k=0;k<16;k++){
   uint8_t lo=0,hi=0;
   j=k*16+(y&7)*2;
   for(x=0;x<8;x++){
    col=lut[*row++];
    if(col&16)text_lookup[j+1]|=128>>x;
    if(!((y^x)&1))col>>=2;
    lo=(lo<<1)|(col&1);hi=(hi<<1)|((col>>1)&1);
   }
   text_staging[j]=lo;text_staging[j+1]=hi;
   if(!(k&3))ff3_text_service();
  }
  row-=128;
  if((y&7)!=7)continue;
  ff3_text_copy(1,0x8900u+(uint16_t)(y>>3)*256,text_staging,256);
  for(k=0;k<16;k++){
   p=text_lookup+k*16;dot=0;
   for(j=1;j<16;j+=2)dot|=p[j];
   if(!dot)continue;
   if(count>=40){text_error=TEXT_LAYOUT;return;}
   memcpy(text_staging,p,16);ff3_text_copy(1,0x8200u+count*16,text_staging,16);
   p=o+count*4;p[0]=25+y;p[1]=24+k*8;p[2]=32+count;p[3]=15;count++;
  }
  memset(text_staging,112,32);text_staging[1]=113;text_staging[18]=114;
  for(k=0;k<16;k++)text_staging[k+2]=144+(y>>3)*16+k;
  ff3_text_copy(0,0x9c40u+(uint16_t)(y>>3)*32,text_staging,32);
 }
 ff3_field_publish(page,SCX_REG,SCY_REG);ff3_field_flush();
 text_lookup[0]=text_lookup[1]=0;
}
/* 891D/8984: A or direction puts the player behind terrain. */
void ff3_world_blink(uint8_t buttons) BANKED {
 uint8_t i,behind=buttons&(J_A|J_UP|J_DOWN|J_LEFT|J_RIGHT)?128:0;
 if(behind!=text_lookup[1]){
  uint8_t page=(_shadow_OAM_base==0xc0)?0xdc:0xc0;
  uint8_t *o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;
  ff3_field_flush();memcpy(o,page==0xdc?(uint8_t*)shadow_OAM:field_oam,160);
  for(i=2;i<16;i+=4)o[i]=(o[i]&127)|behind;
  ff3_field_publish(page,SCX_REG,SCY_REG);text_lookup[1]=behind;
 }
 if(!(text_lookup[0]++&7)){
  ff3_party_copy(13,field_menu_chart+240+(text_lookup[0]&56),text_staging,8);
  ff3_text_palette_range(0,7,1,text_staging);
 }
}

#pragma bank 59
#include <gb/cgb.h>
#include <string.h>
#include "text-vblank.h"
#define FF3_PRECAST_GRID
#include "precast-assets.h"
#undef FF3_PRECAST_GRID

/* B129: the last eight star orbits can meet four residuals on a
 * single line. Fold just the stars, keeping their original OAM order
 * within the tile. The staff has already released tiles 74..86. */
uint8_t ff3_white_grid(uint8_t*out,uint8_t t,uint8_t back) BANKED {
 uint8_t i,x,y,n=t<4?9:t==7?1:4;
 if(t<4){
  memcpy(text_staging,star_grid+144u*t,144);
  ff3_text_copy(0,0x84a0,text_staging,144);
 }else if(t==4){
  memcpy(text_staging,star_last,256);
  ff3_text_copy(0,0x8490,text_staging,256);
 }
 for(i=0;i<n;i++){
  if(t<4){x=(i%3)*8-4;y=(i/3)*8;}
  else{x=t==7?4:8*(i&1);y=t==7?7:3+8*(i>>1);}
  out[24+i*4]=out[0]+y;
  out[25+i*4]=out[1]+(back?-1-x:x);
  out[26+i*4]=74+(t<4?0:(t-4)*4)+i;
  out[27+i*4]=back?35:3;
 }
 return 6+n;
}

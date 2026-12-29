/* CC47 expands rows in the absence of a second world buffer. Keep
 * the seek table and the run decoder in the same ROM bank. */
#ifndef FF3_SEA_TEST
#pragma bank 152
#include <gb/gb.h>
#include <string.h>
#include "story-field.h"
#include "underwater-data.h"
#include "paired-world.h"
void ff3_party_copy(uint8_t bank,const void*src,void*dst,uint16_t n) NONBANKED;

/* The surface page still owns the first 128 BG tiles and the BDE0
 * airship. Use the same virtual offsets for the parts changed by C165. */
void ff3_sea_copy(uint16_t addr,void*dst,uint8_t n) BANKED {
 const uint8_t *src;
 if(addr<0x4400u)src=sea_terrain+(addr-0x4000u);
 else if(addr>=0x4c00u&&addr<0x5400u){
  ff3_party_copy(PAIR_FLOATING+4,(const void*)(addr+0x2400u),dst,n);return;
 }
 else if(addr>=0x5540u&&addr<0x5580u)src=sea_ride+(addr-0x5540u);
 else if(addr>=0x6600u&&addr<0x6700u)src=sea_fish+(addr-0x6600u);
 else if(addr>=0x6e00u&&addr<0x6f20u)src=sea_fade+(addr-0x6e00u);
 else {ff3_party_copy(FF3_WORLD_RESOURCES,(const void*)addr,dst,n);return;}
 memcpy(dst,src,n);
}
#endif

void ff3_sea_row(uint8_t x,uint8_t y,uint8_t*dst,uint8_t count) BANKED {
 const uint8_t *key=sea_index+2u*y;
 const uint8_t *first=sea_runs+((uint16_t)key[1]<<8)+key[0],*p=first;
 uint8_t n;
 while(count){
  while(p[0]<x)p+=2;
  n=p[0]-x;
  n=n>=count?count:n+1;
  memset(dst,p[1],n);
  x+=n;dst+=n;count-=n;
  if(!x)p=first;
 }
}

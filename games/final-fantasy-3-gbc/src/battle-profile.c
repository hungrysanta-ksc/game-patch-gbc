/* Single cartridge directory. 2F/A14A loads graphics by type, then
 * A247/A6B1 position actors and set attributes. B96F reuses the loaded
 * graphics on reinforcement. No retained frame or second copy of CHR.
 * This module's four variables live outside both scene overlays. They
 * are published only in foreground, before the first use of the view. */
#pragma bank 199
#include <gb/gb.h>
#include <string.h>
#include "battle-resident-bg.h"
#include "memory.h"
#include "text-vblank.h"
#define FF3_POOL_DATA
#include "resident-bg-assets.h"
#undef FF3_POOL_DATA
#include "hit-assets.h"
extern const HitFlashAsset hit_flash_assets[];
#include "row-pages.h"
#include "chr-pages.h"
volatile Ff3Profile party_profile;
Ff3Profile resident_profile;
ResidentBgAsset ff3_current_bg;
HitFlashAsset ff3_current_hit;
void ff3_party_copy(uint8_t bank,const void*source,void*dest,uint16_t n) NONBANKED;
void ff3_native_service(void) NONBANKED;
void ff3_pool_select(uint16_t profile) BANKED {
 if(profile>=RESIDENT_PROFILES){resident_error=1;return;}
 resident_profile=profile;
 memcpy(&ff3_current_bg,resident_bg_assets+profile,sizeof(ResidentBgAsset));
 /* B93A rebinds the view. Never switch banks per tile or per hit. */
 ff3_party_copy(214,hit_flash_assets+profile,(uint8_t*)&ff3_current_hit,sizeof(HitFlashAsset));
}
/* A738 keeps the physical slot index even for a vacant target. */
void ff3_pool_objects(uint8_t slot,uint8_t *dst) BANKED {
 const HitFlashAsset *h=&ff3_current_hit;
 const uint8_t *src=h->objects;
 uint8_t stride=64;
 if(resident_profile>=4){
  ff3_party_copy(h->bank,src++,&stride,1);
  if(stride<64)memset(dst+stride,0,64-stride);
 }
 if(stride)ff3_party_copy(h->bank,src+(uint16_t)slot*stride,dst,stride);
}
static const uint8_t*tile_source(uint16_t key){
 return FF3_TILE_BASE(key>>10)+((key&1023u)<<4);
}
/* Random reads during a wipe must not disturb the staged COW batch. */
void ff3_pool_tile(uint8_t id,uint8_t*out) BANKED {
 uint16_t key;
 uint8_t extent;
 ff3_party_copy(ff3_current_bg.bank,ff3_current_bg.patterns,&extent,1);
 if(id>=extent){memset(out,0,16);return;}
 ff3_party_copy(ff3_current_bg.bank,ff3_current_bg.patterns+1+2u*id,&key,2);
 ff3_party_copy(FF3_TILE_BANK(key>>10),tile_source(key),out,16);
}
/* Only the entry loader and the owner returning borrowed spell tiles
 * call this. Gather up to 16 tiles, merging adjacent reads within a bank.
 * The transfer completes before text_staging changes ownership. */
void ff3_pool_upload(uint16_t address,uint16_t count) BANKED {
 uint16_t ids[16],key,offset=0,n,take,used;
 uint8_t i,j,extent;
 if(resident_profile<4){
  ff3_text_rom_copy(1,address,ff3_current_bg.bank,ff3_current_bg.patterns,count);
  return;
 }
 /* The leading count describes stored IDs only. Keep every physical
  * VRAM address, including blanks borrowed by spell / death effects. */
 ff3_party_copy(ff3_current_bg.bank,ff3_current_bg.patterns,&extent,1);
 used=16u*extent;
 while(offset<count){
  n=count-offset;if(n>256)n=256;
  take=offset<used?used-offset:0;if(take>n)take=n;
  if(take)ff3_party_copy(ff3_current_bg.bank,ff3_current_bg.patterns+1+(offset>>3),ids,take>>3);
  for(i=0;i<(take>>4);i=j){
   key=ids[i];j=i+1;
   while(j<(take>>4)&&ids[j]==ids[j-1]+1&&(ids[j]&1023u))j++;
   ff3_party_copy(FF3_TILE_BANK(key>>10),tile_source(key),text_staging+16u*i,16u*(j-i));
   /* A coalesced read can cross a four-tile boundary without ending
    * on it. Refill at that boundary even for non-aligned runs. */
   if((i^j)&0xfc)ff3_native_service();
  }
  if(take<n){memset(text_staging+take,0,n-take);ff3_native_service();}
  ff3_text_copy(1,address+offset,text_staging,n);
  offset+=n;ff3_native_service();
 }
}
/* Read only the requested nibbles. The packed bytes live at the end
 * of the destination span so forward expansion needs no scratch page. */
static void attributes(uint8_t bank,const uint8_t*row,uint8_t start,uint8_t*out,uint8_t count){
 uint8_t i=0,half=start&1,bytes=(count+half+1)>>1;
 uint8_t*packed=out+count-bytes;
 ff3_party_copy(bank,row+(start>>1),packed,bytes);
 if(half)out[i++]=*packed++>>4;
 while(i<count){
  uint8_t pair=*packed++;
  out[i++]=pair&15;
  if(i<count)out[i++]=pair>>4;
 }
}
/* The 56-column ring stays in ROM. Read only the requested 32 columns
 * and wrap both planes at the same origin. Reserve entry still uses
 * its own independent pre-B93A map. */
void ff3_pool_row(uint8_t y,uint8_t origin,uint8_t*out) BANKED {
 uint16_t key;
 uint8_t n=56-origin,bank;
 const uint8_t*row;
 if(n>32)n=32;
 ff3_party_copy(ff3_current_bg.bank,ff3_current_bg.maps+2u*y,&key,2);
 if(!(key&0x8000u)){
  /* The last compact page follows code in bank 52. */
  bank=key>=0x2000u?52:137+(key>>9);
  row=FF3_ROW_BASE(bank)+48u*(key&511);
  if(origin){memset(out,0,32);memset(out+352,8,32);}
  if(origin<32){
   ff3_party_copy(bank,row+origin,out,32-origin);
   attributes(bank,row+32,origin,out+352,32-origin);
  }
  if(origin>24){
   ff3_party_copy(bank,row,out+n,origin-24);
   attributes(bank,row+32,0,out+352+n,origin-24);
  }
  return;
 }
 /* $8000 and $8100 retain their original banks. $8200 shares 154
  * with the mask table. $8300 is a full page in 232. Every wide
  * page begins at $4000, independent of compact row base pointers. */
 bank=key>=0x8300u?232:key>=0x8200u?154:156+((key>>8)&1);
 row=(const uint8_t*)0x4000u+84u*(uint8_t)key;
 ff3_party_copy(bank,row+origin,out,n);
 attributes(bank,row+56,origin,out+352,n);
 if(n!=32){
  ff3_party_copy(bank,row,out+n,32-n);
  attributes(bank,row+56,0,out+352+n,32-n);
 }
}
extern volatile uint16_t scene_formation;
extern uint8_t message_monsters[12],encounter_type;
/* BB0A removes logical targets before the wipe. The message owner still
 * retains the last visible type until B93A publishes the new occupant.
 * Never read the removed targeting row for an in-progress wipe. */
static void division_map(uint8_t*dst,uint8_t flash){
 uint8_t slot,x,y,type;
 const uint8_t*block;
 memset(dst,0,352);memset(dst+352,8,352);
 for(slot=0;slot<6;slot++){
  type=message_monsters[slot];if(type==255)continue;
  if(type>=3){resident_error=1;return;}
  block=ff3_current_bg.objects+100u*type;
  if(slot+1==flash)block+=50;
  x=5*(slot>>1);if(encounter_type==0x88)x=15-x;
  ff3_party_copy(ff3_current_bg.bank,block,text_staging,50);
  for(y=0;y<5;y++){
   uint8_t*row=dst+x+32u*(1+y+5*(slot&1));
   memcpy(row,text_staging+5*y,5);
   memcpy(row+352,text_staging+25+5*y,5);
  }
  ff3_native_service();
 }
}
void ff3_pool_map(uint8_t*dst,uint8_t flash) BANKED {
 uint8_t i,n,left;
 uint16_t offset;
 const uint8_t*p;
 if(FF3_DIVIDES(scene_formation)){division_map(dst,flash);return;}
 for(i=0;i<11;i++){
  ff3_pool_row(i,0,dst+32u*i);
  ff3_native_service();
 }
 if(!flash)return;
 /* A738 always starts with the normal plane. Restore even holes between
  * physical slots before applying the selected attribute/tile changes. */
 ff3_party_copy(ff3_current_hit.bank,ff3_current_hit.maps+2u*(flash-1),&offset,2);
 p=ff3_current_hit.maps+offset;
 ff3_party_copy(ff3_current_hit.bank,p++,&left,1);
 while(left){
  n=left>16?16:left;
  ff3_party_copy(ff3_current_hit.bank,p,text_staging,3*n);
  for(i=0;i<3*n;i+=3)dst[text_staging[i]+256u*text_staging[i+1]]=text_staging[i+2];
  p+=3*n;left-=n;ff3_native_service();
 }
}

/* Keep the first function banked. SDCC places both descriptor tables
 * in the first code area selected in this translation unit. */
extern const uint8_t strike_center_index[];
uint8_t ff3_center_profile(void) NONBANKED {
 uint8_t saved=CURRENT_BANK,index;
 SWITCH_ROM(FF3_CENTER_BANK);
 index=strike_center_index[party_profile];
 SWITCH_ROM(saved);
 return index;
}

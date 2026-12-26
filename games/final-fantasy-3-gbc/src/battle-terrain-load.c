#pragma bank 204
#include <gb/cgb.h>
#include <string.h>
#include "battle-terrain.h"
#include "terrain-assets.h"
#include "text-vblank.h"
extern uint8_t terrain_active_profile,terrain_base_tile;
extern uint8_t __at(0xd100) terrain_source[256];
void ff3_native_service(void) NONBANKED;
void ff3_party_copy(uint8_t,const void*,void*,uint16_t) NONBANKED;
/* Cold source/table preparation is not an IRQ consumer. Keep its code in
 * bank 204 so fixed ROM remains available for the bounded raster path. */
void ff3_terrain_load(uint8_t profile) BANKED {uint8_t page,bank,i,row,offset;const TerrainAsset*a;
 if(profile>=TERRAIN_PROFILES){terrain_fault=1;return;}terrain_active_profile=profile;a=terrain_assets+profile;terrain_base_tile=a->base;
 if(terrain_base_tile>256-2*TERRAIN_TILES){terrain_fault=2;return;}
 ff3_party_copy(a->bank,a->source,terrain_source,256);
#ifndef FF3_WORLD
 memset((void*)0xd5a0,0xa8,16);
#endif
 ff3_terrain_reset();
 for(page=0;page<2;page++)for(bank=0;bank<2;bank++){
  memset(text_staging,0,64);offset=terrain_base_tile+page*TERRAIN_TILES;
  for(row=0;row<2;row++){
   ff3_native_service();ff3_party_copy(a->bank,(bank?a->attributes:a->map)+row*20,text_staging+row*32,20);
   if(!bank)for(i=0;i<20;i++)text_staging[row*32+i]+=offset;
  }
  ff3_text_copy(bank,page?0x9c00:0x9800,text_staging,64);ff3_native_service();
 }
}

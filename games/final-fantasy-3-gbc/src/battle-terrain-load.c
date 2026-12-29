#pragma bank 204
#include <gb/cgb.h>
#include <string.h>
#include "battle-terrain.h"
#define FF3_TERRAIN_LOOKUP
#include "terrain-assets.h"
#ifdef FF3_WORLD
#include "world-extra.h"
#include "battle-encounter.h"
void ff3_party_palette(uint8_t,uint8_t,uint8_t,const uint8_t*) NONBANKED;
#endif
#include "text-vblank.h"
extern uint8_t terrain_active_profile,terrain_base_tile;
extern uint8_t __at(0xd100) terrain_source[256];
void ff3_native_service(void) NONBANKED;
void ff3_party_copy(uint8_t,const void*,void*,uint16_t) NONBANKED;
/* Cold source/table preparation is not an IRQ consumer. Keep its code in
 * bank 204 so fixed ROM remains available for the bounded raster path. */
void ff3_terrain_load(Ff3Profile profile) BANKED {uint8_t page,bank,i,row,offset;const TerrainAsset*a;
 if(profile>=TERRAIN_PROFILES){terrain_fault=1;return;}
#ifdef FF3_WORLD
 profile=terrain_index[profile];
#endif
 terrain_active_profile=profile;a=terrain_assets+profile;terrain_base_tile=a->base;
 if(terrain_base_tile>256-2*TERRAIN_TILES){terrain_fault=2;return;}
#ifdef FF3_WORLD
 if(scene_background<=5||scene_background==7
#ifdef FF3_PAIRED
    ||scene_background==16||((scene_background==11||scene_background==8)&&scene_formation>=316&&scene_formation<=321)
#endif
    ){
  static const uint8_t*const outdoor[]={outdoor0,outdoor1,outdoor2,outdoor3,outdoor4,outdoor5,0,outdoor7};
  const uint8_t*bg=
#ifdef FF3_PAIRED
    scene_background==8?outdoor8:scene_background==11?outdoor11:scene_background==16?outdoor16:
#endif
    outdoor[scene_background];
  ff3_party_copy(195,bg,terrain_source,256);ff3_native_service();
  ff3_party_copy(195,bg+256,text_staging,8);ff3_party_palette(1,2,1,text_staging);
 }else
#endif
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

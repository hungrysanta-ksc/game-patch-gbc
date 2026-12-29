#ifdef FF3_SCENE_LAYOUT
#pragma bank 116
#endif
#include <gb/cgb.h>
#include <string.h>
#include "battle-resident-bg.h"
#include "resident-bg-assets.h"
#ifdef FF3_WORLD
#define RESERVE_ENTRY
#include "world-extra.h"
/* B909 reveal and B936 reinforcement can coexist on one cartridge. */
#define RISING_DATA
#include "rising-plane.h"
#ifdef RISING_PLANE
#include "battle-entry-tail.h"
extern Ff3EntryTail status_tail;
extern uint8_t status_stage;
#endif
#endif
#include "text-vblank.h"
#include "memory.h"
#include "platform.h"
#include "battle-workspace.h"
#ifdef FF3_SCENE_LAYOUT
#include "battle-death-video.h"
#include "battle-live-stone.h"
#endif
#ifdef FF3_EFFECTS
#include "battle-effect-freeze.h"
uint8_t resident_effect_clone_valid;
#endif
void ff3_native_service(void) NONBANKED;
void ff3_party_copy(uint8_t bank,const void*src,void*dst,uint16_t n) NONBANKED;
void ff3_party_palette(uint8_t bg,uint8_t first,uint8_t count,const uint8_t*data) NONBANKED;
volatile uint8_t resident_scroll,resident_page,resident_error;
volatile uint16_t resident_map_bytes,resident_map_updates;
volatile uint16_t resident_max_fill,resident_max_transfer,resident_max_service;
static uint16_t service_ticks;
static uint8_t measuring;
static void service(void){uint16_t begin=ff3_clock_now();ff3_native_service();if(measuring)service_ticks+=ff3_clock_now()-begin;}
#ifndef FF3_PAIRED
Ff3Profile resident_profile;
#endif
static uint8_t cached[2];
uint8_t resident_fixed;
Ff3BattleWorkspace __at(0xd200) battle_workspace;
#define resident_map battle_workspace.map
static void transfer(uint8_t bank,uint16_t address,const uint8_t*src,uint16_t n){uint16_t offset=0,size;
 while(offset<n){size=n-offset;if(size>256)size=256;memcpy(text_staging,src+offset,size);ff3_text_copy(bank,address+offset,text_staging,size);offset+=size;service();}
}
void ff3_resident_load(Ff3Profile profile) FF3_RESIDENT_BANKED {uint8_t saved=CURRENT_BANK,bank;const ResidentBgAsset*a;
 if(profile>=RESIDENT_PROFILES){resident_error=1;return;}
#ifdef FF3_PAIRED
 ff3_pool_select(profile);a=FF3_CURRENT_BG;
#else
 resident_profile=profile;a=resident_bg_assets+profile;
#endif
#ifdef FF3_EFFECTS
 resident_effect_clone_valid=0;ff3_effect_cache_reset();
#endif
#ifndef FF3_PAIRED
 memset((void*)0xd4c0,0xa6,16);
#endif
 if(a->count>16||a->bytes>4096){resident_error=2;return;}
 memset(text_staging,0,256);ff3_party_palette(1,0,4,text_staging);
 for(bank=0;bank<2;bank++)ff3_text_clear_map(bank);
#ifdef FF3_PAIRED
 ff3_pool_upload(0x8000,a->bytes);
#else
 ff3_text_rom_copy(1,0x8000,a->bank,a->patterns,a->bytes);
#endif
 ff3_party_copy(a->bank,a->palette,text_staging,32);
 // Four original BG palettes also supply the separate color-residual OBJ.
 ff3_party_palette(1,0,4,text_staging);ff3_party_palette(0,4,4,text_staging);
#ifdef FF3_ROUTE
 {extern uint8_t encounter_counts[4];extern volatile uint16_t scene_formation;
  if(scene_formation==64||scene_formation==66||scene_formation==340||scene_formation==7||scene_formation==8||scene_formation==10){ff3_party_copy(a->bank,a->palette+32,text_staging,32);ff3_party_palette(1,4,4,text_staging);}
  else if(scene_formation==6||(scene_formation==335&&encounter_counts[0]==2)||scene_formation==256||scene_formation==270||scene_formation==313||(scene_formation>=46&&scene_formation<=48)){
   ff3_party_copy(a->bank,a->palette+32,text_staging,24);ff3_party_palette(1,4,3,text_staging);
  }
 }
#endif
 cached[0]=cached[1]=255;resident_page=0;resident_fixed=0;
#ifdef FF3_SCENE_LAYOUT
 ff3_death_video_reset();
#endif
}
void ff3_resident_fix(void) NONBANKED {resident_fixed=1;cached[0]=cached[1]=255;}
#ifdef FF3_SCENE_LAYOUT
void ff3_resident_retain(void) FF3_RESIDENT_BANKED {resident_fixed=1;cached[resident_page]=0;cached[resident_page^1]=255;}
#endif
#ifdef FF3_EFFECTS
#if defined(FF3_STONE) || defined(FF3_BOSS)
#error Mutable enemy patterns require a new effect resource ownership contract
#endif
/* The effects build reserves tiles 0..127 for immutable resident graphics.
 * Terrain begins at/above 128; boss/stone writers are excluded by the build.
 * Magic borrows this prefix only while the signed clone is visible, and must
 * restore it before releasing ownership. Use the canonical ROM, not a second
 * VRAM->WRAM archive of the same data. Original B589/B175 keep BG resident. */
uint8_t ff3_resident_effect_copy(uint16_t address,uint16_t count) FF3_RESIDENT_BANKED {
 const ResidentBgAsset*a=FF3_CURRENT_BG;
 if(!resident_fixed||(address!=0x8000&&address!=0x9000)||!count||(count&15)||count>2048||a->bytes<2048)return 0;
 /* Keep the signed bank-1 clone until scene reload or a transfer overlaps
  * it. The unsigned borrowed prefix still restores on every release. */
 if(address==0x9000&&count==2048&&resident_effect_clone_valid)return 1;
#ifdef FF3_PAIRED
 ff3_pool_upload(address,count);
#else
 ff3_text_rom_copy(1,address,a->bank,a->patterns,count);
#endif
 if(address==0x9000&&count==2048)resident_effect_clone_valid=1;return 1;
}
#endif
#ifdef FF3_STONE
void ff3_terrain_base_cell(uint8_t x,uint8_t y,uint8_t*out) NONBANKED;
void ff3_terrain_base_row(uint8_t page,uint8_t row,uint8_t*out) NONBANKED;
void ff3_resident_base_pattern(uint8_t tile,uint8_t*out) NONBANKED {uint8_t saved=CURRENT_BANK;const ResidentBgAsset*a=FF3_CURRENT_BG;
 SWITCH_ROM(a->bank);memcpy(out,a->patterns+(uint16_t)tile*16,16);SWITCH_ROM(saved);
}
void ff3_resident_base_cell(uint8_t x,uint8_t y,uint8_t*out) NONBANKED {uint8_t saved=CURRENT_BANK,t;uint16_t at;const ResidentBgAsset*a=FF3_CURRENT_BG;
 if(y<2){ff3_terrain_base_cell(x,y,out);return;}memset(out,0,17);out[16]=8;if(y>=13)return;
 at=(uint16_t)(y-2)*56+x;SWITCH_ROM(a->bank);t=a->maps[at];out[16]=a->maps[616+at];memcpy(out,a->patterns+(uint16_t)t*16,16);SWITCH_ROM(saved);
}
void ff3_resident_base_row(uint8_t page,uint8_t row,uint8_t*out) NONBANKED {uint8_t saved=CURRENT_BANK;uint16_t at;const ResidentBgAsset*a=FF3_CURRENT_BG;
 if(row<2){ff3_terrain_base_row(page,row,out);return;}memset(out,0,64);if(row>=13)return;
 at=(uint16_t)(row-2)*56;SWITCH_ROM(a->bank);memcpy(out,a->maps+at,32);memcpy(out+32,a->maps+616+at,32);SWITCH_ROM(saved);
}
#endif
#ifdef RISING_PLANE
/* B909 shifts a 64-byte CHR chunk eight times. The field and battle
 * overlays share D200, and this function completes before map refill.
 * Reserve 32 terrain tiles immediately after the completed enemy and hit
 * patterns. Shifting CHR starts at max(160,resident + 32), including
 * tile 170 on the larger summit plane. BEC9 shares the chunk order. */
#ifdef FF3_PAIRED
#include "summit-planes.h"
#include "guardian-planes.h"
void ff3_weapon0_map(uint8_t back,uint8_t chunk,uint8_t fading,uint8_t graphic) BANKED;
void ff3_weapon1_map(uint8_t back,uint8_t chunk,uint8_t fading,uint8_t graphic) BANKED;
void ff3_scylla_rows(uint8_t back,uint8_t n,const uint8_t *r) BANKED;
void ff3_scylla_map(uint8_t back,uint8_t chunk,uint8_t fading,uint8_t graphic) BANKED;
void ff3_odin_rows(uint8_t back,uint8_t n,const uint8_t *r) BANKED;
void ff3_odin_map(uint8_t back,uint8_t chunk,uint8_t fading,uint8_t graphic) BANKED;
void ff3_garuda_rows(uint8_t back,uint8_t n,const uint8_t *r) BANKED;
void ff3_kraken_rows(uint8_t back,uint8_t n,const uint8_t *r) BANKED;
void ff3_dragon_rows(uint8_t back,uint8_t n,const uint8_t *r) BANKED;
void ff3_garuda_map(uint8_t back,uint8_t chunk,uint8_t fading,uint8_t graphic) BANKED;
void ff3_dragon_map(uint8_t back,uint8_t chunk,uint8_t fading,uint8_t graphic) BANKED;
#endif
static void rise(const Ff3EntryTail*s,uint8_t fading){
 uint8_t back=s->motion.battle_type==0x88,*raw=resident_map+640;
 const uint16_t *index=back?rise_index1:rise_index0;
 const uint8_t *code=back?rise_code1:rise_code0,*luts=back?rise_luts1:rise_luts0;
 const uint8_t *r,*lut;
 uint8_t n,k,lo,hi,tag,*dst,slot,count,page;
 uint16_t size,at,base;
 uint8_t bank=195;
 const uint8_t *source=rise_raw,*colors=rise_pal,*tail=back?fall_code1:fall_code0;
#ifdef FF3_PAIRED
 /* B909 and BEA4 consume different selectors per facing. Only the
  * raw NES CHR and the map update lists use the common bank 254. */
 if((s->graphic&31)==21&&s->chunk<9){
  bank=149;source=guardian_raw0;colors=guardian0_pal;
  index=back?guardian1_index:guardian0_index;code=back?guardian1_rise:guardian0_rise;
  tail=back?guardian1_fall:guardian0_fall;
 }else if((s->graphic&31)==4&&s->chunk<13){
  bank=149;source=guardian_raw1;colors=guardian1_pal;
  index=back?guardian3_index:guardian2_index;code=back?guardian3_rise:guardian2_rise;
  tail=back?guardian3_fall:guardian2_fall;
 }else if((s->graphic&31)==7&&s->chunk<28){
  bank=250+back;source=summit_raw0;colors=summit0_pal;
  index=back?summit1_index:summit0_index;code=back?summit1_rise:summit0_rise;
  tail=back?summit1_fall:summit0_fall;
 }else if((s->graphic&31)==8&&s->chunk<36){
  extern volatile uint16_t scene_formation;
  bank=252+back;source=summit_raw1;colors=scene_formation==376?final_cloud_pal:summit1_pal;
  index=back?summit3_index:summit2_index;code=back?summit3_rise:summit2_rise;
  tail=back?summit3_fall:summit2_fall;
 }else if((s->graphic&31)==18&&s->chunk<20){
  bank=205;source=dragon_rise_raw;colors=dragon_pal;
  index=back?dragon_index1:dragon_index0;code=back?dragon_rise_code1:dragon_rise_code0;
  tail=back?dragon_fall_code1:dragon_fall_code0;
 }else if((s->graphic&31)==20&&s->chunk<9){
  bank=218;source=wind_rise_raw;colors=wind_pal;
  index=back?wind_index1:wind_index0;code=back?wind_rise_code1:wind_rise_code0;
  tail=back?wind_fall_code1:wind_fall_code0;
 }else if((s->graphic&31)==2&&s->chunk<20){
  bank=back?2:1;source=garuda_rise_raw;colors=garuda_pal;
  index=back?garuda_index1:garuda_index0;code=back?garuda_rise_code1:garuda_rise_code0;
  tail=back?garuda_fall_code1:garuda_fall_code0;
 }else if((s->graphic&31)==15&&s->chunk<6){
  bank=5;source=weapon0_rise_raw;colors=weapon0_pal;
  index=back?weapon0_index1:weapon0_index0;code=back?weapon0_rise_code1:weapon0_rise_code0;
  tail=back?weapon0_fall_code1:weapon0_fall_code0;
 }else if((s->graphic&31)==17&&s->chunk<9){
  bank=54;source=weapon1_rise_raw;colors=weapon1_pal;
  index=back?weapon1_index1:weapon1_index0;code=back?weapon1_rise_code1:weapon1_rise_code0;
  tail=back?weapon1_fall_code1:weapon1_fall_code0;
 }else if((s->graphic&31)==3&&s->chunk<18){
  bank=231;source=scylla_rise_raw;colors=scylla_pal;
  index=back?scylla_index1:scylla_index0;code=back?scylla_rise_code1:scylla_rise_code0;
  tail=back?scylla_fall_code1:scylla_fall_code0;
 }else if((s->graphic&31)==22&&s->chunk<14){
  bank=45;source=odin_rise_raw;colors=odin_pal;
  index=back?odin_index1:odin_index0;code=back?odin_rise_code1:odin_rise_code0;
  tail=back?odin_fall_code1:odin_fall_code0;
 }else if((s->graphic&31)==11&&s->chunk<14){
  bank=back?203:226;source=goldor_rise_raw;colors=goldor_pal;
  index=back?goldor_index1:goldor_index0;code=back?goldor_rise_code1:goldor_rise_code0;
  tail=back?goldor_fall_code1:goldor_fall_code0;
 }else if((s->graphic&31)==19&&s->chunk<9){
  bank=220;source=kraken_rise_raw;colors=kraken_pal;
  index=back?kraken_index1:kraken_index0;code=back?kraken_rise_code1:kraken_rise_code0;
  tail=back?kraken_fall_code1:kraken_fall_code0;
 }else if((s->graphic&31)==16&&s->chunk<9){
  bank=220;source=gutsco_rise_raw;colors=gutsco_pal;
  index=back?gutsco_index1:gutsco_index0;code=back?gutsco_rise_code1:gutsco_rise_code0;
  tail=back?gutsco_fall_code1:gutsco_fall_code0;
 }else if(!(s->graphic&31)&&s->chunk<16){
  bank=28;source=medusa_rise_raw;colors=medusa_pal;
  index=back?medusa_index1:medusa_index0;code=back?medusa_rise_code1:medusa_rise_code0;
  tail=back?medusa_fall_code1:medusa_fall_code0;
 }else if((s->graphic&31)==12&&s->chunk<6){
  bank=34;source=rat_rise_raw;colors=rat_pal;
  index=back?rat_index1:rat_index0;code=back?rat_rise_code1:rat_rise_code0;
  tail=back?rat_fall_code1:rat_fall_code0;
 }else if((s->graphic&31)==13&&s->chunk<6){
  bank=34;source=djinn_rise_raw;colors=djinn_pal;
  index=back?djinn_index1:djinn_index0;code=back?djinn_rise_code1:djinn_rise_code0;
  tail=back?djinn_fall_code1:djinn_fall_code0;
 }else
#endif
 if(s->chunk>=20||(s->graphic&31)!=1){resident_error=7;return;}
 at=index[s->chunk];size=index[s->chunk+1]-at;
 if(size){
  if(size>640){resident_error=7;return;}
  ff3_party_copy(bank,code+at,resident_map,size);
  ff3_party_copy(bank>=250?254:bank==203?226:bank==2?1:bank,source+(uint16_t)s->chunk*64,text_staging,64);
  if(s->shift==8)memset(raw,0,64);
  else if(!ff3_entry_tail_bytes(s,text_staging,raw)){resident_error=7;return;}
  service();slot=resident_map[0];count=resident_map[1];n=resident_map[2];
  if(fading){
   /* Border cells also hold bits from the next, still intact block. */
   uint16_t u[2],len;
   ff3_party_copy(bank,tail+2*s->chunk,(uint8_t*)u,4);
   len=u[1]-u[0];if(len>640-size||(len&1)){resident_error=7;return;}
   memset(text_staging,0,(uint16_t)count*16);
   if(len){
    ff3_party_copy(bank,tail+u[0],resident_map+size,len);r=resident_map+size;
    while(len){text_staging[r[0]]=r[1];r+=2;len-=2;}
   }
   service();
  }
  size=(uint16_t)count*16;
  if(!fading)memcpy(text_staging,resident_map+3,size);
  r=resident_map+3+size;
#ifdef FF3_PAIRED
  if(bank==149)ff3_guardian_rows(back,n,r);else
  if(bank==250)ff3_summit0_rows(back,n,r);else
  if(bank==251)ff3_summit1_rows(back,n,r);else
  if(bank==252)ff3_summit2_rows(back,n,r);else
  if(bank==253)ff3_summit3_rows(back,n,r);else
  if(bank==231||bank==54)ff3_scylla_rows(back,n,r);else
  if(bank==45)ff3_odin_rows(back,n,r);else
  if(bank<=2)ff3_garuda_rows(back,n,r);else if((s->graphic&31)==19)ff3_kraken_rows(back,n,r);else if(bank==205)ff3_dragon_rows(back,n,r);else
#endif
  while(n--){
   dst=text_staging+*r++;k=*r++;tag=*r++;lut=luts+((uint16_t)(tag&127)<<8);
   lo=lut[raw[k]];hi=lut[raw[k+8]];
   dst[0]|=lo;dst[1]|=hi|((tag&128)?lo:0);
   if(!(n&15))service();
  }
  ff3_text_copy(1,0x8000u+(uint16_t)slot*16,text_staging,size);
 }
 /* The BG map only changes on the first shift of a new chunk.
  * Build the inactive page from the source-cell updates. */
 if(s->shift!=(fading?1:7))return;
 if(!s->chunk){memcpy(text_staging,colors,8);ff3_party_palette(1,4,1,text_staging);}
#ifndef FF3_PAIRED
 r=back?rise_updates1:rise_updates0;
#endif
 if(fading){
#ifdef FF3_PAIRED
  ff3_pool_map(resident_map,0);
#else
  const ResidentBgAsset*a=FF3_CURRENT_BG;
  for(k=0;k<11;k++){
   at=(uint16_t)k*56;dst=resident_map+(uint16_t)k*32;
   ff3_party_copy(a->bank,a->maps+at,dst,32);
   ff3_party_copy(a->bank,a->maps+616+at,dst+352,32);
   service();
  }
#endif
 }else{memset(resident_map,0,352);memset(resident_map+352,8,352);}
#ifdef FF3_PAIRED
 if(bank==149)ff3_guardian_map(back,s->chunk,fading,s->graphic&31);else
 if(bank>=250)ff3_summit_map(back,s->chunk,fading,s->graphic&31);else
 if(bank==5||bank==195)ff3_weapon0_map(back,s->chunk,fading,s->graphic&31);else
 if(bank==54)ff3_weapon1_map(back,s->chunk,fading,s->graphic&31);else
 if(bank==231)ff3_scylla_map(back,s->chunk,fading,s->graphic&31);else
 if(bank==45)ff3_odin_map(back,s->chunk,fading,s->graphic&31);else
 if(bank<=2)ff3_garuda_map(back,s->chunk,fading,s->graphic&31);else
 ff3_dragon_map(back,s->chunk,fading,s->graphic&31);
#else
 for(k=0;k<=s->chunk;k++){
  for(n=*r++;n;n--){
   at=r[0]+(uint16_t)r[1]*32;
   if(fading&&r[2]<160){resident_map[at]=0;resident_map[352+at]=8;}
   else{resident_map[at]=r[2];resident_map[352+at]=8+r[3];}
   r+=4;
  }
  service();
 }
#endif
 page=resident_page^1;base=page?0x9c40:0x9840;
 transfer(0,base,resident_map,352);transfer(1,base,resident_map+352,352);
 cached[0]=cached[1]=255;resident_page=page;resident_scroll=0;
 resident_map_bytes+=704;resident_map_updates++;
}
/* The entry interpreter has finished. Borrow only its CHR descriptor,
 * keeping the status and job records live across the event battle. */
uint8_t ff3_resident_fall(uint8_t block,uint8_t picture) BANKED {
 uint8_t phase=status_tail.phase,chunk=status_tail.chunk,shift=status_tail.shift;
 status_tail.phase=FF3_TAIL_BOSS;status_tail.chunk=block;status_tail.shift=(picture&7)+1;
 rise(&status_tail,1);
 status_tail.phase=phase;status_tail.chunk=chunk;status_tail.shift=shift;
 return !resident_error;
}
#endif
static uint8_t contains(uint8_t origin,uint8_t coarse){uint8_t delta;if(origin>=56)return 0;delta=coarse+56-origin;if(delta>=56)delta-=56;return delta<12;}
void ff3_resident_prepare(const Ff3EntryDisplay*s,uint8_t page,uint8_t*oam) FF3_RESIDENT_BANKED {
 uint8_t saved=CURRENT_BANK,y,i,world,n=24,coarse,hidden=s->ticket==0,origin,delta,count;uint16_t scroll,base,from,to,x,begin,elapsed;const ResidentBgAsset*a=FF3_CURRENT_BG;const uint8_t*r;
#ifdef RISING_PLANE
 {extern volatile uint16_t scene_formation;
  if(FF3_RISING_BATTLE(scene_formation)){
   if(!resident_fixed){memset(oam+96,0,64);resident_scroll=0;return;}
   if(status_stage==1&&status_tail.phase==FF3_TAIL_BOSS){
    memset(oam+96,0,64);rise(&status_tail,0);return;
   }
  }
 }
#endif
#ifdef FF3_PAIRED
 extern volatile uint16_t scene_formation;
#endif
 extern volatile uint8_t scene_mode;
#ifdef RESERVE_PLANES
 {extern volatile uint16_t scene_formation;
  extern uint8_t encounter_counts[4];
  if(!resident_fixed&&(scene_formation==327||scene_formation==340))
   a=reserve_entry+(scene_formation==340?2*encounter_counts[0]:0)+(s->battle_type==0x88);
 }
#endif
 if((s->enemy_scroll&15)||page>1){resident_error=3;return;}
 scroll=(uint16_t)(s->enemy_scroll>>4)*14+((s->enemy_table&1)?224:0);if(scroll>=448)scroll-=448;
 coarse=scroll>>3;
#ifdef FF3_SCENE_LAYOUT
 if(resident_fixed&&(resident_dead||stone_live||FF3_DIVIDES(scene_formation) && scene_mode==3)){
  if(scroll){resident_error=5;return;}
  /* A settled logical origin can still point inside the previous 56-tile
   * ring. The new plane is published at zero with the next OAM page. */
  resident_scroll=0;
  if(cached[page]!=0){if(!ff3_enemy_build(page,0,0,0)){resident_error=6;return;}cached[page]=0;resident_map_bytes+=704;resident_map_updates++;}
  ff3_enemy_saved(page,oam+96);resident_page=page;resident_scroll=0;return;
 }
#endif
 memset(oam+96,0,64);
 if(!hidden){ff3_party_copy(a->bank,a->objects,text_staging,(uint16_t)a->count*5);r=text_staging;
  for(i=0;i<a->count;i++,r+=5){x=(uint16_t)r[0]|((uint16_t)r[1]<<8);x=x+448-scroll;if(x>=448)x-=448;
   if(x>=160&&x<=440)continue;if(n>=40){resident_error=4;break;}
   oam[n*4]=r[2]+16;oam[n*4+1]=(uint8_t)(x>440?x-440:x+8);oam[n*4+2]=r[3];oam[n*4+3]=r[4];n++;
  }
 }
 // Keep a 32-column neighborhood resident. The 21 visible columns may move
 // through it without any map upload. OAM and BG pages have separate owners.
 if(resident_fixed){if(scroll){resident_error=5;return;}if(cached[page]==0){resident_page=page;resident_scroll=0;return;}origin=0;}
 else {page=resident_page;
 if(hidden){resident_scroll=0;if(cached[page]==254)return;page^=1;origin=254;}
 else {
  if(contains(cached[page],coarse)||contains(cached[page^1],coarse)){
   if(!contains(cached[page],coarse))page^=1;
   delta=coarse+56-cached[page];if(delta>=56)delta-=56;
   resident_scroll=(delta<<3)|(scroll&7);resident_page=page;return;
  }
  page^=1;origin=coarse;
  if(s->battle_type!=0x88){origin=coarse+45;if(origin>=56)origin-=56;}
 }}
 begin=ff3_clock_now();service_ticks=0;measuring=1;memset(resident_map,0,704);
 if(!hidden)for(y=0;y<11;y++){
#ifdef FF3_PAIRED
  if(a==FF3_CURRENT_BG&&resident_profile>=4){
   ff3_pool_row(y,origin,resident_map+32u*y);service();continue;
  }
#endif
  world=origin;from=(uint16_t)y*56;to=(uint16_t)y*32;count=56-world;if(count>32)count=32;
  ff3_party_copy(a->bank,a->maps+from+world,resident_map+to,count);ff3_party_copy(a->bank,a->maps+616+from+world,resident_map+352+to,count);
  if(count<32){ff3_party_copy(a->bank,a->maps+from,resident_map+to+count,32-count);ff3_party_copy(a->bank,a->maps+616+from,resident_map+352+to+count,32-count);}
  service();
 }
 elapsed=ff3_clock_now()-begin;if(elapsed>resident_max_fill)resident_max_fill=elapsed;begin=ff3_clock_now();
 base=page?0x9c40:0x9840;transfer(0,base,resident_map,352);transfer(1,base,resident_map+352,352);
 elapsed=ff3_clock_now()-begin;if(elapsed>resident_max_transfer)resident_max_transfer=elapsed;
 measuring=0;if(service_ticks>resident_max_service)resident_max_service=service_ticks;
 cached[page]=origin;resident_page=page;
 if(!hidden){delta=coarse+56-origin;if(delta>=56)delta-=56;resident_scroll=(delta<<3)|(scroll&7);}
 resident_map_bytes+=704;resident_map_updates++;
}

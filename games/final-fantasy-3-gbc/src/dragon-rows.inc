/* Same B909/BEA4 spatial decoder as the other bosses. Keep the
 * selectors in the active bank throughout the row loop. */
#include <gb/gb.h>
#include "text-vblank.h"
#include "battle-workspace.h"
void ff3_native_service(void) NONBANKED;
#define resident_map battle_workspace.map
#if !defined(GARUDA_ROWS) && !defined(WEAPON_MAP) && !defined(SUMMIT_MAP)
#ifdef SCYLLA_ROWS
#define ff3_dragon_rows ff3_scylla_rows
#define ff3_dragon_map ff3_scylla_map
#define dragon_luts1 scylla_luts1
#define dragon_luts0 scylla_luts0
#elif defined(ODIN_ROWS)
#define ff3_dragon_rows ff3_odin_rows
#define ff3_dragon_map ff3_odin_map
#define dragon_luts1 odin_luts1
#define dragon_luts0 odin_luts0
#elif defined(GARUDA_LUTS)
#define ff3_dragon_rows ff3_garuda_rows
#define dragon_luts1 garuda_luts1
#define dragon_luts0 garuda_luts0
#elif defined(KRAKEN_ROWS)
#define ff3_dragon_rows ff3_kraken_rows
#define dragon_luts1 kraken_luts1
#define dragon_luts0 kraken_luts0
#endif
void ff3_dragon_rows(uint8_t back,uint8_t n,const uint8_t *r) BANKED {
 const uint8_t *luts=back?dragon_luts1:dragon_luts0,*lut,*raw=resident_map+640;
 uint8_t k,lo,hi,tag,*dst;
  while(n--){
   dst=text_staging+*r++;k=*r++;tag=*r++;lut=luts+((uint16_t)(tag&127)<<8);
   lo=lut[raw[k]];hi=lut[raw[k+8]];
   dst[0]|=lo;dst[1]|=hi|((tag&128)?lo:0);
   if(!(n&15))ff3_native_service();
  }

}
#elif defined(GARUDA_ROWS)
#define ff3_dragon_map ff3_garuda_map
#endif
#if !defined(KRAKEN_ROWS) && !defined(GARUDA_LUTS) && !defined(SUMMIT_ROWS)
void ff3_dragon_map(uint8_t back,uint8_t chunk,uint8_t fading,uint8_t graphic) BANKED {
 const uint8_t *r;
#ifdef GUARDIAN_MAP
 r=graphic==21?(back?guardian_updates1:guardian_updates0):(back?guardian_updates3:guardian_updates2);
#elif defined(SUMMIT_MAP)
 r=graphic==7?(back?summit_updates1:summit_updates0):(back?summit_updates3:summit_updates2);
#elif defined(WEAPON_MAP)
#if WEAPON_MAP == 1
 /* Salamander shares this map reader with the first guardian. */
 if(graphic==1)r=back?rise_updates1:rise_updates0;else
#else
 (void)graphic;
#endif
 r=back?weapon_updates1:weapon_updates0;
#elif defined(SCYLLA_ROWS)
 (void)graphic;r=back?scylla_updates1:scylla_updates0;
#elif defined(ODIN_ROWS)
 (void)graphic;r=back?odin_updates1:odin_updates0;
#elif defined(GARUDA_ROWS)
 (void)graphic;r=back?garuda_updates1:garuda_updates0;
#else
 switch(graphic){
 case 0:r=back?medusa_updates1:medusa_updates0;break;
 case 11:r=back?goldor_updates1:goldor_updates0;break;
 case 12:r=back?rat_updates1:rat_updates0;break;
 case 13:r=back?djinn_updates1:djinn_updates0;break;
 case 19:r=back?kraken_updates1:kraken_updates0;break;
 case 16:r=back?gutsco_updates1:gutsco_updates0;break;
 case 20:r=back?wind_updates1:wind_updates0;break;
 default:r=back?dragon_updates1:dragon_updates0;break;
 }
#endif
 uint8_t k,n;
 uint16_t at;
 for(k=0;k<=chunk;k++){
  for(n=*r++;n;n--){
   at=r[0]+(uint16_t)r[1]*32;
   if(fading&&r[2]<160){resident_map[at]=0;resident_map[352+at]=8;}
   else{resident_map[at]=r[2];resident_map[352+at]=8+r[3];}
   r+=4;
  }
  ff3_native_service();
 }

}
#endif

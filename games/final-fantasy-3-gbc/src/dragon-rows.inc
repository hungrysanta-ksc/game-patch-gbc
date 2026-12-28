/* Same B909/BEA4 spatial decoder as the other bosses. Keep the
 * selectors in the active bank throughout the row loop. */
#include <gb/gb.h>
#include "text-vblank.h"
#include "battle-workspace.h"
void ff3_native_service(void) NONBANKED;
#define resident_map battle_workspace.map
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
void ff3_dragon_map(uint8_t back,uint8_t chunk,uint8_t fading,uint8_t medusa) BANKED {
 const uint8_t *r=medusa?(back?medusa_updates1:medusa_updates0):(back?dragon_updates1:dragon_updates0);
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

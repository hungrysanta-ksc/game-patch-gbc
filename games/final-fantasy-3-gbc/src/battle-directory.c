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
volatile Ff3Profile party_profile;
Ff3Profile resident_profile;
ResidentBgAsset ff3_current_bg;
HitFlashAsset ff3_current_hit;
void ff3_party_copy(uint8_t bank,const void*source,void*dest,uint16_t n) NONBANKED;
void ff3_pool_select(uint16_t profile) BANKED {
 if(profile>=RESIDENT_PROFILES){resident_error=1;return;}
 resident_profile=profile;
 memcpy(&ff3_current_bg,resident_bg_assets+profile,sizeof(ResidentBgAsset));
 /* B93A rebinds the view. Never switch banks per tile or per hit. */
 ff3_party_copy(214,hit_flash_assets+profile,(uint8_t*)&ff3_current_hit,sizeof(HitFlashAsset));
}

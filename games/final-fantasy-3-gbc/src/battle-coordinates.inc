/* 32/9A69 and 33/AD2B consume physical slots. The directory and rows
 * reside together. Keep the one BANKED call and the existing 2-byte
 * or 16-byte result buffer even when a second hand page is required. */
#include <string.h>
#include "battle-profile.h"
extern const uint8_t live_menu_anchors[],live_menu_anchors_offsets[];
static uint16_t xy_offset(const uint8_t *index,uint16_t row){
 const uint8_t *p=index+row*2u;
 return p[0]|((uint16_t)p[1]<<8);
}
void ff3_hand_xy(Ff3Profile profile,uint8_t id,uint8_t *xy) FF3_XY_BANKED {
 /* Row zero is the party's two 4-slot rows. Enemy rows start at
  * profile 4, after the four standalone test profiles. */
 uint16_t offset=id<8?xy_offset(live_menu_anchors_offsets,profile-3)+(id<<1):
  ((profile&1)<<3)+((id-8)<<1);
 xy[0]=live_menu_anchors[offset];xy[1]=live_menu_anchors[offset+1];
}
void ff3_number_xy(Ff3Profile profile,uint8_t *xy) FF3_XY_BANKED {
 memcpy(xy,effect_anchors+xy_offset(effect_anchors_offsets,profile),16);
}

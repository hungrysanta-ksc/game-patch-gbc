#ifndef FF3_RESIDENT_BG_H
#define FF3_RESIDENT_BG_H
#include <gb/gb.h>
#include "battle-entry.h"
#include "battle-profile.h"
#ifdef FF3_SCENE_LAYOUT
#define FF3_RESIDENT_BANKED BANKED
#else
#define FF3_RESIDENT_BANKED NONBANKED
#endif
extern volatile uint8_t resident_scroll,resident_page,resident_error;
/* Spatial view only. B93A can replace a caller's graphics without
 * changing the encounter, party, terrain, or target-slot numbering. */
extern uint8_t resident_fixed;
extern Ff3Profile resident_profile;
#ifdef FF3_PAIRED
void ff3_pool_select(uint16_t profile) BANKED;
void ff3_pool_objects(uint8_t slot,uint8_t *dst) BANKED;
void ff3_pool_tile(uint8_t id,uint8_t*out) BANKED;
void ff3_pool_upload(uint16_t address,uint16_t count) BANKED;
void ff3_pool_row(uint8_t y,uint8_t origin,uint8_t*out) BANKED;
void ff3_pool_map(uint8_t*dst,uint8_t flash) BANKED;
#else
#define FF3_CURRENT_BG (resident_bg_assets+resident_profile)
#define FF3_CURRENT_HIT (hit_flash_assets+resident_profile)
#endif
extern volatile uint16_t resident_map_bytes,resident_map_updates;
void ff3_resident_load(Ff3Profile profile) FF3_RESIDENT_BANKED;
#ifdef FF3_SCENE_LAYOUT
void ff3_resident_retain(void) FF3_RESIDENT_BANKED;
#endif
#ifdef FF3_EFFECTS
extern uint8_t resident_effect_clone_valid;
uint8_t ff3_resident_effect_copy(uint16_t address,uint16_t count) FF3_RESIDENT_BANKED;
#endif
void ff3_resident_prepare(const Ff3EntryDisplay*s,uint8_t page,uint8_t*oam) FF3_RESIDENT_BANKED;
#endif

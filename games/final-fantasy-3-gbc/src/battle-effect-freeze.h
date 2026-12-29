#ifndef FF3_EFFECT_FREEZE_H
#define FF3_EFFECT_FREEZE_H
#include <gb/gb.h>
extern uint8_t effect_signed,effect_freeze_error;
/* Ordinary magic preserves terrain-overlapping heads as original OBJ. */
extern uint8_t effect_keep_head,effect_retained;
/* BB61 has up to 30 tall objects. Reuse AD2B's safe foot cells in
 * the signed BG, retaining mixed rows without its numeral OAM lease. */
#define FF3_FREEZE_BLIZZARD 3
/* 4..7 reserve a party palette. A residual-free plane can instead
 * pair every column of the horizontal B5B8 pose. */
#define FF3_FREEZE_PRONE 8
/* 10..12 encode the only party color allowed to move to BG.
 * All other actors remain in their original object palettes. */
#define FF3_FREEZE_SINGLE 10
/* Scene teardown invalidates this only after effect_signed has been released. */
extern uint8_t effect_freeze_cache_valid;
uint8_t ff3_effect_freeze(void) BANKED;
uint8_t ff3_effect_release(uint8_t pairs) BANKED;
void ff3_effect_read(uint8_t bank,uint16_t address,uint8_t*out,uint16_t count) BANKED;
void ff3_effect_cache_reset(void) BANKED;
#endif

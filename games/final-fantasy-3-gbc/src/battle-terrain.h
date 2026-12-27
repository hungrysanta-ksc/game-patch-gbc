#ifndef FF3_BATTLE_TERRAIN_H
#define FF3_BATTLE_TERRAIN_H
#include "battle-entry.h"
#include "battle-profile.h"
/* Maze 54 uses eight distinct CHR projections per row. D500..D5FF
 * is free until the animation source at D600 in the world build. */
#ifdef FF3_WORLD
#define TERRAIN_TILES 16
#else
#define TERRAIN_TILES 10
#endif
extern volatile uint8_t terrain_fault,terrain_scroll;
extern uint8_t terrain_dma_mask;
extern volatile uint16_t terrain_max_step;
void ff3_terrain_init(void) NONBANKED;
void ff3_terrain_shutdown(void) NONBANKED;
#ifdef FF3_SCENE_LAYOUT
void ff3_terrain_load(Ff3Profile profile) BANKED;
#else
void ff3_terrain_load(Ff3Profile profile) NONBANKED;
#endif
void ff3_terrain_reset(void) NONBANKED;
void ff3_terrain_step(const Ff3EntryDisplay*s) NONBANKED;
void ff3_terrain_prepare(uint8_t page) NONBANKED;
void ff3_terrain_publish(void) NONBANKED;
#endif

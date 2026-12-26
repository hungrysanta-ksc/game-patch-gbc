#ifndef FF3_BATTLE_VICTORY_H
#define FF3_BATTLE_VICTORY_H
#include "game-state.h"
/* WRAM5 after the item cursor, before the 1600 column cache. */
#define FF3_COMMAND_USES 1584
typedef struct {
 uint8_t status[4],multiplier[4],uses[16],ids[4],counts[4];
 uint8_t xp[3],gil[3],cp,drops[48],length;
 uint8_t stage,actor,message,subject;
 uint16_t value;
} Ff3Victory;
#ifndef STATE_HOST
/* After death/impact release, until the fade takes ownership of these bytes. */
#define FF3_VICTORY ((Ff3Victory*)0xd810)
uint8_t ff3_victory_begin(void) BANKED;
uint8_t ff3_victory_next(void) BANKED;
#endif
#endif

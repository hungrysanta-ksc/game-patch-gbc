#ifndef FF3_BATTLE_TERRAIN_JOB_H
#define FF3_BATTLE_TERRAIN_JOB_H
#include "battle-command-cast.h"
/* AA22 reserves the enemy mask and side in out[0..1]. AA5D resolves
 * terrain again at execution without reading or spending a spell slot. */
uint8_t ff3_terrain_select(Ff3BattleResult*s,FF3BattleRng*rng,uint8_t*out) FF3_STATE_BANKED;
uint8_t ff3_terrain_execute(Ff3BattleResult*s,FF3BattleRng*rng,Ff3Fight*f,Ff3BattleCommand*c,Ff3StatusCast*v,const uint8_t*party) FF3_STATE_BANKED;
#endif

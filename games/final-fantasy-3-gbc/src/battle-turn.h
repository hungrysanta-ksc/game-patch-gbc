#ifndef FF3_BATTLE_TURN_H
#define FF3_BATTLE_TURN_H
#include "battle-result.h"
/* 34/9777 keeps twelve actor IDs plus ONE terminator, not a cleared queue.
 * IDs are party 00..03 / enemies 80..87. Agility is canonical $61xx+18. */
typedef struct {uint8_t order[13],agility[4];} Ff3Turn;
typedef char Ff3TurnSize[(sizeof(Ff3Turn)==17)?1:-1];
/* 34/8081 -> 31/A732. Ordinary physical AI only. Active special scripts
 * and barrier-shift bosses are explicit capability failures before mutation.
 * Disabled enemies do not require a renderer for their hidden special. */
uint8_t ff3_turn_enemies(Ff3BattleResult*s,FF3BattleRng*rng) FF3_STATE_BANKED;
/* 35/A66C: reserve sleep/paralysis or 31/BF17's confused party attack.
 * Does not advance the collector or execute the reserved action. */
uint8_t ff3_turn_auto(Ff3BattleResult*s,FF3BattleRng*rng,uint8_t actor) FF3_STATE_BANKED;
void ff3_turn_order(const Ff3BattleResult*s,FF3BattleRng*rng,Ff3Turn*t) FF3_STATE_BANKED;
#endif

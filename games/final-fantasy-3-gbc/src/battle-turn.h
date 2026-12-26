#ifndef FF3_BATTLE_TURN_H
#define FF3_BATTLE_TURN_H
#include "battle-result.h"
/* B57A deliberately excludes a fresh random draw, not the current element. */
static inline void shift_weakness(FF3BattleRng*rng,uint8_t*r){
 uint8_t first,n;
 ff3_battle_random(rng,1,3,5,&first);
 do{ff3_battle_random(rng,1,3,5,&n);}while(first==n);
 r[18]=128>>n;r[32]=~r[18];
}
/* 34/9777 keeps twelve actor IDs plus ONE terminator, not a cleared queue.
 * IDs are party 00..03 / enemies 80..87. Agility is canonical $61xx+18. */
typedef struct {uint8_t order[13],agility[4];} Ff3Turn;
typedef char Ff3TurnSize[(sizeof(Ff3Turn)==17)?1:-1];
/* 7BE2 counts turns since a completed shift. 78B7 is one shared,
 * one-based script cursor. 7D6B holds four monster IDs, indexed by type. */
typedef struct {uint8_t clock,cursor,ids[4];} Ff3EnemyPlan;
void ff3_turn_entry(Ff3BattleResult*s,FF3BattleRng*rng,Ff3EnemyPlan*p) FF3_STATE_BANKED;
uint8_t ff3_turn_enemies(Ff3BattleResult*s,FF3BattleRng*rng,Ff3EnemyPlan*p) FF3_STATE_BANKED;
/* 35/A66C: reserve sleep/paralysis or 31/BF17's confused party attack.
 * Does not advance the collector or execute the reserved action. */
uint8_t ff3_turn_auto(Ff3BattleResult*s,FF3BattleRng*rng,uint8_t actor) FF3_STATE_BANKED;
void ff3_turn_order(const Ff3BattleResult*s,FF3BattleRng*rng,Ff3Turn*t) FF3_STATE_BANKED;
/* 34/81DD..8212: clear stale action flags/tuples, retaining jumping tuples.
 * 35/BA41..BADB: party then enemy poison; numbers are enemy[16], party[16].
 * Returns the number of active poison targets; no RNG or result/death owner. */
void ff3_turn_begin(Ff3BattleResult*s) FF3_STATE_BANKED;
uint8_t ff3_turn_poison(Ff3BattleResult*s,uint8_t*numbers) FF3_STATE_BANKED;
uint8_t ff3_turn_rows(Ff3BattleResult*s,uint8_t layout) FF3_STATE_BANKED;
#endif

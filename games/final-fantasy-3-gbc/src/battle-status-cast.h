#ifndef FF3_BATTLE_STATUS_CAST_H
#define FF3_BATTLE_STATUS_CAST_H
#include "battle-result.h"
/* Resolved 35/A367,A3BB -> 31/AF77 call boundary. Properties and item hit
 * multiplier come from the original ROM. Inventory reservation/consumption,
 * MP debit, turn selection and presentation remain the surrounding owners.
 * This is NOT an alternate menu or an unconditional status-effect entry. */
typedef struct {
 uint8_t properties[8],spell,item,item_id,item_hits;
 uint8_t mask,hit,message_kind,effect,numbers[32],messages[20],status_message;
} Ff3StatusCast;
typedef char Ff3StatusCastSize[(sizeof(Ff3StatusCast)==69)?1:-1];
/* All selected records share one side. The first selected record controls
 * the original Soft/Heal exception for the WHOLE mask (not each target). */
uint8_t ff3_status_targets(const Ff3BattleResult*s,uint8_t mask,uint8_t enemy,uint8_t id,uint8_t item) FF3_STATE_BANKED;
/* Supports original effects 04..07 including undead Death/Life routing.
 * Returns 0 before mutation/RNG for unsupported or unresolved callers.
 * scratch is caller-owned temporary storage; no persistent/global state. */
uint8_t ff3_status_cast(Ff3BattleResult*s,FF3BattleRng*rng,Ff3Fight*scratch,Ff3StatusCast*c) FF3_STATE_BANKED;
/* Optional canonical party enables Elixir's external maximum-MP reference. */
uint8_t ff3_status_cast_valid(const Ff3BattleResult*s,const Ff3StatusCast*c,const uint8_t*party) FF3_STATE_BANKED;
/* Internal AF77 boundary: caller MUST validate the original nonempty request
 * and replace mask with ff3_status_targets before calling. A filtered empty
 * mask is valid here. Never expose this as an unchecked menu entry point. */
void ff3_status_cast_calculate(Ff3BattleResult*s,FF3BattleRng*rng,Ff3Fight*scratch,Ff3StatusCast*c,const uint8_t*party) FF3_STATE_BANKED;
#endif

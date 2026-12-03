#ifndef FF3_BATTLE_COMMAND_CAST_H
#define FF3_BATTLE_COMMAND_CAST_H
#include "battle-command.h"
#include "battle-status-cast.h"
/* Original selected level is an input, not inferred from the spell's effect
 * properties. Bag is canonical split IDs/quantities, selection reservations
 * must have been restored by the four-character confirmation owner first. */
/* party is four canonical 64-byte character records. Elixir reads their
 * interleaved maximum MP; only battle records receive the restored MP. */
uint8_t ff3_command_cast(Ff3BattleResult*s,FF3BattleRng*rng,Ff3Fight*f,Ff3BattleCommand*command,Ff3StatusCast*cast,uint8_t*bag,uint8_t level,const uint8_t*party) FF3_STATE_BANKED;
/* Restore all selection reservations at 34/8374 before execution. Records
 * retain original +3E equipped / +3F reserved-item ownership. */
uint8_t ff3_command_reservations(Ff3BattleResult*s,uint8_t*bag,uint8_t*running) FF3_STATE_BANKED;
#endif

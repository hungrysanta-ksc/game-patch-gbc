#ifndef FF3_BATTLE_JOB_H
#define FF3_BATTLE_JOB_H
#include "battle-command.h"
/* Called after 9E5F's ordinary death/stone/sleep gates. 0 rejects without
 * mutation, 1 completes calculation, 2 delegates to the physical consumer
 * with the original jump-landing or harp command ID still in the record.
 * No persistent workspace: 78E4..E7 reuse fight.messages[10..13] and
 * 7E93 reuses fight.critical only during the non-physical buildup call. */
uint8_t ff3_job_execute(Ff3BattleResult*s,FF3BattleRng*rng,Ff3Fight*f,Ff3BattleCommand*c,uint8_t*bag) FF3_STATE_BANKED;
#endif

#ifndef FF3_BATTLE_COLLECTION_H
#define FF3_BATTLE_COLLECTION_H
#include "battle-party.h"
#include "battle-result.h"
#define FF3_COLLECTION_CONFIRMED 5
/* Existing collector projection; authoritative records and bag stay external.
 * 0 begin, 1 re-enter, 2 previous, 3 pick(slot,command),
 * 4 accept(command,mask,side), 5 confirm reservations before order.
 * AUTO/CALLER are explicit unresolved consumers, never auto-accepted. */
uint8_t ff3_collection(Ff3BattleResult*s,Ff3Fight*f,uint8_t*bag,Ff3Party*ui,uint8_t op,const uint8_t*args) FF3_STATE_BANKED;
#endif

#ifndef FF3_STRIKE_VIDEO_H
#define FF3_STRIKE_VIDEO_H
#include <gb/gb.h>
#include "game-state.h"
extern Ff3BattleRngCursor battle_rng_cursor;
extern uint8_t strike_rng_ready;
extern uint8_t strike_weapons[2];
extern uint8_t strike_critical;
extern uint8_t strike_error;
uint8_t ff3_strike_video(void) BANKED;
uint8_t ff3_guard_video(void) BANKED;
uint8_t ff3_item_pose_video(uint8_t closing) BANKED;
uint8_t ff3_strike_party_ready(uint8_t right,uint8_t left) BANKED;
void ff3_strike_reset(void) BANKED;
#endif

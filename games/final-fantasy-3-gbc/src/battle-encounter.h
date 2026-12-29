#ifndef FF3_BATTLE_ENCOUNTER_H
#define FF3_BATTLE_ENCOUNTER_H
#include <gb/gb.h>
/* Common boundary inputs survive the field/battle arena exchange.
 * ready=2: generate approved GBC seed at the settled field boundary;
 * ready=1: latched seed (also exact-seed diagnostics); ready=0: diagnostic hold.
 * Default boot/return re-arms 2. Battle consumes 1 once. */
extern volatile uint16_t scene_formation;
/* request=3 publishes an F7 caller at the settled field boundary. */
extern volatile uint8_t scene_event_id,scene_event_index,scene_event_world;
uint8_t ff3_encounter_site(uint8_t world,uint8_t map,uint8_t npc,uint8_t event,uint16_t resume) BANKED;
/* Live calls use D261's post-operand PC. Only direct diagnostic requests
 * pass zero and supply the command index instead. */
uint16_t ff3_encounter_event(uint8_t event,uint8_t index,uint8_t world,uint16_t resume) BANKED;
extern volatile uint8_t scene_background,scene_rng_seed,scene_rng_ready;
#ifdef FF3_WORLD
/* Before the first action there are no summon row assignments. */
#include "battle-animation-video.h"
#define cannon_pending animation_state.rows[7]
#endif
extern uint8_t encounter_type,encounter_first,encounter_counts[4],encounter_error;
uint8_t ff3_encounter_map(uint8_t world,uint8_t map) BANKED;
uint8_t ff3_encounter_prepare(void) BANKED;
void ff3_encounter_names(void) BANKED;
#endif

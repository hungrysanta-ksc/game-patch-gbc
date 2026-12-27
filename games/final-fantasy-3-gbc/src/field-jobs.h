#ifndef FF3_FIELD_JOBS_H
#define FF3_FIELD_JOBS_H
#include "game-state.h"

uint8_t ff3_field_equip(uint8_t *s,uint8_t actor,uint8_t slot,uint8_t bag) FF3_STATE_BANKED;
uint8_t ff3_field_medicine(uint8_t *s,uint8_t actor,uint8_t bag,FF3FieldRng *rng) FF3_STATE_BANKED;
void ff3_field_book(const uint8_t *c,uint8_t *out) FF3_STATE_BANKED;
uint8_t ff3_field_learn(uint8_t *s,uint8_t actor,uint8_t bag) FF3_STATE_BANKED;
uint8_t ff3_field_exchange(uint8_t *a,uint8_t *b) FF3_STATE_BANKED;
uint8_t ff3_field_unlearn(uint8_t *s,uint8_t actor,uint8_t id) FF3_STATE_BANKED;
uint8_t ff3_field_allowed(const uint8_t *c,uint8_t id,uint8_t flags,uint8_t world) FF3_STATE_BANKED;
uint8_t ff3_field_cast(uint8_t *s,uint8_t actor,uint8_t id,uint8_t target,FF3FieldRng *rng) FF3_STATE_BANKED;
#define FF3_JOBS_ALL 255u
/* Slots use the original equipment byte offsets 0,1,2,3,5, or FF3_JOBS_ALL.
 * Returns 0 for empty, $6B for full inventory or $6E for successful removal.
 * Remove-all can stop on a full bag after earlier items have been returned. */
uint8_t ff3_jobs_unequip(uint8_t *state,uint8_t actor,uint8_t slot) FF3_STATE_BANKED;
uint8_t ff3_jobs_count(const uint8_t *state) FF3_STATE_BANKED;
/* Returns the number of entries or 0 for a blocked actor. Opening saves
 * the current proficiency even if the player backs out without changing. */
uint8_t ff3_jobs_open(uint8_t *state,uint8_t actor) FF3_STATE_BANKED;
uint8_t ff3_jobs_cost(const uint8_t *state,uint8_t actor,uint8_t job) FF3_STATE_BANKED;
/* 0 = invalid/same, otherwise message $0100 + return value.
 * $70 confirm, $3A level, $71 equipment, $72 capacity. */
uint8_t ff3_jobs_check(const uint8_t *state,uint8_t actor,uint8_t job) FF3_STATE_BANKED;
/* Apply only on A at confirmation. A successful change includes close.
 * Call close on B at the job list, not B on the confirmation prompt. */
uint8_t ff3_jobs_apply(uint8_t *state,uint8_t actor,uint8_t job) FF3_STATE_BANKED;
void ff3_jobs_close(uint8_t *state,uint8_t actor) FF3_STATE_BANKED;
#endif

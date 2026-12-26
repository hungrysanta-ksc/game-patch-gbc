#ifndef FF3_LIVE_COMMAND_H
#define FF3_LIVE_COMMAND_H
#include <gb/gb.h>
/* The turn owner submits actor+1 after writing that actor's original action
 * tuple in the resident records. Zero is idle, never an implicit Fight. */
extern uint8_t command_request,command_error,command_phase,command_ready;
extern uint16_t command_serial;
/* 1: enemy preparation BEFORE selection. 2: order AFTER selection/returns.
 * 3: submit next ordered action after the previous script completed.
 * 4: original collector mailbox. 5: finish the turn through poison/death.
 * Phases 4/5/6 own poison preparation/numerals/death before next selection.
 * Normal menu confirmation drives these requests; diagnostics can hold. */
extern uint8_t turn_request,turn_phase,turn_error;
void ff3_live_turn_update(void) BANKED;
uint8_t ff3_live_command_init(void) BANKED;
void ff3_live_command_update(void) BANKED;
uint8_t ff3_live_command_commit(uint8_t cannon) BANKED;
uint8_t ff3_live_reinforce(void) BANKED;
uint8_t ff3_live_command_remove(uint8_t mask,uint8_t reward) BANKED;
#endif

#ifndef FF3_STORY_FIELD_H
#define FF3_STORY_FIELD_H
#include <gb/gb.h>
extern volatile uint8_t story_active,story_world,story_transition,story_revision;
extern uint8_t story_site,story_destination,story_world_x,story_world_y;
#ifdef FF3_WORLD
extern volatile uint8_t world_loaded,world_save;
#ifdef FF3_PAIRED
extern uint8_t world_first_bank;
void ff3_nautilus(uint8_t mode) BANKED;
void ff3_sea_row(uint8_t x,uint8_t y,uint8_t*dst,uint8_t count) BANKED;
void ff3_sea_copy(uint16_t addr,void*dst,uint8_t size) BANKED;
#define FF3_WORLD_ROWS world_first_bank
#else
#define FF3_WORLD_ROWS 190
#endif
#define FF3_WORLD_RESOURCES (FF3_WORLD_ROWS+4)
extern uint8_t world_jump,world_sound,cabin_hidden;
uint8_t ff3_story_step_trigger(void) BANKED;
uint8_t ff3_cabin_event(uint8_t op) BANKED;
uint8_t ff3_ride_tick(void) BANKED;
uint8_t ff3_world_group(void) BANKED;
uint8_t ff3_world_restore(void) BANKED;
uint8_t ff3_world_step(void) BANKED;
extern volatile uint8_t field_menu_phase,field_menu_choice,field_menu_actor,field_menu_pick;
void ff3_field_menu(uint8_t pressed) BANKED;
#ifdef FF3_PAIRED
/* 3A/9050, shared by map entry and a change of job or form.
 * Use the live leader and all four onion palettes. Mini changes
 * the pattern only. The caller validates the primary index. */
#define FF3_LEADER_COLOR(c) ((c)[2]&32?22:(c)[0]&63)
#define FF3_LOAD_LEADER_COLOR(job,index,dest) do { \
 if(!(job)&&(index))(job)=22+((index)>>6); \
 ff3_party_copy(FF3_WORLD_RESOURCES,(const void*)(0x6c00u+16u*(job)),dest,16); \
} while(0)
#endif
void ff3_world_menu(uint8_t pressed) BANKED;
#endif
uint8_t ff3_story_resume(void) BANKED;
uint8_t ff3_story_boot(uint8_t entry) BANKED;
void ff3_world_escape(uint8_t rooms) BANKED;
void ff3_world_chart(void) BANKED;
void ff3_world_blink(uint8_t buttons) BANKED;
void ff3_story_music(void) BANKED;
uint8_t ff3_story_change(void) BANKED;
void ff3_story_player(uint8_t command) BANKED;
uint8_t ff3_story_stairs(void) BANKED;
uint8_t ff3_story_access(uint8_t world,uint8_t map) BANKED;
void ff3_event_audio(uint8_t arg) BANKED;
#endif

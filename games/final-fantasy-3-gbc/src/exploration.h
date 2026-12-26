#ifndef FF3_EXPLORATION_H
#define FF3_EXPLORATION_H
#include "field-objects.h"
/* Bytes mirror original fields, not a replacement save format. */
typedef struct {
 uint8_t x,y,subx,suby,direction,speed,z,current,next,property,trigger;
 uint8_t target_x,target_y,slot,rng_index,rng_direction,error,keys,previous,mode;
 uint8_t request,result,face,world,map,rate,ready,pause;
 uint16_t steps,talks,ticks,draws;
 uint8_t polled,pressed,blocked,video_fault;
 uint16_t camera_x,camera_y;
 uint8_t cache_x,cache_y,oam_page,pending,scroll_x,scroll_y;
 uint16_t deadline;uint32_t fraction;
 uint16_t max_bg_ticks,max_oam_ticks,max_publish_ticks,max_render_ticks;
 uint8_t render_busy,upload_pending,render_dirty;
 /* Original $4A/$F4/$67/$68/$69. Independent of encounter RNG $F5/$F6. */
 uint8_t npc_cursor,npc_rng,npc_tile,reserved_x,reserved_y;
 uint8_t npc_busy;
 uint8_t frame,dialogue_frame;
 uint8_t event_busy;
 /* Original $F7/$6A/$6B. Persist with field state across scene suspension. */
 uint8_t formation_rng,battle,battle_background;
#ifdef FF3_WORLD
 uint8_t vehicle;
#endif
} FF3Exploration;
extern volatile FF3Exploration __at(0xdb70) field;
extern uint8_t __at(0xdc00) field_oam[160];
extern uint8_t __at(0xdbc0) field_staging[64];
extern uint8_t npc_draw[7],npc_draw_valid;
void ff3_field_front(void) BANKED;
uint8_t ff3_field_touch(void) BANKED;
uint8_t ff3_field_talk(void) BANKED;
uint8_t ff3_field_terrain(void) BANKED;
void ff3_field_pixel(void) BANKED;
void ff3_field_step(uint8_t direction) BANKED;
void ff3_field_tick(void) BANKED;
void ff3_field_init(void) BANKED;
void ff3_field_encounter(uint8_t event) BANKED;
void ff3_field_battle_background(void) BANKED;
void ff3_npc_pixels(void) BANKED;
void ff3_npc_schedule(void) BANKED;
uint8_t ff3_npc_command(uint8_t op) BANKED;
#ifdef FF3_WORLD
void ff3_open_passage(uint8_t tile) BANKED;
void ff3_field_refresh_tile(uint16_t cell,uint8_t tile) BANKED;
void ff3_treasure_restore(void) BANKED;
void ff3_treasure_check(void) BANKED;
void ff3_fire_warp(void) BANKED;
#endif
uint8_t ff3_field_render(uint8_t boot) BANKED;
void ff3_field_video_init(void) NONBANKED;
uint8_t ff3_field_video_suspend(void) NONBANKED;
void ff3_field_strip(uint16_t address,uint8_t stride) NONBANKED;
void ff3_field_publish(uint8_t page,uint8_t x,uint8_t y) NONBANKED;
void ff3_field_flush(void) NONBANKED;
#endif

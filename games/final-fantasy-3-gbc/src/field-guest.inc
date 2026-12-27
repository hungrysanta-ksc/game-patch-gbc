/* Included in exploration.c (bank 9). Reuse $FE00 in this same
 * bank. The clock indexed read never advances the encounter seed. */
#include "field-guest.h"
extern const uint8_t encounter_random[];
FF3Guest field_guest;
#define G field_guest

/* 3B/BA15 and 3D/B627. Offsets are local to the rolling map cache.
 * World cache shifts are 16 tiles, a full wrap of DBA6's byte math. */
void ff3_guest_reset(void) BANKED {
 /* BA15 leaves $7E intact. Event 50 keeps the follower hidden across
  * FA 182 while the room's own slot 2 performs the ring sequence. */
 uint8_t hidden=G.flags&64;
 memset(&G,0,sizeof(G));G.flags=hidden;
 G.x=field.x+7;G.y=field.y+7;
 G.direction=4;G.layer=field.current;
}
void ff3_guest_set(uint8_t id) BANKED {
 if(id>2){field.error=7;return;}
 ff3_game_state[11]=id;
 if(id){
  ff3_guest_reset();
  ff3_field_flush();ff3_guest_upload(0);
 }
 field.render_dirty=1;
}
void ff3_guest_hide(uint8_t hidden) BANKED {
 G.flags=(G.flags&1)|(hidden?64:0);field.render_dirty=1;
}

/* 3F/E388 and 3E/C4F6 only push accepted, unmounted moves. */
static void guest_push(void){
 uint8_t layer=field.next&0x30;
 if(!story_world&&(field.next&4))layer=(field.z&1)?0:0x70;
 G.steps[3]=G.steps[2];G.steps[2]=G.steps[1];G.steps[1]=G.steps[0];
 G.steps[0]=(field.direction&15)|layer;
}
/* 3E/C379 waits for the final tile on outdoor entrances and boarding.
 * Leave the trigger or A press latched until B785 clears the wait. */
static uint8_t wait_guest(void){
 if(G.steps[0])G.flags|=1;
 return G.flags&1;
}
/* 3D/B716..B7F8. Two steps back may wait half a clock period.
 * A longer backlog takes speed from FE00, moving 1 or 2 pixels. */
void ff3_guest_tick(void) BANKED {
 uint8_t i,t,d,s;
 if(story_world&&field.vehicle){
  if(G.steps[0]||G.speed||G.x!=(uint8_t)(field.x+7)||G.y!=(uint8_t)(field.y+7))ff3_guest_reset();
  return;
 }
 if(!G.speed){
  if(G.steps[3])i=3;
  else if(G.steps[2])i=2;
  else if(G.steps[1]){
   if(!(G.flags&1)&&(field.frame&16))return;
   i=1;
  }else{
   d=G.steps[0]&15;
   if(d!=G.direction){G.direction=d;field.render_dirty=1;}
   if(!story_world||!(G.flags&1)||!G.steps[0]){G.flags&=64;return;}
   i=0;
  }
  t=G.steps[i];G.steps[i]=0;G.direction=t&15;G.layer=t&0x70;
  G.speed=i>=2&&(encounter_random[field.frame]&2)?2:1;
 }
 d=G.direction;s=G.speed;
 if(d&1){G.sx=(G.sx+s)&15;if(!G.sx)G.x++;}
 else if(d&2){if(!G.sx)G.x--;G.sx=(G.sx-s)&15;}
 else if(d&4){G.sy=(G.sy+s)&15;if(!G.sy)G.y++;}
 else{if(!G.sy)G.y--;G.sy=(G.sy-s)&15;}
 if(!(G.sx|G.sy))G.speed=0;
 field.render_dirty=1;
}
#undef G

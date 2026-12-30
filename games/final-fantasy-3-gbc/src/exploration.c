#pragma bank 9
#include <string.h>
#include "exploration.h"
#include "game-state.h"
#include "platform.h"
#include "npc-dialogue.h"
#include "exploration-config.h"
#ifdef FF3_SCENE_LAYOUT
#include "story-field.h"
#endif
volatile FF3Exploration __at(0xdb70) field;
typedef char field_reservation[sizeof(FF3Exploration)<=80?1:-1];
void ff3_field_front(void) BANKED {
 uint8_t x=7,y=7,d=field.direction;
 if(d&1)x=8;else if(d&2)x=6;else if(d&4)y=8;else y=6;
 field.target_x=(field.x+x)&63;field.target_y=(field.y+y)&63;
}
/* E3F1: reserved position blocks. The second physical-position pass merely
 * sets the contact flag; it deliberately returns carry clear. */
uint8_t ff3_field_touch(void) BANKED {
 uint8_t i,z,x,y;field.slot=0xff;
 for(i=0;i<192;i+=16){z=object_part2[i+6];if(z&&field.z&&z!=field.z)continue;
  if(object_part1[i]&&object_part1[i+2]==field.target_x&&object_part1[i+3]==field.target_y){object_part1[i+11]&=3;object_part1[i+13]=1;field.slot=i;return 1;}}
 for(i=0;i<192;i+=16){z=object_part2[i+6];if(z&&field.z&&z!=field.z)continue;if(!object_part1[i])continue;
  x=object_part1[i+4];y=object_part1[i+5];if(object_part1[i+8]&128)x=(x+1)&63;else if(object_part1[i+9]&128)y=(y+1)&63;
  if(x==field.target_x&&y==field.target_y){object_part1[i+13]=1;field.slot=i;return 0;}}
 return 0;
}
/* E494: half-tile rounding and elevation-3 exception are specific to talk. */
uint8_t ff3_field_talk(void) BANKED {
 uint8_t i,z,x,y;field.slot=0xff;
 for(i=0;i<192;i+=16){z=object_part2[i+6];if(z&&z!=3&&field.z&&z!=field.z)continue;if(!object_part1[i])continue;
  x=(object_part1[i+4]+(object_part1[i+6]>=8))&63;y=(object_part1[i+5]+(object_part1[i+7]>=8))&63;
  if(x==field.target_x&&y==field.target_y){if(!(object_part1[i+1]&0x30))object_part1[i+13]|=128;field.slot=i;return 1;}}
 return 0;
}
static uint8_t blocked(void){field.property=0;field.trigger=0;field.next=field.current;return 0;}
/* E3B4..E3EF, independently callable for original-code fixtures. */
uint8_t ff3_field_terrain(void) BANKED {
 uint8_t k=field.next&7;if(!k){field.z=0;return 1;}if(k>=4)return 1;
 if(k==3||(k|field.z)==3)return blocked();field.z|=k;return 1;
}
static void properties(void){uint8_t t;
 t=((field.target_x|field.target_y)&32)?map_workspace.properties[3]:map_workspace.tiles[(uint16_t)field.target_y*32+field.target_x];
 if(t>=128){field.error=1;return;}
 field.next=map_workspace.collision[(uint16_t)t*2];field.property=map_workspace.collision[(uint16_t)t*2+1];
}
#ifdef FF3_WORLD
#include "text-vblank.h"
/* E55B..E56D calls poison first, then floor damage. A09B flashes
 * during movement, but A0DE and A0A6 debit HP only at speed zero. */
static void step_damage(void){
 uint8_t i,sound=0,*p;
 uint8_t lava=!story_world&&(field.next&8)&&!field.property;
 if(lava){
  /* No PPU monochrome bit on CGB. Keep the room palette untouched.
   * E55B is interleaved with field renders. line_peak clears bytes
   * 0..167 on each one, so keep both palettes in the 64-byte ship
   * tile slot. The ship uploader only runs on the world map. */
  #define FLOOR_PALETTE (text_staging+176)
  if((field.subx|field.suby)==1||(field.subx|field.suby)==15){
   for(i=0;i<16;i++){
    uint16_t c=map_workspace.palette[i];
    ((uint16_t*)FLOOR_PALETTE)[i]=c;
    ((uint16_t*)FLOOR_PALETTE)[16+i]=(((c&31)+((c>>5)&31)*2+(c>>10))>>2)*1057u;
   }
  }
  ff3_text_palette_range(1,0,4,FLOOR_PALETTE+(field.speed&&(field.frame&1)?32:0));
  #undef FLOOR_PALETTE
 }
 if(field.speed)return;
 for(i=0,p=ff3_game_state+256;i<4;i++,p+=64){
  uint16_t hp=p[12]|((uint16_t)p[13]<<8);
  if(p[2]<64&&(p[2]&2)){sound=1;if(hp>1)hp--;}
  /* A100 visits all four slots. A10D leaves HP zero and one intact. */
  if(lava&&hp>1)hp--;
  p[12]=hp;p[13]=hp>>8;
 }
 if(sound)ff3_event_audio(0x96);
 if(lava)ff3_event_audio(0xc0);
}
#endif
/* E58F/E5BB/E5F9/E630: negative movement changes the tile at the first pixel. */
void ff3_field_pixel(void) BANKED {
 uint8_t d=field.direction,s=field.speed;if(!s)return;
 if(d&1){field.subx=(field.subx+s)&15;if(!field.subx){field.speed=0;field.x=(field.x+1)&63;}}
 else if(d&2){if(!field.subx)field.x=(field.x-1)&63;field.subx=(field.subx-s)&15;if(!field.subx)field.speed=0;}
 else if(d&4){field.suby=(field.suby+s)&15;if(!field.suby){field.speed=0;field.y=(field.y+1)&63;}}
 else{if(!field.suby)field.y=(field.y-1)&63;field.suby=(field.suby-s)&15;if(!field.suby)field.speed=0;}
 if((field.subx|field.suby)==8)field.current=((field.next&4)&&(field.z&1))?0:field.next&0x34;
#ifdef FF3_WORLD
 if(!story_world&&((field.next&8)||((ff3_game_state[258]|ff3_game_state[322]|ff3_game_state[386]|ff3_game_state[450])&2)))step_damage();
#endif
 if(!field.speed)field.steps++;
}
void ff3_field_init(void) BANKED {
 memset((void*)&field,0,sizeof(field));field.world=FIELD_WORLD;field.map=FIELD_MAP;field.rate=FIELD_RATE;
 field.x=(FIELD_START_X-7)&63;field.y=(FIELD_START_Y-7)&63;field.direction=8;field.face=0xff;
 field.target_x=FIELD_START_X;field.target_y=FIELD_START_Y;properties();field.z=field.next&3;field.current=field.next&0x34;field.next=field.current;field.property=0;
 field.reserved_x=FIELD_START_X;field.reserved_y=FIELD_START_Y;field.npc_rng=0x1b;
}
#ifdef FF3_PAIRED
#include "field-guest.inc"
#endif
static void finish_step(void);
void ff3_field_tick(void) BANKED {
 uint8_t d;field.ticks++;
 if(field.speed)ff3_field_pixel();
#ifdef FF3_WORLD
#ifdef FF3_PAIRED
 if(story_world&&ff3_game_state[11]&&!field.speed&&!field.vehicle&&
    (field.trigger==128||((field.pressed&128)&&
     ff3_game_state[1]==(uint8_t)(story_world_x+field.x+7)&&
     ff3_game_state[2]==(uint8_t)(story_world_y+field.y+7)))&&wait_guest())return;
#endif
 if(story_world&&ff3_ride_tick())return;
#endif
 if(field.speed)return;
 /* E20F..E21D: finish this step, then dispatch before polling another key.
  * Real party/formation rendering is not attached yet. Retain the original
  * request and stop explicitly; never substitute a diagnostic battle profile. */
#ifdef FF3_SCENE_LAYOUT
 if(story_active&&(field.trigger==64||field.trigger==128||field.trigger==192)){story_transition=field.trigger;return;}
#endif
 if(field.trigger&0xe0){if((field.trigger&0xe0)==0x20){ff3_field_battle_background();field.error=4;}else field.error=2;return;}
#ifdef FF3_PAIRED
 /* E6E3 returns through E6ED/E3B4. Complete the original pending
  * step after a modal hint, even with a neutral pad. No second roll. */
 if(field.trigger==1){field.trigger=0;field.next=0;finish_step();return;}
#endif
 /* E32E checks the previously latched A before D219 polls directions. */
 if(field.pressed&0x80){field.pressed=0;ff3_field_front();
#ifdef FF3_SCENE_LAYOUT
  /* After F9, D566/D5A3 no longer dispatch either castle object.
   * World terrain bits are not submap doors or a second F7 contact. */
#ifdef FF3_WORLD
  if(story_world)return;
#else
  if(story_world&&!ff3_story_access(0,142))return;
#endif
#endif
  if(ff3_field_talk()){field.face=field.slot;field.mode=1;field.talks++;return;}
  properties();
#ifdef FF3_WORLD
  /* EA35 gives the facing NPC priority over E917's treasure test. */
  if(field.next&128)ff3_treasure_check();
#else
  if(field.next&128)field.error=2;
#endif
  field.next=field.current;return;
 }
 field.pressed=field.keys&~field.previous;field.previous=field.keys;
 /* B item/guest, Start menu and Select party cycling need their own original
  * consumers. Never reinterpret them as ordinary-NPC dialogue. */
#ifdef FF3_WORLD
 /* Leave B latched for the vehicle owner on the next world tick. */
 if(field.pressed&0x70){field.pressed&=story_world?0x40:0;return;}
#else
 if(field.pressed&0x70){field.error=3;return;}
#endif
 d=field.keys&15;if(d)ff3_field_step(d);
}
void ff3_field_step(uint8_t d) BANKED {
 field.direction=d;
#ifdef FF3_SCENE_LAYOUT
 if(story_active)field.render_dirty=1;
#endif
 ff3_field_front();
 if(ff3_field_touch()){blocked();field.blocked++;return;}
 properties();if(field.error)return;
#ifdef FF3_SCENE_LAYOUT
 if(story_world){
#ifdef FF3_WORLD
  if(!ff3_world_step()){blocked();field.blocked++;return;}
#ifdef FF3_PAIRED
  if(ff3_game_state[11]&&!field.vehicle&&story_transition!=192)guest_push();
  if(story_transition==192)return; /* C986 skips the old map step. */
#endif
  field.reserved_x=field.target_x;field.reserved_y=field.target_y;
  ff3_game_state[0x21]&=0xbf;return;
#else
  if(field.target_x<6||field.target_x>25||field.target_y<5||field.target_y>26||(field.next&1)){blocked();field.blocked++;return;}
  field.next=0;
#endif
 }else if(story_active&&(field.next&128)){
#ifdef FF3_WORLD
  if(field.property==240){
   uint8_t trigger=ff3_story_step_trigger();
   if(trigger==2){
#ifdef FF3_PAIRED
    /* Eureka step 21 swaps NPCs without a map transition. */
    if((field.world==3&&field.map==240&&npc_event==12)||
       (!field.world&&(field.map==181||field.map==115||field.map==43||(npc_event>=53&&npc_event<=57)||npc_event==203||(field.map==148&&npc_event==186))))field.trigger=1;
#endif
    return;
   }
   if(!trigger){blocked();field.blocked++;return;}
  }else
#endif
  if(!ff3_story_stairs()){
#ifdef FF3_WORLD
   blocked();field.blocked++;
#else
   field.error=2;
#endif
   return;
  }
  field.next=0;
 }else
#endif
 if(field.next&128){field.error=2;return;}
 if(field.next&64)ff3_field_encounter(npc_active);
 finish_step();
}
static void finish_step(void){
 if(!ff3_field_terrain()){field.blocked++;return;}
#ifdef FF3_PAIRED
 if(ff3_game_state[11])guest_push();
#endif
#ifndef FF3_WORLD
 if(((ff3_game_state[0x102]|ff3_game_state[0x142]|ff3_game_state[0x182]|ff3_game_state[0x1c2])&2)||((field.next&8)&&!field.property)){field.error=5;return;}
#endif
 ff3_game_state[0x21]&=0xbf;field.speed=1;field.reserved_x=field.target_x;field.reserved_y=field.target_y;
}

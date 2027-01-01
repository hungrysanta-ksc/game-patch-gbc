#include <gb/cgb.h>
#include <string.h>
#include "exploration.h"
#include "game-state.h"
#ifdef FF3_PAIRED
#include "field-guest.h"
#endif
#include "npc-dialogue.h"
#include "dialogue-config.h"
#include "exploration-config.h"
#include "text-vblank.h"
#include "platform.h"
#include "memory.h"
#ifdef FF3_SCENE_LAYOUT
#include "scene-loop.h"
#include "story-field.h"
extern volatile uint8_t state_start;
#include "battle-encounter.h"
#include "battle-context.h"
#include "audio-engine.h"
#endif
void ff3_native_begin(void) NONBANKED;void ff3_native_service(void) NONBANKED;
extern volatile uint8_t native_request,native_argument;
uint16_t dialogue_name_state[24];
static uint8_t neskeys(uint8_t k){return (k&3)|((k&4)<<1)|((k&8)>>1)|((k&0x10)<<3)|((k&0x20)<<1)|((k&0x40)>>1)|((k&0x80)>>3);}
static void deadline(void){field.deadline=ff3_clock_now()+FF3_LOGIC_STEP;field.fraction=0;}
/* C148 displays each flight tick before the next input. Publishing every
 * strip can accumulate over 32768 timer ticks of lag on long flights,
 * making the signed deadline look 8 seconds early. Rebase only elapsed
 * wall time while still overdue. Keep the pixel, pose and audio clocks. */
static uint8_t field_due(void){
 int16_t lag=(int16_t)(ff3_clock_now()-field.deadline);
#ifdef FF3_PAIRED
 if(lag>=0x4000&&story_world&&field.vehicle>=4)field.deadline+=0x4000u;
#endif
 return lag>=0;
}
static void advance(void){field.frame++;field.deadline+=FF3_LOGIC_STEP;field.fraction+=FF3_LOGIC_FRACTION;if(field.fraction>=FF3_LOGIC_DENOMINATOR){field.fraction-=FF3_LOGIC_DENOMINATOR;field.deadline++;}}
/* ECB5/ECC7/ECDB keep $F0 running while NPC movement is suspended. Account
 * for time spent inside the Korean window renderer without moving any NPC. */
static void dialogue_clock(void){
 /* Event 82 spins four actors before D1. A long catch-up can consume
  * the audio lead. Keep every fractional advance and the original $F0
  * wrap, and give the producer time between batches of clock updates. */
 uint8_t batch=32;
 while((int16_t)(ff3_clock_now()-field.deadline)>=0){
  advance();
  if(!--batch){batch=32;ff3_native_service();}
 }
}
static void event_pixels(void){field.event_busy=2;ff3_npc_pixels();field.event_busy=0;}
void main(void)
#ifdef FF3_SCENE_LAYOUT
BANKED
#endif
{uint8_t k,pressed,old=0,i,was,catchup;
#ifdef FF3_WORLD
 uint8_t engine=255;
#endif
#ifdef FF3_SCENE_LAYOUT
 if(scene_mode&&scene_phase==4){
  /* F7 saved its next instruction before entering the battle. */
  if(scene_mode==3){field.trigger=0;field.error=0;scene_rng_ready=2;}
#ifdef FF3_WORLD
  if(scene_result&128){
   /* The battle overlay was discarded, so rebuild field-only bindings. */
   memset((void*)0xd7f0,0xa7,16);memset((void*)0xd940,0xa7,16);
   memset((void*)0xdb60,0xa7,16);memset((void*)0xdca0,0xa7,16);
   memcpy(dialogue_name_state,dialogue_names,sizeof(dialogue_name_state));
   text_context.state=ff3_game_state;text_context.names=dialogue_name_state;text_context.item=0xa6;
   memset(shadow_OAM,0,160);memset(field_oam,0,160);
   if(!ff3_story_resume()||(story_world&&!ff3_field_render(1))){scene_fault=9;return;}
   scene_result=0;
  }else if(story_world){if(!ff3_world_restore()){scene_fault=4;return;}}else
#endif
  if(!ff3_field_restore_display()){scene_fault=4;return;}
  ff3_field_video_init();ff3_text_video_init();text_idle=ff3_native_service;
  old=joypad();field.previous=neskeys(old);field.pressed=0;
  /* E81B uses the same conditional song trigger after a battle as
   * on entry. In Saronia $85 selects trigger 5, never track 133. */
  if(story_active)ff3_story_music();else ff3_scene_song(FIELD_SONG);
#ifdef FF3_WORLD
  if(story_world)ff3_event_audio(world_sound);
#endif
  /* 34/8173 clears $78D3 for 0179. Resume the second F7 of event 172
   * on its zero result, leaving ordinary defeats on the slot path. */
  if(scene_event_resume&&((scene_result&64)||(scene_result==2&&scene_event_id==124&&scene_formation==85)||
      (!scene_result&&scene_event_id==172&&scene_formation==0x179))){
   if(!ff3_npc_after_battle(scene_event_id,scene_event_world,scene_event_resume,ff3_game_state)){scene_fault=8;return;}
   field.mode=3;
  }
  scene_event_resume=0;deadline();field.ready=0xa5;scene_phase=1;
 }else{
#endif
 cpu_fast();NR52_REG=0;SVBK_REG=1;rROMB1=0;
#ifndef FF3_SCENE_LAYOUT
 SWITCH_ROM(1);
#endif
 ff3_memory_init();
 memset((void*)0xd7f0,0xa7,16);memset((void*)0xd940,0xa7,16);memset((void*)0xdb60,0xa7,16);memset((void*)0xdca0,0xa7,16);
 ff3_state_init(ff3_game_state);memcpy(dialogue_name_state,dialogue_names,sizeof(dialogue_name_state));
#ifdef FF3_EPISODE_SLOT
 /* Only the initial field boot, never reissue on battle return. */
 if(ff3_game_state[192]||ff3_game_state[224]){scene_fault=6;return;}
 ff3_game_state[192]=FF3_EPISODE_SLOT;ff3_game_state[224]=FF3_EPISODE_QTY;
#endif
 text_context.state=ff3_game_state;text_context.names=dialogue_name_state;text_context.item=0xa6;
#ifndef FIELD_NATIVE_ENCOUNTERS
 ff3_npc_select(DIALOGUE_WORLD,DIALOGUE_NPC,ff3_game_state);
#endif
 memset(shadow_OAM,0,160);memset(object_part2,0,192);
#ifdef FF3_ROUTE
 if(!ff3_story_resume()){scene_fault=9;return;}
#else
#ifdef FF3_SCENE_LAYOUT
 if(state_start==7||state_start==8){
  if(!ff3_story_boot(state_start)){scene_fault=9;return;}
 }else
#endif
 {
 if(!ff3_map_display(FIELD_WORLD,FIELD_MAP,DIALOGUE_X,DIALOGUE_Y)||!ff3_objects_init(FIELD_WORLD,map_workspace.properties[4],ff3_game_state+0x80)||!ff3_objects_display(FIELD_WORLD,FIELD_MAP,DIALOGUE_X,DIALOGUE_Y,0))asset_error=10;
 ff3_field_init();
 }
#endif
 ff3_field_render(1);ff3_field_video_init();ff3_text_video_init();
 ff3_native_begin();text_idle=ff3_native_service;native_argument=FIELD_SONG;
#ifdef FF3_SCENE_LAYOUT
 if(story_active)native_argument=map_workspace.properties[10];
#endif
 native_request=2;
#ifdef FF3_WORLD
 if(story_world)engine=world_sound;
#endif
 deadline();field.ready=0xa5;
#ifdef FF3_SCENE_LAYOUT
 if(scene_mode)scene_phase=1;
 }
#endif
 while(1){ff3_native_service();
#ifdef FF3_SCENE_LAYOUT
  if(story_transition){
   if(!ff3_story_change()){scene_fault=10;return;}
   deadline();old=joypad();field.previous=neskeys(old);continue;
  }
  if(scene_request==4&&!field.mode&&!field.error&&story_site){
   field.battle=(uint8_t)scene_formation;field.trigger=0x20;field.error=4;ff3_field_battle_background();
   if(field.battle_background!=scene_background){scene_fault=11;return;}
  }
  /* Dispatch only registered F7 sites. Do not roll a random formation or
   * overwrite the map/return context with the event caller's page. */
  if(scene_mode==3&&scene_request==3&&scene_rng_ready&&!field.mode&&!field.error&&!field.trigger&&!field.speed&&!field.subx&&!field.suby&&!field.request&&!npc_active&&!text_visible){
   scene_formation=ff3_encounter_event(scene_event_id,scene_event_index,scene_event_world,0);
   if(scene_formation==0xffff||!ff3_encounter_map(field.world,field.map)){scene_fault=7;return;}
   field.battle=(uint8_t)scene_formation;field.trigger=0x20;field.error=4;ff3_field_battle_background();
  }
  /* Finish the source tile step/event before exchanging owners. */
  /* 3F/FA2F disables the source PPU before FA34 preserves field context.
   * GBC publication is asynchronous: drain/retry the final tile picture
   * before suspending that owner. Never poll another game tick here. */
  if(field.error==4&&field.trigger==0x20&&field.render_dirty){
   ff3_field_flush();
   if(ff3_field_render(0)){field.result=(uint8_t)field.steps;field.render_dirty=0;}
   ff3_field_flush();
  }
  if(scene_mode==3&&scene_rng_ready&&field.error==4&&field.trigger==0x20&&(scene_request==4||ff3_encounter_map(field.world,field.map))&&!field.mode&&!field.speed&&!field.subx&&!field.suby&&!field.request&&!npc_active&&!text_visible){
   if(scene_request!=3&&scene_request!=4){scene_formation=(field.world?256u:0u)|field.battle;scene_event_resume=0;scene_background=field.battle_background;}
   if(scene_rng_ready==2){scene_rng_seed=ff3_play_seed((const volatile uint8_t*)&field,ff3_state.ram);scene_rng_ready=1;}
   ff3_field_flush();if(ff3_field_video_suspend()){scene_request=0;return;}
  }
  if(scene_mode&&scene_mode!=3&&scene_request==1&&!field.mode&&!field.error&&!field.trigger&&!field.speed&&!field.subx&&!field.suby&&!field.request&&!npc_active&&!text_visible){
   ff3_field_flush();if(ff3_field_video_suspend()){scene_request=0;return;}
  }
#endif
  if(memory_probe_request){memory_probe_request=0;ff3_memory_probe();}
  if(field.request){switch(field.request){case 1:ff3_field_front();break;case 2:field.result=ff3_field_touch();break;case 3:field.result=ff3_field_talk();break;case 4:field.result=ff3_field_terrain();break;case 5:ff3_field_pixel();break;case 6:npc_draw_valid=0;ff3_field_render(0);break;case 7:ff3_npc_pixels();break;case 8:ff3_npc_schedule();break;case 9:ff3_npc_pixels();ff3_npc_schedule();ff3_field_render(0);break;case 10:npc_execution[0]+=ff3_npc_command(npc_execution[1]);break;case 11:ff3_npc_frame();break;case 12:field.result=ff3_field_video_suspend();break;case 13:ff3_field_video_init();npc_draw_valid=0;field.result=ff3_field_render(0);break;case 14:ff3_field_encounter(field.keys);break;case 15:ff3_field_tick();break;case 16:ff3_field_battle_background();break;}field.request=0;}
  if(field.pause||field.error||asset_error||text_error||npc_error||field.video_fault){__asm halt __endasm;continue;}
  if(!field_due()){__asm halt __endasm;continue;}
  for(i=0;i<16;i++)if(((volatile uint8_t*)0xd7f0)[i]!=0xa7||((volatile uint8_t*)0xd940)[i]!=0xa7||((volatile uint8_t*)0xdb60)[i]!=0xa7||((volatile uint8_t*)0xdca0)[i]!=0xa7)field.error=10;
  k=joypad();field.polled=k;pressed=k&~old;old=k;
#ifdef FF3_WORLD
  /* On a mounted resume let the field song take the request slot first. */
  if(engine!=255){ff3_event_audio(engine);engine=255;}
#ifdef FF3_PAIRED
  if((pressed&J_B)&&!story_world&&!field.mode&&!field.speed&&!field.trigger&&!world_save&&!field_menu_phase){
   extern uint8_t ff3_guest_chat(void) BANKED;
   if(ff3_guest_chat()){field.previous=neskeys(k);dialogue_clock();continue;}
  }
#endif
  if(world_save||field_menu_phase||(((pressed&J_START)||
#ifdef FF3_PAIRED
   /* E35B allows Select indoors, even on the Nautilus's page.
    * C25C requires an unmounted player only on the world map. */
   ((pressed&(J_A|J_B|J_SELECT))==J_SELECT&&(!story_world||!field.vehicle))||
   (!story_world&&field.map==180&&(pressed&J_B))||
   (!story_world&&((field.world==2&&field.map==65)||(field.world==4&&(field.map==122||field.map==127||field.map==132)))&&(pressed&J_B))||
   (!story_world&&!field.world&&(field.map==114||field.map==33||field.map==44||field.map==86||field.map==96||field.map==184)&&(pressed&J_B))||
#endif
   (!story_world&&field.world==3&&(field.map==58||field.map==62||field.map==91||field.map==187||field.map==156||field.map==74||field.map==75)&&(pressed&J_B)))&&!world_jump&&!field.speed&&!field.trigger&&!field.mode)){
   ff3_field_menu(pressed);field.previous=neskeys(k);field.pressed=0;advance();dialogue_clock();continue;
  }
#endif
  if(field.mode==2){advance();if(pressed&(J_A|J_B)){
    if(text_visible)ff3_text_next();
    dialogue_clock();if(!text_visible){field.mode=3;field.face=0xff;field.pressed=0;field.previous=neskeys(k);event_pixels();ff3_field_flush();ff3_field_render(0);ff3_field_flush();dialogue_clock();}
   }continue;}
  if(field.mode==3){catchup=0;
   do{advance();npc_draw_valid=0;field.event_busy=1;
#ifdef FF3_SCENE_LAYOUT
    if(field.speed){ff3_field_pixel();field.render_dirty=1;}
#ifdef FF3_PAIRED
    /* E20F handles the completed north step before D219 fetches
     * another opcode. Room 23 displays the very next FC and actor 0. */
    if(!field.speed&&field.trigger==128&&npc_event==158){
     field.event_busy=0;story_transition=128;break;
    }
#endif
    if(!field.speed)
#endif
#ifdef FF3_PAIRED
    if(!ff3_game_state[11]||!(field_guest.flags&1))
#endif
    ff3_npc_frame();field.event_busy=0;catchup++;
    if(text_visible){field.dialogue_frame=field.frame;field.mode=2;dialogue_clock();break;}
    if(npc_error||field.error)break;
#ifdef FF3_SCENE_LAYOUT
    if(story_transition)break;
    #ifdef FF3_PAIRED
    /* The cutscene owns its own VBlanks. Resume at the next field
     * deadline even when its duration exceeded one clock wrap. */
    if(((npc_event==37||npc_event==40||npc_event==85||npc_event==86||npc_event==96||(npc_event>=17&&npc_event<=19))&&npc_execution[1]==239)||npc_execution[1]==0xdb||npc_event==115||npc_event==121)deadline();
#endif
    if((npc_event==158||npc_event==84)&&(npc_execution[1]==0xd2||npc_execution[1]==0xd3))deadline();
    if(story_active&&(npc_execution[1]==0xd0||npc_execution[1]==0xd1||npc_execution[1]==0xe2)){
     dialogue_clock();
     /* On the second event step the ordinary between-step refill
      * is skipped. Refill before the pending field render as well. */
     ff3_native_service();
    }
#endif
#ifdef FF3_PAIRED
    if(ff3_game_state[11])ff3_guest_tick();
    if((story_world&&field.vehicle>=4)||((story_world||npc_event==37||npc_event==172)&&(ff3_game_state[47]&64)))field.render_dirty=1;
#endif
    event_pixels();if(!npc_active){field.mode=0;field.face=0xff;field.pressed=0;field.previous=neskeys(k);
#ifdef FF3_SCENE_LAYOUT
     if(scene_request!=4)
#endif
     ff3_npc_schedule();break;}
    if(catchup==1)ff3_native_service();
   }while(catchup<2&&
#ifdef FF3_PAIRED
    /* C3/C2 across the wind line moves an entire 8px strip per tick
     * in the Nautilus. Publish it before advancing D219 again, just
     * as for pilot input. The last pixel tick clears field.speed. */
    !(story_world&&field.vehicle>=4)&&
#endif
    (int16_t)(ff3_clock_now()-field.deadline)>=0);
   if(field.mode==2)continue;
   if(field.render_dirty&&ff3_field_render(0))field.render_dirty=0;continue;
  }
  field.keys=neskeys(k);catchup=0;
  do{was=field.direction;advance();ff3_field_tick();catchup++;
   if(field.speed||field.subx||field.suby||was!=field.direction||(uint8_t)field.steps!=field.result)field.render_dirty=1;
#ifdef FF3_SCENE_LAYOUT
   if(story_transition)break;
#endif
   if(field.mode||field.error)break;
#ifdef FF3_PAIRED
   if(ff3_game_state[11])ff3_guest_tick();
#endif
   field.npc_busy=1;ff3_npc_pixels();
   ff3_npc_schedule();field.npc_busy=0;if(catchup==1)ff3_native_service();
  }while(catchup<2&&field.speed<8&&
#ifdef FF3_PAIRED
           !(story_world&&field.vehicle>=4)&&
#endif
           (int16_t)(ff3_clock_now()-field.deadline)>=0);
  if(field.mode==1){npc_draw_valid=0;field.dialogue_frame=field.frame;ff3_field_flush();ff3_field_render(0);ff3_field_flush();
#ifdef FF3_PAIRED
    extern uint8_t ff3_shop_open(uint8_t id) BANKED;
    if(object_part1[field.slot]>=224&&ff3_shop_open(object_part1[field.slot])){field.mode=0;field.face=255;dialogue_clock();continue;}
#endif
    ff3_npc_start(field.world,object_part1[field.slot],ff3_game_state);field.mode=npc_active?3:0;dialogue_clock();continue;}
  if(field.render_dirty&&ff3_field_render(0)){field.result=(uint8_t)field.steps;field.render_dirty=0;}
 }
}

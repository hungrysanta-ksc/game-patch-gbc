/* 3F/FA34..FA79: preserve context, exchange display owner, run battle,
 * restore context; sound state is excluded from the restored image. */
#pragma bank 76
#include <gb/cgb.h>
#include "scene-loop.h"
#include "battle-encounter.h"
#include "scene-memory.h"
#include "text-vblank.h"
volatile uint8_t scene_mode,scene_request,scene_phase,scene_fault;
volatile uint8_t scene_cycles,scene_audio_boots;
volatile Ff3Profile scene_profile;
volatile uint16_t scene_formation,scene_event_resume;
volatile uint8_t scene_result;
volatile uint8_t scene_event_id,scene_event_index,scene_event_world;
volatile uint8_t scene_background,scene_rng_seed,scene_rng_ready;
extern volatile uint8_t native_request,native_argument;
void ff3_native_service(void) NONBANKED;
void field_legacy_main(void) BANKED;void battle_legacy_main(void) BANKED;
void ff3_scene_song(uint8_t song) BANKED {
 while(native_request){ff3_native_service();__asm halt __endasm;}
 native_argument=song;native_request=2;
 while(native_request){ff3_native_service();__asm halt __endasm;}
}
#ifdef FF3_PAIRED
#include "paired-world.h"
void ff3_party_copy(uint8_t bank,const void*src,void*dst,uint16_t n) NONBANKED;
void ff3_native_begin(void) NONBANKED;
#endif
void ff3_scene_run(void) BANKED {
#ifdef FF3_PAIRED
 uint8_t menu;
 ff3_party_copy((uint8_t)(PAIR_FLOATING+4u),(const void*)0x5417,&menu,1);
#endif
 if(!scene_mode)scene_mode=1;
 if(scene_mode==3)scene_rng_ready=2;
 if(!ff3_scene_field_begin()){scene_fault=1;return;}
 while(!scene_fault){
#ifdef FF3_PAIRED
  if(menu==1){
   menu=2;scene_request=5;ff3_native_begin();
  }else
#endif
  field_legacy_main();
  if(scene_fault)return;
  scene_phase=2;scene_result=0;
  if(!ff3_scene_battle_begin()){scene_fault=2;return;}
  if(scene_mode==3&&scene_request!=5&&!ff3_encounter_prepare()){scene_fault=5;return;}
  battle_legacy_main();if(scene_fault)return;
#ifdef FF3_WORLD
  if(scene_phase==5){
   if(!(scene_result&128)||!ff3_scene_field_begin()){scene_fault=3;return;}
   scene_phase=4;
#ifdef FF3_PAIRED
   if(menu==2)menu=0;else
#endif
   scene_cycles++;
   continue;
  }
#endif
  scene_phase=4;
  if(!ff3_scene_field_restore()){scene_fault=3;return;}
  scene_cycles++;
 }
}

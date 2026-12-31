/* 2F/A02A,A0B7..A0E6,9FAA; 34/87BE..88E0. Resource selection consumes
 * the original count RNG before surprise/back-attack, retaining all counters.
 * Spatial catalog keys are exact. No diagnostic profile is a fallback. */
#ifdef FF3_PAIRED
/* The map and event index is touched at scene boundaries only. Keep it
 * out of bank 11 with the resident per-frame status renderer. */
#pragma bank 42
#else
#pragma bank 117
#endif
#include <string.h>
#include "battle-encounter.h"
#include "battle-context.h"
#include "battle-workspace.h"
#include "battle-strike-video.h"
#include "battle-motion-sprites.h"
#include "battle-entry-tail.h"
#include "scene-loop.h"
#include "encounter-screen-assets.h"
#ifdef FF3_PAIRED
#include "encounter-index.h"
#endif
#ifdef FF3_WORLD
#include "exploration.h"
#endif
extern uint8_t ff3_game_state[1024],message_monsters[12];
extern Ff3EntryTail status_tail;
extern volatile uint8_t party_work;
void ff3_native_service(void) NONBANKED;
uint8_t encounter_type,encounter_first,encounter_counts[4],encounter_error;
static uint8_t selected;
uint8_t ff3_encounter_map(uint8_t world,uint8_t map) BANKED {
 uint16_t i,id=map;
 if(world==4)id+=512u; /* C6B9: distinct gates, shared BD4D page */
 else if(world==2||world==3)id+=256u;
 else if(world)return 0;
 for(i=0;i<ENCOUNTER_MAPS;i++)if(encounter_maps[i]==id)return 1;
 return 0;
}
uint8_t ff3_encounter_site(uint8_t world,uint8_t map,uint8_t npc,uint8_t event,uint16_t resume) BANKED {
 uint8_t i;
 for(i=0;i<EVENT_BATTLES;i++){
  const uint8_t*r=event_battles[i];
  if(r[0]==event&&r[2]==!!world&&r[6]==map&&r[7]==npc&&resume==(r[4]|((uint16_t)r[5]<<8)))return r[1]+1;
 }
 return 0;
}
/* 3B/B70F takes the operand from the script. 2E/9E8E selects its
 * page from the caller's world, independently of the terrain owner. */
uint16_t ff3_encounter_event(uint8_t event,uint8_t index,uint8_t world,uint16_t resume) BANKED {
 uint8_t i;world=!!world;scene_event_resume=0;
 for(i=0;i<EVENT_BATTLES;i++){
  const uint8_t*r=event_battles[i];
  if(r[0]==event&&r[2]==world){
   /* D219 can reach another F7 in the same stream after a victory.
    * Its advanced PC selects the current site, not the last site
    * encountered during script validation. */
   uint16_t at=r[4]|((uint16_t)r[5]<<8);
   if(resume?resume!=at:index!=r[1])continue;
   scene_event_index=r[1];
   scene_background=r[8];
   scene_event_resume=at;
   return ((uint16_t)world<<8)|r[3];
  }
 }
 return 0xffff;
}
uint8_t ff3_encounter_prepare(void) BANKED {
 uint8_t i,j,k,n;Ff3Entry entry;FF3BattleRng*r=(FF3BattleRng*)battle_workspace.map;
 encounter_error=0;strike_rng_ready=0;
 if(scene_rng_ready!=1){encounter_error=1;return 0;}
 if(scene_event_resume){
  for(i=0;i<EVENT_BATTLES;i++)if(event_battles[i][0]==scene_event_id&&event_battles[i][1]==scene_event_index)break;
  if(i==EVENT_BATTLES||event_battles[i][8]!=scene_background){encounter_error=2;return 0;}
 }
 for(selected=0;selected<ENCOUNTER_FORMATIONS;selected++)if(encounter_bounds[selected][0]==(uint8_t)scene_formation&&encounter_bounds[selected][14]==(scene_formation>>8))break;
 if(selected==ENCOUNTER_FORMATIONS){encounter_error=3;return 0;}
#ifdef FF3_WORLD
#ifdef FF3_PAIRED
 /* BD4D row 107 shares its cave actors with the flooded island.
  * C19D retains the actual ground, loaded by ff3_terrain_load. */
 if((scene_background==0||scene_background==2||scene_background==7)&&encounter_bounds[selected][15]==10&&
    (scene_formation==279||scene_formation==281||scene_formation==282)){}else
 /* BD4D row 143 shares the same actors between the cave and the ruins. */
 if((scene_background==11||scene_background==8)&&encounter_bounds[selected][15]==12&&scene_formation>=316&&scene_formation<=321&&scene_formation!=319){}else
 if(scene_background==16&&scene_formation>=263&&scene_formation<=266&&!encounter_bounds[selected][15]){}else
#endif
 if(!encounter_bounds[selected][15]&&(scene_background<=5||scene_background==7)){}else
#endif
 if(scene_background!=encounter_bounds[selected][15]){encounter_error=2;return 0;}
 party_work=2;ff3_native_service();
 for(i=0;i<4;i++){ff3_motion_rng_copy((scene_rng_seed&2)>>1,i*64,r->table+(uint16_t)i*64);ff3_native_service();}
 r->counter[0]=r->counter[1]=r->counter[2]=scene_rng_seed;
 memset(&entry,0,sizeof(entry));entry.flags=encounter_bounds[selected][5];
 for(i=0;i<4;i++){
  n=encounter_bounds[selected][1+i];ff3_battle_random(r,0,n>>4,n&15,encounter_counts+i);
  entry.levels[i]=ff3_game_state[257+(uint16_t)i*64];
  entry.equipment_rows[i]=entry.battle_rows[i]=ff3_game_state[527+(uint16_t)i*64]&1;
 }
 for(i=0,k=4;i<4;i++)for(j=0;j<encounter_counts[i];j++){
  if(k>=12){encounter_error=4;return 0;}entry.levels[k++]=encounter_bounds[selected][10+i];
 }
#ifdef FF3_WORLD
 /* The field snapshot is complete. DB70 is still intact at dispatch.
  * 87BE checks the live vehicle before consuming surprise rolls. */
 if(field.map==255)entry.vehicle=field.vehicle;
#endif
 entry.world=scene_formation>>8; /* 34/87C6 reads $7CEE. */
 ff3_entry_rules(r,&entry);encounter_type=entry.formation;encounter_first=entry.first;
#ifdef FF3_WORLD
 cannon_pending=!!(entry.flags&32);
#endif
#ifdef FF3_PAIRED
 scene_profile=ff3_encounter_index(selected,encounter_counts,encounter_type==0x88);
 if(!scene_profile){encounter_error=5;return 0;}
#else
 for(i=0;i<ENCOUNTER_KEYS;i++){
  if(encounter_keys[i][0]!=(uint8_t)scene_formation||encounter_keys[i][7]!=(scene_formation>>8)||encounter_keys[i][5]!=(encounter_type==0x88))continue;
  for(j=0;j<4&&encounter_keys[i][j+1]==encounter_counts[j];j++);
  if(j!=4)continue;
  scene_profile=encounter_keys[i][6];break;
 }
 if(i==ENCOUNTER_KEYS){encounter_error=5;return 0;}
#endif
 battle_rng_cursor.variant=(scene_rng_seed&2)>>1;memcpy(battle_rng_cursor.counter,r->counter,3);strike_rng_ready=1;scene_rng_ready=0;party_work=0;return 1;
}
void ff3_encounter_names(void) BANKED {
 memcpy(message_monsters,status_tail.types,8);memcpy(message_monsters+8,encounter_bounds[selected]+6,4);
}
#ifdef FF3_WORLD
#include "battle-result.h"
#include "battle-animation-video.h"
#include "battle-script-video.h"
void ff3_cannon_init(FF3BattleRng *rng,Ff3BattleResult*s) BANKED {
 /* 8077..8088. Use the real records and the battle's second RNG
  * before the first enemy plan. No duplicate Ff3Cannon in WRAM. */
  memset(&animation_state,0,sizeof(animation_state));cannon_pending=1;
  ff3_cannon_roll(rng,s->records[4],animation_state.numbers,s->target_status);
  animation_state.flags=64;animation_state.layout=status_tail.layout;animation_state.split=255;
  memcpy(animation_state.types,s->types,8);
  memcpy(animation_state.dead,s->dead,8);
  memset(&action_script,0,sizeof(action_script));action_script.script=3;action_script.effect=21;
  memset(action_script.messages,255,10);action_script.messages[0]=61;
  action_script.speed=ff3_game_state[16]&7;
}
#endif

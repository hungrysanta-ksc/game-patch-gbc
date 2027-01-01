#pragma bank 120
#include <string.h>
#include <stddef.h>
#include "battle-live-command.h"
#include "battle-command.h"
#ifdef FF3_PAIRED
#include "battle-job.h"
#include "battle-terrain-job.h"
#endif
#include "battle-victory.h"
#include "battle-turn.h"
#include "battle-collection.h"
#include "battle-command-cast.h"
#include "battle-context.h"
#include "battle-death.h"
#include "battle-animation-video.h"
#include "battle-magic-video.h"
#include "battle-script-video.h"
#include "battle-strike-video.h"
#include "battle-hit-video.h"
#include "battle-motion-sprites.h"
#include "battle-entry-tail.h"
#include "battle-workspace.h"
#include "battle-encounter.h"
#include "battle-effect-freeze.h"
#include "battle-live-ui.h"
#include "battle-live-party.h"
#include "battle-animation-video.h"
#include "battle-magic-video.h"
#include "scene-loop.h"
#include "memory.h"
#include "live-command-assets.h"
#include "episode-item.h"
uint8_t command_request,command_error,command_phase,command_ready;
uint16_t command_serial;
uint8_t turn_request,turn_phase,turn_error;
extern Ff3EntryTail status_tail;
extern Ff3EntryDisplay party_motion;
extern uint8_t ff3_game_state[1024];
extern uint8_t party_work;
#include "battle-profile.h"
void ff3_party_refresh_present(void) BANKED;
void ff3_native_service(void) NONBANKED;
void ff3_party_copy(uint8_t bank,const void*src,void*dst,uint16_t n) NONBANKED;
/* Exclusive foreground calculation, before animation captures any of these
 * buffers. No mapped-bank pointers escape the bounded memory bridge. */
#define battle_result ((Ff3BattleResult*)0xd600)
#define rng ((FF3BattleRng*)battle_workspace.map)
#define fight ((Ff3Fight*)(battle_workspace.map+259))
#define call ((Ff3BattleCommand*)(battle_workspace.map+434))
#define cast ((Ff3StatusCast*)(battle_workspace.map+445))
#define prior (battle_workspace.map+514)
#define loadout (battle_workspace.map+522)
#define enemy_plan ((Ff3EnemyPlan*)(battle_workspace.map+650))
/* WRAM5 1426..1431 follows the 18-byte order and precedes the collector.
 * Only the two counters and the four type IDs survive action workspaces. */
#define PLAN_OFFSET 1426
extern uint8_t message_monsters[12];
#define turn ((Ff3Turn*)(battle_workspace.map+445))
#define collection ((Ff3Party*)(battle_workspace.map+445))
/* Check renderer capability before costs, canonical records or RNG change. */
static uint8_t cast_ready(uint8_t a){uint8_t id;const uint8_t*r=battle_result->records[a];
 if(a<4&&(r[44]&24)==8){id=FF3_ITEM_EFFECT(r[46]);if(party_motion.status[a]&~0x17)return 0;
  if(r[48]&128)return LIVE_ENEMY_ITEM(id);
  return LIVE_PARTY_ITEM(id)||LIVE_SHARED_ITEM(id);}
 if(a<4&&!(r[44]&24)&&r[46]>=200){
  id=r[46]-200;
  return !(party_motion.status[a]&~0x17)&&(live_status_magic[id]||id%7==6)&&r[14-id/7];
 }
 id=r[46];if(a<4||(r[44]&24)!=16||id>=88)return 0;
#ifdef FF3_PAIRED
 /* A91B reserves BOTH hostile and same-side spells. 9DE4 dispatches
  * by the action, never by formation. B385 uses a party-only caster.
  * B994 uses $95 as a party index when the target side is monsters. */
 if(id==78)return !!r[47];
 if(live_status_magic[id]||id==56||id==57||id==58||id==59||id==61||id==62||(id>=65&&id<=71)||id==74){
  if(id==22||((id==7||id==61)&&(r[48]&128)&&a>=8))return 0;
  return !!r[47];
 }
#endif
#ifdef FF3_WORLD
 if(scene_formation==327&&a>4){
#ifndef FF3_PAIRED
  if(id==12)return r[48]==128&&r[47];
  if(id==3)return !(r[48]&128)&&r[47];
#endif
  if(id==58)return !(r[48]&128)&&r[47];
 }
 if(id==67)return !(r[48]&128)&&r[47];
#ifndef FF3_PAIRED
 if((id==1&&scene_formation==343)||id==8||((id==7||id==9)&&(scene_formation==340||scene_formation==339)))return !(r[48]&128)&&r[47];
#endif
 if(id==72)return (scene_formation==327||scene_formation==340)&&r[48]==128&&r[47];
#endif
 if(id==77)return !r[47]&&!r[48];
 if((r[48]&128)||(live_status_magic[id]!=1&&id!=46&&id!=57&&id!=59&&id!=68&&id!=69))return 0;
 return 1;
}
static uint8_t transfer(uint16_t offset,void*p,uint16_t n,uint8_t write){uint8_t*b=p;uint16_t size;
#ifdef FF3_PAIRED
 /* Full action calculations share one record bridge in both directions.
  * Each aligned 64-byte slot ends at or before the next page boundary. */
 if(n==sizeof(*battle_result)&&!offset&&p==battle_result){
  uint8_t i;
  for(i=0;i<12;i++){
   if(!ff3_wram_record(i,write)){command_error=1;return 0;}
   ff3_native_service();
  }
  offset=768;b+=768;n-=768;
 }
#endif
 while(n){size=n>64?64:n;if(!ff3_wram_copy(5,offset,b,size,write)){command_error=1;return 0;}offset+=size;b+=size;n-=size;ff3_native_service();}return 1;
}
#ifdef FF3_WORLD
void ff3_cannon_init(FF3BattleRng*,Ff3BattleResult*) BANKED;
#endif
#ifdef FF3_PAIRED
 /* Read all indices together and copy the eight death bytes directly. The last
  * enemy slot is still idle, and is materialized last, after reading
  * its own index. Never share mutable records between combatants. */
static void load_enemies(const LiveCommandAsset*a,Ff3BattleResult *out){
  uint8_t i,*tuple=out->records[11];
  ff3_party_copy(a->bank,a->records,tuple,16);
  ff3_party_copy(a->bank,a->records+16,out->dead,8);
  for(i=4;i<12;i++,tuple+=2){
   uint16_t addr=(uint16_t)tuple[0]*64u;
   ff3_party_copy(tuple[1],(const void*)(0x4000u+addr),out->records[i],64);
   ff3_native_service();
  }
 }
#endif
uint8_t ff3_live_command_init(void) BANKED {uint8_t i,uses_rng;const LiveCommandAsset*a;
#ifdef FF3_PAIRED
 LiveCommandAsset row;
#endif
 command_ready=command_request=command_error=command_phase=0;command_serial=0;
 hit_cover[0]=hit_cover[1]=0;
 turn_request=turn_phase=turn_error=0;
 if(scene_mode!=3)return 1;
 if(party_profile<4||party_profile>=LIVE_COMMAND_PROFILES+4){command_error=2;return 0;}a=live_command_assets+(party_profile-4);
#ifdef FF3_PAIRED
 /* A400 selects the immutable enemy prototypes once. No banked
  * pointer in the directory is dereferenced after its page is gone. */
 ff3_party_copy(204,a,&row,sizeof(row));a=&row;
#endif
 /* AA00's party records are already resident. Extend that owner to all
  * twelve records; the enemy prototypes contain only original properties. */
 memset(battle_result,0,sizeof(*battle_result));if(!transfer(0,battle_result->records,256,0))return 0;
#ifdef FF3_PAIRED
 load_enemies(a,battle_result);
#else
 for(i=0;i<8;i++){ff3_party_copy(a->bank,a->records+(uint16_t)i*64,battle_result->records[i+4],64);ff3_native_service();}
 ff3_party_copy(a->bank,a->records+512,battle_result->dead,8);
#endif
#ifdef FF3_WORLD
 if(scene_formation==327||scene_formation==340||FF3_DIVIDES(scene_formation)){
  extern uint8_t resident_dead;
  for(i=0;i<6;i++)if(status_tail.types[i]==255)resident_dead|=128>>i;
 }
#endif
 memcpy(battle_result->types,status_tail.types,8);for(i=0;i<8;i++)battle_result->remaining+=battle_result->types[i]!=255;
 for(i=0;i<4;i++)if(battle_result->records[i][1]&1)battle_result->near|=128>>i;
 battle_result->first=encounter_first;battle_result->flags=a->flags;battle_result->message=255;
#ifdef FF3_WORLD
 /* 2E/9E98 takes bit 5 from the live background before 34/87EC
  * rotates it into B88D's Mini lock. A400's actor rows are shared. */
 battle_result->flags|=(scene_background&32)>>1;
#endif
 memcpy(enemy_plan->ids,message_monsters+8,4);
 for(i=0;i<4;i++)if(enemy_plan->ids[i]==0xb4||enemy_plan->ids[i]==0xd2)break;
 uses_rng=i<4;
#ifdef FF3_WORLD
 if(cannon_pending)uses_rng=1;
#endif
 if(uses_rng){
  uint8_t j;
  for(j=0;j<4;j++){ff3_motion_rng_copy(battle_rng_cursor.variant,j*64,rng->table+(uint16_t)j*64);ff3_native_service();}
  memcpy(rng->counter,battle_rng_cursor.counter,3);
 }
#ifdef FF3_WORLD
 if(cannon_pending)ff3_cannon_init(rng,battle_result);
#endif
 ff3_turn_entry(battle_result,rng,enemy_plan);
 if(!transfer(PLAN_OFFSET,enemy_plan,sizeof(*enemy_plan),1))return 0;
 if(uses_rng)memcpy(battle_rng_cursor.counter,rng->counter,3);
 if(!transfer(0,battle_result,sizeof(*battle_result),1))return 0;memset(fight,0,sizeof(*fight));if(!transfer(832,fight,sizeof(*fight),1)||!transfer(1020,fight,4,1)||!transfer(FF3_COMMAND_USES,fight,16,1))return 0;command_ready=1;return 1;
}
/* 80CF -> 86EA -> 9E31 works on one resident 7575 record set.
 * Only the synchronous order caller still owns D600 after checking
 * the result and updating rows. No cache survives a script handoff. */
static void command_update(uint8_t resident){uint8_t i,a,casting,status_action;const uint8_t*e;
 if(command_error)return;
 if(command_phase==2&&!action_request&&!action_enabled){
  /* 80CF checks BEFORE the next actor. The final actor reaches BA41
   * first: simultaneous poison deaths can change the final outcome. */
  if(turn_phase==2){command_phase=0;return;}
  if(!transfer(0,battle_result,sizeof(*battle_result),0))return;
  ff3_result_check(battle_result);if(!transfer(0,battle_result,sizeof(*battle_result),1))return;
  /* B304/B52A belongs to the next selection boundary, not B5B8's
   * in-action pose refresh. Restore current icons only after the script. */
  if(!battle_result->result&&turn_phase!=2){party_work=2;ff3_live_party_command();ff3_party_refresh_present();party_work=0;}
  command_phase=battle_result->result?3:0; /* End owners must consume the battle_result. */
 }
 if(!command_request)return;
 if(!command_ready||command_phase||action_request||action_enabled||!live_ui_ready||effect_signed){command_error=3;return;}
 a=command_request-1;if(a>=12){command_error=4;return;}
#ifdef FF3_ROUTE
 party_work=3; /* multi-target execution and A300 retries */
#else
 party_work=2;
#endif
 ff3_native_service();
 /* Preserve the cached frozen pixels only while their palette scratch still
  * belongs to the display owner. Calculation reuses it and invalidates it. */
 effect_freeze_cache_valid=0;
 if(!resident&&!transfer(0,battle_result,sizeof(*battle_result),0))goto done;
 battle_result->actor=a;if(!transfer(832,fight,sizeof(*fight),0))goto done;
 /* 34/9E31..9E5F restores just the acting monster's high HP byte before
  * checking its status. Keep the low byte and all pending death flags. */
 if(a>=4&&(scene_formation==0x055||scene_formation==0x179||scene_formation==0x190))
  battle_result->records[a][4]=battle_result->records[a][6];
 /* A cure can leave the already selected A68A action in place. */
 status_action=(battle_result->records[a][1]&192)||(battle_result->records[a][2]&192)||
  (battle_result->records[a][46]==1&&!(battle_result->records[a][44]&24));
 casting=!status_action&&(!!(battle_result->records[a][44]&24)||battle_result->records[a][46]>=200);
 if(casting&&!cast_ready(a)){command_error=8;goto done;}
 if(!casting&&!status_action&&a<4&&battle_result->records[a][46]==5&&
    (party_motion.status[a]&~0x17)){command_error=8;goto done;}
 /* BF17 -> 8613's party-vs-party caller suppresses impact repeats, then
  * calls the independent hit owner. A1AC removes visible equipment for
  * toad/mini; damage equipment stays with the original calculation. */
 if(!casting&&!status_action&&a<4&&battle_result->records[a][46]==4&&
    ((battle_result->records[a][2]&32)||!(battle_result->records[a][48]&128))){
  e=ff3_game_state+512+(uint16_t)a*64;
  if((!(party_motion.status[a]&5)&&!ff3_strike_party_ready(e[3],e[5]))||(party_motion.status[a]&~0x1f)){command_error=8;goto done;}
 }
#ifdef FF3_PAIRED
 if(!casting&&!status_action&&a<4&&battle_result->records[a][46]==11)casting=2;
#endif
 /* A229..A28D can wake a target during a physical attack, just as
  * cures can change status before 93CD/9408. Preserve the pre-action
  * view for every caller so the party refresh sees the transition. */
 for(i=0;i<4;i++)ff3_status_normalize(battle_result->records[i][1],battle_result->records[i][2],prior+i*2);
 for(i=0;i<4;i++){ff3_motion_rng_copy(battle_rng_cursor.variant,i*64,rng->table+(uint16_t)i*64);ff3_native_service();}
 memcpy(rng->counter,battle_rng_cursor.counter,3);
 if(a<4){e=ff3_game_state+512+(uint16_t)a*64;fight->equipment[0]=e[3];fight->equipment[1]=e[5];
  memcpy(loadout,ff3_game_state+256+(uint16_t)a*64,64);memcpy(loadout+64,e,64);
  /* Original equipment is the battle copy (88A4). Keep the field row
   * separate while depleted weapons rebuild the current battle row. */
  loadout[79]=(loadout[79]&254)|(battle_result->records[a][51]&1);
 }
 fight->boss=battle_result->flags;
 hit_cover[0]=hit_cover[1]=0;
 if(casting){
  /* B675 encodes ordinary spells in descending rows of seven. Recover
   * $7AC7 from the confirmed ID only AFTER the 9E5F status gate. */
  uint8_t level=0;
  if(a<4&&!(battle_result->records[a][44]&24))level=7-(battle_result->records[a][46]-200)/7;
#ifdef FF3_PAIRED
  if(casting==2){
   if(!ff3_terrain_execute(battle_result,rng,fight,call,cast,ff3_game_state+256)){command_error=5;goto done;}
  }else
#endif
  if(!ff3_command_cast(battle_result,rng,fight,call,cast,ff3_game_state+192,level,ff3_game_state+256)){command_error=5;goto done;}
  if(!transfer(1280,cast,sizeof(*cast),1))goto done;
  if(a>=4&&cast->spell==77&&call->effect==20){
   enemy_plan->clock=255;if(!transfer(PLAN_OFFSET,enemy_plan,1,1))goto done;
  }
 }else{
#ifdef FF3_PAIRED
  uint8_t job=2,cmd=battle_result->records[a][46];
  if(!status_action&&a<4&&(cmd==8||cmd==9||(cmd>=12&&cmd<=18)))
   job=ff3_job_execute(battle_result,rng,fight,call,ff3_game_state+192);
  if(!job){command_error=5;goto done;}
  if(job==2)
#endif
  if(!ff3_command_execute(battle_result,rng,fight,call,status_tail.jobs,hit_cover,a<4?loadout:0)){command_error=5;goto done;}
 }
 /* A300 may replace a dead/stone/jumping party reservation. Validate the
  * resulting visible target while records and RNG are still local scratch,
  * before committing either to their persistent owners. */
 if(a<4&&call->effect==4&&!(call->flags&64)&&(party_motion.status[fight->target_slot]&192)){command_error=8;goto done;}
 /* Unreachable ordinary-job combinations (for example changing to Knight
  * while airborne) remain explicit renderer boundaries. Source arithmetic
  * still models them; do not publish an unsupported cover animation. */
 if(hit_cover[0]&&(hit_cover[0]!=(128>>fight->target_slot)||
    (party_motion.status[fight->target_slot]&192))){command_error=8;goto done;}
 if(a<4&&!casting){
  /* 88A4 reverses row orientation at entry and exit. The field keeps
   * its own orientation throughout, including on a cancelled action. */
  loadout[79]=(loadout[79]&254)|(ff3_game_state[527+(uint16_t)a*64]&1);
  if(call->effect==2||call->effect==3)loadout[79]^=1;
  memcpy(ff3_game_state+256+(uint16_t)a*64,loadout,64);memcpy(ff3_game_state+512+(uint16_t)a*64,loadout+64,64);
 }
 memcpy(battle_rng_cursor.counter,rng->counter,3);memcpy(strike_weapons,call->weapons,2);strike_critical=fight->critical;
 if(!transfer(0,battle_result,sizeof(*battle_result),1)||!transfer(832,fight,sizeof(*fight),1)||!transfer(1008,call,sizeof(*call),1))goto done;
 /* Effect zero branches straight to $9056. No temporary graphics were
  * acquired here, so no attack, numeral or $9369 is pending. */
 if(!call->effect){command_request=0;command_phase=2;command_serial++;goto done;}
 ff3_command_script(battle_result,fight,call,&action_script,ff3_game_state[16]&7);
 ff3_command_animation(battle_result,fight,call,&animation_state,status_tail.layout);
#ifdef FF3_PAIRED
 animation_state.overload=call->effect==15&&fight->critical;
#endif
 magic_reflect_mask=0;
 if(casting){action_script.item=cast->item;animation_state.spell=cast->spell;animation_state.magic=cast->properties[6];animation_state.item=cast->item;
#ifdef FF3_PAIRED
  /* AA70 uses the item preparation pose, not the item name table. */
  if(casting==2)animation_state.item=1;
#endif
  if(cast->spell>=91&&cast->spell<=114&&call->effect==20){
   uint8_t n=cast->spell-91;
   animation_state.summon=1;animation_state.summon_attack=(n/3)*16+n%3;
   animation_state.spell=55-(n/3)*7;
   /* Only B658/B688/B6B0 report failure via $7E93. A resisted
    * ailment can clear every hit bit and still play its animation. */
   animation_state.magic=(n==0||n==17||n==22)&&cast->messages[0]==59;
  }
  memcpy(animation_state.numbers,cast->numbers,32);
  /* Ordinary B68D and summon rows never coexist. Keep the original
   * per-slot masks across the calculation-to-display workspace handoff. */
  magic_reflect_mask=fight->actor[0];memcpy(animation_state.rows,fight->actor+1,8);
 }
 memcpy(animation_state.previous,prior,8);memcpy(animation_state.status,prior,8);
 /* Script selection is persistent. Phase 2 still waits for cleanup,
  * even when $0D/$0E is absent or skipped on escape. */
 command_request=0;command_phase=ff3_script_commits(&action_script)?1:2;command_serial++;action_request=1;
 done:party_work=0;
}
void ff3_live_command_update(void) BANKED {command_update(0);}
static void end_turn(void){uint8_t i,n;
 if(turn_phase==6){
  n=ff3_animation_video(11,22,0);if(!n)return;if(n!=1){turn_error=10;return;}
 }else if(turn_phase==5){
  /* BA4F..BAD5: one poison script, then the common death caller. No
   * fabricated second message/script, and no second status commit. */
  if(effect_signed&&!ff3_effect_release(1)){turn_error=10;return;}
  ff3_animation_video_reset();turn_phase=6;return;
 }
 if(!transfer(0,battle_result,sizeof(*battle_result),0)){turn_error=7;return;}
 if(turn_phase==4&&!(battle_result->result&2)){
  memset(&animation_state,0,sizeof(animation_state));
  for(i=0;i<4;i++)ff3_status_normalize(battle_result->records[i][1],battle_result->records[i][2],animation_state.previous+i*2);
  n=ff3_turn_poison(battle_result,animation_state.numbers);
  for(i=0;i<4;i++)ff3_status_normalize(battle_result->records[i][1],battle_result->records[i][2],animation_state.status+i*2);
  memcpy(animation_state.dead,battle_result->dead,8);memcpy(animation_state.types,battle_result->types,8);
  animation_state.flags=64;animation_state.attacker=animation_state.targets=128;animation_state.split=255;animation_state.layout=status_tail.layout;
  if(!transfer(0,battle_result,sizeof(*battle_result),1)){turn_error=7;return;}
  if(n){
   memset(&action_script,0,sizeof(action_script));action_script.script=5;action_script.effect=23;action_script.speed=ff3_game_state[16]&7;
   memset(action_script.names,255,4);memset(action_script.messages,255,10);action_script.messages[0]=65;
   turn_phase=5;action_request=1;return;
  }
 }
 ff3_result_check(battle_result);
 if(!battle_result->result)battle_result->first&=8;
 if(!transfer(0,battle_result,sizeof(*battle_result),1)){turn_error=7;return;}
 /* Do not publish the result boundary during the final banked write. */
 if(battle_result->result){command_phase=3;turn_phase=7;}
 else{
#ifdef FF3_PAIRED
  /* A physical hit can clear confusion without a later 0D/0E.
   * The old B5B8 pose must walk home before 8096 accepts a spell.
   * The authoritative records have already been written to WRAM5.
   * Refresh can now borrow D600 without overwriting the result. */
  for(i=0;i<4;i++)if((party_motion.status[i]&8)&&!(battle_result->records[i][2]&32)){
   for(i=0;i<4;i++)ff3_status_normalize(battle_result->records[i][1],battle_result->records[i][2],animation_state.status+i*2);
   if(!ff3_live_party_refresh(animation_state.status)){turn_error=10;return;}
   break;
  }
#endif
  turn_phase=0;
 }
}

#ifdef FF3_PAIRED
/* 34/986F selects into the four resident party records. 99D4 changes
 * only the projected slot and label. 9A42 and B5BA may also return
 * reservations or restore defense. Neither needs enemy or hit scratch.
 * Keep full records for automatic actions and terrain target selection. */
static uint8_t selection_io(uint8_t write){
 const uint16_t status=offsetof(Ff3BattleResult,result),saved=offsetof(Ff3Fight,defending);
 if(!write&&!transfer(status,(uint8_t*)battle_result+status,3,0))return 0;
 return transfer(0,battle_result->records,256,write)&&
  transfer(832+saved,(uint8_t*)fight+saved,5,write);
}
#endif
void ff3_live_turn_update(void) BANKED {uint8_t op=turn_request,i,index=0,a,args[4];
#ifdef FF3_PAIRED
 uint8_t manual=0;
#endif
 if(!op||turn_error)return;
 if(!command_ready||command_error||command_phase||command_request||action_request||action_enabled||!live_ui_ready||(effect_signed&&op!=5)){turn_error=1;return;}
 if((op==1&&turn_phase)||((op==2||op==4)&&turn_phase!=1)||(op==3&&turn_phase!=2)||(op==5&&(turn_phase<4||turn_phase>6))||op>5){turn_error=2;return;}
 party_work=2;effect_freeze_cache_valid=0;ff3_native_service();
 if(op==5){turn_request=0;end_turn();goto done;}
 /* 80CF tests the order sentinel first. BA41 will read its own
  * records for poison. No action snapshot survives that handoff. */
 if(op==3){
  if(!transfer(1408,turn,18,0))goto memory_error;index=((uint8_t*)turn)[17];
  if(index>=12||turn->order[index]==255){turn_phase=4;turn_request=0;goto done;}
 }
 if(op==4&&!transfer(1496,args,4,0))goto memory_error;
#ifdef FF3_PAIRED
 manual=op==4&&args[0]!=7&&!(args[0]==4&&args[1]==11);
 /* 9777 reads just the twelve status bytes. Keep the same service
  * points per record without staging all 828 bytes of action state. */
 if(op==2){
  if(!transfer(offsetof(Ff3BattleResult,result),&battle_result->result,3,0))goto memory_error;
  for(i=0;i<12;i++)if(!transfer((uint16_t)i*64+1,battle_result->records[i]+1,1,0))goto memory_error;
 }else if(manual){
  if(!selection_io(0))goto memory_error;
 }else
#endif
 if(!transfer(0,battle_result,sizeof(*battle_result),0))goto memory_error;
 if(battle_result->result&&op!=3){turn_error=3;goto done;}
 if(op==4){
  if(!transfer(1440,collection,55,0))goto memory_error;
#ifdef FF3_PAIRED
  if(!manual)
#endif
  if(!transfer(832,fight,sizeof(*fight),0))goto memory_error;
  /* A66C returns through 986F. Keep RNG local until the collector commits. */
#ifdef FF3_PAIRED
  /* AA22 consumes its random target at selection, even if cancelled
   * by the next actor. The map belongs to the suspended field. */
  if(args[0]==4&&args[1]==11){
   for(i=0;i<4;i++){ff3_motion_rng_copy(battle_rng_cursor.variant,i*64,rng->table+(uint16_t)i*64);ff3_native_service();}
   memcpy(rng->counter,battle_rng_cursor.counter,3);
   if(!ff3_terrain_select(battle_result,rng,args+2)){
    /* A347 exhausted. Keep the actor selectable, without a stale target. */
    memcpy(battle_rng_cursor.counter,rng->counter,3);args[0]=1;
   }
  }
#endif
  if(args[0]==7){
   if(collection->phase!=FF3_PARTY_AUTO){turn_error=8;goto done;}
   for(i=0;i<4;i++){ff3_motion_rng_copy(battle_rng_cursor.variant,i*64,rng->table+(uint16_t)i*64);ff3_native_service();}
   memcpy(rng->counter,battle_rng_cursor.counter,3);
   if(!ff3_turn_auto(battle_result,rng,collection->actor)){turn_error=8;goto done;}
   collection->actor++;collection->phase=FF3_PARTY_SELECT;
  }
  if(args[0]==8){if(!ff3_collection_item(battle_result,fight,ff3_game_state+192,ff3_game_state+512+(uint16_t)collection->actor*64,collection,args[1],args[2],args[3])){turn_error=8;goto done;}}
  else if(!ff3_collection(battle_result,fight,ff3_game_state+192,collection,args[0]==7?1:args[0],args+1)){turn_error=8;goto done;}
#ifdef FF3_PAIRED
  if(manual){
   if(args[0]!=3&&!selection_io(1))goto memory_error;
  }else
#endif
  if(!transfer(0,battle_result,sizeof(*battle_result),1)||!transfer(832,fight,sizeof(*fight),1))goto memory_error;
  if(!transfer(1440,collection,55,1))goto memory_error;
  if(args[0]==7
#ifdef FF3_PAIRED
     ||(args[0]==4&&args[1]==11)
#endif
  )memcpy(battle_rng_cursor.counter,rng->counter,3);
  turn_request=0;goto done;
 }
 if(op==3){
  ff3_result_check(battle_result);
  if(battle_result->result){
   /* Only the result byte changes here. The prior script already
    * committed damage, removals and reservations to WRAM5. */
   if(!transfer(offsetof(Ff3BattleResult,result),&battle_result->result,1,1))goto memory_error;
   command_phase=3;turn_phase=7;turn_request=0;goto done;
  }
  for(i=0;i<8;i++)prior[i]=battle_result->records[i+4][51];
  if(!ff3_turn_rows(battle_result,status_tail.layout)){turn_error=11;goto done;}
  for(i=0;i<8;i++)if(prior[i]!=battle_result->records[i+4][51])if(!transfer((uint16_t)(i+4)*64+51,battle_result->records[i+4]+51,1,1))goto memory_error;
  a=turn->order[index];if(a&128){if(a>135){turn_error=4;goto done;}a=(a&7)+4;}else if(a>3){turn_error=4;goto done;}
  /* Existing executor rejects unresolved/unsupported actions. Never advance
   * this cursor or pretend poison/end-of-turn has run after a failure. */
  command_request=a+1;command_update(1);if(command_error){turn_error=5;goto done;}
  index++;if(!transfer(1425,&index,1,1))goto memory_error;turn_request=0;goto done;
 }
 for(i=0;i<4;i++){ff3_motion_rng_copy(battle_rng_cursor.variant,i*64,rng->table+(uint16_t)i*64);ff3_native_service();}
 memcpy(rng->counter,battle_rng_cursor.counter,3);
 if(op==1){
  if(!transfer(PLAN_OFFSET,enemy_plan,sizeof(*enemy_plan),0))goto memory_error;
  enemy_plan->clock++;ff3_turn_begin(battle_result);
  if(!ff3_turn_enemies(battle_result,rng,enemy_plan)){turn_error=6;goto done;}
  if(!transfer(PLAN_OFFSET,enemy_plan,2,1))goto memory_error;
  if(!transfer(0,battle_result,sizeof(*battle_result),1))goto memory_error;
  memset(collection,0,55);collection->phase=255;if(!transfer(1440,collection,55,1))goto memory_error;
 }else{
  /* Unused mailbox (255) is the legacy diagnostic caller. Once the real
   * collector starts, order cannot bypass 8096/8374 reservation return. */
  if(!transfer(1441,&i,1,0))goto memory_error;if(i!=255&&i!=FF3_COLLECTION_CONFIRMED){turn_error=8;goto done;}
  /* 80A3/8271 counts the final selected slots once, before order. */
  if(i==FF3_COLLECTION_CONFIRMED&&!(battle_result->first&128)){
   uint8_t*uses=battle_workspace.map+600;
   if(!transfer(1446,prior,4,0)||!transfer(FF3_COMMAND_USES,uses,16,0))goto memory_error;
   ff3_party_count_slots(uses,prior);
   if(!transfer(FF3_COMMAND_USES,uses,16,1))goto memory_error;
  }
  memset(turn,0,sizeof(*turn));for(i=0;i<4;i++)turn->agility[i]=ff3_game_state[280+(uint16_t)i*64];
  ff3_turn_order(battle_result,rng,turn);((uint8_t*)turn)[17]=0;
  if(!transfer(1408,turn,18,1))goto memory_error;
 }
 memcpy(battle_rng_cursor.counter,rng->counter,3);turn_phase=op;turn_request=0;goto done;
 memory_error:turn_error=7;
 done:party_work=0;
}
#ifdef FF3_PAIRED
/* 34/9369..93B6 merges E0/F0 only into bytes 1,2. The near-fatal
 * pass and 95E1 need the four HP pairs (3..6). Preserve every other
 * byte in WRAM5, especially pending MP, reservations and AI state.
 * No pointer into D600 survives the subsequent display handoff. */
static uint8_t status_io(uint8_t write){
 uint8_t i;
 uint16_t off;
 for(i=0,off=1;i<12;i++,off+=64)
  if(!transfer(off,(uint8_t*)battle_result+off,(!write&&i<4)?6:2,write))return 0;
 if(!write)return transfer(offsetof(Ff3BattleResult,actor_status),battle_result->actor_status,
   offsetof(Ff3BattleResult,script)-offsetof(Ff3BattleResult,actor_status),0);
 return transfer(offsetof(Ff3BattleResult,dead),battle_result->dead,8,1)&&
        transfer(offsetof(Ff3BattleResult,near),&battle_result->near,1,1);
}
#else
#define status_io(w) transfer(0,battle_result,sizeof(*battle_result),w)
#endif
uint8_t ff3_live_command_commit(uint8_t cannon) BANKED {
 /* Status is committed exactly at script 0D/0E after both numeral owners.
  * No outcome is published while a death-display barrier is outstanding. */
 if(command_phase!=1||!command_ready)return 0;
 if(effect_signed&&!ff3_effect_release(0)){command_error=7;return 0;}
 if(!status_io(0))return 0;
 if(!ff3_command_commit(battle_result,&animation_state,cannon)){command_error=6;return 0;}
 if(!status_io(1))return 0;
 ff3_live_ui_records((const uint8_t*)battle_result->records);
 command_phase=ff3_script_commits(&action_script)?1:2;return 1;
}
#ifdef FF3_WORLD
/* 2F/B93A inserts the chosen type at the first free position. The three
 * reserve type numbers have the same monster ID, but distinct tallies. */
uint8_t ff3_live_reinforce(void) BANKED {
 uint8_t i,n=0,slot=255,t=animation_state.mask;
 if(!command_phase)return 0;
 if(FF3_DIVIDES(scene_formation)){
  if(t>=3||message_monsters[8+t]==255)return 0;
 }else if((scene_formation!=327&&scene_formation!=340)||t<1||t>3)return 0;
 for(i=0;i<6;i++)if(status_tail.types[i]==255){if(slot==255)slot=i;}else n++;
 if(slot==255||animation_state.dead[slot])return 0;
 n++;
 if(!transfer(808+slot,&t,1,1)||!transfer(822,&n,1,1))return 0;
 message_monsters[slot]=animation_state.types[slot]=status_tail.types[slot]=t;
 return 128>>slot;
}
#endif
uint8_t ff3_live_command_remove(uint8_t mask,uint8_t reward) BANKED {uint8_t types[8],counts[4],remaining;
 if(!command_ready||(!command_phase&&turn_phase!=6))return 0;
 if(!transfer(808,types,8,0)||!transfer(1020,counts,4,0))return 0;
 if(!ff3_death_slots(types,mask,reward,counts,&remaining))return 0;
 if(!transfer(808,types,8,1)||!transfer(1020,counts,4,1)||!transfer(822,&remaining,1,1))return 0;
 memcpy(animation_state.types,types,8);memcpy(status_tail.types,types,8);return 1;
}

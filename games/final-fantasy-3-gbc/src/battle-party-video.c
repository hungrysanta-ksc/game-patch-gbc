#include <gb/gb.h>
#include <gb/cgb.h>
#ifdef FF3_SCENE_LAYOUT
#include "scene-loop.h"
#include "battle-encounter.h"
#include "battle-live-party.h"
#include "battle-live-stone.h"
#include "battle-dense-oam.h"
#include "battle-live-item-video.h"
#endif
#include <string.h>
#include "battle-party-oam.h"
#include "battle-party-video.h"
#ifdef FF3_SCENE_LAYOUT
#include "battle-live-command.h"
#include "battle-live-menu.h"
#include "battle-defeat-video.h"
#endif
#include "battle-entry.h"
#include "platform.h"
#include "memory.h"
#include "text-vblank.h"
#include "party-video-assets.h"
#ifdef FF3_EFFECTS
#include "battle-effect-freeze.h"
#include "battle-magic-video.h"
#endif
#ifdef FF3_LIVE_UI
#include "battle-live-ui.h"
#include "battle-message.h"
#include "battle-script-video.h"
#endif
#ifdef FF3_BOSS
#include "battle-boss.h"
#endif
#if defined(FF3_BOSS) || defined(FF3_SCENE_LAYOUT)
#include "battle-entry-tail.h"
extern Ff3EntryTail status_tail;
#endif
#ifdef FF3_STATUS_VIDEO
#include "battle-status-video.h"
#endif
#ifdef FF3_STONE
#include "battle-stone.h"
#endif
#ifdef FF3_RESIDENT_BG
#include "battle-resident-bg.h"
#endif
#ifdef FF3_TERRAIN
#include "battle-terrain.h"
#endif
void ff3_native_begin(void) NONBANKED;
void ff3_native_service(void) NONBANKED;
extern volatile uint16_t native_clock;
extern volatile uint8_t native_done;
#include "battle-profile.h"
#ifndef FF3_PAIRED
volatile Ff3Profile party_profile;
#endif
volatile uint8_t party_ready,party_request,party_pause=1,party_step,party_error,party_pending,party_page;
#ifdef FF3_BOSS
volatile uint16_t party_visible;
uint16_t party_frame;
#else
volatile uint8_t party_visible;
uint8_t party_frame;
#endif
volatile uint8_t party_work;
volatile uint8_t party_load_stage;
volatile uint16_t party_serial,party_prepared,party_max_prepare,party_missed,party_max_gap;
uint8_t __at(0xdc00) party_oam0[160];
uint8_t __at(0xdd00) party_oam1[160];
Ff3EntryDisplay __at(0xd000) party_motion;
Ff3PartyOam __at(0xd040) party_state;
uint8_t __at(0xd060) party_source[96];
static uint16_t last_vblank;
/* Single producer publishes this descriptor only after its shadow is ready. */
uint8_t next_page;
static uint8_t loaded;
#ifdef FF3_PAIRED
/* The first function owns SDCC's static const area. Keep the expanded
 * party directory with its two readers in 73, outside the fixed IRQ bank.
 * The linked directory is checked against every generated row. */
static const PartyVideoAsset*party_asset(Ff3Profile id){return party_assets+(id<4?id:4+(id&1));}
#else
#define party_asset(id) (party_assets+(id))
#endif
void ff3_party_copy(uint8_t bank,const void*source,void*dest,uint16_t n) NONBANKED {uint8_t saved=CURRENT_BANK;SWITCH_ROM(bank);memcpy(dest,source,n);SWITCH_ROM(saved);}
void ff3_party_palette(uint8_t bg,uint8_t first,uint8_t count,const uint8_t*data) NONBANKED {
 ff3_text_palette_range(bg,first,count,data);
}
static void refresh(void)
#ifdef FF3_SCENE_LAYOUT
NONBANKED
#endif
__naked {__asm
 .globl .refresh_OAM
 jp .refresh_OAM
 __endasm;
}
static void publish(void) NONBANKED {uint16_t gap;uint8_t ly=LY_REG;
#ifdef FF3_TERRAIN
 SCX_REG=0;
#endif
#ifdef FF3_SCENE_LAYOUT
 /* Rewind the HBlank reader on held pictures too. The first line
  * is terrain. D1FE is SCX for line 1, D1FF points at line 2. */
 {extern volatile uint8_t quake_scroll;
  if(quake_scroll&128){*(volatile uint8_t*)0xd1fe=0;*(volatile uint8_t*)0xd1ff=(quake_scroll<<1)|1;}}
 ff3_live_item_vblank();
 /* 1 publishes on this blank. A scheduled victory page retains the
  * current sprites for the earlier blanks, including the dense owner. */
 if(party_pending>1){party_pending--;ff3_dense_vblank(0);return;}
#endif
#if defined(FF3_RESIDENT_BG) && defined(FF3_TERRAIN)
 /* Transfer only to the hidden page. On a late row keep the old OAM,
  * raster plan and scroll together until both rows have been committed. */
 if(party_pending&&terrain_dma_mask){
  if(ly>=144&&ly<=145&&(STAT_REG&3)==1)ff3_terrain_publish();
  if(terrain_dma_mask){
#ifdef FF3_SCENE_LAYOUT
   ff3_dense_vblank(0);
#endif
   return;
  }
 }
#endif
#ifdef FF3_SCENE_LAYOUT
 ff3_dense_vblank(party_pending);
#endif
 if(!party_pending||ly<144||(STAT_REG&3)!=1)return;
#if defined(FF3_EFFECTS) && defined(FF3_TERRAIN)
 /* F8B0 publishes a ready OAM shadow at the next available blank.
  * Settled actions have no terrain DMA: retain time for OAM through LY148.
  * Entry/terrain work keeps its earlier two-transfer deadline. */
 if(ly>145&&(!action_enabled||terrain_dma_mask||ly>148))return;
#else
 if(ly>145)return;
#endif
#ifdef FF3_RESIDENT_BG
#ifdef FF3_TERRAIN
#ifdef FF3_SCENE_LAYOUT
 {extern volatile uint8_t quake_scroll,quake_next;if((quake_scroll^quake_next)&128)STAT_REG=quake_next&128?8:64;
#ifdef FF3_WORLD
  {extern volatile uint8_t reserve_next,reserve_active;
   if(reserve_active||reserve_next){
    reserve_active=reserve_next;STAT_REG=reserve_active?8:64;LYC_REG=11;
   }}
#endif
  if(quake_scroll||quake_next)LYC_REG=quake_next?10:11;
  quake_scroll=quake_next;
  if(quake_scroll&128)*(volatile uint8_t*)0xd1ff=(quake_scroll<<1)|1;}
#endif
 terrain_scroll=resident_scroll;
 __asm ei __endasm;
 if(terrain_fault){party_error=20+terrain_fault;party_pending=0;return;}
 LCDC_REG=(LCDC_REG&0xf7)|(resident_page?8:0);
#ifdef FF3_EFFECTS
 if(effect_signed
#ifdef FF3_SCENE_LAYOUT
 ||stone_live
#endif
 )LCDC_REG&=~16;else LCDC_REG|=16;
 if(magic_tall)LCDC_REG|=4;else LCDC_REG&=~4;
#endif
#else
 SCX_REG=resident_scroll;LCDC_REG=(LCDC_REG&0xf7)|(resident_page?8:0);
#endif
#endif
 _shadow_OAM_base=next_page?0xdd:0xdc;
 __asm di __endasm;
 refresh();DISABLE_OAM_DMA;
 /* Only HRAM DMA needs the masked interval. Counters/diagnostics below
  * must allow TIMA service or its 4096 Hz clock loses overflows. */
 __asm ei __endasm;
 party_page=next_page;party_pending=0;party_serial++;party_visible=party_frame;
 if(!party_pause){gap=sys_time-last_vblank;if(last_vblank&&gap>1){party_missed++;if(gap>party_max_gap)party_max_gap=gap;}last_vblank=sys_time;}
 __asm di __endasm;
}
#ifdef FF3_SCENE_LAYOUT
static uint8_t menu_motion_oam(uint8_t*target){
 uint8_t i,j,dx,shift=0,mask=party_motion.frame==1?15:0,back=party_state.battle_type==0x88;
 if(status_stage!=2||party_motion.ticket<2)return 0;
 /* 33/BE89 -> 32/90D8 uses a persistent OAM shadow. Start each selection
  * with all actors, then retain the unchanged six-record groups. */
 for(i=0;i<4;i++){
  dx=party_motion.x[i]-party_state.x[i];
  if(party_state.y[i]!=party_motion.y[i]||party_state.pose[i]!=party_motion.pose[i])mask|=1<<i;
  else if(dx){
   mask|=1<<i;
   /* BE89 keeps the six shape records between pose changes. Translate
    * only X, then project again so clipping and back attacks still work. */
   if(mask!=15&&!stone_live){
    uint8_t*p=party_source+i*24;
    if(back)dx=-dx;
    for(j=3;j<24;j+=4)p[j]+=dx;
    shift|=1<<i;
   }
  }
  party_state.x[i]=party_motion.x[i];party_state.y[i]=party_motion.y[i];party_state.pose[i]=party_motion.pose[i];
 }
 party_state.mirror=1; /* The command-selection owner is status stage 2. */
 memcpy(target,party_page?party_oam1:party_oam0,160);
 /* stone_live is a VRAM lifetime, including after cure, not proof of OBJ
  * borrowing. Only actual tagged slots require a complete projection.
  * Icons/party own 0..31; retained enemy residuals own 32..39. */
 if(stone_live)for(i=0;i<32;i++)if(target[i*4+3]&16){mask=15;break;}
 if(mask==15){if(!ff3_party_oam(&party_state,party_source))return 0;}
 else for(i=0;i<4;i++)if((mask&~shift)&(1<<i))if(!ff3_party_actor_oam(&party_state,i,party_source+i*24))return 0;
 ff3_native_service();
 if(mask==15){if(!ff3_party_oam_v6(party_source,back,target+32))return 0;}
 else for(i=0;i<4;i++)if(mask&(1<<i))if(!ff3_party_actor_oam_v6(party_source+i*24,back,i,target+32+i*24))return 0;
 ff3_native_service();
 if(!ff3_status_video_move_objects(target,mask))return 0;
 /* The first complete projection also removes a hand in a hidden actor's
  * slots. The remaining eight slots are retained enemy/stone residuals. */
 for(i=32;i<40;i++)if(((target[i*4+2]>=89&&target[i*4+2]<=93)||(target[i*4+2]>=58&&target[i*4+2]<=61))&&(target[i*4+3]&~32)==3)target[i*4]=0;
 ff3_live_stone_objects(target,1);return !stone_error;
}
#endif
#ifdef FF3_SCENE_LAYOUT
void ff3_dense_replace(void) BANKED;
extern uint8_t menu_step_actor(void) BANKED;
#ifdef FF3_PAIRED
void ff3_effect_wait(void) NONBANKED;
#endif
#endif
static void present(void){uint8_t i;uint16_t begin=ff3_clock_now(),elapsed;uint8_t *target;
#if defined(FF3_BOSS) || defined(FF3_SCENE_LAYOUT)
 /* Service the original OAM/status preparation boundaries in both builds.
  * Automatic status refresh must not rely on probe-held waits to refill. */
 party_work=2;ff3_native_service();
#endif
 next_page=party_page^1;
#ifdef FF3_BOSS
 /* Prefix BG scrolling may retain a page while OAM alternates. The first
  * boss update must select the inactive BG map, then publish both together.
  * OAM RAM is read only by the explicit pending-page DMA, never implicitly. */
 if(boss_started
#ifdef FF3_SCENE_LAYOUT
 &&menu_enabled!=4
#endif
 )next_page=resident_page^1;
#endif
 target=next_page?party_oam1:party_oam0;
#ifdef FF3_SCENE_LAYOUT
 /* 32/9A4E updates icons and hands, retaining the stationary actor
  * plan and enemy residuals until BE89 moves the active character. */
#ifdef FF3_PAIRED
 /* B5B8 refreshes slots in order. The first publication establishes
  * the unshifted 24-object shadow. B72B updates one slot at a time
  * until DONE restores the icon prefix. */
 if(status_stage==1&&(status_tail.chunk&128)&&status_tail.phase==FF3_TAIL_STATUS&&
    status_tail.actor&&menu_enabled==3&&!dense_state&&!stone_live){
  i=status_tail.actor;
  memcpy(target,party_page?party_oam1:party_oam0,96);
  party_state.x[i]=party_motion.x[i];party_state.y[i]=party_motion.y[i];party_state.pose[i]=party_motion.pose[i];
  if(!ff3_party_actor_oam(&party_state,i,party_source+i*24)||
     !ff3_party_actor_oam_v6(party_source+i*24,party_state.battle_type==0x88,i,target+i*24)){party_error=1;return;}
  goto projected;
 }
#endif
 if(menu_enabled==8){
  i=menu_step_actor();
  memcpy(target,party_page?party_oam1:party_oam0,160);
  memset(target+96,0,FF3_MENU_DIGITS*4);
  party_state.x[i]=party_motion.x[i];party_state.y[i]=party_motion.y[i];party_state.pose[i]=party_motion.pose[i];
  if(!ff3_party_actor_oam(&party_state,i,party_source+i*24)||
     !ff3_party_actor_oam_v6(party_source+i*24,party_state.battle_type==0x88,i,target+32)||
     !ff3_status_video_move_objects(target,1<<i)){party_error=35;return;}
  goto oam_ready;
 }
 if(dense_state==2&&(menu_enabled==1||menu_enabled==2||menu_enabled==5||menu_enabled==6||menu_enabled==9||menu_enabled==10)){
  memcpy(target,party_page?party_oam1:party_oam0,160);
  memset(target+32,0,64+FF3_MENU_DIGITS*4);
  if(!ff3_status_video_move_objects(target,0)){party_error=35;return;}
  ff3_native_service();goto oam_ready;
 }
 /* 9A4E moves a hand between steps. The NES shadow at D060 belongs to
  * the stationary party. Project it afresh: a previous hand or numeral
  * may occupy transparent GBC slots. Keep status and residual draws. */
 if(!dense_state&&!stone_live&&status_stage==2&&party_motion.ticket>=2&&
    (menu_enabled==1||menu_enabled==2||menu_enabled==6||menu_enabled==7||menu_enabled==9)){
#ifdef FF3_PAIRED
  /* 9A4E retains actor slots while 9F11 replaces the icon prefix.
   * Single-page borrowing uses 0..7 or appends after the last occupied
   * slot. Copy only when slot 31 still terminates the actor range.
   * Clipped tails, confirmation digits and hands fall back to D060. */
  const uint8_t*prev=party_page?party_oam1:party_oam0;
  if(prev[124]&&prev[126]<58){
   memcpy(target,prev+32,96);
   goto projected;
  }
#endif
  goto party_ready_oam;
 }
 if(menu_enabled==4&&!dense_state){if(!menu_motion_oam(target)){party_error=35;return;}goto oam_ready;}
#endif
 for(i=0;i<4;i++){party_state.x[i]=party_motion.x[i];party_state.y[i]=party_motion.y[i];party_state.pose[i]=party_motion.pose[i];}
 party_state.mirror=0; /* B46E keeps $98 clear throughout this prefix. */
#ifdef FF3_STATUS_VIDEO
 party_state.mirror=status_stage!=0;
#ifdef FF3_BOSS
 party_state.mirror=status_stage!=0&&status_tail.phase!=FF3_TAIL_BOSS;
#endif
 if(ff3_status_video_hold())goto party_ready_oam;
#endif
 /* AD53's first two waits precede the first AEE8 draw: retain reset-hidden
  * OAM even though logical positions/poses are already initialized. */
 if(party_motion.ticket<2)memset(party_source,0xf0,96);
 else if(!ff3_party_oam(&party_state,party_source)){party_error=1;return;}
#ifdef FF3_STATUS_VIDEO
 party_ready_oam:
 ff3_status_video_source();
#endif
#if defined(FF3_BOSS) || defined(FF3_SCENE_LAYOUT)
 ff3_native_service();
#endif
 if(!ff3_party_oam_v6(party_source,party_state.battle_type==0x88,target)){party_error=1;return;}
#ifdef FF3_PAIRED
 projected:
#endif
#if defined(FF3_BOSS) || defined(FF3_SCENE_LAYOUT)
 ff3_native_service();
#endif
#ifdef FF3_RESIDENT_BG
 ff3_resident_prepare(&party_motion,next_page,target);if(resident_error){party_error=10+resident_error;return;}
#ifdef FF3_BOSS
 party_work=1;ff3_boss_prepare(next_page,target);if(boss_error){party_error=50+boss_error;return;}
 party_work=2;ff3_native_service();
#endif
#endif
 #ifdef FF3_TERRAIN
 ff3_terrain_prepare(resident_page);
#endif
#ifdef FF3_STATUS_VIDEO
 if(!ff3_status_video_objects(target)){party_error=35;return;}
#endif
#ifdef FF3_SCENE_LAYOUT
 ff3_live_stone_objects(target,status_stage==2);if(stone_error){party_error=80+stone_error;return;}
#endif
#ifdef FF3_STONE
 if(status_stage){ff3_stone_prepare(resident_page,target);party_work=1;if(stone_error){party_error=40+stone_error;return;}}
#endif
 #ifdef FF3_LIVE_UI
 if(status_stage!=2&&party_frame)ff3_live_ui_prime();
 if(status_stage==2&&!live_ui_ready){ff3_live_ui_update();if(live_ui_error){party_error=60+live_ui_error;return;}}
#endif

#ifdef FF3_SCENE_LAYOUT
 oam_ready:
#ifdef FF3_PAIRED
 /* The bounded hand loop yields at each anchor. Finish the normal
  * third audio tick while the submitted page awaits VBlank. */
 if(menu_enabled&&menu_enabled!=3)party_work=1;
#endif
 ff3_live_menu_objects(target);
 if(dense_state==5)ff3_dense_replace();
#endif
 elapsed=ff3_clock_now()-begin;if(elapsed>party_max_prepare)party_max_prepare=elapsed;party_prepared++;party_work=0;party_pending=1;
#ifdef FF3_PAIRED
 /* The published page owns the DMA. Sleep only until it is consumed,
  * a sound request changes, or the producer needs another tick. */
 if(menu_enabled){ff3_effect_wait();return;}
#endif
 while(party_pending){ff3_native_service();__asm halt __endasm;}
}
#ifdef FF3_SCENE_LAYOUT
void ff3_party_refresh_present(void) BANKED {present();}
#endif
static void reset_motion(void){const PartyVideoAsset*a=party_asset(party_profile);
#ifdef FF3_TERRAIN
 ff3_terrain_reset();
#endif
 ff3_party_copy(a->bank,a->seed,&party_motion,sizeof(party_motion));ff3_party_copy(a->bank,a->input,&party_state,sizeof(party_state));
 party_frame=0;
#ifdef FF3_STATUS_VIDEO
 ff3_status_video_reset(party_profile);
#endif
#ifdef FF3_SCENE_LAYOUT
 if(scene_mode>=2&&!ff3_live_party_prepare()){party_error=80+live_party_error;return;}
 if(scene_mode==3){party_motion.battle_type=party_state.battle_type=encounter_type;ff3_encounter_names();if(!ff3_live_command_init()){party_error=90+command_error;return;}}
 /* 2E/9D6B..9D84 after monster graphics. Bit 6 selects the boss song. */
 if(scene_mode)ff3_scene_song((status_tail.flags&64)?((status_tail.graphic&31)==8?0x28:0x2a):0x20);
#endif
 if(!ff3_entry_start(&party_motion)){party_error=2;return;}present();
}
static void load(void){const PartyVideoAsset*a;uint8_t page;
 if(party_profile>=PARTY_PROFILES){party_error=3;return;}a=party_asset(party_profile);
#ifdef FF3_SCENE_LAYOUT
 a=party_asset(FF3_PARTY_SHARED(party_profile));
#endif
 /* A request may arrive after the main-loop work flag was sampled. Loading
  * owns the same cooperative two-tick refill contract as picture work. */
 party_work=1;
#ifdef FF3_LIVE_UI
 ff3_live_ui_reset();
 ff3_message_reset();
#endif
 /* Hide objects at VBlank before replacing their resident patterns. */
 page=party_page^1;memset(page?party_oam1:party_oam0,0,160);next_page=page;party_pending=1;
 while(party_pending){ff3_native_service();__asm halt __endasm;}
#ifdef FF3_RESIDENT_BG
 party_load_stage=1;ff3_resident_load(party_profile);if(resident_error){party_error=10+resident_error;return;}
#ifdef FF3_TERRAIN
 party_load_stage=2;ff3_terrain_load(party_profile);if(terrain_fault){party_error=20+terrain_fault;return;}
#endif
#endif
 party_load_stage=3;
#ifdef FF3_SCENE_LAYOUT
 if(scene_mode>=2){
  /* AA00 owns these 56 job tiles. Load shared resources around that range,
   * never upload a diagnostic party only to overwrite it with the live one. */
  ff3_text_rom_copy(0,0x8000,a->bank,a->tiles,16);
  ff3_text_rom_copy(0,0x8390,a->bank,a->tiles+0x390,0xc70);
 }else
#endif
 ff3_text_rom_copy(0,0x8000,a->bank,a->tiles,4096);
 ff3_party_copy(a->bank,a->palette,text_staging,32);ff3_party_palette(0,0,4,text_staging);
 loaded=1;party_work=1;party_load_stage=4;reset_motion();party_request=0;party_load_stage=0;
}
static uint8_t party_video_idle(void) NONBANKED {return !party_pending&&!party_work&&!party_request&&!party_step
#ifdef FF3_SCENE_LAYOUT
 &&!command_phase&&!command_request&&!dense_state&&!item_video_active
#endif
#ifdef FF3_LIVE_UI
 &&!action_request&&!action_enabled&&!message_request&&!live_ui_request
#endif
#ifdef FF3_EFFECTS
 &&!effect_signed&&!magic_tall
#endif
 ;}
static void party_video_leave(void) NONBANKED {
#ifdef FF3_TERRAIN
 ff3_terrain_shutdown();
#endif
#ifdef FF3_EFFECTS
 effect_freeze_cache_valid=0;resident_effect_clone_valid=0;
#endif
 loaded=0;
}
uint8_t ff3_party_video_suspend(void) NONBANKED {
 while(party_pending){ff3_native_service();__asm halt __endasm;}
 ff3_text_drain();return ff3_scene_video_detach(FF3_VIDEO_BATTLE);
}
void main(void)
#ifdef FF3_SCENE_LAYOUT
BANKED
#endif
{uint8_t i;
#ifdef FF3_SCENE_LAYOUT
 if(!scene_mode){
#endif
 ff3_platform_init();ff3_memory_init();
#ifdef FF3_SCENE_LAYOUT
 }
#endif
 cpu_fast();DISPLAY_OFF;
 memset((void*)0xddf0,0xa7,16);
 memset(&party_motion,0,sizeof(party_motion));
 memset(party_oam0,0,160);memset(party_oam1,0,160);_shadow_OAM_base=0xdc;
 memset(text_staging,0,256);VBK_REG=0;set_bkg_data(0,1,text_staging);for(i=0;i<32;i++){
  set_bkg_tiles(0,i,20,1,text_staging);
#ifdef FF3_SCENE_LAYOUT
  if(scene_mode){VBK_REG=1;set_bkg_tiles(0,i,20,1,text_staging);VBK_REG=0;ff3_native_service();}
#endif
 }
 set_bkg_palette(0,1,(const palette_color_t*)text_staging);SCX_REG=SCY_REG=0;WX_REG=167;*(volatile uint8_t*)0xff6c=0;
 /* Explicit HRAM DMA publishes the selected immutable shadow in this
  * VBlank. Disable the default extra copy, preserving timer IRQ budget. */
 if(!ff3_scene_video_attach(FF3_VIDEO_BATTLE,publish,party_video_idle,party_video_leave))party_error=5;
 ff3_text_video_init();text_idle=ff3_native_service;LCDC_REG=0x93;
#ifdef FF3_SCENE_LAYOUT
 if(!scene_mode)
#endif
 ff3_native_begin();
#ifdef FF3_TERRAIN
 ff3_terrain_init();
#endif
#ifdef FF3_SCENE_LAYOUT
#ifdef FF3_PAIRED
 if(scene_request==5){
  extern void ff3_start_menu(void) BANKED;
  party_pause=1;ff3_start_menu();
  if(defeat_error||!ff3_party_video_suspend())scene_fault=12;
  scene_request=0;return;
 }
#endif
 if(scene_mode){party_pause=1;party_profile=scene_profile;party_request=1;scene_phase=3;}
#ifdef FF3_ROUTE
 party_pause=0;
#endif
#endif
 party_ready=0xa5;
 while(1){
  /* Two-tick yield is for active picture work. Idle/finished publication
   * must refill the original three-tick queue before a costly audio tick. */
  party_work=party_request||party_step||(!party_pause&&!native_done)
#ifdef FF3_EFFECTS
   ||action_request||action_enabled
#endif
   ;ff3_native_service();
#ifdef FF3_SCENE_LAYOUT
#ifdef FF3_ROUTE
  /* The entry tail publishes the final status picture before command input. */
  if(!party_pause&&!party_request&&!party_pending&&status_stage==2){
   party_pause=1;
#ifdef FF3_WORLD
   /* 991C/A50B: no button/menu ownership until script 3, including
    * its status, numeral and death barriers, yields a result. */
   if(cannon_pending){
    cannon_pending=0;command_phase=1;action_request=1;
   }
#endif
   menu_request=1; /* menu_poll is blocked while action/command owns it */
  }
#endif
  /* Fixed-profile action resources are not a live-party action bridge. */
  if(scene_mode==2&&(action_request||message_request||live_ui_request)){party_error=85;action_request=message_request=live_ui_request=0;}
  if(scene_mode==3&&status_stage==2&&!party_request&&!party_step&&(command_request||command_phase==2))ff3_live_command_update();
  if(scene_mode==3&&status_stage==2&&!party_request&&!party_step&&turn_request)ff3_live_turn_update();
  if(scene_mode==3&&status_stage==2&&!party_request&&!party_step)ff3_live_menu_poll();
  if(scene_mode==3&&command_phase==3&&!action_request&&!action_enabled){ff3_defeat_video();if(defeat_error&&!party_error)party_error=100+defeat_error;}
  /* An outstanding action/transfer completes before ownership can leave. */
  if(scene_mode&&scene_request==2&&party_video_idle()){
   if(ff3_party_video_suspend()){scene_request=0;return;}
  }
#endif
  /* Diagnostic boundary requests; no victory/reward or field transition. */
  if(party_request==2){party_request=0;party_work=0;if(!ff3_party_video_suspend())party_error=6;}
  else if(party_request==3){party_request=0;party_work=0;if(!ff3_scene_video_attach(FF3_VIDEO_BATTLE,publish,party_video_idle,party_video_leave))party_error=7;
#ifdef FF3_TERRAIN
   if(!party_error)ff3_terrain_init();
#endif
  }
  else if(party_request)load();
#ifdef FF3_LIVE_UI
  else if((action_request|action_enabled|message_request|live_ui_request)&&live_ui_ready){ff3_script_video();}
#endif
  else if(loaded&&!party_error&&(party_step||(!party_pause&&!native_done))){
   if(party_motion.phase==FF3_ENTRY_TAIL){
#ifdef FF3_STATUS_VIDEO
    uint8_t error=ff3_status_video_advance();if(error){party_error=30+error;continue;}party_frame++;present();
#else
    reset_motion();
#endif
   }
   else {
#ifdef FF3_TERRAIN
    ff3_terrain_step(&party_motion);if(terrain_fault){party_error=20+terrain_fault;continue;}
#endif
    if(!ff3_entry_ack(&party_motion,party_motion.ticket)){party_error=4;continue;}if(party_motion.phase!=FF3_ENTRY_TAIL){party_frame++;present();}
#ifdef FF3_STATUS_VIDEO
    else {uint8_t error=ff3_status_video_advance();if(error){party_error=30+error;continue;}party_frame++;present();}
#endif
   }
   party_step=0;
  }else {__asm halt __endasm;}
 }
}

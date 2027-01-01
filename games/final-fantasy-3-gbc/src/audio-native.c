#include <gb/gb.h>
#include <gb/cgb.h>
#ifdef FF3_SCENE_LAYOUT
#include "scene-loop.h"
#include "battle-live-item-video.h"
/* Timer and bank-copy consumers also run in field mode. Never overlay this
 * ownership byte with field DATA; only its inactive descriptor is phase-owned. */
volatile uint8_t item_video_active=0;
#endif
#include <gb/isr.h>
#include <gbdk/console.h>
#include <stdio.h>
#include <string.h>
#include "audio-engine.h"
#include "audio-output.h"
#include "native-assets.h"
#include "platform.h"
#ifdef FF3_TEXT_AUDIO
#include "memory.h"
#include "text-vblank.h"
#endif
#ifdef FF3_SCENE
#include "field-scene.h"
#endif
#ifdef FF3_EXPLORATION
#include "exploration.h"
#endif
#ifdef FF3_COMPOSITION_CACHE
extern volatile uint8_t cache_request;
#ifdef FF3_SCENE_LAYOUT
/* The battle DATA arena is field state in field mode: never inspect it. */
#define AUDIO_CACHE_REQUEST (scene_video_owner==FF3_VIDEO_BATTLE&&cache_request)
#else
#define AUDIO_CACHE_REQUEST cache_request
#endif
#endif
#ifdef FF3_OPENING_VIDEO
extern volatile uint8_t scene_phase,scene_pending,transfer_pending,battle_active;
#endif
volatile uint8_t native_ready=0,native_request=0,native_argument=0,native_playing=0,native_done=0,native_busy=0,native_irq_busy=0,native_pop_enabled=1;
volatile uint16_t native_clock=0,native_max_late=0,native_underruns=0,native_pops=0;
volatile uint32_t native_ticks=0,native_events=0;
uint16_t native_source_hash=0,native_gb_hash=0;
volatile uint8_t native_consumed[12];
/* Publish an immutable completed-event snapshot. Debugger observations must
 * not require the producer to become idle at a particular timer phase. */
#ifdef FF3_TEXT_AUDIO
const uint8_t native_snapshot_bank=FF3_WRAM_DIAGNOSTICS;
static uint8_t snapshot_due;
#else
uint8_t native_snapshot[2][232];
#endif
volatile uint8_t native_published=0;
uint8_t native_queue[16][64];
volatile uint8_t native_head=0,native_tail=0;
static uint8_t irq_due,irq_write_count,irq_flags,irq_wait;
static uint8_t *slot;static uint8_t emitted,preparing,automatic,plan_index,pop_active;
static uint16_t next_vm,next_sweep,next_restore,prepare_due;
static uint32_t fraction;
static uint8_t sweep_fraction;
static const palette_color_t palette[]={RGB(28,30,29),RGB(18,22,21),RGB(9,13,14),RGB(2,4,6)};
#include "audio-native-irq.inc"
#ifdef FF3_SCENE_LAYOUT
void ff3_battle_lcd(void) NONBANKED;
ISR_VECTOR(VECTOR_STAT,ff3_battle_lcd)
#elif defined(FF3_ITEM_WINDOW)
/* Keep both absolute vector constants in one translation unit. SDCC's
 * _CABS0 sections concatenate across units and would move a second vector. */
void ff3_item_lcd(void) NONBANKED;
ISR_VECTOR(VECTOR_STAT,ff3_item_lcd)
#endif
/* Both audio builders link and verify five exact 8 KiB source banks at 1..5
 * and the 4128-byte conversion table at 6. These bounded lookups need no
 * generic range-table checks or two-byte memcpy. Keep the old checked path for
 * out-of-domain arguments, and restore the caller's bank before returning.
 * IRQ consumers never switch ROM banks. */
static uint8_t audio_byte(uint8_t bank,uint16_t offset){uint8_t saved=CURRENT_BANK,value;SWITCH_ROM(bank);value=*(const uint8_t*)(0x4000u+offset);SWITCH_ROM(saved);return value;}
uint8_t ff3_rom_byte(uint8_t source,uint16_t offset){uint8_t bank=source==9?5:source-0x35;if(source!=9&&(source<0x36||source>0x39)){ff3_error=4;return 0;}if(offset>=8192)return ff3_resource_byte(bank,offset);return audio_byte(bank,offset);}
#ifdef FF3_PAIRED
const uint8_t ff3_output_masks[24]={1,1,1,1,2,2,2,2,4,0,4,4,8,0,8,8,0,8,0,0,0,0,0,0};
#else
uint16_t ff3_pitch_lookup(uint16_t t){uint16_t value;uint8_t saved,lo,hi;const uint8_t *p;if(t>=2048){if(!ff3_resource_copy(&value,6,t*2,2))return 0;return value;}saved=CURRENT_BANK;p=(const uint8_t*)(0x4000u+t*2);SWITCH_ROM(6);lo=*p++;hi=*p;SWITCH_ROM(saved);return lo|((uint16_t)hi<<8);}
uint8_t ff3_noise_lookup(uint8_t p){if(p>=16)return ff3_resource_byte(6,4096u+p);return audio_byte(6,4096u+p);}
#endif
#if defined(FF3_PAIRED) && defined(__SDCC)
/* Rotate the old pair in registers. Pass A and E unchanged to the
 * channel sink, including repeated writes to the same register. */
void ff3_output(uint8_t reg,uint8_t value) __naked {
 reg;value;
 __asm
 ld d,a
 ld hl,#_native_source_hash+1
 ld a,(hl-)
 rla
 ld a,(hl)
 rla
 ld c,a
 inc hl
 ld a,(hl)
 rla
 xor d
 ld (hl-),a
 ld a,c
 xor e
 ld (hl),a
 ld a,d
 jp _ff3_backend_write
 __endasm;
}
#ifdef FF3_SCENE_LAYOUT
static uint8_t skipped;
/* Preserve the position of each later trigger in mixed packets. An LDH
 * to an owned HRAM byte costs exactly as much as the removed APU write. */
void ff3_gb_repeat(void) __naked {
 __asm
 .area _HRAM
_audio_pad::
 .ds 1
 .area _CODE
 ld hl,#_emitted
 ld a,(hl)
 cp #23
 jr c,93600$
 ld a,#5
 ld (#_ff3_error),a
 ret
93600$:
 inc (hl)
 add a,a
 add a,#18
 ld e,a
 ld d,#0
 ld hl,#_slot
 ld a,(hl+)
 ld h,(hl)
 ld l,a
 add hl,de
 ld (hl),#<_audio_pad
 inc hl
 ld (hl),#0
 ld hl,#_skipped
 inc (hl)
 ret
 __endasm;
}
#endif
/* A = output index, E = value. Append to the unpublished packet
 * in one pass. The timer sees FFxx offsets, diagnostics hash the
 * original index. Keep the 23-write guard before touching the slot. */
void ff3_gb_write(uint8_t reg,uint8_t value) __naked {
 reg;value;
 __asm
 ld d,a
 ld hl,#_emitted
 ld a,(hl)
 cp #23
 jr c,93701$
 ld a,#5
 ld (#_ff3_error),a
 ret
93701$:
 inc (hl)
 add a,a
 add a,#18
 ld hl,#_slot
 add a,(hl)
 ld c,a
 inc hl
 ld a,(hl)
 adc a,#0
 ld b,a
 ld a,d
 add a,#16
 ld (bc),a
 inc bc
 ld a,e
 ld (bc),a
 ld hl,#_native_gb_hash+1
 ld a,(hl-)
 rla
 ld a,(hl)
 rla
 ld c,a
 inc hl
 ld a,(hl)
 rla
 xor d
 ld (hl-),a
 ld a,c
 xor e
 ld (hl),a
 ret
 __endasm;
}
#else
void ff3_output(uint8_t reg,uint8_t value){native_source_hash=(native_source_hash<<1)|(native_source_hash>>15);native_source_hash^=((uint16_t)reg<<8)|value;ff3_backend_write(reg,value);}
void ff3_gb_write(uint8_t reg,uint8_t value){if(emitted>=23){ff3_error=5;return;}{uint8_t *pair=slot+18+emitted*2; *pair++=reg
#if defined(FF3_ITEM_WINDOW) || defined(FF3_SCENE_LAYOUT)
 +0x10 /* Resolve the FFxx register address outside the timer IRQ. */
#endif
 ;*pair=value;}emitted++;native_gb_hash=(native_gb_hash<<1)|(native_gb_hash>>15);native_gb_hash^=((uint16_t)reg<<8)|value;}
#endif
static void silence(void){NR12_REG=NR22_REG=NR32_REG=NR42_REG=0;}
#if !defined(FF3_ITEM_WINDOW) && !defined(FF3_SCENE_LAYOUT)
/* The item build owns STAT. Even an unused putchar helper pulls GBDK's
 * bitmap-console LCD vector from the archive and conflicts with that owner. */
static void text(const char *p){while(*p)putchar(*p++);}
#endif
static void command(uint8_t op,uint8_t arg){switch(op){case 2:case 3:if(!ff3_music_request(&ff3_state,arg,op==3))ff3_error=6;break;case 4:ff3_music_resume(&ff3_state);break;case 5:case 6:ff3_music_stop(&ff3_state,op==6);break;case 7:if(!ff3_audio_effect(&ff3_state,arg))ff3_error=6;break;case 8:ff3_audio_stop_effect(&ff3_state);break;default:ff3_error=6;}}
#if defined(FF3_OPENING_VIDEO) || defined(FF3_EFFECTS)
volatile uint16_t native_external_serial,native_external_tick;
volatile uint8_t native_external_op,native_external_arg;
#endif
static void put16(uint8_t at,uint16_t value){slot[at]=(uint8_t)value;slot[at+1]=value>>8;}
#if !defined(FF3_OPENING_VIDEO) && !defined(FF3_AUDIO_FAST)
static void put32(uint8_t at,uint32_t value){put16(at,(uint16_t)value);put16(at+2,(uint16_t)(value>>16));}
#else
/* Keep all twelve metadata bytes, but copy their SM83 little-endian storage
 * directly. Only the foreground producer writes these counters/hashes; the
 * timer preserves registers and cannot observe the unpublished tail slot. */
#if defined(FF3_PAIRED) && defined(FF3_SCENE_LAYOUT)
static void packet_metadata(uint8_t end,uint8_t advanced) __naked {
 end;advanced;
 __asm
 ld b,e
 ld c,a
 ; One producer, no competing writer. No 32-bit stack round trip.
 ld hl,#_native_events
 inc (hl)
 jr nz,93710$
 inc hl
 inc (hl)
 jr nz,93710$
 inc hl
 inc (hl)
 jr nz,93710$
 inc hl
 inc (hl)
93710$:
 ld hl,#_slot
 ld a,(hl+)
 ld d,(hl)
 ld e,a
 inc de
 inc de
 ld a,(#_emitted)
 ld hl,#_skipped
 cp (hl)
 jr nz,93711$
 ; No hardware writes. VM ticks and delayed snapshots still require
 ; the full record. A silent sweep/restore only advances the serial.
 ld a,b
#ifdef FF3_TEXT_AUDIO
 ld hl,#_snapshot_due
 or (hl)
#else
 or a
#endif
 jr nz,93712$
 ld (de),a
 inc de
 ld a,#128
 ld (de),a
 ret
93712$:
 xor a
93711$:
#else
static void packet_metadata(uint8_t end) __naked {
 end;
 __asm
 ld c,a
 ld hl,#_slot
 ld a,(hl+)
 ld d,(hl)
 ld e,a
 inc de
 inc de
 ld a,(#_emitted)
#endif
 ld (de),a
 inc de
 ld a,c
 ld (de),a
 inc de
 ld hl,#_native_ticks
 .rept 4
 ld a,(hl+)
 ld (de),a
 inc de
 .endm
 ld hl,#_native_events
 .rept 4
 ld a,(hl+)
 ld (de),a
 inc de
 .endm
 ld hl,#_native_source_hash
 .rept 2
 ld a,(hl+)
 ld (de),a
 inc de
 .endm
 ld hl,#_native_gb_hash
 ld a,(hl+)
 ld (de),a
 inc de
 ld a,(hl)
 ld (de),a
#ifndef FF3_SCENE
 inc de
 xor a
 ld (de),a
 inc de
 ld (de),a
#endif
 ret
 __endasm;
}
#endif
/* Publish one immutable completed-event record. Banked storage is diagnostic
 * only; it never moves the audio queue, engine or IRQ state out of fixed RAM. */
static void publish(void){uint8_t index=native_published^1;
#ifdef FF3_TEXT_AUDIO
 uint16_t offset=(uint16_t)index*FF3_WRAM_SNAPSHOT_BYTES,zero=0;
 if(!ff3_wram_copy(FF3_WRAM_DIAGNOSTICS,offset,&ff3_state,216,1)||
    !ff3_wram_copy(FF3_WRAM_DIAGNOSTICS,offset+216,slot+4,12,1)||
    !ff3_wram_copy(FF3_WRAM_DIAGNOSTICS,offset+228,(void*)&native_pops,2,1)||
    !ff3_wram_copy(FF3_WRAM_DIAGNOSTICS,offset+230,&zero,2,1)){memory_fault=1;ff3_error=27;return;}
#else
 uint8_t *p=native_snapshot[index];memcpy(p,&ff3_state,216);p+=216;memcpy(p,slot+4,12);p[12]=(uint8_t)native_pops;p[13]=native_pops>>8;
#endif
 native_published=index;
}
/* About three source ticks of lookahead absorb note/SFX decode peaks.
 * The next packet may extend this bound by one event interval. */
static uint8_t full(void){return ((native_tail+1)&15)==native_head||FF3_AUDIO_IS_AHEAD(prepare_due,ff3_clock_now());}
static void prepare(void){uint8_t end=0,advanced=0;
#if defined(FF3_PAIRED) && defined(FF3_SCENE_LAYOUT)
 skipped=0;
#endif
 slot=native_queue[native_tail];emitted=0;prepare_due=(int16_t)(next_vm-next_sweep)<=0?next_vm:next_sweep;
 if(pop_active&&(int16_t)(next_restore-prepare_due)<0)prepare_due=next_restore;
 put16(0,prepare_due);
 if(pop_active&&prepare_due==next_restore){pop_active=0;ff3_backend_restore();}
 if(prepare_due==next_sweep){ff3_backend_sweep();next_sweep+=34;sweep_fraction+=16;if(sweep_fraction>=120){sweep_fraction-=120;next_sweep++;}}
 if(prepare_due==next_vm){
  advanced=1;
  #ifdef FF3_SCENE
  ff3_scene_before(native_ticks);
  #else
  if(automatic){while(plan_index<NATIVE_PLAN_COUNT&&native_plan_ticks[plan_index]==native_ticks){command(native_plan_ops[plan_index],native_plan_args[plan_index]);plan_index++;}}
#if defined(FF3_OPENING_VIDEO) || defined(FF3_EFFECTS)
  if(native_request&&native_request!=255){command(native_request,native_argument);native_external_tick=(uint16_t)native_ticks;native_external_op=native_request;native_external_arg=native_argument;native_external_serial++;native_request=0;}
#else
  else if(native_request&&native_request!=255){command(native_request,native_argument);native_request=0;}
#endif
  #endif
  ff3_pop_seen=0;ff3_engine_tick();
  #ifdef FF3_SCENE
  ff3_scene_after(native_ticks);
  #endif
  native_ticks++;
  if(ff3_pop_seen&&native_pop_enabled){pop_active=1;next_restore=prepare_due+2;native_pops++;}
  next_vm+=FF3_LOGIC_STEP;fraction+=FF3_LOGIC_FRACTION;if(fraction>=FF3_LOGIC_DENOMINATOR){fraction-=FF3_LOGIC_DENOMINATOR;next_vm++;}
  if(automatic&&native_ticks>=NATIVE_TEST_TICKS){end=1;preparing=0;}
 }
 ff3_backend_flush(pop_active);
#if defined(FF3_PAIRED) && defined(FF3_SCENE_LAYOUT)
 packet_metadata(end,advanced);
#else
 native_events++;
 /* Write bytes 2..17 in order with a single destination cursor.
  * Leave scene shake/revision to their field owner. */
#if defined(FF3_OPENING_VIDEO) || defined(FF3_AUDIO_FAST)
 packet_metadata(end);
#else
 slot[2]=emitted;slot[3]=end;
 put32(4,native_ticks);put32(8,native_events);put16(12,native_source_hash);put16(14,native_gb_hash);
 slot[16]=slot[17]=0;
#endif
#endif
 #ifdef FF3_SCENE
 slot[16]=field_event.shake;slot[17]=field_event.revision;
 #endif
 if(platform_error)ff3_error=26;
 if(ff3_error){preparing=0;native_playing=0;TAC_REG=0;silence();return;}
 /* RAM snapshots are diagnostics, not audio work. Sample every eight logical
  * ticks; consumed output metadata still covers every queued event. */
 if(advanced&&(!(native_ticks&7)||end)){
#ifdef FF3_TEXT_AUDIO
  snapshot_due=1;
#else
  publish();
#endif
 }
 native_tail=(native_tail+1)&15;
}
static void start(uint8_t test){uint8_t i;CRITICAL{TAC_REG=0;IF_REG&=~TIM_IFLAG;native_clock=0;native_head=native_tail=0;}silence();memset(&ff3_state,0,sizeof(ff3_state));ff3_backend_reset();native_ticks=native_events=0;native_source_hash=native_gb_hash=0;native_underruns=native_pops=native_max_late=0;native_done=0;for(i=0;i<12;i++)native_consumed[i]=0;prepare_due=next_vm=0;next_sweep=34;fraction=0;sweep_fraction=16;automatic=test;plan_index=pop_active=0;preparing=native_playing=1;native_request=0;
#ifdef FF3_SCENE
ff3_scene_init();
#endif
ff3_engine_init();
#ifdef FF3_TEXT_AUDIO
snapshot_due=0;
#endif
while(preparing&&!full())prepare();
#ifdef FF3_TEXT_AUDIO
if(snapshot_due){publish();snapshot_due=0;}
#endif
if(!ff3_error)dispatch_due();if(native_playing){CRITICAL{TIMA_REG=TMA_REG=128;IF_REG&=~TIM_IFLAG;TAC_REG=5;}}}
#ifdef FF3_TEXT_AUDIO
/* Fixed-bank cooperative service. Text code may call from any mapped bank;
 * the timer consumer never calls the producer or changes ROM/WRAM banks. */
void ff3_native_service(void) NONBANKED {uint8_t op,arg;
#if defined(FF3_OPENING_VIDEO) || defined(FF3_EFFECTS)
 int16_t lead;
#endif
native_busy=1;if(native_request==255)start(1);else if(native_request&&!native_playing){op=native_request;arg=native_argument;start(0);native_request=op;native_argument=arg;}while(preparing
#if !defined(FF3_OPENING_VIDEO) && !defined(FF3_EFFECTS)
 &&!full()
#endif
 ){
#ifdef FF3_EXPLORATION
 /* The original field loop services sound once around its frame work
  * (3F/E1E1..E201), not until a future queue is full. Keep two source ticks
  * ahead before yielding to a due or already-dirty picture. Test before
  * prepare(): testing after it forced one more costly tick at every yield. */
 if(
#ifdef FF3_SCENE_LAYOUT
    scene_video_owner==FF3_VIDEO_FIELD&&
#endif
    field.ready&&!field.pause&&!field.mode&&
    (field.render_dirty||(int16_t)(ff3_clock_now()-field.deadline)>=0)&&
    (int16_t)(prepare_due-ff3_clock_now())>136)break;
#endif
#ifdef FF3_OPENING_VIDEO
 /* Keep the established three-tick budget and completed-wait-only yield.
  * One atomic clock sample serves both decisions. Check its lead before
  * reading the caller's flags; no packet or pending command is skipped. */
 if(((native_tail+1)&15)==native_head)break;
 lead=(int16_t)(prepare_due-ff3_clock_now());
 if(lead>FF3_AUDIO_AHEAD)break;
 if(lead>136&&cache_request&&!native_request&&!battle_active&&
    ((text_transfer_busy&&!transfer_pending)||(scene_phase==4&&!scene_pending)))break;
#endif
#ifdef FF3_EFFECTS
 /* One atomic clock sample for queue bounds and cooperative yield. Preserve
  * both existing thresholds; do not reduce audio lookahead or skip packets. */
 if((uint8_t)((native_tail+1u)&15u)==native_head)break;
 lead=(int16_t)(prepare_due-ff3_clock_now());
 /* Value 1 is a short cooperative render yield; value 2 owns a long
  * preparation batch. Keep its established full three-tick reserve, as
  * the stone/boss cache path does below, before entering that batch. */
 if((uint16_t)lead<0x8000u&&(uint16_t)lead>((AUDIO_CACHE_REQUEST
#ifdef FF3_SCENE_LAYOUT
 &&cache_request==1
#endif
 )?136u:
#ifdef FF3_ROUTE
 /* Command resolution and survivor rebuilds can outlast a normal
  * picture. Reserve one additional VM tick for those batches only. */
 (scene_video_owner==FF3_VIDEO_BATTLE&&cache_request==3)?274u:
#endif
 FF3_AUDIO_AHEAD))break;
#endif
#if defined(FF3_COMPOSITION_CACHE) && !defined(FF3_OPENING_VIDEO) && !defined(FF3_EFFECTS)
 /* Same two-tick cooperative yield used by exploration. Do not hold a due
  * display update hostage to repeatedly refilling the third lookahead tick. */
 #if defined(FF3_STONE) || defined(FF3_BOSS)
 /* Resident stone/boss work reserves value 2 for the existing three-tick
  * target. Two ticks alone do not cover source OAM/status plus a costly tick. */
 if(cache_request==1&&(int16_t)(prepare_due-ff3_clock_now())>136)break;
 #else
 if(cache_request&&(int16_t)(prepare_due-ff3_clock_now())>136)break;
 #endif
#endif
 prepare();
 }
 /* Diagnostics must not extend the refill loop by consuming its queue lead.
  * Publish the latest completed event only after refill/yield. All consumed
  * events are still observed independently; no game tick is skipped. */
 if(snapshot_due&&!text_transfer_busy
#ifdef FF3_SCENE_LAYOUT
  /* WRAM2 diagnostic copies mask IE and switch out the per-line D100
   * table. Coalesce snapshots only. TIMA, mixing and output stay live. */
  &&!(STAT_REG&8)
#ifdef FF3_PAIRED
  /* DC reads the live D000 map and D260 CHR over several HBlanks.
   * Switching to WRAM2 even for one diagnostic chunk would let the
   * DMA controller pick up a different 16-byte block. Only the
   * observation can wait. Keep producing and mixing sound above. */
  &&HDMA5_REG==255
#endif
#endif
#ifdef FF3_COMPOSITION_CACHE
  &&!AUDIO_CACHE_REQUEST
#endif
#ifdef FF3_EXPLORATION
  /* Diagnostic copies are lower priority than a due movement picture.
   * Require ~4.9ms until its logic deadline; coalesce pending observations
   * under load. This never coalesces music/game ticks or output packets. */
  &&(
#ifdef FF3_SCENE_LAYOUT
     scene_video_owner!=FF3_VIDEO_FIELD||
#endif
     !field.ready||field.pause||field.mode||(!field.speed&&(int16_t)(field.deadline-ff3_clock_now())>20))
#endif
 ){publish();snapshot_due=0;}
 native_busy=0;}
void ff3_native_begin(void) NONBANKED {uint8_t i;NR52_REG=128;NR50_REG=0x77;NR51_REG=0xff;NR10_REG=0;NR30_REG=0;for(i=0;i<16;i++)((volatile uint8_t*)0xff30)[i]=ff3_resource_byte(6,4112u+i);NR30_REG=128;silence();set_interrupts(VBL_IFLAG|TIM_IFLAG);native_busy=1;
#ifdef FF3_SCENE_LAYOUT
scene_audio_boots++;
/* Legacy diagnostics choose their startup schedule by active display owner.
 * Compile-time field support does not make a battle boot a silent field boot. */
/* The cold save menu starts before either video owner attaches.
 * A live route must never run the standalone diagnostic sound plan. */
start(scene_mode!=3&&scene_video_owner!=FF3_VIDEO_FIELD);
#elif defined(FF3_EXPLORATION)
start(0);
#else
start(1);
#endif
native_busy=0;native_ready=0xa5;}
#else
void main(void){uint8_t i,keys,old=0,pressed,frame=0,selection=0x20,mode=0,op,arg;ff3_platform_init();cpu_fast();set_bkg_palette(0,1,palette);NR52_REG=128;NR50_REG=0x77;NR51_REG=0xff;NR10_REG=0;NR30_REG=0;for(i=0;i<16;i++)((volatile uint8_t*)0xff30)[i]=ff3_resource_byte(6,4112u+i);NR30_REG=128;silence();
#ifndef FF3_SCENE
text("FF3 NATIVE AUDIO\nORIGINAL ROM DATA\n\nSONG 32\n\nA REQUEST B STOP\nL/R SELECT ID\nSELECT SONG/SFX\nUP FADE DOWN RESUME\nSTART AUTO CHECK\n\n65 SONGS / 97 SFX\n");set_bkg_palette(0,1,palette);SHOW_BKG;DISPLAY_ON;
#else
ff3_scene_video_init();
#endif
 set_interrupts(VBL_IFLAG|TIM_IFLAG);native_busy=1;
#ifdef FF3_SCENE
start(1);
#else
start(0);
#endif
native_busy=0;native_ready=0xa5;
 while(1){native_busy=1;if(native_request==255)start(1);else if(native_request&&!native_playing){op=native_request;arg=native_argument;start(0);native_request=op;native_argument=arg;}
  while(preparing&&!full()){prepare();
#ifdef FF3_SCENE
   /* Let a pending display frame run once at least one source tick of audio
    * is queued. Filling the entire lookahead first can starve rendering. */
   if(frame!=(uint8_t)sys_time&&(int16_t)(prepare_due-ff3_clock_now())>68)break;
#endif
  }native_busy=0;
  if(frame!=(uint8_t)sys_time){frame=(uint8_t)sys_time;ff3_platform_check();keys=joypad();pressed=keys&~old;old=keys;
   #ifdef FF3_SCENE
   ff3_scene_render();
   if(pressed&J_START)native_request=255;
   #else
   if(pressed&J_SELECT){mode^=1;selection=0;}
   if(pressed&J_RIGHT)selection=(selection+1)%(mode?97:65);if(pressed&J_LEFT)selection=selection?selection-1:(mode?96:64);
   if(pressed&(J_SELECT|J_RIGHT|J_LEFT)){gotoxy(0,3);text(mode?"SFX  ":"SONG ");putchar('0'+selection/10);putchar('0'+selection%10);}
   if(pressed&J_A){automatic=0;native_argument=selection;native_request=mode?7:2;}
   if(pressed&J_B){automatic=0;native_request=mode?8:5;}
   if(pressed&J_UP){automatic=0;native_request=6;}if(pressed&J_DOWN){automatic=0;native_request=4;}
   if(pressed&J_START)native_request=255;
   #endif
  }
  __asm halt __endasm;
 }
}
#endif

#ifdef FF3_PAIRED
/* B7A9 and BCB1 wait for the issued picture, while the independent
 * TIMA consumer drains the queue. Poll the producer at its next due
 * threshold, not after every timer IRQ. The effect owners enter
 * with work=2 (205 ticks) or work=3 (274). A request always wins.
 * No deadline survives a poll, a page flip or a change of owner. */
extern volatile uint8_t party_pending;
void ff3_effect_wait(void) NONBANKED {
 uint16_t wake;uint8_t waiting;
 while(party_pending){
  ff3_native_service();
  if(!party_pending)return;
  /* A posted request still awaiting the next VM tick cannot be
   * consumed by polling the same full queue on each timer IRQ.
   * A new request or changed mailbox still wakes us immediately. */
  waiting=native_request;
  wake=prepare_due-(cache_request==3?274u:FF3_AUDIO_AHEAD);
  do{__asm halt __endasm;}
  while(party_pending&&native_request==waiting&&(int16_t)(wake-ff3_clock_now())>0);
 }
}
#endif

#ifdef FF3_PAIRED
/* Only called from incremental BB13 while the battle owns cache_request.
 * Match service() exactly. Never postpone a mailbox or a due refill. */
uint8_t ff3_wipe_audio_due(void) NONBANKED {
 return native_request||(int16_t)(prepare_due-ff3_clock_now())<=
  (cache_request==1?136:cache_request==3?274:(int16_t)FF3_AUDIO_AHEAD);
}
#endif

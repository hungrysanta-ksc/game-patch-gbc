#include <gb/cgb.h>
#include <string.h>
#include "battle-terrain.h"
#include "terrain-assets.h"
#include "text-vblank.h"
#include "memory.h"
#include "platform.h"
#ifdef FF3_SCENE_LAYOUT
#include "battle-dense-oam.h"
volatile uint8_t quake_scroll,quake_next;
#ifdef FF3_PAIRED
extern volatile uint8_t final_drop;
#endif
#include "battle-live-item-video.h"
#endif
void ff3_native_service(void) NONBANKED;
volatile uint8_t terrain_fault,terrain_scroll;
volatile uint16_t terrain_max_step;
uint8_t __at(0xd0c0) terrain_masked[64];
uint8_t __at(0xd100) terrain_source[256];
uint8_t __at(0xd500) terrain_pixels[TERRAIN_TILES*16];
static uint8_t dirty[2];
uint8_t terrain_active_profile,terrain_base_tile;
static const uint8_t *terrain_binding_ptr,*terrain_luts_ptr;
static uint8_t terrain_batch;
/* Fixed D0C0 source and D500 destination pages; the compiler bounds every
 * record. Apply exactly the same bit-selection LUT as the host oracle. */
static void apply_batch(void) __naked {__asm
 ld hl,#_terrain_binding_ptr
 ld a,(hl+)
 ld h,(hl)
 ld l,a
001$:
 ld a,(hl+)
 add a,#0xc0
 ld e,a
 ld d,#0xd0
 ld a,(de)
 ld b,a
 ld a,(hl+)
 ld e,a
 inc hl
 ld a,(hl+)
 cpl
 ld c,a
 ld d,#0xd5
 ld a,(de)
 and c
 ld c,a
 push de
 ld a,(hl+)
 push hl
 ld h,a
 ld l,b
 ld a,(_terrain_luts_ptr)
 add a,l
 ld l,a
 ld a,(_terrain_luts_ptr+1)
 adc a,h
 ld h,a
 ld a,(hl)
 or c
 pop hl
 pop de
 ld (de),a
 ld a,(_terrain_batch)
 dec a
 ld (_terrain_batch),a
 jr nz,001$
 ld a,l
 ld (_terrain_binding_ptr),a
 ld a,h
 ld (_terrain_binding_ptr+1),a
 ret
 __endasm;
}
#ifdef FF3_SCENE_LAYOUT
/* One raw STAT owner. Terrain and dense-number publication keep their
 * existing plans; the footer's short HBlank path bypasses callback-list
 * overhead. Field owns no STAT interrupt and teardown clears IE/STAT. */
#ifdef FF3_WORLD
extern volatile uint8_t reserve_active;
#endif
void ff3_battle_lcd(void) NONBANKED __naked {__asm
 push af
 ; One mode-0 interrupt per visible line. Publish the prefetched
 ; displacement first. Sampling LY and mode separately races the
 ; mode-0 -> mode-2 edge when TIMA was already entering its handler.
 ldh a,(_STAT_REG)
 bit 3,a
 jr z,94409$
#ifdef FF3_WORLD
 ld a,(_reserve_active)
 or a
 jr z,94411$
 push hl
 ld l,a
 ldh a,(_LY_REG)
 cp #106
 jr nc,94412$
 add a,l
 ld l,a
 ld h,#0xd8
 ldh a,(_LCDC_REG)
 and #0xf7
 or (hl)
 ldh (_LCDC_REG),a
94412$:
 pop hl
 pop af
 reti
94411$:
#endif
 ld a,(#0xd1fe)
 ldh (_SCX_REG),a
 push hl
 ld hl,#0xd1ff
 ld a,(hl)
 and #127
 cp #104
 jr nc,94410$
 ld a,(hl)
 inc (hl)
 ld l,a
 ld a,(hl)
 ld (#0xd1fe),a
94410$:
 pop hl
 pop af
 reti
94409$:
#ifdef FF3_PAIRED
 ld a,(_scene_video_owner)
 dec a
 jp z,_ff3_valley_lcd
#endif
 ld a,(_item_video_active)
 cp #1
 jr nz,94401$
 ldh a,(_LYC_REG)
 cp #105
 jp z,_ff3_live_item_lcd
 ld a,(_dense_state)
 cp #2
 jr nc,94401$
 ld a,#105
 ldh (_LYC_REG),a
94401$:
 ld a,(_dense_state)
 cp #2
 jr c,94402$
 ; Quake owns the two viewport edges even with a tall spill plan.
 ldh a,(_LYC_REG)
 cp #10
 jr z,94402$
 cp #104
 jr z,94402$
 push bc
 push de
 push hl
 call _ff3_dense_lcd
 di
 pop hl
 pop de
 pop bc
 pop af
 reti
94402$:
 ld a,(_quake_scroll)
 or a
 jr z,94403$
 ; Arm one line early to absorb timer IRQ latency. Write only after
 ; the last terrain / monster pixel. Two lines fit one timer period.
 ldh a,(_LYC_REG)
 cp #10
 jr nz,94404$
 ld a,#104
 ldh (_LYC_REG),a
94405$:
 ldh a,(_LY_REG)
 cp #11
 jr c,94405$
 jr nz,94406$
 ldh a,(_STAT_REG)
 and #3
 jr nz,94405$
94406$:
 ld a,(_dense_state)
 cp #2
 jr c,94408$
 ld a,(_dense_records)
 ldh (_LYC_REG),a
94408$:
#ifdef FF3_PAIRED
 .globl _resident_page
 ; BF93 owns the existing quake split. Only the enemy page descends.
 ld a,(_final_drop)
 or a
 jr z,94420$
 ldh (_SCY_REG),a
 ld a,(_resident_page)
 or a
 ldh a,(_LCDC_REG)
 jr nz,94430$
 or #8
 jr 94440$
94430$:
 and #0xf7
94440$:
 ldh (_LCDC_REG),a
94420$:
#endif
 ld a,(_quake_scroll)
 ldh (_SCX_REG),a
 pop af
 reti
94404$:
 ld a,#10
 ldh (_LYC_REG),a
94407$:
 ldh a,(_LY_REG)
 cp #105
 jr c,94407$
 jr nz,94403$
 ldh a,(_STAT_REG)
 and #3
 jr nz,94407$
94403$:
#ifdef FF3_PAIRED
 ld a,(_final_drop)
 or a
 jr z,94421$
 xor a
 ldh (_SCY_REG),a
 ld a,(_resident_page)
 or a
 ldh a,(_LCDC_REG)
 jr z,94431$
 or #8
 jr 94441$
94431$:
 and #0xf7
94441$:
 ldh (_LCDC_REG),a
94421$:
#endif
 ld a,(_terrain_scroll)
 ldh (_SCX_REG),a
 pop af
 reti
 __endasm;
}
void ff3_terrain_init(void) NONBANKED {CRITICAL{LYC_REG=11;STAT_REG=0x40;IE_REG|=LCD_IFLAG;}}
void ff3_terrain_shutdown(void) NONBANKED {ff3_scene_lcd_stop();item_video_active=quake_scroll=quake_next=0;}
#else
static void raster(void) NONBANKED {SCX_REG=terrain_scroll;}
static uint8_t terrain_registered;
void ff3_terrain_init(void) NONBANKED {
 CRITICAL{IE_REG&=~LCD_IFLAG;}
 if(!terrain_registered){add_LCD(raster);add_LCD(nowait_int_handler);terrain_registered=1;}
 CRITICAL{LYC_REG=11;STAT_REG=0x40;IE_REG|=LCD_IFLAG;}
}
void ff3_terrain_shutdown(void) NONBANKED {
 ff3_scene_lcd_stop();
 if(terrain_registered){remove_LCD(raster);remove_LCD(nowait_int_handler);terrain_registered=0;}
}
#endif
void ff3_terrain_reset(void) NONBANKED {memset(terrain_pixels,0,sizeof(terrain_pixels));dirty[0]=dirty[1]=3;}
#ifndef FF3_SCENE_LAYOUT
void ff3_terrain_load(Ff3Profile profile) NONBANKED {uint8_t saved=CURRENT_BANK,page,bank,i,row,offset;const TerrainAsset*a;
 if(profile>=TERRAIN_PROFILES){terrain_fault=1;return;}terrain_active_profile=profile;a=terrain_assets+profile;terrain_base_tile=a->base;
 if(terrain_base_tile>236){terrain_fault=2;return;}
 SWITCH_ROM(a->bank);memcpy(terrain_source,a->source,256);SWITCH_ROM(saved);
 memset((void*)0xd5a0,0xa8,16);ff3_terrain_reset();
 for(page=0;page<2;page++)for(bank=0;bank<2;bank++){
  memset(text_staging,0,64);offset=terrain_base_tile+page*TERRAIN_TILES;
  for(row=0;row<2;row++){
   ff3_native_service();SWITCH_ROM(a->bank);
   for(i=0;i<20;i++)text_staging[row*32+i]=bank?a->attributes[row*20+i]:a->map[row*20+i]+offset;
   SWITCH_ROM(saved);
  }
  ff3_text_copy(bank,page?0x9c00:0x9800,text_staging,64);ff3_native_service();
 }
}
#endif
void ff3_terrain_step(const Ff3EntryDisplay*s) NONBANKED {uint8_t saved=CURRENT_BANK,row,n;uint16_t at,end,begin,elapsed;const TerrainAsset*a=terrain_assets+terrain_active_profile;
 if(s->phase!=FF3_ENTRY_TERRAIN)return;begin=ff3_clock_now();
 if(!ff3_entry_terrain(s,terrain_source,terrain_masked)){terrain_fault=3;return;}
 row=s->row;SWITCH_ROM(a->bank);at=(uint16_t)a->spans[row*2]|((uint16_t)a->spans[row*2+1]<<8);end=(uint16_t)a->spans[row*2+2]|((uint16_t)a->spans[row*2+3]<<8);
 terrain_binding_ptr=a->bindings+at;terrain_luts_ptr=a->luts;
 while(at<end){n=end-at>160?32:(end-at)/5;terrain_batch=n;apply_batch();at+=(uint16_t)n*5;
  SWITCH_ROM(saved);ff3_native_service();SWITCH_ROM(a->bank);
 }SWITCH_ROM(saved);
 if(row<2){dirty[0]|=1<<row;dirty[1]|=1<<row;}
 elapsed=ff3_clock_now()-begin;if(elapsed>terrain_max_step)terrain_max_step=elapsed;
}
uint8_t terrain_dma_mask;
static uint8_t terrain_dma_hi0,terrain_dma_lo0,terrain_dma_hi1,terrain_dma_lo1;
void ff3_terrain_prepare(uint8_t page) NONBANKED {uint16_t dest;
 if(page>1){terrain_fault=4;return;}
 dest=0x8000+((uint16_t)terrain_base_tile+page*TERRAIN_TILES)*16;
 terrain_dma_hi0=dest>>8;terrain_dma_lo0=dest;dest+=TERRAIN_TILES*8;
 terrain_dma_hi1=dest>>8;terrain_dma_lo1=dest;
 terrain_dma_mask=dirty[page];dirty[page]=0;
}
#ifdef FF3_STONE
void ff3_terrain_base_cell(uint8_t x,uint8_t y,uint8_t*out) NONBANKED {uint8_t saved=CURRENT_BANK,t;const TerrainAsset*a=terrain_assets+terrain_active_profile;
 SWITCH_ROM(a->bank);t=a->map[y*20+x];out[16]=a->attributes[y*20+x];SWITCH_ROM(saved);memcpy(out,terrain_pixels+(uint16_t)t*16,16);
}
void ff3_terrain_base_row(uint8_t page,uint8_t row,uint8_t*out) NONBANKED {uint8_t saved=CURRENT_BANK,i;const TerrainAsset*a=terrain_assets+terrain_active_profile;
 memset(out,0,64);SWITCH_ROM(a->bank);for(i=0;i<20;i++){out[i]=a->map[row*20+i]+terrain_base_tile+page*TERRAIN_TILES;out[32+i]=a->attributes[row*20+i];}SWITCH_ROM(saved);
}
#endif
/* The descriptor is immutable before pending publication. Keep register setup
 * and each row DMA bounded; permit TIMA between the two chunks. The
 * inactive page survives a missed deadline. Retire each successful row
 * before enabling TIMA so the next VBlank can resume at the first unsent row. */
void ff3_terrain_publish(void) NONBANKED __naked {__asm
 ei
 ld a,(_terrain_dma_mask)
 bit 0,a
 jr z,002$
 di
 ldh a,(#0x44)
 cp #144
 jr c,009$
 cp #150
 jr nc,009$
 ld a,#1
 ldh (#0x4f),a
 ld a,#0xd5
 ldh (#0x51),a
 xor a
 ldh (#0x52),a
 ld a,(_terrain_dma_hi0)
 ldh (#0x53),a
 ld a,(_terrain_dma_lo0)
 ldh (#0x54),a
#ifdef FF3_WORLD
 ld a,#7
#else
 ld a,#4
#endif
 ldh (#0x55),a
 xor a
 ldh (#0x4f),a
 ld hl,#_terrain_dma_mask
 res 0,(hl)
 ei
002$:
 ld a,(_terrain_dma_mask)
 bit 1,a
 jr z,003$
 di
 ldh a,(#0x44)
 cp #144
 jr c,009$
 cp #150
 jr nc,009$
 ld a,#1
 ldh (#0x4f),a
 ld a,#0xd5
 ldh (#0x51),a
#ifdef FF3_WORLD
 ld a,#0x80
#else
 ld a,#0x50
#endif
 ldh (#0x52),a
 ld a,(_terrain_dma_hi1)
 ldh (#0x53),a
 ld a,(_terrain_dma_lo1)
 ldh (#0x54),a
#ifdef FF3_WORLD
 ld a,#7
#else
 ld a,#4
#endif
 ldh (#0x55),a
 xor a
 ldh (#0x4f),a
 ei
003$:
 xor a
 ld (_terrain_dma_mask),a
 ret
009$:
 ei
 ret
 __endasm;
}

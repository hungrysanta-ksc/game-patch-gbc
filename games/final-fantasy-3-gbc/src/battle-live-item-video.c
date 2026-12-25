#pragma bank 204
#include <gb/cgb.h>
#include <string.h>
#include "battle-live-item-video.h"
#include "battle-resident-bg.h"
#include "battle-live-stone.h"
#include "battle-effect-freeze.h"
#include "battle-dense-oam.h"
#include "text-vblank.h"
#include "memory.h"
void ff3_native_service(void) NONBANKED;
volatile Ff3ItemVideo __at(0xd0c0) item_video;
/* Keep UI row 13 (112..131), stone (64..103), hands, weapon and number
 * OBJ immutable. Signed BG addressing makes these 150 cells available
 * without borrowing enemy bank 1 or changing any original glyph. */
/* The first two slots retain the old UI's row/column layout below row 13.
 * Opening can replace those rows in place without showing shuffled tiles. */
static uint8_t tile(uint8_t slot,uint8_t row,uint8_t x){uint8_t n;
 if(slot<2)return (row?112+row*20:0)+slot*10+x;
 n=20+row*10+x;return n<64?n:n+40;
}
uint8_t ff3_live_item_column(uint8_t slot,uint8_t row,const uint8_t*data) BANKED {
 uint8_t x=0,n=10,t,part;uint16_t address;
 while(n){part=slot==2&&row==4&&!x?4:n;
  t=tile(slot,row,x);address=t<128?0x9000+(uint16_t)t*16:0x8000+(uint16_t)t*16;
  ff3_text_copy(0,address,data,(uint16_t)part*16);
  x+=part;n-=part;data+=(uint16_t)part*16;ff3_native_service();
 }return !item_video.error;
}
uint8_t ff3_live_item_open(void) BANKED {
 uint16_t offset;
 if(item_video_active||effect_signed||(dense_state&&dense_state!=2))return 0;
 memset((void*)&item_video,0,sizeof(item_video));effect_freeze_cache_valid=0;
 /* NES 34/8EB0 changes the nametable while glyph CHR remains resident.
  * Our proportional Hangul borrows 80 composed UI cells instead. Retain
  * exactly those live cells once, not another composition of their text.
  * WRAM5 [1600,2880) belongs to this open/close interval only; row 13 and
  * its stone boundary are never borrowed. No field/effect cache aliases. */
 for(offset=0;offset<1280;offset+=128){
  ff3_effect_read(0,0x8840+offset,text_staging,128);
  if(!ff3_wram_copy(5,1600+offset,text_staging,128,1)){item_video.error=2;return 0;}
  ff3_native_service();
 }
 /* Both unused map tails have identical attributes; only 160 map IDs
  * change per movement. Visible battlefield rows 0..17 never change. */
 memset(text_staging,3,160);ff3_text_copy(1,0x9a40,text_staging,160);
 memset(text_staging,3,160);ff3_text_copy(1,0x9e40,text_staging,160);return 1;
}
uint8_t ff3_live_item_map(uint8_t a,uint8_t b,uint8_t c,uint8_t direction) BANKED {
 uint8_t row,x,slot,page=item_video_active?(item_video.page^8):0;
 for(row=0;row<5;row++){
  for(x=0;x<32;x++){slot=x<10?a:x<20?b:c;text_staging[row*32+x]=tile(slot,row,x<10?x:x<20?x-10:x<30?x-20:x-30);if(!(x&7))ff3_native_service();}
 }
 ff3_text_copy(0,page?0x9e40:0x9a40,text_staging,160);ff3_native_service();
 item_video.next_page=page;item_video.next_x=direction==2?80:0;
 item_video.right=direction==1;item_video.next_step=direction?1:0;
 item_video.pending=1;if(!item_video_active)item_video_active=2;
 while(item_video.pending||item_video.step){ff3_native_service();__asm halt __endasm;}
 return !item_video.error;
}
void ff3_live_item_close(void) BANKED {
 uint16_t offset;
 if(!item_video_active)return;item_video.stop=1;
 while(item_video_active){ff3_native_service();__asm halt __endasm;}
 /* B1B0/B1B3: finish the item map/scroll owner before returning to the
  * command window. The existing collector updates only changed labels/HP
  * afterwards. A second close (medicine target confirmation) is a no-op. */
 for(offset=0;offset<1280;offset+=128){
  if(!ff3_wram_copy(5,1600+offset,text_staging,128,0)){item_video.error=3;return;}
  ff3_text_copy(0,0x8840+offset,text_staging,128);ff3_native_service();
 }
 effect_freeze_cache_valid=0;
}
/* Original 35/B301 and B3B8: six VBlank scroll publications. The producer
 * has already drawn only the incoming column; no glyph/map copy here. */
void ff3_live_item_vblank(void) NONBANKED {
 uint8_t step,x;if(!item_video_active)return;
 SCY_REG=0;LCDC_REG=(LCDC_REG&0xe7)|(resident_page?8:0)|(stone_live?0:16);
 LYC_REG=11;STAT_REG=0x40;
 if(item_video.stop){item_video_active=0;return;}
 if(item_video.pending){item_video.x=item_video.next_x;item_video.page=item_video.next_page;item_video.step=item_video.next_step;item_video.pending=0;item_video_active=1;}
 step=item_video.step;if(step){x=step==1?13:step==2?27:step==3?40:step==4?53:step==5?67:80;item_video.x=item_video.right?x:80-x;item_video.step=step==6?0:step+1;}
 item_video.lower=(LCDC_REG&0xe7)|item_video.page;
}
/* LYC105 starts before pixel transfer. Wait at most this one scanline,
 * then publish immediately in its HBlank. Two IRQ dispatches were too
 * close to the short hand/party scanline's end. No packet/VRAM work here;
 * the bounded masked interval is shorter than a 4096-Hz timer period. */
void ff3_live_item_lcd(void) NONBANKED __naked {__asm
 ldh a,(_LY_REG)
 cp #105
 jr nz,94302$
94300$:
 ldh a,(_STAT_REG)
 and #3
 jr nz,94300$
 ldh a,(_LY_REG)
 cp #105
 jr nz,94302$
 ld a,(_item_video)
 ldh (_SCX_REG),a
 ld a,#40
 ldh (_SCY_REG),a
 ld a,(_item_video+10)
 ldh (_LCDC_REG),a
 pop af
 reti
94302$:
 ldh a,(_LY_REG)
 or #0x80
 ld (_item_video+8),a
 pop af
 reti
 __endasm;
}

#ifndef FF3_LIVE_ITEM_VIDEO_H
#define FF3_LIVE_ITEM_VIDEO_H
#include <gb/gb.h>
/* Entry's terrain mask is dead during selection. IRQs read this bank-1
 * descriptor only while item_video_active owns it. No new frame buffer. */
typedef struct {uint8_t x,page,next_x,next_page,pending,step,right,stop,error,next_step,lower;} Ff3ItemVideo;
extern volatile Ff3ItemVideo __at(0xd0c0) item_video;
extern volatile uint8_t item_video_active;
void ff3_live_item_vblank(void) NONBANKED;
void ff3_live_item_lcd(void) NONBANKED;
void ff3_live_item_close(void) BANKED;
uint8_t ff3_live_item_open(void) BANKED;
uint8_t ff3_live_item_column(uint8_t slot,uint8_t row,const uint8_t*data) BANKED;
uint8_t ff3_live_item_map(uint8_t a,uint8_t b,uint8_t c,uint8_t direction) BANKED;
#endif

#ifndef FF3_BATTLE_LIVE_UI_H
#define FF3_BATTLE_LIVE_UI_H
#include <gb/gb.h>
/* Display-boundary ABI: 1=open, 2=close, 3=HP row. Glyph handles refer to
 * the checked private dictionary. No battle result is calculated here. */
/* The original actor/target boxes overlap the middle message at x=48.
 * Six Korean syllables plus one gap fit in 44px by using the seven
 * ink columns already present in each glyph. No resampling. */
#ifdef FF3_WORLD
#define FF3_WIDE_NAME(i,n) (((i)==0||(i)==2)&&(n)>7)
#define FF3_NAME_STYLE(i,n) (((i)==0||(i)==2)?((n)>=7?2:3):0)
#define FF3_TIGHT_NAME(i,n) (((i)==0||(i)==2)&&(n)>=7)
#else
#define FF3_WIDE_NAME(i,n) 0
#define FF3_NAME_STYLE(i,n) 0
#define FF3_TIGHT_NAME(i,n) 0
#endif
extern volatile uint8_t live_ui_request,live_ui_error,live_ui_ready;
extern uint8_t live_ui_input[18];
void ff3_live_ui_reset(void) BANKED;
#ifdef FF3_SCENE_LAYOUT
uint8_t ff3_live_ui_menu(const uint8_t*commands,const uint8_t*queued,uint8_t open,const uint8_t*records) BANKED;
void ff3_live_ui_party_hp(void) BANKED;
void ff3_live_ui_records(const uint8_t*records) BANKED;
void ff3_live_ui_stone(void) BANKED;
void ff3_live_ui_restore(void) BANKED;
#endif
void ff3_live_ui_prime(void) BANKED;
void ff3_live_ui_update(void) BANKED;
#endif

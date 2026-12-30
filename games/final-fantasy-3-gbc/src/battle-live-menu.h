#ifndef FF3_LIVE_MENU_H
#define FF3_LIVE_MENU_H
#include <gb/gb.h>
/* 9F11 reserves one numeral per target on the current page. Route
 * layout 7 has only two enemy positions. The other six positions may
 * retain enemy fragments until the next complete BE89 projection. */
#ifdef FF3_ROUTE
/* A02A bounds the sealed cavern to six targets. 9F71 cycles actors
 * every eight frames and emits one record per selected enemy. */
#ifdef FF3_PAIRED
extern volatile uint16_t scene_formation;
/* Castle 41/42 and coast 47/48 have gaps, but no occupant above physical slot 5.
 * Keep both free OAM slots for residuals during BE89 as well. */
#define FF3_MENU_MAX (((scene_formation>=7&&scene_formation<=12)||scene_formation==41||scene_formation==42||scene_formation==47||scene_formation==48)?6u:8u)
#else
#define FF3_MENU_MAX 8u
#endif
#define FF3_MENU_DIGITS ((status_tail.layout==7 && encounter_counts[0]+encounter_counts[1]+encounter_counts[2]+encounter_counts[3]<=2)?2u:FF3_MENU_MAX)
#else
#define FF3_MENU_DIGITS 8u
#endif
extern uint8_t menu_request,menu_enabled,menu_error;
void ff3_live_menu_poll(void) BANKED;
void ff3_live_menu_objects(uint8_t*out) BANKED;
#endif

#ifndef FF3_FIELD_GUEST_H
#define FF3_FIELD_GUEST_H
#include <gb/gb.h>
/* $AC/$AD, $13/$14, $A7/$A8, $AE, $7E bit 6 + $A9, $E1..E4.
 * The party record owns the identity at $600B, even while hidden. */
typedef struct {
 uint8_t x,y,sx,sy,direction,layer,speed,flags,steps[4];
} FF3Guest;
extern FF3Guest field_guest;
void ff3_guest_reset(void) BANKED;
void ff3_guest_set(uint8_t id) BANKED;
void ff3_guest_hide(uint8_t hidden) BANKED;
void ff3_guest_upload(uint8_t boot) BANKED;
void ff3_guest_tick(void) BANKED;
#endif

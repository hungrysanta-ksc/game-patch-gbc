#ifndef FF3_LIVE_MENU_H
#define FF3_LIVE_MENU_H
#include <gb/gb.h>
extern uint8_t menu_request,menu_enabled,menu_error;
void ff3_live_menu_poll(void) BANKED;
void ff3_live_menu_objects(uint8_t*out) BANKED;
#endif

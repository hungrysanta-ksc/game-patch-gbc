#ifndef FF3_LIVE_ITEMS_H
#define FF3_LIVE_ITEMS_H
#include <gb/gb.h>
#include "battle-items.h"
/* Bank 5: cursor 1520..1533, three 80x40 columns 1600..3999.
 * Selection-only cache. Canonical bag/equipment never reside here. */
typedef struct {Ff3ItemCursor cursor;uint8_t actor,offset,reverse,wait,id,property,left,right;} Ff3LiveItems;
uint8_t ff3_live_items_open(uint8_t actor) BANKED;
uint8_t ff3_live_items_key(uint8_t key) BANKED;
uint8_t ff3_live_items_idle(void) BANKED;
uint8_t ff3_live_items_read(Ff3LiveItems*s) BANKED;
uint8_t ff3_live_items_equipment(uint8_t actor) BANKED;
void ff3_live_items_objects(uint8_t*out,uint8_t n) BANKED;
#endif

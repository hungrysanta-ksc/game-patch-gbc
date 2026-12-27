#pragma bank 15
#include "battle-row.h"
extern const uint8_t row_positions[];
#include "battle-row-select.inc"
uint8_t ff3_row_begin(Ff3Row *s) BANKED {return row_begin(s);}
void ff3_row_key(Ff3Row *s,uint8_t key) BANKED {row_key(s,key);}
/* 35/A7DF..A822: invoked only when the queued action actually executes.
 * Both commands toggle bit zero, preserving every other bit independently. */
uint8_t ff3_row_execute(Ff3Row *s) BANKED {
 if((s->action!=2&&s->action!=3)||(s->flags&7)>=4)return 0;
 s->name=s->action==2?0x3b:0x3c;s->script=1;
 s->battle_row^=1;s->equipment_row^=1;s->actor=s->flags&7;
 return 1;
}

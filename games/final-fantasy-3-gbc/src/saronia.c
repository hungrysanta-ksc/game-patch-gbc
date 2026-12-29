/* Event 9E keeps D219's PC across the north door and the F7 call.
 * Room 23 has its own two fades. Neither the guest nor the world
 * switch belongs to the suspended battle overlay. */
#pragma bank 9
#include <gb/cgb.h>
#include <string.h>
#include "exploration.h"
#include "field-guest.h"
#include "text-vblank.h"
#include "saronia.h"

extern uint8_t ff3_game_state[1024];
void ff3_native_service(void) NONBANKED;

/* B59F/B5A3 -> D3AF. Same four VBlank spacing as inn fades.
 * Use the room's palette when restoring the final step. */
static void fade(uint8_t restore){
 uint8_t i;
 const uint8_t *row=castle_palette+(restore?32u*CASTLE_STEPS:0);
 uint16_t tick;
 ff3_field_flush();ff3_text_drain();tick=sys_time;
 for(i=0;i<CASTLE_STEPS;i++,row+=32){
  memcpy(text_staging,row,32);
  while((uint16_t)(sys_time-tick)<3){ff3_native_service();__asm halt __endasm;}
  ff3_text_palette_range(1,0,4,text_staging);tick=sys_time;
 }
 if(restore){
  memcpy(text_staging,map_workspace.palette,32);
  ff3_text_palette_range(1,0,4,text_staging);
 }
}

void ff3_castle_action(uint8_t op) BANKED {
 if(field.map!=23){field.error=2;return;}
 if(op==0xcd)ff3_guest_hide(1);
 else if(op==0xd2||op==0xd3)fade(op==0xd3);
 else if(op==0xee)ff3_guest_set(0);
 else if(op==0xef){
  /* A5AA sets $602E bit 5. The bedroom has no $4A cell to redraw.
   * 9010/901F apply the gate's new tile, palette and collision
   * together when the next world map is loaded. */
  field.frame=0;field.render_dirty=1;
  ff3_game_state[46]|=32;
 }
}

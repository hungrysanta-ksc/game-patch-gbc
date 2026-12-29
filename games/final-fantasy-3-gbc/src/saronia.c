/* Event 9E keeps D219's PC across the north door and the F7 call.
 * Room 23 has its own two fades. Neither the guest nor the world
 * switch belongs to the suspended battle overlay. */
#pragma bank 24
#include <gb/cgb.h>
#include <string.h>
#include "exploration.h"
#include "field-guest.h"
#include "text-vblank.h"
#include "saronia.h"
#include "npc-dialogue.h"
#include "story-field.h"

extern uint8_t ff3_game_state[1024];
void ff3_native_service(void) NONBANKED;

/* A230 reuses slot zero, which is 181 in 217. Reclaim the four
 * warriors' slots only after all four *9 commands have run. Keep
 * slot 0 and the leader's slot 12 untouched across the whole effect. */
void ff3_cloud_tiles(void) BANKED {
 uint8_t i;
 ff3_field_flush();
 for(i=0;i<192;i+=16)if(object_part1[i]){field.error=2;return;}
 for(i=0;i<sizeof(cloud_tiles)/256;i++){
  memcpy(text_staging,cloud_tiles+((uint16_t)i<<8),256);
  ff3_text_copy(1,0x8100u+((uint16_t)i<<8),text_staging,256);
  ff3_native_service();
 }
}
uint8_t ff3_cloud_tail(uint8_t *o,uint8_t frame) BANKED {
 const uint8_t *tail=cloud_tail+cloud_index[frame];
 uint8_t n=*tail++;
 memcpy(o+16,tail,n*4);
 return n+4;
}

/* B59F/B5A3 -> D3AF. Same four VBlank spacing as inn fades.
 * Use the room's palette when restoring the final step. */
static void fade(uint8_t restore){
 uint8_t i;
 uint8_t steps=field.map==57?MANSION_STEPS:CASTLE_STEPS;
 const uint8_t *row=field.map==57?mansion_palette:castle_palette;
 if(field.map==217){steps=CLOUD_STEPS;row=cloud_palette;}
 if(!field.world&&field.map==253){steps=HOME_STEPS;row=home_palette;}
 if(restore)row+=32u*steps;
 uint16_t tick;
 ff3_field_flush();ff3_text_drain();tick=sys_time;
 for(i=0;i<steps;i++,row+=32){
  memcpy(text_staging,row,32);
  while((uint16_t)(sys_time-tick)<3){ff3_native_service();__asm halt __endasm;}
  ff3_text_palette_range(1,0,4,text_staging);tick=sys_time;
 }
 if(restore){
  memcpy(text_staging,map_workspace.palette,32);
  ff3_text_palette_range(1,0,4,text_staging);
 }
}

/* 9319 resolves these callers before D219. The engineer show uses the
 * first four hidden and last four visible actors of the same room.
 * Keep D6/D7 and the bards on the common passage and sound paths. */
uint8_t ff3_castle_accept(uint16_t table,uint8_t id,uint8_t op) BANKED {
 uint8_t e=npc_event;
 if((table==0x830||table==0x800)&&(field.map==58||field.map==180)&&id==1&&e==179)
  return op==231||op==248||op==226||op==208||op==252||op==241||(op<64&&(op&15)==8);
 if(table==0x400){
  /* F6 must succeed before the key holder vanishes (F5).
   * Slot 2 owns event FD, slot 3 owns FC. Both may be revisited. */
  if(field.map==121&&((id==195&&e==253)||(id==196&&e==252)))
   return op==241||op==242||op==245||op==246||op==248||op==252||
          (e==253?(op==0x28||op==0x29||op==0xc6):(op==0x38||op==0x39));
  if(field.map==26&&(id==104||id==105)&&e==138)return op==240||op==248||op==252;
  /* Room 59 has a front candle and a return switch behind the wall. */
  if(field.map==59&&id==126&&e==196)return op==208||op==226||op==214||op==215||op==242;
  if((field.map==27||field.map==59)&&id==183&&e==113)return op==208||op==214||op==215||op==248;
  if(field.map==31&&id==108&&e==159)
   return op<128||op==240||op==241||op==242||op==248||op==252||op==254;
 }
 if(table==0x880){
  if(story_world){
   if(id==16&&e==36)return op==248||op==242||op==194||op==254;
   if(id==20){
    if(e==41)return op==242||op==195;
    if(e==42)return op==243||op==194;
    if(e==9)return op==209||op==195;
   }
  }else if((field.map==58||field.map==59)&&id==50){
   if(e==73)return op==241;
   if(e==80)return op==194||op==250;
  }else if(field.map==61&&id==56&&e==86)
   return (op>=16&&op<=25)||(op>=192&&op<=199)||op==205||op==209||op==226||
          op==238||op==239||op==241||op==242||op==245||op==248||op>=252;
  else if(field.map==57&&id==55&&e==85)
   return op==195||op==198||op==209||op==226||op==239||op==241||op==250||op==252||op==254;
  else if(field.map==57&&id==55&&e==84)
   return op<80||(op>=192&&op<=199)||op==204||op==210||op==211||op==238||
          op==241||op==242||op==248||op==252||op==254;
 }
 return 0;
}
void ff3_castle_action(uint8_t op) BANKED {
 if(field.map!=23&&field.map!=57&&field.map!=61&&!((field.map==217||(!field.world&&field.map==253))&&op==0xd2)){field.error=2;return;}
 if(op==0xcd)ff3_guest_hide(1);
 else if(op==0xd2||op==0xd3)fade(op==0xd3);
 else if(op==0xee)ff3_guest_set(field.map==57?7:0);
 else if(op==0xef){
  /* A5AA sets $602E bit 5. The bedroom has no $4A cell to redraw.
   * 9010/901F apply the gate's new tile, palette and collision
   * together when the next world map is loaded. */
  field.frame=0;field.render_dirty=1;
  ff3_game_state[46]|=32;
 }
}

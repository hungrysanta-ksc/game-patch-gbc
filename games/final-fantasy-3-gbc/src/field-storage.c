/* E9E8 -> 3D/AF55 -> B383. Share the field shop's OAM, VBlank,
 * menu tiles and bag slots. $6300 is the original persistent array. */
#ifndef FF3_STORAGE_HOST
#pragma bank 4
#include <gb/cgb.h>
#include <string.h>
#include "platform.h"
#include "exploration.h"
#include "story-field.h"
#include "text-window.h"
#include "text-vblank.h"
#include "npc-dialogue.h"
#else
#include <stdint.h>
#endif

/* B4AE takes the complete stack except for any excess above 99.
 * B504 calls 937E, so an existing item wins over an earlier blank.
 * Its $99 comparison is literal, distinct from its decimal 99 cap. */
static uint8_t store_stack(uint8_t *s,uint8_t slot,uint8_t item){
 uint8_t *bag=s+192,*stock=s+768,count;
 if(!item)return 0;
 if(slot<32){
  if(item>=154&&item<164)return 0;
  if(stock[item]>=99)return 0x55;
  count=stock[item]+bag[slot+32];
  if(count>99){bag[slot+32]=count-99;stock[item]=99;}
  else{stock[item]=count;bag[slot]=bag[slot+32]=0;}
  return 0x54;
 }
 if(!stock[item])return 0;
 for(slot=0;slot<32&&bag[slot]!=item;slot++);
 if(slot==32){
  for(slot=0;slot<32&&bag[slot];slot++);
  if(slot==32)return 0x56;
  bag[slot]=item;count=0;
 }else count=bag[slot+32];
 if(count>=0x99)return 0x57;
 count+=stock[item];
 bag[slot+32]=count>99?99:count;stock[item]=count>99?count-99:0;
 return 0x58;
}

#ifndef FF3_STORAGE_HOST
#define phase field_menu_phase
#define choice field_menu_choice
#define clock_bits field_menu_actor
#define pick field_menu_pick
#define state ff3_game_state
enum { STORAGE=18, GIVE, TAKE };
extern uint8_t shop_count,shop_type;
extern const uint8_t field_menu_storageTiles[],field_menu_storageColors[];
void ff3_party_copy(uint8_t bank,const void *src,void *dst,uint16_t n) NONBANKED;
void ff3_storage_screen(uint8_t part,uint8_t message) BANKED;
void ff3_storage_row(uint8_t index,uint8_t id,uint8_t count) BANKED;
void ff3_storage_point(uint8_t x,uint8_t y,uint8_t mask) BANKED;

/* B570 snapshots the sorted list when TAKE opens. Cleared rows stay
 * blank until the player opens it again. A bit per original ID in the
 * idle dialogue suffix preserves that indexing without a 256B buffer. */
static void inventory(void){
 uint8_t i=1;
 memset(npc_dialogue,0,32);shop_count=0;
 do{
  if(state[768u+i]){npc_dialogue[i>>3]|=1<<(i&7);shop_count++;}
  if(!(i&31))ff3_text_service();
 }while(++i);
}
static uint8_t selected(uint8_t slot){
 uint8_t i=1;
 if(phase==GIVE)return state[192u+slot];
 if(slot>=shop_count)return 0;
 do{
  if((npc_dialogue[i>>3]&(1<<(i&7)))&&!slot--)return state[768u+i]?i:0;
  if(!(i&31))ff3_text_service();
 }while(++i);
 return 0;
}
uint8_t ff3_shop_eligible(uint8_t item) BANKED;
static void eligible(void){shop_type=ff3_shop_eligible(selected(pick));}
/* 808C uses 44 objects with a hand, a full party and a 4x4 bird.
 * Put the bird on the idle corner of the window, leaving 28 objects.
 * 80D9 changes four tiles every 8 frames. Palette 6 is outside the
 * room BG palette range (0..3) and this menu's own 7. */
static void bird(uint8_t ticks){
 ff3_party_copy(13,field_menu_storageTiles+((ticks&8)?256:0),text_staging,64);
 ff3_text_copy(1,0x96f0,text_staging,64);
}
static void point(uint8_t ticks){
 clock_bits=ticks;
 if(phase==STORAGE)ff3_storage_point(choice*48,55,0);
 else ff3_storage_point((pick&1)*80,55+((((pick>>1)&3)*5>>1)<<3),shop_type);
}
static void screen(uint8_t message){
 uint8_t i,ticks,k,id;
 ff3_storage_screen(0,message);
 if(phase!=STORAGE)for(i=0;i<8;i++){
  k=(pick&248)+i;id=selected(k);
  if(id)ff3_storage_row(i,id,phase==GIVE?state[224u+k]:state[768u+id]);
 }
 // Attribute DMA requires aligned 16B rows. Keep the menu text on 7.
 if(text_cache_count>111){text_error=TEXT_LAYOUT;return;}
 ff3_storage_screen(1,0);
 ff3_party_copy(13,field_menu_storageColors,text_staging,8);
 ff3_text_palette_range(1,6,1,text_staging);
 ff3_party_copy(13,field_menu_storageTiles+64,text_staging,192);
 ff3_text_copy(1,0x9730,text_staging,192);
 memset(text_staging,15,112);
 for(i=0;i<4;i++)memset(text_staging+32*i,14,4);
 ff3_text_copy(1,0x9c00,text_staging,112);
 if(phase==TAKE)eligible();
 ticks=sys_time&24;bird(ticks);point(ticks);ff3_storage_screen(2,0);
}
uint8_t ff3_storage_input(uint8_t key) BANKED {
 uint8_t old=pick,ticks=sys_time&24,id,msg;
 if(key==255){
  phase=STORAGE;choice=pick=shop_count=shop_type=0;screen(0x51);return 1;
 }
 if(key&(J_A|J_B)){
  ff3_event_audio(0x85);
  if(phase==STORAGE){
   if((key&J_B)||choice==2)return 0;
   pick=0;phase=GIVE+choice;
   if(choice)inventory();
   screen(0x52+choice);
  }else if(key&J_B){
   phase=STORAGE;choice=pick=shop_type=0;screen(0x51);
  }else{
   id=selected(pick);msg=store_stack(state,phase==GIVE?pick:255,id);
   if(!msg)ff3_event_audio(0x86);
   else screen(msg);
  }
 }else if(key&15){
  uint8_t step=(key&(J_DOWN|J_UP))?2:1;
  /* 91A3 wraps the options. 920D stops at the first or last
   * list page and D529 replaces the D213 movement sound. */
  if(phase==STORAGE){
   choice=(choice+((key&(J_RIGHT|J_DOWN))?1:2))%3;
   ff3_event_audio(0x98);
  }else{
   if(key&(J_RIGHT|J_DOWN)){
    if(pick>(phase==GIVE?31:255)-step){ff3_event_audio(0x86);return 1;}
    pick+=step;
   }else{
    if(pick<step){ff3_event_audio(0x86);return 1;}
    pick-=step;
   }
   ff3_event_audio(0x98);
   if((old^pick)&248){screen(0x52+choice);return 1;}
   if(phase==TAKE)eligible();
  }
  if((ticks^clock_bits)&8)bird(ticks);
  point(ticks);
 }else if(ticks!=clock_bits){
  if((ticks^clock_bits)&8)bird(ticks);
  point(ticks);
 }
 return 1;
}
#endif

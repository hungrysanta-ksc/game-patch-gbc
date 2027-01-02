#ifdef FF3_PAIRED
#pragma bank 52
#else
#pragma bank 15
#endif
#include <string.h>
#include "npc-dialogue.h"
#ifdef FF3_PAIRED
uint8_t ff3_town_site(uint16_t table,uint8_t id) BANKED;
uint8_t ff3_castle_accept(uint16_t table,uint8_t id,uint8_t op) BANKED;
uint8_t ff3_town_accept(uint8_t op) BANKED;
uint8_t ff3_town_command(uint8_t op) BANKED;
#endif
#ifdef FF3_EXPLORATION
#include "exploration.h"
#include "event-motion-data.h"
#ifdef FF3_SCENE_LAYOUT
#include "text-vblank.h"
#include "story-field.h"
#include "battle-encounter.h"
#include "scene-loop.h"
extern volatile uint8_t native_argument,native_request;
void ff3_native_service(void) NONBANKED;
#endif
uint8_t npc_execution[5];
static uint8_t supported(uint8_t op){return op<192?((op&15)<10||(op&15)==12||(op&15)==13):(op>=240&&op<=243)||op==252||op==254||op==255;}
#endif
uint8_t npc_event,npc_dialogue[32],npc_error,npc_active,npc_world;
uint16_t npc_pc,npc_text_id;
static uint8_t *game;
#ifdef FF3_PAIRED
/* 92F3 copies the dialogue suffix before the window starts. Only
 * that suffix and the event PC have to survive text and combat. */
#define record text_staging
#else
static uint8_t record[64];
#endif
static FF3Asset source;
static uint8_t fail(uint8_t error){npc_error=error;npc_active=0;return 0;}
static uint8_t read(uint16_t at,void *dest,uint16_t count){if(!ff3_asset_read(&source,at,dest,count))return fail(31);return 1;}
static uint8_t select_record(uint8_t world,uint8_t id,uint8_t *state,uint16_t table){
 uint8_t p[2],at=0,code,match;uint16_t pointer;
 npc_error=0;npc_active=0;npc_event=0;npc_world=world;game=state;
#ifdef FF3_PAIRED
 ff3_text_drain();
#endif
 if(id>=224
#ifdef FF3_PAIRED
    &&!(world==3&&table==0x400&&((id==224&&(field.map==5||field.map==80||field.map==20||field.map==11))||(id==225&&(field.map==16||field.map==42||field.map==46))||(id==226&&field.map==56)))
    &&(world||table!=0x200||!((id==224&&(field.map==41||field.map==54||field.map==163))||(id==225&&(field.map==46||field.map==87))||(id==226&&field.map==66)))
#endif
 )return fail(30);
 if(!ff3_asset_open(FF3_DIALOGUE_SOURCE,0,&source)||!read(table+(uint16_t)id*2,p,2))return fail(31);
 pointer=p[0]|((uint16_t)p[1]<<8);if(pointer<0x8000||pointer>0xbfc0)return fail(31);
 if(!read(pointer-0x8000,record,64))return 0;
#ifdef FF3_PAIRED
 /* 8ED0 reads the service event directly after the price multiplier. */
 if(id==224||id==225||id==226){npc_event=record[1];return 1;}
#endif
#ifdef FF3_WORLD
 /* EB16 and 92EE skip the NPC byte only after matching the object. */
 if(table==0x830||table==0x800){
  /* EB16 sees DF for a locked door tile. It has no object slot. */
  if(record[0]!=(field.slot==255?223:object_part1[field.slot]))return 1;
  at=1;goto conditions;
 }
#endif
 // 92F3 finds the unconditional fallback, then copies exactly 32 dialogue IDs.
 while(at<64){if(record[at]==255){at+=2;break;}while(at<64&&record[at]!=255)at++;at+=2;}
 if(at>32)return fail(31);memcpy(npc_dialogue,record+at,32);
 at=0;
#ifdef FF3_WORLD
conditions:
#endif
 while(at<64){match=1;while(at<64&&(code=record[at++])!=255){if(!!(game[0x20+((code&127)>>3)]&(1<<(code&7)))!=!!(code&128))match=0;}if(at>=64)return fail(31);code=record[at++];if(match){npc_event=code;return 1;}}
 return fail(31);
}
uint8_t ff3_npc_select(uint8_t world,uint8_t id,uint8_t *state) BANKED {
 return select_record(world,id,state,world?0x400:0x200);
}
static uint8_t start_record(uint8_t world,uint8_t id,uint8_t *state,uint16_t table){
 uint8_t p[2],op,arg;uint16_t scan;
#ifdef FF3_PAIRED
 uint8_t destination=field.map;
 /* The field may have just finished a catch-up step. Refill before
  * reading the conditional record and while checking banked opcodes. */
 ff3_native_service();
#endif
 ff3_text_close();if(!select_record(world,id,state,table))return 0;
 if(!npc_event)return 1; /* E9DD: event zero means no event. */
 if(npc_event>=254||!read(0x600+(uint16_t)npc_event*2,p,2))return fail(31);
 scan=p[0]|((uint16_t)p[1]<<8);if(scan<0x8000||scan>=0xc000)return fail(31);npc_pc=scan-0x8000;scan=npc_pc;
#ifdef FF3_SCENE_LAYOUT
 story_site=0;
 if(story_active&&ff3_story_access(world,field.map)){
  /* Only expand preflight for a registered script with this exact NPC,
   * map and F7 address. No side effects until its whole stream validates. */
  if(!read(scan,record,6))return 0;
  if(record[0]==0xf6&&record[2]==0xf0)
   story_site=ff3_encounter_site(world,field.map,id,npc_event,scan+(record[4]==0xf7?6:7));
 }
#endif
 // Reject a partially supported event before displaying or mutating any flags.
 while(1){if(!read(scan++,&op,1))return 0;if(op==255)break;
#ifdef FF3_EXPLORATION
#ifdef FF3_SCENE_LAYOUT
  /* E1E1 services music between field frames. Here the validator
   * reads ahead of D219 in one burst. A two-byte command can skip
   * an aligned address, so service by opcode, including before F7. */
  ff3_native_service();
#ifdef FF3_WORLD
#ifdef FF3_PAIRED
  /* C911 -> 9319 selects the anti-air script or the ordinary entrance.
   * Check the split FB / FA transfer before EF can remove the ship. */
  if(world==3&&story_world&&table==0x880&&id>=11&&id<=14&&npc_event==(id==11?29:id+19)){
   if(op!=0xe7&&op!=0xf8&&op!=0xe0&&op!=0xef&&op!=0xe1&&op!=0xf2)return fail(32);
  }else if(!world&&story_world&&table==0x880&&id==7&&(npc_event==23||npc_event==24)){
   if(npc_event==23?op!=0xfb:(op!=242&&op!=192&&op!=193&&op!=198))return fail(32);
  }else if(world==3&&story_world&&table==0x880&&id==17&&npc_event==37){
   if(op!=0xf8&&op!=0xe0&&op!=0xe1&&op!=0xef&&op!=0xfb&&op!=0xf2&&
      op!=0xc2&&op!=0xfc&&op!=0xfa&&op!=0xd0&&op!=0xf1)return fail(32);
  }else if(world==3&&story_world&&table==0x880&&id==18&&npc_event==38){
   if(op!=0xfb)return fail(32);
  }else if(world==3&&field.map==22&&table==0x400&&id==100&&npc_event==158){
   /* Guard 100 selects the script in room 22. The player's C3
    * staircase leads to 23 before Garuda supplies the battle terrain. */
   if(op==0xf7){
    story_site=ff3_encounter_site(world,field.map,id,npc_event,scan+1);
    if(!story_site)return fail(35);
   }else if(!supported(op)&&(op<192||op>199)&&op!=0xcd&&op!=0xd2&&op!=0xd3&&
            op!=0xee&&op!=0xef&&op!=0xf4&&op!=0xf5&&op!=0xf8)return fail(32);
  }else if(table==0x400&&((world==4&&field.map==34&&id==205&&npc_event==87)||
          (world==3&&field.map==204&&id==175&&npc_event==172)||
            (world==3&&field.map==51&&id==147&&npc_event==164)||
            (world==3&&field.map==240&&((id==157&&npc_event==107)||(id==158&&npc_event==109)))||
            (world==3&&field.map==147&&id==150&&npc_event==165))){
   /* Resolve F7 before F6 reserves a slot. The Elder Staff uses F1,
    * then F2 0C after the battle and fanfare, before E7 A5 / F6 14. */
   if(op==0xf7){
    story_site=ff3_encounter_site(world,field.map,id,npc_event,scan+1);
    if(!story_site)return fail(35);
   }else if(!supported(op)&&op!=0xd0&&op!=0xd1&&op!=0xe7&&op!=0xf5&&op!=0xf6&&op!=0xf8&&
            !(npc_event==172&&((op>=192&&op<=199)||op==0xe2||op==0xe8||op==0xd4||op==0xd5)))return fail(32);
  }else if(world==3&&table==0x400&&field.map==137&&id==52&&npc_event==11){
   if(!supported(op)&&op!=0xf5&&op!=0xf6&&op!=0xf8)return fail(32);
  }else if(world==4&&table==0x400&&field.map==131&&id==207&&npc_event==89){
   /* F6 must succeed before D219 plays the lute scene and clears NPC 207. */
   if(!supported(op)&&op!=0xe2&&op!=0xf5&&op!=0xf6&&op!=0xf8)return fail(32);
  }else if(world==3&&(
      (field.map==62&&((table==0x830&&id==10&&npc_event==184)||(table==0x400&&id==135&&npc_event==161)))||
      (field.map==164&&table==0x880&&id==60&&npc_event==90))){
   /* EB16 selects the sleeping actor first. 9319 checks the guest
    * switch at the barrier independently of the lute inventory. */
   if(op>199&&op!=204&&op!=205&&op!=208&&op!=209&&op!=226&&op!=231&&op!=238&&
      (op<240||op>246)&&op!=248&&op!=252&&op!=254)return fail(32);
  }else if(world==3&&field.map==180&&table==0x400&&id==141&&npc_event==162){
   if(op>201&&op!=205&&op!=208&&op!=226&&(op<238||op>242)&&op!=244&&
      op!=248&&op!=249&&op!=251&&op!=252&&op!=254)return fail(32);
  }else if((world==3||(!world&&field.map==180))&&ff3_castle_accept(table,id,op)){
  }else if(ff3_town_site(table,id)){
   if(!ff3_town_accept(op))return fail(32);
   if(op==0xf7){
    story_site=ff3_encounter_site(world,field.map,id,npc_event,scan+1);
    if(!story_site)return fail(35);
   }
  }else if(!world&&field.map==148&&table==0x880&&id==24&&npc_event==49){
   if(op==0xf7){
    story_site=ff3_encounter_site(world,field.map,id,npc_event,scan+1);
    if(!story_site)return fail(35);
   }else if(!supported(op)&&op!=0xc3&&op!=0xc7&&op!=0xf5&&op!=0xf8)return fail(32);
  }else if(!world&&field.map==148&&table==0x200&&id==4&&(npc_event==75||npc_event==197)){
   if(!supported(op)&&op!=0xdb&&op!=0xe2&&op!=0xc7&&op!=0xd1&&op!=0xf8&&op!=0xe8&&op!=0xd4&&op!=0xd5)return fail(32);
  }else if(!world&&field.map==148&&table==0x880&&id==46&&(npc_event==186||npc_event==187)){
   if(op!=0xf1&&op!=0xf2&&op!=0xf8&&op!=0xef&&op!=0xf9)return fail(32);
  }else if(table==0x880&&!world&&!field.map&&npc_event==48){
   if(op==0xf7){
    /* The FA operand, not the trigger map, owns the F7 background. */
    story_site=ff3_encounter_site(0,destination,id,npc_event,scan+1);
    if(!story_site)return fail(35);
   }else if(!supported(op)&&(op<192||op>199)&&op!=0xd0&&op!=0xfa&&op!=0xf8)return fail(32);
  }else
#endif
  if(table==0x880&&((world==3&&field.map==219&&id==62&&npc_event==92)||
#ifdef FF3_PAIRED
                    (world==3&&field.map==121&&id==75&&npc_event==106)||
                    (world==3&&field.map==217&&id==71&&(npc_event==101||npc_event==102))||
                    (world==3&&field.map>=220&&field.map<=223&&id==field.map-153&&npc_event==field.map-123)||
#endif
                    (!world&&field.map==149&&id==43&&npc_event==71))){
   /* Each room uses a tile selector. Validate every advanced F7 PC
    * before the first movement, flag change or text request. */
   if(op==0xf7){
    story_site=ff3_encounter_site(world,field.map,id,npc_event,scan+1);
    if(!story_site)return fail(35);
    /* The victory continuation of AF39 is a separate ending program.
     * The sealed branch instead has three distinct F7 return PCs. */
    if(npc_event==101&&scan+1==0x2f3b)break;
   }else if(!supported(op)&&op!=0xc3&&op!=0xf5&&op!=0xf8&&!(npc_event==71&&op==0xf4)&&
            !(npc_event==101&&(op==0xd0||op==0xd1||op==0xef))&&
            !(npc_event==102&&(op==0xc2||op==0xc7))&&
            !(npc_event==106&&(op==0xc4||op==0xc5||op==0xc7||op==0xf4)))return fail(32);
  }else if(table==0x880&&world==3&&((field.map==203&&npc_event==95)||
          (field.map==204&&npc_event==96)||
          ((field.map==74||field.map==75)&&npc_event==94)||(field.map==231&&npc_event==108))){
   /* Event 5F spans 184 operations. Keep the audio producer running
    * during validation, before the first stop-music opcode is executed. */
   if(!supported(op)&&!(op>=0xc0&&op<=0xc9)&&op!=0xd1&&op!=0xe2&&op!=0xef&&op!=0xf8&&op!=0xfa&&op!=0xfd)return fail(32);
#ifdef FF3_PAIRED
  }else if(table==0x400&&world==3&&field.map>=220&&field.map<=223&&
           id==(field.map==220?201:field.map-13)&&npc_event==field.map-21){
   /* A second interaction with the crystal selects event 01 instead.
    * Only the first visit summons slot 6 and sets the warrior switch. */
   if(!supported(op)&&op!=0xc6&&op!=0xd1&&op!=0xe2)return fail(32);
#endif
  }else if(table==0x830&&npc_event==178){
   if(op!=0xe7&&op!=0xf2&&op!=0xf1)return fail(32);
  }else if(table==0x830&&world==3&&(npc_event==105||npc_event==183)){
   if(op!=0x19&&op!=0xe7&&op!=0xe2&&op!=0xfe&&op!=0xf8&&op!=0xf5&&op!=9)return fail(32);
  }else if(table==0x880&&!world&&field.map==149&&id==47&&npc_event==188){
   if(op!=0xf2&&op!=0xf8&&op!=0xef&&op!=0xf9)return fail(32);
  }else if(table==0x830&&world==3&&npc_event==103){
   if(op!=0xd1&&op!=0xfe&&op!=0xf1)return fail(32);
#ifdef FF3_PAIRED
  }else if(!world&&table==0x200&&field.map==115&&id==1&&npc_event==112){
   if(op!=0xf0&&op!=0xf8&&op!=0xef&&op!=0xe2&&op!=0xe9&&op!=0xd4&&op!=0xd5)return fail(32);
#endif
  }else if(!world&&(field.map==109||field.map==110
#ifdef FF3_PAIRED
    ||field.map==181||field.map==33
#endif
    )&&id==2&&npc_event==113){
   if(op!=0xd0&&op!=0xd6&&op!=0xd7&&op!=0xf8)return fail(32);
  }else if((world==3&&field.map==219&&id==138&&(npc_event==93||npc_event==197))||
           (!world&&field.map==149&&id==180&&(npc_event==76||npc_event==197))){
   if(!supported(op)&&op!=0xe2&&op!=0xf8&&op!=0xe8&&op!=0xd4&&op!=0xd5)return fail(32);
  }else if(field.map==180&&((table==0x880&&npc_event==91)||(id==141&&npc_event==163))){
   if(!supported(op)&&(op<192||op>201)&&op!=203&&op!=206&&op!=248&&op!=253)return fail(32);
  }else
#endif
  if(story_site){
   if(!supported(op)&&!(op>=192&&op<=199)&&op!=0xd0&&op!=0xd1&&op!=0xe2&&op!=0xe7&&(op<244||op>250))return fail(32);
  }else
#endif
  if(!supported(op))return fail(32);
  if(op<228||op==253)continue;
#else
  if(op<240||op>243)return fail(32);
#endif
  if(!read(scan++,&arg,1))return 0;if(op==240&&arg>=32)return fail(31);
#ifdef FF3_WORLD
#ifdef FF3_PAIRED
  if(story_world&&world==3&&table==0x880&&id>=11&&id<=14&&
     ((op==0xef&&arg!=id-6)||(op==0xf2&&arg!=id+27)))return fail(32);
  if(op==0xfa)destination=arg;
  if((npc_event==18||npc_event==19)&&((op==239&&arg!=npc_event-8)||(op==251&&arg!=npc_event+8)))return fail(32);
  if(npc_event==83&&op==0xee&&arg!=6)return fail(32);
  if(npc_event==101&&op==0xef&&arg!=13)return fail(32);
  if(npc_event==84&&op==0xee&&arg!=7)return fail(32);
  if(npc_event==85&&((op==0xfa&&arg!=105)||(op==0xef&&arg!=13)))return fail(32);
  if(npc_event==86&&((op==0xee&&arg)||(op==0xef&&arg!=13)))return fail(32);
  if(npc_event==158&&((op==0xee&&arg)||(op==0xef&&arg!=14)))return fail(32);
  if(npc_event==17&&op==0xef&&arg!=1)return fail(32);
  if(npc_event==37&&((op==0xef&&arg!=4)||(op==0xfb&&arg!=31)||(op==0xfa&&arg!=48)))return fail(32);
  if(npc_event==23&&op==0xfb&&arg!=7)return fail(32);
  if(npc_event==38&&op==0xfb&&arg!=27)return fail(32);
  if(npc_event==112&&((op==0xef&&arg!=13)||(op==0xe9&&arg)))return fail(32);
#endif
  if((npc_event==188||npc_event==187)&&((op==0xef&&arg!=13)||(op==0xf9&&arg>=64)))return fail(32);
#endif
 }
 npc_active=1;
#ifdef FF3_EXPLORATION
 npc_execution[0]=0;return 1;
#else
 return ff3_npc_resume();
#endif
}
#ifdef FF3_PAIRED
/* EA56 indexes the guest table with $600B - 1. The shared reader
 * resolves 9319 conditions and F1/F2/F3, just like ordinary events. */
uint8_t ff3_guest_dialogue(uint8_t *state) BANKED {
 return start_record(0,state[11]-1,state,0x860);
}
#endif
uint8_t ff3_npc_start(uint8_t world,uint8_t id,uint8_t *state) BANKED {
#ifdef FF3_PAIRED
 /* E9E8 routes the four parts shown by event 44 to the storage menu.
  * Until that menu is available, never interpret them as dialogue. */
 if(world==3&&field.map==18&&id>=252)return fail(37);
#endif
 return start_record(world,id,state,world?0x400:0x200);
}
#ifdef FF3_WORLD
uint8_t ff3_npc_present(uint8_t npc,uint8_t item,uint8_t *state) BANKED {
 /* EAEC..EB20. 2C/8830 is the surface page. E7 in the selected
  * event removes the key and F5/09 clear saved and live visibility. */
#ifdef FF3_PAIRED
 if(field.world==3&&field.map==62&&npc==136&&item==162)return start_record(3,10,state,0x830);
 if(((field.world==3&&field.map==58)||field.map==180)&&npc==222&&item==153)
  return start_record(field.world,1,state,field.world?0x830:0x800);
 if(field.world&&field.slot==255&&npc==223&&item==0x98)return start_record(field.world,0,state,0x830);
 if(field.world==2&&field.map==65&&npc==2&&item>=0x98&&item<0xb0)return start_record(2,item-0x98,state,0x830);
 if(!field.world&&(field.map==96||field.map==184)&&npc==104&&item==155)return start_record(0,item-0x98,state,0x800);
 if(!field.world&&field.map==86&&npc==161&&item==154)return start_record(0,item-0x98,state,0x800);
 if(!field.world&&field.map==44&&npc==86&&item==175)return start_record(0,item-0x98,state,0x800);
 if(!field.world&&field.map==33&&npc==192&&item==156)return start_record(0,item-0x98,state,0x800);
 if(!field.world&&field.map==33&&npc==68&&item==168)return start_record(0,item-0x98,state,0x800);
 if(!field.world&&field.map==114&&npc==5&&item==166)return start_record(0,item-0x98,state,0x800);
#endif
 if(field.world!=3||item<0x98||item>=0xb0)return 0;
 if((field.map==187||field.map==156)?(field.slot||npc!=4):
    ((field.map!=74&&field.map!=75)||field.slot!=16||npc!=152))return 0;
 if(object_part1[field.slot]!=npc)return 0;
 return start_record(3,item-0x98,state,0x830);
}
uint8_t ff3_npc_trigger(uint8_t world,uint8_t id,uint8_t *state) BANKED {
 /* 9274 updates the vehicle/status switches before 9319. */
 uint8_t status=state[258]&state[322]&state[386]&state[450];
 state[46]=(state[46]&63)|((status&32)<<1)|((status&8)<<4);
 /* 92A3 assigns bit 7A to Cid, 7B to the Enterprise. Rebuild
  * these temporary switches even when 9319 selects no event. */
 state[33]=(state[33]&127)|(field.vehicle==1?128:0);
 state[47]=(state[47]&195)|(field.vehicle==7?32:field.vehicle==6?16:field.vehicle==4?8:field.vehicle==5?4:0);
 return start_record(world,id,state,0x880);
}
#endif
#ifdef FF3_EXPLORATION
#ifdef FF3_SCENE_LAYOUT
/* Resume at the already advanced D261 pointer, never reselect the NPC or
 * replay F7. The world used for switches is the original caller's world. */
uint8_t ff3_npc_after_battle(uint8_t event,uint8_t world,uint16_t resume,uint8_t*state) BANKED {
 uint8_t op;
 if(resume<2||resume>=0x4000||!ff3_asset_open(FF3_DIALOGUE_SOURCE,0,&source)||
    !read(resume-2,&op,1)||op!=0xf7)return fail(31);
 npc_error=0;game=state;npc_event=event;npc_world=world;npc_pc=resume;
#ifdef FF3_PAIRED
 /* 2F/BFB2 writes message speed 8 at the end of the final death
  * sequence, never on the three sealed F7 calls or the tower loss. */
 if(event==101&&world==3&&resume==0x2f3b)state[16]=8;
#endif
 memset(npc_execution,0,5);npc_active=1;return 1;
}
void ff3_event_audio(uint8_t arg) BANKED {
 while(native_request){ff3_native_service();__asm halt __endasm;}
 native_argument=arg&127;
 native_request=arg==255?8:arg>=128?7:arg==127?5:arg==126?4:arg==125?6:2;
 while(native_request){ff3_native_service();__asm halt __endasm;}
}
static void event_effect(uint8_t op){
 uint8_t i,t;uint16_t start,color,gray;
 if(op!=0xe2)ff3_event_audio(op==0xd0?0xd8:0xd9);
 if(op!=0xd0)for(i=0;i<16;i++){
  color=map_workspace.palette[i];
  gray=((color&31)+((color>>5)&31)*2+((color>>10)&31))>>2;
  ((uint16_t*)text_staging)[i]=color;
  ((uint16_t*)text_staging)[16+i]=gray*1057u;
 }
 start=sys_time;
 for(t=0;t<17;t++){
  while((uint16_t)(sys_time-start)<=t){ff3_native_service();__asm halt __endasm;}
  if(op==0xd0)SCX_REG=field.scroll_x^(t&2);
  else if(t&&!(t&1))ff3_text_palette_range(1,0,4,text_staging+((t&2)?32:0));
 }
}
static uint8_t event_bag(uint8_t arg,uint8_t give){
 uint8_t i,empty=32,*bag=game+192;
 for(i=0;i<32;i++){if(bag[i]==arg)break;if(!bag[i]&&empty==32)empty=i;}
 if(!give){if(i!=32&&bag[32+i]&&!--bag[32+i])bag[i]=0;return 1;}
 if(i==32)i=empty;
 if(i==32||bag[32+i]>=99){
  npc_active=0;npc_text_id=144;
  if(!ff3_text_open_source(144))return fail(34);
 }else{bag[i]=arg;bag[32+i]++;}
 return 1;
}
#endif
/* D219 fetch/repeat + A000 command. One call per field logic frame. FE repeats
 * the PREVIOUS command, and consumes its own frame without dispatching it. */
uint8_t ff3_npc_frame(void) BANKED {
 uint8_t *e=npc_execution,op,arg;
 if(text_visible)return fail(33);if(!npc_active)return !npc_error;
 if(e[0])e[0]--;
 else{if(!read(npc_pc,&op,1))return 0;
  /* D24F reads one byte ahead even for FF at BFFF: C000 is fixed code. */
  if(npc_pc==0x3fff)arg=EVENT_FIXED_LOOKAHEAD;else if(!read(npc_pc+1,&arg,1))return 0;
  if(op==254){e[0]=arg-1;npc_pc+=2;
#ifdef FF3_PAIRED
   /* D247 skips A067 on FE, so E377 sees the previous $20 for
    * another step. C3 FE0E crosses 15 cells from the guard to the
    * bedroom. Actor commands do not retain a direction in $20. */
   if(e[1]>=192&&e[1]<=195&&
      (npc_event==158||npc_event==36||npc_event==162||npc_event==101||npc_event==79||
       (npc_world==3&&(npc_event==153||npc_event==81||npc_event==82||
        (npc_event==175&&(field.map==5||field.map==80||field.map==16||field.map==20||field.map==46)))))){
    ff3_story_player(e[1]);return !field.error;
   }
#endif
   return 1;
  }
  e[1]=op;e[2]=arg;npc_pc+=(op>=228&&op<=252)?2:1;
 }
 op=e[1];arg=e[2];
#ifdef FF3_SCENE_LAYOUT
 if(op==0xf8){ff3_event_audio(arg);return 1;}
#ifdef FF3_PAIRED
 if(story_world&&npc_world==3&&(npc_event==29||(npc_event>=31&&npc_event<=33))){
  extern void ff3_statue(uint8_t effect) BANKED;
  extern void ff3_boulder_colors(uint8_t guest) BANKED;
  if(op==0xe0||op==0xe1){ff3_boulder_colors(op&1);return 1;}
  if(op==0xef){ff3_statue(arg);return !field.error;}
 }
 if(npc_event==101&&npc_world==3){
  /* CB and CA load $42 and $46 together. F9 reloads the world
   * window with this vehicle. FB uses the currently bound gate page. */
  if(op==0xcb||op==0xca){field.vehicle=op-0xc4;return 1;}
  if(op==0xf9){story_destination=arg;story_transition=192;return 1;}
  if(op==0xfb&&story_world){
   extern void ff3_dragon_gate(uint8_t) BANKED;
   ff3_dragon_gate(arg);return 1;
  }
  if(op==0xdd&&npc_pc==0x316b&&!field.world&&field.map==253){
   extern void ff3_staff_roll(void) BANKED;
   ff3_staff_roll();return fail(36); /* B9EF never returns. */
  }
  if(op==0xdc&&npc_pc==0x2f42){
   extern uint8_t ff3_epilogue(void) BANKED;
   return ff3_epilogue()||fail(36);
  }
 }
 /* No actor is walking at the second F7 return. Start D8F4's
  * temporary accumulator independently of the previous terrain tile. */
 if(npc_event==172&&op==0xf2&&arg==126)field.npc_tile=0;
#endif
#ifdef FF3_WORLD
 /* D261 advances once. Map changes preserve this interpreter and its
  * repeat state, including during the five visits in event 5F. */
 if(npc_world==3&&(npc_event==80||npc_event==85||npc_event==86||npc_event==94||npc_event==95||npc_event==96||npc_event==101||npc_event==108||npc_event==162||npc_event==253)){
  if(op>=192&&op<=199){ff3_story_player(op);return !field.error;}
  if(op==200||op==201){cabin_hidden=op&1;field.render_dirty=1;return 1;}
  if(op==250){story_destination=arg;story_transition=128;return 1;}
  /* The eighth FD of event 86 runs after the seventh has already
   * returned to the world. There is no further room to unload. */
  if(op==253){if(npc_event!=86||!story_world)story_transition=64;return 1;}
  if(op==0xef&&arg==13){
#ifdef FF3_PAIRED
   if(npc_event==101){
    extern void ff3_cloud_tiles(void) BANKED;
    ff3_cloud_tiles();if(field.error)return 0;
   }
#endif
   ff3_fire_warp();return !field.error;
  }
 }
 /* B6B4 dispatches EF before B750 writes $0730 and requests E2CE.
  * The warp is an independent tile program, with no F7 site. */
 #ifdef FF3_PAIRED
 if(npc_world==3&&npc_event>=199&&npc_event<=202&&op==0xc6){
  ff3_story_player(op);return !field.error;
 }
 if(npc_event==162&&op>=192){
  extern uint8_t ff3_claim_event(uint8_t op,uint8_t arg) BANKED;
  if(ff3_claim_event(op,arg))return !field.error;
 }
 if(npc_world==3&&story_world&&(npc_event==36||npc_event==41||npc_event==42||npc_event==9)&&
    (op==194||op==195)){ff3_story_player(op);return !field.error;}
 if(npc_world==3&&((npc_event==84&&(op==210||op==211))||(npc_event==86&&(op==205||op==238))||
    (npc_event==101&&op==0xd2))){
  extern void ff3_castle_action(uint8_t op) BANKED;
  ff3_castle_action(op);return !field.error;
 }
 if((!npc_world||npc_world==2||(npc_world==3&&(npc_event==184||npc_event==161||npc_event==90||npc_event==35||npc_event==153||npc_event==154||npc_event==157||(npc_event>=81&&npc_event<=84)||npc_event==175||npc_event==148||npc_event==149||npc_event==62)))&&ff3_town_command(op))return !field.error;
 /* 3B/A1C2 sets both the active and pending ride before FD returns
  * to the world. The scene loader publishes the new vehicle together. */
 if(npc_world==3&&npc_event==146){
  if(op==207){field.vehicle=1;return 1;}
  if(op==253){story_transition=64;return 1;}
 }
 if(npc_world==3&&npc_event==158){
  extern void ff3_castle_action(uint8_t op) BANKED;
  if(op==0xcd||op==0xd2||op==0xd3||op==0xee||op==0xef){
   ff3_castle_action(op);return !field.error;
  }
  if(op==0xf7&&field.map!=23)return fail(35);
 }
 if(!npc_world&&story_world&&npc_event==24&&(op==192||op==193||op==198)){
  ff3_story_player(op);return !field.error;
 }
 if(((npc_world==3&&npc_event==38)||(!npc_world&&story_world&&npc_event==23))&&op==0xfb){story_destination=arg;return 1;}
 if(npc_world==3&&npc_event==37){
  extern void ff3_shootdown(void) BANKED;
  extern void ff3_boulder_palette(uint8_t guest) BANKED;
  extern void ff3_dragon_gate(uint8_t gate) BANKED;
  if(op==0xe0||op==0xe1){ff3_boulder_palette(op&1);return 1;}
  if(op==0xef){ff3_shootdown();return !field.error;}
  if(op==0xfb){ff3_dragon_gate(arg);return 1;}
  /* Continue on the landing map using D219's saved cursor and wait.
   * The seven C2 moves, three F8 BE and F2 7E pairs are in the ROM. */
  if(op==0xc2){ff3_story_player(op);return !field.error;}
  if(op==0xfa){story_destination=arg;story_transition=128;return 1;}
 }
 if(npc_event==75){
  if(op==0xdb){
   extern uint8_t ff3_prologue(void) BANKED;
   if(!ff3_prologue())return fail(36);
   return 1;
  }
  if(op==0xc7){ff3_story_player(op);return 1;}
 }
#endif
 if(!npc_world&&((field.map==149&&npc_event==188)||(field.map==148&&npc_event==187))){
  if(op==0xef){ff3_fire_warp();return !field.error;}
  if(op==0xf9){story_destination=arg;story_transition=192;return 1;}
 }
 if((npc_event==79||npc_event==113||npc_event==175||npc_event==182||npc_event==126||npc_event==196)&&(op==0xd6||op==0xd7)){ff3_open_passage(op==0xd6?0x5b:0x5c);return 1;}
 /* B7B0, B881, B862. E8 has a keep mask. Stone and KO still
  * exclude HP restoration, while the eight MP pairs always refill. */
#ifdef FF3_PAIRED
 /* B6B4 shares the crystal's special animation. B694 ORs zero
  * before BA5D, leaving status and the resident player pose intact. */
 if(npc_event==112&&op==0xef){ff3_fire_warp();return !field.error;}
#endif
 if((npc_event==79||npc_event==197||npc_event==172||npc_event==112||npc_event==194||npc_event==173||npc_event==62||npc_event==175||npc_event==148||npc_event==149)&&(op==0xe8||op==0xe9||op==0xd4||op==0xd5)){
  uint8_t i,j,*member=game+256;
  for(i=0;i<4;i++,member+=64){
   if(op==0xe8)member[2]&=arg;
   else if(op==0xe9)member[2]|=arg;
   else if(op==0xd4){if(!(member[2]&192)){member[12]=member[14];member[13]=member[15];}}
   else for(j=48;j<64;j+=2)member[j]=member[j+1];
  }
  return 1;
 }
 if((npc_event==91||npc_event==163)&&op>=192&&ff3_cabin_event(op))return !field.error;
#endif
 if(story_site){
  if(op==0xf7){
   scene_event_id=npc_event;scene_event_world=npc_world;
   scene_formation=ff3_encounter_event(npc_event,0,npc_world,npc_pc);
   if(scene_formation==65535||scene_event_resume!=npc_pc||(uint8_t)scene_formation!=arg)return fail(35);
   npc_active=0;scene_request=4;return 1;
  }
  if(op>=192&&op<=199){ff3_story_player(op);return !field.error;}
  if(op==249||op==250){story_destination=arg;story_transition=op==249?192:128;return 1;}
 }
 if(op==0xd0||op==0xd1||op==0xe2){event_effect(op);return 1;}
 if(op==0xf4||op==0xf5){
  /* B9B1/B9E1 affect persistent flags only. Command $19 already
   * hid slot 1 before the fire battle, separately from F5 $A0. */
  uint8_t*flags=game+(
#ifdef FF3_PAIRED
    (npc_event==101?field.world:npc_world)
#else
    npc_world
#endif
    ?160:128)+(arg>>3);
  if(op==0xf4)*flags|=1<<(arg&7);else *flags&=~(1<<(arg&7));return 1;
 }
 if(op==0xf6||op==0xe7)return event_bag(arg,op==0xf6);
#endif
 if(!supported(op))return fail(32);
 if(op<192){e[0]+=ff3_npc_command(op);return !field.error;}
 if(op==252){if(!(e[4]&128)){e[4]=128;e[3]=arg;}if(e[3]--){npc_pc-=2;}else e[4]=0;return 1;}
 if(op==255){npc_active=0;return 1;}
 if(op==242||op==243){ff3_npc_flag(game,arg,op==242);return 1;}
 if(op==240||op==241){if(op==240&&arg>=32)return fail(31);arg=op==240?npc_dialogue[arg]:arg;
  /* $76=0 is no pending dialogue, not string zero. */
  if(!arg)return 1;npc_text_id=op==240?(npc_world?768u:512u)+arg:arg;
#ifdef FF3_PAIRED
  /* At 102/F1 59 and 101/F1 F9, C3's last pixel and D219 share
   * a frame. Publish the final camera and OAM before the dialogue
   * suspends the field or the room remains displaced by one pixel. */
  if(field.render_dirty&&((npc_event==102&&npc_text_id==89)||
                          (npc_event==101&&npc_text_id==249))){
   ff3_field_flush();if(!ff3_field_render(0))return fail(36);
   ff3_field_flush();field.render_dirty=0;
  }
  if(npc_world==3&&(field.map==7||field.map==33||field.map==52)&&npc_text_id==994)npc_text_id=750;
  if(npc_world==2&&field.map==66&&(npc_text_id==994||npc_text_id==995))npc_text_id-=244;
  if(!npc_world&&(field.map==96||field.map==184)&&npc_text_id==650)npc_text_id=745;
#endif
  if(!ff3_text_open_source(npc_text_id))return fail(34);return 1;
 }
 return fail(32);
}
#endif
uint8_t ff3_npc_resume(void) BANKED {uint8_t op,arg;if(text_visible)return fail(33);if(!npc_active)return !npc_error;
 while(1){if(!read(npc_pc++,&op,1))return 0;if(op==255){npc_active=0;return 1;}if(!read(npc_pc++,&arg,1))return 0;
  if(op==240||op==241){npc_text_id=op==240?(npc_world?768u:512u)+npc_dialogue[arg]:arg;if(!ff3_text_open_source(npc_text_id))return fail(34);return 1;}
  if(op==242||op==243)ff3_npc_flag(game,arg,op==242);else return fail(32);
 }
}
/* B983/B999 do NOT mask bit 7 like the condition reader 9344 does. */
void ff3_npc_flag(uint8_t *state,uint8_t id,uint8_t set) BANKED {if(set)state[0x20+(id>>3)]|=1<<(id&7);else state[0x20+(id>>3)]&=~(1<<(id&7));}

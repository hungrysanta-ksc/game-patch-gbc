/* 3F/E295 and E2CE exchange field resources, preserving the active D219
 * interpreter and GameState. Reuse the battle-return display uploader. */
#pragma bank 77
#include <gb/cgb.h>
#include <string.h>
#include "exploration.h"
#include "story-field.h"
#include "story-field-data.h"
#ifdef FF3_PAIRED
#include "field-guest.h"
#endif
#include "scene-loop.h"
#include "npc-dialogue.h"
#include "game-state.h"
#include "text-vblank.h"
extern uint8_t ff3_game_state[1024];
void ff3_native_service(void) NONBANKED;
volatile uint8_t story_active,story_world,story_transition,story_revision;
uint8_t story_site,story_destination,story_world_x,story_world_y;
typedef struct {uint8_t map,x,y;} Parent;
#ifdef FF3_WORLD
#include "memory.h"
/* E2A1 pushes five bytes per room. Keep all 45 reachable frames
 * across battles in WRAM2 after the two audio snapshots. */
static Parent parent;
#define RETURN_FRAME parent
#else
static Parent parents[4];
#define RETURN_FRAME parents[depth]
#endif
static uint8_t depth;
/* E2AF resolves only this room's entrance list. Locate its first row
 * without scanning both worlds while the audio queue drains. */
static uint16_t first_room(const uint8_t *rows,uint8_t stride,uint16_t end,uint8_t world,uint8_t id){
 uint16_t lo=0,mid;
 const uint8_t *p;
 while(lo<end){
  mid=(lo+end)>>1;p=rows+stride*mid;
  if(p[0]<world||(p[0]==world&&p[1]<id))lo=mid+1;
  else end=mid;
 }
 return lo;
}
static const uint8_t *find_map(uint8_t world,uint8_t id){
 uint16_t i=first_room(story_maps[0],4,STORY_MAPS,world,id);
 if(i<STORY_MAPS&&story_maps[i][0]==world&&story_maps[i][1]==id)return story_maps[i];
 return 0;
}
uint8_t ff3_story_access(uint8_t world,uint8_t map) BANKED {
 /* D566/D5A3. Both forms of the castle disappear on the world map.
  * Do not invent a persistent NPC-clear bit for the boss itself. */
 if(!world&&(map==139||map==142||map==143))return !!((ff3_game_state[32]&8)|(ff3_game_state[47]&2));
 return !!find_map(world,map);
}
static void position(uint8_t x,uint8_t y){
 uint8_t tile=map_workspace.tiles[(uint16_t)y*32+x],t=map_workspace.collision[(uint16_t)tile*2];
 field.x=(x-7)&63;field.y=(y-7)&63;
 field.target_x=field.reserved_x=x;field.target_y=field.reserved_y=y;
 field.z=story_world?0:t&3;field.current=field.next=story_world?0:t&0x34;
 field.direction=4;field.face=field.slot=255;field.trigger=field.property=0;
 field.render_dirty=field.pending=field.speed=field.subx=field.suby=0;
 field.npc_cursor=npc_draw_valid=field.pressed=0;
#ifdef FF3_PAIRED
 if(ff3_game_state[11])ff3_guest_reset();
#endif
}
#ifdef FF3_WORLD
#include "story-world.inc"
#else
static uint8_t enter(uint8_t world,uint8_t map){
 const uint8_t *row=find_map(world,map);
 depth=0;
 if(!row||!ff3_story_access(world,map))return 0;
 if(!ff3_map_display(world,map,0,0)||!ff3_objects_init(world,map_workspace.properties[4],ff3_game_state+128)||
    !ff3_objects_display(world,map,0,0,0))return 0;
 ff3_field_init();story_active=1;field.world=world;field.map=map;field.rate=row[2];
 position(map_workspace.properties[0]&31,map_workspace.properties[1]&31);
 return 1;
}
static void castle_switches(void){
 uint8_t i,id;
 for(i=0;i<sizeof(story_hide);i++){id=story_hide[i];ff3_game_state[128+(id>>3)]&=~(1<<(id&7));}
}
#ifdef FF3_ROUTE
/* AE97-validated battery slot, filled locally before the cartridge boots.
 * The section boundary skips earlier maps, not their progression gates. */
const uint8_t journey_save[1024]={0};
uint8_t ff3_story_resume(void) BANKED {
 uint8_t i,*bag=ff3_game_state+192;
 memcpy(ff3_game_state,journey_save,1024);
 if(!ff3_state_valid(ff3_game_state))return 0;
 if(ff3_game_state[8]==0){
  if(!ff3_story_access(0,142))return 0;
  castle_switches(); /* 48: FA 88 followed by four F5 commands */
  return enter(0,142);
 }
 if(ff3_game_state[8]!=3)return 0;
 /* 2C/A33A and B7: a closed gate consumes the key exactly once.
  * An open gate remains open, including after the Amon event. */
 if(ff3_game_state[179]&1){
  for(i=0;i<32;i++)if(bag[i]==STORY_KEY&&bag[32+i])break;
  if(i==32)return 0;
  if(!--bag[32+i])bag[i]=0;
  ff3_game_state[179]&=254;
 }
 return enter(3,236);
}
#else
uint8_t ff3_story_boot(uint8_t entry) BANKED {
 if(entry==7){ff3_npc_flag(ff3_game_state,3,1);castle_switches();return enter(0,139);}
 return enter(3,236);
}
#endif
#endif
static uint8_t copy(uint8_t kind,uint16_t id,uint8_t *dst,uint16_t size){
 FF3Asset a;uint16_t at=0,n;
 if(!ff3_asset_open(kind,id,&a)||a.length!=size)return 0;
 while(at<size){
  n=size-at;if(n>128)n=128;
  if(!ff3_asset_read(&a,at,dst+at,n))return 0;
  at+=n;ff3_native_service();
 }
 return 1;
}
static uint8_t submap(uint8_t id,uint8_t back){
 uint8_t sel[2],world=field.world,set,*p=map_workspace.properties;
 uint16_t prop=id+(world?256u:0u);
 const uint8_t *row=find_map(world,id);
 if(!row||!ff3_story_access(world,id))return 0;
 if(!copy(FF3_PROPERTIES,prop,p,16)||!copy(FF3_SELECTION,id+(world>=2?256u:0u),sel,2))return 0;
 set=p[0]>>5;
 if(!copy(FF3_LAYOUT,sel[0],map_workspace.tiles,1024)||!copy(FF3_METAS,set,map_workspace.metas,512)||
    !copy(FF3_ATTRIBUTES,set,map_workspace.attributes,128)||!copy(FF3_COLLISION,set,map_workspace.collision,256)||
    !copy(FF3_PALETTE,prop,(uint8_t*)map_workspace.palette,32))return 0;
 memset(object_part2,0,192);
 if(!ff3_objects_init(world,p[4],ff3_game_state+128))return 0;
 ff3_native_service();field.map=id;field.rate=row[2];
 if(back)position(RETURN_FRAME.x,RETURN_FRAME.y);else position(p[0]&31,p[1]&31);
 return 1;
}
#ifndef FF3_WORLD
static void chunk(uint8_t*dst,const uint8_t*src,uint16_t n){
 while(n){uint8_t k=n>128?128:n;memcpy(dst,src,k);dst+=k;src+=k;n-=k;ff3_native_service();}
}
static uint8_t overworld(void){
 if(story_destination!=STORY_EXIT||field.world)return 0;
 story_world=1;story_world_x=STORY_ORIGIN_X;story_world_y=STORY_ORIGIN_Y;
 field.map=255;field.rate=0;depth=0;
 chunk(map_workspace.tiles,world_tiles,1024);
 chunk(map_workspace.metas,world_metas,512);chunk(map_workspace.attributes,world_attributes,128);
 chunk(map_workspace.collision,world_collision,256);
 chunk((uint8_t*)map_workspace.palette,world_palette,32);
 memset(map_workspace.properties,0,16);map_workspace.properties[10]=STORY_WORLD_SONG;
 memset(object_part1,0,192);memset(object_part2,0,192);object_count=0;
 position(16,16);VBK_REG=0;
 chunk((uint8_t*)0x9000,world_graphics,2048);chunk((uint8_t*)0x8800,world_graphics+2048,2048);
 set_bkg_palette(0,4,map_workspace.palette);_shadow_OAM_base=0;LCDC_REG=3;
 return ff3_field_render(1);
}
#endif
void ff3_story_music(void) BANKED {
#ifdef FF3_WORLD
 /* E8CE..E8FD evaluates a song trigger without replacing the event PC. */
 uint8_t song=map_workspace.properties[10];
 if(song&128){
  const uint8_t *row=map_songs[song&7];
  uint8_t f=row[0],set=!!(ff3_game_state[32+((f&127)>>3)]&(1<<(f&7)));
  ff3_event_audio(row[set==(f>>7)?1:2]);
 }else
#endif
 ff3_scene_song(map_workspace.properties[10]);
}
uint8_t ff3_story_change(void) BANKED {
 uint8_t op=story_transition;
#ifdef FF3_PAIRED
 uint8_t crossing=story_world&&op==192;
 uint8_t rising=crossing&&field.world==4;
 if(crossing){ff3_field_flush();ff3_text_drain();world_fade(0);}
#endif
#ifdef FF3_WORLD
 /* Release the menu window before the scene video owner can detach. */
 if(op==32||op==33){HIDE_SPRITES;ff3_text_video(0);}
#endif
 if(!ff3_field_video_suspend())return 0;
#ifdef FF3_PAIRED
 if(!crossing)
#endif
 if(op!=32&&op!=33)ff3_event_audio(op==128?0x93:0x94);
 DISPLAY_OFF;HIDE_WIN;_shadow_OAM_base=0;
#ifdef FF3_WORLD
 if(op==33)op=64; /* 958C already requested the escape sound */
#ifdef FF3_PAIRED
 if(crossing){if(!cross_world())return 0;}
 else
#endif
 if(story_world&&op==32){
  world_video(0);if(!ff3_field_render(1))return 0;
 }else if(story_world&&op==128){
  story_world=0;
#ifdef FF3_PAIRED
  if(npc_active&&npc_event==101)field.vehicle=0;
#endif
  if(!submap(story_destination,0)||!ff3_field_restore_display())return 0;
 }else if(!depth&&op==64){if(!overworld())return 0;}
 else
#endif
 if(op==192){if(!overworld())return 0;}
 else{
  if(op==128){
#ifndef FF3_WORLD
   if(depth>=4)return 0;
#endif
   RETURN_FRAME.map=field.map;RETURN_FRAME.x=(field.x+7)&63;RETURN_FRAME.y=(field.y+7)&63;
#ifdef FF3_WORLD
   if(depth>=45||!ff3_wram_copy(2,512+depth*3,&parent,3,1))return 0;
#endif
   depth++;
  }else if(op==64){
   if(!depth)return 0;
   depth--;
#ifdef FF3_WORLD
   if(!ff3_wram_copy(2,512+depth*3,&parent,3,0))return 0;
#endif
  }
  if(!submap(op==64?RETURN_FRAME.map:story_destination,op==64)||!ff3_field_restore_display())return 0;
 }
 ff3_field_video_init();ff3_text_video_init();text_idle=ff3_native_service;
 #ifdef FF3_PAIRED
 if(story_world&&field.world==3&&(ff3_game_state[17]&128)){
  ff3_event_audio(4);ff3_event_audio(136);water_reveal();SHOW_SPRITES;
 }else
#endif
 if(op!=32)ff3_story_music();
#ifdef FF3_WORLD
 if(story_world&&op!=32&&!(field.world==3&&npc_active&&npc_event==79))ff3_event_audio(world_sound);
#else
 if(story_world)ff3_event_audio(255);
#endif
#ifdef FF3_PAIRED
 if(crossing)world_fade(1);
 if(rising)ff3_nautilus(2);
#endif
 story_transition=0;story_revision++;return 1;
}
uint8_t ff3_story_stairs(void) BANKED {
 const uint8_t *row=find_map(field.world,field.map);
 uint8_t destination,property=field.property;
 if(!row||story_world)return 0;
 if(npc_active){
#ifdef FF3_PAIRED
  /* D219 retains control through the guard's door and the last FE04
   * step out of the inn. E39E dispatches each registered door before
   * the script resumes (F7 in the castle, D4/D5 in Amur). */
  /* The same 175/FE04 ends on an E2BC return in Duster and
   * Replito and Saronia. E39E reports $40, unlike the Amur entrance ($80). */
  if(field.world==3&&npc_event==175&&(field.map==16||field.map==20||field.map==46)&&
     !property&&depth&&field.target_x==7&&field.target_y==11){
   field.trigger=64;return 1;
  }
  if(field.world!=3||property!=80)return 0;
  if(!(story_site&&npc_event==158&&field.map==22&&field.target_x==15&&field.target_y==14)&&
     !(((npc_event==79&&field.map==80)||(npc_event==175&&(field.map==5||field.map==80)))&&
       field.target_x==7&&field.target_y==11))return 0;
#else
  return 0;
#endif
 }
#ifdef FF3_PAIRED
 /* E6A8 checks a one-step latch, not a persistent per-door switch.
  * E38B clears it on the next accepted movement (finish_step). */
 if(property==96){
  if(!(ff3_game_state[33]&64))return 0;
  property=80; /* E6B1 joins the ordinary entrance path at E69D. */
 }
#endif
 destination=row[3];
#ifdef FF3_WORLD
 if(property==64||property==80){
  /* The paired door table spans both worlds and now exceeds 255 entries. */
  uint16_t i=first_room(story_doors[0],5,sizeof(story_doors)/sizeof(story_doors[0]),field.world,field.map);
  for(;i<sizeof(story_doors)/sizeof(story_doors[0]);i++){
   if(story_doors[i][0]!=field.world||story_doors[i][1]!=field.map)return 0;
   if(story_doors[i][2]==field.target_x&&story_doors[i][3]==field.target_y)break;
  }
  if(i==sizeof(story_doors)/sizeof(story_doors[0]))return 0;
  destination=story_doors[i][4];
 }
#endif
#ifdef FF3_WORLD
 if(!property&&!depth)field.trigger=64;
 else if((property>>4)==1)field.trigger=192;
 else
#endif
 if(!property&&depth)field.trigger=64;
 else if((property==64||property==80)&&find_map(field.world,destination)){
#ifdef FF3_WORLD
  if(depth>=45)return 0;
#endif
  if(property==80){
#ifdef FF3_PAIRED
   if(field.property==96){
    ff3_event_audio(0x92);
    /* E6F2/E715 replaces the visible door before the transfer.
     * Reuse the two-row queue also used by E6F0 for chests. */
    ff3_field_refresh_tile((uint16_t)field.target_y*32+field.target_x,0x7e);
   }else
#endif
   {
    ff3_event_audio(0x83);
    map_workspace.tiles[(uint16_t)field.target_y*32+field.target_x]=0x7e;
   }
   npc_draw_valid=0;
  }
  field.trigger=128;story_destination=destination;
 }
 else return 0;
 return 1;
}
void ff3_story_player(uint8_t command) BANKED {
 uint8_t d=story_move[command&3];
 if(command&4){field.direction=d;field.render_dirty=1;return;}
 ff3_field_step(d);
}

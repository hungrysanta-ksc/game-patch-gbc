/* Bound world ROM pages. CC47's rows and the result of 8F43 are independent:
 * the same tile may stop being a gate after a story flag changes. */
void ff3_party_copy(uint8_t bank,const void*src,void*dst,uint16_t n) NONBANKED;
#ifdef FF3_PAIRED
#include "paired-world.h"
/* Rebound on C165 and on resume. Suspended with the field during battle. */
uint8_t world_first_bank;
#endif
static uint8_t slot,counter[3],gate_x,gate_y;
volatile uint8_t world_loaded,world_save;
static void region(uint16_t addr,void *dst,uint16_t size){
 while(size){
  uint8_t n=size>128?128:size;
#ifdef FF3_PAIRED
  if(field.world==4)ff3_sea_copy(addr,dst,n);
  else
#endif
  ff3_party_copy(FF3_WORLD_RESOURCES,(const void*)addr,dst,n);
  addr+=n;dst=(uint8_t*)dst+n;size-=n;
  if(scene_phase==1||scene_phase==4)ff3_native_service();
 }
}
#ifdef FF3_PAIRED
/* CC47, world 2. The 57 distinct rows fit alongside the other surface
 * assets. Expand only the requested interval, without a third tilemap.
 * A chart owns text_staging, so keep one small run list on the stack. */
static void flooded_row(uint8_t x,uint8_t y,uint8_t*dst,uint8_t count){
 uint8_t id,run[40],i=0,n;
 region(0x7000u+y,&id,1);
 region(0x7100u+40u*id,run,40);
 while(count){
  while(run[i]<x)i+=2;
  n=run[i]-x;
  n=n>=count?count:n+1;
  memset(dst,run[i+1],n);
  dst+=n;count-=n;x+=n;
  if(!x)i=0;
 }
}
/* $78 owns the current resource binding. The slot and its save counter
 * remain the ones selected at boot, independently of the active rows. */
static uint8_t bind_world(uint8_t world){
 if(world!=0&&world!=2&&world!=3&&world!=4)return 0;
 world_first_bank=world?PAIR_SURFACE:PAIR_FLOATING;
 return 1;
}
static void switches(void){
 uint8_t i,to,from;
 if(field.world!=3)return;
 for(i=0;i!=5;i++)if(ff3_game_state[46]&(2<<i)){
  to=i==4?74:64+i;from=i==4?3:0;
  memcpy(map_workspace.metas+4u*to,map_workspace.metas+4u*from,4);
  map_workspace.attributes[to]=map_workspace.attributes[from];
  memcpy(map_workspace.collision+2u*to,map_workspace.collision+2u*from,2);
 }
}
#define TRAVEL_BASE (field.world==2?0x6f40u:0x5540u)
#else
#define TRAVEL_BASE 0x5540u
#endif
static void window_rows(void){
 uint8_t i,y,x=story_world_x,n=x>224?(uint8_t)(0-x):32;
 uint16_t a;uint8_t *dst=map_workspace.tiles;
 for(i=0;i<32;i++,dst+=32){
  y=story_world_y+i;
#ifdef FF3_PAIRED
  if(field.world==4){ff3_sea_row(x,y,dst,32);ff3_native_service();continue;}
  if(field.world==2){flooded_row(x,y,dst,32);ff3_native_service();continue;}
#endif
  a=0x4000u+((uint16_t)(y&63)<<8);
  ff3_party_copy(FF3_WORLD_ROWS+(y>>6),(const void*)(a+x),dst,n);
  if(n<32)ff3_party_copy(FF3_WORLD_ROWS+(y>>6),(const void*)a,dst+n,32-n);
  if((scene_phase==1||scene_phase==4)&&!(i&3))ff3_native_service();
 }
}
/* $42 is the visible vehicle, $46 the owner at the next tile boundary.
 * Read only its seven-byte row. Never run BC68 on a boarding step. */
uint8_t world_jump,world_sound;
static uint8_t riding,fast,ride_wait,jump_steps;
static void select_ride(uint8_t v,uint8_t play){
 uint8_t row[7];
 region(TRAVEL_BASE+7*v,row,7);
 riding=v;map_workspace.properties[10]=row[3];world_sound=row[4];
 field.rate=row[5];
 if(play){ff3_scene_song(row[3]);ff3_event_audio(world_sound);field.render_dirty=1;}
}
static uint8_t here(uint8_t i){
 return ff3_game_state[i]&&ff3_game_state[i+3]==field.world&&
  ff3_game_state[i+1]==(uint8_t)(story_world_x+field.x+7)&&
  ff3_game_state[i+2]==(uint8_t)(story_world_y+field.y+7);
}
static void park(void){
 ff3_game_state[1]=story_world_x+field.x+7;ff3_game_state[2]=story_world_y+field.y+7;
 ff3_game_state[3]=field.world;
}
static uint8_t ground(uint8_t ahead){
 uint8_t d=field.direction,x=field.x+7,y=field.y+7;
 if(d&1)x+=ahead;else if(d&2)x-=ahead;else if(d&4)y+=ahead;else y-=ahead;
 return map_workspace.tiles[(uint16_t)y*32+x];
}
/* C2B7, C303 and C7A5. Boarding uses the current tile. */
uint8_t cabin_hidden;
static uint8_t cabin_exit;
static void embark(uint8_t terrain){
 gate_x=story_world_x+field.x+7;gate_y=story_world_y+field.y+7;
 ff3_game_state[43]=(ff3_game_state[43]&127)|((terrain&129)?128:0);
 region(0x5440,&story_destination,1);
 if(story_destination!=CABIN_MAP){field.error=2;return;}
 cabin_exit=cabin_hidden=0;story_transition=128;
}
/* E6BE resolves a floor trigger before the physical step. Both 5B
 * and 5C move the player onto that very tile in their own script. */
uint8_t ff3_story_step_trigger(void) BANKED {
 const uint8_t *site;uint8_t i;
#ifdef FF3_PAIRED
 if(!field.world&&field.map!=FIRE_MAP&&field.map!=CABIN_MAP){
  for(i=0;i<sizeof(opening_steps)/sizeof(opening_steps[0]);i++)
   if(field.map==opening_steps[i][0]&&field.target_x==opening_steps[i][1]&&field.target_y==opening_steps[i][2])break;
  if(i==sizeof(opening_steps)/sizeof(opening_steps[0]))return 0;
  site=opening_steps[i]+1;
 }
 else
#endif
 if(field.map==CABIN_MAP){
#ifdef FF3_PAIRED
  static const uint8_t bed[]={7,11,81,62};
  site=field.target_x==bed[0]?bed:cabin_ladder;
#else
  site=cabin_ladder;
#endif
 }
#ifdef FF3_PAIRED
 else if(field.world==2&&field.map==218){
  static const uint8_t crystal[]={6,15,49,79};
  site=crystal;
 }
 else if(field.world==2&&field.map==67){
  static const uint8_t seal[]={22,28,48,77};
  site=seal;
 }
#endif
 else if(field.world==3&&field.map==earth_step[0])site=earth_step+1;
 else if(!field.world&&field.map==FIRE_MAP){
  for(i=0;i<sizeof(fire_steps)/sizeof(fire_steps[0]);i++)
   if(field.target_x==fire_steps[i][0]&&field.target_y==fire_steps[i][1])break;
  if(i==sizeof(fire_steps)/sizeof(fire_steps[0]))return 0;
  site=fire_steps[i];
 }
 else if(field.world==3){
  for(i=0;i<sizeof(mirror_steps)/sizeof(mirror_steps[0]);i++)
   /* The same tile can select a different program on a later visit.
    * C3 re-enters the tile while D219 still owns that program. */
   if(field.map==mirror_steps[i][0]&&field.target_x==mirror_steps[i][1]&&field.target_y==mirror_steps[i][2]&&
      (!npc_active||npc_event==mirror_steps[i][4]))break;
  if(i==sizeof(mirror_steps)/sizeof(mirror_steps[0]))return 0;
  site=mirror_steps[i]+1;
 }else return 0;
 if(field.target_x!=site[0]||field.target_y!=site[1])return 0;
 if(npc_active)return npc_event==site[3]?1:0;
 if(!ff3_npc_trigger(field.world,site[2],ff3_game_state))return 0;
 if(!npc_active)return 1;
 field.mode=3;field.next=field.current;field.pressed=0;return 2;
}
/* CB and CE update the live vehicle. Keep it out of the indoor OAM.
 * FD schedules the parent return after the interpreter's final C8/FF. */
uint8_t ff3_cabin_event(uint8_t op) BANKED {
 if(field.map!=CABIN_MAP)return 0;
 if(op<200)ff3_story_player(op);
 else if(op==200||op==201){cabin_hidden=op&1;field.render_dirty=1;}
 else if(op==203)field.vehicle=7;
 else if(op==206){
  ff3_game_state[4]=1;ff3_game_state[5]=gate_x;ff3_game_state[6]=gate_y;
  ff3_game_state[7]=field.world;field.vehicle=0;
 }else if(op==253)cabin_exit=1;
 else if(op==255&&cabin_exit){cabin_exit=0;field.mode=0;npc_active=0;story_transition=64;}
 else return 0;
 return 1;
}
#ifdef FF3_PAIRED
void ff3_enterprise(uint8_t mode) BANKED;
#endif
static void action(uint8_t b){
 uint8_t v=field.vehicle,f=ff3_game_state[32],t=ground(0),l;
 if(!v){
  if(!b&&ff3_game_state[1]==(uint8_t)(story_world_x+field.x+7)&&
     ff3_game_state[2]==(uint8_t)(story_world_y+field.y+7)&&
     ((f&1)?ff3_game_state[0]:((f&64)&&ff3_game_state[3]==field.world)))v=(f&1)?5:6;
  else if(here(4)){embark(map_workspace.collision[(uint16_t)t*2]);return;}
  else return;
 }else if(b){
  if(v==7)embark(map_workspace.collision[(uint16_t)t*2]);
  return;
 }else if(v==1)v=0;
 else if(v==3){if((f&48)!=16)return;v=4;}
 else if(v==7){
  world_jump=map_workspace.collision[(uint16_t)ground(3)*2]&48?0xc1:0x81;
  ff3_event_audio(0xac);return;
 }else if(v>=4){
  region(TRAVEL_BASE+2+7*v,&l,1);
#ifdef FF3_PAIRED
  /* C786 tests the ceiling directly. C7A5 reaches the raw $1E
   * test only on the surface's rejected-landing branch. */
  if(v==6&&field.world==4){
   if(map_workspace.collision[(uint16_t)t*2]&2)return;
   ff3_event_audio(173);ff3_nautilus(1);story_destination=3;story_transition=192;return;
  }
#endif
  if(map_workspace.collision[(uint16_t)t*2]&l){
#ifdef FF3_PAIRED
   if(v==6&&field.world==3&&t==30&&(f&128)){
    ff3_event_audio(169);ff3_nautilus(0);story_destination=4;story_transition=192;return;
   }
   if(v==4||v==6)ff3_enterprise(v==6?6:2);
#endif
   return;
  }
  park();ff3_event_audio(v==4?0xd3:0xa4);v=v==4?3:0;
 }else return;
 if(v>=4&&v<=6){ff3_event_audio(v==4?0xaa:0xad);field.direction=2;}
#ifdef FF3_PAIRED
 if(v==6||field.vehicle==6)ff3_enterprise(v==6?5:4);
 else if(v==4||field.vehicle==4)ff3_enterprise(v==4);
#endif
 field.vehicle=v;fast=0;select_ride(v,1);
}
/* D622/D97E. B66F tests three tiles ahead. D622 advances only on
 * odd frames, but D97E runs every frame. Both visits to pose 15 set
 * AF=2, replenishing it just after C218 consumed the first step. */
static void jump_pose(void){
 if(field.frame&1){
  if((world_jump&31)!=16||(!field.speed&&!jump_steps))world_jump++;
  if(!(world_jump&31)){world_jump=0;ff3_event_audio(0xa8);}
 }
 if(world_jump==0x8f)jump_steps=2;
}
uint8_t ff3_ride_tick(void) BANKED {
 if(field.vehicle>=4)field.render_dirty=1;
#ifdef FF3_PAIRED
 /* D8F4 also needs the first normal frame after the spin wraps. */
 if((((!field.world&&ff3_game_state[11]==2&&!(ff3_game_state[32]&1))||field.world==3)&&(ff3_game_state[47]&64))||field.npc_tile==64){
  if(field.npc_tile==64)field.npc_tile=0;
  field.render_dirty=1;
 }
#endif
 if(world_jump){
  /* C148 runs input and C21E before D83C draws the ship. C212 BVS
   * permits ordinary steering on a rejected lift, without bypassing
   * terrain or arming another A/B action. */
  if(!field.speed&&field.trigger){world_jump=jump_steps=0;return 0;}
  if(!field.speed&&jump_steps){
   ff3_field_step(field.direction);
   if(jump_steps)jump_steps--;
  }
  field.pressed=0;jump_pose();
  return !(world_jump&64)&&!field.trigger;
 }
 if(field.speed)return 0;
 field.vehicle=riding;
#ifdef FF3_PAIRED
 /* C72C only arms the script. C148 -> C1EE -> C247 first reaches
  * D219 after the accepted flight step has completed. */
 if(npc_active&&(npc_event==35||npc_event==36||npc_event==37||npc_event==41||npc_event==42||npc_event==9||(npc_event>=17&&npc_event<=19)||npc_event==22)){field.mode=3;field.pressed=0;return 1;}
#endif
 if(field.trigger)return 0;
 if(ride_wait){ride_wait--;return 1;}
 if(!(field.keys&15))fast=0;
 if(field.pressed&0xc0){action(!(field.pressed&128));field.pressed=0;if(world_jump)jump_pose();return 1;}
 return 0;
}
#ifdef FF3_PAIRED
void ff3_launch_ride(void) BANKED {select_ride(5,0);field.render_dirty=1;}
void ff3_boulder_palette(uint8_t guest) BANKED {
 extern void ff3_boulder_colors(uint8_t guest) BANKED;
 ff3_boulder_colors(guest);
 if(guest){
  /* 9ACC cleared both $42 and $46. F8 after E1 owns the song. */
  fast=ride_wait=0;select_ride(0,0);field.render_dirty=1;
 }
}
#endif
#ifdef FF3_PAIRED
/* FB supplies a world entrance after EF. Preserve the D219 cursor so
 * F2 20 runs on arrival, before the nest NPC can be selected. */
void ff3_dragon_gate(uint8_t gate) BANKED {
 gate_x=story_world_x+field.x+7;gate_y=story_world_y+field.y+7;
 region(0x5440u+gate,&story_destination,1);
 story_transition=128;
}
#endif
static uint8_t travel(uint8_t x,uint8_t y){
 uint8_t v=field.vehicle,f=ff3_game_state[32],a=field.next,row[7],id,t=ground(1);
 region(TRAVEL_BASE+7*v,row,7);
 if((a&row[0])==row[0]){
  if(jump_steps){
   /* C6B7 leaves $44 intact on carry. C21E ignores carry, but
    * C224 stops on a gate (floating island 38,30), and C1B0
    * enters it while mounted. C6B9 strips ordinary flyover gates. */
   if((a&128)&&field.property<64)goto enter_gate;
  }
  else if((!v||v==3)&&(ff3_game_state[46]&1)&&!(a&2)){
   if(v==3){park();field.vehicle=2;}
   select_ride(2,1);ride_wait=2;
  }else if((v==2||v==3)&&!(a&1)){
   if(v==3)park();
   field.vehicle=0;select_ride(0,1);
  }else if((!v||v==2)&&!(f&65)&&ff3_game_state[0]&&ff3_game_state[3]==field.world&&
           ff3_game_state[1]==x&&ff3_game_state[2]==y){
   select_ride(3,1);ride_wait=3;
  }else return 0;
  a=0;
 }
#ifndef FF3_PAIRED
 if(v>=4&&(!field.world?t==100:x==32&&y==224))return 0;
#endif
 if(a&128){
#ifdef FF3_PAIRED
  /* C6DF/C911 consumes a world event before C1CE checks the gate.
   * A vacant trigger is walkable. FB supplies an entrance; EF 01
   * runs on the next idle tile, not at the instant of collision. */
  if(field.world==3&&field.property==143){
   /* C911 / 9319, trigger 15. With switch 42 set the swamp
    * has no script. Without it FB 1F enters the sinking scene. */
   if(!ff3_npc_trigger(3,15,ff3_game_state))return 0;
   a=0;
  }else if(field.world==3&&(field.property==144||field.property==145||field.property==146||field.property==148)){
   /* 92CB sets switch 7B only for airborne Enterprise. Both the
    * 3x6 artillery area and the southern gate have a bare FF
    * fallback. 7C lets the Nautilus through the wind (90), then
    * 78 toggles aerial encounters at 94. During a forced C2/C3
    * step C911 leaves the current script pointer untouched. */
   if(!npc_active&&!ff3_npc_trigger(3,field.property&127,ff3_game_state))return 0;
   if(npc_event==38){
    if(!ff3_npc_frame()||!ff3_npc_frame()||npc_active||story_destination>=64)return 0;
    field.property=story_destination;
   }else{
    if(npc_event==15&&(!ff3_npc_frame()||npc_active))return 0;
    a=0;
   }
  }else if(!field.world&&field.property>=128&&(field.property<=132||field.property==134)){
   if(!ff3_npc_trigger(0,field.property&127,ff3_game_state))return 0;
   if(field.property==134){
    /* 9319 tests switch 18. C2 moves south before F7, so C19D
     * reads the new ocean tile, not the trigger's property 86. */
    if(npc_active&&npc_event!=22){field.error=2;return 0;}
    a=0;
   }else if(field.property>=129&&field.property<=131){
    if(npc_active&&npc_event!=field.property-112){field.error=2;return 0;}
    a=0;
   }else if(npc_active){
    /* C911 / 9274 has already matched all four Mini bits, plus
     * the vehicle switches. Consume FB and FF before entering. */
    if(!ff3_npc_frame()||!ff3_npc_frame()||npc_active||story_destination>=64)return 0;
    field.property=story_destination;
   }else a=0;
  }
#endif
  if(a&&(field.property>=128||v==1))return 0;
  /* C6B9 normally strips the gate bit for flight. Page 4 keeps it.
   * C1B0 skips the pedestrian check for the Nautilus. Preserve the
   * gate coordinate for E28B's ordinary exit, including both mouths
   * of room 122. Only the indoor camera changes. */
  if(a&&(v<4||field.world==4)){
enter_gate:
   if(field.property>=64)return 0;
   region(0x5440u+field.property,&id,1);
   if(!find_map(field.world,id))return 0;
   gate_x=x;gate_y=y;story_destination=id;field.trigger=128;
  }
 }else if((a&64)&&row[5]&&(v<4||field.world==4||(ff3_game_state[47]&1))){
  ff3_field_encounter(npc_active);
 }
 if(jump_steps&&field.trigger){world_jump=0x90;jump_steps=0;}
 /* C513/C590 test C603 after C6F7 advances the encounter cursor.
  * A blocked step restores $44 and discards a pending battle. */
 if(!field.world&&(f&1)&&x==81&&y==54&&(v<2||v>=4)&&!jump_steps)return 0;
#ifdef FF3_PAIRED
 /* C556/C566/C966 follow C65D. A jump calls CA67 directly. Outward
  * the last step completes, inward no movement starts on the old map. */
 if(v>=4&&!jump_steps){
  if(!field.world&&t==100){
   ff3_game_state[12]=story_world_x+field.x;ff3_game_state[13]=story_world_y+field.y;
   story_destination=ff3_game_state[33]&32?3:2;
   gate_x=32;gate_y=222;field.trigger=192;
  }else if(field.world&&field.world!=4&&x==32&&y==224){
   gate_x=ff3_game_state[12]+7;gate_y=ff3_game_state[13]+7;
   story_destination=0;story_transition=192;return 1;
  }
 }
#endif
 /* C4B8 checks the chain after the destination check. */
 if(v==3&&riding==3&&(!field.world?((f&4)&&x==67&&y==32):((f&32)&&x<166)))return 0;
 if(v!=field.vehicle)region(TRAVEL_BASE+7*field.vehicle,row,7);
 field.speed=(world_jump==0x90||jump_steps)?1:row[1];
 if(field.speed==8){if(!fast)field.speed=4;fast=1;}else fast=0;
 return 1;
}
/* BCE6/BD2C still see the old camera; choose before rebasing. */
uint8_t ff3_world_group(void) BANKED {
 uint8_t id,x=(uint8_t)(story_world_x+field.x+7)>>5,y=(uint8_t)(story_world_y+field.y+7)>>5;
 if(field.vehicle)region(0x5546u+7*field.vehicle,&id,1);
 else region(0x5500u+(field.world?y*8+x:(y&3)*4+(x&3)),&id,1);
 return id;
}
uint8_t ff3_world_step(void) BANKED {
 uint8_t dx=0,dy=0;
 if(!travel(story_world_x+field.target_x,story_world_y+field.target_y))return 0;
#ifdef FF3_PAIRED
 if(story_transition==192)return 1;
#endif
 /* Cache origins are 2*x-13 and 2*y-12, with 32 tiles of lookahead.
  * Centres 7..22 keep every incoming strip in the 64x64 source.
  * Shifting by exactly one hardware map preserves published cells. */
 if(field.target_x<7)dx=240;else if(field.target_x>22)dx=16;
 if(field.target_y<7)dy=240;else if(field.target_y>22)dy=16;
 if(dx||dy){
  story_world_x+=dx;story_world_y+=dy;
  field.x-=dx;field.y-=dy;field.target_x-=dx;field.target_y-=dy;
  field.cache_x=(field.cache_x-2*dx)&127;field.cache_y=(field.cache_y-2*dy)&127;
  window_rows();
 }
 field.next=0;return 1;
}
static void load_world(uint8_t x,uint8_t y){
 story_active=story_world=1;story_world_x=x-16;story_world_y=y-16;
 field.map=255;depth=0;fast=ride_wait=world_jump=jump_steps=0;
#ifdef FF3_PAIRED
 field.npc_tile=0;
#endif
 window_rows();
 region(0x4000,map_workspace.metas,512);region(0x4200,map_workspace.attributes,128);
 region(0x4280,map_workspace.collision,256);region(0x4380,map_workspace.palette,32);
#ifdef FF3_PAIRED
 switches();
#endif
 memset(map_workspace.properties,0,16);select_ride(field.vehicle,0);
 memset(object_part1,0,192);memset(object_part2,0,192);object_count=0;
 position(16,16);
}
/* Only a direct crossing retains the common BG half and BDE0 vehicle
 * pages. A menu, dungeon or battle can have replaced either range. */
static void world_video(uint8_t retain){
 VBK_REG=0;
 if(!retain)region(0x4400,(void*)0x9000,2048);
 region(0x4c00,(void*)0x8800,2048);
 VBK_REG=1;
#ifdef FF3_PAIRED
 /* BDE0/BE7C select the current party's airship, never the other save. */
 if(!retain){
  region(0x5c00,(void*)0x8200,1152);
  region((ff3_game_state[32]&1)?0x6a00:(ff3_game_state[32]&64)?0x6880:0x6700,(void*)0x8680,384);
  region(0x6200,(void*)0x8800,1024);
 }
 if(field.world||(ff3_game_state[32]&5)==4)region(0x6600,(void*)0x8000,256);
 if(field.world==3||(!field.world&&(ff3_game_state[32]&1))){
  /* BDE0 shares explosions between Cid and the Enterprise. The
   * surface uses a separate row so the island remains resident. */
  extern void ff3_boulder_upload(void) BANKED;
  ff3_boulder_upload();
 }
#else
 region(0x5c00,(void*)0x8200,2560);
#endif
 VBK_REG=0;
 region(0x5578,text_staging,8);set_sprite_palette(4,1,(const palette_color_t*)text_staging);
 set_bkg_palette(0,4,map_workspace.palette);_shadow_OAM_base=0;LCDC_REG=3;
}
#ifdef FF3_PAIRED
/* D336/D469. Do not restart audio or detach its timer. Only changed
 * 16-colour BG steps need a transfer. Preserve the 3/4/4/... hold times. */
static void wait_blank(uint8_t start,uint8_t ticks){
 while((uint8_t)(sys_time-start)<ticks){ff3_native_service();__asm halt __endasm;}
}
/* 3C/94FF repeats the four water patterns. 93EE issues four 9406
 * calls per $64 step. Each waits for FF00 and rewrites both planes
 * of one row of 32 alternate tiles. Use the existing VBlank staging
 * page only while the interpreter has closed the last text box. */
static void water_start(void){
 uint8_t i;
 for(i=0;i<64;i++){
  memcpy((void*)((i<32?0x9000u:0x8000u)+(uint16_t)i*64),water_tiles,64);
  if(!(i&7))ff3_native_service();
 }
 for(i=0;i<4;i++)set_bkg_palette(i,1,map_workspace.palette+8);
}
void ff3_water_copy(void) NONBANKED;
static void water_reveal(void){
 uint8_t pass,row,q,i,j,mask,v,*p;
 uint16_t src,dst;
 ff3_game_state[17]&=127;
 ff3_event_audio(142);
 for(pass=0;pass!=8;pass++)for(row=0;row!=16;row++)for(q=0;q!=4;q++){
  v=(row&8)*2+(row&7)*2;
  src=0x4400u+((uint16_t)q<<10)+v;
  dst=(q>=2?0x8000u:0x9000u)+((uint16_t)q<<10)+v;
  mask=water_masks[pass*8+(row&7)];
  p=text_staging;
  for(i=0;i<32;i++,src+=32){
   ff3_party_copy(FF3_WORLD_RESOURCES,(const void*)src,p,2);
   j=v+((i&1)<<5);
   p[0]=(p[0]&mask)|(water_tiles[j]&~mask);
   p[1]=(p[1]&mask)|(water_tiles[j+1]&~mask);
   p+=2;
  }
  text_staging[64]=dst;text_staging[65]=dst>>8;
  ff3_native_service();ff3_water_copy();
 }
 memcpy(text_staging,map_workspace.palette,32);
 ff3_text_palette_range(1,0,4,text_staging);
}
static void world_fade(uint8_t enter){
 uint8_t stage,stamp;
 wait_blank((uint8_t)sys_time,1);
 HIDE_SPRITES;
 stamp=(uint8_t)sys_time;
 for(stage=1;stage<(enter?4:5);stage++){
  region(0x6e00u+32u*(stage+(enter?5:0)),text_staging,32);
  /* Queue before the target blank. The palette transfer waits for it. */
  wait_blank(stamp,stage==1?2:3);
  while(LY_REG>=144){ff3_native_service();__asm halt __endasm;}
  ff3_text_palette_range(1,0,4,text_staging);
  stamp=(uint8_t)sys_time;
 }
 wait_blank(stamp,4);
 if(enter)SHOW_SPRITES;
}
static uint8_t cross_world(void){
 uint8_t direction=field.direction;
 /* C165 carries the camera and ride through the dive in both directions.
  * Do not restore the parked Enterprise or advance a travel step. */
 uint8_t dive=field.world==4||story_destination==4;
 if(dive){
  gate_x=story_world_x+field.x+7;gate_y=story_world_y+field.y+7;
  if(field.world==4)direction=4;
 }
 if(!bind_world(story_destination))return 0;
 field.world=story_destination;
 load_world(gate_x,gate_y);
 field.direction=direction;
 if(!dive&&(ff3_game_state[0]&128)){
  ff3_game_state[0]=1;ff3_game_state[1]=ff3_game_state[572];ff3_game_state[2]=ff3_game_state[573];
 }
 world_video(1);
 region(0x6ea0,text_staging,32);
 set_bkg_palette(0,4,(const palette_color_t*)text_staging);
 return ff3_field_render(2);
}
#endif
/* C8E6 after a battle. The suspended field already owns the row window,
 * camera and both random cursors. Replace only the battle VRAM state. */
uint8_t ff3_world_restore(void) BANKED {
 DISPLAY_OFF;HIDE_WIN;world_video(0);WX_REG=7;WY_REG=80;
#ifdef FF3_PAIRED
 /* C8E6 / C8C8 reset ambient actors, preserving the field clock. */
 if(field.world==4)memset(object_part2,0,66);
#endif
 memset(shadow_OAM,0,160);memset(field_oam,0,160);
 return ff3_field_render(1);
}
static uint8_t submap(uint8_t id,uint8_t back);
uint8_t ff3_story_resume(void) BANKED {
 uint8_t header[7],world;
#ifdef FF3_PAIRED
 world_first_bank=(joypad()&J_SELECT)?PAIR_SURFACE:PAIR_FLOATING;
#endif
 DISPLAY_OFF;HIDE_WIN;region(0x5410,header,7);
 slot=header[0];memcpy(counter,header+3,3);
 region(0x5808,&world,1);
 if(slot<1||slot>3||(world!=0&&world!=3))return 0;
 /* BAC4 returns the selected slot with the live speed override.
  * Cold boot may fall back to the bound image. Restart never does. */
 if(scene_phase==4&&(scene_result&128)){
  slot=scene_result&3;
#ifdef FF3_PAIRED
  if(scene_result&64){
   /* C0E6 bypasses C859. The working party has no saved checksum. */
   bind_world(0);world_loaded=story_world=depth=0;story_active=1;
   memset(counter,0,sizeof(counter));ff3_field_init();field.world=0;
   if(!submap(0,0)||!ff3_field_restore_display())return 0;
   return ff3_story_step_trigger()==2;
  }
#endif
  world_loaded=1;
 }else world_loaded=ff3_save_read(slot,ff3_game_state);
 if(world_loaded){
#ifdef FF3_PAIRED
  world=ff3_game_state[8];
  if(!bind_world(world)||(world==4&&ff3_game_state[15]!=6)||ff3_game_state[15]>7||(ff3_game_state[17]&128)||(ff3_game_state[14]&63))return 0;
#else
  if(ff3_game_state[8]!=world||ff3_game_state[15]>7)return 0;
#endif
  counter[0]=0x55;counter[1]=0xaa;counter[2]=ff3_game_state[20];
  ff3_save_count_commit(counter);
 }else{
  region(0x5800,ff3_game_state,1024);
  if(!ff3_state_valid(ff3_game_state))return 0;
 }
 ff3_field_init();field.world=world;field.vehicle=ff3_game_state[15];
 load_world(ff3_game_state[9]+7,ff3_game_state[10]+7);world_video(0);
 return 1;
}
/* A597 and A897: indoor menu excludes save. The local cartridge is
 * already bound to a single selected slot, so enter A908 directly. */
void ff3_world_menu(uint8_t pressed) BANKED {
 uint8_t p[4],ok;
 if(!world_save){
  if(!slot||!story_world||!(pressed&J_START))return;
  ff3_field_flush();
  if(ff3_text_open_source(0x14c))world_save=1;
  return;
 }
 if(!(pressed&(J_A|J_B)))return;
 ff3_text_close();
 if(world_save==1&&(pressed&J_A)&&!(pressed&J_B)){
  p[0]=field.world;p[1]=field.vehicle;p[2]=story_world_x+field.x;p[3]=story_world_y+field.y;
  ff3_save_menu_prepare(ff3_game_state,counter,p);ff3_native_service();
  ok=ff3_save_write(slot,ff3_game_state);ff3_native_service();
  if(ok)ff3_save_count_commit(counter);
  if(ff3_text_open_source(ok?0x14d:0x14e))world_save=ok?2:3;
 }else world_save=0;
}
/* 9918 and 9B5D unwind the menu and the requested map frames. */
void ff3_world_escape(uint8_t rooms) BANKED {
 if(story_world){
  gate_x=story_world_x+field.x+7;gate_y=story_world_y+field.y+7;
 }
 depth=rooms>depth?0:depth-rooms+1;
 story_transition=33;
}

#include "text-window.h"
extern const uint8_t field_menu_chart[];
extern uint8_t __at(0xda60) text_lookup[256];
/* 8A4E: the CGB consumes the same 128x112 alternating bit pairs.
 * The dialogue arena is idle. Keep the terrain LUT and one wrapped
 * source row in text_cells. Merge the one-pixel 8190 markers by tile
 * before OAM publication so no village has to flicker or disappear. */
void ff3_world_chart(void) BANKED {
 uint8_t *lut=(uint8_t*)text_cells,*row=lut+128,*o,*p;
 uint8_t page=(_shadow_OAM_base==0xc0)?0xdc:0xc0;
 uint8_t left=story_world_x+field.x-56,top=story_world_y+field.y-49;
 uint8_t n=left>128?(uint8_t)(0-left):128,x,y,k,j,dot,count=4,col,wy;
 uint16_t a;
 o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;
 ff3_field_flush();memset(o,0,160);
 ff3_party_copy(13,field_menu_chart,lut,128);
 if(field.world)ff3_party_copy(13,field_menu_chart+128,lut+64,64);
 ff3_party_copy(13,field_menu_chart+192,text_staging,16);
 ff3_text_copy(1,0x8200,text_staging,16);
 ff3_party_copy(13,field_menu_chart+208,o,16);
 for(k=0;k<16;k+=4){
  /* NES Y,tile,attributes,X -> CGB Y,X,tile,attributes. */
  col=o[k+2];o[k]-=47;o[k+1]=o[k+3]-40;o[k+2]=32;o[k+3]=((col&192)>>1)|15; /* flip bits move down one */
 }
 ff3_party_copy(13,field_menu_chart+224+(field.world?8:0),text_staging,8);
 ff3_text_palette_range(1,7,1,text_staging);
 /* 8CA9 inner frame, cropped to NES columns 6..25, rows 8..25. */
 ff3_party_copy(13,field_menu_chart+304,text_staging,88);
 ff3_text_palette_range(1,6,1,text_staging+80);
 ff3_text_copy(1,0x9700,text_staging,80);
 for(k=0;k<18;k++){
  memset(text_staging,14,32);
  if(k>=2&&k<16)memset(text_staging+2,15,16);
  ff3_text_copy(1,0x9c00u+k*32,text_staging,32);
  if(k>=2&&k<16)continue;
  memset(text_staging,112,32);
  if(k==1||k==16)memset(text_staging+2,k==1?115:116,16);
  ff3_text_copy(0,0x9c00u+k*32,text_staging,32);
 }
 for(y=0;y<112;y++){
  if(!(y&7)){memset(text_staging,0,256);memset(text_lookup,0,256);}
  wy=top+y;
#ifdef FF3_PAIRED
  if(field.world==4)ff3_sea_row(left,wy,row,128);
  else if(field.world==2)flooded_row(left,wy,row,128);
  else
#endif
  {a=0x4000u+((uint16_t)(wy&63)<<8);
  ff3_party_copy(FF3_WORLD_ROWS+(wy>>6),(const void*)(a+left),row,n);
  if(n<128)ff3_party_copy(FF3_WORLD_ROWS+(wy>>6),(const void*)a,row+n,128-n);}
  for(k=0;k<16;k++){
   uint8_t lo=0,hi=0;
   j=k*16+(y&7)*2;
   for(x=0;x<8;x++){
    col=lut[*row++];
    if(col&16)text_lookup[j+1]|=128>>x;
    if(!((y^x)&1))col>>=2;
    lo=(lo<<1)|(col&1);hi=(hi<<1)|((col>>1)&1);
   }
   text_staging[j]=lo;text_staging[j+1]=hi;
   if(!(k&3))ff3_text_service();
  }
  row-=128;
  if((y&7)!=7)continue;
  ff3_text_copy(1,0x8900u+(uint16_t)(y>>3)*256,text_staging,256);
  for(k=0;k<16;k++){
   p=text_lookup+k*16;dot=0;
   for(j=1;j<16;j+=2)dot|=p[j];
   if(!dot)continue;
   if(count>=40){text_error=TEXT_LAYOUT;return;}
   memcpy(text_staging,p,16);ff3_text_copy(1,0x8200u+count*16,text_staging,16);
   p=o+count*4;p[0]=25+y;p[1]=24+k*8;p[2]=32+count;p[3]=15;count++;
  }
  memset(text_staging,112,32);text_staging[1]=113;text_staging[18]=114;
  for(k=0;k<16;k++)text_staging[k+2]=144+(y>>3)*16+k;
  ff3_text_copy(0,0x9c40u+(uint16_t)(y>>3)*32,text_staging,32);
 }
 ff3_field_publish(page,SCX_REG,SCY_REG);ff3_field_flush();
 text_lookup[0]=text_lookup[1]=0;
}
/* 891D/8984: A or direction puts the player behind terrain. */
void ff3_world_blink(uint8_t buttons) BANKED {
 uint8_t i,behind=buttons&(J_A|J_UP|J_DOWN|J_LEFT|J_RIGHT)?128:0;
 if(behind!=text_lookup[1]){
  uint8_t page=(_shadow_OAM_base==0xc0)?0xdc:0xc0;
  uint8_t *o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;
  ff3_field_flush();memcpy(o,page==0xdc?(uint8_t*)shadow_OAM:field_oam,160);
  for(i=2;i<16;i+=4)o[i]=(o[i]&127)|behind;
  ff3_field_publish(page,SCX_REG,SCY_REG);text_lookup[1]=behind;
 }
 if(!(text_lookup[0]++&7)){
  ff3_party_copy(13,field_menu_chart+240+(text_lookup[0]&56),text_staging,8);
  ff3_text_palette_range(0,7,1,text_staging);
 }
}
static uint8_t overworld(void){
 uint8_t i=map_workspace.properties[11]&63;
 if(story_transition==192){
  /* B750 explicit F9 carries a destination. Terrain exits use the
   * property row, which is zero for the fire crystal room. */
  if(field.world==3&&(field.map==218||(field.map==CABIN_MAP&&npc_active&&npc_event==162)))i=story_destination&63;
  else if(!field.world&&(field.map==173||field.map==134||field.map==FIRE_MAP||field.map==148||field.map==193))i=story_destination&63;
  region(0x5480u+i,&gate_x,1);region(0x54c0u+i,&gate_y,1);
 }
 load_world(gate_x,gate_y);world_video(0);
#ifdef FF3_PAIRED
 if(field.world==3&&(ff3_game_state[17]&128)){water_start();return ff3_field_render(2);}
#endif
 return ff3_field_render(1);
}

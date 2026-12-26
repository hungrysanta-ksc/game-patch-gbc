/* Bound world ROM pages. CC47's rows and the result of 8F43 are independent:
 * the same tile may stop being a gate after a story flag changes. */
void ff3_party_copy(uint8_t bank,const void*src,void*dst,uint16_t n) NONBANKED;
static uint8_t slot,song,sound,rate,counter[3],gate_x,gate_y;
volatile uint8_t world_loaded,world_save;
static void region(uint16_t addr,void *dst,uint16_t size){
 while(size){
  uint8_t n=size>128?128:size;
  ff3_party_copy(194,(const void*)addr,dst,n);
  addr+=n;dst=(uint8_t*)dst+n;size-=n;
  if(scene_phase==1)ff3_native_service();
 }
}
static void window_rows(void){
 uint8_t i,y,x=story_world_x,n=x>224?(uint8_t)(0-x):32;
 uint16_t a;uint8_t *dst=map_workspace.tiles;
 for(i=0;i<32;i++,dst+=32){
  y=story_world_y+i;a=0x4000u+((uint16_t)(y&63)<<8);
  ff3_party_copy(190+(y>>6),(const void*)(a+x),dst,n);
  if(n<32)ff3_party_copy(190+(y>>6),(const void*)a,dst+n,32-n);
  if(scene_phase==1&&!(i&3))ff3_native_service();
 }
}
/* BCE6/BD2C still see the old camera; choose before rebasing. */
uint8_t ff3_world_group(void) BANKED {
 uint8_t id,x=(uint8_t)(story_world_x+field.x+7)>>5,y=(uint8_t)(story_world_y+field.y+7)>>5;
 region(0x5500u+(field.world?y*8+x:(y&3)*4+(x&3)),&id,1);
 return id;
}
uint8_t ff3_world_step(void) BANKED {
 uint8_t dx=0,dy=0,id;
 if(field.next&1)return 0; /* C6CD, on foot */
 if(field.next&128){
  if(field.property>=64)return 0; /* C911 event has a distinct consumer */
  region(0x5440u+field.property,&id,1);
  if(!find_map(field.world,id))return 0;
  gate_x=story_world_x+field.target_x;gate_y=story_world_y+field.target_y;
  story_destination=id;field.trigger=128;
 }else if(field.next&64)ff3_field_encounter(npc_active);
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
 field.map=255;field.rate=rate;depth=0;
 window_rows();
 region(0x4000,map_workspace.metas,512);region(0x4200,map_workspace.attributes,128);
 region(0x4280,map_workspace.collision,256);region(0x4380,map_workspace.palette,32);
 memset(map_workspace.properties,0,16);map_workspace.properties[10]=song;
 memset(object_part1,0,192);memset(object_part2,0,192);object_count=0;
 position(16,16);
}
static void world_video(void){
 VBK_REG=0;
 region(0x4400,(void*)0x9000,2048);region(0x4c00,(void*)0x8800,2048);
 set_bkg_palette(0,4,map_workspace.palette);_shadow_OAM_base=0;LCDC_REG=3;
}
/* C8E6 after a battle. The suspended field already owns the row window,
 * camera and both random cursors. Replace only the battle VRAM state. */
uint8_t ff3_world_restore(void) BANKED {
 DISPLAY_OFF;HIDE_WIN;world_video();WX_REG=7;WY_REG=80;
 memset(shadow_OAM,0,160);memset(field_oam,0,160);
 return ff3_field_render(1);
}
uint8_t ff3_story_resume(void) BANKED {
 uint8_t header[7],world;
 DISPLAY_OFF;HIDE_WIN;region(0x5410,header,7);rate=header[6];
 slot=header[0];song=header[1];sound=header[2];memcpy(counter,header+3,3);
 region(0x5808,&world,1);
 if(slot<1||slot>3||(world!=0&&world!=3))return 0;
 world_loaded=ff3_save_read(slot,ff3_game_state);
 if(world_loaded){
  if(ff3_game_state[8]!=world||ff3_game_state[15])return 0;
  counter[0]=0x55;counter[1]=0xaa;counter[2]=ff3_game_state[20];
  ff3_save_count_commit(counter);
 }else{
  region(0x5800,ff3_game_state,1024);
  if(!ff3_state_valid(ff3_game_state))return 0;
 }
 ff3_field_init();field.world=world;
 load_world(ff3_game_state[9]+7,ff3_game_state[10]+7);world_video();
 return 1;
}
/* A597 and A897: indoor menu excludes save. The local cartridge is
 * already bound to a single selected slot, so enter A908 directly. */
void ff3_world_menu(uint8_t pressed) BANKED {
 uint8_t p[4],ok;
 if(!world_save){
  if(!story_world||!(pressed&J_START))return;
  ff3_field_flush();ff3_event_audio(0x97);
  if(ff3_text_open_source(0x14c))world_save=1;
  return;
 }
 if(!(pressed&(J_A|J_B)))return;
 ff3_text_close();
 if(world_save==1&&(pressed&J_A)&&!(pressed&J_B)){
  p[0]=field.world;p[1]=0;p[2]=story_world_x+field.x;p[3]=story_world_y+field.y;
  ff3_save_menu_prepare(ff3_game_state,counter,p);ff3_native_service();
  ok=ff3_save_write(slot,ff3_game_state);ff3_native_service();
  if(ok)ff3_save_count_commit(counter);
  if(ff3_text_open_source(ok?0x14d:0x14e))world_save=ok?2:3;
 }else world_save=0;
}
static uint8_t overworld(void){
 uint8_t i=map_workspace.properties[11]&63;
 if(story_transition==192){
  region(0x5480u+i,&gate_x,1);region(0x54c0u+i,&gate_y,1);
 }
 load_world(gate_x,gate_y);world_video();return ff3_field_render(1);
}

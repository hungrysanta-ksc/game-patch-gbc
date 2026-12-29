#pragma bank 10
#include <gb/cgb.h>
#include <string.h>
#include "exploration.h"
#include "text-vblank.h"
#include "platform.h"
#include "exploration-art.h"
#ifdef FF3_PAIRED
#include "npc-dialogue.h"
#endif
#ifdef FF3_SCENE_LAYOUT
#include "scene-loop.h"
void ff3_native_service(void) NONBANKED;
#endif
#ifdef FF3_WORLD
#include "story-field.h"
extern uint8_t ff3_game_state[1024];
void ff3_party_copy(uint8_t bank,const void*src,void*dst,uint16_t n) NONBANKED;
static uint8_t leader(void){
 const uint8_t *p=ff3_game_state+256+ff3_game_state[14];
 return p[2]&0x20?22:p[2]&8?23:p[0]&63;
}
#undef FIELD_GRAPHIC
#define FIELD_GRAPHIC leader()
#endif
static void cell(uint8_t x,uint8_t y,uint8_t *tile,uint8_t *attr){uint8_t m;
 x&=127;y&=127;m=((x|y)&64)?map_workspace.properties[3]:map_workspace.tiles[(uint16_t)(y>>1)*32+(x>>1)];
 if(m>=128){field.error=1;m=0;}*tile=map_workspace.metas[(uint16_t)m*4+(y&1)*2+(x&1)];*attr=map_workspace.attributes[m];
}
/* Adjacent horizontal cells share one original metatile/attribute lookup. */
static void row_cells(uint8_t y){
 uint8_t x=field.cache_x,i=0,m,pos,attr;const uint8_t *p,*map=map_workspace.tiles+(uint16_t)((y&63)>>1)*32;
 while(i<32){m=((x|y)&64)?map_workspace.properties[3]:map[x>>1];if(m>=128){field.error=1;m=0;}
  p=map_workspace.metas+(uint16_t)m*4+(y&1)*2;attr=map_workspace.attributes[m];pos=x&31;
  field_staging[pos]=p[x&1];field_staging[pos+32]=attr;i++;
  if(!(x&1)&&i<32){field_staging[pos+1]=p[1];field_staging[pos+33]=attr;i++;x=(x+2)&127;}
  else x=(x+1)&127;
 }
}
static void row(uint8_t y,uint8_t boot){uint16_t a=0x9800u+(uint16_t)(y&31)*32;
 ff3_field_flush();row_cells(y);
 if(boot){VBK_REG=0;memcpy((void*)a,field_staging,32);VBK_REG=1;memcpy((void*)a,field_staging+32,32);VBK_REG=0;}
 else ff3_field_strip(a,1);
}
#ifdef FF3_WORLD
/* E715 publishes one changed metatile. Reuse the strip queue to refresh
 * just the two affected character rows and drain before window transfers. */
void ff3_field_refresh_tile(uint16_t i,uint8_t tile) BANKED {
 uint8_t y=(i>>5)*2,j;
 map_workspace.tiles[i]=tile;
 for(j=0;j<2;j++,y++)if(((y-field.cache_y)&127)<32)row(y,0);
 ff3_field_flush();
}
/* 3B/B8A6 replaces only the first matching tile each invocation. */
void ff3_open_passage(uint8_t tile) BANKED {
 uint16_t i;
 for(i=0;i<1024;i++){
  if(!(i&127))ff3_native_service();
  if(map_workspace.tiles[i]!=tile)continue;
  ff3_field_refresh_tile(i,tile+2);return;
 }
}
#endif
static void column(uint8_t x){uint8_t i;
 for(i=0;i<32;i++)cell(x,(field.cache_y+i)&127,&field_staging[((field.cache_y+i)&31)*2],&field_staging[((field.cache_y+i)&31)*2+1]);
 ff3_field_strip(0x9800u+(x&31),32);
}
/* Complete quads take the direct path; edge sprites preserve the source order
 * and clipping. Build-time conversion already supplies CGB flip/palette bits. */
static uint8_t quad(uint8_t *o,uint8_t n,int16_t x,int16_t y,uint8_t base,const uint8_t *r,uint8_t terrain){
 uint8_t *p=o+((uint16_t)n<<2),sx=(uint8_t)(x+8),sy=(uint8_t)(y+16),hi=(terrain&0x14)?128:0,lo=(terrain&0x24)?128:0,q;int16_t xx,yy;
 if(x>=-7&&x<152&&y>=-7&&y<136){
  if(n>36){field.error=6;return n;}
  *p++=sy;*p++=sx;*p++=base+r[0];*p++=r[1]^hi;
  *p++=sy;*p++=sx+8;*p++=base+r[2];*p++=r[3]^hi;
  *p++=sy+8;*p++=sx;*p++=base+r[4];*p++=r[5]^lo;
  *p++=sy+8;*p++=sx+8;*p++=base+r[6];*p=r[7]^lo;return n+4;
 }
 for(q=0;q<4;q++){xx=x+(q&1)*8;yy=y+(q>=2?8:0);if(xx<=-8||xx>=160||yy<=-8||yy>=144)continue;
  if(n==40){field.error=6;return n;}*p++=(uint8_t)(yy+16);*p++=(uint8_t)(xx+8);*p++=base+r[q*2];*p++=r[q*2+1]^(q<2?hi:lo);n++;}
 return n;
}
#ifdef FF3_PAIRED
#include "field-guest.h"
/* BB55 transfers the second character page in addition to the player.
 * Use the same 0E/9800 and 9900 assets under FF3_NPC_GRAPHICS. VBK1
 * D0..DF is beyond all 12 NPC pages and the leader, lent to menus until
 * close_menu. 9123 assigns the guest the room NPC palette indoors. */
void ff3_guest_upload(uint8_t boot) BANKED {
 FF3Asset a;
 uint8_t id=ff3_game_state[11],common,graphic;
 if(!id)return;
 /* BA A9 / DD7B. The leader uses individual status. The guest
  * inherits only a shared form, with Toad taking priority. */
 common=ff3_game_state[258]&ff3_game_state[322]&ff3_game_state[386]&ff3_game_state[450];
 /* 3B/BAC7..BAE0 skips guest 4's shadow in the 0E/9800 page list. */
 graphic=common&32?22:common&8?23:(id>4?22:23)+id;
 /* 3B/BB9D loads the shadow below two blank tiles even for a
  * transformed party. Clear old guest poses before replacing them. */
 if(id==4){
  memset(text_staging,0,256);
  memcpy(text_staging+32,guest_shadow,sizeof(guest_shadow));
 }else if(id>8||!ff3_asset_open(FF3_NPC_GRAPHICS,graphic,&a)||
    !ff3_asset_read(&a,0,text_staging,256)){field.error=7;return;}
 if(boot){
  VBK_REG=1;memcpy((void*)0x8d00,text_staging,256);VBK_REG=0;
 }else ff3_text_copy(1,0x8d00,text_staging,256);
 if(story_world){
  memcpy(text_staging,guest_colors+8*(id-1),8);
  if(boot)set_sprite_palette(0,1,(const palette_color_t*)text_staging);
  else ff3_text_palette_range(0,0,1,text_staging);
 }
 ff3_native_service();
}
/* DB58..DBE3: byte-wrapped camera deltas, guest origin one pixel
 * above the leader, and the walk-phase bob perpendicular to travel. */
static uint8_t guest_object(uint8_t *o,uint8_t n){
 uint8_t x,y,phase;
 if(field_guest.flags&64)return n;
 x=((field_guest.x-field.x)*16)+field_guest.sx-field.subx-40;
 y=((field_guest.y-field.y)*16)+field_guest.sy-field.suby-52;
 /* DB73 bypasses the walk bob and selects the fixed shadow pose. */
 if(ff3_game_state[11]==4)return quad(o,n,x,y,208,guest_poses+48,field_guest.layer);
 phase=(field_guest.sx|field_guest.sy)&8;
 if(phase){if(field_guest.sx)y--;else x--;}
 return quad(o,n,x,y,208,guest_poses+field_player_poses[field_guest.direction]+phase,field_guest.layer);
}
#endif
static void swap_npc_draw(void){uint8_t *a=object_part1+npc_draw[0],j,t;
 for(j=0;j<4;j++){t=a[j+4];a[j+4]=npc_draw[j+1];npc_draw[j+1]=t;}
 t=a[14];a[14]=npc_draw[5];npc_draw[5]=t;t=a[15];a[15]=npc_draw[6];npc_draw[6]=t;
}
static uint8_t npc_object(uint8_t *o,uint8_t n,uint8_t i){
 uint8_t *a=object_part1+i,*b=object_part2+i,phase,type,clock,base;int16_t px,py;uint16_t pose;
  px=(((uint16_t)a[4]*16+a[6]-field.camera_x+512)&1023)-512;
  py=(((uint16_t)a[5]*16+a[7]-field.camera_y+512)&1023)-515;
  /* A walking phase can shift one pixel left/up; retain the edge candidates. */
  if(field.face!=i&&(px<=-16||px>=161||py<=-16||py>=145))return n;
  pose=(((uint16_t)a[15]<<8)|a[14])-0xb41a;
  base=i;type=a[1]&0xf0;clock=(field.mode==1||field.mode==2)?field.dialogue_frame:field.frame;
  if(!type)phase=((a[6]|a[7])<<1)&8;
  else if(!(type&0x40))phase=0;
  else{if(type&128)clock=(type&16)?clock<<1:clock>>1;phase=clock&8;if((type&0x50)==0x50&&(clock&16))base-=8;}
  /* B1EE consumes E494's turn bit even when the B item picker
   * opened without a dialogue owner. Only the held pose needs face. */
  if((a[13]&128)||(field.face==i&&field.mode==2&&!(type&0x30))){pose=(field.direction&1)?16:(field.direction&2)?0:(field.direction&4)?48:32;a[13]&=127;phase=0;base=i;}
  else if(phase&&!type){if(a[7])px--;else py--;}
  if(px<=-16||px>=160||py<=-16||py>=144)return n;
  pose+=phase+b[5];n=quad(o,n,px,py,base,field_npc_poses+pose,b[1]);
 return n;
}
#ifdef FF3_WORLD
#include "story-field.h"
#include "vehicle-poses.h"
#ifdef FF3_PAIRED
/* B64F/B668 -> 9091. Only the OBJ palette shared between the
 * explosion particles and the guest changes. The CHR stays resident. */
void ff3_boulder_colors(uint8_t guest) BANKED {
 uint8_t id=ff3_game_state[11];
 ff3_field_flush();ff3_text_drain();
 if(guest&&id>8){field.error=7;return;}
 memcpy(text_staging,guest&&id?guest_colors+8*(id-1):blast_colors,8);
 ff3_text_palette_range(0,0,1,text_staging);
}
#endif
static uint8_t parts(uint8_t*o,uint8_t n,uint8_t pose,int16_t x,int16_t y){
 const uint8_t*p=vehicle_parts+vehicle_index[pose];
 uint8_t count=*p++;
 int16_t xx,yy;
 /* D666 masks the first four parked Invincible pieces only for $42 < 4. */
 if((pose==59||pose==60)&&field.vehicle<4){p+=16;count-=4;}
 while(count--){
  xx=x+(int8_t)p[0];yy=y+(int8_t)p[1];
  if(xx>-8&&xx<160&&yy>-8&&yy<144){
   uint8_t*r=o+(uint16_t)n*4;
   if(n>=40){field.error=6;return n;}
   r[0]=yy+16;r[1]=xx+8;r[2]=p[2];r[3]=p[3];n++;
  }
  p+=4;
 }
 return n;
}
static uint8_t parked(uint8_t*o,uint8_t n,uint8_t i,uint8_t pose){
 int16_t x=(int8_t)(ff3_game_state[i+1]-story_world_x-field.x-7);
 int16_t y=(int8_t)(ff3_game_state[i+2]-story_world_y-field.y-7);
 if(x < -6||x>6||y < -6||y>6)return n;
 return parts(o,n,pose,72+x*16-field.subx,64+y*16-field.suby);
}
#ifdef FF3_PAIRED
/* D537..D549 calls DBE4 for a fixed object, independent of
 * terrain. The motion is solely from camera pixel scroll. */
static uint8_t boulder(uint8_t *o,uint8_t n){
 int16_t dx=(int8_t)(81-story_world_x-field.x-7),dy=(int8_t)(54-story_world_y-field.y-7);
 if(dx < -5||dx>6||dy < -4||dy>5)return n;
 return parts(o,n,74,72+dx*16-field.subx,64+dy*16-field.suby);
}
#endif
#ifdef FF3_PAIRED
static uint8_t whirlpool(uint8_t*o,uint8_t n,uint8_t f,uint8_t clock){
 /* D54C uses D603 with four consecutive 2x2 poses, not a map tile. */
 if(!field.world&&(f&5)==4){
  int16_t wx=(int8_t)(67-story_world_x-field.x-7),wy=(int8_t)(32-story_world_y-field.y-7);
  if(wx>=-5&&wx<=6&&wy>=-4&&wy<=5)
   n=parts(o,n,75+((clock>>3)&3),72+16*wx-field.subx,64+16*wy-field.suby);
 }
 return n;
}
#endif
uint8_t world_oam_clock;
#ifdef FF3_PAIRED
uint8_t ff3_abyss(uint8_t*o,uint8_t n,uint8_t clock) BANKED;
void ff3_spray(uint8_t*o,uint8_t clock) BANKED;
#endif
static uint8_t fleet(uint8_t*o,uint8_t n,uint8_t move){
 uint8_t v=field.vehicle,d=field.direction,f=ff3_game_state[32],clock=field.frame,j=world_jump&31;
#ifdef FF3_PAIRED
 /* D8AA/D8B3 -> 8887. Rotate the first six NES entries before clipping.
  * The Invincible stays above the island. A smaller craft and its shadow
  * take four or six slots, so two leading island pieces may move too. */
 int16_t ix=(int8_t)(32-story_world_x-field.x-7),iy=(int8_t)(222-story_world_y-field.y-7);
 uint8_t island=field.world&&field.world<4&&ix>=-6&&ix<=6&&iy>=-6&&iy<=5,behind=v>=4&&v<7;
 if(island){
  ix=72+16*ix-field.subx;iy=64+16*iy-field.suby;
  if(behind)n=parts(o,n,(clock&1)?71:72,ix,iy);
 }
#endif
 if(v){
  uint8_t pose;
#ifdef FF3_PAIRED
  /* D8F4 rotates the displayed heading while C2 still moves south. */
  if(field.world==3&&(ff3_game_state[47]&64)){
   d=spin_dirs[(clock>>3)&3];
   if(v<7)clock&=0xfb; /* D911/D91A replace the small ship's rotor bit. */
   if(++field.npc_tile==64){ff3_game_state[47]&=0xbf;field.npc_tile=0;}
  }
#endif
  pose=(v-1)*8+((d&1)?0:(d&2)?2:(d&4)?4:6);
#ifdef FF3_PAIRED
  /* D7DF jitters the ship for 96 ticks, then raises it. D761
   * uses bit 3 for the rotor, whereas D8E8 normally uses bit 2. */
  /* D697 rises off the top of the cropped viewport. Keep the original
   * signed Y. BEB7 puts its spray before the shadow and the ship. */
  if(v==6&&move<112){
   if(move>=106){
    ff3_spray(o+(n<<2),clock);n+=4;
    if(clock&1)n=parts(o,n,56,72,64);
   }
   n=parts(o,n,26+!!(clock&8),72,(int16_t)move-31);
   if(field.world==4&&clock&1)n=parts(o,n,56,72,64);
   if(move>=106||field.world==4)goto ship_done;
  }
  else if(move<96)n=parts(o,n,18,move&4?73:71,64);
  else if(move<128)n=parts(o,n,18,72,57+((128-move)>>2));
  else if(move!=255)n=parts(o,n,26+!!(clock&8),72,64+move-128);
  else
#endif
  if(world_jump)n=parts(o,n,pose+14+!!(clock&4),72,64-(j<16?j:31-j));
  else n=parts(o,n,pose+!!(v>=4?(clock&4):((field.subx|field.suby)&8)),72,64);
  if(v>=4&&(clock&1))n=parts(o,n,v==7?61:56,world_jump?71:72,64);
 }
#ifdef FF3_PAIRED
ship_done:
 if(field.world==4)return ff3_abyss(o,n,clock);
 if(island&&(!behind||!(clock&1)))n=parts(o,n,behind?73:70+(clock&1),ix,iy);
#endif
 if(ff3_game_state[4]&&v!=7&&ff3_game_state[7]==field.world){
  n=parked(o,n,4,59+!!(clock&16));
  if(clock&1)n=parked(o,n,4,61);
 }
#ifdef FF3_PAIRED
 if(clock&1)n=whirlpool(o,n,f,clock);
#endif
 if(f&1){
#ifdef FF3_PAIRED
  /* D864 alternates relative priority with the parked airship. */
  if(!field.world&&(clock&1))n=boulder(o,n);
#endif
  if(v!=5&&ff3_game_state[0])n=parked(o,n,0,58);
#ifdef FF3_PAIRED
  if(!field.world&&!(clock&1))n=boulder(o,n);
#endif
 }else if(ff3_game_state[3]==field.world){
  if(f&64){if(v!=6)n=parked(o,n,0,58);}
  else if(ff3_game_state[0]&&v!=3&&v!=4)n=parked(o,n,0,57);
 }
#ifdef FF3_PAIRED
 if(!(clock&1))n=whirlpool(o,n,f,clock);
#endif
 return n;
}
#endif
/* Separate composition and scanline accounting to bound SM83 stack spills. */
static uint8_t objects(uint8_t *o){
 uint8_t i,n=0,phase,slot;int16_t px,py;uint16_t pose;
 phase=(field.subx|field.suby)&8;pose=field_player_poses[field.direction&15]+phase+16;px=72;py=61;
 if(phase){if(field.suby)px--;else py--;}
#ifdef FF3_WORLD
 world_oam_clock=field.frame;
 if(story_world&&field.vehicle)return fleet(o,0,255);
#ifdef FF3_PAIRED
 /* D8F4 increments $19 by four per draw. NPC scheduling is idle
  * during both EF 01 and Saronia's scripted fall. F2 7E re-arms
  * the switch, not the counter. Retain C2's actual direction. */
 if((ff3_game_state[47]&64)&&((story_world&&(field.world==3||(!field.world&&ff3_game_state[11]==2&&!(ff3_game_state[32]&1))))||
    (field.world==3&&npc_active&&(npc_event==37||npc_event==86||npc_event==172)))){
  pose=field_player_poses[spin_dirs[(field.frame>>3)&3]]+16;
  px=72;py=61;
  if(npc_event!=86&&++field.npc_tile==64){ff3_game_state[47]&=0xbf;if(field.world)field.npc_tile=0;}
 }
#endif
#endif
#ifdef FF3_WORLD
 if(!cabin_hidden)
#endif
 n=quad(o,n,px,py,192,field_player_poses+pose,field.current);
#ifdef FF3_PAIRED
 if(ff3_game_state[11]){
  /* D849 places the guest before regular NPCs. D864 swaps the guest
   * and parked vehicles every other frame on the floating continent. */
  if(story_world&&(field.frame&1))return guest_object(o,fleet(o,n,255));
  n=guest_object(o,n);
 }
#endif
#ifdef FF3_WORLD
 if(story_world)return fleet(o,n,255);
#endif
 if(!field.mode&&npc_draw_valid)swap_npc_draw();
#ifdef FF3_PAIRED
 /* The rescue has 12 stationary NPCs plus the player. Four goblins
  * at the outer corners and the two left elders are separated by
  * at least 32px vertically. Reuse OAM 28..39 after the top row.
  * Reserve four entries per actor even when clipped at the edge. */
 if(field.world==3&&field.map==86&&(object_part1[64]||object_part1[176])){
  int16_t y=((64u-field.camera_y+512)&1023)-515;
  if(y>-32&&y<104){
   uint8_t *tail=(uint8_t*)(o==field_oam?0xcf30:0xcf00);
   memset(tail,0,48);
   if(!field.pause)ff3_native_service();
   for(slot=0;slot<12;slot++){
    if(slot==6&&!field.pause)ff3_native_service();
    i=((field.mode==0||field.mode==3)&&(field.frame&1))?176-slot*16:slot*16;
    if(!object_part1[i])continue;
    switch(i){
     case 64: npc_object(o,28,i);break;
     case 80: npc_object(o,32,i);break;
     case 0: npc_object(o,36,i);break;
     case 32: npc_object(tail,0,i);break;
     case 128: npc_object(tail,4,i);break;
     case 144: npc_object(tail,8,i);break;
     default: n=npc_object(o,n,i);break;
    }
   }
   if(!field.mode&&npc_draw_valid)swap_npc_draw();
   if(!field.pause)ff3_native_service();
   if(n>28)field.error=6;
   *(uint8_t*)(o==field_oam?0xcf61:0xcf60)=y<0?16:y+16;
   return 40;
  }
 }
 /* Slots 1/2 and 8/9 stand 128 pixels apart. Share the last eight
  * entries only where both rows can enter the camera. Keep both
  * animation phases, facing overrides and original edge clipping. */
 if(!field.world&&field.map==67&&field.camera_y>=216&&field.camera_y<256){
  uint8_t *tail=(uint8_t*)(o==field_oam?0xcf20:0xcf00);
  uint8_t bottom=0,top=32;
  memset(tail,0,32);
  for(slot=0;slot<12;slot++){
   i=((field.mode==0||field.mode==3)&&(field.frame&1))?176-slot*16:slot*16;
   if(!object_part1[i])continue;
   if(i==16||i==32)top=npc_object(o,top,i);
   else if(i==128||i==144)bottom=npc_object(tail,bottom,i);
   else n=npc_object(o,n,i);
  }
  if(!field.mode&&npc_draw_valid)swap_npc_draw();
  if(n>32||bottom>8||top>40)field.error=6;
  *(uint8_t*)(o==field_oam?0xcf61:0xcf60)=44;
  return 40;
 }
#endif
 for(slot=0;slot<12;slot++){i=((field.mode==0||field.mode==3)&&(field.frame&1))?176-slot*16:slot*16;if(!object_part1[i])continue;
  n=npc_object(o,n,i);
 }
 if(!field.mode&&npc_draw_valid)swap_npc_draw();
 return n;
}
#ifdef FF3_PAIRED
/* During the second convergence, slots 1/2 have the same X and
 * adjacent Y. Pack their union into two columns in spare slots 9..11.
 * OAM order, phase and the other moving objects remain unchanged. */
static uint8_t stone_pair(uint8_t *o,uint8_t n){
 uint8_t i,y,t,first,*p=o;
 while(n>=8){
  if(((p[2]>>4)==1||(p[2]>>4)==2)&&(p[2]^p[18])==48)break;
  p+=16;n-=4;
 }
 if(n<8||p[1]!=p[17]||p[3]!=p[19])return object_oam_count;
 if(p[0]==p[16]){
  memmove(p+16,p+32,(n-8)*4);return object_oam_count-4;
 }
 first=p[0]>p[16];y=first?p[16]:p[0];
 if((first?p[0]:p[16])!=y+1)return object_oam_count;
 t=144+((p[2]&15)>>2)*12+first*6;
 for(i=0;i<6;i++){
  p[4*i]=y+(i>>1)*8;p[4*i+1]=p[1]+(i&1)*8;
  p[4*i+2]=t+i;p[4*i+3]=p[3];
 }
 memmove(p+24,p+32,(n-8)*4);return object_oam_count-2;
}
#endif
/* Mark the two ends of each eight-line interval, then prefix-sum it.
 * OAM Y is biased by 16; only lines 16..159 contribute to the LCD limit. */
static uint8_t line_peak(const uint8_t *o,uint8_t n){
 uint8_t y,count=0,peak=0;uint8_t *line;
 memset(text_staging,0,168);
 while(n--){y=*o;o+=4;text_staging[y]++;text_staging[y+8]--;}
 line=text_staging;for(y=0;y<160;y++){count+=*line++;if(y>=16&&count>peak)peak=count;}
 return peak;
}
#ifdef FF3_WORLD
/* 3A/9DA4. Fold one quadrant of 9E3E, then take the high product
 * byte before applying sign. +$100 turns the same lookup into Y. */
static int16_t projection(uint16_t angle,uint8_t radius){
 uint8_t a=(uint8_t)angle;
 int16_t d;
 if(angle&256)a=255-a;
 d=((uint16_t)warp_sine[a]*radius)>>8;
 return (angle&512)?-d:d;
}
#ifdef FF3_PAIRED
/* D73E and D799 share the world owner. Queue tile and OAM changes
 * together during active display so neither page can lead by a tick. */
void ff3_enterprise_frame(uint8_t pose,uint8_t copy) BANKED {
 uint8_t page=field.oam_page,*o,n;
 if(pose!=255){
  page=_shadow_OAM_base==0xc0?0xdc:0xc0;
  o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;
  memset(o,0,160);n=fleet(o,0,pose);
  object_oam_count=n;object_line_peak=line_peak(o,n);
  if(object_line_peak>10)field.error=9;
 }
 while(LY_REG>=144){ff3_native_service();__asm halt __endasm;}
 world_oam_clock=field.frame;
 ff3_field_publish(page,(uint8_t)field.camera_x,(uint8_t)field.camera_y);
 if(copy)ff3_text_copy(1,0x8600,text_staging+176,64);
 field.oam_page=page;field.draws++;field.frame++;
 ff3_native_service();ff3_field_flush();
}
/* A520 -> A3EA. A85A publishes the previous page before the first
 * shot. D8D3 owns both ship and shadow, 9B5D publishes shot four's
 * final pose before 9A70 splits the first four OBJ into fragments. */
void ff3_shootdown(void) BANKED {
 extern void ff3_boulder(void) BANKED;
 uint8_t i,speed,radius,d,clock,spin=0,n,page,*o,*p;
 uint16_t angle;
 int16_t x,y;
 ff3_field_flush();field.render_busy=1;
 ff3_field_publish(field.oam_page,(uint8_t)field.camera_x,(uint8_t)field.camera_y);
 ff3_native_service();ff3_field_flush();
 for(i=0;i<sizeof(cannon_arcs);i+=4){
  angle=cannon_arcs[i]|((uint16_t)cannon_arcs[i+1]<<8);
  radius=cannon_arcs[i+2];speed=cannon_arcs[i+3];
  do{
   clock=++field.frame;
   page=_shadow_OAM_base==0xc0?0xdc:0xc0;
   o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;
   memset(o,0,160);
   d=spin?spin_dirs[(clock>>3)&3]:field.direction;
   n=parts(o,0,24+(d==1?0:d==2?2:d==4?4:6)+(!spin&&!!(clock&4)),72,64);
   if(clock&1)n=parts(o,n,56,72,64);
   if(spin&&!--spin)ff3_game_state[47]&=0xbf;
   x=116-32+projection(angle,radius);y=116-31+projection(angle+256,radius);
   if(x>0&&x<168&&y>8&&y<160){
    p=o+(n++<<2);p[0]=y;p[1]=x;p[2]=26;p[3]=12;
   }
   object_oam_count=n;object_line_peak=line_peak(o,n);
   world_oam_clock=clock;
   ff3_field_publish(page,(uint8_t)field.camera_x,(uint8_t)field.camera_y);
   field.oam_page=page;field.draws++;
   ff3_native_service();ff3_field_flush();
   angle+=speed&128?-2:2;radius-=speed&15;
  }while(radius>=32);
  spin=64;ff3_game_state[47]|=64;
 }
 field.npc_tile=0;
 ff3_boulder();
}
#endif
/* 3B/A1F7..A263. EF 0D borrows the hidden slot-zero star. The field
 * owner keeps its OAM pages and timer; no NPC movement or BG updates.
 * 3A/9DA4 takes the high byte of each unsigned product before rotation. */
void ff3_fire_warp(void) BANKED {
 uint8_t frame,page,*o,n,i,radius=234;
 uint16_t angle;
 int16_t dx,dy;
 const uint8_t *pose,*tail;
 ff3_field_flush();
 /* The mirror has twelve NPC slots. Wait until the last dragon has
  * disappeared before borrowing slots 4..10 for the overlapping stars. */
 if((field.world==3&&(field.map==203||field.map==59||field.map==57))||(!field.world&&(field.map==148||field.map==6||field.map==11||field.map==29))){
  for(i=0;i<sizeof(warp_tiles)/256;i++){
   memcpy(text_staging,warp_tiles+((uint16_t)i<<8),256);
   ff3_text_copy(1,0x8400u+((uint16_t)i<<8),text_staging,256);
   ff3_native_service();
  }
 }
 field.render_busy=1;
 for(frame=0;frame<112;frame++,radius-=2){
  page=(_shadow_OAM_base==0xc0)?0xdc:0xc0;
  o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;
  memset(o,0,160);
  i=field.direction&15;
#ifdef FF3_PAIRED
  /* E244 draws once after F2 7E. B6B4 zeroes F0 for EF 0D.
   * A20C draws the remaining 63 spin poses, then C7 facing up. */
  if(field.world==3&&(field.map==61||field.map==73)&&(ff3_game_state[47]&64)){
   i=spin_dirs[((frame+1)>>3)&3];
   if(frame==62)ff3_game_state[47]&=0xbf;
  }
#endif
  n=quad(o,0,72,61,192,field_player_poses+16+field_player_poses[i],field.current);
#ifdef FF3_PAIRED
  /* 217 has broader opaque areas. Keep the player live and replace
   * all eight copies only on the nine overloaded frames. */
  if(field.map==217&&frame>=103){
   extern uint8_t ff3_cloud_tail(uint8_t *o,uint8_t frame) BANKED;
   n=ff3_cloud_tail(o,frame-103);
  }else
#endif
  {
   /* B27E uses the slot-zero palette selector C0 for the Cloud. */
   pose=field_npc_poses+(field.map==217?208:16)+(((frame+1)>>1)&8);
   angle=(uint16_t)frame<<2;
   for(i=0;i<(frame<103?8:2);i++,angle+=128){
    dx=projection(angle,radius);
    dy=projection(angle+256,radius);
    n=quad(o,n,72+dx,65+dy,0,pose,0);
   }
   /* Star portals keep the front pair live, merging the back six. */
   if(frame>=103){
    tail=warp_tail+warp_index[frame-103];i=*tail++;
    memcpy(o+n*4,tail,i*4);n+=i;
   }
  }
  object_oam_count=n;object_line_peak=line_peak(o,n);
  if(field.error||object_line_peak>10){field.error=9;break;}
  world_oam_clock=frame+1;
  ff3_field_publish(page,(uint8_t)field.camera_x,(uint8_t)field.camera_y);
  field.oam_page=page;field.draws++;
  ff3_native_service();ff3_field_flush();SHOW_SPRITES;
 }
 field.render_busy=0;
}
#endif
uint8_t ff3_field_render(uint8_t boot) BANKED {
 uint8_t i,page,tx,ty,*o;uint16_t begin,stage,elapsed;FF3Asset a;
#ifdef FF3_PAIRED
 /* A fast airship can reach the next strip while a strided column is
  * still draining, especially on a CC47 rebase. Don't skip a strip. */
 if(!boot&&story_world&&field.vehicle>=4&&(field.pending||field.upload_pending))ff3_field_flush();
#endif
 if(!boot&&(field.pending||field.upload_pending))return 0;
 field.render_busy=1;begin=ff3_clock_now();
 field.camera_x=((((uint16_t)((field.x+7)&63)<<4)+field.subx)-72)&1023;
 field.camera_y=((((uint16_t)((field.y+7)&63)<<4)+field.suby)-64)&1023;
 tx=((field.camera_x>>3)-4)&127;ty=((field.camera_y>>3)-4)&127;
 if(boot){DISPLAY_OFF;
#ifdef FF3_WORLD
  if(!story_world)ff3_treasure_restore();
#endif
  field.cache_x=tx;field.cache_y=ty;for(i=0;i<32;i++){row((ty+i)&127,1);
#ifdef FF3_SCENE_LAYOUT
   if(scene_mode&&(scene_phase==4||scene_phase==1))ff3_native_service();
#endif
  }
  if(!ff3_asset_open(FF3_NPC_GRAPHICS,FIELD_GRAPHIC,&a)||!ff3_asset_read(&a,0,text_staging,256)){field.error=7;return 0;}
  VBK_REG=1;memcpy((void*)0x8c00,text_staging,256);VBK_REG=0;
#ifdef FF3_PAIRED
  if(ff3_game_state[11])ff3_guest_upload(1);
#endif
#ifdef FF3_WORLD
#ifdef FF3_PAIRED
  if(!field.world&&field.map==148){
   extern void ff3_stone_tiles(void) BANKED;
   ff3_stone_tiles();
  }
#endif
  /* Slots 0..3 are the room's NPCs, 12 is the player. Restore the
   * shared overlap patterns with the field after combat as well. */
  if((!field.world&&(field.map==149||field.map==115))||(field.world==3&&(field.map==61||field.map==73||field.map==74||field.map==75||field.map==231))){
   for(i=0;i<sizeof(warp_tiles)/256;i++){
    VBK_REG=1;memcpy((void*)(0x8400u+((uint16_t)i<<8)),warp_tiles+((uint16_t)i<<8),256);VBK_REG=0;
    ff3_native_service();
   }
  }
#ifdef FF3_PAIRED
  {uint8_t index=ff3_game_state[14],*member=ff3_game_state+256+index;
   uint8_t job=FF3_LEADER_COLOR(member);
   if(job>22){field.error=7;return 0;}
   FF3_LOAD_LEADER_COLOR(job,index,text_staging);}
#else
  ff3_party_copy(FF3_WORLD_RESOURCES,(const void*)0x5400,text_staging,16);
#endif
  set_sprite_palette(2,2,(const palette_color_t*)text_staging);
#else
  set_sprite_palette(2,2,field_player_palette);
#endif
 }else{
  if(tx!=field.cache_x){if(((tx-field.cache_x)&127)==1){field.cache_x=tx;column((tx+31)&127);}else if(((field.cache_x-tx)&127)==1){field.cache_x=tx;column(tx);}else field.error=8;}
  if(ty!=field.cache_y){if(((ty-field.cache_y)&127)==1){field.cache_y=ty;row((ty+31)&127,0);}else if(((field.cache_y-ty)&127)==1){field.cache_y=ty;row(ty,0);}else field.error=8;}
 }
 stage=ff3_clock_now();elapsed=stage-begin;if(elapsed>field.max_bg_ticks)field.max_bg_ticks=elapsed;
 page=(_shadow_OAM_base==0xc0)?0xdc:0xc0;o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;memset(o,0,160);
#ifdef FF3_PAIRED
 *(uint8_t*)(page==0xdc?0xcf61:0xcf60)=0;
#endif
 object_oam_count=objects(o);object_line_peak=line_peak(o,object_oam_count);
#ifdef FF3_PAIRED
 if(object_line_peak>10&&!field.world&&field.map==148&&field.mode==3){
  object_oam_count=stone_pair(o,object_oam_count);object_line_peak=line_peak(o,object_oam_count);
 }
#endif
 if(object_line_peak>10){field.error=9;return 0;}
 elapsed=ff3_clock_now()-stage;if(elapsed>field.max_oam_ticks)field.max_oam_ticks=elapsed;stage=ff3_clock_now();
 if(boot){_shadow_OAM_base=page;SCX_REG=(uint8_t)field.camera_x;SCY_REG=(uint8_t)field.camera_y;LCDC_REG=boot==2?0x81:0x83;}
 else ff3_field_publish(page,(uint8_t)field.camera_x,(uint8_t)field.camera_y);
 field.oam_page=page;field.draws++;
 elapsed=ff3_clock_now()-stage;if(elapsed>field.max_publish_ticks)field.max_publish_ticks=elapsed;elapsed=ff3_clock_now()-begin;if(elapsed>field.max_render_ticks)field.max_render_ticks=elapsed;
 field.render_busy=0;return 1;
}

/* 3B/B6B4 -> A503 -> 3A/9AB8. The event caller owns E0/E1 palettes
 * and F8 audio. Only the two existing OAM buffers and idle text staging
 * area are live here. No scene reload or incremental VRAM work per tick. */
/* Both entry points are banked. Keep the complete blast loop and tables
 * beside the resident entry assets, away from the field step kernel. */
#pragma bank 218
#include <gb/cgb.h>
#include <string.h>
#include "platform.h"
#include "exploration.h"
#include "field-guest.h"
#include "text-vblank.h"
#include "boulder-data.h"
extern uint8_t world_oam_clock;
void ff3_native_service(void) NONBANKED;

/* BDE0. Slots 0..15 are the boulder page or the surface island;
 * BE55 adds the cannonball alongside the fire in free slots 16..26.
 * world_video has the LCD off and VBK1 selected, and owns palette 4. */
void ff3_boulder_upload(void) BANKED {
 if(field.world){
  memcpy((void*)0x8100,blast_tiles,160);
  memcpy((void*)0x81a0,blast_ball,16);
 }else memcpy((void*)0x8000,blast_tiles,sizeof(blast_tiles));
 ff3_native_service();
}

/* 9B73..9C1B. Eight fragments keep their *NES* positions even outside
 * the narrower LCD. Only a source wrap removes a piece permanently. */
static void advance_pieces(uint8_t clock,uint8_t ship){
 uint8_t i=ship?8:0,x,y,d,*p=text_staging;
 uint8_t active=blast_bits[clock&7]&blast_mask[clock>>3];
 for(;i<(ship?12:8);i++,p+=4){
  y=p[0];x=p[1];
  if(active){
   const uint8_t *v=blast_delta+blast_paths[i]+((clock&7)<<1);
   d=v[0];
   if(d){
    x+=d;
    if((d==1&&!x)||(d==255&&x==255))y=248;
   }
   if(v[1]&&--y>=240)y=248;
  }
  if(y<240){y+=blast_dy[clock];if(y>=240)y=248;}
  p[0]=y;p[1]=x;p[3]=12|(clock&96);
 }
}

/* 9B14 -> 999C -> 9A34 -> DA3A. Each group is four OBJ tiles.
 * The importer checks all five unrolled groups fit in the viewport. */
static void explosions(uint8_t *o,uint8_t clock,uint8_t ship){
 uint8_t step=clock>>2,x=ship?96-32:80-32,y=ship?72-31:80-31,i;
 const uint8_t *s,*pose;
 const uint8_t *fire=blast_fire+(ship?40:0);
 while(step>=5)step-=5;
 s=blast_rows+step*15u;
 for(i=0;i<5;i++){
  x+=*s++;y+=*s++;pose=fire+(*s++<<3);
  *o++=y;  *o++=x;  *o++=*pose++;*o++=*pose++;
  *o++=y;  *o++=x+8;*o++=*pose++;*o++=*pose++;
  *o++=y+8;*o++=x;  *o++=*pose++;*o++=*pose++;
  *o++=y+8;*o++=x+8;*o++=*pose++;*o++=*pose++;
 }
}

/* Only 9AF2 also contains the actual world objects, including
 * the shadow and the approach-dependent boulder. Check it once. */
static uint8_t check_oam(const uint8_t *o){
 uint8_t i,y,count=0,peak=0,n=0,*lines=text_staging+32;
 memset(lines,0,168);
 for(i=0;i<40;i++,o+=4)if((y=o[0])&&y<160){
  lines[y]++;lines[y+8]--;n++;
 }
 for(i=0;i<160;i++){
  count+=lines[i];
  if(i>=16&&count>peak)peak=count;
 }
 object_oam_count=n;object_line_peak=peak;
 return peak<=10;
}

void ff3_boulder(void) BANKED {
 uint8_t i,t,page,*o,*r,*p,ship=field.world==3,count=ship?4:8;
 ff3_field_flush();
 ff3_guest_reset();
 field.render_busy=1;if(!ship)field.frame=0;
 /* 9AF2 copies just the leading four sprites of the current airship. */
 r=field.oam_page==0xdc?field_oam:(uint8_t*)shadow_OAM;
 for(i=0;i<4;i++)if(r[4*i]!=blast_origin[2*i]||r[4*i+1]!=blast_origin[2*i+1]){
  field.error=9;field.render_busy=0;return;
 }
 memcpy(text_staging,r,16);
 if(!ship)memcpy(text_staging+16,blast_rock,16);
 for(i=0,p=text_staging;i<count;i++,p+=4){
  p[0]+=31;p[1]+=32;
 }
 /* 9A7F has already published the last projectile. 9A91 draws
  * fire before advancing debris, 9AC2 does it in reverse order. */
 if(ship)advance_pieces(0,1);
 for(t=ship;t<128;t++){
  page=_shadow_OAM_base==0xc0?0xdc:0xc0;
  o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;
  if(ship){
   explosions(o+16,t-1,1);memset(o+96,0,64);
  }else if(!t)memcpy(o,r,128);
  else{
   explosions(o,t,0);
   memset(o+80,0,48);
  }
  for(i=0,p=text_staging;i<count;i++,p+=4){
   uint8_t *d=o+(ship?0:128)+4*i;
   if(p[0]<=39||p[0]>=191||p[1]<=32||p[1]>=200)memset(d,0,4);
   else{d[0]=p[0]-31;d[1]=p[1]-32;d[2]=p[2];d[3]=p[3];}
  }
  if(t){
   /* The eight starting coordinates are fixed. 9B14 and 9B73
    * generate the same scanline usage for every permitted pose. */
   uint8_t budget=blast_budget[(ship?127:0)+t-1];
   object_oam_count=20+(budget>>4);object_line_peak=budget&15;
  }else if(!check_oam(o)){field.error=9;field.render_busy=0;return;}
  world_oam_clock=t-ship;
  ff3_field_publish(page,(uint8_t)field.camera_x,(uint8_t)field.camera_y);
  field.oam_page=page;field.draws++;
  ff3_native_service();ff3_field_flush();
  field.frame++;
  advance_pieces(t,ship);
 }
 /* 9ACC. The E1 caller also switches the travel row ($46) to foot. */
 field.vehicle=0;
 if(ship){
  ff3_game_state[0]=0;ff3_game_state[1]=83;ff3_game_state[2]=71;ff3_game_state[3]=3;
 }else{
  ff3_game_state[32]&=254;
  ff3_game_state[47]|=64;
  ff3_game_state[1]=80;ff3_game_state[2]=80;ff3_game_state[0]=1;
 }
 field.render_busy=0;field.render_dirty=1;
}

#ifndef STATE_HOST
#pragma bank 49
#include <gb/gb.h>
#include "battle-animation-video.h"
#include "battle-party-oam.h"
#include "battle-strike-video.h"
#include "battle-motion-sprites.h"
#include "battle-magic-video.h"
#include "battle-workspace.h"
#include "text-vblank.h"
extern Ff3PartyOam party_state;
extern uint8_t __at(0xd600) animation_source[160];
extern uint8_t __at(0xdc00) party_oam0[160];
extern uint8_t __at(0xdd00) party_oam1[160];
extern volatile uint8_t party_page,party_pending,native_request,native_argument;
extern uint8_t next_page;
uint8_t ff3_landslide_lease(uint16_t bytes) BANKED;
void ff3_native_service(void) NONBANKED;
#else
#include <stdint.h>
#endif
#include <string.h>
#include "battle-landslide.h"

/* B9EF..BA94. The 7900,7906,790C,7912 arrays are private to this
 * action. BA20 increments DP $90, not a combat RNG stream. AC35's
 * last 90EA leaves the fourth party member's effective frame there. */
typedef struct {
 uint8_t x[6],y[6],ticks[6],shown[6],cursor,retained,back;
 uint8_t random[64];
} Slide;
static void begin(Slide*s,uint8_t last,uint8_t back){
 memset(s->shown,0,6);memcpy(s->ticks,slide_start,6);
 s->cursor=last;s->back=back;
}
/* BA95 preserves the six source slots even when a corner is empty.
 * The V6 projection changes travel only. Every 8x8 cell is represented
 * by the same ink in a vertical pair. No particle alternation. */
static uint8_t draw(Slide*s,uint8_t*raw,uint8_t*out){
 uint8_t i,k,x,y,n=0,small,tx,ty,other,a=s->back?43:11;
 const uint8_t*tiles;
 memset(raw,240,160);
 for(i=0;i<6;i++){
#ifndef STATE_HOST
  if(!(i&1))ff3_native_service();
#endif
  if(!--s->ticks[i]){
   s->ticks[i]=10;s->y[i]=8;s->shown[i]=1;
   if(s->cursor>=63)return 255;
   s->x[i]=slide_origin[i]+(s->random[++s->cursor]&56);
  }
  if(!s->shown[i])continue;
  x=s->x[i];y=s->y[i];
  if(!x||x==248||y>=136){s->shown[i]=0;continue;}
  small=s->ticks[i]&1;tiles=slide_cells+(small?6:0);
  /* Five odd starts and one even start cap all 6 particles at 22
   * vertical pairs. Reject malformed input before emitting cells. */
  if(!s->ticks[i]||s->ticks[i]>10||x<8||x>232||n>(small?20:18))return 255;
  for(k=0;k<6;k++){
   *raw++=y-1+(k>>1)*8;*raw++=*tiles++;*raw++=s->back?67:3;
   tx=x+(k&1)*8;*raw++=s->back?247-tx:tx;
  }
  s->x[i]=x-8;s->y[i]=y+12;
  /* X 8..232 becomes 4..144. The tenth step ends at scanline 104. */
  tx=(x>>3)*5-1;tx=s->back?160-tx:8+tx;
  other=s->back?tx-8:tx+8;
  ty=16+(10-s->ticks[i])*9;
  if(small){
   *out++=ty;*out++=other;*out++=8;*out++=a;
   *out++=ty+8;*out++=tx;*out++=10;*out++=a;
   n+=2;
  }else{
   for(k=0;k<4;k++){
    *out++=ty+(k>>1)*16;*out++=(k&1)?other:tx;*out++=2*k;*out++=a;
   }
   n+=4;
  }
 }
 return n;
}

#ifndef STATE_HOST
/* The magic lease owns [0,144) for the retained scanline census and
 * [576,648) for the paired base. Reuse the ordinary future-OAM scratch. */
#define slide ((Slide*)(battle_workspace.map+144))
#define histogram (battle_workspace.map+320)
#define paired (battle_workspace.map+576)
uint8_t ff3_landslide(uint8_t t) BANKED {
 uint8_t i,j,n=0,page=party_page^1,*out=page?party_oam1:party_oam0,*line;
 /* Retire the last visible OBJ page before restoring borrowed CHR. */
 if(t==65)return ff3_landslide_lease(0)?2:0;
 if(!t){
  i=ff3_landslide_lease(sizeof(slide_tiles));if(!i)return 0;
  slide->retained=i-1;
  begin(slide,party_state.hidden[3]?0:party_state.pose[3]&127,party_state.battle_type==0x88);
  if(slide->cursor>20||!ff3_motion_rng_copy(battle_rng_cursor.variant,0,slide->random))return 0;
  memcpy(text_staging,animation_state.spell==2?meteor_tiles:slide_tiles,sizeof(slide_tiles));ff3_text_copy(1,0x8000,text_staging,sizeof(slide_tiles));
  memcpy(text_staging,animation_state.spell==2?meteor_palette:slide_palette,8);ff3_text_palette_range(0,3,1,text_staging);
  memset(animation_source,240,160);
  while(native_request){ff3_native_service();__asm halt __endasm;}
  native_argument=animation_state.sound&127;native_request=7;
 }else{
  n=draw(slide,animation_source,out);if(n>22)return 0;
  /* BA07 waits before constructing the frame. BB0F clears the final
   * construction before BB12 waits. Publish only the retained base. */
  if(t==64){memset(animation_source,240,160);n=0;}
 }
 if(slide->retained>18||n+slide->retained>40)return 0;
 memcpy(histogram,battle_workspace.map,144);
 for(i=0;i<n;i++){
  if(!(i&7))ff3_native_service();
  if(out[i*4]<16||out[i*4]>144)return 0;
  line=&battle_workspace.map[304+out[i*4]];
  for(j=0;j<16;j++)if(++line[j]>10)return 0;
 }
 memcpy(out+4*n,paired,4*slide->retained);
 memset(out+4*(n+slide->retained),0,4*(40-n-slide->retained));
 magic_tall=1;next_page=page;party_pending=1;
 while(party_pending){ff3_native_service();__asm halt __endasm;}
 animation_video_frames++;if(animation_video_probe)animation_video_gate=1;
 return 1;
}
#endif

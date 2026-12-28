#pragma bank 125
#include <gb/cgb.h>
#include <string.h>
#include "battle-animation-video.h"
#include "battle-strike-video.h"
#include "battle-motion-sprites.h"
#include "battle-effect-freeze.h"
#include "battle-dense-oam.h"
extern uint8_t __at(0xd600) animation_source[160];
#include "battle-workspace.h"
#include "battle-party-oam.h"
#include "text-vblank.h"
#include "strike-assets.h"
#include "summon-assets.h"
extern Ff3PartyOam party_state;
extern uint8_t __at(0xd6a0) animation_base[160];
extern uint8_t __at(0xdc00) party_oam0[160];
extern uint8_t __at(0xdd00) party_oam1[160];
#include "battle-profile.h"
extern volatile uint8_t party_page,party_pending,quake_next,native_request,native_argument;
extern uint8_t next_page;
void ff3_party_copy(uint8_t bank,const void*source,void*dest,uint16_t n) NONBANKED;
void ff3_native_service(void) NONBANKED;

/* Exclusive between the release of pre_charge and the step back. No
 * extra WRAM. The first 64 bytes cache the current RNG-0 table quarter. */
#define work battle_workspace.map
#define saved (work+72)
#define impact (work+104)
#define colors (work+248)
#define point (work+264)
#define school (work+320)
uint8_t ff3_summon_wand(uint8_t t) BANKED {return summon_wands[t>>2];}
void ff3_summon_charge(uint8_t*color) BANKED {
 memcpy(text_staging,summon_charge,256);ff3_text_copy(0,0x8490,text_staging,256);
 memcpy(color,summon_color,8);
}
static void save_colors(void){
 uint8_t i,ok,j;
 for(i=0;i<32;i++){
  ok=0;while(!ok){while(STAT_REG&3);CRITICAL{if(!(STAT_REG&3)){OCPS_REG=i;saved[i]=OCPD_REG;ok=1;}}}
 }
 for(i=0;i<16;i++){
  ff3_native_service();
  for(j=0;j<64;j++)if(saved[2*i]==summon_rgb[2*j]&&saved[2*i+1]==summon_rgb[2*j+1])break;
  colors[i]=j==64?15:j;
 }
}
static void tint(const uint8_t*src,uint8_t shift,uint8_t fade){
 uint8_t i,c;
 for(i=0;i<16;i++){
  c=src[i];
  if(shift&&(i&3))c=(((c+shift*16)&48)|((c+shift*2)&15));
  if(fade)c=(c<fade*16)?15:c-fade*16;
  text_staging[2*i]=summon_rgb[2*c];text_staging[2*i+1]=summon_rgb[2*c+1];
 }
 ff3_text_palette_range(0,0,4,text_staging);
}
void ff3_summon_restore(uint8_t i) BANKED {
 if(!i){memcpy(text_staging,school,256);ff3_text_copy(0,0x8490,text_staging,256);}
 if(i<16)tint(colors,i+1,0);
 else{memcpy(text_staging,saved,32);ff3_text_palette_range(0,0,4,text_staging);}
}
static uint8_t draw(void){
 uint8_t i=battle_rng_cursor.counter[0]++;
 if(point[3]!=(i>>6)){ff3_motion_rng_copy(battle_rng_cursor.variant,i&192,work);point[3]=i>>6;}
 return work[i&63];
}
static void post(uint8_t kind){
 while(native_request){ff3_native_service();__asm halt __endasm;}
 native_argument=titan_sfx[kind];native_request=7;
}
/* 8E76 consumes the original sparse 5 x 7 grid. Use the same right
 * edge for the intact 40px width and mirror for the surprise formation.
 * The nine independent impact objects run behind the 30 Titan objects. */
static void blank(uint8_t*out){
 memset(out,0,128);memcpy(out+128,animation_base+128,32);
}
static uint8_t body(uint8_t*out,uint8_t slide,uint8_t hit){
 uint8_t i,v,x,y,n=0,back=party_state.battle_type==0x88;
 blank(out);
 for(i=0;i<35;i++){
  if(!(i&7))ff3_native_service();
  v=titan_map[i];if(v==255)continue;
  x=120+slide+8*(i%5);if(x>=160)continue;
  *out++=16+31+8*(i/5);*out++=back?160-x:8+x;*out++=57+(v&63);*out++=(v>>6)|(back?32:0);n++;
 }
 if(!hit)return 1;
 /* Slots 32..39 belong to fragments of the original enemy BG.
  * Leave 23 Titan cells and 9 impacts fixed. The bottom seven
  * cells share the existing HBlank plan with those fragments. */
 if(n!=30)return 0;
 out-=28;
 if(!dense_state){
  memcpy(animation_source,out,28);n=7;
  for(i=32;i<40;i++)if(animation_base[4*i])memcpy(animation_source+4*n++,animation_base+4*i,4);
  if(!ff3_dense_begin(animation_source,n))return 0;
 }
 memcpy(out+36,dense_initial,32);
 x=point[0];y=point[1];
 for(i=0;i<9;i++){
  *out++=16+y+(i/3)*8;*out++=8+x+(i%3)*8;*out++=i+1;*out++=3;
 }
 return 1;
}
static void scatter(void){
 uint8_t xy[4];int16_t x,y;
 ff3_party_copy(FF3_CENTER_BANK,strike_centers+(uint16_t)FF3_CENTER_PROFILE*32+4*animation_state.target,xy,4);
 x=(int16_t)xy[2]-24+((24u*draw()+140u)>>8);
 y=(int16_t)xy[3]-24+((24u*draw()+140u)>>8);
 point[0]=x<0?0:x>136?136:x;point[1]=y<0?0:y>82?82:y;
}
/* 2F/B050, 32/8CEF. Page ownership changes only after the previous
 * sprites have disappeared. Reuse static pages for every held wait. */
uint8_t ff3_family_step(uint8_t begin) BANKED;
uint8_t ff3_summon_body(uint8_t t) BANKED {
 uint8_t k=animation_state.summon_kind,page=party_page^1,*out=page?party_oam1:party_oam0;
 uint8_t end=k==2?124:110,i;
 const uint8_t*pal=titan_colors+16*k;
 if(animation_state.summon_id>=8||k>2)return 0;
 if(animation_state.summon_id!=4){
  if(t==32)work[576]=0;
  if(t>=33)return ff3_family_step(!work[576]);
 }
 if(!t){save_colors();point[3]=255;}
 if(t<32){
  if(t<16)tint(colors,t+1,0);
  else if(t>=17&&t<=20)tint(colors,0,t-16);
  page=party_page;
 }else if(t==32){
  blank(out);
 }else if(t<43){
  if(t==33){
   memcpy(text_staging,titan_tiles,256);ff3_text_copy(0,0x8390,text_staging,256);
   memcpy(text_staging,titan_tiles+256,224);ff3_text_copy(0,0x8490,text_staging,224);
   tint(pal,0,0);
  }
  if(!body(out,(42-t)*8,0))return 0;
 }else if(t<end){
  i=t-43;page=party_page;
  if(k==2){
   if(i==16)post(k);
   if(i>16&&i<80)quake_next=draw()&3;
   if(i==80){draw();quake_next=0;}
  }else{
   if(!i){
    ff3_effect_read(0,0x8010,impact,144);
    memcpy(text_staging,titan_hits+(uint16_t)k*144,144);ff3_text_copy(0,0x8010,text_staging,144);
   }
   if(i==2)post(k);
   if(i>=3&&i<=66&&((i-3)&3)==0){
    scatter();if(!body(out,0,1))return 0;page^=1;
   }
   if(i==66){ff3_dense_stop();if(!body(out,0,0))return 0;page^=1;}
  }
 }else if(t<end+16){
  page=party_page;if(t>end&&t<=end+4)tint(pal,0,t-end);
 }else if(t==end+16)blank(out);
 else{
  if(t==end+17){
   if(k!=2){memcpy(text_staging,impact,144);ff3_text_copy(0,0x8010,text_staging,144);}
   memcpy(text_staging,school,256);ff3_text_copy(0,0x8490,text_staging,256);
   memcpy(out,animation_base,160);
  }else page=party_page;
  if(t<end+33)tint(colors,t-end-16,0);
  else{memcpy(text_staging,saved,32);ff3_text_palette_range(0,0,4,text_staging);return 2;}
 }
 next_page=page;party_pending=1;while(party_pending){ff3_native_service();__asm halt __endasm;}
 animation_video_frames++;if(animation_video_probe)animation_video_gate=1;return 1;
}

#pragma bank 230
#include <gb/cgb.h>
#include <string.h>
#include "battle-animation-video.h"
#include "battle-workspace.h"
#include "battle-dense-oam.h"
#include "battle-party-oam.h"
#include "battle-magic-video.h"
#include "battle-effect-freeze.h"
#include "battle-motion-sprites.h"
#include "battle-strike-video.h"
#include "text-vblank.h"
#include "memory.h"
#include "strike-assets.h"
extern Ff3PartyOam party_state;
extern uint8_t __at(0xd600) animation_source[160];
extern uint8_t __at(0xd6a0) animation_base[160];
extern uint8_t __at(0xd740) animation_lines[144];
extern uint8_t __at(0xdc00) party_oam0[160];
extern uint8_t __at(0xdd00) party_oam1[160];
extern volatile uint8_t party_page,party_pending,party_profile,quake_next,native_request,native_argument;
extern uint8_t next_page;
void ff3_party_copy(uint8_t bank,const void*source,void*dest,uint16_t n) NONBANKED;
void ff3_native_service(void) NONBANKED;

/* B050 owner. No new fixed WRAM. The program lives in a single
 * switchable bank per attack. Only one command and one emitter are
 * staged. The inactive freeze backup in WRAM3 is returned before AD2B. */
typedef struct {
 uint8_t active,bank,id,back,header[16],cmd[10],hold,fade,color,flash,used,rest;
 uint16_t pc,end,pal,dir;
 uint8_t bg[32],xy[4],entry[4],tail[2];
} Family;
typedef char size_check[sizeof(Family)<=128?1:-1];
#define w ((Family*)(battle_workspace.map+576))
#define old (battle_workspace.map+72)
#define spill (battle_workspace.map+104)
#define light (battle_workspace.map+144)
#define tall (w->header[0])
static uint16_t word(uint8_t*p){return p[0]|((uint16_t)p[1]<<8);}
static void fetch(uint16_t pos,uint8_t*p,uint8_t n){
 ff3_party_copy(w->bank,(const void*)(0x4000+pos),p,n);
}
static void submit(uint8_t page){
 next_page=page;party_pending=1;
 while(party_pending){ff3_native_service();__asm halt __endasm;}
 animation_video_frames++;if(animation_video_probe)animation_video_gate=1;
}
static void sound(void){
 while(native_request){ff3_native_service();__asm halt __endasm;}
 native_argument=w->header[8];native_request=7;
}
static uint8_t backup(uint8_t write){
 uint16_t at;
 for(at=0;at<1792;at+=64){
  ff3_native_service();
  if(write)ff3_effect_read(0,0x8000+at,text_staging,64);
  if(!ff3_wram_copy(3,at,text_staging,64,write))return 0;
  if(!write)ff3_text_copy(0,0x8000+at,text_staging,64);
 }
 return 1;
}
static void bg(uint8_t flash){
 uint8_t i;
 if(flash==w->flash)return;
 w->flash=flash;memcpy(text_staging,w->bg,32);
 for(i=0;i<24;i+=8){
  if(flash==1)memset(text_staging+i+2,255,6);
  if(flash==2)memset(text_staging+i,255,2);
 }
 ff3_text_palette_range(1,0,3,text_staging);
}
static void palette(uint8_t c){
 if(w->color==c)return;
 w->color=c;fetch(w->pal+(uint16_t)c*32,light,32);
 memcpy(text_staging,light,32);ff3_text_palette_range(0,0,4,text_staging);
}
static uint8_t begin(void){
 uint8_t i,ok,*a,*b,n;
 uint16_t at;
 if(effect_signed)return 0;
 effect_freeze_cache_valid=0;memset(w,0,sizeof(*w));
 w->active=1;w->id=animation_state.summon_id*3+animation_state.summon_kind;
 w->bank=205+w->id;w->back=party_state.battle_type==0x88;
 fetch(0,w->header,16);
 w->pc=word(w->header+3);w->end=w->pc+word(w->header+5)*10;
 w->pal=16+(uint16_t)w->header[1]*16;
 w->dir=w->pal+(uint16_t)w->header[2]*32;w->color=255;
 for(i=0;i<32;i++){
  ok=0;while(!ok){while(STAT_REG&3);CRITICAL{if(!(STAT_REG&3)){BCPS_REG=i;w->bg[i]=BCPD_REG;ok=1;}}}
 }
 if(!backup(1))return 0;
 for(at=16;at<w->pal;at+=n){
  ff3_native_service();n=w->pal-at>128?128:w->pal-at;
  fetch(at,text_staging,n);ff3_text_copy(0,0x8100+at-16,text_staging,n);
 }
 for(i=0;i<8;i++){
  a=animation_base+128+i*4;if(!a[0])continue;
  b=spill+4*w->rest;memcpy(b,a,4);
  if(tall){
   memset(text_staging,0,32);
   ff3_effect_read((a[3]>>3)&1,0x8000+(uint16_t)a[2]*16,text_staging+((a[3]&64)?16:0),16);
   ff3_text_copy(0,0x8000+w->rest*32,text_staging,32);
   b[2]=w->rest*2;b[3]&=247;
  }
  w->rest++;
 }
 return 1;
}
static uint8_t list(uint8_t page){
 uint16_t offset;uint8_t n,i,step;
 fetch(w->dir+2*(uint16_t)page,w->entry,2);offset=word(w->entry);
 fetch(offset++,w->entry,1);n=w->entry[0];
 for(i=0;i<n;i+=step){
  ff3_native_service();step=n-i>12?12:n-i;
  fetch(offset+4*i,animation_source+4*i,step*4);
 }
 return n;
}
static uint8_t fit(uint8_t y,uint8_t move){
 uint8_t i,d,t,h=tall?16:8;
 for(d=0;d<192;d++){
  t=y+((d&1)?-(int16_t)((d+1)>>1):(d>>1));
  if(t>104-h)continue;
  for(i=0;i<h&&animation_lines[t+i]<10;i++);
  if(i==h){for(i=0;i<h;i++)animation_lines[t+i]++;return t;}
  if(!move)return 255;
  if(!(d&7))ff3_native_service();
 }
 return 255;
}
static uint8_t draw(uint8_t*out,uint8_t page,uint8_t effect){
 uint8_t n=list(page),i,*q,x,y,tx=0,ty=0,mx=0,my=0,slot,mode=w->cmd[8];
 if(effect&&mode&&n){
  slot=w->id==8?mode-1:animation_state.target;if(slot>=8)return 0;
  if(w->id==8&&!(animation_state.targets&(128>>slot)))return 1;
  ff3_party_copy(54,strike_centers+(uint16_t)party_profile*32+slot*4,w->xy,4);
  for(i=0,q=animation_source;i<n;i++,q+=4){if(q[0]>my)my=q[0];if(q[1]>mx)mx=q[1];}
  tx=w->back?159-w->xy[2]:w->xy[2];ty=w->xy[3];
  tx=tx>(mx+8)/2?tx-(mx+8)/2:0;if(tx>152-mx)tx=152-mx;
  if(w->id==22)ty=0;
  else{ty=ty>(my+8)/2?ty-(my+8)/2:0;if(ty>96-my)ty=96-my;}
 }
 for(i=0,q=animation_source;i<n;i++,q+=4){
  if(!(i&3))ff3_native_service();
  x=q[1];y=q[0];
  if(!effect){
   x+=w->cmd[3];y+=w->cmd[4];
   if(w->id==17&&mode==9)x=((uint16_t)q[1]+w->cmd[3])%160;
   if(x>152||y>104-(tall?16:8))continue;
  }else{x+=tx;y+=ty;}
  if(w->used>=40||x>152)return 0;
  y=fit(y,effect);
  if(y==255)return 0;
  out[4*w->used]=16+y;out[4*w->used+1]=w->back?160-x:8+x;
  out[4*w->used+2]=q[2];out[4*w->used+3]=q[3]^(w->back?32:0);w->used++;
 }
 return 1;
}
/* During B17F..AA78 the enemy plane is stationary. Keep slots 0..33
 * for moving 8x16 summons. Reuse up to two of the six remaining slots
 * once, between the upper and lower enemy rows. The plan survives
 * holds, palette changes and horizontal quake. No additional RAM. */
static uint8_t retain(uint8_t*out){
 uint8_t i,when=48,*r,*q;
 if(!tall||w->rest<=6){
  if(w->used+w->rest>40)return 0;
  memcpy(out+w->used*4,spill,w->rest*4);
  return 1;
 }
 if(w->used>34)return 0;
 memcpy(out+136,spill,24);
 if(dense_state)return dense_state==2&&!dense_error;
 /* Only these stationary fragments are rewritten. Slots 32 and 33
  * remain owned by the moving page. Records use actual visible Y. */
 memset(dense_initial,0,8);memcpy(dense_initial+8,spill,24);
 dense_index=dense_error=0;
 for(i=0;i<w->rest-6;i++,when+=8){
  q=spill+24+i*4;
  if(spill[i*4]>=when||q[0]<when+20)return 0;
  r=dense_records+6*i;r[0]=when;r[1]=136+4*i;memcpy(r+2,q,4);
 }
 dense_count=i;dense_state=1;
 return 1;
}
static uint8_t emit(uint8_t*out){
 uint8_t j;
 memset(out,0,160);memset(animation_lines,0,144);
 for(j=0;j<w->rest;j++)if(fit(spill[j*4]-16,0)==255)return 0;
 w->used=0;
 return draw(out,w->cmd[1],0)&&draw(out,w->cmd[2],1)&&retain(out);
}

void ff3_summon_restore(uint8_t i) BANKED;
uint8_t ff3_family_step(uint8_t init) BANKED {
 uint8_t page=party_page^1,*out=page?party_oam1:party_oam0,i,j;
 if(init&&!begin())return 0;
 if(w->hold){w->hold--;submit(party_page);return 1;}
 if(w->pc<w->end){
  fetch(w->pc,w->cmd,10);w->pc+=10;
  if((animation_state.magic||(!animation_state.hit&&w->id==18))&&w->pc==word(w->header+3)+100)w->pc=w->end;
  magic_tall=tall;
  if(!emit(out))return 0;
  palette(w->cmd[7]);bg(w->cmd[9]>>6);
  quake_next=w->cmd[9]&63;
  if(w->id==20&&w->cmd[6]){
   ff3_motion_rng_copy(battle_rng_cursor.variant,battle_rng_cursor.counter[0]&192,battle_workspace.map);
   quake_next=battle_workspace.map[battle_rng_cursor.counter[0]&63]&3;
  }
  if(w->cmd[5]&&(w->id!=8||(animation_state.targets&(128>>(w->cmd[8]?w->cmd[8]-1:0)))))sound();
  battle_rng_cursor.counter[0]+=w->cmd[6];w->hold=w->cmd[0]-1;
 }else{
  i=w->fade++;quake_next=0;
  if(!i)bg(0);
  if(i<16){
   page=party_page;
   if(i&&i<=4){
    for(j=0;j<16;j++){
     uint16_t c=word(light+2*j),d=(c>>2)&0x1ce7;
     c=i==4?0:c-i*d;text_staging[2*j]=c;text_staging[2*j+1]=c>>8;
    }
    ff3_text_palette_range(0,0,4,text_staging);
   }
  }else if(i==16){
   if(dense_state)ff3_dense_stop();
   memset(out,0,160);memcpy(out,animation_base+128,32);magic_tall=0;
  }else if(i==17){
   if(!backup(0))return 0;
   /* B0C8 exits before cycling the returning party on a dash. */
   if(!w->id&&!animation_state.magic){ff3_summon_restore(0);ff3_summon_restore(16);return 3;}
   memcpy(out,animation_base,160);
  }else if(i<33)page=party_page;
  else{ff3_summon_restore(16);return 2;}
  if(i>=17)ff3_summon_restore(i-17);
 }
 submit(page);return 1;
}
/* B100 -> AF3C. The original healing/reflect/haste effect follows
 * B25B and shares the returned party's normal 8x8 sprite page. */
uint8_t ff3_summon_tail(uint8_t t) BANKED {
 uint8_t page=party_page^1,*out=page?party_oam1:party_oam0,n,j,*q,slot=t>>4;
 if(!t){
  memcpy(animation_base,party_page?party_oam1:party_oam0,160);
  ff3_effect_read(0,0x8490,battle_workspace.map+320,256);
  if(!w->header[9])return 0;
 }
 memcpy(out,animation_base,160);
 for(j=0,slot=0;slot<4;slot++)if(animation_state.targets&(128>>slot)){
  if(j++==(t>>4))break;
 }
 if(slot>=4){
  memcpy(text_staging,battle_workspace.map+320,256);ff3_text_copy(0,0x8490,text_staging,256);
  memcpy(text_staging,old+24,8);ff3_text_palette_range(0,3,1,text_staging);
  submit(page);return 2;
 }
 fetch(w->end+2*(t&15),w->tail,2);
 n=list(w->tail[0]);if(n>8)return 0;
 if(!(t&15)){
  fetch(w->pal+(uint16_t)w->tail[1]*32+24,text_staging,8);
  ff3_text_palette_range(0,3,1,text_staging);sound();
 }
 for(j=0,q=animation_source;j<n;j++,q+=4){
  ff3_native_service();fetch(16+(uint16_t)(q[2]-16)*16,text_staging+j*16,16);
  out[4*j]=26+slot*24+q[0];out[4*j+1]=w->back?32-q[1]:128+q[1];
  out[4*j+2]=73+j;out[4*j+3]=q[3]^(w->back?32:0);
 }
 if(n)ff3_text_copy(0,0x8490,text_staging,n*16);
 submit(page);return 1;
}

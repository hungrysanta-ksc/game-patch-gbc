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
#include "battle-resident-bg.h"
#include "battle-death-video.h"
#include "summon-flash.h"
#include "summon-assets.h"
#include "hit-assets.h"
extern uint8_t __at(0xd100) terrain_source[256];
void ff3_dense_replace(void) BANKED;
extern Ff3PartyOam party_state;
extern uint8_t __at(0xd600) animation_source[160];
extern uint8_t __at(0xd6a0) animation_base[160];
extern uint8_t __at(0xd740) animation_lines[144];
extern uint8_t __at(0xdc00) party_oam0[160];
extern uint8_t __at(0xdd00) party_oam1[160];
#include "battle-profile.h"
extern volatile uint8_t party_page,party_pending,quake_next,native_request,native_argument;
extern uint8_t next_page;
void ff3_party_copy(uint8_t bank,const void*source,void*dest,uint16_t n) NONBANKED;
void ff3_native_service(void) NONBANKED;

/* B050 owner. No new fixed WRAM. The program lives in a single
 * switchable bank per attack. Only one command and one emitter are
 * staged. The inactive freeze backup in WRAM3 is returned before AD2B. */
typedef struct {
 uint8_t active,bank,id,back,header[16],cmd[10],hold,fade,color,flash,used,rest;
 uint16_t pc,end,pal,dir;
 uint8_t bg[40],xy[4],entry[4],tail[2],owner,swap,normal,shade,base_count;
} Family;
typedef char size_check[sizeof(Family)<=128?1:-1];
#define w ((Family*)(battle_workspace.map+576))
#define old (battle_workspace.map+72)
#define spill (battle_workspace.map+104)
#define light (battle_workspace.map+144)
#define dots (battle_workspace.map+176)
#define tall (w->header[0])
static uint16_t word(uint8_t*p){return p[0]|((uint16_t)p[1]<<8);}
static void fetch(uint16_t pos,uint8_t*p,uint8_t n){
#ifdef FF3_PAIRED
 if(w->bank==34){
  extern const uint8_t summon_tokkul[];
  extern volatile uint16_t scene_formation;
  if(scene_formation==59||(scene_formation>=279&&scene_formation<=281)||scene_formation==283||scene_formation==289||scene_formation==306||scene_formation==308){ff3_party_copy(34,summon_tokkul+pos,p,n);return;}
 }
#endif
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
/* 2F/A738 uses the target mask, not the eventual hit mask. Rebuild
 * only the inactive page, through the normal death/stone compositor.
 * Borrow the free tail of WRAM3 until it returns the map workspace. */
static uint8_t flash_plane(void){
 uint8_t k,j,r,p,*q,*a,slot=0;
 const HitFlashAsset*h=FF3_CURRENT_HIT;
 const uint8_t*plan;
 uint16_t at;
 while(slot<8&&!(animation_state.targets&(128>>slot)))slot++;
 if(slot==8)return 0;
 for(at=0;at<704;at+=64){
  ff3_native_service();
  if(!ff3_wram_copy(3,1792+at,battle_workspace.map+at,64,1))return 0;
 }
 if(!ff3_enemy_build(resident_page^1,129+slot,0,0))return 0;
 for(at=0;at<704;at+=64){
  ff3_native_service();
  if(!ff3_wram_copy(3,1792+at,battle_workspace.map+at,64,0))return 0;
 }
 w->base_count=w->rest;memcpy(dots+40,spill,32);
 w->rest=0;
 if(!tall){
  for(j=0;j<16;j++)if(animation_lines[j*4]){
   if(w->rest==10)return 0;
   memcpy(spill+4*w->rest++,animation_lines+4*j,4);
  }
 }else{
  /* 8x16 body occupies tiles 16..83. Split-color fragments can
   * share a vertical pair. Preserve holes from already-dead owners. */
#ifdef FF3_PAIRED
  {
   uint16_t index=resident_profile-4,row=slash_rows[index];
   if(slash_high[index>>3]&(1u<<(index&7)))row+=256;
   plan=slash_slots+10*(uint16_t)slash_ids[row*8+slot];
  }
#else
  plan=slash_slots+10*(uint16_t)slash_ids[(resident_profile-4)*8+slot];
#endif
#ifdef FF3_PAIRED
   ff3_pool_objects(slot,animation_source);
#else
   ff3_party_copy(h->bank,h->objects+64*(uint16_t)slot,animation_source,64);
#endif
  for(k=0;k<10&&plan[k];k++){
   ff3_native_service();p=plan[k];
   q=spill+4*k;r=p&15;
   memcpy(q,animation_source+4*((r?r:p>>4)-1),4);
   if(!r)q[0]-=8;
   q[2]=84+k*2;q[3]&=247;
   memset(text_staging,0,32);
   for(j=0;j<2;j++,p>>=4)if(p&15){
    a=animation_lines+4*((p&15)-1);
    if(a[0])ff3_effect_read((a[3]>>3)&1,0x8000+16*(uint16_t)a[2],text_staging+16*j,16);
   }
   ff3_text_copy(0,0x8540+32*(uint16_t)k,text_staging,32);
  }
  w->rest=k;w->swap=1;
 }
 w->owner=1;
 return 1;
}
static void both(uint8_t count){
 ff3_text_palette_range(1,0,count,text_staging);
 ff3_text_palette_range(0,4,count,text_staging);
}
static void select_ink(uint8_t ink){
 if(ink==1)memcpy(text_staging,w->bg+(w->id==18?24:16),8);
 else fetch(w->end+(uint16_t)(ink-1)*8,text_staging,8);
}
static uint8_t tint(uint8_t ctrl){
 uint8_t ink=ctrl&127,one=w->id==4||w->id==7||w->id==16,j;
 if(ctrl==w->flash)return 1;
 if(one&&ink&&!w->owner&&!flash_plane())return 0;
 if(one&&ink){
  select_ink(ink);
  ff3_text_palette_range(1,4,1,text_staging);
  ff3_text_palette_range(0,7,1,text_staging);
 }else if(one&&w->owner){
  memcpy(text_staging,w->bg+32,8);ff3_text_palette_range(1,4,1,text_staging);
  memcpy(text_staging,w->bg+24,8);ff3_text_palette_range(0,7,1,text_staging);
  w->rest=w->base_count;memcpy(spill,dots+40,32);
  if(tall)w->swap=1;
  w->owner=0;
 }
 if(!one||((ctrl|w->flash)&128)){
  memcpy(text_staging,w->bg,24);
  if(!one&&ink){
   select_ink(ink);
   memcpy(text_staging+8,text_staging,8);
  }
  if(ctrl&128)for(j=0;j<24;j+=8)memset(text_staging+j,255,2);
  both(3);
 }
 w->flash=ctrl;
 return 1;
}
static void darken(uint8_t depth){
 uint8_t i,j;
 if(w->shade==depth)return;
 for(i=0;i<16;i+=2){
  ff3_native_service();
  for(j=0;j<64;j++)if(word(w->bg+i)==(summon_rgb[2*j]|((uint16_t)summon_rgb[2*j+1]<<8)))break;
  j=j==64||j<depth*16?15:j-depth*16;
  memcpy(text_staging+i,summon_rgb+2*j,2);
 }
 if(!depth)memcpy(text_staging,w->bg,32);
 both(2);w->shade=depth;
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
 w->bank=205+w->id;
#ifdef FF3_PAIRED
 {extern volatile uint16_t scene_formation;if(w->id==16&&(scene_formation==28||scene_formation==41||scene_formation==42||scene_formation==47||scene_formation==59||(scene_formation>=279&&scene_formation<=281)||scene_formation==283||scene_formation==289||scene_formation==306||scene_formation==308))w->bank=34;}
#endif
 w->back=party_state.battle_type==0x88;
 fetch(0,w->header,16);
 w->pc=word(w->header+3);w->end=w->pc+word(w->header+5)*10;
 w->pal=16+(uint16_t)w->header[1]*16;
 w->dir=w->pal+(uint16_t)w->header[2]*32;w->color=255;
 for(i=0;i<40;i++){
  ok=0;while(!ok){while(STAT_REG&3);CRITICAL{if(!(STAT_REG&3)){BCPS_REG=i;w->bg[i]=BCPD_REG;ok=1;}}}
 }
 w->normal=resident_page;
 if(w->id==3||w->id==17)memset(terrain_source,0,256);
 if(!backup(1))return 0;
 for(at=16;at<w->pal;at+=n){
  ff3_native_service();n=w->pal-at>128?128:w->pal-at;
  fetch(at,text_staging,n);ff3_text_copy(0,0x8100+at-16,text_staging,n);
 }
 for(i=0;i<8;i++){
  a=animation_base+128+i*4;if(!a[0])continue;
  b=spill+4*w->rest;memcpy(b,a,4);
  if(w->id==3||w->id==17){
   if(a[3]&96)return 0;
   ff3_effect_read((a[3]>>3)&1,0x8000+(uint16_t)a[2]*16,dots+w->rest*16,16);
  }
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
  ff3_party_copy(FF3_CENTER_BANK,strike_centers+(uint16_t)FF3_CENTER_PROFILE*32+slot*4,w->xy,4);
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
 if(w->swap&&w->rest<=6){if(dense_state)ff3_dense_stop();w->swap=0;}
 if(!tall||w->rest<=6){
  if(w->used+w->rest>40)return 0;
  memcpy(out+w->used*4,spill,w->rest*4);
  return 1;
 }
 if(w->used>34)return 0;
 memcpy(out+136,spill,24);
 if(w->swap){
  /* Stage the complete replacement exactly like a menu handoff.
   * D720/D6A0 temporarily alias the party's saved shadow. */
  memset(animation_lines,0,144);when=0;
  for(i=0;i<w->rest-6;i++){
   q=spill+24+i*4;when+=6;
   if(when<spill[i*4]+2)when=spill[i*4]+2;
   if(q[0]<when+20)return 0;
   r=animation_lines+6*i;r[0]=when;r[1]=136+4*i;memcpy(r+2,q,4);
  }
  memcpy(dots,animation_base+128,32);dots[32]=animation_base[0];
  memset(animation_base+128,0,8);memcpy(animation_base+136,spill,24);animation_base[0]=i;
  return 1;
 }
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
/* 32/8061 and 8BE4 publish the next scroll sequence as a unit.
 * Match the background shift on every residual dot. A wave spans
 * at most seven pixels. A sword cut crosses an 8x8 cell at most once.
 * Two alternate tile sets keep the displayed page immutable. */
static uint8_t split(uint8_t*out){
 uint8_t page=(quake_next^64)&64,*rows=terrain_source+(page?128:0)+15;
 uint8_t k,i,y,s,lo,hi,*src,*dst,*q,*a,base=page?64:40;
 if(dense_state)ff3_dense_stop();
 magic_tall=0;w->used=0;memset(out,0,160);
 if(!draw(out,w->cmd[1],0))return 0;
 fetch(w->end+88*(uint16_t)(w->cmd[9]-1),rows,88);
 if(w->back)for(i=0;i<88;i++)rows[i]=-rows[i];
 for(k=0;k<w->rest;k++){
  ff3_native_service();
  a=spill+4*k;src=dots+16*k;dst=text_staging+32*k;
  y=a[0]-32;if(y>80)return 0;
  if(w->id==3){
   lo=w->back?0:7;hi=lo-8;
   for(i=0;i<16;i++){
    uint16_t bits=src[i];
    s=lo-rows[y+(i>>1)];
    bits<<=8-s;
    dst[i]=bits>>8;dst[16+i]=(uint8_t)bits;
   }
  }else{
   lo=rows[y];hi=rows[y+7];memset(dst,0,32);
   for(i=0;i<16;i++)dst[i+(rows[y+(i>>1)]==lo?0:16)]=src[i];
  }
  for(i=0;i<2;i++){
   if(w->used==40)return 0;
   q=out+4*w->used++;q[0]=a[0];q[1]=a[1]-(i?hi:lo);
   q[2]=base+k*2+i;q[3]=a[3]&247;
  }
 }
 if(w->rest)ff3_text_copy(0,0x8000+16*(uint16_t)base,text_staging,32*(uint16_t)w->rest);
 quake_next=128|page;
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
  palette(w->cmd[7]);
  if((w->id==3||w->id==17)&&w->cmd[9]){
   memset(animation_lines,0,144);
   if(!split(out))return 0;
   if(w->id==17)darken(w->cmd[8]);
  }else{
   quake_next=0;
   if(w->id==4||w->id==7||w->id==8||w->id==16||w->id==18){
    if(!tint(w->cmd[9]))return 0;
   }else if(!tint(w->cmd[9]&128))return 0;
   if(!emit(out))return 0;
  }
  if(w->id==20&&w->cmd[6]){
   ff3_motion_rng_copy(battle_rng_cursor.variant,battle_rng_cursor.counter[0]&192,battle_workspace.map);
   quake_next=battle_workspace.map[battle_rng_cursor.counter[0]&63]&3;
  }
  if(w->cmd[5]&&(w->id!=8||(animation_state.targets&(128>>(w->cmd[8]?w->cmd[8]-1:0)))))sound();
  battle_rng_cursor.counter[0]+=w->cmd[6];w->hold=w->cmd[0]-1;
 }else{
  i=w->fade++;
  if(!(quake_next&128))quake_next=0;
  if(i<16){
   /* 8A34 restores attributes before the body fades. Release the
    * temporary fragment plan on the same page as the base map. */
   if(!i&&w->owner){
    if(!tint(0)||!emit(out))return 0;
   }else{
    if(!i&&!tint(0))return 0;
    page=party_page;
   }
   if(i&&i<=4){
    for(j=0;j<16;j++){
     uint16_t c=word(light+2*j),d=(c>>2)&0x1ce7;
     c=i==4?0:c-i*d;text_staging[2*j]=c;text_staging[2*j+1]=c>>8;
    }
    ff3_text_palette_range(0,0,4,text_staging);
   }
  }else if(i==16){
   if(dense_state)ff3_dense_stop();
   quake_next=0;
   memset(out,0,160);memcpy(out,animation_base+128,32);magic_tall=0;
  }else if(i==17){
   darken(0);
   if(!backup(0))return 0;
   /* B0C8 exits before cycling the returning party on a dash. */
   if(!w->id&&!animation_state.magic){ff3_summon_restore(0);ff3_summon_restore(16);return 3;}
   memcpy(out,animation_base,160);
  }else if(i<33)page=party_page;
  else{ff3_summon_restore(16);return 2;}
  if(i>=17)ff3_summon_restore(i-17);
 }
 if(w->swap){
  ff3_dense_replace();memcpy(animation_base+128,dots,32);animation_base[0]=dots[32];w->swap=0;
 }
 resident_page=w->normal^w->owner;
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

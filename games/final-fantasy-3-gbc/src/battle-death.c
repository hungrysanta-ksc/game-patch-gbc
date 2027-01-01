#ifndef STATE_HOST
#ifdef FF3_PAIRED
#pragma bank 151
#else
#pragma bank 119
#endif
#endif
#include "battle-death.h"
#include <string.h>
uint8_t ff3_death_start(Ff3Death*s) FF3_STATE_BANKED {
 uint8_t i,j,v[5]={255,255,255,128,0},carry,next;
 if(s->back>1||s->ticket||s->frame||s->wait||s->done)return 0;
 for(i=0;i<13;i++){
  memcpy(s->gradient+i*5,v,5);s->x[i]=s->back?6:25;carry=0;
  for(j=0;j<5;j++){next=v[j]&1;v[j]=(v[j]>>1)|(carry<<7);carry=next;}
 }s->wait=2;s->ticket=1;return 1;
}
#if defined(FF3_PAIRED) && defined(__SDCC)
/* BB94: shift the actual five bytes, including the low bits beyond
 * the visible edge. DE points at the first gradient, A is +/-1.
 * 16-bit INC/DEC preserve carry through the five rotate operations. */
static void advance_rows(uint8_t*gradient,uint8_t delta) __naked {
 gradient;delta;
 __asm
 ld c,a
 ld b,#13
 ld hl,#65
 add hl,de
 push hl
 ld hl,#4
 add hl,de
 pop de
94201$:
 sla (hl)
 dec hl
 rl (hl)
 dec hl
 rl (hl)
 dec hl
 rl (hl)
 dec hl
 rl (hl)
 jr nc,94202$
 ld a,(de)
 add a,c
 ld (de),a
94202$:
 inc de
 ld a,l
 add a,#9
 ld l,a
 jr nc,94203$
 inc h
94203$:
 dec b
 jr nz,94201$
 ret
 __endasm;
}
#endif
uint8_t ff3_death_ack(Ff3Death*s,uint16_t ticket) FF3_STATE_BANKED {
#if !defined(FF3_PAIRED) || !defined(__SDCC)
 uint8_t i,j,carry,next,*p;
#endif
 if(!s->ticket||s->ticket!=ticket||s->done||!s->wait)return 0;
 if(--s->wait){s->ticket++;return 1;}
#if defined(FF3_PAIRED) && defined(__SDCC)
 advance_rows(s->gradient,s->back?1:255);
#else
 for(i=0;i<13;i++){
  p=s->gradient+i*5;carry=0;for(j=5;j;j--){next=p[j-1]>>7;p[j-1]=(p[j-1]<<1)|carry;carry=next;}
  if(carry)s->x[i]+=s->back?1:-1;
 }
#endif
 s->frame++;if(s->frame==37)s->done=1;else s->wait=2;s->ticket++;return 1;
}
uint8_t ff3_death_remove(Ff3BattleResult*s,uint8_t mask,uint8_t reward,uint8_t*counts) FF3_STATE_BANKED {
 return ff3_death_slots(s->types,mask,reward,counts,&s->remaining);
}
uint8_t ff3_death_slots(uint8_t*types,uint8_t mask,uint8_t reward,uint8_t*counts,uint8_t*remaining) FF3_STATE_BANKED {
 uint8_t i,t,n=0;if(reward>1)return 0;
 for(i=0;i<8;i++)if(types[i]>3&&types[i]!=255)return 0;
 for(i=0;i<8;i++){t=types[i];if(mask&(128>>i)){if(reward&&t!=255)counts[t]++;types[i]=255;}else if(t!=255)n++;}
 *remaining=n;return 1;
}

#if defined(FF3_PAIRED) && !defined(STATE_HOST)
#include "battle-workspace.h"
#include "text-vblank.h"
void ff3_native_service(void) NONBANKED;
void ff3_party_copy(uint8_t bank,const void*src,void*dst,uint16_t n) NONBANKED;
/* The stamp envelope is immutable per projection and direction.
 * D740 is free until residual objects are unpacked. */
#define FF3_DEATH_BANDS
#include "death-assets.h"
#define first ((uint8_t*)0xd740)
#define after ((uint8_t*)0xd754)
#define tail_bits ((uint8_t*)0xd768)
void ff3_death_bands(uint8_t stamp,uint8_t back) BANKED {
 const uint8_t*p=wipe_indices+40u*stamp+(back?20:0);
 uint8_t x;
 for(x=0;x<20;x++){
  const uint8_t*b=wipe_bands+3u*(*p++);
  first[x]=b[0];after[x]=b[1];tail_bits[x]=b[2];
 }
 ff3_native_service();
}
/* A fully erased cell has no remaining BG or residual OBJ ink. */
void ff3_death_clear(uint8_t bank,const uint8_t*entry,uint8_t n) BANKED {
 uint8_t k,x,y,j,*o=(uint8_t*)0xd740;
 ff3_party_copy(bank,entry,&k,1);
 y=k/20;x=k%20;battle_workspace.map[(uint16_t)y*32+x]=0;
 for(j=0;j<n;j++,o+=4)if(o[0]==32+y*8&&o[1]==8+x*8)o[0]=0;
 ff3_native_service();
}
/* A single occupied slot owns all ink in its cell. Store a conservative
 * first picture and length. Keep mixed slots, clipped columns and long
 * intervals on the full mask path. */
uint8_t ff3_death_span(const uint8_t*c) BANKED {
 uint8_t i,r,lo=13,hi=0,x=c[0],start,end,ink=0;
 if(c[23]||!first[x])return 255;
 for(i=0;i<8;i++)if(c[15+i]){
  ink|=c[15+i];r=(c[7+i]-48)>>3;
  if(r<lo)lo=r;if(r>hi)hi=r;
 }
 start=first[x]+lo;end=after[x]+hi;
 /* A column crossing a layout gap may never go fully black. Code
  * seven skips the intact prefix only, never the trailing edge. */
 if(start>31)return 255;
 if((ink&tail_bits[x])||end<start||end-start>6)return start|224;
 return start|((end-start)<<5);
}

// BB94 shifts row r once on pictures r+1..r+25. BCB1 can only
// touch [lo,hi] while the four-column stencil intersects that row.
// Union the exact intervals once, including the initial static column.
#define redraw ((uint8_t*)0xd780)
extern const uint8_t death_limits[];
static void interval(uint8_t r,uint8_t lo,uint8_t hi,uint8_t back){
 int16_t a,b;
 if(lo==255)return;
 if(back){a=(int16_t)lo-9;b=hi-5;}
 else{a=22-(int16_t)hi;b=26-(int16_t)lo;}
 if(a<=0)redraw[0]=1;
 if(a<1)a=1;if(b>25)b=25;
 if(a<=b)memset(redraw+r+a,1,b-a+1);
}
void ff3_wipe_intervals(uint8_t bank,const uint8_t*bounds,uint8_t slots,uint8_t back) BANKED {
 uint8_t i,j,limits[26];uint16_t key;
 memset(redraw,0,37);
 for(i=0;i<8;i++,slots<<=1)if(slots&128){
  ff3_party_copy(bank,bounds+i*2,&key,2);
  ff3_party_copy(46,death_limits+key*26,limits,26);
  for(j=0;j<13;j++)interval(j,limits[2*j],limits[2*j+1],back);
  ff3_native_service();
 }
}

/* While BB0A owns the plane, the 352 attributes never change on a
 * BG-only wipe. Seed each inactive page once, then use their released
 * workspace for the cell directory. Each cell is scheduled at its first
 * possible change. No finished cell re-enters the queue. */
#include "battle-resident-bg.h"
#include "battle-cell-pool.h"
#include "battle-death-video.h"
#define edge_spans ((uint8_t*)0xd860)
#define phase (*(volatile uint8_t*)0xd7a5)
#define heads (battle_workspace.map+352)
#define links (heads+32)
#define originals (links+156)
#define cursor (*(uint8_t*)0xd7a6)
#define live_head (*(uint8_t*)0xd7a7)
#define live_count (*(uint8_t*)0xd7ac)
void ff3_cell_pool_bound(uint8_t count) BANKED;
#define low ((uint8_t*)0xd7a8)
#define high ((uint8_t*)0xd7aa)
uint8_t ff3_wipe_edge(uint8_t i,uint8_t tile,uint8_t clear) BANKED;
/* BB13: the first plane can be assembled row by row during the intact
 * prefix. The scheduler owns D7A6 only after both pages have been
 * seeded. Use that byte for the row index until the first map build.
 * No VRAM or page selector is changed by this work. */
void ff3_wipe_seed(uint8_t finish) BANKED {
 while(cursor<11){
  ff3_pool_row(cursor,0,battle_workspace.map+32u*cursor);
  cursor++;
  if(!finish)return;
  ff3_native_service();
 }
}
void ff3_wipe_base(uint8_t flash,uint8_t wiping) BANKED {
 if(wiping&&phase==4){ff3_wipe_seed(1);phase=1;}
 else ff3_pool_map(battle_workspace.map,flash);
}
static void schedule(uint8_t bank,const uint8_t*entries,uint8_t count,uint8_t mask){
 uint8_t i,k,y,start,*p,*tile;
 cursor=live_count=0;live_head=255;memset(heads,255,32);
 for(i=0;i<count;i++){
  if(!(i&31)){
   ff3_party_copy(bank,entries+4u*i,text_staging,count-i<32?(count-i)*4:128);
   ff3_native_service();
  }
  p=text_staging+(i&31)*4;
  /* BAA2 hides old slots before BB13 draws the new edge. Restore
   * that baseline once per A247 map. A mixed cell must still use the
   * pristine glyph and both owner masks, even for a stationary survivor. */
  if(!(p[1]&(mask|resident_dead)))continue;
  k=p[0];y=0;while(k>=20){k-=20;y++;}
  tile=battle_workspace.map+32u*y+k;
  if(!(p[1]&~resident_dead)){*tile=0;continue;}
  originals[i]=*tile;
  start=edge_spans[i]==255?0:edge_spans[i]&31;
  links[i]=heads[start];heads[start]=i;
 }
 low[0]=low[1]=0;high[0]=high[1]=11;
}
static void update_edges(uint8_t frame){
 uint8_t i,next,*link,v,y,clear;
 while(cursor<=frame&&cursor<32){
  i=heads[cursor++];
  while(i!=255){next=links[i];links[i]=live_head;live_head=i;live_count++;i=next;}
 }
 /* One BG tile at most per live edge, no residual OBJ or stone. */
 ff3_cell_pool_bound(live_count);
 link=&live_head;
 while((i=*link)!=255){
  v=edge_spans[i];clear=v<224&&frame>=(v&31)+(v>>5);
  y=ff3_wipe_edge(i,originals[i],clear);
  if(y<low[0])low[0]=y;if(y<low[1])low[1]=y;
  if(y>=high[0])high[0]=y+1;if(y>=high[1])high[1]=y+1;
  if(clear){*link=links[i];live_count--;}else link=links+i;
  ff3_native_service();
 }
}
void ff3_wipe_rows(uint8_t page,uint8_t attr,uint8_t y,uint8_t end) NONBANKED;
uint16_t ff3_cell_pool_tail(void) BANKED;
void ff3_wipe_batch(uint16_t tail,uint8_t page,uint8_t y,uint8_t end) NONBANKED;
static void send_rows(uint8_t page,uint8_t attr,uint8_t y,uint8_t end){
 if(y<end){ff3_wipe_rows(page,attr,y,end);ff3_native_service();}
}
/* BCB1 publishes after the column write. At the third changed page
 * both terrain pages have been published and the shared OAM is final.
 * A previous repeat must have completed BEFORE a visible scanline.
 * This excludes both a same-blank double acknowledgement and LY 153's
 * short reset to zero. Synchronous builds still use the normal IRQ. */
extern volatile uint8_t party_pending,death_video_picture,party_work;
extern volatile uint16_t party_serial,death_preparations;
static uint8_t can_latch(uint8_t seeded){
 uint8_t ly;
 if(!seeded||party_pending||((Ff3Death*)0xd800)->wait!=1)return 0;
 ly=LY_REG;return ly>0&&ly<144;
}
static void latch_map(uint8_t page,uint8_t frame){
 uint8_t ly;
 if(text_transfer_fault||resident_page==page)return;
 /* Only the LCDC bit write needs the short interrupt guard. The OAM
  * shadow, terrain banks and line program remain unchanged. */
 CRITICAL {
  ly=LY_REG;
  if(ly>=144&&ly<=151&&(STAT_REG&3)==1){
   LCDC_REG=(LCDC_REG&0xf7)|(page<<3);
   resident_page=page;
  }
 }
 if(resident_page==page){
  death_video_picture=frame;
  death_preparations++;
  party_serial++;
  phase=3;
 }
}
/* The first page uses the common builder. On the second, restore A247
 * once to pin pristine tile IDs. Never mask the previous frame's COW
 * tile: edge dots can reappear, and the pools alternate with the page. */
uint8_t ff3_wipe_page(uint8_t bank,const uint8_t*cells,uint8_t count,uint8_t mask,uint8_t page,uint8_t frame) BANKED {
 uint8_t seeded=phase==2;
 if(phase==1){
  ff3_pool_map(battle_workspace.map,0);
  send_rows(page,1,0,11);
  schedule(bank,cells,count,mask);phase=2;
 }
 update_edges(frame);
 if(death_video_error)return 0;
 if(low[page]<high[page]){
  uint16_t tail=ff3_cell_pool_tail();
  uint8_t latch=can_latch(seeded);
  if(cell_pool_error)return 0;
  /* The edge builder yields at two ticks. The submitted DMA can
   * service the third tick concurrently, before the next OAM wait. */
  if(seeded)party_work=2;
  ff3_wipe_batch(tail,page,low[page],high[page]);
  if(latch)latch_map(page,frame);
  ff3_native_service();
 }else if(!ff3_cell_pool_finish())return 0;
 low[page]=11;high[page]=0;
 return 1;
}
#endif

#if defined(FF3_WORLD) && !defined(STATE_HOST)
/* Cold B93A/B96F appearance. Keep its lookup tables beside the
 * projection, away from the per-cell BB13/stone kernels in bank 124.
 * No mapped pointer crosses the call. The video owner publishes only
 * after all scanlines are ready, just as before. */
#include "battle-profile.h"
#define RESERVE_FADE
#include "world-extra.h"
extern volatile uint8_t reserve_active;
extern uint8_t reserve_frame;
extern volatile uint16_t scene_formation;
void ff3_native_service(void) NONBANKED;
uint8_t ff3_reserve_lines(uint8_t base) BANKED {
 uint8_t *wave=(uint8_t*)0xd600,*lines,i,v,other=base^8;
 if(!reserve_frame){
  /* No summoned slot has separate OBJ pixels. Preserve the existing
   * actor fragments during the scan, then publish the canonical OAM. */
  memset(wave,base,132);memset(wave+80,other,52);
  for(i=0;i<8;i++)wave[48+reserve_fade[i]]=other;
 }
 v=reserve_active==1?113:1;lines=(uint8_t*)(0xd800u+v);
 memset(lines,base,108);
 if(reserve_frame){
  const uint8_t*rows=wave+reserve_frame-1;
  if(FF3_DIVIDES(scene_formation)){
   for(i=0;i<80;i++){
    lines[23+i]=rows[division_rows[i]];
    if(!(i&31))ff3_native_service();
   }
  }else for(i=0;i<84;i++){
   lines[15+i]=rows[reserve_rows[i]];
   if(!(i&31))ff3_native_service();
  }
 }
 return v;
}
#endif

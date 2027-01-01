#pragma bank 42
#include <gb/cgb.h>
#include <string.h>
#include "battle-live-ui.h"
#ifdef FF3_WORLD
#include "battle-message.h"
#endif
#include "live-ui-assets.h"
#include "battle-workspace.h"
#include "text-vblank.h"
#ifdef FF3_SCENE_LAYOUT
#include "battle-live-stone.h"
#include "battle-live-item-video.h"
#endif
#ifdef FF3_EFFECTS
#include "battle-effect-freeze.h"
#endif
void ff3_party_copy(uint8_t bank,const void*source,void*dest,uint16_t n) NONBANKED;
void ff3_native_service(void) NONBANKED;
volatile uint8_t live_ui_request,live_ui_error,live_ui_ready;
volatile uint8_t live_ui_transfer;
uint8_t live_ui_input[18];
#ifdef FF3_SCENE_LAYOUT
/* 95E1 / 9C4D redraw a row from the current party and command. Keep the
 * GBC row cache next to the two 160-byte DMA sources in live WRAM1.
 * DCA0..DCAF is the field guard, DDF0..DDFF guards the scene stack.
 * Neither the field snapshot nor the IRQ consumes this cache. Load seeds
 * HP and clears lengths before a new party can publish its first page. */
uint8_t __at(0xdcb0) live_ui_hp[60];
uint8_t __at(0xdcec) live_ui_lengths[5];
uint8_t __at(0xdda0) live_ui_words[5][14];
#define hp live_ui_hp
#define lengths live_ui_lengths
#define words live_ui_words
#else
static uint8_t hp[60],words[5][14],lengths[5];
#endif
static uint8_t mask,primed;
#ifdef FF3_SCENE_LAYOUT
static uint8_t menu_open,menu_queued;
#endif
uint16_t live_ui_updates,live_ui_pattern_bytes;
#define rowdata battle_workspace.map
#define line (battle_workspace.map+352)
#define glyph (battle_workspace.map+480)
#ifdef FF3_PAIRED
extern const uint8_t job_glyphs[];
#endif
#if defined(FF3_PAIRED) && defined(__SDCC)
/* 34/8D1B,8E14: replay the same ordered window layers. Unlike an NES
 * tile id, an unaligned Korean glyph touches two GBC patterns. Clip
 * once per glyph and accumulate both planes in the existing row.
 * A = pixel x, E = y - row top + 8 (bit 7 selects 7-line HP).
 * Icons replace both planes separately and stay on the masked path. */
static void ink(uint8_t x,uint8_t pos) __naked {
 x;pos;
 __asm
 ld d,a
 and #7
 ld c,a
 ld a,d
 cp #152
 jr c,94101$
 set 7,c
94101$:
 ld a,d
 and #0xf8
 add a,a
 ld l,a
 ld a,#0
 rla
 ld h,a
 ld b,#8
 bit 7,e
 jr z,94102$
 dec b
 res 7,e
94102$:
 ld a,e
 sub #8
 jr nc,94103$
 ; Bottom fragment. Skip the source lines in the preceding tile row.
 add a,b
 ld b,a
 ld a,#8
 sub e
 add a,a
 add a,#0xe0
 ld e,a
 ld d,#0xd3
 jr 94104$
94103$:
 ; Top fragment. Offset destination and limit to the lines left.
 ld d,#0
 ld e,a
 add hl,de
 add hl,de
 ld a,#8
 sub e
 cp b
 jr nc,94105$
 ld b,a
94105$:
 ld de,#0xd3e0
94104$:
 push de
 ld de,#0xd200
 add hl,de
 pop de
94106$:
 ld a,(de)
 inc de
 push hl
 ld h,a
 ld a,(de)
 and h
 pop hl
 inc de
 or a
 jr z,94110$
 push bc
 ld b,a
 ld a,c
 and #7
 ld c,#0
 jr z,94108$
94107$:
 srl b
 rr c
 dec a
 jr nz,94107$
94108$:
 ld a,(hl)
 or b
 ld (hl+),a
 ld a,(hl)
 or b
 ld (hl-),a
 ld a,c
 pop bc
 bit 7,c
 jr nz,94110$
 or a
 jr z,94110$
 push de
 ld de,#16
 add hl,de
 ld d,a
 or (hl)
 ld (hl+),a
 ld a,d
 or (hl)
 ld (hl-),a
 ld de,#-16
 add hl,de
 pop de
94110$:
 inc hl
 inc hl
 dec b
 jr nz,94106$
 ret
 __endasm;
}
#endif
static void text(const uint8_t*ids,uint8_t count,uint8_t x,uint8_t y,uint8_t compact,uint8_t row){uint8_t i,id,advance,yy,top=row*8,bits,v,shift;uint16_t at;
#ifdef FF3_SCENE_LAYOUT
 uint8_t book=compact==5;
 if(book)compact=0;
#endif
#ifdef FF3_WORLD
#ifdef FF3_PAIRED
 uint8_t job=compact==4,surface=compact>=6,item=compact==8;
 if(surface)compact-=4;
#endif
 uint8_t tight=compact==2,named=compact>=2;
 if(named)compact=0;
#else
 const uint8_t tight=0;
 if(compact==3)compact=0;
#endif
 if(y>=top+8||y+(compact?7:8)<=top)return;
 for(i=0;i<count;i++){id=ids[i];
  if(!id){x+=compact?6:(tight?2:3);continue;} /* Resident blank glyph: no ROM read or ink. */
#ifdef FF3_SCENE_LAYOUT
  if(book){ff3_party_copy(43,live_ui_book+56*5+(uint16_t)id*16,glyph,16);advance=8;}
  else
#endif
  if(compact){if(id>11){live_ui_error=5;return;}ff3_party_copy(43,live_ui_hp_glyphs+(uint16_t)id*16,glyph,16);advance=6;}
  else{
#ifdef FF3_WORLD
#ifdef FF3_PAIRED
   extern const uint8_t live_name_tiles[];
   if(item&&id>=128)ff3_party_copy(59,live_name_tiles+(uint16_t)(LIVE_NAME_GLYPHS+LIVE_SURFACE_GLYPHS+id-128)*16,glyph,16);else
   if(surface&&id>=128)ff3_party_copy(59,live_name_tiles+(uint16_t)(LIVE_NAME_GLYPHS+id-128)*16,glyph,16);else
   if(job&&id>=12)ff3_party_copy(44,job_glyphs+(uint16_t)(id-12)*16,glyph,16);else
   if(named&&id>=128)ff3_party_copy(59,live_name_tiles+(uint16_t)(id-128)*16,glyph,16);else
#else
   if(named&&id>=128)ff3_party_copy(43,live_ui_glyphs+(uint16_t)(LIVE_UI_GLYPHS+id-128)*16,glyph,16);else
#endif
#endif
   ff3_party_copy(43,live_ui_glyphs+(uint16_t)id*16,glyph,16);ff3_party_copy(43,live_ui_advances+id,&advance,1);}
#if defined(FF3_PAIRED) && defined(__SDCC)
  if(!book||id>5)ink(x,(y+8-top)|(compact?128:0));
  else
#endif
  for(yy=0;yy<(compact?7:8);yy++)if(y+yy>=top&&y+yy<top+8){
   /* HP is native 5x7 ink with one blank column, never resampled NES ink. */
   at=(uint16_t)(x>>3)*16+(y+yy-top)*2;shift=x&7;
#ifdef FF3_SCENE_LAYOUT
   /* B751 marker and school icons use all four palette entries. Replace
    * only the eight pixels of this cell, preserving its two neighbours. */
   if(book&&id<=5){
    uint8_t plane,keep=(uint8_t)(255u>>shift);
    for(plane=0;plane<2;plane++,at++){
     bits=glyph[yy*2+plane];
     rowdata[at]=(rowdata[at]&~keep)|(bits>>shift);
     if(shift)rowdata[at+16]=(rowdata[at+16]&keep)|(bits<<(8-shift));
    }
    continue;
   }
#endif
   bits=glyph[yy*2]&glyph[yy*2+1];v=bits>>shift;rowdata[at]|=v;rowdata[at+1]|=v;
   if(shift&&x/8<19){v=bits<<(8-shift);rowdata[at+16]|=v;rowdata[at+17]|=v;}
  }x+=advance-tight;ff3_native_service();
 }
}
#if defined(FF3_PAIRED) && defined(__SDCC)
/* Each 8px strip has a pair of planes in the ROM row. Scatter into
 * D200 + 16*column + 2*line without a C address product per tile.
 * A = offset in pairs (0..159), E = (lines-1)*16 + tiles (1..14). */
static void strip(uint8_t offset,uint8_t tiles) __naked {
 offset;tiles;
 __asm
 ld c,e
 add a,a
 ld l,a
 ld a,#0xd2
 adc #0
 ld h,a
 ld de,#0xd360
94203$:
 push hl
 ld a,c
 and #15
 ld b,a
94201$:
 ld a,(de)
 inc de
 ld (hl+),a
 ld a,(de)
 inc de
 ld (hl),a
 ld a,l
 add #15
 ld l,a
 jr nc,94202$
 inc h
94202$:
 dec b
 jr nz,94201$
 pop hl
 inc hl
 inc hl
 ld a,c
 sub #16
 ld c,a
 jr nc,94203$
 ret
 __endasm;
}
#endif
static void compose(uint8_t dirty,uint8_t first,uint8_t last){uint8_t row,l,r[6],yy,x,top,bottom,i;uint16_t offset,dest,n;
 for(row=0;row<5;row++)if(dirty&(1<<row)){
  memset(rowdata,0,320);
  for(l=0;l<6;l++)if(!l||(mask&(1<<(l-1)))){
   i=l;
#ifdef FF3_SCENE_LAYOUT
   if((l==2&&(mask&128))||(l&&FF3_WIDE_NAME(l-1,lengths[l-1])))i=6;
#endif
   ff3_party_copy(43,live_ui_rect+(uint16_t)i*6,r,6);
   /* Reuse the 72px action frame for a long actor or target. */
   if(i==6&&l!=2){r[0]=0;if(l==3)r[1]=14;}
#ifdef FF3_PAIRED
   /* 8E83 clips to the window being replaced. Retain every layer
    * that intersects a shared border tile, including wide names. */
   if(r[0]>=last*8||r[0]+r[2]<=first*8)continue;
#endif
   top=row*8;if(top<r[1])top=r[1];bottom=row*8+8;if(bottom>r[1]+r[3])bottom=r[1]+r[3];
   if(top>=bottom)continue;
#if defined(FF3_PAIRED) && defined(__SDCC)
   /* 34/8E83 visits a clipped rectangle in row order. Fetch one
    * contiguous slice per layer, then scatter both planes. At most
    * 8*28 bytes at map+352. glyph aliases the slice only after strip
    * returns. Preserve every overlapping border and publication. */
   n=r[2]/4;
   offset=r[4]+((uint16_t)r[5]<<8)+(uint16_t)(top-r[1])*n;
   ff3_party_copy(43,live_ui_boxes+offset,line,(bottom-top)*n);
   strip(r[0]+(top&7),((bottom-top-1)<<4)+(r[2]/8));
   ff3_native_service();
#else
   for(yy=top;yy<bottom;yy++){offset=r[4]+((uint16_t)r[5]<<8)+(uint16_t)(yy-r[1])*(r[2]/4);ff3_party_copy(43,live_ui_boxes+offset,line,r[2]/4);
    dest=(uint16_t)(r[0]/8)*16+(yy-row*8)*2;for(x=0;x<r[2]/4;x+=2){rowdata[dest]=line[x];rowdata[dest+1]=line[x+1];dest+=16;}
    ff3_native_service();}
#endif
   if(!l){for(i=0;i<4;i++){if(first<13&&last>6)text(hp+i*15,6,
#ifdef FF3_SCENE_LAYOUT
    menu_open?57:
#endif
    53,5+i*8,0,row);
#ifdef FF3_SCENE_LAYOUT
    if(last>12&&menu_open&&(menu_queued&(1<<i))){uint8_t slash=11,x=hp[i*15+14]?86:(menu_queued&(16<<i))?96:94;text(hp+i*15+6,4,x,5+i*8,1,row);text(&slash,1,x+24,5+i*8,1,row);text(hp+i*15+10,5,x+30,5+i*8,(menu_queued&(16<<i))?3:5,row);}else
#endif
    if(last>12)text(hp+i*15+6,9,103,5+i*8,1,row);}}
#ifdef FF3_SCENE_LAYOUT
   else if(l==2&&lengths[1]<=5&&words[1][13]==2)text(words[1],lengths[1],r[0]+4,r[1]+3,5,row);
#endif
#ifdef FF3_WORLD
#ifdef FF3_PAIRED
   else if((l==2||l==5)&&lengths[l-1]<14&&words[l-1][13]==4)text(words[l-1],lengths[l-1],r[0]+4,r[1]+3,8,row);
   else if(lengths[l-1]<14&&words[l-1][13]==3)text(words[l-1],lengths[l-1],r[0]+4,r[1]+3,lengths[l-1]>=7?6:7,row);
   else if((l==5||l==4||l==2)&&lengths[l-1]<14&&words[l-1][13])text(words[l-1],lengths[l-1],r[0]+4,r[1]+3,4,row);
#endif
   else if((l==5&&(mask&64))||(l==2&&(mask&32)))text(words[l-1],lengths[l-1],r[0]+4,r[1]+3,3,row);
#endif
   else text(words[l-1],lengths[l-1],r[0]+4,r[1]+3,FF3_NAME_STYLE(l-1,lengths[l-1]),row);
   ff3_native_service();
  }
#ifdef FF3_SCENE_LAYOUT
  if(menu_open&&first<7){
#if defined(FF3_PAIRED) && defined(__SDCC)
   ff3_party_copy(43,live_ui_menu_box+(uint16_t)row*112,line,112);
   strip(0,0x77);
#else
   for(yy=0;yy<8;yy++){ff3_party_copy(43,live_ui_menu_box+(uint16_t)(row*8+yy)*14,line,14);
   for(x=0;x<7;x++){rowdata[x*16+yy*2]=line[x*2];rowdata[x*16+yy*2+1]=line[x*2+1];}
   }
#endif
   /* Job-specific command labels share the regional name tile page.
    * Other builds use their ordinary dictionary only. */
#ifdef FF3_WORLD
   for(i=0;i<4;i++)text(words[i],lengths[i],20,5+i*8,3,row);
#else
   for(i=0;i<4;i++)text(words[i],lengths[i],20,5+i*8,0,row);
#endif
  }
#endif
#ifdef FF3_SCENE_LAYOUT
  if(!row)ff3_live_stone_footer(rowdata);
#endif
#ifdef FF3_PAIRED
  /* The signed/stone mirror still needs its clipped second upload. */
  if(row||(!effect_signed&&!stone_live)){
   live_ui_transfer=1;ff3_text_panel(row,first,last);
   ff3_native_service();live_ui_transfer=0;
   live_ui_pattern_bytes+=(uint16_t)(last-first)*16;
   continue;
  }
#endif
  dest=0x8700+(uint16_t)row*320;
  live_ui_transfer=1;for(offset=(uint16_t)first*16;offset<(uint16_t)last*16;offset+=n){n=(uint16_t)last*16-offset;if(n>160)n=160;memcpy(text_staging,rowdata+offset,n);ff3_text_copy(0,dest+offset,text_staging,n);
#ifdef FF3_EFFECTS
   if((effect_signed
#ifdef FF3_SCENE_LAYOUT
    ||stone_live
#endif
   )&&!row&&offset<256)ff3_text_copy(0,dest+offset+0x1000,text_staging,n>256-offset?256-offset:n);
#endif
   ff3_native_service();}live_ui_transfer=0;live_ui_pattern_bytes+=(uint16_t)(last-first)*16;
 }
 if(dirty)live_ui_updates++;
}
static void render(uint8_t dirty){compose(dirty,0,20);}

void ff3_live_ui_reset(void) BANKED {live_ui_ready=live_ui_request=mask=primed=0;memset(lengths,0,5);ff3_party_copy(43,live_ui_seed,hp,60);
#ifdef FF3_SCENE_LAYOUT
 menu_open=menu_queued=0;
#endif
}
#ifdef FF3_SCENE_LAYOUT
/* 95E1's low four decimal positions, without repeated division by ten. */
static void decimal(uint16_t n,uint8_t*out){uint8_t j,d,seen=0;uint16_t div=1000;
 while(n>=10000)n-=10000;
 for(j=0;j<4;j++){d=0;while(n>=div){n-=div;d++;}if(d||j==3)seen=1;out[j]=seen?d+1:0;div=j==0?100:j==1?10:1;}
}
/* $78CF changes from Magic to $C8+spell at B8DA. Use the same
 * school glyph and Korean name as the action message. */
static uint8_t queued_label(uint8_t cmd,uint8_t*label){
 if(cmd<32){ff3_party_copy(43,live_ui_menu_labels+(uint16_t)cmd*5,label,5);return label[0]<=4;}
 if(cmd<200)return 0;
 /* The HP queue uses the same class icon and spelling as the list. */
 ff3_party_copy(43,live_ui_book+(uint16_t)(cmd-200)*5,label+1,5);
 label[0]=5;
 return 1;
}
/* B6DC..B793: one level and current/max MP, then three learned
 * spells. Keep the same outer border and map lifetime as the bag. */
extern const uint8_t live_item_base[];
uint8_t ff3_live_ui_spells(const uint8_t*rows,uint8_t focus) BANKED {
 uint8_t row,i,j,k,y,label[6],v[6],id,x;
 const uint8_t*r;
 for(row=0;row<5;row++){
  ff3_party_copy(202,live_item_base+800+row*160,rowdata,160);
  ff3_party_copy(202,live_item_base+2400+row*160,rowdata+160,160);
  for(i=0;i<4;i++){
   r=rows+6*i;y=5+i*8;
   if(r[0]==255||y>=row*8+8||y+8<=row*8)continue;
   v[0]=r[0]+1;v[3]=11;
   for(k=0;k<2;k++){
    id=r[k+1];v[1+3*k]=id<10?0:1+(id/10)%10;v[2+3*k]=1+id%10;
   }
   /* Share a single 16px hand lane across rows. Each column keeps
    * the 8px school and up to four full 7px letters, including slot 3. */
   for(k=0;k<6;k++)text(v+k,1,3+5*k,y,1,row);
   for(j=0;j<3;j++){
    id=r[3+j];if(id==255)continue;x=33+36*j+(j>=focus?16:0);
    /* B751 puts the cross before the name. The 36px GBC column
     * reuses the school cell. Zero MP alone keeps the school icon. */
    ff3_party_copy(43,live_ui_book+(uint16_t)(id&63)*5,label,5);
    if(id&128)label[0]=1;
    for(k=0;k<5&&label[k];k++)text(label+k,1,x+(k?1+k*7:0),y,5,row);
    ff3_native_service();
   }
  }
  for(i=0;i<2;i++){
   memcpy(text_staging,rowdata+160*i,160);
   if(!ff3_live_item_column(i,row,text_staging))return 0;
  }
 }
 return ff3_live_item_map(0,1,1,0);
}
uint8_t ff3_live_ui_menu(const uint8_t*commands,const uint8_t*queued,uint8_t open,const uint8_t*records) BANKED {
 uint8_t i,label[6],next[9],dirty_hp=0,dirty_commands=0,new_queued=0,full=(menu_open!=open)||mask;
 for(i=0;i<4;i++){
  const uint8_t*r=records+(uint16_t)i*64;decimal(r[3]|((uint16_t)r[4]<<8),next);next[4]=11;
  decimal(r[5]|((uint16_t)r[6]<<8),next+5);
  if(open){
   if(commands[i]>=32)return 0;ff3_party_copy(43,live_ui_menu_labels+(uint16_t)commands[i]*5,label,5);if(label[0]>4)return 0;
   if(lengths[i]!=label[0]||memcmp(words[i],label+1,label[0]))dirty_commands|=3<<i;
   lengths[i]=label[0];memcpy(words[i],label+1,label[0]);
   /* 9C4D..9C93: ailments other than near fatal precede the FF alias. */
   if(queued[i]!=255||((queued[4]&(128>>i))&&!((r[1]&254)|(r[2]&224)))){if(!queued_label(queued[i],label))return 0;memset(next+4,0,5);memcpy(next+4,label+1,label[0]);new_queued|=1<<i;
    /* Low nibble = occupied, high nibble = command instead of spell. */
    if(queued[i]<32)new_queued|=16<<i;
   }
  }
  if(memcmp(hp+i*15+6,next,9)||((menu_queued^new_queued)&(17<<i)))dirty_hp|=3<<i;
  memcpy(hp+i*15+6,next,9);ff3_native_service();
 }
 menu_open=open;menu_queued=new_queued;mask=0;
 if(full)render(31);else{compose(dirty_commands,0,7);compose(dirty_hp,10,20);}return 1;
}
void ff3_live_ui_stone(void) BANKED {if(primed)render(1);}
/* Item columns restore their 80 borrowed UI patterns from the live snapshot.
 * The boundary row stays resident. Do not recompose unchanged Korean/HP or
 * repeat restoration after medicine already exposed its target window. */
void ff3_live_ui_restore(void) BANKED {
 ff3_live_item_close();
}
extern uint8_t ff3_game_state[1024];
/* 32/95E1: four displayed decimal positions (low four of the original
 * five-digit conversion), blank leading zeroes, visible units zero. */
void ff3_live_ui_party_hp(void) BANKED {
 uint8_t i,k;
 /* Battle entry has the same audio deadline as a mid-turn HP refresh. */
 for(i=0;i<4;i++){
  for(k=0;k<2;k++){
   const uint8_t*c=ff3_game_state+256+(uint16_t)i*64+12+k*2;
   decimal(c[0]|((uint16_t)c[1]<<8),hp+i*15+6+k*5);
  }
  hp[i*15+10]=11;ff3_native_service();
 }
}
void ff3_live_ui_records(const uint8_t*records) BANKED {
 uint8_t i,k,next[9],dirty=0;
 /* 0D/0E refresh all four HP pairs after damage. Use 95E1's
  * decimal places and service sound between complete pairs. */
 for(i=0;i<4;i++){
  for(k=0;k<2;k++){
   const uint8_t*c=records+(uint16_t)i*64+3+k*2;
   decimal(c[0]|((uint16_t)c[1]<<8),next+k*5);
  }
  next[4]=11;
  if(memcmp(hp+i*15+6,next,9)){
   memcpy(hp+i*15+6,next,9);dirty|=3<<i;
  }
  ff3_native_service();
 }
 /* 95E1 updates decimal fields, not the entire window stack.
  * x=103 shares a tile with the right edge of the action window. */
 if(live_ui_ready&&!menu_open&&dirty)compose(dirty,12,20);
}
#endif
/* Original entry owns the initial menu resources already. Prepare one row
 * beside each of its first five pictures; do not expose the menu early. */
void ff3_live_ui_prime(void) BANKED {if(primed<5){render(1<<primed);primed++;}}
void ff3_live_ui_update(void) BANKED {uint8_t row,i,kind,index,count,top,bottom,dirty=0;
 if(live_ui_error)return;
 if(!live_ui_ready){
  if(primed!=5){live_ui_error=4;return;}
  ff3_party_copy(43,live_ui_palette,text_staging,8);ff3_text_palette_range(1,3,1,text_staging);
  /* Both BG pages share the menu reservation. Entry/boss transfers stop at
   * row 12. UI patterns 112..211 never alias party/status OBJ 0..111. */
  live_ui_transfer=1;memset(text_staging,0,160);for(row=0;row<5;row++)for(i=0;i<20;i++)text_staging[row*32+i]=112+row*20+i;
  ff3_text_copy(0,0x99a0,text_staging,160);ff3_native_service();ff3_text_copy(0,0x9da0,text_staging,160);ff3_native_service();
  memset(text_staging,0,160);for(row=0;row<5;row++)memset(text_staging+row*32,3,20);
  ff3_text_copy(1,0x99a0,text_staging,160);ff3_native_service();ff3_text_copy(1,0x9da0,text_staging,160);ff3_native_service();
  live_ui_transfer=0;live_ui_ready=1;
 }
 if(!live_ui_request)return;
 kind=live_ui_input[0];index=live_ui_input[1];count=live_ui_input[2];
 if(kind<1||kind>3||index>=(kind==3?4:5)||count>(kind==3?15:14)||(kind==3&&count!=15)||(kind==2&&count)){live_ui_error=1;return;}
 for(i=0;i<count;i++)if(live_ui_input[3+i]>=LIVE_UI_GLYPHS){live_ui_error=2;return;}
 if(kind==1){uint8_t width=0,advance;for(i=0;i<count;i++){ff3_party_copy(43,live_ui_advances+live_ui_input[3+i],&advance,1);width+=advance;}ff3_party_copy(43,live_ui_rect+(uint16_t)(index+1)*6+2,&advance,1);
#ifdef FF3_SCENE_LAYOUT
  if(FF3_TIGHT_NAME(index,count))width-=count;
  if(FF3_WIDE_NAME(index,count)||(index==1&&width>advance-7))ff3_party_copy(43,live_ui_rect+38,&advance,1);
#endif
  if(width>advance-7){live_ui_error=3;return;}
#ifdef FF3_SCENE_LAYOUT
  if(index==1)mask=(mask&127)|(width>49?128:0);
#endif
#ifdef FF3_WORLD
  /* 9205 summon outcomes share the regional glyph page. Latch its
   * identity on open, not on redraw of an overlapping HP/name row. */
  if(index==1)mask=(mask&223)|((
#ifdef FF3_PAIRED
   (message_source>=0x607&&message_source<0x61f)||
#endif
   message_source==0x627||message_source==0x628||(message_source>=0x62b&&message_source<=0x632))?32:0);
  if(index==4)mask=(mask&191)|((message_source>=0x698&&message_source<0x6b0)?64:0);
#endif
#ifdef FF3_SCENE_LAYOUT
  /* The job and learned spell pages are immutable. Latch it across HP redraws in unused
   * label space. A 14-glyph regular line owns the full buffer. */
  if(count<14)words[index][13]=live_ui_input[17];
#endif
  memcpy(words[index],live_ui_input+3,count);lengths[index]=count;mask|=1<<index;}
 else if(kind==2){mask&=~(1<<index);if(index==1)mask&=95;if(index==4)mask&=191;}
 else memcpy(hp+index*15,live_ui_input+3,15);
 if(kind==3){top=5+index*8;bottom=top+8;}else {ff3_party_copy(43,live_ui_rect+(uint16_t)(index+1)*6+1,&top,1);bottom=top+14;}
 for(row=top/8;row<=(bottom-1)/8;row++)dirty|=1<<row;
#ifdef FF3_PAIRED
 /* 34/8E83 windows are tile-aligned horizontally. Include the old
  * and new extents of extended Korean names, and replay all layers
  * at shared borders. Keep the stone footer in the top row. */
 if(kind==3)compose(dirty,6,20);
 else if(index==1)compose(dirty,4,13);
 else compose(dirty,index==3?6:0,index==4||index==3?13:9);
#else
 render(dirty);
#endif
 live_ui_request=0;
}

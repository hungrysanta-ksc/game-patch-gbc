#pragma bank 65
#include <gb/cgb.h>
#include <string.h>
#include "battle-magic-video.h"
#ifdef FF3_PAIRED
#include "battle-ordinary-video.h"
#endif
#include "battle-magic-frames.h"
#include "battle-strike-video.h"
#include "battle-animation-video.h"
#include "battle-party-oam.h"
#include "battle-effect-freeze.h"
#include "battle-resident-bg.h"
#include "battle-workspace.h"
#include "text-vblank.h"
#include "memory.h"
#include "magic-assets.h"
void ff3_party_copy(uint8_t bank,const void*source,void*dest,uint16_t n) NONBANKED;
#ifdef FF3_SCENE_LAYOUT
#include "strike-assets.h"
#include "reflect-assets.h"
#include "battle-action-oam.h"
#include "battle-profile.h"
static void enemy_center(uint8_t slot,uint8_t*xy){
 ff3_party_copy(FF3_CENTER_BANK,strike_centers+(uint16_t)FF3_CENTER_PROFILE*32+slot*4,xy,4);
}
#endif
volatile uint8_t magic_tall;
uint8_t magic_error,magic_reflect_mask;
static uint8_t phase,target,mask,held,retained,props,bank,frame_count,last_code,palette[8],old_palette[8];
static uint16_t pool_bytes;
static const uint8_t *assets,*patterns;
static Ff3MagicSequence sequence;
static Ff3MagicFrame picture;
static Ff3MagicSequence future_sequence;
static Ff3MagicFrame future_picture;
static uint8_t prepared_kind,prepared_page;
volatile uint8_t magic_prepare_stage,magic_prepare_ahead;
extern Ff3PartyOam party_state;
extern uint8_t __at(0xd600) animation_source[160];
extern uint8_t __at(0xd6a0) animation_base[160];
extern uint8_t __at(0xdc00) party_oam0[160];
extern uint8_t __at(0xdd00) party_oam1[160];
extern volatile uint8_t party_page,party_pending,party_work,native_request,native_argument;
extern uint8_t next_page;
void ff3_native_service(void) NONBANKED;
#ifdef FF3_PAIRED
void ff3_effect_wait(void) NONBANKED;
#endif
#define packed battle_workspace.map
/* The current original OAM stays in animation_source through all four waits.
 * Future source OAM occupies unused scratch beside the retained line counts;
 * future native OAM lives only in the inactive hardware shadow. */
#define future_source (battle_workspace.map+144)
/* Three disjoint 16px grid rows: screen Y and populated OBJ count. */
#define grid_rows (battle_workspace.map+304)
/* Offset 310 follows the six census bytes until release. */
#define residual_count battle_workspace.map[310]
#define next_target battle_workspace.map[311]
/* Only live after freeze has released this space. Six X positions
 * repeat across all three pairs of B765 rows, including blanks. */
#define grid_x (battle_workspace.map+312)
#define base (battle_workspace.map+576)
#define glyph (battle_workspace.map+648)
#define pairs (battle_workspace.map+648)
/* WRAM 3 belongs to freeze/release; WRAM 4 [3280,3856) holds temporary
 * retained-OBJ pairs in VRAM 0. VRAM 1's borrowed prefix has a ROM owner.
 * No mapped pointers escape ff3_wram_copy, and no other action owner runs. */
#define read_vram ff3_effect_read
static uint8_t reverse_bits(uint8_t v){v=((v&85)<<1)|((v>>1)&85);v=((v&51)<<2)|((v>>2)&51);return(v<<4)|(v>>4);}
static void orient(uint8_t*out,uint8_t a){uint8_t y,i;for(y=0;y<8;y++){i=(a&64?7-y:y)*2;out[y*2]=a&32?reverse_bits(glyph[i]):glyph[i];out[y*2+1]=a&32?reverse_bits(glyph[i+1]):glyph[i+1];}}
static void request(uint8_t page){next_page=page;party_pending=1;}
static void complete(void){
#ifdef FF3_PAIRED
 ff3_effect_wait();
#else
 while(party_pending){ff3_native_service();__asm halt __endasm;}
#endif
 animation_video_frames++;if(animation_video_probe)animation_video_gate=1;}
static void publish(uint8_t page){request(page);complete();}
static void sound(uint8_t v){while(native_request){ff3_native_service();__asm halt __endasm;}native_argument=v&127;native_request=v==255?8:7;}
#ifdef FF3_PAIRED
/* The 340 reserve includes three distinct four-color seams. Even a
 * hidden reinforcement can become visible again through B959. Leave
 * all three colors resident and borrow just one BG palette for actors.
 * Count standing sprites only, since prone rows stay paired in OBJ. */
static uint8_t single_policy(void){
 uint8_t counts[3]={0,0,0},i,p,best=0;const uint8_t*r=animation_base+32;
 for(i=0;i<4;i++,r+=24){
  p=r[3]&7;
  if(p<3&&r[0]&&r[0]!=r[8])counts[p]++;
 }
 for(p=1;p<3;p++)if(counts[p]>counts[best])best=p;
 return FF3_FREEZE_SINGLE+best;
}
/* Formation 8 needs two seam palettes throughout B68D. A four-actor
 * party with three colors has at least two unique users. Prefer an
 * isolated row away from the y=40 enemy fragments. */
static uint8_t seam_policy(void){
 uint8_t counts[3]={0,0,0},i,p;const uint8_t*row=animation_base+32;
 for(i=0;i<4;i++,row+=24){p=row[3]&7;if(p<3)counts[p]++;}
 if(counts[0]&&counts[1]&&counts[2]){
  for(i=0;i<4;i++){p=animation_base[35+((i+2)&3)*24]&7;if(p<3&&counts[p]==1)return 4+p;}
 }
 return 7; /* No third color. Keep the same blank-half alignment. */
}
#endif
/* The surface plane uses three horizontal fragments at y=40 and
 * three vertical ones below. Only transparent 8x16 halves move. */
#define FF3_FREEZE_COAST 9
static uint8_t borrow(void){uint16_t at;uint8_t i,ok,step,*q,*below,paired,*tile,*dst,residual=0,lower=0;int16_t y,end;
#ifdef FF3_PAIRED
 extern volatile uint16_t scene_formation;
#endif
 for(i=0;i<8;i++){ok=0;while(!ok){while(STAT_REG&3);CRITICAL{if(!(STAT_REG&3)){OCPS_REG=24+i;old_palette[i]=OCPD_REG;ok=1;}}}}
 effect_keep_head=1;
#ifdef FF3_BLIZZARD
 /* BB61 is drawn above the stationary party. Keep the head, footer
  * and conflicting foot rows in OBJ, but leave the other feet in the
  * same BG cells as their bodies. The cache key includes this mode. */
 if((patterns==ice_tiles&&bank==65)||animation_state.spell==65||animation_state.spell==66)effect_keep_head=FF3_FREEZE_BLIZZARD;
#endif
#ifdef FF3_SCENE_LAYOUT
 /* The outer column in 32/9C1A slot order reaches the front-row
  * B38E step. Include this retention policy in the freeze cache key. */
 /* B64F can redirect an incoming enemy spell back to the enemy grid.
  * The B7B5 priority split must survive the side swap and its restoration.
  * Inspect residuals before freeze compacts away the slot boundary. */
 if((picture.enemy||magic_reflect_mask||!(animation_state.flags&128))&&(animation_state.types[6]!=255||animation_state.types[7]!=255))effect_keep_head=2;
#endif
#ifdef FF3_PAIRED
 {extern volatile uint16_t scene_formation;
  /* A confused actor can step into the last BG column even when
   * slots 6 and 7 are empty. Formation 41 reaches x=111 with six
   * enemies. In the manor (291) confusion puts a standing actor
   * at x=96/104 over the rightmost monster during Blizzard.
   * Preserve that row in OBJ before B68D borrows palettes.
   * Inspect both mirrored columns. Ignore the ordinary front row. */
  if((scene_formation==41||scene_formation==291)&&effect_keep_head==1){
   for(i=8;i<32;i++){
    q=animation_base+i*4;
    if(q[0]&&q[1]>40&&q[1]<128){effect_keep_head=2;break;}
   }
  }
  if(scene_formation==340)effect_keep_head=single_policy();
  /* A738 leaves two seam palettes active on the manor plane.
   * Keep one party color in OBJ across the spell. */
  if((scene_formation==8||scene_formation==289||scene_formation==359)&&effect_keep_head==1)effect_keep_head=seam_policy();
  /* Sealed Cave and Magic Circle both have four enemy fragments at
   * y=24. B765 needs up to six columns there. Bake stationary boots
   * into the same signed BG as the bodies. keep() still protects the
   * footer and any feet sharing a tile row with a different palette. */
  if((scene_formation==10||scene_formation==295)&&effect_keep_head==1)effect_keep_head=FF3_FREEZE_BLIZZARD;
  if(scene_formation==260&&effect_keep_head==1)effect_keep_head=FF3_FREEZE_COAST;
 }
#endif
 /* Slots 32..39 extend the enemy BG, not the party. Keep the
  * boundary across freeze's stable compaction and native pairing. */
 for(i=32;i<40;i++)if(animation_base[i*4]){
  residual++;if(animation_base[i*4]==16+88)lower++;
 }
 #ifdef FF3_PAIRED
 /* B5B8 packs fallen actors as 3x2, crossing the next color row.
  * Four residual cells (e.g. 265) still leave space for the three
  * columns, even with all four members prone. Keep the normal lease
  * when no horizontal pose crosses a palette boundary. */
 if(effect_keep_head==1&&residual<=4){
  if(!residual)effect_keep_head=FF3_FREEZE_PRONE;
  else for(i=8;i<32;i+=6){
   q=animation_base+i*4;
   if(q[0]&&q[0]==q[8]&&q[12]==q[0]+8){effect_keep_head=FF3_FREEZE_PRONE;break;}
  }
 }
#endif
 if(!ff3_effect_freeze())return 0;
 residual_count=residual;
 /* The signed BG clone now protects background pixels during OBJ borrowing. */
 for(at=0;at<576;at+=128){read_vram(0,0x84a0+at,text_staging,at==512?64:128);if(!ff3_wram_copy(4,3280+at,text_staging,at==512?64:128,1))return 0;}
 retained=paired=0;memset(base,0,72);memset(packed,0,144);
 for(i=40-effect_retained;i<40;i++){q=animation_base+i*4;if(!q[0])continue;
  /* The six original party cells are in row-major order. An advanced
   * actor needs all three rows above the BG. Pack its upper two into
   * native 8x16 pairs, preserving each source flip and palette. */
  ok=paired&1;paired>>=1;if(ok)continue;
  if(retained==18||(!(q[3]&8)&&q[2]>=74&&q[2]<110))return 0;
  if(retained&&!(retained&7))ff3_text_copy(0,0x84a0+(uint16_t)(retained-8)*32,text_staging,256);
  read_vram((q[3]>>3)&1,0x8000+(uint16_t)q[2]*16,glyph,16);
  dst=base+retained*4;tile=text_staging+(uint16_t)(retained&7)*32;
  memcpy(dst,q,4);dst[2]=74+retained*2;dst[3]=q[3]&7;retained++;
  /* Stable compaction leaves 1..3 columns in a prone row. Pair
   * by actual geometry, never across the enemy residual boundary. */
  below=0;
  if((effect_keep_head==2||effect_keep_head>=4)&&!(q[3]&8)&&q[2]<74){
   for(step=1;step<=3&&i+step<40-residual;step++){
    uint8_t*b=q+4*step;
    if(b[0]==q[0]+8&&b[1]==q[1]&&b[2]<74&&!(b[3]&8)&&!((q[3]^b[3])&7)){
     below=b;paired|=1<<(step-1);break;
    }
   }
  }
  if(below){
   orient(tile,q[3]);
   read_vram(0,0x8000+(uint16_t)below[2]*16,glyph,16);
   orient(tile+16,below[3]);
  }else if(
#ifdef FF3_PAIRED
      (effect_keep_head==FF3_FREEZE_BLIZZARD&&scene_formation==10?
       (q[0]==16+10||(i>=40-residual&&i<42-residual&&q[0]==16+24)):
       (effect_keep_head==FF3_FREEZE_BLIZZARD&&i>=40-residual&&q[0]==16+24))||
#else
      (effect_keep_head==FF3_FREEZE_BLIZZARD&&i>=40-residual&&q[0]==16+24)||
#endif
      (lower>2&&((i<40-residual&&q[0]==16+74)||(i>=40-residual&&q[0]==16+88)))||
      ((effect_keep_head==2||effect_keep_head>=4)&&i<40-residual&&(q[0]==16+10||q[0]==16+10+16||
        (effect_keep_head>=4&&effect_keep_head<FF3_FREEZE_PRONE&&residual==6&&q[0]==16+50)))||
      (effect_keep_head>=4&&i>=40-residual&&i<39&&q[0]==16+40&&
       (effect_keep_head!=FF3_FREEZE_COAST||i<36))){
   /* B765 can occupy all six columns. End the two heads at y=17,
    * and put only two y=24 fragment blanks above their ink.
    * Four fragments then coincide only at y=24..31. */
   /* On the four-enemy manor plane the second boots would add
    * two blank halves to three y=56 fragments, two retained heads
    * and four B7AD objects. End the boots at 57 instead of 65. */
   /* Keep at most two of the three y=40 residuals above the seam,
    * one below. Only the blank half moves, never a source pixel. */
   /* Unpaired head and feet at y=10 and 26. Put both blank halves
    * above their ink. Otherwise the two slots overlap at y=24..25
    * with two enemy residuals and five returning magic cells. */
   /* Four enemy fragments at y=88 would overlap the third
    * member's boots through line 89 and the fourth's from 98.
    * Lift the empty halves by eight pixels on the boots and
    * all but two fragments. Ink and source order stay fixed. */
   if(i>=40-residual&&q[0]==16+88)lower--;
   dst[0]-=8;memset(tile,0,16);orient(tile+16,q[3]);
  }else{orient(tile,q[3]);memset(tile+16,0,16);}
  /* These retained cells do not move until release(). Count their real
   * clipped 16px hardware span once for the entire magic action. */
  y=(int16_t)dst[0]-16;end=dst[0];if(y<0)y=0;if(end>144)end=144;
  for(;y<end;y++)if(++packed[y]>10)return 0;ff3_native_service();
 }
 /* No consumer owns these pairs until clear() publishes tall OAM. Collect
  * all retained cells before the bounded transfer, not one wait per cell. */
 if(paired||retained<residual)return 0;
 if(retained)ff3_text_copy(0,0x84a0+(uint16_t)((retained-1)&248)*32,text_staging,(uint16_t)(((retained-1)&7)+1)*32);
 /* B589 ownership: upload the dictionary once, before any effect uses it. */
#ifdef FF3_SCENE_LAYOUT
 /* The local BB68 dictionary shares the code bank. Its linker address
  * has no 16-byte alignment guarantee for CGB DMA. */
 if((patterns==boss_flame||patterns==bolt_tiles
#ifdef FF3_BLIZZARD
  ||patterns==ice_tiles
#endif
  )&&bank==65){
  for(at=0;at<pool_bytes;at+=256){
   uint16_t n=pool_bytes-at;if(n>256)n=256;
   memcpy(text_staging,patterns+at,n);ff3_text_copy(1,0x8000+at,text_staging,n);ff3_native_service();
  }
 }else
#endif
 ff3_text_rom_copy(1,0x8000,bank,patterns,pool_bytes);
#ifdef FF3_SCENE_LAYOUT
 if(magic_reflect_mask){
  memcpy(text_staging,reflect_tiles,64);ff3_text_copy(1,0x8000+pool_bytes,text_staging,64);pool_bytes+=64;
 }
#endif
 return 1;
}
/* B68D can execute a blank pattern sequence (Breakga). Preserve all
 * waits and the palette/OAM lease. No CHR was borrowed in that case. */
static uint8_t release(void){if(pool_bytes&&!ff3_resident_effect_copy(0x8000,pool_bytes))return 0;
 magic_tall=0;memcpy(text_staging,old_palette,8);ff3_text_palette_range(0,3,1,text_staging);if(!ff3_effect_release(1))return 0;effect_keep_head=0;
 return 1;
}
#ifdef FF3_PAIRED
/* B9E6 shares the ordinary magic OBJ pairing lease. The particle owner
 * stages its own unaligned patterns after borrow has protected the BG. */
uint8_t ff3_landslide_lease(uint16_t bytes) BANKED {
 if(!bytes)return release();
 picture.enemy=animation_state.spell!=65&&animation_state.spell!=66;magic_reflect_mask=0;patterns=0;bank=49;pool_bytes=0;
 if(!borrow())return 0;
 pool_bytes=bytes;return retained+1;
}
#endif
static uint8_t prepare_source(void){uint8_t decoded[2];
 magic_prepare_stage=1;prepared_page=party_page^1;future_sequence=sequence;future_picture=picture;
 prepared_kind=ff3_magic_next(&future_sequence,decoded);if(prepared_kind==255)return 0;
 if(prepared_kind){future_picture.code=decoded[0];future_picture.vertical=decoded[1];if(!ff3_magic_frame(&future_picture,future_source))return 0;}
 else memset(future_source,240,160);
 ff3_native_service();magic_prepare_stage=2;return 1;
}
static uint8_t project(void){uint8_t i,j,pair=0,n=0,*out=prepared_page?party_oam1:party_oam0,*q,a,code;int16_t x,y,minx=255,miny=255,dx,dy;const uint8_t*record;const Ff3MagicFrame*p=&future_picture;
 memset(out,0,160);
 if(prepared_kind){
#ifdef FF3_SCENE_LAYOUT
  if(p->enemy){
   /* Use the same original 7DD7 and projected 28px centres as the slash.
    * Anchor the entire 48px grid once, including all transparent cells. */
   uint8_t xy[4];enemy_center(target,xy);
   dx=(int16_t)xy[2]-(p->back?255-p->x:p->x);dy=(int16_t)xy[3]-p->y;
  }else
#endif
  {dx=p->back?-16:-80;dy=-33-target*4;}
  /* B765..B797 resets X after each six cells: every row has the same Xs,
   * including transparent cells, horizontal flips and back attacks. */
  for(i=0;i<6;i++){q=future_source+i*4;x=((p->back&&!p->enemy)?(int8_t)q[3]:(int16_t)q[3])+dx;if(x<minx)minx=x;grid_x[i]=q[3];}
  /* Use the complete 48px extent, not the changing opaque silhouette. */
  miny=(int16_t)p->y-(p->enemy?16:((props&32)?24:12))+dy;
  if(minx<0)dx-=minx;else if(minx>112)dx-=minx-112;
  if(miny<0)dy-=miny;else if(miny>96)dy-=miny-96;
  /* Save X relative to the final grid origin. Preserve the signed
   * party wrap and reject out-of-view nonblank cells as before. */
  for(i=0;i<6;i++){x=((p->back&&!p->enemy)?(int8_t)grid_x[i]:(int16_t)grid_x[i])+dx;grid_x[i]=x<0||x>152?0:x+8;}
  code=p->code&127;
  if(code!=last_code){record=assets+10;for(i=0;i<frame_count;i++,record+=19){ff3_party_copy(bank,record,&a,1);if(a==code)break;}if(i==frame_count)return 0;ff3_party_copy(bank,record+1,pairs,18);last_code=code;}
  a=11|(((p->code>>7)^p->back^p->enemy)?32:0)|(p->vertical?64:0);
  q=out;
  for(i=0;i<3;i++){
   y=(int16_t)p->y-(p->enemy?16:((props&32)?24:12))+(p->vertical?(2-i)*16:i*16)+dy;
   if(y<0||y>128)return 0;grid_rows[i*2]=y;grid_rows[i*2+1]=0;
   for(j=0;j<6;j++,pair++){
   if(pairs[pair]==255)continue;
   if(grid_x[j]<8||grid_x[j]>160)return 0;
   *q++=y+16;*q++=grid_x[j];*q++=pairs[pair]*2;*q++=a;
   n++;grid_rows[i*2+1]++;
   if(!(pair&3))ff3_native_service();
  }
  }
 }
 if(n+retained>40)return 0;
 /* 33/B7B5 gives party sprites priority on enemy casts. Keep the raw
  * effect in its own shadow and order the retained cells before it. */
 if(p->enemy&&retained){
  i=(retained-residual_count)*4;
  memmove(out+i,out,n*4);memcpy(out,base,i);
  /* 33/B7B5 puts the party in front of magic, while NES background
   * fragments must remain BEHIND it even when represented by OBJ. */
  if(residual_count)memcpy(out+i+n*4,base+i,residual_count*4);
 }
 else memcpy(out+n*4,base,retained*4);
 magic_prepare_stage=3;return 1;
}
static uint8_t capacity(void){uint8_t i,y,end,n;
 /* borrow() already checked the invariant retained census for empty pictures. */
 if(!prepared_kind){magic_prepare_stage=4;return 1;}
 /* B765's fixed grid becomes three disjoint native 16px rows. Count all
  * cells in each row together against the resident retained-OBJ census.
  * No pixel or object is dropped, and the actual ten-per-line limit stays. */
 for(i=0;i<3;i++){ff3_native_service();y=grid_rows[i*2];n=grid_rows[i*2+1];end=y+16;
  for(;y<end;y++)if(packed[y]+n>10)return 0;
 }
 magic_prepare_stage=4;return 1;
}
static void commit(void){magic_prepare_stage=5;memcpy(animation_source,future_source,160);magic_tall=1;publish(prepared_page);magic_prepare_stage=magic_prepare_ahead=0;}
static uint8_t clear(void){magic_prepare_ahead=0;magic_prepare_stage=1;prepared_page=party_page^1;prepared_kind=0;memset(future_source,240,160);magic_prepare_stage=2;if(!project()||!capacity())return 0;commit();return 1;}
#ifdef FF3_SCENE_LAYOUT
/* 33/B5BB waits BEFORE constructing the shield. First publish an empty
 * shadow with B1, then show the eight original cells for three waits.
 * Pair the columns vertically and reuse the tiles for the lower half. */
static uint8_t shield(void){
 uint8_t i,j,xy[4],x,y,sx,sy,*q,*o;
 const uint8_t *src=reflect_oam+(picture.enemy?0:32);
 if(picture.enemy){enemy_center(target,xy);sx=xy[0];sy=xy[1];x=xy[2];y=xy[3];}
 else{sx=party_state.x[target]-16;sy=party_state.y[target]-4;
  x=picture.back?247-sx-8-16:sx-80;y=sy-33-target*4;}
 if(x>144)x=144;if(y>112)y=112;
 for(i=y;i<y+32;i++)if(packed[i]>8)return 0;
 prepared_page=party_page^1;o=prepared_page?party_oam1:party_oam0;
 memset(o,0,160);memcpy(o+16,base,retained*4);memset(animation_source,240,160);
 for(i=0;i<8;i++,src+=4){
  q=animation_source+i*4;q[0]=sy+src[0]+(i>=4?16:0);q[1]=src[1];
  q[2]=(src[2]|3)^(picture.back?64:0);q[3]=sx+src[3];if(picture.back)q[3]=247-q[3];
  if(i&2)continue;
  j=src[3]^(picture.back?8:0);
  o[0]=y+16+(i>=4?16:0);o[1]=x+8+j;
  o[2]=((pool_bytes-64)>>4)+2*(i&1);o[3]=11|((q[2]&192)>>1);o+=4;
 }
 publish(prepared_page);return 1;
}
#endif
#ifdef FF3_SCENE_LAYOUT
/* 32/97AC..97CC. The action owns the staging area until both
 * VBlank writes retire. Preserve palette 3 (window) and every ink. */
#ifdef FF3_SCENE_LAYOUT
void ff3_critical_flash(void) BANKED {
 uint8_t i,ok,n=24;
#ifdef FF3_ROUTE
 extern volatile uint16_t scene_formation;
 if(scene_formation==335)n=56;
#endif
 for(i=0;i<n;i++){
  ok=0;
  while(!ok){while(STAT_REG&3);CRITICAL{if(!(STAT_REG&3)){BCPS_REG=i;text_staging[64+i]=BCPD_REG;ok=1;}}}
 }
 memcpy(text_staging,text_staging+64,n);
 for(i=0;i<n;i+=8)if(i!=24)memcpy(text_staging+i,boss_ink+6,2);
 ff3_native_service();ff3_text_palette_range(1,0,n>>3,text_staging);
 ff3_native_service();ff3_text_palette_range(1,0,n>>3,text_staging+64);
}
#endif
/* 33/BB23 -> 32/877F. Replace the BG backdrop only. The window uses
 * palette 3. Keep every other entry, including enemy palette accents. */
static uint8_t backdrop(void){
 uint8_t i,j,ok;
 if(!phase){
  if(!animation_state.hit)return 1;
  party_work=2;
  for(i=0;i<24;i++){
   ok=0;
   while(!ok){while(STAT_REG&3);CRITICAL{if(!(STAT_REG&3)){BCPS_REG=i;packed[i]=BCPD_REG;ok=1;}}}
  }
  frame_count=0;phase=11;
#ifdef FF3_PAIRED
  ff3_enemy_ink(palette);
  if(animation_state.spell!=66)
#endif
  sound(animation_state.sound);
 }
 party_work=2;
 if((frame_count&3)==1||(frame_count&3)==2){
  memcpy(text_staging,packed,24);
  if((frame_count&3)==1)for(j=0;j<24;j+=8)
#ifdef FF3_PAIRED
   memcpy(text_staging+j,palette,2);
#else
   memcpy(text_staging+j,boss_ink+(animation_state.spell==67?8:animation_state.spell==68?4:animation_state.spell==69?2:0),2);
#endif
  ff3_text_palette_range(1,0,3,text_staging);
 }
 ff3_native_service();publish(party_page);party_work=0;
 if(++frame_count==32){phase=0;return 1;}
 return 0;
}
#ifdef FF3_BLIZZARD
/* B954 moves the party horizontally. Only B994, the opponent-facing
 * branch, needs the earthquake wave and the 64 RNG advances. */
static uint8_t party_quake(void){
 uint8_t i,page=party_page^1,*out=page?party_oam1:party_oam0;
 if(!phase){phase=13;frame_count=0;if(animation_state.flags&128){sound(255);publish(party_page);return 0;}}
 if(!animation_state.hit||frame_count==64){phase=0;publish(party_page);return 1;}
 if(!frame_count)sound(animation_state.sound);
 if(frame_count&1)publish(party_page);
 else{
  memcpy(out,animation_base,160);
  if(!(frame_count&2))for(i=8;i<32;i++)if(out[4*i])out[4*i+1]+=party_state.battle_type==0x88?-1:1;
  publish(page);
 }
 frame_count++;return 0;
}
/* B4B4..B518, BF6F. Eight inward vectors, using the original signed
 * multiply. Keep B519's clipping in NES space before projecting. */
static int8_t drain_component(uint8_t a,uint8_t d){
 uint8_t v=drain_sine[a];return v&128?-(int8_t)(((uint16_t)(255-v)*d)>>7):(int8_t)(((uint16_t)v*d)>>7);
}
static uint8_t drain_cast(void){
 uint8_t i,t,n=0,angle,dist,ok,back=party_state.battle_type==0x88,page=party_page^1,*out=page?party_oam1:party_oam0,xy[4];
 int16_t x,y;
 if(!phase){
  /* B490 gates on hits, but B498 iterates the original $7E89. */
  phase=14;frame_count=target=0;mask=animation_state.magic_targets;
  if(animation_state.flags&128){sound(255);publish(party_page);return 0;}
 }
 if(!animation_state.hit){phase=0;return 1;}
 if(!frame_count){
  while(target<8&&!(mask&(128>>target)))target++;
  if(target>=((animation_state.flags&64)?8:4)||!ff3_action_oam_begin(animation_base,0,0))return 3;
  mask&=~(128>>target);
  for(i=0;i<8;i++){ok=0;while(!ok){while(STAT_REG&3);CRITICAL{if(!(STAT_REG&3)){OCPS_REG=24+i;old_palette[i]=OCPD_REG;ok=1;}}}}
  read_vram(0,0x84a0,packed+400,32);
  memcpy(text_staging,drain_tiles,32);ff3_text_copy(0,0x84a0,text_staging,32);
  memcpy(text_staging,drain_palette,8);ff3_text_palette_range(0,3,1,text_staging);
  sound(animation_state.sound);
 }
 if(frame_count<2){frame_count++;publish(party_page);return 0;}
 if(frame_count==33){
  memcpy(out,animation_base,160);publish(page);
  memcpy(text_staging,packed+400,32);ff3_text_copy(0,0x84a0,text_staging,32);
  memcpy(text_staging,old_palette,8);ff3_text_palette_range(0,3,1,text_staging);
  if(mask){frame_count=0;target++;return 0;}
  phase=0;return 1;
 }
 if(animation_state.flags&64)enemy_center(target,xy);
 else{xy[0]=party_state.x[target]+4;xy[1]=party_state.y[target]+8;}
 t=frame_count-2;dist=128-t*4;angle=0-t*4;
 for(i=0;i<8;i++,angle+=32){
  ff3_native_service();
  x=(int16_t)xy[0]+drain_component(angle+64,dist);
  y=(int16_t)xy[1]+drain_component(angle,dist);
  if(x<0||x>255||y<0||y>=144)continue;
  if(animation_state.flags&64){
   /* B4EC still clips in NES space. Project travel about the same V6
    * centre as the impact grid, retaining both full 8x8 patterns. */
   x=((x-xy[0])*5)>>3;x=xy[2]+(back?-8-x:x);
   y=xy[3]+(((y-xy[1])*3)>>2);
   x=x<0?0:x>152?152:x;y=y<0?0:y>96?96:y;
  }else{
   x=x<160?x>>1:x>232?152:x-80;if(back)x=152-x;
   y=y<44?y>>2:11+(((y-44)*7)>>3);
  }
  out[4*n]=16+y;out[4*n+1]=8+x;out[4*n+2]=74+((t>>1)&1);out[4*n+3]=back?35:3;n++;
 }
 if(!ff3_action_oam_finish(out,0,n,1))return 3;
 publish(page);frame_count++;return 0;
}
#endif
/* 33/BB68. Preserve 32 source cells in 16 pairs. Flash orientation
 * changes every four waits. Foreground flame owns the first 16 OBJs.
 * Full-height projection uses Y=0..127, including the original tail. */
static uint8_t flame(void){
 uint8_t i,j,mirror,*out,bolt=animation_state.spell==59;
#ifdef FF3_BLIZZARD
 uint8_t ice=animation_state.spell==58;
#endif
 party_work=2;
 if(!phase){
  mask=animation_state.hit;sound(255);
  if(!mask){publish(party_page);phase=4;goto pending_flame;}
  picture.enemy=0;bank=65;patterns=bolt?bolt_tiles:boss_flame;pool_bytes=bolt?sizeof(bolt_tiles):sizeof(boss_flame);
#ifdef FF3_BLIZZARD
  if(ice){patterns=ice_tiles;pool_bytes=sizeof(ice_tiles);}
#endif
  if(!borrow()){magic_error=1;goto bad_flame;}
  if(bolt&&retained+sizeof(bolt_oam)/4>40){magic_error=7;goto bad_flame;}
#ifdef FF3_BLIZZARD
  if(ice){
   if(retained+sizeof(ice_a)/4>40||retained+sizeof(ice_b)/4>40){magic_error=7;goto bad_flame;}
   for(i=0;i<144;i++)if(packed[i]+ice_lines[i]>10){magic_error=7;goto bad_flame;}
   memcpy(text_staging,ice_palette,8);
  }else
#endif
  {
   for(i=0;i<128;i++)if(packed[i]+(bolt?bolt_lines[i]:2)>10){magic_error=7;goto bad_flame;}
   memcpy(text_staging,bolt?bolt_palette:boss_palette,8);
  }
  ff3_text_palette_range(0,3,1,text_staging);
  if(!clear()){magic_error=2;goto bad_flame;}
  sound(animation_state.sound);frame_count=0;phase=12;
 }else if(frame_count<32){
  if(frame_count&3)publish(party_page);
  else{
   mirror=(party_state.battle_type==0x88)^!!(frame_count&4);
   prepared_page=party_page^1;out=prepared_page?party_oam1:party_oam0;
   memset(out,0,160);
#ifdef FF3_BLIZZARD
   if(ice){
    j=(frame_count&4)?sizeof(ice_b):sizeof(ice_a);
    memcpy(out,(frame_count&4)?ice_b:ice_a,j);
    if(party_state.battle_type==0x88)for(i=0;i<j;i+=4){out[i+1]=168-out[i+1];out[i+3]^=32;}
    out+=j;
   }else
#endif
   if(bolt){
    if(!(frame_count&4)){
     memcpy(out,bolt_oam,sizeof(bolt_oam));
     if(party_state.battle_type==0x88)for(i=0;i<sizeof(bolt_oam);i+=4){out[i+1]=168-out[i+1];out[i+3]^=32;}
     out+=sizeof(bolt_oam);
    }
   }else for(i=0;i<16;i++){
    j=i^mirror;out[0]=16+(i>>1)*16;
    /* BB94 spans both rows at source X 216/224 or 23/31.
     * Apply the same hardware offsets as ff3_party_oam_v6. */
    out[1]=(party_state.battle_type==0x88?15:144)+(i&1)*8;
    out[2]=boss_pair[j];out[3]=mirror?43:11;out+=4;
   }
   memcpy(out,base,retained*4);publish(prepared_page);
  }
  frame_count++;
 }else{
  if(!clear()){magic_error=2;goto bad_flame;}phase=3;
 }
 pending_flame:party_work=0;return 0;
 bad_flame:party_work=0;return 3;
}
#endif
void ff3_magic_reset(void) BANKED {phase=magic_error=magic_tall=magic_prepare_stage=magic_prepare_ahead=effect_keep_head=0;}
uint8_t ff3_magic_video(void) BANKED {const MagicAsset*asset;
#ifdef FF3_PAIRED
 if(animation_video_owner==34||animation_video_owner==35)return ff3_ordinary_video(animation_video_owner,&phase);
#endif
#ifdef FF3_SCENE_LAYOUT
 if(animation_state.flags&128){
#ifdef FF3_WORLD
  /* BB38 tests $7E99, not the hit byte, before queuing the flash. */
  if(animation_state.magic==12&&animation_state.spell==67)return animation_state.targets?backdrop():1;
  /* 33/BB18 requests sound on success. The image belongs to B93A. */
  if(animation_state.magic==6&&(animation_state.spell==72||animation_state.spell==78)){
   if(animation_state.targets!=255)sound(animation_state.sound);
   return 1;
  }
#endif
  #ifdef FF3_PAIRED
  if(animation_state.magic==11&&(animation_state.spell==62||animation_state.spell==71||animation_state.spell==74))return backdrop();
  if(animation_state.spell==65||animation_state.spell==66){
   uint8_t beam=animation_state.spell==66,r;
   if(!animation_state.hit)return 1;
   if(phase==11)return backdrop();
   if(!phase){
    phase=16;frame_count=0;
    if(beam){sound(255);publish(party_page);return 0;}
   }
   if(!frame_count)sound(animation_state.sound);
   party_work=2;r=ff3_enemy_wave(frame_count++,beam);party_work=0;
   if(r==3){publish(party_page);return 0;}
   if(r==2){phase=0;return beam?backdrop():1;}
   if(!r){magic_error=12;return 3;}return 0;
  }
#endif
  if(animation_state.magic==11&&(animation_state.spell==77||animation_state.spell==68||animation_state.spell==69))return backdrop();
#ifdef FF3_BLIZZARD
#ifdef FF3_PAIRED
  if(animation_state.magic==3&&animation_state.spell==2){
   /* B9E6 shares B911 and the six falling objects. 2F/B15E skips
    * the party movement for enemy spells, even on a miss. */
   uint8_t ff3_landslide(uint8_t t) BANKED;
   uint8_t r;
   if(!phase){phase=15;frame_count=0;sound(255);publish(party_page);return 0;}
   if(!animation_state.hit){phase=0;publish(party_page);return 1;}
   party_work=2;r=ff3_landslide(frame_count++);party_work=0;
   if(r==2){phase=0;return 1;}if(!r){magic_error=11;return 3;}return 0;
  }
  if(animation_state.magic==2&&(animation_state.spell==7||animation_state.spell==61))
   return animation_state.flags&64?ff3_item_pose_video(1):party_quake();
#else
  if(animation_state.magic==2&&animation_state.spell==7)return party_quake();
#endif
  if(animation_state.magic==4&&animation_state.spell==9)return drain_cast();
  /* BB68 on an empty hit mask only sends FF and waits twice. Phase 4
   * must reach the common second wait. No VRAM or OAM was borrowed. */
  if(animation_state.magic==17&&animation_state.spell==58&&(!phase||phase==12))return flame();
#endif
  if(((animation_state.magic==16&&animation_state.spell==57)||(animation_state.magic==18&&animation_state.spell==59))&&(!phase||phase==12))return flame();
 }
#endif
 if(phase==6){uint8_t result=ff3_item_pose_video(1);if(result==1)phase=0;return result;}
#if defined(FF3_SCENE_LAYOUT) && defined(FF3_PAIRED)
 if(!(animation_state.flags&128)){
  /* B385 retains the acting character. B9E6 and the monster-facing
   * B994 also own the entire return sequence in the pose player. */
  if((animation_state.magic==1&&animation_state.spell==22)||
     (animation_state.magic==3&&animation_state.spell==2)||
     (animation_state.magic==2&&animation_state.spell==7&&(animation_state.flags&64)))
   return ff3_item_pose_video(1);
#ifdef FF3_BLIZZARD
  if((animation_state.magic==4&&animation_state.spell==9)||(animation_state.magic==2&&animation_state.spell==7)){
   uint8_t r;
   if(!phase){r=ff3_item_pose_video(0);if(r!=1)return r;}
   r=animation_state.magic==4?drain_cast():party_quake();
   if(r==1){phase=6;return 0;}return r;
  }
#endif
 }
#endif
 if(!phase){
  /* Item and enemy ordinary bodies share B68D, not the precast. */
#ifdef FF3_SCENE_LAYOUT
  if(animation_state.item&&(animation_state.flags&192)==64&&
     (
#ifdef FF3_PAIRED
      (animation_state.magic==14&&animation_state.spell==80)||(animation_state.magic==3&&animation_state.spell==87)||
#endif
      (animation_state.magic==2&&animation_state.spell==7)||(animation_state.magic==1&&animation_state.spell==22)))
   return ff3_item_pose_video(1);
  picture.enemy=!!(animation_state.flags&64);
  if(!(animation_state.flags&128)&&!animation_state.item&&animation_state.spell>=56)return 2;
#else
  picture.enemy=0;if((animation_state.flags&64)||(!(animation_state.flags&128)&&!animation_state.item))return 2;
#endif
  /* BC2B entries 7, 8 and 13 share B91A -> B937 -> B68D. 34/85A1
   * separately requests monster palette or form changes after impact. */
  if(animation_state.magic&&!(animation_state.magic==8&&animation_state.spell==46)&&
     !(animation_state.magic==13&&animation_state.spell==47)&&!(animation_state.magic==7&&animation_state.spell==8)&&
     !(animation_state.magic==5&&(animation_state.spell==4||animation_state.spell==25)))return 2;
  if(animation_state.spell>=88||(!picture.enemy&&(animation_state.hit&15))||effect_signed)return 2;
  if(!(animation_state.flags&128)){uint8_t result=ff3_item_pose_video(0);if(result!=1)return result;}
  mask=animation_state.hit;party_work=2;
  /* B922 plays the full Life sequence on a miss and omits the final
   * 16 bytes on success. Do not overwrite the result's combat mask. */
  if(animation_state.magic==5&&!mask)mask=animation_state.targets;
  /* An empty hit mask still has the original two waits and FF stop, but no
   * picture can reference the pool, so do not borrow display resources. */
  if(!mask){sound(255);memset(animation_source,240,160);publish(party_page);phase=4;goto pending;}
  asset=magic_assets+animation_state.spell;bank=asset->bank;assets=asset->data;patterns=asset->patterns;pool_bytes=asset->bytes;
  ff3_party_copy(bank,assets,palette,8);ff3_party_copy(bank,assets+8,&props,1);ff3_party_copy(bank,assets+9,&frame_count,1);last_code=255;
  /* B696..B6D1 loads/validates once; B6F5 only resets the target cursor. */
  if(!ff3_magic_begin(&sequence,animation_state.spell,animation_state.magic==5&&animation_state.hit?16:0)){magic_error=4;goto fault;}
  party_work=2;if(!borrow()){magic_error=1;goto fault;}
  picture.back=party_state.battle_type==0x88;picture.properties=props;picture.magic=animation_state.magic;target=0;held=0;
  sound(255);memcpy(text_staging,palette,8);ff3_text_palette_range(0,3,1,text_staging);if(!clear()){magic_error=2;goto fault;}phase=1;goto pending;
 }
 party_work=2;
#ifdef FF3_PAIRED
 /* B7A9: submit the checked shadow first. The held work and complete()
  * service the producer while VBlank owns the pending transfer. */
 if(phase!=2)
#endif
 ff3_native_service();
 if(phase==4){publish(party_page);phase=5;goto pending;}
 if(phase==5){phase=0;party_work=0;if(!(animation_state.flags&128)){phase=6;return 0;}return 1;}
 if(held){
  /* B7A9's remaining three waits publish the CURRENT shadow. Prepare one
   * future stage while waiting for each VBlank; never change its source OAM,
   * sound request or target. Commit only after all four original waits. */
  request(party_page);
  if(held==3){magic_prepare_ahead=1;if(!prepare_source()){magic_error=5;goto fault;}}
  else if(held==2){if(!project()){magic_error=7;goto fault;}}
  else if(!capacity()){magic_error=7;goto fault;}
  complete();held--;goto pending;
 }
#ifdef FF3_SCENE_LAYOUT
 if(phase==7){if(!shield()){magic_error=9;goto fault;}phase=8;goto pending;}
 if(phase==8||phase==9){publish(party_page);phase++;goto pending;}
 if(phase==10){
  uint8_t reflected=animation_state.rows[target];
  /* B678 compares a single FD24 bit. Reject bad slots before indexing
   * the destination's four party positions or eight monster centres. */
  if(!reflected||(reflected&(reflected-1))||(picture.enemy&&(reflected&15))){magic_error=10;goto fault;}
  for(target=0;!(reflected&(128>>target));target++);
  picture.enemy^=1;
  memcpy(text_staging,palette,8);ff3_text_palette_range(0,3,1,text_staging);
  goto hit;
 }
#endif
 if(phase==1){while(target<(picture.enemy?8:4)&&!(mask&(128>>target)))target++;
  /* B70B/B70E already committed the empty source picture. BB0F/BB12 has
   * the identical OAM and still requires its own publication/wait. */
  if(target==(picture.enemy?8:4)){publish(party_page);phase=3;goto pending;}
#ifdef FF3_SCENE_LAYOUT
  next_target=target+1;
  if(magic_reflect_mask&(128>>target)){
   memcpy(text_staging,reflect_palette,8);ff3_text_palette_range(0,3,1,text_staging);
   if(!clear()){magic_error=2;goto fault;}phase=7;goto pending;
  }
  hit:
  if(picture.enemy){uint8_t xy[4];enemy_center(target,xy);picture.x=xy[0];picture.y=xy[1];}
  else
#endif
  {picture.x=party_state.x[target];picture.y=party_state.y[target];}
  sequence.index=1;
  sound(animation_state.sound);phase=2;
 }
 if(phase==2){
  if(magic_prepare_stage!=4){magic_prepare_ahead=0;if(!prepare_source()||!project()||!capacity()){magic_error=7;goto fault;}}
  sequence=future_sequence;picture=future_picture;commit();
  if(!prepared_kind){
#ifdef FF3_SCENE_LAYOUT
   target=next_target;picture.enemy=!!(animation_state.flags&64);
#else
   target++;
#endif
   phase=1;goto pending;
  }
  held=3;goto pending;
 }
 if(phase==3){if(!release()){magic_error=8;goto fault;}phase=0;party_work=0;if(!(animation_state.flags&128)){phase=6;return 0;}return 1;}
 pending:party_work=0;return 0;
 fault:party_work=0;return 3;
}

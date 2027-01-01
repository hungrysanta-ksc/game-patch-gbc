#pragma bank 124
#include <string.h>
#include "battle-death-video.h"
#ifdef FF3_ROUTE
#include "battle-entry-tail.h"
extern Ff3EntryTail status_tail;
#endif
#include "battle-animation-video.h"
#include "battle-resident-bg.h"
#include "battle-effect-freeze.h"
#include "battle-live-command.h"
#include "battle-terrain.h"
#include "battle-workspace.h"
#include "battle-cell-pool.h"
#include "battle-live-stone.h"
#include "text-vblank.h"
#include "memory.h"
#include "platform.h"
#include "death-assets.h"
#define FF3_RESIDENT_EXPORT
#include "resident-bg-assets.h"
#include "hit-assets.h"
uint8_t resident_dead,death_video_error;
volatile uint8_t death_video_picture;
volatile uint16_t death_prepare_max,death_preparations;
volatile uint32_t death_prepare_ticks;
static uint8_t active;
#ifdef FF3_WORLD
#include "rising-plane.h"
#include "tower-planes.h"
uint8_t ff3_reserve_lines(uint8_t base) BANKED;
extern volatile uint8_t reserve_next,reserve_active;
extern uint8_t reserve_frame;
extern volatile uint16_t scene_formation;
#endif
/* After command/status commit, before another animation owner. Persistent
 * removed mask is in battle DATA; settled residual OAM is WRAM6[0,128).
 * Both COW pools live above immutable patterns AND both terrain pages. */
#define cell ((uint8_t*)0xd600)
#define erase ((uint8_t*)0xd628)
#define glyph ((uint8_t*)0xd630)
#define residual ((uint8_t*)0xd740)
#define flash_oam ((uint8_t*)0xd780)
#define previous_x ((uint8_t*)0xd7c0)
#define death ((Ff3Death*)0xd800)
#define map battle_workspace.map
extern uint8_t __at(0xd6a0) animation_base[160];
extern uint8_t __at(0xdc00) party_oam0[160];
extern uint8_t __at(0xdd00) party_oam1[160];
extern volatile uint8_t party_page,party_pending,party_work,native_request,native_argument;
extern uint8_t next_page;
void ff3_native_service(void) NONBANKED;
#ifdef FF3_PAIRED
void ff3_effect_wait(void) NONBANKED;
uint16_t ff3_cell_pool_tail(void) BANKED;
void ff3_wipe_batch(uint16_t tail,uint8_t page,uint8_t y,uint8_t end) NONBANKED;
#endif
void ff3_party_copy(uint8_t bank,const void*src,void*dst,uint16_t n) NONBANKED;
void ff3_resident_fix(void) NONBANKED;
#ifdef FF3_PAIRED
#define wipe_directory ((uint8_t*)0xd7af)
#define use_directory (*(uint8_t*)0xd69f)
void ff3_pool_directory(uint8_t*dir) BANKED;
void ff3_cell_source_local(uint8_t id,uint8_t*out,const uint8_t*dir);
#endif
static uint8_t pattern(const ResidentBgAsset*a,uint8_t id){uint8_t kind;
 if(!id)return 0;
#ifdef FF3_PAIRED
 (void)a;ff3_cell_source_local(id,glyph,use_directory?wipe_directory:0);
#else
 ff3_party_copy(a->bank,a->patterns+(uint16_t)id*16,glyph,16);
#endif
 kind=ff3_cell_mask_local(glyph,erase);if(!kind)return id;if(kind==1)return 0;
 id=ff3_cell_pool_tile_local(glyph);if(cell_pool_error)death_video_error=1;return id;
}
#if defined(FF3_PAIRED) && defined(__SDCC)
/* Single-owner BB94. DE is the selected stamp column and BC the
 * edge table. The second owner is absent, so D618..19 can hold the
 * live (or preview) cursor pointer. B caches the aligned source row,
 * DE its eight masks. Only rows with ink have valid coordinates.
 * D602..03 are the consumed directory key, now removed/surviving ink. */
static void single_edge(const uint8_t*stamps,const uint8_t*edges) NONBANKED __naked {
 stamps;edges;
 __asm
 push bc
 push de
 xor a
 ld (#0xd602),a
 ld (#0xd603),a
 ld bc,#0xff07
93801$:
 ld h,#0xd6
 ld a,c
 add a,#8
 ld l,a
 ld a,(hl)
 or a
 jr z,93803$
 ld l,c
 ld a,(hl)
 and #0xf8
 cp b
 jr z,93802$
 ld b,a
 sub #48
 rrca
 rrca
 rrca
 ld hl,#0xd618
 add a,(hl)
 ld e,a
 inc hl
 ld a,(hl)
 adc a,#0
 ld d,a
 ld a,(de)
 ld l,a
 ld h,#0
 ld d,h
 ld e,l
 add hl,hl
 add hl,hl
 add hl,de
 add hl,hl
 add hl,hl
 ld d,h
 ld e,l
 ldhl sp,#0
 ld a,(hl+)
 ld h,(hl)
 ld l,a
 add hl,de
 ld l,(hl)
 ld h,#0
 add hl,hl
 add hl,hl
 add hl,hl
 ld d,h
 ld e,l
 ldhl sp,#2
 ld a,(hl+)
 ld h,(hl)
 ld l,a
 add hl,de
 ld d,h
 ld e,l
93802$:
 ld h,#0xd6
 ld l,c
 ld a,(hl)
 and #7
 ld l,a
 ld h,#0
 add hl,de
 ld a,(hl)
 cpl
 ld h,#0xd6
 push af
 ld a,c
 add a,#8
 ld l,a
 pop af
 and (hl)
 push af
 xor (hl)
 ld l,#3
 or (hl)
 ld (hl-),a
 pop af
 push af
 or (hl)
 ld (hl),a
 pop af
93803$:
 push af
 ld a,c
 add a,#33
 ld l,a
 pop af
 ld (hl),a
 inc c
 ld a,c
 cp #15
 jp nz,93801$
 add sp,#4
 ret
 __endasm;
}
#endif
/* Like the existing terrain stamp kernel: stay in fixed ROM while selecting
 * the immutable lookup bank once, rather than switching for every byte. */
static void mask_cell(const Ff3Death*d,uint8_t mask,const DeathAsset*a) NONBANKED {uint8_t saved=CURRENT_BANK,p,k,owner,y,bits,j;uint16_t at;
#ifdef FF3_PAIRED
 /* Resolve the shared stamp set before switching away from bank 124. */
 const DeathStamp*set=death_stamp_pages+a->stamp;
 const uint8_t*stamps=set->stamps;uint8_t bank=set->bank;
 uint8_t second=scene_formation==348?64:(resident_profile&1)?255:0;
#else
 const uint8_t*stamps=a->stamps;uint8_t bank=a->stamp_bank;
 uint8_t second=a->second_mask;
#endif
#ifdef FF3_PAIRED
 const uint8_t*edges=death_edge_pages[bank==255?4:bank-17];
#endif
#ifdef FF3_PAIRED
 /* Single-owner cells dominate. BB94 moves one source band at a time.
  * Reuse its stamp until the source band changes, even across blank rows.
  * A zero-ink row has no valid source coordinate. */
 owner=cell[6];
 if(!cell[23]){
  if(resident_dead&owner){memcpy(erase,cell+15,8);return;}
  if(d&&(mask&owner)){
   stamps+=cell[0]+((owner&second)?640u:0u);
   SWITCH_ROM(bank);
#ifdef __SDCC
   *(const uint8_t**)(cell+24)=d->x;
   single_edge(stamps,edges);
#else
   uint8_t last=255,r;const uint8_t*edge=edges;
   cell[2]=cell[3]=0;
   for(y=0;y<8;y++){
    bits=cell[15+y];
    if(bits){
     j=cell[7+y];r=(j-48)>>3;
     if(last!=r){last=r;edge=edges+8u*stamps[20u*d->x[r]];}
     bits&=~edge[j&7];
    }
    erase[y]=bits;cell[2]|=bits;cell[3]|=cell[15+y]^bits;
   }
#endif
   SWITCH_ROM(saved);return;
  }
 }
#endif
 memset(erase,0,8);SWITCH_ROM(bank);
 for(p=0;p<2;p++){k=6+p*17;owner=cell[k];if(!owner||!((resident_dead|(d?mask:0))&owner))continue;
  for(y=0;y<8;y++){bits=cell[k+9+y];if(!bits)continue;
   if(resident_dead&owner)erase[y]|=bits;
   else {j=cell[k+1+y];
#ifdef FF3_PAIRED
    at=(uint16_t)d->x[(j-48)>>3]*20+cell[0]+((owner&second)?640u:0u);
    erase[y]|=bits&~edges[(uint16_t)stamps[at]*8+(j&7)];
#else
    at=((uint16_t)d->x[(j-48)>>3]*8+(j&7))*20+cell[0]+((owner&second)?5120u:0u);erase[y]|=bits&~stamps[at];
#endif
   }
  }
 }SWITCH_ROM(saved);
}
/* Paired profiles interleave the original and back attack in the low bit.
 * Edge pages are shared by all stamp sets in the same bank. */
#ifdef FF3_PAIRED
#define DEATH_BACK (resident_profile&1)
#else
#define DEATH_BACK (death_assets[resident_profile-4].back)
#endif
#ifdef FF3_PAIRED
/* BG-only wipes have at most 156 spans at D860. The released
 * D8FC..D94F tail holds one private copy of BB94 until BCB1's
 * second publication. Never alias the live cursor or D950 DMA. */
#define preview ((Ff3Death*)0xd8fc)
typedef char PreviewFits[(sizeof(Ff3Death)<=0x54)?1:-1];
#define wipe_phase (*(uint8_t*)0xd7a5)
#define changed() (((uint8_t*)0xd780)[death->frame])
void ff3_wipe_intervals(uint8_t bank,const uint8_t*bounds,uint8_t slots,uint8_t back) BANKED;
uint8_t ff3_wipe_page(uint8_t bank,const uint8_t*cells,uint8_t count,uint8_t mask,uint8_t page,uint8_t frame) BANKED;
#else
static uint8_t changed(void){const DeathAsset*a=death_assets+resident_profile-4;uint8_t slot,row,dirty=0,cursor,old,lo,hi;
 /* BB0A includes empty slots in the death mask. They have no stencil.
  * Keep the caller mask intact for credit, but only inspect visible owners. */
 for(slot=0;slot<8;slot++)if((a->present&animation_state.mask&~resident_dead)&(128>>slot)){
  ff3_native_service();
  ff3_party_copy(a->bank,a->bounds+(uint16_t)slot*26,cell,26);
  for(row=0;row<13;row++){lo=cell[row*2];hi=cell[row*2+1];if(lo==255)continue;cursor=death->x[row];old=previous_x[row];
   if(!death->frame){if(DEATH_BACK?lo<=cursor+3:hi+3>=cursor)dirty=1;}
   else if(cursor!=old){if(DEATH_BACK?(old<=hi&&cursor+3>=lo):(old>=lo&&cursor<=hi+3))dirty=1;}
  }
 }memcpy(previous_x,death->x,13);return dirty;
}
#endif
static uint8_t next_cell(uint8_t bank,const uint8_t*p,uint8_t i,uint8_t count,uint8_t mask) NONBANKED {uint8_t saved=CURRENT_BANK;
#ifdef FF3_PAIRED
 p+=(uint16_t)i*4;SWITCH_ROM(bank);while(i<count&&!(p[1]&mask)){i++;p+=4;}
#else
 p+=(uint16_t)i*40;SWITCH_ROM(bank);while(i<count&&!((p[6]|p[23])&mask)){i++;p+=40;}
#endif
 SWITCH_ROM(saved);return i;
}
/* Resolve pointers in bank 124. After the mask lookup the row ID
 * directly addresses bank 163, so return to 124 only after both reads. */
static void read_cell(const DeathAsset*a,uint8_t i) NONBANKED {
#ifdef FF3_PAIRED
 /* Expand only a selected cell into the original D600 workspace. Keep
  * both slot masks together so the base tile is masked exactly once. */
 uint16_t key;uint8_t page,bank=a->bank,saved=CURRENT_BANK;
 const uint8_t*src=a->cells+(uint16_t)i*4;
 SWITCH_ROM(bank);memcpy(cell,src,4);SWITCH_ROM(saved);
 key=cell[2]|((uint16_t)cell[3]<<8);
 cell[6]=cell[1];
 /* Packed spatial indices are below 220. Resolve both coordinates
  * together, avoiding separate software divide and remainder calls. */
 {uint8_t x=cell[0],y=0;while(x>=20){x-=20;y++;}cell[0]=x;cell[1]=y;}
 if(key<12288u||key>=16384u){
  if(key>=16384u)key-=4096u;
  page=key>>8;cell[23]=0;
  /* Read the row ID into the last two bytes of the destination it
   * describes. The following dots already occupy their final bytes.
   * BB13 needs the source rows only during the actual wipe. */
  bank=death_mask_banks[page];src=death_masks[page]+(key&255u)*10u;
  SWITCH_ROM(bank);memcpy(cell+13,src,10);
  if(!(resident_dead&cell[6])){
   key=cell[13]|((uint16_t)cell[14]<<8);
   SWITCH_ROM(163);memcpy(cell+7,death_rows+key*8u,8);
  }
  SWITCH_ROM(saved);
 }else if(key<12768u)ff3_party_copy(68,death_duals+(key-12288u)*34u,cell+6,34);
 else if(key<13248u)ff3_party_copy(158,death_duals_extra+(key-12768u)*34u,cell+6,34);
 else ff3_party_copy(156,death_duals_tail+(key-13248u)*34u,cell+6,34);
#else
 ff3_party_copy(a->bank,a->cells+(uint16_t)i*40,cell,40);
#endif
}

#ifdef FF3_PAIRED
/* D800..D853 is the live shift register. D860..D93B borrows the
 * released effect workspace until the next owner, below D950 DMA. */
#define spans ((uint8_t*)0xd860)
void ff3_death_bands(uint8_t stamp,uint8_t back) BANKED;
uint8_t ff3_death_span(const uint8_t*c) BANKED;
void ff3_death_clear(uint8_t bank,const uint8_t*entry,uint8_t n) BANKED;
/* Only a sole BG owner is guaranteed to cover all the ink in the
 * original pattern. Bypass CHR entirely for the two trivial masks.
 * Mixed ownership always goes through the two-plane compositor. */
#ifdef __SDCC
/* Only the single-owner BG path has already classified every ink
 * bit in single_edge. Apply the eight masks without a second scan
 * for removed/surviving ink. Both source planes are still copied. */
static void apply_edge(void) NONBANKED __naked {
 __asm
 ld hl,#0xd630
 ld de,#0xd628
 ld b,#8
94301$:
 ld a,(de)
 inc de
 cpl
 ld c,a
 and (hl)
 ld (hl+),a
 ld a,c
 and (hl)
 ld (hl+),a
 dec b
 jr nz,94301$
 ret
 __endasm;
}
#endif
static uint8_t edge_pattern(uint8_t tile) NONBANKED {
 if(!cell[23]){
  if(!cell[2])return tile;
  if(!cell[3])return 0;
#ifdef __SDCC
  if(!tile)return 0;
  ff3_cell_source_local(tile,glyph,wipe_directory);
  apply_edge();
  tile=ff3_cell_pool_tile_local(glyph);
  if(cell_pool_error)death_video_error=1;
  return tile;
#endif
 }
 return pattern(FF3_CURRENT_BG,tile);
}
uint8_t ff3_wipe_edge(uint8_t i,uint8_t tile,uint8_t clear) BANKED {
 const DeathAsset*a=death_assets+resident_profile-4;
 if(clear){
  uint8_t k;
  ff3_party_copy(a->bank,a->cells+4u*i,&k,1);
  {uint8_t y=0;while(k>=20){k-=20;y++;}cell[0]=k;cell[1]=y;tile=0;}
 }else{
  read_cell(a,i);mask_cell(death->wait==1?preview:death,animation_state.mask,a);
  tile=edge_pattern(tile);
 }
 map[32u*cell[1]+cell[0]]=tile;
 return cell[1];
}
void ff3_wipe_seed(uint8_t finish) BANKED;
void ff3_wipe_base(uint8_t flash,uint8_t wiping) BANKED;
#define seed_row (*(uint8_t*)0xd7a6)
/* D7A7 becomes live_head only in schedule(), after both seeds. */
#define seed_cell (*(uint8_t*)0xd7a7)
/* Only one owned cell per intact hold. Finish the suffix before the
 * first full map uses the span directory or repurposes D740 for OBJ. */
static void seed_spans(uint8_t finish){
 const DeathAsset*a=death_assets+resident_profile-4;
 uint8_t i=seed_cell;
 while((i=next_cell(a->bank,a->cells,i,a->count,animation_state.mask&~resident_dead))<a->count){
  read_cell(a,i);spans[i]=ff3_death_span(cell);i++;
  if(!finish)break;
  ff3_native_service();
 }
 seed_cell=i;
}
static void prepare_wipe(void){
 const DeathAsset*a=death_assets+resident_profile-4;
 wipe_phase=0;ff3_pool_directory(wipe_directory);
 ff3_wipe_intervals(a->bank,a->cells+4u*a->count,a->present&animation_state.mask&~resident_dead,DEATH_BACK);
 memset(spans,255,a->count);
 if(scene_formation==348)return; /* independent lower projection */
 /* A BG-only first edge fits the same private cursor as later edges.
  * Reserve the tail only after excluding every other user. Phase 4
  * still needs a full seed and normal OAM/terrain publication. */
 if(a->count<=156&&!stone_live&&!FF3_CURRENT_BG->count&&!changed()&&
    !FF3_DIVIDES(scene_formation)&&!animation_video_probe){seed_row=0;wipe_phase=4;}
 ff3_death_bands(a->stamp,DEATH_BACK);
 seed_cell=0;
 if(!wipe_phase)seed_spans(1);
}
#endif
uint8_t ff3_enemy_build(uint8_t page,uint8_t flash,const Ff3Death*d,uint8_t mask) BANKED {
 const DeathAsset*a;const ResidentBgAsset*b;const HitFlashAsset*h;uint8_t i,j,bits,id,n=0,affected;uint16_t at,address,begin=ff3_clock_now(),elapsed;
 uint8_t pool,half,summon_flash=flash&128;flash&=127;
 if(resident_profile<4||resident_profile>=DEATH_PROFILES+4||page>1||flash>8||resident_scroll||effect_signed){death_video_error=2;return 0;}
 a=death_assets+resident_profile-4;
#ifdef FF3_PAIRED
 /* A247 has already selected this view including any B93A replacement.
  * Terrain follows its entire CHR extent (including blank tiles).
  * Derive the two equal COW pages without another per-view field. */
 b=FF3_CURRENT_BG;h=FF3_CURRENT_HIT;
 pool=(b->bytes>>4)+32;
 half=(256u-pool)>>1;
#else
 pool=a->pool;half=a->half;
 b=resident_bg_assets+resident_profile;h=hit_flash_assets+resident_profile;
#endif
 affected=resident_dead|(d?mask:0);
 /* Original dead_mask also contains absent slots. Count only owners with
  * actual cell dots, without altering the source death/removal mask. */
 i=affected&a->present;
 if(!ff3_cell_pool_begin(pool+page*half,half,stone_live||(i&(i-1))!=0)){death_video_error=1;return 0;}
 memset(residual,0,64);
 /* Reuse the spatial base in bulk. Visit only cells owned by removed or
  * wiping slots; unrelated actors need no glyph or mask work. */
#ifdef FF3_PAIRED
 use_directory=d!=0;
 if(d&&!flash&&a->count<=156&&!stone_live&&!b->count&&scene_formation!=348){
  if(wipe_phase&&wipe_phase!=4){
   if(!ff3_wipe_page(a->bank,a->cells,a->count,mask,page,d->frame)){death_video_error=1;return 0;}
   goto prepared;
  }
  if(wipe_phase!=4)wipe_phase=1;
 }
 ff3_wipe_base(flash,use_directory);
#endif
 if(flash){
#ifndef FF3_PAIRED
  for(at=0;at<704;at+=176){ff3_party_copy(h->bank,h->maps+(uint16_t)(flash-1)*704+at,map+at,176);ff3_native_service();}
#endif
#ifdef FF3_PAIRED
   ff3_pool_objects(flash-1,residual);
#else
   ff3_party_copy(h->bank,h->objects+(uint16_t)(flash-1)*64,residual,64);
#endif
 }else{
#ifndef FF3_PAIRED
  for(i=0;i<11;i++){ff3_party_copy(b->bank,b->maps+(uint16_t)i*56,map+(uint16_t)i*32,32);ff3_party_copy(b->bank,b->maps+616+(uint16_t)i*56,map+352+(uint16_t)i*32,32);ff3_native_service();}
#endif
  if(b->count>8){death_video_error=4;return 0;}ff3_party_copy(b->bank,b->objects,cell,(uint16_t)b->count*5);
  for(i=0;i<b->count;i++){j=i*5;if(cell[j+1]||cell[j]>=160)continue;residual[n*4]=cell[j+2]+16;residual[n*4+1]=cell[j]+8;residual[n*4+2]=cell[j+3];residual[n*4+3]=cell[j+4];n++;}
 }
 for(i=next_cell(a->bank,a->cells,0,a->count,affected);i<a->count;i=next_cell(a->bank,a->cells,i+1,a->count,affected)){
#ifdef FF3_PAIRED
  if(d&&spans[i]!=255){
   uint8_t start=spans[i]&31;
   if(!(i&7))ff3_native_service();
   if(d->frame<start)continue;
   if(spans[i]<224&&d->frame>=start+(spans[i]>>5)){
    ff3_death_clear(a->bank,a->cells+(uint16_t)i*4,n);continue;
   }
  }
#endif
  read_cell(a,i);mask_cell(d,mask,a);bits=0;for(j=0;j<8;j++)bits|=erase[j];
  /* Several enemies can precede the moving edge. A cell with no erase
   * bits still spent scan time and must yield to the audio producer. */
  if(!bits){ff3_native_service();continue;}at=(uint16_t)cell[1]*32+cell[0];map[at]=pattern(b,map[at]);
  for(j=0;j<(flash?16:n);j++)if(residual[j*4]==32+cell[1]*8&&residual[j*4+1]==8+cell[0]*8){id=pattern(b,residual[j*4+2]);if(id)residual[j*4+2]=id;else residual[j*4]=0;break;}
  if(death_video_error)return 0;ff3_native_service();
 }
 /* B050 borrows the hit stencil, not the menu's BG palette 3. */
 if(summon_flash){
  for(at=352;at<704;at++){if(!(at&63))ff3_native_service();if(map[at]==11)map[at]=12;}
 }
 if(!ff3_live_stone_map(map,residual,page)){death_video_error=8;return 0;}
#ifdef FF3_PAIRED
 /* BB13 seeds the inactive page before BCB1. No stone or residual
  * readers remain. Hold the staging tail and both 11-row planes
  * together until the final attribute write. */
 if(d&&wipe_phase==1){
  uint16_t tail=ff3_cell_pool_tail();
  if(cell_pool_error){death_video_error=1;return 0;}
  ff3_wipe_batch(tail,page,0,22);ff3_native_service();
  goto prepared;
 }
#endif
 if(!ff3_cell_pool_finish()){death_video_error=1;return 0;}address=page?0x9c40:0x9840;
 for(at=0;at<704;at+=176){memcpy(text_staging,map+at,176);ff3_text_copy(at>=352,address+at%352,text_staging,176);ff3_native_service();}
 if(!flash&&!d){if(n>8){death_video_error=4;return 0;}if(!ff3_wram_copy(6,(uint16_t)page*64,residual,64,1)){death_video_error=5;return 0;}}
#ifdef FF3_PAIRED
 prepared:
#endif
 elapsed=ff3_clock_now()-begin;death_prepare_ticks+=elapsed;if(elapsed>death_prepare_max)death_prepare_max=elapsed;
#ifdef FF3_PAIRED
 if(!d||wipe_phase!=3)
#endif
  death_preparations++;
 return 1;
}
void ff3_enemy_saved(uint8_t page,uint8_t*out) BANKED {if(!ff3_wram_copy(6,(uint16_t)page*64,out,64,0))death_video_error=5;}
void ff3_death_video_reset(void) BANKED {
#ifdef FF3_WORLD
 reserve_frame=reserve_next=reserve_active=0;
#endif
 active=resident_dead=death_video_error=0;death_video_picture=255;death_prepare_max=death_preparations=0;death_prepare_ticks=0;ff3_cell_pool_reset();}
/* Bit 1 requests work behind the current shadow. Only bit 0 is an
 * OAM page and only that bit crosses the interrupt boundary. */
static void publish(uint8_t page){next_page=page&1;party_pending=1;
#ifdef FF3_PAIRED
 if(page&2){
  if(seed_cell<death_assets[resident_profile-4].count)seed_spans(0);
  else if(seed_row<11)ff3_wipe_seed(0);
 }
 ff3_effect_wait();
#else
 while(party_pending){ff3_native_service();__asm halt __endasm;}
#endif
 animation_video_frames++;if(animation_video_probe)animation_video_gate=1;}
#ifdef FF3_WORLD
/* B93A/B96F builds one new plane. A pair of small HBlank tables in
 * the idle death workspace projects B9A7's two 55-line repeats.
 * $D600..D683 and $D800..D8DF have no outstanding consumer here. */
static uint8_t appear(void){
 uint8_t v,base,page,*out;
 base=resident_page<<3;
 party_work=3;ff3_native_service();
 if(!reserve_frame){
  if(effect_signed||!command_phase||resident_scroll||active)goto fault;
  v=ff3_live_reinforce();if(!v)goto fault;
#ifdef TOWER_PAIR
  /* B93A publishes the type before B96F regenerates the plane. Keep
   * this spatial view even after BB0A has cleared the type for a wipe.
   * Only type 0 can call, so at most one of the two can be replaced. */
  if((resident_profile==TOWER_PAIR||resident_profile==TOWER_PAIR+1)&&(v&192)){
   resident_profile=(v==128?TOWER_UPPER:TOWER_LOWER)+(resident_profile-TOWER_PAIR);
#ifdef FF3_PAIRED
   ff3_pool_select(resident_profile);
#endif
   resident_effect_clone_valid=0;
  }
#endif
  resident_dead&=~v;effect_freeze_cache_valid=0;
  if(!ff3_enemy_build(resident_page^1,0,0,0))goto fault;
  while(native_request){ff3_native_service();__asm halt __endasm;}
  native_argument=7;native_request=7;
 }
 if(reserve_frame==77){
  reserve_next=0;page=party_page^1;out=page?party_oam1:party_oam0;
  memcpy(out,animation_base,160);memcpy(out+128,residual,32);
  resident_page^=1;ff3_live_stone_objects(out,1);ff3_terrain_prepare(resident_page);
  publish(page);ff3_resident_retain();reserve_frame=0;party_work=0;return 1;
 }
 v=ff3_reserve_lines(base);
 reserve_next=v;reserve_frame++;publish(party_page);party_work=0;return 0;
 fault:death_video_error=9;party_work=0;return 3;
}
#endif
#ifdef RISING_PLANE
#ifdef FF3_PAIRED
void ff3_final_video(void) BANKED;
#endif
uint8_t ff3_resident_fall(uint8_t chunk,uint8_t picture) BANKED;
/* BB5E -> BEA4. The boss is credited once before the prefix wait.
 * BEC9 shifts the same CHR as entry, in ascending address order. */
static uint8_t disappear(void){
 uint8_t page=party_page;
 party_work=3;ff3_native_service();
 if(!active){
  if(effect_signed||!command_phase||!ff3_live_command_remove(animation_state.mask,1))goto fault;
  active=1;effect_freeze_cache_valid=0;death_video_picture=254;
  page^=1;memcpy(page?party_oam1:party_oam0,animation_base,160);
 }
#ifdef FF3_PAIRED
 else if(scene_formation==376){
  /* BEB7 jumps to BF93 instead of running the ordinary CHR shifts. */
  ff3_final_video();resident_dead|=animation_state.mask;active=0;
  ff3_resident_fix();party_work=0;return 1;
 }
#endif
 else if((death_video_picture&7)==7&&active-1==ff3_boss_chunks(status_tail.graphic)){
  resident_dead|=animation_state.mask;active=0;
  /* BEA4 publishes only BG/CHR. Unlike the ordinary wipe below it
   * never stores a survivor OAM page in WRAM6. Invalidate both cache
   * tags so victory cannot pick up a previous encounter's objects. */
  ff3_resident_fix();party_work=0;return 1;
 }else{
  /* 36 blocks exceed one byte of shifts. Keep the prefix (1) and
   * the active block (2..37) separately from the modulo-256 picture. */
  death_video_picture=active==1?0:death_video_picture+1;
  if(!(death_video_picture&7)){
   active++;
   while(native_request){ff3_native_service();__asm halt __endasm;}
   native_argument=60;native_request=7;
  }
  if(!ff3_resident_fall(active-2,death_video_picture))goto fault;
  if(!(death_video_picture&7))ff3_terrain_prepare(resident_page);
 }
 publish(page);party_work=0;return 0;
 fault:death_video_error=9;party_work=0;return 3;
}
#endif
uint8_t ff3_death_video(uint8_t owner) BANKED {uint8_t page,bg,*out;
#ifdef FF3_WORLD
 if(owner==12)return appear();
#endif
 if(owner!=10&&owner!=13)return 2;if(death_video_error)return 3;
#ifdef RISING_PLANE
 {extern volatile uint16_t scene_formation;
  if(FF3_RISING_BATTLE(scene_formation)&&owner==10&&animation_state.layout==9&&(status_tail.flags&64))return disappear();}
#endif
 if(!active){
  /* The entry tail selects the boss renderer with bit 6, not the
   * layout number. Ordinary large enemies use the same BAA2 wipe. */
#ifdef FF3_ROUTE
  if(animation_state.layout==9&&(status_tail.flags&64))return 2;
#else
  if(animation_state.layout==9)return 2;
#endif
  if(effect_signed||(!command_phase&&turn_phase!=6)||resident_profile<4||resident_profile>=DEATH_PROFILES+4)return 2;
  if(!ff3_live_command_remove(animation_state.mask,owner==10)){death_video_error=6;return 3;}
  memset(death,0,sizeof(*death));death->back=DEATH_BACK;
  if(!ff3_death_start(death)){death_video_error=7;return 3;}memcpy(previous_x,death->x,13);active=1;effect_freeze_cache_valid=0;
  while(native_request){ff3_native_service();__asm halt __endasm;}native_argument=0x31;native_request=7;
#ifdef FF3_PAIRED
  party_work=3;ff3_native_service();prepare_wipe();
#endif
 }
 party_work=2;
 if(death->done){resident_dead|=animation_state.mask;
  /* The last original picture already erased every selected dot. Keep its
   * map and COW pool as the canonical survivor surface, like BCCC/BB44. */
  out=party_page?party_oam1:party_oam0;memset(residual,0,64);memcpy(residual,out+128,32);
  if(!ff3_wram_copy(6,(uint16_t)resident_page*64,residual,64,1)){death_video_error=5;goto fault;}
  active=0;ff3_resident_retain();party_work=0;return 1;
 }
#ifdef FF3_PAIRED
 /* Only the incremental BG-only owner has disjoint pools and a
  * free span tail. Keep both page selectors and OAM on the current
  * picture until its second VBlank. No speculative ack on probes. */
 if(death->wait==1&&wipe_phase&&death->frame<36&&
    ((uint8_t*)0xd780)[death->frame+1]&&!animation_video_probe){
  uint8_t ok;
  next_page=party_page;party_pending=1;
  memcpy(preview,death,sizeof(*death));
  ok=ff3_death_ack(preview,preview->ticket);
  /* BB94 advances the inactive edge during the second BCB1 wait.
   * Keep the long reserve for directory setup. Incremental pages
   * yield at every cell and replenish while the transfer is pending. */
  party_work=wipe_phase==2?1:3;ff3_native_service();
  if(wipe_phase==4)seed_spans(1);
  if(ok)ok=ff3_enemy_build(resident_page^1,0,preview,animation_state.mask);
  party_work=2;ff3_effect_wait();animation_video_frames++;
  if(!ok){if(!death_video_error)death_video_error=7;goto fault;}
  memcpy(death,preview,sizeof(*death));
  if(wipe_phase==3){
   /* The DMA tail already switched LCDC on a distinct VBlank. Only
    * the first publication is consumed. Keep the second wait intact. */
   wipe_phase=2;animation_video_frames++;
   if(!ff3_death_ack(death,death->ticket)){death_video_error=7;goto fault;}
  }else active=2;
  party_work=0;return 0;
 }
#endif
 if(death->wait==2&&changed()){
  bg=resident_page^1;
#ifdef FF3_PAIRED
  /* A completed preview already owns the other map. Publish with
   * the normal OAM reserve; only a synchronous build needs four ticks. */
  if(active==2)active=1;
  else
#endif
  {
#ifdef FF3_ROUTE
   party_work=3;ff3_native_service();
#endif
   if(!ff3_enemy_build(bg,0,death,animation_state.mask))goto fault;
  }
  resident_page=bg;
#ifdef FF3_PAIRED
  /* BB31 removed the digits on the first changed page. Phase 2
   * guarantees a BG-only edge, no residual objects and no stone.
   * Keep its settled shadow. BCB1 still publishes OAM twice and
   * switches the independent map selector only on a completed build. */
  if(wipe_phase==2)page=party_page;
  else
#endif
  {
   page=party_page^1;out=page?party_oam1:party_oam0;
   memcpy(out,animation_base,160);memset(out,0,32);memcpy(out+128,residual,32);
   ff3_live_stone_objects(out,1);
  }
  ff3_terrain_prepare(bg);death_video_picture=death->frame;publish(page);
 }else {death_video_picture=death->frame;
  /* BB31 removes temporary numeral objects even before the stencil reaches
   * an enemy. Reusing the unchanged BG must not reuse those old objects. */
  if(!death->frame&&death->wait==2){page=party_page^1;out=page?party_oam1:party_oam0;memcpy(out,animation_base,160);publish(page);}
  else {
#ifdef FF3_PAIRED
   if(wipe_phase==4)publish(party_page|2);
   else
#endif
   publish(party_page);
  }
 }
 if(!ff3_death_ack(death,death->ticket)){death_video_error=7;goto fault;}party_work=0;return 0;
 fault:party_work=0;return 3;
}

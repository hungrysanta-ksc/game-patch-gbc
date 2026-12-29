/* 2F/BEB7 -> BF93 -> 7EF5 -> 10/8A85. The three flashes are
 * PPUMASK grayscale. The last phase erases sixteen bitplane lanes
 * independently while the raster split pushes the Cloud down. */
#pragma bank 157
#ifdef FF3_PAIRED
#include <gb/cgb.h>
#include <string.h>
#include "audio-engine.h"
#include "battle-animation-video.h"
#include "battle-death-video.h"
#include "battle-resident-bg.h"
#include "battle-workspace.h"
#include "memory.h"
#include "text-vblank.h"
#include "final-cloud.h"

extern volatile uint8_t native_argument,native_request,quake_scroll,death_video_picture;
volatile uint8_t final_drop;
void ff3_native_service(void) NONBANKED;

/* D200..D4BF is the completed enemy map's scratch. Do not retain any
 * pointers into it after the BB44 party restoration. */
#define wipe_frame (*(volatile uint16_t*)0xd200)
#define fractions ((uint8_t*)0xd210)
#define tiles ((uint8_t*)0xd220)
#define changes ((uint8_t*)0xd240)
#define original ((uint16_t*)0xd300)
#define gray ((uint16_t*)0xd380)
#define shades ((uint8_t*)0xd400)

static void tick(void){
 uint16_t before=sys_time;
 do{ff3_native_service();if(sys_time==before){__asm halt __endasm;}}while(sys_time==before);
 animation_video_frames++;
}
static void sound(uint8_t op,uint8_t arg){
 while(native_request){ff3_native_service();__asm halt __endasm;}
 native_argument=arg;native_request=op;
}
static void prepare(void){
 uint8_t i;uint16_t address=resident_page?0x9800:0x9c00;
 /* B17F blanks the command pane. Top and footer stay stationary on
  * the visible page, while the alternate page has empty wrap rows. */
 memset(text_staging,0,160);
 ff3_text_copy(0,(address^0x400)+416,text_staging,160);
 memset(text_staging,8,160);
 ff3_text_copy(1,(address^0x400)+416,text_staging,160);
 for(i=0;i<7;i++)tick();
 sound(6,0); /* $7F42 = $0C: stop with fade. */
 ff3_pool_map(battle_workspace.map,0);
 for(i=0;i<4;i++){
  memcpy(text_staging,battle_workspace.map+(uint16_t)i*176,176);
  ff3_text_copy(i>>1,address+64+(i&1)*176,text_staging,176);ff3_native_service();
 }
 for(i=0;i<2;i++){
  memset(text_staging,i?8:0,192);
  ff3_text_copy(i,address,text_staging,64);
  ff3_text_copy(i,address+640,text_staging,192);
  ff3_text_copy(i,address+832,text_staging,192);ff3_native_service();
 }
}
static void colors(void){
 uint8_t j,i,v;uint16_t color;
 /* Snapshot actual current job palettes as well as the two Cloud
  * palettes. Color indices are only reconstructed for the NES mask. */
 for(i=0;i<128;i++){
  do{
   while(STAT_REG&3);
   CRITICAL{
    v=STAT_REG&3;
    if(!v){
     if(i<64){BCPS_REG=i;((uint8_t*)original)[i]=BCPD_REG;}
     else{OCPS_REG=i-64;((uint8_t*)original)[i]=OCPD_REG;}
    }
   }
  }while(v);
  if(!(i&7))ff3_native_service();
 }
 for(i=0;i<64;i++){
  color=original[i];for(j=0;j<64;j++)if(cloud_colors[j]==color)break;
  if(j==64)j=15;
  shades[i]=j;gray[i]=cloud_colors[j&48];
  if(!(i&3))ff3_native_service();
 }
}
/* At double speed the next mode 2 protects 160 T-cycles even on
 * the last dot of HBlank. Including the OBJ selector, four stores
 * fit before mode 3. Recheck STAT before the other half and allow
 * the timer IRQ between batches. */
static void show(const uint16_t *data) __naked {data;__asm
 push bc
 ; SM83 sdcccall(1) passes the color pointer in DE.
 ld h,d
 ld l,e
 ld b,#0x80
93700$:
 di
 ldh a,(_STAT_REG)
 and #2
 jr nz,93703$
 ld a,b
 bit 6,b
 jr nz,93701$
 ldh (_BCPS_REG),a
 .rept 4
 ld a,(hl+)
 ldh (_BCPD_REG),a
 .endm
 jr 93702$
93701$:
 and #0xbf
 ldh (_OCPS_REG),a
 .rept 4
 ld a,(hl+)
 ldh (_OCPD_REG),a
 .endm
93702$:
 ei
 ld a,b
 add #4
 ld b,a
 jr nz,93700$
 pop bc
 ret
93703$:
 ei
 nop
 jr 93700$
 __endasm;
}
static void flash(uint8_t hold){
 uint8_t i;
 sound(7,67);
 for(i=0;i<16;i++){tick();show(i&1?original:gray);}
 while(hold--)tick();
}
/* Queue a lane only when its address changes. The NES repeats a
 * zero store until that lane's fractional counter carries. All other
 * pixels of both intersected GBC cells survive the masked operation. */
static uint8_t advance(const uint8_t *plane,uint8_t first){
 uint8_t i,n=0,j,sel,id,v;uint16_t addr;const uint8_t *r;
 for(i=0;i<16;i++){
  v=first?0:fractions[i]+cloud_speed[i];fractions[i]=v;
  if((!first&&v>=cloud_speed[i])||!tiles[i])continue;
  r=plane+((uint16_t)--tiles[i]<<4);sel=r[8+(i&7)];
  if(sel==255)continue;
  for(j=0;j<2;j++){
   id=r[(sel>>4)+j];if(!id)continue;
   addr=0x8000u+((uint16_t)id<<4)+(sel&15)+(i>>3);
   changes[n++]=addr;changes[n++]=addr>>8;changes[n++]=r[4+j];
  }
 }
 return n;
}
/* D240..D29F, at most two cells per changed lane. Never leave VBK
 * selected across the timer ISR or write while VRAM is locked. */
static void commit(uint8_t size) __naked {size;__asm
 or a
 ret z
 push bc
 ld b,a
 ld hl,#0xd240
93704$:
 ld a,(hl+)
 ld e,a
 ld a,(hl+)
 ld d,a
 ld a,(hl+)
 ld c,a
93705$:
 di
 ldh a,(_STAT_REG)
 and #2
 jr nz,93706$
 ld a,#1
 ldh (_VBK_REG),a
 ld a,(de)
 and c
 ld (de),a
 xor a
 ldh (_VBK_REG),a
 ei
 dec b
 dec b
 dec b
 jr nz,93704$
 pop bc
 ret
93706$:
 ei
 nop
 jr 93705$
 __endasm;
}
void ff3_final_video(void) BANKED {
 uint8_t i,k,n,left=0,slow=255;uint16_t f;
 const uint8_t *plane=resident_profile&1?cloud_plane1:cloud_plane0;
 prepare();colors();
 while(native_request||ff3_state.ram[2])tick();
 /* B116 publishes the refreshed palette and four party poses before
  * the first flash. The field status bytes have their own 8315 owner. */
 for(i=0;i<5;i++)tick();
 death_video_picture=252;
 flash(60);flash(10);flash(120);
 sound(7,14);memset(fractions,0,16);memset(tiles,144,16);
 for(i=0;i<16;i++)if(cloud_speed[i]<slow){slow=cloud_speed[i];left=i;}
 /* Arm the raster chain once. The audio producer can return after
  * LY 10. Rearming that edge in the loop would cancel the pending
  * footer split at LY 104 and expose a stale command pane. */
 wipe_frame=0;tick();death_video_picture=251;LYC_REG=10;
 for(f=1;tiles[left];f++){
  n=advance(plane,f==1);tick();
  /* 8AE9 advances the split by one NES line each 16 waits.
   * The enemy band uses V6's 7/8 projection. */
  final_drop=0-((3+(f>>4))*7>>3);
  quake_scroll=cloud_wave[(f-1)&7];
  commit(n);wipe_frame=f;
 }
 tick();final_drop=quake_scroll=0;LYC_REG=11;SCY_REG=0;
 LCDC_REG=(LCDC_REG&0xf7)|(resident_page?8:0);
 death_video_picture=250;
 /* BFB8 calls FA87 on all 32 NES colors once per eight waits. */
 for(i=0;i<80;i++){
  if(!(i&7)){
   for(k=0;k<64;k++){
    n=shades[k];if(n!=15){n=n<16?15:n-16;shades[k]=n;original[k]=cloud_colors[n];}
    if(!(k&15))ff3_native_service();
   }
   show(original);
  }
  if(i<79)tick();
 }
}
#endif

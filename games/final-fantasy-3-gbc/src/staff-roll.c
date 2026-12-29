/* 3B/B5E4 -> 1F/B5B6. DD never returns. The suspended map workspace
 * is now the credits owner's through B9EF. No party or save mutations. */
#pragma bank 145
#include <gb/cgb.h>
#include <string.h>
#include "exploration.h"
#include "text-vblank.h"
#include "staff-roll.h"

void ff3_native_service(void) NONBANKED;
void ff3_event_audio(uint8_t arg) BANKED;
void ff3_party_copy(uint8_t bank,const void *src,void *dst,uint16_t n) NONBANKED;
void ff3_end_picture(void) BANKED;
extern uint8_t ff3_game_state[1024];

#define PLANE ((uint8_t *)0xd000)
#define LETTERS ((uint8_t *)0xd200)
#define SHADOW ((uint8_t *)0xd400)
#define CLOUD_Y ((uint8_t *)0xd4a0)
#define NOW (*(volatile uint16_t *)0xd4b0)
#define MARK (*(volatile uint8_t *)0xd7e0)
#define PART (*(volatile uint8_t *)0xd7e1)
#define FRAME (*(volatile uint16_t *)0xd7e2)
#define PAGE (*(volatile uint8_t *)0xd7e4)
#define AGE (*(volatile uint16_t *)0xd7e5)
#define OBJECTS (*(uint8_t *)0xd7e7)
#define PAINT (*(uint8_t *)0xd7e8)

static void tick(void){
 ff3_native_service();
 while(sys_time==NOW){ff3_native_service();__asm halt __endasm;}
 NOW=sys_time;FRAME++;AGE++;
}
static void hold(uint16_t n){while(n--)tick();}
static void phase(uint8_t n){FRAME=AGE=0;PART=n;}
static void select_card(uint8_t n){AGE=0;PAGE=n;}

static void clear_screen(void){
 uint8_t i,b;
 ff3_field_flush();ff3_text_drain();field.render_busy=1;
 /* Map 253 can leave one split armed on each OAM page. DD now
  * owns both pages permanently. Disarm them before taking STAT. */
 *(volatile uint8_t*)0xcf60=0;*(volatile uint8_t*)0xcf61=0;
 ff3_scene_lcd_stop();
 DISPLAY_OFF;HIDE_WIN;_shadow_OAM_base=0;SCX_REG=SCY_REG=0;
 for(b=0;b<2;b++){
  VBK_REG=b;
  memset((void*)0x8000,0,16);
  for(i=0;i<8;i++){
   memset((void*)(0x9800u+((uint16_t)i<<8)),0,256);
   ff3_native_service();
  }
 }
 VBK_REG=0;
 memset(shadow_OAM,0,160);memset(field_oam,0,160);
 _shadow_OAM_base=0xc0;
}
static void off_copy(uint16_t v,const uint8_t *src,uint16_t len){
 uint8_t n;
 while(len){
  n=len>128?128:len;
  ff3_party_copy(148,src,(void*)v,n);
  len-=n;src+=n;v+=n;ff3_native_service();
 }
}
static void upload(uint16_t v,const uint8_t *src,uint8_t n){
 memcpy(text_staging,src,n);ff3_text_copy(0,v,text_staging,n);
}
static void colors(uint8_t bg,uint8_t first,uint8_t n,const uint8_t *src){
 memcpy(text_staging,src,n*8);ff3_text_palette_range(bg,first,n,text_staging);
}
static void picture(uint8_t x){
 uint8_t page=(_shadow_OAM_base==0xc0)?0xdc:0xc0;
 uint8_t *o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;
 memcpy(o,SHADOW,OBJECTS);memset(o+OBJECTS,0,160-OBJECTS);
 ff3_field_publish(page,x,0);ff3_field_flush();tick();
}
static void object(uint8_t y,uint8_t tile,uint8_t palette,uint8_t x){
 uint8_t *a=SHADOW+OBJECTS;
 *a++=y+16;*a++=x+8;*a++=tile;*a=palette;OBJECTS+=4;
}
static uint8_t x5(uint8_t x){return (uint16_t)x*5>>3;}
static void group(uint8_t id,uint8_t x,uint8_t y,uint8_t gray){
 const uint8_t *p=roll_metas+roll_offset[id];
 uint8_t n=*p++,u;
 while(n--){
  u=x+p[3];if(u>=160&&u<224)u-=160;
  object(y+p[0],p[1],p[2]+gray,u);p+=4;
 }
}
static void scene_palette(uint8_t i){
 const uint8_t *v=roll_intro+((uint16_t)i<<6);
 colors(1,0,4,v);colors(0,0,4,v+32);
 if(i<4){
  v=roll_gray+((uint16_t)i<<6);
  colors(1,4,4,v);colors(0,4,4,v+32);
 }
}
static void opening(void){
 uint8_t i,j,t,k,r,gray=0,kind=0,cloud=226,x=246,y=88,active=0;
 uint16_t f;
 clear_screen();
 off_copy(0x8010,roll_landscape,sizeof(roll_landscape));
 VBK_REG=1;off_copy(0x8000,roll_clouds,sizeof(roll_clouds));
 /* Two nametables use the same cells. The second page selects grayscale
  * for B6D1 via palette number instead of rewriting every color each tick. */
 for(i=0;i<18;i++){
  const uint8_t *a=roll_attrs+(uint16_t)i*32;
  memcpy((void*)(0x9800u+32*i),a,32);
  for(j=0;j<20;j++)((uint8_t*)(0x9c00u+32*i))[j]=a[j]+4;
  ff3_native_service();
 }
 VBK_REG=0;memcpy((void*)0x9c00,roll_terrain,576);
 memset(text_staging,0,64);
 set_bkg_palette(0,4,(palette_color_t*)roll_intro);
 set_sprite_palette(0,4,(palette_color_t*)(roll_intro+32));
 set_bkg_palette(4,4,(palette_color_t*)roll_gray);
 set_sprite_palette(4,4,(palette_color_t*)(roll_gray+32));
 ff3_event_audio(127);LCDC_REG=0x97;NOW=sys_time;
 /* B5D6 expands the middle band for 112 waits. Reveal the two
  * projected rows from the interior outwards, retaining every tile. */
 for(i=0;i<112;i++){
  if((i%12)<2&&i<108){
   r=(i&1)?9+i/12:8-i/12;
   upload(0x9800u+32*r,roll_terrain+32*r,32);
  }
  tick();
 }
 CLOUD_Y[0]=48;CLOUD_Y[1]=64;CLOUD_Y[2]=80;CLOUD_Y[3]=104;
 for(f=0;f<3072;f++){
  t=f;k=f>>8;OBJECTS=0;r=0;
  if(k==2)r=t&3;
  if(k==3&&t==128)scene_palette(1);
  if(k==3&&t==192)scene_palette(2);
  if(k==4&&t==128)scene_palette(3);
  if(k==3&&t<40)kind=2+(t>>3);
  else if(k>=3)kind=7+((t>>2)&1);
  if(k==3&&t>=40)active=1;
  if(active&&k<5)gray^=4;else gray=0;
  if(gray!=((LCDC_REG&8)>>1))field.render_busy=2;
  else field.render_busy=1;
  if(kind)group(kind,24,22,8+gray);
  if(k==6||k==7){
   if(k==7&&!t){ff3_event_audio(255);ff3_event_audio(59);} /* B6FA, B701 */
   if(t&1)x--;if(!(t&7))y--;
   group(9+((t>>3)&1),x5(x),(uint16_t)y*3/5,8+gray);
  }
  for(i=0;i<4;i++){
   const uint8_t *p=roll_cloud+i*4;
   group(p[3],x5(cloud+p[0]),CLOUD_Y[i],8+gray);
  }
  picture(r);if((t&7)==7)cloud--;
 }
 field.render_busy=1;
 for(i=0;i<32;i++){
  if(!(i&7)){scene_palette(4+(i>>3));colors(0,0,2,roll_remain);}
  OBJECTS=0;group(7+((i>>2)&1),24,22,8);picture(0);
 }
 for(i=0;i<60;i++){
  if(!(i&3)){
   const uint8_t *v=roll_spark+((i&4)?16:0);
   for(j=0;j<4;j++)memcpy(text_staging+16*j,v,16);
   ff3_text_palette_range(1,0,4,text_staging);
   ff3_text_palette_range(0,0,4,text_staging);
  }
  OBJECTS=0;picture(0);
 }
 hold(30);
}

static void set_card(void){
 uint8_t p=PAGE,i,x,y,n,l;
 const uint8_t *r;
 memset(LETTERS,0,448);
 if(p>=31){
  i=p-31;
  memcpy(LETTERS+9*32+8,roll_names+3*i,3);
  l=ff3_game_state[257+(uint16_t)i*64]+1;
  memcpy(LETTERS+11*32+8,roll_numeral,2);
  LETTERS[11*32+10]=roll_numeral[2+l/10];LETTERS[11*32+11]=roll_numeral[2+l%10];
 }else if(p==30){
  for(i=0;i<3;i++)memcpy(LETTERS+(6+i)*32+5,roll_emblem+i*10,10);
 }else{
  r=roll_runs+((const uint16_t*)roll_page)[p];
  while((y=*r++)!=255){
   x=*r++ +1;n=*r++;
   memcpy(LETTERS+32*y+x,r,n);r+=n;
  }
 }
}
static void draw_card(void){
 uint8_t i;
 set_card();
 for(i=0;i<14;i++){upload(0x9840u+32*i,LETTERS+32*i,32);tick();}
}
/* A10A and A0E6 choose one of five distinct FA87 levels, holding
 * the black entries and the original two-frame mask cadence. */
static void shade(uint8_t n,uint8_t which){
 const uint8_t *p=roll_credit+((uint16_t)(n+(PAGE==30?5:0))<<6);
 colors(1,0,1,p);
 if(!which)colors(0,0,4,p+32);
}
static void fade_in(uint8_t bg){
 uint8_t i;
 for(i=0;i<14;i++){
  if(i>=9)shade(13-i,bg);
  hold(8);
 }
}
static void fade_out(uint8_t bg){
 uint8_t i;
 for(i=0;i<5;i++){
  hold(8);if(i<4)shade(i+1,bg);hold(8);
 }
}
static void load_pose(uint8_t id,uint8_t guest){
 const uint8_t *v;
 uint8_t i;
 PAINT=guest?roll_guests[id]:id;
 colors(0,0,4,roll_credit+32);
 if(guest){
  ff3_party_copy(148,roll_guest+(uint16_t)id*96,text_staging,96);
  ff3_text_copy(1,0x8000,text_staging,96);
  if(id==4){
   ff3_party_copy(148,roll_guest+768,text_staging,96);ff3_text_copy(1,0x8060,text_staging,96);
  }
  return;
 }
 v=roll_jobs+(uint16_t)id*320;
 for(i=0;i<5;i++){
  ff3_party_copy(148,v,text_staging,64);
  ff3_text_copy(1,0x8000u+64*i,text_staging,64);
  v+=64;ff3_native_service();
 }
 colors(0,3,1,roll_paints+8*id);
}
static void part(uint8_t x,uint8_t y,uint8_t t,uint8_t pal,uint8_t mirror){
 if(mirror){x=152-x;pal^=32;}
 object(y,t,pal|8,x);
}
static void pose(uint8_t x,uint8_t frame,uint8_t mirror,uint8_t guest){
 uint8_t i;
 const uint8_t *p=roll_bodies+frame*6;
 for(i=0;i<6;i++)
  part(x+roll_coord[i],56+roll_coord[i+6],guest?i+frame*6:p[i],roll_actors[PAINT],mirror);
}
static void swing(uint8_t x,uint8_t raised,uint8_t mirror){
 uint8_t i;
 const uint8_t *p=roll_weapon+(raised?0:16);
 for(i=0;i<4;i++){
  part(x+p[3],56+p[0],16+(p[1]&3),3|((p[2]&64)>>1),mirror);p+=4;
 }
}
static void line_up(uint8_t p){
 select_card(p);OBJECTS=0;
 if(p>0&&p<9){
  load_pose(p-1,1);
  if(p==5){pose(84,0,0,1);pose(84,0,1,1);pose(100,1,0,1);pose(100,1,1,1);}
  else pose(72,0,0,1);
 }
 picture(0);
 draw_card();fade_in(0);hold(130);fade_out(0);
}
static void twins(uint8_t is_staff,uint8_t x,uint8_t f){
 OBJECTS=0;
 pose(x,f,0,0);if(is_staff)pose(x,f,1,0);
}
static void action_card(uint8_t p,uint8_t id){
 uint8_t i,y,x,frame=1,is_staff=p<30,h;
 select_card(p);load_pose(id,0);
 /* BDBB moves in 2-pixel increments from 240 to 192, or to 120
  * for the player's own card. Keep the 24/60 source iterations. */
 for(i=0;i<(is_staff?24:60);i++){
  x=is_staff?192-i*2:x5(240-i*2)-3;
  twins(is_staff,x,frame);picture(0);frame=(i>>2)&1;
 }
 x=is_staff?144:72;
 if(is_staff){
  memset(PLANE,0,448);
  for(y=0;y<14;y+=4)upload(0x9840u+32*y,PLANE+32*y,y==12?64:128);
  colors(1,0,1,roll_credit);set_card();
 }else colors(1,0,1,roll_credit+256);
 /* BB15 transfers two 14-byte columns every fourth wait. Stage
  * a matching row block per VBlank to avoid strided LCD writes. */
 for(i=0;i<(is_staff?33:65);i++){
  if(is_staff){
   h=i>>2;
   if(!(i&3))for(y=0;y<14;y++){
    uint16_t l=(uint16_t)y*32;
    PLANE[l+1+h]=LETTERS[l+1+h];PLANE[l+18-h]=LETTERS[l+18-h];
   }
   y=(i&3)*4;
   upload(0x9840u+32*y,PLANE+32*y,y==12?64:128);
  }
  twins(is_staff,x,frame);
  swing(x,i&4,0);if(is_staff)swing(x,i&4,1);
  picture(0);frame=2+((i>>2)&1);
 }
 /* BB15 finishes on tick 32, the first transfer for columns 9/10.
  * Drain their other three row blocks before BD9D takes ownership. */
 if(is_staff)for(y=4;y<14;y+=4)upload(0x9840u+32*y,PLANE+32*y,y==12?64:128);
 twins(is_staff,x,1);picture(0);
 if(!is_staff){draw_card();fade_in(1);hold(130);}
 frame=1;
 for(i=0;i<128;i++){
  twins(is_staff,x,frame);picture(0);frame=4+((i>>4)&1);
 }
 if(is_staff){hold(60);fade_out(0);}
 else{
  fade_out(1);
  for(i=0;i<60;i++){
   twins(0,x5(120-i*2)-3,(i>>2)&1);picture(0);
  }
 }
 OBJECTS=0;picture(0);
}
static void cards(void){
 uint8_t i;
 clear_screen();off_copy(0x8000,roll_font,sizeof(roll_font));
 memset(text_staging,0,64);set_bkg_palette(0,4,(palette_color_t*)text_staging);
 set_sprite_palette(0,4,(palette_color_t*)text_staging);
 LCDC_REG=0x93;NOW=sys_time;
 line_up(0);
 for(i=0;i<4;i++)action_card(31+i,ff3_game_state[256+(uint16_t)i*64]);
 for(i=1;i<=9;i++)line_up(i);
 for(i=0;i<20;i++)action_card(i+10,roll_staff[i]);
}
/* The End is a 10x3 CHR emblem, not retyped English. B9E6
 * reuses the polar starfield forever, with sprite priority behind ink. */
static void last_page(void){
 uint8_t i,j;
 clear_screen();
 select_card(30);set_card();
 for(j=0;j<2;j++){
  VBK_REG=j;
  for(i=0;i<64;i++){
   uint8_t *dot=(uint8_t*)(0x8800u+((uint16_t)i<<4));
   memset(dot,0,16);dot[(i>>3)*2+1]=0x80>>(i&7);
   if(!(i&15))ff3_native_service();
  }
  off_copy(0x8010,roll_stars,sizeof(roll_stars));
  off_copy(0x8050,roll_logo,sizeof(roll_logo));
  if(j)for(i=0;i<4;i++){memset((void*)(0x9c00u+256*i),8,256);ff3_native_service();}
 }
 VBK_REG=0;
 memcpy((void*)0x9840,LETTERS,448);
 memcpy((void*)0x9c40,LETTERS,448);
 memset(text_staging,0,64);set_bkg_palette(0,4,(palette_color_t*)text_staging);
 set_sprite_palette(0,4,(palette_color_t*)text_staging);
 LCDC_REG=0x93;NOW=sys_time;
 fade_in(0);hold(500);
 colors(1,0,1,roll_night);
 memcpy((void*)0xd7a0,roll_emblem,30);
 memcpy((void*)0xd650,roll_birth,sizeof(roll_birth));
 *(uint8_t*)0xd790=63;*(uint8_t*)0xd791=0;
 field.render_busy=2;phase(4);
 for(;;){ff3_end_picture();FRAME++;AGE++;}
}
void ff3_staff_roll(void) BANKED {
 PAGE=255;phase(1);MARK=0xdd;
 opening();phase(2);cards();phase(3);last_page();
}

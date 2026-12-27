/* E9D3 separates facilities from ordinary conditional dialogue.
 * AF68/B220 select the merchant's list. Read the immutable rows in
 * place; the only mutable store remains $601C and $60C0..60FF. */
#pragma bank 32
#include <gb/cgb.h>
#include <string.h>
#include "platform.h"
#include "exploration.h"
#include "story-field.h"
#include "scene-loop.h"
#include "npc-dialogue.h"
#include "text-vblank.h"
#include "town.h"
extern uint8_t ff3_game_state[1024];
void ff3_native_service(void) NONBANKED;
static uint8_t merchant;
uint8_t shop_count,shop_type;
uint8_t ff3_merchant(uint8_t id) BANKED {
 uint8_t i;
 for(i=0;i<sizeof(shops)/sizeof(shops[0]);i++)if(!field.world&&shops[i][0]==field.map&&shops[i][1]==id){
  merchant=i;shop_type=shops[i][2];shop_count=shops[i][3];return 1;
 }
 return 0;
}
uint8_t ff3_stock(uint8_t n) BANKED {return n<shop_count?shops[merchant][4+n]:0;}
static uint32_t multiply(uint32_t n,uint8_t q){
 uint32_t v=0;
 while(q){if(q&1)v+=n;q>>=1;n<<=1;}
 return v;
}
/* B281 stores a 24-bit product; the two high bytes are the discount.
 * B248 halves the whole sale, not each unit individually. */
uint32_t ff3_quote(uint8_t item,uint8_t count,uint8_t selling) BANKED {
 uint32_t n=multiply(prices[item],count);
 if(selling)return n>>1;
 if(count>1)n-=(multiply(n,count==4?26:51)>>8)&65535u;
 return n;
}
uint32_t ff3_purse(void) BANKED {
 uint8_t *p=ff3_game_state+28;
 return p[0]|((uint16_t)p[1]<<8)|((uint32_t)p[2]<<16);
}
uint8_t ff3_trade(uint8_t selling,uint8_t index,uint8_t n) BANKED {
 uint8_t *bag=ff3_game_state+192,*gil=ff3_game_state+28,id,i,empty=32;
 uint32_t total=ff3_purse(),price;
 if(selling){
  if(index>=32)return 13;
  id=bag[index];
  if(!id||(id>=154&&id<164)||id==246||id==247)return 13;
  if(n)n=bag[32+index];else n=1;
  if(!n||bag[32+index]<n)return 13;
  total+=ff3_quote(id,n,1);
  if(total>=0x980000UL)total=9999999UL;
  bag[32+index]-=n;if(!bag[32+index])bag[index]=0;
 }else{
  id=ff3_stock(index);if(!id||(n!=1&&n!=4&&n!=10))return 11;
  price=ff3_quote(id,n,0);
  if(total<price)return 16;
  for(i=0;i<32;i++){if(bag[i]==id)break;if(!bag[i]&&empty==32)empty=i;}
  if(i==32)i=empty;
  if(i==32||bag[32+i]>99-n)return 15;
  bag[i]=id;bag[32+i]+=n;total-=price;
 }
 gil[0]=total;gil[1]=total>>8;gil[2]=total>>16;return 12;
}

static void motion(uint8_t op){
 uint8_t *a=object_part1+16*(op>>4),d=op&15,i=0,t;
 /* AB71 / AC25 / AC68 block the interpreter, not the music clock. */
 if(d<12)a[5]--;
 ff3_field_flush();
 for(;;){
  field.frame++;
  if(d<12){
   uint8_t x=a[6]+(d==10?255:1);
   a[6]=x&15;if(x==255)a[4]--;else if(x==16)a[4]++;
   a[7]=15^jump[i<24?i:47-i];
  }else{
   if(d==14){i+=field.frame&1;if(i>=50)break;
    a[6]=dance_x[i];a[7]=dance_y[i];t=dance_dir[i]*2;
   }else{if((field.frame&7)==7)i++;if(i>=8)break;t=spin[i&3];}
   a[14]=0x1a+t*8;a[15]=0xb4;
  }
  ff3_native_service();ff3_field_render(0);ff3_field_flush();
  if(d<12&&++i==48)break;
 }
 if(d<12){a[5]++;a[2]=a[4];}
 if(d!=15)a[6]=a[7]=0;
 field.render_dirty=1;
}
static void darken(uint8_t restore){
 /* D3AF runs sound between palette steps. The GBC transfer
  * itself consumes one VBlank, so wait for three before queuing it. */
 uint8_t i=restore?FADE_OUT:0,end=restore?FADE_END:FADE_OUT;
 uint16_t tick=sys_time;
 while(i<end){
  memcpy(text_staging,inn_palette+(uint16_t)i*32,32);
  while((uint16_t)(sys_time-tick)<3){ff3_native_service();__asm halt __endasm;}
  ff3_text_palette_range(1,0,4,text_staging);tick=sys_time;i++;
 }
 if(restore){
  memcpy(text_staging,map_workspace.palette,32);
  ff3_text_palette_range(1,0,4,text_staging);
 }
}
uint8_t ff3_town_command(uint8_t op) BANKED {
 uint8_t i,*a;
 if(op<192&&((op&15)==10||(op&15)==11||(op&15)>=14)){motion(op);return 1;}
 if(op>=192&&op<200){ff3_story_player(op);return 1;}
 if(op==204||op==205){
  /* A183 toggles only the guest. No guest follows the opening party. */
  return 1;
 }
 if(op==210||op==211){darken(op==211);return 1;}
 if(op==223){
  for(i=0;i<4;i++){a=ff3_game_state+256+64u*i;if(!(a[12]|a[13]))a[12]=1;}
  return 1;
 }
 if(op==239){
  FF3Asset sel,gfx;uint8_t graphic;
  /* EF 0D borrows slots 4..10. Ur has two more active objects than
   * the cave spring. Hide the previous OAM before replacing their tiles. */
  ff3_field_flush();HIDE_SPRITES;ff3_fire_warp();HIDE_SPRITES;
  if(!ff3_asset_open(FF3_NPC_SELECTION,0,&sel)){field.error=7;return 1;}
  for(i=4;i<11;i++){
   graphic=object_part1[i*16+10];if(!graphic)continue;
   if(!ff3_asset_read(&sel,graphic,&graphic,1)||!ff3_asset_open(FF3_NPC_GRAPHICS,graphic,&gfx)||
      !ff3_asset_read(&gfx,0,text_staging,256)){field.error=7;return 1;}
   ff3_text_copy(1,0x8000u+((uint16_t)i<<8),text_staging,256);
  }
  ff3_field_render(0);ff3_field_flush();SHOW_SPRITES;return 1;
 }
 return 0;
}

uint8_t ff3_town_accept(uint8_t op) BANKED {
 if(op<192)return (op&0xf0)<192;
 switch(op){
 case 192:case 193:case 194:case 197:case 199:case 204:case 205:
 case 208:case 210:case 211:case 212:case 213:case 214:case 215:case 223:
 case 226:case 231:case 232:case 239:case 240:case 241:case 242:
 case 246:case 248:case 252:case 255:return 1;
 default:return 0;
 }
}

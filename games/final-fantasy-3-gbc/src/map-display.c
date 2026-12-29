#pragma bank 11
#include <gb/cgb.h>
#include <string.h>
#include <stddef.h>
#include "map-display.h"
#ifdef FF3_PAIRED
#include "exploration.h"
#include "text-vblank.h"
#include "platform.h"
#define FF3_ENTERPRISE_TILES
#include "boulder-data.h"
void ff3_enterprise_frame(uint8_t pose,uint8_t copy) BANKED;
/* D77D / D789 -> D799. Each VBlank publishes the previous OAM
 * with the current four CHR tiles. D81E rewrites the same tiles
 * for eight ticks. On GBC only a change needs another transfer.
 * D710 carries a rejected landing straight back to D6BE. */
void ff3_enterprise(uint8_t mode) BANKED {
 uint8_t t,i,last=255,index,pose=255;
 /* Modes 4..6 use the same D73E, but D6A7 and D710 skip the
  * Enterprise-only D77D/D789 CHR transform and move the full 17px. */
 uint8_t nautilus=mode&4;
 mode&=3;
 ff3_field_flush();ff3_text_drain();field.render_busy=1;
 field.render_dirty=1;field.vehicle=nautilus?6:4;
 if(mode!=1){
  for(t=95;t<(nautilus?112:104);){
   ff3_enterprise_frame(pose,0);pose=128+t-95;
   if(!(field.frame&1))t++;
  }
 }
 if(mode!=2&&!nautilus){
  for(i=0;i<128;i++){
   t=mode?i:127-i;
   index=t?1+(t>>3):0;
   if(last!=index)memcpy(text_staging+176,ship_tiles+((uint16_t)index<<6),64);
   ff3_enterprise_frame(pose,last!=index);last=index;pose=t;
  }
 }
 if(mode){
  /* A denied D710 branches to D6BE with the counter at 112. */
  for(t=nautilus?(mode==2?112:111):104;t>=95;){
   ff3_enterprise_frame(pose,0);pose=128+t-95;
   if(!(field.frame&1))t--;
  }
 }
 field.direction=nautilus&&!mode?1:2;field.render_busy=0;
 field.deadline=ff3_clock_now()+FF3_LOGIC_STEP;field.fraction=0;
}
#endif
FF3MapWorkspace __at(0xd000) map_workspace;
typedef char workspace_contract[(sizeof(FF3MapWorkspace)==2031&&offsetof(FF3MapWorkspace,collision)==0x687&&offsetof(FF3MapWorkspace,properties)==0x787)?1:-1];
#define map_tiles map_workspace.tiles
#define map_properties map_workspace.properties
#define map_collision map_workspace.collision
#define metas map_workspace.metas
#define attributes map_workspace.attributes
#define row map_workspace.row
#define attr_row map_workspace.attr_row
#define tile map_workspace.tile
#define palette map_workspace.palette
static uint8_t load(uint8_t kind,uint16_t id,void *out,uint16_t bytes){FF3Asset a;return ff3_asset_open(kind,id,&a)&&a.length==bytes&&ff3_asset_read(&a,0,out,bytes);}
uint8_t ff3_map_display(uint8_t world,uint8_t id,uint8_t x,uint8_t y) BANKED {
 FF3Asset gfx,font;uint16_t property=id+(world?256u:0u),selection=id+(world>=2?256u:0u),t,address,index;
 uint8_t select[2],set,cx,cy,m,q;
 if(x>44||y>46){asset_error=4;return 0;}
 /* Asset load currently uses a dark screen. IRQ/audio scheduling must be
  * integrated before this is promoted to the game's transition renderer. */
 DISPLAY_OFF;
 if(!load(FF3_PROPERTIES,property,map_properties,16)||!load(FF3_SELECTION,selection,select,2))return 0;
 set=map_properties[0]>>5;
 if(!load(FF3_LAYOUT,select[0],map_tiles,1024)||!load(FF3_METAS,set,metas,512)||!load(FF3_ATTRIBUTES,set,attributes,128)||!load(FF3_COLLISION,set,map_collision,256)||!load(FF3_PALETTE,property,palette,32)||!ff3_asset_open(FF3_GRAPHICS,select[1],&gfx)||!ff3_asset_open(FF3_FONT,0,&font))return 0;
 if(gfx.length!=1792||font.length!=2304){asset_error=5;return 0;}
 VBK_REG=0;
 for(t=0;t<256;t++){
  if(!ff3_asset_read(t<112?&gfx:&font,(t<112?t:t-112)*16,tile,16))return 0;
  address=t<128?0x9000u+t*16:0x8800u+(t-128)*16;memcpy((void*)address,tile,16);
 }
 memset((void*)0x9800,0,1024);VBK_REG=1;memset((void*)0x9800,0,1024);
 for(cy=0;cy<18;cy++){
  for(cx=0;cx<20;cx++){index=(uint16_t)((y+cy)>>1)*32+((x+cx)>>1);m=map_tiles[index];if(m>=128){asset_error=6;return 0;}q=((y+cy)&1)*2+((x+cx)&1);row[cx]=metas[(uint16_t)m*4+q];attr_row[cx]=attributes[m];}
  VBK_REG=0;memcpy((void*)(0x9800u+(uint16_t)cy*32),row,20);VBK_REG=1;memcpy((void*)(0x9800u+(uint16_t)cy*32),attr_row,20);
 }
 VBK_REG=0;set_bkg_palette(0,4,palette);SCX_REG=SCY_REG=0;LCDC_REG=0x81;
 if(CURRENT_BANK!=11){asset_error=7;return 0;}return 1;
}

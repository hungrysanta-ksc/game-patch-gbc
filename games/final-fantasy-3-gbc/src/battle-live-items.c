#pragma bank 203
#include <gb/cgb.h>
#include <string.h>
#include "battle-live-items.h"
#include "battle-equipment.h"
#include "battle-live-stone.h"
#include "battle-live-ui.h"
#include "battle-effect-freeze.h"
#include "battle-workspace.h"
#include "memory.h"
#include "text-vblank.h"
#include "live-item-assets.h"
extern uint8_t ff3_game_state[1024],menu_error;
extern volatile uint8_t native_request,native_argument,live_ui_transfer;
void ff3_native_service(void) NONBANKED;
void ff3_party_copy(uint8_t,const void*,void*,uint16_t) NONBANKED;
#define names battle_workspace.map
#define digits (battle_workspace.map+128)
#define output (battle_workspace.map+320)
#define columns ((uint8_t*)0xd600)
static uint8_t memory(uint16_t at,void*p,uint16_t n,uint8_t write){uint8_t ok=ff3_wram_copy(5,at,p,n,write);ff3_native_service();return ok;}
uint8_t ff3_live_items_read(Ff3LiveItems*s) BANKED {return memory(1520,s,sizeof(*s),0);}
static uint8_t save(Ff3LiveItems*s){return memory(1520,s,sizeof(*s),1);}
static uint8_t byte(uint8_t column,uint8_t row,uint8_t actor,uint8_t qty){return ff3_game_state[column?192+(column-1)*4+row+qty*32:515+(uint16_t)actor*64+(row>=2?2:0)+qty];}
static uint8_t eligible(uint8_t id,uint8_t actor){uint8_t v,job=ff3_game_state[256+(uint16_t)actor*64];if(job>=22)return 0;ff3_party_copy(202,live_item_usable+(uint16_t)job*256+id,&v,1);return v;}
static void bits(uint8_t*out,uint8_t tile,uint8_t y,uint8_t v){uint8_t at=tile*16+y*2;out[at]|=v;out[at+1]|=v;}
/* Same ROM frame, Korean glyphs, quantity digits and 36px name viewport as
 * 35/ADAF. Only the vertical margin follows the approved V6 40px footer. */
static void render_row(Ff3LiveItems*s,uint8_t column,uint8_t row,uint8_t*out){
 uint8_t kind=!column?0:column==1?1:column==8?3:2,yy,y,r,old=255,id=0,qty=0,usable=1,shift,x,i,v,g,sy;uint16_t name;const uint8_t*p;
 ff3_party_copy(202,live_item_base+(uint16_t)kind*800+(uint16_t)row*160,out,160);
 ff3_party_copy(202,live_item_digits,digits,192);
 for(yy=0;yy<8;yy++){if(!(yy&1))ff3_native_service();y=row*8+yy;if(y<5||y>=37)continue;r=(y-5)>>3;
  if(r!=old){old=r;id=byte(column,r,s->actor,0);qty=byte(column,r,s->actor,1);name=(!column&&!(r&1))?256+(r>>1):id;
   p=name<128?live_item_names200:name<256?live_item_names201:live_item_names202;
   ff3_party_copy(200+(name>>7),p+(name&127)*128,names,128);usable=!column||eligible(id,s->actor);ff3_native_service();}
  sy=(y-5)&7;shift=column==s->cursor.column&&r==s->cursor.row?s->offset:0;
  if((!column&&!(r&1))||id)for(x=0;x<5;x++){i=(shift>>3)+x;v=i<16?names[sy*16+i]<<(shift&7):0;if((shift&7)&&i<15)v|=names[sy*16+i+1]>>(8-(shift&7));if(x==4)v&=240;bits(out,2+x,yy,v);}
  if(!column&&!(r&1))continue;
  for(x=0;x<3;x++){g=!x?10:x==1?(qty<10?255:(qty/10)%10):qty%10;if(g!=255){v=digits[g*16+sy*2];bits(out,6+x,yy,v>>4);bits(out,7+x,yy,v<<4);}}
  if(!usable){v=digits[176+sy*2];bits(out,0,yy,v>>4);bits(out,1,yy,v<<4);}
 }
}
static uint8_t cache(Ff3LiveItems*s,uint8_t column,uint8_t slot){uint8_t r;for(r=0;r<5;r++){render_row(s,column,r,text_staging);if(!memory(1600+(uint16_t)slot*800+(uint16_t)r*160,text_staging,160,1))return 0;}return 1;}
static uint8_t display(uint8_t a,uint8_t b,uint8_t c,uint8_t shift){uint8_t r,x,y,k,src[3],bit=shift&7;uint16_t at,dest;src[0]=a;src[1]=b;src[2]=c;
 for(r=0;r<5;r++){
  for(k=0;k<(shift?3:2);k++)if(!memory(1600+(uint16_t)src[k]*800+(uint16_t)r*160,columns+(uint16_t)k*160,160,0))return 0;
  if(!bit)memcpy(output,columns+(uint16_t)(shift>>3)*16,320);
  else for(x=0;x<20;x++){if(!(x&1))ff3_native_service();at=(uint16_t)((shift>>3)+x)*16;for(y=0;y<16;y++)output[x*16+y]=(columns[at+y]<<bit)|(columns[at+y+16]>>(8-bit));}
  if(!r)ff3_live_stone_footer(output);
  live_ui_transfer=1;dest=0x8700+(uint16_t)r*320;
  for(k=0;k<2;k++){memcpy(text_staging,output+(uint16_t)k*160,160);ff3_text_copy(0,dest+k*160,text_staging,160);
   if(stone_live&&!r)ff3_text_copy(0,dest+k*160+0x1000,text_staging,k?96:160);ff3_native_service();}
  live_ui_transfer=0;
 }return 1;
}
static uint8_t refresh(Ff3LiveItems*s){return cache(s,s->cursor.scroll,s->left)&&cache(s,s->cursor.scroll+1,s->right)&&display(s->left,s->right,s->right,0);}
uint8_t ff3_live_items_open(uint8_t actor) BANKED {Ff3LiveItems s;memset(&s,0,sizeof(s));s.actor=actor;s.wait=24;s.right=1;ff3_item_begin(&s.cursor);return save(&s)&&refresh(&s);}
uint8_t ff3_live_items_equipment(uint8_t actor) BANKED {uint8_t*e=ff3_game_state+512+(uint16_t)actor*64,row;
 if(!memory((uint16_t)actor*64,columns,64,0))return 0;row=e[15];e[15]=(row&254)|(columns[51]&1);
 ff3_equipment_update(ff3_game_state+256+(uint16_t)actor*64,e,columns);e[15]=(e[15]&254)|(row&1);
 return memory((uint16_t)actor*64,columns,64,1);
}
uint8_t ff3_live_items_key(uint8_t key) BANKED {Ff3LiveItems s;Ff3ItemCursor old;uint8_t event,id,col,row,i,shift,offset,spare,right;
 if(!ff3_live_items_read(&s))return 255;old=s.cursor;offset=s.offset;event=ff3_item_input(&s.cursor,key);
 if(event==FF3_ITEM_EQUIP){col=s.cursor.column?s.cursor.column:s.cursor.saved_column;row=s.cursor.column?s.cursor.row:s.cursor.saved_row;id=byte(col,row,s.actor,0);
  if(!ff3_equipment_swap(ff3_game_state+192,ff3_game_state+512+(uint16_t)s.actor*64,&s.cursor,eligible(id,s.actor)))return FF3_ITEM_ERROR;
 }else if(event==FF3_ITEM_USE){s.id=byte(s.cursor.column,s.cursor.row,s.actor,0);
  if(!s.id||s.id>=200||(s.id>=87&&s.id<152)||(s.cursor.column&&!eligible(s.id,s.actor)))return FF3_ITEM_ERROR;
  ff3_party_copy(202,live_item_properties+s.id,&s.property,1);
 }
 if(old.row!=s.cursor.row||old.column!=s.cursor.column){s.offset=s.reverse=0;s.wait=24;}
 if(!save(&s))return 255;
 if(event)return event;
 if(old.scroll!=s.cursor.scroll){
  /* Three immutable columns, source six motion steps 13/27/40/53/67/80.
   * Software clipping avoids a second raster IRQ/SCX owner under terrain
   * and stone. Never scroll the party's bottom pixels with the UI. */
  right=old.scroll<s.cursor.scroll;spare=3-s.left-s.right;
  if(offset&&!cache(&s,old.column,old.column==old.scroll?s.left:s.right))return 255;
  if(!cache(&s,right?s.cursor.scroll+1:s.cursor.scroll,spare))return 255;
  for(i=1;i<=6;i++){shift=((uint16_t)i*80+3)/6;if(!right)shift=80-shift;if(!display(right?s.left:spare,right?s.right:s.left,right?spare:s.right,shift))return 255;}
  if(right){s.left=s.right;s.right=spare;}else{s.right=s.left;s.left=spare;}if(!save(&s))return 255;
 }else if(offset&&(old.row!=s.cursor.row||old.column!=s.cursor.column)){if(!cache(&s,old.column,old.column==old.scroll?s.left:s.right)||!display(s.left,s.right,s.right,0))return 255;}
 return 0;
}
uint8_t ff3_live_items_idle(void) BANKED {Ff3LiveItems s;uint8_t width,id;
 if(!ff3_live_items_read(&s))return 0;if(s.wait){s.wait--;return save(&s);}id=byte(s.cursor.column,s.cursor.row,s.actor,0);if(!id)return 1;
 ff3_party_copy(202,live_item_widths+id,&width,1);if(width<=36)return 1;
 if(!s.reverse){if(s.offset+2>=width-36){s.offset=width-36;s.reverse=1;s.wait=24;}else s.offset+=2;}
 else if(s.offset<=2){s.offset=s.reverse=0;s.wait=24;}else s.offset-=2;
 return save(&s)&&cache(&s,s.cursor.column,s.cursor.column==s.cursor.scroll?s.left:s.right)&&display(s.left,s.right,s.right,0);
}
void ff3_live_items_objects(uint8_t*out,uint8_t n) BANKED {Ff3LiveItems s;uint8_t h,i,x,y,col,row;if(!ff3_live_items_read(&s)){menu_error=12;return;}
 /* The resident party uses fixed slots 8..31, with optional status slots.
  * Pack live objects in priority order before adding BOTH source hands. */
 n=0;for(i=0;i<40;i++)if(out[i*4]){if(i!=n)memcpy(out+n*4,out+i*4,4);n++;}if(n<40)memset(out+n*4,0,(40-n)*4);
 for(h=0;h<1+s.cursor.selected;h++){col=h?s.cursor.saved_column:s.cursor.column;row=h?s.cursor.saved_row:s.cursor.row;
  if(col<s.cursor.scroll||col>s.cursor.scroll+1)continue;if(n>36){menu_error=5;return;}
  x=(col-s.cursor.scroll)*80+h*4;y=104+row*8;
  for(i=0;i<4;i++){uint8_t*p=out+(n+i)*4;p[0]=y+16+(i>>1)*8;p[1]=x+8+(i&1)*8;p[2]=89+i;p[3]=3;}n+=4;
 }
}

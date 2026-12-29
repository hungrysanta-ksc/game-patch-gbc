#pragma bank 74
#include <gb/cgb.h>
#include <string.h>
#include "platform.h"
#include "exploration.h"
#include "story-field.h"
#include "text-window.h"
#include "text-vblank.h"
#include "field-jobs.h"
#ifdef FF3_PAIRED
#include "field-guest.h"
#endif
#include "npc-dialogue.h"

/* 3D/A597, A6B4 -> 3C/962F, 9BB5. No field or battle activity while
 * the menu owns the dialogue workspace. Keep both scene layers resident.
 * The window uses VRAM1 9000..97ff. OBJ 208..235 are beyond NPCs, vehicles
 * and the leader. Only OBJ palette 4 needs restoring (mounted vehicle). */
volatile uint8_t field_menu_phase,field_menu_choice,field_menu_actor,field_menu_pick;
#define phase field_menu_phase
#define action field_menu_choice
#define actor field_menu_actor
#define pick field_menu_pick
#define state ff3_game_state
enum { MAIN=1,SELECT_MEMBER,JOB,EQUIP,EQUIP_BAG,BAG,SECOND,TARGET,MAGIC,GRID,CAST,EXCHANGE,CHART };
static uint8_t focus; /* target or room count */
static uint8_t anchor; /* equipment slot or first item, never a copied bag */
enum { EQUIPMENT=2,JOBS=5,SAVE=6,PRESENT=7 };
extern const uint8_t field_menu_units[],field_menu_characters[],field_menu_palettes[],field_menu_hand[],field_menu_jobColors[];
extern const uint16_t field_menu_index[],field_menu_words[];
extern uint8_t __at(0xda60) text_lookup[256];
void ff3_party_copy(uint8_t bank,const void *src,void *dst,uint16_t n) NONBANKED;
static uint8_t *member(uint8_t i){return state+256+(uint16_t)i*64;}
static void art(const void *p,void *to,uint8_t n){ff3_party_copy(13,p,to,n);}
static void sync_menu(void){
 ff3_field_flush();ff3_text_drain();
 while(LY_REG<144||LY_REG>149){ff3_text_service();if(LY_REG<144){__asm halt __endasm;}}
}
/* Tile 127 is a solid cover during a change of windows. The hand alone
 * moves between choices. No character or text upload on cursor motion. */
static void cover(void){
 uint8_t i;
 sync_menu();HIDE_SPRITES;
 memset(text_staging,0,16);ff3_text_copy(1,0x97f0,text_staging,16);
 memset(text_staging,127,256);
 for(i=0;i<3;i++)ff3_text_copy(0,0x9c00u+(uint16_t)i*256,text_staging,i==2?64:256);
 memset(text_staging,15,256);
 for(i=0;i<3;i++)ff3_text_copy(1,0x9c00u+(uint16_t)i*256,text_staging,i==2?64:256);
 art(field_menu_palettes,text_staging,40);
 ff3_text_palette_range(1,7,1,text_staging);
 ff3_text_palette_range(0,4,4,text_staging+8);
 sync_menu();WX_REG=7;WY_REG=0;LCDC_REG|=0xe0;
}
static void pose(uint8_t i){
 uint8_t *c=member(i),status=c[2],variant=c[0]*2;
 if(status&128)variant=44;
 else if(status&32)variant=45;
 else if(status&8)variant=46;
 else if(status&64)variant++;
 if(variant>46){text_error=TEXT_CONTEXT;return;}
 art(field_menu_characters+(uint16_t)variant*96,text_staging,96);
 ff3_text_copy(1,0x8d00u+(uint16_t)i*96,text_staging,96);
}
#ifdef FF3_PAIRED
static void leader_color(uint8_t i){
 /* During a live job or status update, refresh only the affected
  * leader. The menu itself uses OBJ 4..7. Menu entry and a
  * simple save/cancel do not need an extra field palette transfer. */
 uint8_t index=state[14],*c=member(i),job=FF3_LEADER_COLOR(c);
 if(index==i*64){
  if(job>22){text_error=TEXT_ASSET;return;}
  FF3_LOAD_LEADER_COLOR(job,index,text_staging);
  ff3_text_palette_range(0,2,2,text_staging);
 }
}
#endif
static void update_pose(uint8_t i){
 pose(i);
#ifdef FF3_PAIRED
 leader_color(i);
#endif
}
/* A5C9 / A64E call A654 before entering a submenu or returning to
 * exploration. ABEB bit 0 is a menu animation, not a lasting ailment. */
static void clear_pose(void){uint8_t i;for(i=0;i<4;i++)member(i)[2]&=254;}
static void obj(uint8_t *o,uint8_t x,uint8_t y,uint8_t base,uint8_t pal,uint8_t n){
 uint8_t i;
 for(i=0;i<n;i++,o+=4){o[0]=16+y+(i>>1)*8;o[1]=8+x+(i&1)*8;o[2]=base+i;o[3]=12+pal;}
}
static void portrait(uint8_t *o,uint8_t i,uint8_t x,uint8_t y){
 uint8_t *c=member(i),p=c[0],color;
 if(c[2]&192)color=3;
 else if(c[2]&32)color=2;
 else{if(!p&&i)p=21+i;art(field_menu_jobColors+p,&color,1);}
 obj(o,x,y,phase==MAIN&&anchor==254&&actor==i&&!focus?236:208+i*6,color,6);
}
static void cursors(uint8_t show){
 uint8_t page=(_shadow_OAM_base==0xc0)?0xdc:0xc0,i,*o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;
 ff3_field_flush();memset(o,0,160);
 if(phase==MAGIC||phase==GRID){
  if(show){
   obj(o,8+anchor*48,7,232,3,4);
   if(phase==GRID)obj(o+16,8+pick%3*48,47+(pick/3+pick/6)*8,232,3,4);
  }
 }else if(phase==TARGET||phase==CAST||phase==EXCHANGE){
  if(show)for(i=0;i<4;i++){
   if(phase==TARGET?actor==i:focus==i||focus==4)obj(o+(phase==TARGET?0:i*16),6,39+i*24,232,3,4);
   portrait(o+(phase==TARGET?16:64)+i*24,i,22,38+i*24);
  }
 }else if(phase>=EQUIP_BAG){
  if(show){
   obj(o,(pick&1)*80,47+((pick&7)>>1)*24,232,3,4);
   if(phase==SECOND&&anchor!=pick&&(anchor>>3)==(pick>>3))
    obj(o+16,(anchor&1)*80,47+((anchor&7)>>1)*24,232,3,4);
  }
  if(phase==EQUIP_BAG)portrait(o+32,actor,96,4);
 }else if(phase<=SELECT_MEMBER){
  obj(o,104,8+action*16,232,3,4);o+=16;
  if(phase==SELECT_MEMBER){obj(o,7,7+actor*32,232,3,4);o+=16;}
  for(i=0;i<4;i++,o+=24)portrait(o,i,5,(phase==SELECT_MEMBER?18:13)+i*32);
 }else{
  if(show){
   if(phase==JOB)obj(o,(pick&1)*80,47+(pick>>1)*8,232,3,4);
   else obj(o,(pick&1)*80,55+(pick>>1)*24,232,3,4);
  }
  portrait(o+16,actor,96,4);
 }
 ff3_field_publish(page,SCX_REG,SCY_REG);ff3_field_flush();
}
static uint8_t tile(uint16_t glyph){
 uint8_t i=(uint8_t)(glyph^(glyph>>8)),v;
 ff3_text_service();
 if(i>=216)i-=216;
 while((v=text_lookup[i+40])!=0){
  if(text_cache[v-1]==glyph)return v-1;
  if(++i==216)i=0;
 }
 if(text_cache_count>=127){text_error=TEXT_LAYOUT;return 127;}
 text_lookup[i+40]=text_cache_count+1;
 text_cache[text_cache_count]=glyph;
 return text_cache_count++;
}
/* 360 logical cells split across the idle dialogue plane and hash table. */
static uint8_t *cells(uint8_t y){return y<16?(uint8_t*)text_cells+y*20:text_lookup+(y-16)*20;}
static void box(uint8_t x,uint8_t y,uint8_t w,uint8_t h){
 uint8_t i,*r;
 for(i=0;i<h;i++){
  r=cells(y+i)+x;
  if(!i||i==h-1){
   r[0]=tile(i?0xfc:0xf7);r[w-1]=tile(i?0xfe:0xf9);memset(r+1,tile(i?0xfd:0xf8),w-2);
  }else{r[0]=tile(0xfa);r[w-1]=tile(0xfb);memset(r+1,0,w-2);}
 }
}
static void label(uint8_t x,uint8_t y,uint16_t id){
 uint16_t at,g[16];uint8_t i;
 art(field_menu_index+id,&at,2);
 art(field_menu_words+at,g,32);
 for(i=0;i<16&&g[i];i++){
  if(x>=20){text_error=TEXT_LAYOUT;return;}
  cells(y)[x++]=tile(g[i]);
 }
}
static void name(uint8_t x,uint8_t y,uint8_t i){
 uint8_t k;
 for(k=0;k<3;k++)cells(y)[x+k]=tile(text_context.names[i*6+k]);
}
static void number(uint8_t x,uint8_t y,uint16_t value,uint8_t digits){
 uint8_t *r=cells(y)+x;
 do{
  r[--digits]=tile(128+value%10);value/=10;
 }while(value&&digits);
}
/* The full 014A line has two proficiency digits, a colon and three
 * capacity digits. Pack two 3x7 figures per cell. No numeric truncation. */
static const uint8_t small[12][7]={
 {7,5,5,5,5,5,7},{2,6,2,2,2,2,7},{7,1,1,7,4,4,7},{7,1,1,7,1,1,7},
 {5,5,5,7,1,1,1},{7,4,4,7,1,1,7},{7,4,4,7,5,5,7},{7,1,1,2,2,2,2},
 {7,5,5,7,5,5,7},{7,5,5,7,1,1,7},{0,0,0,0,0,0,0},{0,0,2,0,2,0,0}
};
static uint8_t pair(uint8_t a,uint8_t b){return tile(0x8000u+((uint16_t)a<<4)+b);}
static uint8_t two(uint8_t v){return pair(v>=10?v/10:10,v%10);}
static void list(void){
 uint8_t i,n=ff3_jobs_count(state),*e=member(actor)+256,*r,p;
 for(i=0;i<n;i++){
  uint8_t x=2+(i&1)*10,y=6+(i>>1);
  label(x,y,i);r=cells(y)+x+4;p=ff3_jobs_cost(state,actor,i);
  r[0]=two(e[16+2*i]+1);r[1]=pair(11,p>=100?p/100:10);
  r[2]=p>=100?pair((p/10)%10,p%10):two(p);
  ff3_text_service();
 }
}
static const uint8_t slot[6]={3,0,5,1,255,2};
static void gear(void){
 uint8_t i,k,x,y,*e=member(actor)+256;
 for(i=0;i<6;i++){
  k=slot[i];x=2+(i&1)*10;y=7+(i>>1)*3;
  if(k==255){label(x,y,29);continue;}
  label(x,y-1,39+i-(i==5));
  if(e[k])label(x,y,44+e[k]);
  if(k>=3&&e[k+1])number(x+5,y-1,e[k+1],2);
 }
}
/* AAF1 windows 0B and 05. Keep the original slot order. Four pairs per
 * page allow two full text lines, independent of the two-digit count. */
static void bag_entry(uint8_t x,uint8_t y,uint8_t id,uint8_t n){
 uint8_t j;uint16_t at,g[16];
 art(field_menu_index+44+id,&at,2);art(field_menu_words+at,g,32);
 for(j=0;j<12&&g[j];j++)cells(y+(j>=6))[x+j%6]=tile(g[j]);
 cells(y)[x+6]=two(n);
}
static void bag_page(void){
 uint8_t i,k,id,*b=state+192;
 box(0,0,20,4);box(0,4,20,14);
 if(phase==EQUIP_BAG){
  name(1,1,actor);label(6,1,39+anchor-(anchor==5));
 }else{
  label(1,1,22);
  if(phase==SECOND&&b[anchor])label(5,1,44+b[anchor]);
 }
 number(15,1,1+(pick>>3),1);cells(1)[16]=tile(0xc7);number(17,1,4,1);
 for(i=0;i<8;i++){
  k=(pick&0xf8)+i;id=b[k];if(!id)continue;
  bag_entry(2+(i&1)*10,6+(i>>1)*3,id,b[32+k]);
 }
}
static uint8_t selected(void){
 uint8_t book[24];
 ff3_field_book(member(actor),book);
 return book[pick];
}
static void magic_page(void){
 uint8_t book[24],i,*c=member(actor);
 ff3_field_book(c,book);
 box(0,0,20,5);box(0,5,20,13);
 label(3,1,320);label(9,1,321);label(15,1,22);
 name(1,3,actor);
 for(i=0;i<8;i++)cells(3)[6+i]=two(c[48+i*2]);
 for(i=0;i<24;i++)if(book[i])label(3+i%3*6,6+i/3+i/6,44+book[i]);
}
static void targets(void){
 uint8_t i,j,*c,y,id=phase==TARGET?state[192+pick]:selected();
 box(0,0,20,4);box(0,4,20,14);
 if(phase==EXCHANGE){name(2,1,actor);label(2,2,325);}
 else{
  label(2,1,44+id);
  label(2,2,phase==CAST?326:id>=200?322:303+id-0xa6);
 }
 for(i=0;i<4;i++){
  c=member(i);y=5+i*3;
  name(5,y,i);number(9,y,c[12]|((uint16_t)c[13]<<8),4);
  cells(y)[13]=tile(0xc7);number(14,y,c[14]|((uint16_t)c[15]<<8),4);
  for(j=0;j<7;j++)if(c[2]&(128>>j)){label(5,y+1,313+j);break;}
  for(j=0;j<8;j++)cells(y+1)[10+j]=two(c[48+j*2]);
 }
}
static void main_page(void){
 uint8_t i,j,y,*c,*r;
 box(0,0,13,18);box(13,0,7,15);box(13,14,7,4);
 for(i=0;i<4;i++){
  c=member(i);y=1+i*4;name(3,y,i);label(6,y,c[0]);number(10,y,c[1]+1,2);
  number(3,y+1,c[12]|((uint16_t)c[13]<<8),4);cells(y+1)[7]=tile(0xc7);
  number(8,y+1,c[14]|((uint16_t)c[15]<<8),4);
  r=cells(y+2);for(j=0;j<8;j++)r[3+j]=two(c[48+j*2]);ff3_text_service();
 }
 for(i=0;i<6+story_world;i++)label(15,1+i*2,22+i);
 number(14,15,state[27],3);cells(15)[17]=tile(0x5c);
 {uint16_t g[7];uint32_t gil=state[28]|((uint32_t)state[29]<<8)|((uint32_t)state[30]<<16);
  ff3_text_number(gil,7,g);cells(16)[18]=tile(0x5d);
  for(i=0;i<7;i+=2)cells(16)[14+i/2]=pair(i?(g[i-1]==255?10:g[i-1]&15):10,g[i]==255?10:g[i]&15);}
}
static void prompt(uint8_t id){
 box(1,6,18,6);
 switch(id){
 case 0x74:label(3,8,324);break;
 case 0x75:label(3,8,323);break;
 case 0x78:label(3,8,329);break;
 case 0x79:label(3,8,330);break;
 case 0x65:case 0x68:label(4,8,327);break;
 case 0x67:{
  uint8_t i;
  label(4,7,328);
  for(i=0;i<10;i++)tile(128+i);
  cells(9)[9]=cells(9)[10]=tile(128);
  break;
 }
 case 0x6f:label(4,8,300);break;
 case 0x5a:label(4,8,301);break;
 case 0x77:label(3,8,302);break;
 case 0x70:label(4,7,30);cells(9)[4]=tile(0x4000);label(6,9,31);cells(9)[10]=tile(0x4001);label(12,9,32);break;
 case 0x71:label(4,7,33);label(4,9,34);break;
 case 0x72:label(4,8,35);break;
 case 0x3a:label(4,8,36);break;
 case 0x6e:label(4,8,phase==MAGIC?331:37);break;
 case 0x6b:label(3,8,38);break;
 default:text_error=TEXT_CONTEXT;
 }
}
static const uint8_t button[2][8]={{14,17,17,31,17,17,17,0},{30,17,17,30,17,17,30,0}};
static void upload(void){
 uint8_t i,k,t,n,f=255,*p;uint16_t g;FF3Asset a;
 for(i=0;i<text_cache_count;i+=n){
  n=text_cache_count-i;if(n>16)n=16;
  for(k=0;k<n;k++){
   g=text_cache[i+k];p=text_staging+(uint16_t)k*16;
   if(g==0x5c||g==0x5d)art(field_menu_units+(g-0x5c)*16,p,16);
   else if(g&0x4000){
    for(t=0;t<8;t++){uint8_t b=button[g&1][t]<<2;*p++=b;*p++=b;}
   }else if(g&0x8000){
    uint8_t left=(g>>4)&15,right=g&15,b;
    if(left>=12||right>=12){text_error=TEXT_FORMAT;return;}
    for(t=0;t<7;t++){b=(small[left][t]<<5)|(small[right][t]<<1);*p++=b;*p++=b;}
    *p++=0;*p=0;
   }else{
    if(f!=(g>>10)){f=g>>10;if(!ff3_asset_open(FF3_TEXT_GLYPHS,f,&a)){text_error=TEXT_ASSET;return;}}
    if(!ff3_asset_read(&a,(g&1023)*16,p,16)){text_error=TEXT_ASSET;return;}
   }
   ff3_text_service();
  }
  ff3_text_copy(1,0x9000u+(uint16_t)i*16,text_staging,(uint16_t)n*16);
 }
 for(i=0;i<18;i+=n){
  n=i==16?2:8;
  for(t=0;t<n;t++)memcpy(text_staging+t*32,cells(i+t),20);
  ff3_text_copy(0,0x9c00u+(uint16_t)i*32,text_staging,n*32);
 }
}
volatile uint8_t field_menu_message;
static void draw(void){
 text_transfer_busy=1;cover();
 memset(text_cells,0,320);memset(text_lookup,0,256);
 text_cache_count=0;tile(255);
 ff3_text_service();
 if(phase==TARGET||phase==CAST||phase==EXCHANGE)targets();
 else if(phase>=MAGIC)magic_page();
 else if(phase>=EQUIP_BAG)bag_page();
 else if(phase<=SELECT_MEMBER)main_page();
 else{
  box(0,0,12,4);box(14,0,6,4);box(0,4,20,14);
  name(1,1,actor);label(6,1,member(actor)[0]);number(15,1,state[27],3);cells(1)[18]=tile(0x5c);
  if(phase==JOB)list();else gear();
 }
 if(field_menu_message)prompt(field_menu_message);
 ff3_text_service();upload();cursors(!field_menu_message);
 sync_menu();SHOW_SPRITES;text_transfer_busy=0;
}
static void close_menu(void){
 uint8_t *c=state+256+state[14];FF3Asset a;
 uint8_t leader=c[2]&32?22:c[2]&8?23:c[0]&63;
 ff3_field_flush();
#ifdef FF3_PAIRED
 if(!phase)leader_color(state[14]>>6);
 else
#endif
 {
  ff3_party_copy(FF3_WORLD_RESOURCES,(const void*)0x5578,text_staging,8);
  ff3_text_palette_range(0,4,1,text_staging);
 }
 if(!ff3_asset_open(FF3_NPC_GRAPHICS,leader,&a)||!ff3_asset_read(&a,0,text_staging,256)){text_error=TEXT_ASSET;return;}
 ff3_text_copy(1,0x8c00,text_staging,256);
#ifdef FF3_PAIRED
 if(phase&&state[11])ff3_guest_upload(0);
#endif
 ff3_field_render(0);ff3_field_flush();if(phase)ff3_text_video(0);phase=0;
}
static uint8_t move(uint8_t pressed,uint8_t current,uint8_t count,uint8_t stride){
 uint8_t step=(pressed&(J_DOWN|J_UP))?stride:1;
 /* F38A can yield a single row entry for out-of-order crystal flags.
  * 91A3 wraps only once, so never apply a two-slot stride to one item. */
 if(count<=1)return 0;
 if(!(pressed&(J_DOWN|J_UP|J_LEFT|J_RIGHT)))return current;
 if(!(pressed&(J_RIGHT|J_DOWN)))step=count-step;
 current+=step;
 return current>=count?current-count:current;
}
#ifdef FF3_PAIRED
#include "field-shop.inc"
#endif
static void chart(void){
 text_transfer_busy=1;cover();
 ff3_world_chart();ff3_world_blink(0);sync_menu();SHOW_SPRITES;
 text_transfer_busy=0;phase=CHART;
}
static uint8_t flags(void){
 if(story_world)return 0;
 ff3_field_battle_background();return field.battle_background;
}
static uint8_t cast(uint8_t id,uint8_t target){
 return ff3_field_cast(state,actor,id,target,(FF3FieldRng*)&field.rng_index);
}
static void magic_input(uint8_t key){
 uint8_t id=selected(),i;
 if(key&J_B){
  ff3_event_audio(0x85);phase=phase==MAGIC?MAIN:MAGIC;draw();return;
 }
 if(!(key&J_A)){
  if(phase==MAGIC)anchor=move(key,anchor,3,1);
  else if(phase==GRID)pick=move(key,pick,24,3);
  else focus=move(key,focus,phase==EXCHANGE||id==0xcc||id==0xd3?4:5,2);
  cursors(1);return;
 }
 ff3_event_audio(phase==CAST?0xdd:0x85);
 if(phase==MAGIC){
  focus=pick=0;phase=anchor==1?EXCHANGE:GRID;
 }else if(phase==EXCHANGE){
  if(!ff3_field_exchange(member(actor),member(focus)))ff3_event_audio(0x86);
  phase=MAGIC;
 }else if(phase==CAST){
  if(!cast(id,focus))ff3_event_audio(0x86);
  else for(i=0;i<4;i++)if(focus==4||focus==i)update_pose(i);
  phase=MAGIC;
 }else if(anchor==2){
  field_menu_message=ff3_field_unlearn(state,actor,id);phase=MAGIC;
 }else{
  i=ff3_field_allowed(member(actor),id,flags(),story_world);
  if(!i){ff3_event_audio(0x86);return;}
  phase=MAGIC;focus=0;
  if(i!=1)field_menu_message=i;
  else if(id==0xfe){if(cast(id,0))chart();return;}
  else if(id==0xd8)field_menu_message=0x67;
  else if(id==0xef)field_menu_message=0x68;
  else phase=CAST;
 }
 draw();
}
static void consume(void){
 if(!--state[224+pick])state[192+pick]=0;
}
static void bag_input(uint8_t key){
 uint8_t *b=state+192,id=b[pick],i;
 if(key&J_B){
  ff3_event_audio(0x85);
  if(action==PRESENT){close_menu();return;}
  if(phase==EQUIP_BAG){pick=anchor;phase=EQUIP;}
  else if(phase==BAG)phase=MAIN;
  else if(phase==TARGET)phase=SECOND;
  else{phase=BAG;pick=anchor;}
  draw();return;
 }
 if(!(key&J_A)){
  i=pick;
  if(phase==TARGET)actor=move(key,actor,4,1);
  else pick=move(key,pick,32,2);
  if((i>>3)!=(pick>>3))draw();else cursors(1);
  return;
 }
 if(action==PRESENT){
  ff3_event_audio(0x85);close_menu();
  if(id&&b[pick+32]&&ff3_npc_present(focus,id,state)&&npc_active)field.mode=3;
  return;
 }
 if(phase==TARGET){
  if(id>=200){
   i=ff3_field_learn(state,actor,pick);
   if(i==1)phase=BAG;else field_menu_message=i;
   ff3_event_audio(0x85);draw();return;
  }
  ff3_event_audio(0xdd);
  if(!ff3_field_medicine(state,actor,pick,(FF3FieldRng*)&field.rng_index)){
   ff3_event_audio(0x86);return;
  }
  update_pose(actor);phase=BAG;
 }else{
  ff3_event_audio(0x85);
  if(phase==EQUIP_BAG){
   i=ff3_field_equip(state,actor,slot[anchor],pick);
   if(!i)return;
   if(i==1){phase=EQUIP;pick=anchor;}
   else field_menu_message=i;
  }else if(phase==BAG){anchor=pick;phase=SECOND;}
  else if(pick!=anchor){
   b[pick]=b[anchor];b[anchor]=id;
   i=b[32+pick];b[32+pick]=b[32+anchor];b[32+anchor]=i;
   phase=BAG;
  }else if(!b[32+pick]){ff3_event_audio(0x86);return;}
  else if(id>=200){phase=TARGET;actor=0;}
  else if(id==0xa4){
   if(!story_world){ff3_event_audio(0x86);return;}
   consume();chart();return;
  }
  else if(id==0xb0)field_menu_message=(flags()&64)?0x78:0x65;
  else if(id<0xa6||id>0xaf)field_menu_message=0x5a;
  else{
   if(!story_world)ff3_field_battle_background();
   if(!story_world&&(id==0xab||id==0xad)&&(field.battle_background&32))field_menu_message=0x77;
   else{phase=TARGET;actor=0;}
  }
 }
 draw();
}
void ff3_field_menu(uint8_t pressed) BANKED {
 uint8_t i,msg;
#ifdef FF3_PAIRED
 if(phase>=18){if(!ff3_storage_input(pressed))close_menu();return;}
 if(phase>=STORE){shop_input(pressed);return;}
#endif
 if(world_save){ff3_world_menu(pressed);return;}
 if(!phase){
#ifdef FF3_PAIRED
  /* F72C rotates the displayed member, leaving party order intact.
   * F77B updates the same 256 bytes as a job change. Reuse the
   * existing upload with no menu, guest reload or second CHR copy. */
  if((pressed&(J_START|J_SELECT|J_B))==J_SELECT){
   uint8_t next=state[14];
   for(i=0;i<4;i++){
    next+=64;
    if(!(state[258u+next]&192)){
     state[14]=next;ff3_event_audio(0x97);close_menu();return;
    }
   }
   return;
  }
#endif
  /* EA9C checks the facing object before opening the B item selector.
   * The picker never reorders, equips or consumes an item itself. */
  if(!(pressed&J_START)){
   ff3_field_front();
#ifdef FF3_PAIRED
   /* EAB0..EAC6 presents to the synthetic object DF only in the
    * absence of a facing NPC. Keep the real object array untouched. */
   if(!ff3_field_talk()){
    if(((field.target_x|field.target_y)&32)||
       map_workspace.tiles[32u*field.target_y+field.target_x]!=0x71)return;
    focus=223;
   }else
#else
   if(!ff3_field_talk())return;
#endif
   {
   i=object_part1[field.slot];
   if(!(i==2&&field.world==2&&field.map==65)&&i!=4&&i!=152&&i!=68&&i!=192&&i!=104&&i!=161&&i!=86&&i!=5
#ifdef FF3_PAIRED
      &&i!=222&&!(i==136&&field.world==3&&field.map==62)
#endif
   )return;
   focus=i;
   }
  }
  ff3_field_flush();ff3_event_audio(0x97);
  for(i=0;i<4;i++)pose(i);
  art(field_menu_hand,text_staging,64);ff3_text_copy(1,0x8e80,text_staging,64);
  actor=pick=field_menu_message=anchor=0;
  action=(pressed&J_START)?0:PRESENT;phase=action?BAG:MAIN;draw();return;
 }
 if(phase==CHART){
  if(pressed&J_B){phase=0;story_transition=32;}
  else ff3_world_blink(joypad());
  return;
 }
 if(phase==MAIN){
  if(pressed&(J_A|J_B)){clear_pose();anchor=0;}
  else if(anchor==254&&focus!=((uint8_t)sys_time&16)){
   focus=(uint8_t)sys_time&16;
   if(!pressed)cursors(1);
  }
 }
 /* JOB owns neither the bag nor a target. Reuse anchor / focus as
  * $A1 / $47 (9175), with FF for the A305 all-buttons-up barrier. */
 if(phase==JOB){
  uint8_t dir=field.polled&(J_DOWN|J_UP|J_RIGHT|J_LEFT);
  if(field_menu_message){
   if(anchor==255){if(!field.polled)anchor=0;return;}
   if(!pressed)return;
   anchor=dir;focus=0;
  }else{
   if(!dir){anchor=focus=0;}
   else if(dir!=anchor){
    anchor=dir;
    pick=move(dir,pick,ff3_jobs_count(state),2);
    ff3_event_audio(0x98);
    if(!(pressed&(J_A|J_B)))cursors(1);
   }else if(++focus>=16)anchor=0;
   if(!(pressed&(J_A|J_B)))return;
  }
 }
 if(field_menu_message==0x67&&!pressed&&(uint8_t)(sys_time-anchor)>=4)
  pressed=field.polled&(J_RIGHT|J_LEFT|J_UP|J_DOWN);
 if(!pressed)return;
 if(field_menu_message){
  if(field_menu_message==0x67&&(pressed&(J_RIGHT|J_LEFT|J_UP|J_DOWN))){
   /* 9B35 repeats at four frames. All figures are resident. */
   anchor=(uint8_t)sys_time;focus=move(pressed,focus,46,1);
   cells(9)[9]=tile(128+focus/10);cells(9)[10]=tile(128+focus%10);
   memcpy(text_staging,cells(9),16);
   ff3_text_copy(0,0x9d20,text_staging,16);return;
  }
  if(phase!=JOB&&!(pressed&(J_A|J_B)))return;
  msg=field_menu_message;field_menu_message=0;
  if(msg==0x67)anchor=0;
  if((msg==0x65||msg==0x68||msg==0x67)&&(pressed&J_A)&&!(pressed&J_B)&&(msg!=0x67||focus)){
   if(msg==0x65)consume();else if(!cast(selected(),0)){text_error=TEXT_CONTEXT;return;}
   ff3_event_audio(0xdd);phase=0;ff3_world_escape(msg==0x67?focus:255);return;
  }
  if(msg==0x70&&(pressed&J_A)){
   if(!ff3_jobs_apply(state,actor,pick)){text_error=TEXT_CONTEXT;return;}
   update_pose(actor);phase=MAIN;ff3_event_audio(0x85);
   /* 8136/8156. Only one member can be marked between calls to A654.
    * Keep their six alternate tiles after the hand (232..235). */
   anchor=0;
   if(!(member(actor)[2]&0xe8)){
    art(field_menu_characters+(uint16_t)(47+pick)*96,text_staging,96);
    ff3_text_copy(1,0x8ec0,text_staging,96);
    anchor=254;focus=(uint8_t)sys_time&16;
   }
  }
  draw();return;
 }
 if(phase>=MAGIC){magic_input(pressed);return;}
 if(phase>=EQUIP_BAG){bag_input(pressed);return;}
 if(pressed&J_B){
  ff3_event_audio(0x85);
  if(phase==MAIN){close_menu();return;}
  if(phase==JOB)ff3_jobs_close(state,actor);
  if(phase==SELECT_MEMBER){phase=MAIN;cursors(1);return;}
  phase=MAIN;draw();return;
 }
 if(!(pressed&J_A)){
  if(phase==MAIN)action=move(pressed,action,6+story_world,1);
  else if(phase==SELECT_MEMBER)actor=move(pressed,actor,4,1);
  else pick=move(pressed,pick,6,2);
  cursors(1);return;
 }
 ff3_event_audio(0x85);
 if(phase==MAIN){
  if(!action){phase=BAG;pick=0;draw();return;}
  if(action==SAVE&&story_world){close_menu();ff3_world_menu(J_START);return;}
  if(action==1||action==EQUIPMENT||(action==JOBS&&ff3_jobs_count(state))){actor=0;phase=SELECT_MEMBER;cursors(1);return;}
  ff3_event_audio(0x86);return;
 }
 if(phase==SELECT_MEMBER){
  if(action==1){
   if(member(actor)[2]&192){phase=MAIN;ff3_event_audio(0x86);cursors(1);return;}
   anchor=pick=0;phase=MAGIC;draw();return;
  }
  if(action==JOBS&&!ff3_jobs_open(state,actor)){phase=MAIN;ff3_event_audio(0x86);cursors(1);return;}
  anchor=focus=pick=0;phase=action==JOBS?JOB:EQUIP;draw();return;
 }
 msg=phase==JOB?ff3_jobs_check(state,actor,pick):ff3_jobs_unequip(state,actor,slot[pick]);
 if(!msg&&phase==EQUIP&&slot[pick]!=255&&!member(actor)[256+slot[pick]]){
  anchor=pick;pick=0;phase=EQUIP_BAG;draw();return;
 }
 if(!msg){ff3_event_audio(0x86);return;}
 if(phase==JOB)anchor=255; /* 96DA -> A305 waits for release, then any key. */
 field_menu_message=msg;draw();
}

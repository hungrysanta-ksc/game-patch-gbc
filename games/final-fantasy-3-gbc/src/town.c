/* E9D3 separates facilities from ordinary conditional dialogue.
 * AF68/B220 select the merchant's list. Read the immutable rows in
 * place; the only mutable store remains $601C and $60C0..60FF. */
#pragma bank 72
#include <gb/cgb.h>
#include <string.h>
#include "platform.h"
#include "exploration.h"
#include "story-field.h"
#include "scene-loop.h"
#include "npc-dialogue.h"
#include "text-vblank.h"
#include "town.h"
#include "field-guest.h"
void ff3_boulder_palette(uint8_t guest) BANKED;
void ff3_dragon_gate(uint8_t gate) BANKED;
void ff3_boulder(void) BANKED;
extern uint8_t ff3_game_state[1024];
void ff3_native_service(void) NONBANKED;
uint8_t ff3_guest_dialogue(uint8_t *state) BANKED;
/* E33D -> EA9C. NPCs and $90..9F doors take priority over the guest.
 * EA8C turns toward the previous step while B78A catches up. */
uint8_t ff3_guest_chat(void) BANKED {
 uint8_t t,d;
 if(!ff3_game_state[11]||(field_guest.flags&64))return 0;
 ff3_field_front();if(ff3_field_talk())return 0;
 t=((field.target_x|field.target_y)&32)?map_workspace.properties[3]:
  map_workspace.tiles[(uint16_t)field.target_y*32+field.target_x];
 d=map_workspace.collision[(uint16_t)t*2+1];
 /* EAB0 tests the resolved $90..9F door. The GBC retains the
  * pre-918A $71 cell, so the B item selector also owns that face. */
 if((map_workspace.collision[(uint16_t)t*2]&128)&&(t==0x71||(d&240)==144))return 0;
 if(!ff3_guest_dialogue(ff3_game_state)||!npc_active)return 0;
 d=field_guest.steps[0]&15;
 field.direction=d&1?2:d&2?1:d&8?4:8;
 field_guest.flags|=1;
 field.mode=3;field.render_dirty=1;field.pressed=0;field.talks++;
 return 1;
}
static uint8_t merchant;
uint8_t shop_count,shop_type;
/* 3C/8E27. Price all four live records, excluding dead and stone. */
uint16_t ff3_inn_price(void) BANKED {
 /* $8E55 returns a multi-byte total. Falgabard can charge 640 gil. */
 uint16_t n=0;
 uint8_t i,unit=field.world?(field.map==56?FALGABARD_INN_UNIT:(field.map==16||field.map==42||field.map==46)?DUSTER_INN_UNIT:AMUR_INN_UNIT):
   field.map==66?ANCIENT_INN_UNIT:(field.map==46||field.map==87)?TOZUS_INN_UNIT:INN_UNIT;
 for(i=0;i<4;i++)if(!(ff3_game_state[258+64u*i]&192))n+=unit;
 return n;
}
uint8_t ff3_merchant(uint8_t id) BANKED {
 uint8_t i;
 uint8_t room=field.map;
 /* The cabin uses its common room key in both worlds. */
 if(field.world&&room!=180){
  if(field.world!=3)return 0;
  if(room==80)room=5;
  if(((room==5||room==11||room==20)&&id==224)||((room==16||room==42||room==46)&&id==225)||(room==56&&id==226)){shop_type=2;shop_count=0;return 1;}
  /* surfaceShopKey uses 219 at Eureka, 220..223 at Falgabard, 246..254 at Saronia
   * and 255 at the manor. Keep the one-byte merchant record key. */
  if(room==241)room=(uint8_t)(SURFACE_ROOM-5u);
  else if(room>=53&&room<=56)room=room-53+SURFACE_ROOM-4;
  else{
   if(room==35)room=22;
   else if(room>=42&&room<=47)room-=19;
   else if(room==208||room==209)room-=179;
   else if(room==58)room=31;
   else if(room>21)return 0;
   room+=SURFACE_ROOM;
  }
 }else if(room==163)room=54;
 if(!field.world&&(((field.map==41||field.map==54||field.map==163)&&id==224)||((field.map==46||field.map==87)&&id==225)||(field.map==66&&id==226))){shop_type=2;shop_count=0;return 1;}
 for(i=0;i<sizeof(shops)/sizeof(shops[0]);i++)if(shops[i][0]==room&&shops[i][1]==id){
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
 uint8_t group=field.map==180?5:field.world?0:field.map==87?4:(field.map==54||field.map==163)?3:(field.map==41||field.map==46||field.map==66)?0:field.map>=187?2:field.map>=20?1:0;
 uint8_t i=inn_steps[group*2],n=inn_steps[group*2+1],j;
 if(restore)i+=n;
 uint16_t tick=sys_time;
 while(n--){
  const uint8_t *row=inn_palette+(uint16_t)i*4;
  for(j=0;j<4;j++)memcpy(text_staging+j*8,inn_colors+(uint16_t)row[j]*8,8);
  while((uint16_t)(sys_time-tick)<3){ff3_native_service();__asm halt __endasm;}
  ff3_text_palette_range(1,0,4,text_staging);tick=sys_time;i++;
 }
 if(restore){
  memcpy(text_staging,map_workspace.palette,32);
  ff3_text_palette_range(1,0,4,text_staging);
 }
}
/* A8A9. Four VBlanks per pixel, two independent phases for dust
 * and propeller. World VBK1 00..03 is idle on the floating continent.
 * The rest of BDE0's vehicle graphics are already resident. */
static void launch(void){
 uint8_t page,*o,t=0,y=0;
 ff3_field_flush();
 memcpy(text_staging,desert_sand,64);ff3_text_copy(1,0x8000,text_staging,64);
 while(y<16){
  page=_shadow_OAM_base==0xc0?0xdc:0xc0;
  o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;
  memset(o,0,160);
  memcpy(o,desert_oam+((t&4)?56:0),40);
  memcpy(o+40,desert_oam+40+((field.frame&8)?56:0),16);
  o[40]-=y;o[44]-=y;o[48]-=y;o[52]-=y;
  ff3_field_publish(page,SCX_REG,SCY_REG);
  ff3_native_service();ff3_field_flush();
  field.frame++;t++;if(!(field.frame&3))y++;
 }
 field.direction=2;field.vehicle=5;
 {extern void ff3_launch_ride(void) BANKED;ff3_launch_ride();}
 ff3_game_state[0]=1;ff3_game_state[3]=0;
}
/* D113 checks the job only. Keep bit 0 out of persistent status. */
uint8_t ff3_shop_eligible(uint8_t item) BANKED {
 const uint8_t *p=shop_masks+3u*shop_mask_id[item];
 uint8_t i,mask=0,j;
 for(i=0;i<4;i++){
  j=ff3_game_state[256+64u*i];
  if(j<22&&(p[j>>3]&(1<<(j&7))))mask|=1<<i;
 }
 return mask;
}
uint8_t ff3_town_site(uint16_t table,uint8_t id) BANKED {
 uint8_t m=field.map,e=npc_event;
 if(m==180&&table==0x880&&id==81&&e==62)return 1;
 if(field.world==3){
  if(table==0x880)return (m==240&&id==21&&e==12)||(m==86&&id==52&&e==81)||(m==90&&id==53&&e==82)||
    (m==76&&id==54&&e==83)||((m==5||m==80||m==16||m==20||m==42||m==46||m==11||m==56)&&id==36&&e==62)||(story_world&&id==15&&e==35);
  if(table!=0x400)return 0;
  if(m==13)return (id>=62&&id<=65&&e==138)||(id==66&&e==171)||(id==67&&e==170);
  if(m==17)return (id==68&&e==157)||(id==76&&e==145);
  if(m==32)return (id==91&&e==47)||(id==182&&e==174)||((id==159||id==160)&&e==id-114);
  if(m==33||m==52)return (id==191||id==192)&&e==148;
  if(m==241&&id==183)return e==113;
  if(m==59||m==241)return (id==192&&e==148)||(id==193&&e==149);
  if(m==18)return id==79&&e==44;
  if(m==36)return id==184&&e==146;
  if(m==25)return (id==183||id==202)&&e==113;
  /* 2C/9DCE and 9DD4. F7 suspends event 155 before C7. The key
   * has its own record, so ending that battle never removes the chain. */
  if(m==98)return (id==37&&e==155)||(id==38&&e==156);
  return (m==4&&id==23&&e==153)||((m==0||m==79)&&id==25&&e==154)||
    (e==175&&(((m==5||m==80||m==20||m==11)&&id==224)||((m==16||m==42||m==46)&&id==225)||(m==56&&id==226)))||(m==7&&id==192&&e==148);
 }
 if(field.world==2){
  if(m==65&&table==0x830)return ((id>=14&&id<=17)||id==23)&&e==150;
  if(m==218)return table==0x880&&id==49&&e==79;
  if(m==67)return table==0x880&&id==48&&(e==77||e==78);
  if(table!=0x400)return 0;
  return (m==65&&((id==1&&(e==1||e==2))||(id==2&&e==1)))||
   (m==163&&id==3&&(e==151||e==198))||
   (m==66&&((id==192&&e==148)||(id==193&&e==149)));
 }
 if(m==114)return table==0x800&&e==121;
 if(m&&m<=9)return e==62||(e>=113&&e<=117)||e==148||e==149;
 if(m==10)return (table==0x200&&id==30&&e==118)||(table==0x880&&id==26&&e==51);
 if((m>=18&&m<=30)||(m>=174&&m<=178)||(m>=186&&m<=191))
  return (table==0x880&&((id==36&&e==62)||(id==78&&e==194)))||(table==0x200&&m==29&&((id==56&&e==192)||(id==206&&e==148)||(id==207&&e==149)));
 if(m==104||m==105)return table==0x200&&((id==61&&e==120)||(id==2&&e==113));
 if(m==106)return table==0x880&&id==25&&e==50;
 if(m==14)return table==0x200&&id==47&&(e==119||e==3);
 if(m==185)return table==0x200&&((id==206&&e==148)||(id==207&&e==149)||(id==178&&e==173));
 if(m==31)return (table==0x880&&id==27&&e==52)||(table==0x200&&id==26&&e==115);
 if(m==32)return table==0x200&&id==206&&e==148;
 if(m==81)return table==0x200&&id==183&&(e==143||e==2||e==3);
 if(m==33)return (table==0x800&&((id==16&&e==181)||(id==4&&e==180)||((id==4||id==16)&&e==14)))||
  (table==0x200&&id==192&&(e==1||e==2))||(table==0x200&&((id==67&&e==193)||((id==2||id==66)&&e==113)));
 /* EB16 checks the facing NPC. E7 consumes the antidote only on
  * event 182. After switch 22, the item record selects event 14. */
 if(m==44)return (table==0x800&&id==23&&(e==182||e==14))||
  (table==0x200&&id==86&&e==126);
 if(m==66)return (table==0x880&&id==36&&e==62)||(table==0x200&&id==226&&e==175);
 if(m==135)return (table==0x880&&id==44&&(e==72||e==73))||
  (table==0x200&&((id==173&&e==140)||(id==176&&e==141)));
 if(m==55)return (table==0x880&&id==32&&e==58)||
  (table==0x200&&((id==107&&e==130)||(id==108&&e==131)));
 if(m==58||m==59)return table==0x200&&((id==115&&e==132)||(id==211&&e==111));
 if(m==60)return table==0x200&&id==91&&e==127;
 if(m==68)return table==0x200&&id==133&&(e==133||e==2);
 if(m==134)return table==0x200&&((id==144&&e==134)||(id==145&&e==135));
 if(m==129&&table==0x200)return id==2&&e==113;
 if(m==125||m==128||m==129)return table==0x880&&id>=28&&id<=30&&e==id+25;
 if(m==124)return (table==0x880&&id==42&&(e==69||e==70))||(table==0x200&&id==205&&e==174);
 if(m==119)return table==0x200&&((id==155&&e==136)||(id==156&&e==137));
 if(m==90)return table==0x880&&id==41&&(e==67||e==68);
 if(m==85)return table==0x880&&id==83&&e==206;
 if(m==86)return (table==0x200&&id==157&&e==207)||
  (table==0x880&&id==31&&(e==56||e==57))||(table==0x800&&id==2&&e==177);
 if(m==46||m==87)return (table==0x880&&id==36&&e==62)||(table==0x200&&id==225&&e==175);
 if(m==52||m==161)return table==0x200&&((id==64&&e==113)||(id==200&&e==147));
 if(m==96||m==184)return (table==0x880&&id==37&&(e==63||e==203))||
  (table==0x800&&id==3&&e==176);
 if(m==100)return table==0x200&&((id==105&&e==128)||(id==106&&e==129));
 if(m==41||m==54||m==163)return (table==0x880&&id==36&&e==62)||(table==0x200&&id==224&&e==175);
 if(m==94)return table==0x200&&((id==77&&e==122)||(id==78&&e==123)||(id==79&&e==124));
 if(m==11||m==64||m==53||m==91||m==162)return table==0x200&&id==206&&e==148;
 if(m==12||m==13)return (table==0x880&&id==36&&e==62)||(m==12&&table==0x200&&id==44&&e==191);
 if(m==95)return table==0x200&&id==169&&e==40;
 return story_world&&table==0x880&&((id<=4&&e==16+id)||(id==6&&e==22));
}
uint8_t ff3_town_command(uint8_t op) BANKED {
 uint8_t i,*a;
 if(npc_world==3){
  /* Replito: the summoned actor belongs to object slot 1. FE repeats
   * its previous step, and $1F invokes the existing AC25 spin. */
  if(npc_event==157&&op==0x1f){motion(op);return 1;}
  if(npc_event==153&&op==253){story_transition=64;return 1;}
  if(npc_event==82&&op==250){story_destination=npc_execution[2];story_transition=128;return 1;}
  if(npc_event==35){
   if(op==251&&story_world){ff3_dragon_gate(npc_execution[2]);return 1;}
   if(op==201){cabin_hidden=1;field.render_dirty=1;return 1;}
   if(op==216){ff3_field_flush();ff3_text_drain();reset();return 1;}
  }
 }
 if(npc_event==79){
  if(op==200||op==201){cabin_hidden=op&1;field.render_dirty=1;return 1;}
  if(op==217){
   /* 3B/B5BA places the Enterprise off Amur, before the page change. */
   a=ff3_game_state;a[1]=169;a[2]=184;a[0]=1;a[3]=3;a[32]|=32;
   return 1;
  }
  if(op==222){
   /* B5EF updates $78, not the last save's $6008. Both surface pages
    * share the same resource bank. F9 will discard the old room stack. */
   ff3_game_state[17]|=128;field.world=3;return 1;
  }
  if(op==251&&story_world){ff3_dragon_gate(npc_execution[2]);return 1;}
 }
 if(story_world&&(npc_event==18||npc_event==19)){
  if(op==239){extern void ff3_dragon_flight(uint8_t grab) BANKED;ff3_dragon_flight(npc_event==19);return 1;}
  if(op==251){ff3_dragon_gate(npc_execution[2]);return 1;}
  return 0;
 }
 if((npc_event==16||npc_event==20)&&story_world&&op==251){story_destination=npc_execution[2];return 1;}
 /* B64F/B668 bracket EF 01. F8 and FC still belong to D219. */
 if(npc_event==17&&story_world){
  if(op==224||op==225){ff3_boulder_palette(op&1);return 1;}
  if(op==239){ff3_boulder();return 1;}
  return 0;
 }
 if(npc_event==40){
  if(op==201||op==200){cabin_hidden=op&1;field.render_dirty=1;return 1;}
  if(op==253){story_transition=64;return 1;}
  if(op==239){launch();return 1;}
  return 0;
 }
 /* B6A6 changes the guest, A183/A18E only change visibility.
  * After F7 the interpreter still owns event 50 across both FA loads. */
 /* C9 hides the abducted party until C8 on the other side of FA. */
 if(npc_event==58&&(op==200||op==201)){cabin_hidden=op&1;field.render_dirty=1;return 1;}
 if(npc_event==135&&op==249){story_destination=npc_execution[2];story_transition=192;return 1;}
 if(npc_event==184||npc_event==161||npc_event==90||(npc_event>=81&&npc_event<=84)||npc_event==153||npc_event==154||npc_event==35||npc_event==79||npc_event==150||npc_event==77||npc_event==78||npc_event==206||npc_event==58||npc_event==72||npc_event==207||npc_event==136||npc_event==137||npc_event==177||npc_event==56||npc_event==57||npc_event==67||npc_event==134||npc_event==135||npc_event==69||npc_event==63||npc_event==124||npc_event==50||npc_event==120||npc_event==51||npc_event==52){
  if(op==238){ff3_guest_set(npc_execution[2]);return 1;}
  if(op==250){story_destination=npc_execution[2];story_transition=128;return 1;}
 }else if(npc_event!=111&&(npc_event<130||npc_event>132)&&npc_event!=147&&npc_event!=173&&npc_event!=181&&npc_event!=193&&npc_event!=122&&npc_event!=115&&npc_event!=175&&npc_event!=194&&npc_event!=62&&npc_event!=148&&npc_event!=149&&field.map!=114&&(!field.map||field.map>17))return 0;
 if(op<192&&((op&15)==10||(op&15)==11||(op&15)>=14)){motion(op);return 1;}
 if(op>=192&&op<200){ff3_story_player(op);return 1;}
 if(op==204||op==205){
  if(ff3_game_state[11])ff3_guest_hide(op&1);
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
   /* Match the room loader's selection page after the spring has
    * borrowed the candle, lever and both pot slots in the manor. */
   if(!ff3_asset_read(&sel,graphic+(field.world>=2?256u:0u),&graphic,1)||!ff3_asset_open(FF3_NPC_GRAPHICS,graphic,&gfx)||
      !ff3_asset_read(&gfx,0,text_staging,256)){field.error=7;return 1;}
   ff3_text_copy(1,0x8000u+((uint16_t)i<<8),text_staging,256);
  }
  ff3_field_render(0);ff3_field_flush();SHOW_SPRITES;return 1;
 }
 return 0;
}

uint8_t ff3_town_accept(uint8_t op) BANKED {
 if(npc_world==3&&npc_event==12)return op==245||op==244;
 if(npc_world==3&&npc_event==146)return op==240||op==226||op==248||op==207||op==253;
 if(npc_world==3&&npc_event==83)
  return op<=199||op==204||op==238||op==241||op==242||op==245||op==247||op==248||op==252;
 if(npc_world==3&&(npc_event==145||npc_event==157))
  return op<192||op==208||op==209||op==226||op==240||op==248||op==252||op>=254;
 if(npc_world==3&&(npc_event==81||npc_event==82||(npc_event>=153&&npc_event<=156)||npc_event==35))
  return op<=199||op==201||op==208||op==209||op==216||op==226||(op>=240&&op<=245)||op==247||op==248||op>=250;
 if(npc_event==79)return op<192||(op>=192&&op<=201)||op==204||op==205||
  op==208||op==209||(op>=212&&op<=215)||op==217||op==222||op==226||op==232||
  op==238||op==241||op==242||op==244||(op>=247&&op<=249)||op==251||op==252||op==254;
 if(npc_event==22)return op==194||op==247;
 if(npc_event==18||npc_event==19)return op==248||op==239||op==252||op==251||op==242;
 if(npc_event==17)return op==224||op==225||op==239||op==243||op==248||op==252;
 if(npc_event==16||npc_event==20)return op==251;
 if(npc_event==40)return op==201||op==200||op==253||op==248||op==239||op==242;
 if(op<192)return 1;
 switch(op){
 case 200:case 201:return npc_event==58;
 case 209:return npc_event==77||npc_event==78||npc_event==198||npc_event==58|| npc_event==57||npc_event==176||npc_event==135||(npc_event>=53&&npc_event<=55);
 case 214:case 215:return npc_event==113||npc_event==175||npc_event==182||npc_event==126;
 case 249:return npc_event==124||npc_event==135;
 case 238:return npc_event==150||npc_event==136||npc_event==177||npc_event==135||npc_event==124|| npc_event==120||npc_event==50||npc_event==51||npc_event==52;
 case 243:return npc_event==135||npc_event==127;
 case 245:return npc_event==150||npc_event==151||npc_event==140||npc_event==141||npc_event==72||npc_event==207|| npc_event==136||npc_event==137||npc_event==177||npc_event==134||npc_event==111||npc_event==128||npc_event==129||npc_event==176||npc_event==124||npc_event==122|| npc_event==50||npc_event==120||npc_event==51;
 /* 2D/A674 restores the villagers with interleaved F4/F5 commands
  * after the ring. The preflight scans that continuation before F7. */
 case 244:return npc_event==50||npc_event==58||npc_event==207|| npc_event==136||npc_event==111||npc_event==128||npc_event==176||npc_event==122;
 case 247:return npc_event==141||npc_event==136||npc_event==134||npc_event==128||npc_event==50||npc_event==124;
 case 250:return npc_event==58||npc_event==72|| npc_event==67||npc_event==69||npc_event==63||npc_event==50||npc_event==124;
 case 192:case 193:case 194:case 195:case 196:case 197:case 198:case 199:case 204:case 205:
 case 208:case 210:case 211:case 212:case 213:case 223:case 254:
 case 226:case 231:case 232:case 239:case 240:case 241:case 242:
 case 246:case 248:case 252:case 255:return 1;
 default:return 0;
 }
}

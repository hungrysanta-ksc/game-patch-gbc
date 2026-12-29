/* 3D/AF68, AFFF, B10E. Share menu scratch and the existing hand.
 * The bag index survives the sale prompt. Only confirmation mutates it. */
enum { STORE=14, QUANTITY, WARES, SALE };
extern uint8_t shop_count,shop_type;
uint8_t ff3_merchant(uint8_t id) BANKED;
uint8_t ff3_stock(uint8_t n) BANKED;
uint32_t ff3_purse(void) BANKED;
uint32_t ff3_quote(uint8_t item,uint8_t count,uint8_t selling) BANKED;
uint8_t ff3_trade(uint8_t selling,uint8_t index,uint8_t n) BANKED;
uint16_t ff3_inn_price(void) BANKED;
static uint8_t units(void){return anchor==2?10:anchor?4:1;}
static void price(uint8_t x,uint8_t y,uint32_t v){
 static const uint32_t scale[]={1000000,100000,10000,1000,100,10,1};
 uint8_t i,d,seen=0;
 for(i=0;i<7;i++){
  d=0;while(v>=scale[i]){v-=scale[i];d++;}
  if(d||seen||i==6){cells(y)[x+i]=tile(128+d);seen=1;}
 }
}
uint8_t ff3_shop_eligible(uint8_t item) BANKED;
/* Reuse the leader's 16 tiles until close_menu reloads them. The last
 * twelve tiles follow the hand. Keep all four jump frames resident. */
static const uint8_t shop_jump[]={192,198,236,242};
static void shop_cursor(uint8_t x,uint8_t y,uint8_t mask){
 uint8_t page=_shadow_OAM_base==0xc0?0xdc:0xc0,*o=page==0xdc?field_oam:(uint8_t*)shadow_OAM;
 ff3_field_flush();memset(o,0,160);
 obj(o,x,y,232,3,4);
 if(mask!=255){
  uint8_t i;
  for(i=0;i<4;i++){
   uint8_t *p=o+16+24*i,j;
   portrait(p,i,phase>=18?88+i*18:24+i*32,24);
   if(!(actor&16)&&(mask&(1<<i))&&!(member(i)[2]&232))
    for(j=0;j<6;j++)p[4*j+2]=shop_jump[i]+j;
  }
 }
 ff3_field_publish(page,SCX_REG,SCY_REG);ff3_field_flush();
}
static void point_shop(void){
 uint8_t x=phase==STORE?action:anchor,y=7,mask=255;
 if(phase>=WARES){x=0;y=10+(pick&3)*2;}
 if(phase==WARES&&!action&&focus==11){mask=ff3_shop_eligible(ff3_stock(pick));actor=sys_time&16;}
 shop_cursor(x*48,y*8-1,mask);
}
uint8_t ff3_storage_input(uint8_t key) BANKED;
void ff3_storage_point(uint8_t x,uint8_t y,uint8_t mask) BANKED {shop_cursor(x,y,mask);}
void ff3_storage_row(uint8_t i,uint8_t id,uint8_t n) BANKED {
 bag_entry(2+(i&1)*10,7+((i>>1)*5>>1),id,n);
}
void ff3_storage_screen(uint8_t part,uint8_t message) BANKED {
 uint8_t i;
 if(part==1){upload();return;}
 if(part==2){sync_menu();SHOW_SPRITES;text_transfer_busy=0;return;}
 text_transfer_busy=1;cover();
 memset(text_cells,0,320);memset(text_lookup,0,256);text_cache_count=0;tile(255);
 box(4,0,16,3);label(5,1,356+message-0x51);
 box(0,6,20,12);
 if(phase==18){
  label(2,7,354);label(8,7,355);label(14,7,338);
 }else{
  label(1,4,354+action);
  number(5,4,1+(pick>>3),2);cells(4)[7]=tile(0xc7);
  i=phase==19?4:32;number(8,4,i,2);
 }
 /* 3C/80D9 order, with the four animated tiles first. */
 for(i=0;i<16;i++)cells(i>>2)[i&3]=111+(i>=8?i:(i&1)+((i&2)<<1)+((i&4)>>1));
}
static void shop_page(void){
 uint8_t i,k,y,id,n;
 text_transfer_busy=1;cover();
 memset(text_cells,0,320);memset(text_lookup,0,256);text_cache_count=0;tile(255);
 box(0,0,8,3);box(8,0,12,3);label(2,1,shop_type==2?350:332+shop_type-7);
 price(10,1,ff3_purse());label(17,1,341);
 box(0,3,20,3);box(0,6,20,3);box(0,9,20,9);
 if(shop_type==2){
  if(focus==10){
   price(1,4,ff3_inn_price());label(9,4,351);
   label(2,7,31);label(8,7,32);label(2,10,352);
  }else label(2,4,focus==16?348:353);
 }else{
 if(phase==SALE){
  price(1,4,ff3_quote(state[192+pick],anchor?state[224+pick]:1,1));label(9,4,346);
 }else if(phase!=WARES||action||focus!=11)label(2,4,332+focus);
 if(phase==STORE){
  for(i=0;i<3;i++)label(2+i*6,7,336+i);
 }else{
  number(2,7,1,1);label(3,7,339);
  if(action)label(8,7,340);
  else{number(8,7,4,1);label(9,7,339);number(14,7,10,2);label(16,7,339);}
  for(i=0;i<4;i++){
   k=(pick&252)+i;y=10+i*2;
   id=action?state[192+k]:ff3_stock(k);if(!id)continue;
   label(2,y,44+id);ff3_text_service();
   if(action){n=state[224+k];number(16,y,n,2);}
   else price(12,y,ff3_quote(id,units(),0));
  }
 }
 }
 ff3_text_service();upload();point_shop();sync_menu();SHOW_SPRITES;text_transfer_busy=0;
}
uint8_t ff3_shop_open(uint8_t id) BANKED {
 uint8_t i;
 if(id<252&&!ff3_merchant(id))return 0;
 /* E9E8 sends all four parts of a visible storage bird to B383.
  * The same cabin placement occurs on both world pages. */
 if(id>=252&&field.map!=180&&(field.world!=3||(field.map!=18&&field.map!=58)))return 0;
 ff3_field_flush();ff3_event_audio(0x97);
 HIDE_SPRITES;
 for(i=0;i<4;i++){
  pose(i);
  art(field_menu_characters+(uint16_t)(47+member(i)[0])*96,text_staging,96);
  ff3_text_copy(1,0x8000u+16u*shop_jump[i],text_staging,96);
 }
 art(field_menu_hand,text_staging,64);ff3_text_copy(1,0x8e80,text_staging,64);
 if(id>=252)return ff3_storage_input(255);
 /* An inn has no quantity selector. Keep the selected object ID in
  * that same byte until 8ED0 resumes its script after confirmation. */
 phase=STORE;focus=10;pick=action=field_menu_message=0;anchor=shop_type==2?id:0;
 shop_page();return 1;
}
static void shop_input(uint8_t key){
 uint8_t old=pick,id;
 if(!key){
  if(phase==WARES&&!action&&focus==11&&actor!=(sys_time&16))point_shop();
  return;
 }
 if(shop_type==2){
  if(key&(J_A|J_B)){
   ff3_event_audio(0x85);
   if(focus==10&&!action&&!(key&J_B)){
    focus=ff3_purse()<ff3_inn_price()?16:12;shop_page();return;
   }
   close_menu();
   if(focus==12&&ff3_npc_start(field.world,anchor,state)&&npc_active){
    uint32_t gil=ff3_purse()-ff3_inn_price();
    state[28]=gil;state[29]=gil>>8;state[30]=gil>>16;
    for(id=0;id<4;id++){
     uint8_t *m=member(id);
     if(!(m[2]&192)){m[12]=m[14];m[13]=m[15];}
    }
    field.mode=3;
   }
  }else if(focus==10&&(key&15)){action^=1;point_shop();}
  return;
 }
 if(key&(J_A|J_B)){
  ff3_event_audio(0x85);
  if(key&J_B){
   if(phase==STORE){close_menu();return;}
   phase--;if(phase!=WARES)pick=0;
   focus=phase==STORE?10:action?(phase==QUANTITY?17:13):11;
  }else if(phase==STORE){
   if(action==2){close_menu();return;}
   phase=QUANTITY;anchor=pick=0;focus=action?17:11;
  }else if(phase==QUANTITY){phase=WARES;focus=action?13:11;}
  else if(action&&phase==WARES){
   id=state[192+pick];
   if(!id||(id>=154&&id<164)||id==246||id==247)return;
   phase=SALE;
  }else{
   focus=ff3_trade(action,pick,action?anchor:units());phase=WARES;
  }
 }else if(key&(J_LEFT|J_RIGHT|J_UP|J_DOWN)){
  if(phase==STORE){action=move(key,action,3,1);point_shop();return;}
  if(phase==QUANTITY)anchor=move(key,anchor,action?2:3,1);
  if(phase==WARES){
   pick=move(key,pick,action?32:shop_count,1);
   if(!action&&focus!=11)focus=11;
   else if((old>>2)==(pick>>2)){point_shop();return;}
  }
  if(phase==SALE)return;
 }else return;
 shop_page();
}

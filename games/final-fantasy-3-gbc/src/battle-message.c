#pragma bank 44
#include <string.h>
#include "battle-message.h"
#ifdef FF3_SCENE_LAYOUT
#include "battle-victory.h"
#ifdef FF3_PAIRED
#include <stddef.h>
#include "memory.h"
#include "battle-fight.h"
#include "battle-job-text.h"
#endif
#include "battle-end.h"
#endif
#include "battle-live-ui.h"
#include "live-ui-assets.h"
void ff3_party_copy(uint8_t bank,const void*source,void*dest,uint16_t n) NONBANKED;
volatile uint8_t message_request;
uint8_t message_input[10],message_names[24],message_monsters[12];
uint8_t message_error,message_wait,message_rewind;
uint16_t message_source;
static uint8_t packet[18];
/* 9205 reads an indexed string. The regional build has sparse IDs:
 * search its ordered directory without paging bank 43 for every name. */
static uint8_t lookup(uint16_t id,uint8_t *record){
#ifdef FF3_WORLD
 /* A full paired directory can exceed 255 records. IDs and offsets in
  * the source remain 16-bit, while glyph and message lengths stay bytes. */
 uint16_t i,lo=0,hi=LIVE_MESSAGE_COUNT;
 while(lo<hi){
  uint16_t key;
  i=lo+((hi-lo)>>1);
  ff3_party_copy(43,live_ui_message_index+(uint16_t)i*5,record,5);
  key=record[0]|((uint16_t)record[1]<<8);
  if(key==id)return 1;
  if(key<id)lo=i+1;else hi=i;
 }
#else
 uint8_t i;
 for(i=0;i<LIVE_MESSAGE_COUNT;i++){
  ff3_party_copy(43,live_ui_message_index+(uint16_t)i*5,record,5);
  if((record[0]|((uint16_t)record[1]<<8))==id)return 1;
 }
#endif
 return 0;
}
/* 95E1..9647: preserve leading blanks, the zero digit, and the original
 * four-position HP slice even when a supplied 16-bit value exceeds 9999. */
static void decimal(uint16_t value,uint8_t*out){uint16_t divisor=10000;uint8_t i,d,seen=0;
 for(i=0;i<5;i++){d=0;while(value>=divisor){value-=divisor;d++;}if(d||i==4)seen=1;out[i]=seen?LIVE_MESSAGE_DIGIT+d:0;divisor/=10;}
}
void ff3_message_reset(void) BANKED {uint8_t i;message_request=message_error=message_wait=message_rewind=0;message_source=65535;for(i=0;i<4;i++)ff3_party_copy(43,live_ui_seed+i*15,message_names+i*6,6);memset(message_monsters,255,12);}
void ff3_message_update(void) BANKED {uint8_t op=message_input[0],v=message_input[1],i,n=0,party=255,hits=0,t,record[5],digits[5],width=0,advance;uint16_t id=65535,at;
 message_error=message_wait=message_rewind=0;message_source=65535;
 memset(packet,0,sizeof(packet));packet[0]=1;
 if(op<5){
  if(op==3&&message_input[3]!=255){message_rewind=message_input[4]?5:4;goto done;}
  if(v==255)goto done;packet[0]=2;packet[1]=op;
 }else if(op==5||op==7){
  if(v==255)goto done;packet[1]=op==5?0:2;
  if(v<128){if(v>=4)goto invalid;party=v;}
  else {v&=127;if(op==7&&v==8)id=0x636;else {if(v>=8)goto invalid;
   /* 34/9191: a clone can reserve a now-empty slot (A9CE).
    * Type $ff would index $7d6b+$ff, the unused $ff numeral
    * at $7e6a. Take 919A -> 91CB without indexing outside. */
   if(op==7&&message_monsters[v]==255)goto done;
   if(message_monsters[v]>=4)goto invalid;
   v=message_monsters[8+message_monsters[v]];if(op==7&&v==255)goto done;id=0x520+v;}}
 }else if(op==6){packet[1]=1;
  if(message_input[2])id=0x400+v;
  else if(v==255)goto done;
  else if(v>=128)id=0x4c8+v-128;
  else if(!v)id=0x629;
  else if(v<0x21){id=0x633;hits=v;}
  else if(v<0x39)id=0x520+(uint8_t)(v+0xc6);
  else if(v<0x52)id=0x620+v-0x39;
  else id=0x100+v-0x46;
 }else if(op==8){if(v==255)goto done;packet[1]=3;id=0x100+(uint8_t)(v+12);
 }else if(op==9){if(v==255)goto done;if(v>=144)goto invalid;ff3_party_copy(43,live_ui_message_types+(v>>1),&t,1);t=v&1?t&15:t>>4;if(t>1){
#ifdef FF3_SCENE_LAYOUT
#ifdef FF3_PAIRED
   if(!(message_input[4]==1&&(v==63||v==41)))
#endif
   if(FF3_VICTORY->message!=v||!((t==3&&(v==45||v==46||v==64))||(t==4&&v==41))){message_error=2;goto done;}
#else
   message_error=2;goto done;
#endif
  }message_wait=!!t;packet[1]=4;id=0x620+v;
 }else if(op==15){if(v>=4)goto invalid;if(message_input[9]!=255){message_error=2;goto done;}packet[0]=3;packet[1]=v;party=v;
 }else goto invalid;
 message_source=id;
 if(party!=255){memcpy(packet+3,message_names+party*6,6);n=6;
  if(op==15){decimal(message_input[5]|((uint16_t)message_input[6]<<8),digits);memcpy(packet+9,digits+1,4);packet[13]=LIVE_MESSAGE_SLASH;decimal(message_input[7]|((uint16_t)message_input[8]<<8),digits);memcpy(packet+14,digits+1,4);n=15;}
#ifdef FF3_SCENE_LAYOUT
 }else if(op==6&&id>=0x4c8&&id<0x500){
  /* A367 sends the spell name. Use B74A's existing five-byte row
   * instead of appending a second set of names to the 8-bit directory. */
  ff3_party_copy(43,live_ui_book+(id-0x4c8)*5,packet+3,5);
  for(n=0;n<5&&packet[3+n];n++);
  if(n<2)goto invalid;
  packet[17]=2;
#endif
#ifdef FF3_WORLD
 }else if(op==6&&(id==0x627||id==0x628||(id>=0x62b&&id<=0x632))){
  /* $0629 is Miss, not the automatic landing action. */
  ff3_party_copy(43,live_ui_menu_labels+(id-0x620)*5,packet+2,5);
  n=packet[2];if(!n||n>4)goto invalid;
#endif
#ifdef FF3_PAIRED
 }else if(op==9&&message_input[4]==1&&(v==41||v==63)){
  /* $7E93+10 belongs to the resolved action, not victory's drop. */
  if(!ff3_wram_copy(5,832+offsetof(Ff3Fight,messages)+10,record,4,0))goto invalid;
  if(v==41){
   i=job_items[record[0]];if(i==255)goto invalid;
   n=job_text[i][0];memcpy(packet+3,job_text[i]+1,n);packet[17]=1;
  }else{
   for(t=0;t<4;t+=2){
    if(t)packet[3+n++]=LIVE_MESSAGE_SLASH;
    decimal(record[t]|((uint16_t)record[t+1]<<8),digits);
    for(i=0;!digits[i];i++);
    memcpy(packet+3+n,digits+i,5-i);n+=5-i;
   }
  }
 }else if(op==6&&id>=0x500&&id<0x518&&job_special[id-0x500]!=255){
  i=job_special[id-0x500];n=job_text[i][0];memcpy(packet+3,job_text[i]+1,n);packet[17]=1;
 }else if(op==8&&v<20&&job_status[v]!=255){
  i=job_status[v];n=job_text[i][0];memcpy(packet+3,job_text[i]+1,n);packet[17]=1;
 }else if((op==6&&id>=0x518&&id<=0x51f)||(op==9&&(v==111||(v<80&&job_keys[v]!=255)))){
  i=job_keys[op==6?id-0x518+80:v==111?88:v];if(i==255)goto invalid;
  n=job_text[i][0];memcpy(packet+3,job_text[i]+1,n);packet[17]=1;
#endif
 }else if(id!=65535){
  if(!lookup(id,record)){message_error=3;goto done;}n=record[4];
#ifdef FF3_PAIRED
  /* 0520 names carry the resident page in the length byte. */
  if(n&128){n&=127;packet[17]=3;}
  else if(n&64){n&=63;packet[17]=4;}
#endif
  at=record[2]|((uint16_t)record[3]<<8);
#ifdef FF3_SCENE_LAYOUT
  if(op==9&&t==3){
   decimal(FF3_VICTORY->value,digits);
   for(i=0;i<5&&!digits[i];i++);
   if(n+5-i>14){message_error=4;goto done;}
   memcpy(packet+3,digits+i,5-i);ff3_party_copy(43,live_ui_message_words+at,packet+8-i,n);n+=5-i;
  }else if(op==9&&t==4){
   uint16_t item=0x400+FF3_VICTORY->value;
   ff3_party_copy(43,live_ui_message_words+at,packet+3,n);
   if(!lookup(item,record)){message_error=4;goto done;}
#ifdef FF3_PAIRED
   /* Prefix and drop share the latched item page, including on redraw. */
   if(!(record[4]&64)||packet[17]!=4)goto invalid;
   record[4]&=63;
   if(n+record[4]>=14)goto invalid;
#endif
   if(n+record[4]>14){message_error=4;goto done;}
   ff3_party_copy(43,live_ui_message_words+record[2]+((uint16_t)record[3]<<8),packet+3+n,record[4]);n+=record[4];
  }else
#endif
  {
  if(hits){decimal(hits,digits);packet[3]=digits[3];packet[4]=digits[4];}
  if(n+(hits?2:0)>14){message_error=4;goto done;}ff3_party_copy(43,live_ui_message_words+at,packet+3+(hits?2:0),n);n+=hits?2:0;
  }
 }
 packet[2]=n;
 for(i=0;i<n;i++){if(packet[3+i]>=LIVE_UI_GLYPHS)goto invalid;ff3_party_copy(43,live_ui_advances+packet[3+i],&advance,1);width+=advance;}
 if(FF3_TIGHT_NAME(packet[1],n))width-=n;
 if(packet[0]==1){ff3_party_copy(43,live_ui_rect+(uint16_t)(packet[1]+1)*6+2,&advance,1);
#ifdef FF3_SCENE_LAYOUT
  if(FF3_WIDE_NAME(packet[1],n)||(packet[1]==1&&width>advance-7))ff3_party_copy(43,live_ui_rect+38,&advance,1);
#endif
  if(width>advance-7){message_error=4;goto done;}}
 memcpy(live_ui_input,packet,18);live_ui_request=1;ff3_live_ui_update();goto done;
invalid:message_error=1;
done:message_request=0;
}

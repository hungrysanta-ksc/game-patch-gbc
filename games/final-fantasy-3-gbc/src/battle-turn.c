#ifndef STATE_HOST
#pragma bank 118
#endif
#include "battle-turn.h"
#include "battle-ailment.h"
#include "battle-animation-assets.h"
#include <string.h>
void ff3_turn_begin(Ff3BattleResult*s) FF3_STATE_BANKED {
 uint8_t i,*r;for(i=0;i<12;i++){r=s->records[i];r[44]&=231;if(!(r[2]&1))memset(r+46,0,3);}
}
uint8_t ff3_turn_poison(Ff3BattleResult*s,uint8_t*numbers) FF3_STATE_BANKED {
 uint8_t i,n=0;memset(numbers,255,32);
 for(i=0;i<4;i++)n+=ff3_ailment_poison(s->records[i],numbers+16+i*2);
 for(i=0;i<8;i++){n+=ff3_ailment_poison(s->records[i+4],numbers+i*2);s->dead[i]=s->records[i+4][1];}
 if(n){s->script=5;s->message=65;}return n;
}
uint8_t ff3_turn_rows(Ff3BattleResult*s,uint8_t layout) FF3_STATE_BANKED {
 uint8_t i,back=255,mask=0,row;uint16_t rows;
 if(layout>=10)return 0;
 for(i=0;i<8;i++)if(s->types[i]>3&&s->types[i]!=255)return 0;
 rows=((uint16_t)ff3_anim_rows[layout*2]<<8)|ff3_anim_rows[layout*2+1];
 /* 86EA scans from slot 7; the first two occupied depth rows are front.
  * 86C9 returns at the first back-row slot, not after testing every slot. */
 for(i=8;i;i--)if(s->types[i-1]!=255){back=((rows>>((8-i)*2))&3)-2;break;}
 if(!i)return 0;
 for(;i;i--)if(s->types[i-1]!=255){row=(rows>>((8-i)*2))&3;if(row==back)break;mask|=128>>(i-1);}
 for(i=0;i<8;i++)s->records[i+4][51]=(s->records[i+4][51]&254)|!(mask&(128>>i));return 1;
}
static uint8_t roll(FF3BattleRng*r,uint8_t selector,uint8_t high){uint8_t n;
#ifdef FF3_SCENE_LAYOUT
 /* NES sound continues through NMI while 9777/8F57 calculate the order.
  * Our timer only consumes prepared packets: yield between original draws
  * so a long sort/AI call cannot leave the foreground producer starved. */
 extern void ff3_native_service(void) NONBANKED;ff3_native_service();
#endif
 ff3_battle_random(r,selector,0,high,&n);return n;}
static uint8_t eligible(const uint8_t*r){return !(r[1]&192)&&!(r[2]&1);}
uint8_t ff3_turn_auto(Ff3BattleResult*s,FF3BattleRng*rng,uint8_t actor) FF3_STATE_BANKED {
 uint8_t target,*r;if(actor>=4||s->result)return 0;r=s->records[actor];
 if((r[1]&192)||!(r[2]&224))return 0;
 if(!(r[2]&32)){r[46]=1;return 1;} /* A67E preserves old target bytes. */
 for(target=0;target<4&&!eligible(s->records[target]);target++);
 if(target==4)return 0; /* Reject the source's nonterminating invalid state. */
 do{target=roll(rng,1,3);}while(!eligible(s->records[target]));
 r[46]=4;r[47]=128>>target;r[48]=0;return 1;
}
uint8_t ff3_turn_enemies(Ff3BattleResult*s,FF3BattleRng*rng) FF3_STATE_BANKED {
 uint8_t i,j,level=255,confused,seen,previous,target,*r;
 if(s->result)return 0;
 if(s->first&1)return 1; /* 34/8081: skip entire call on first strike. */
 for(i=4;i<12;i++){
  r=s->records[i];if((r[1]&232)||((r[2]&224)&&!(r[2]&32)))continue;
  /* A7E9 special scripts need the additional attack cursor. A7C5
   * checks monster IDs separately from the boss flag at A789. */
  if(r[55])return 0;
#ifdef FF3_SCENE_LAYOUT
  {
   extern uint8_t message_monsters[12];
   j=s->types[i-4];if(j>3)return 0;
   j=message_monsters[8+j];if(j==0xd2||j==0xb4)return 0;
  }
#endif
  if(r[2]&32){for(j=0;j<8&&s->types[j]==255;j++);if(j==8)return 0;}
 }
 for(i=0;i<4;i++)if(s->records[i][0]<level)level=s->records[i][0];
 for(i=4;i<12;i++){
  r=s->records[i];r[44]&=239;r[47]=r[48]=0;
  if(r[1]&232){r[46]=0;continue;}
  confused=r[2]&32;
  if((r[2]&224)&&!confused){r[46]=1;continue;}
  if(!confused&&(uint8_t)(r[0]+15)<level&&!(s->flags&129)&&roll(rng,1,100)>=r[34]){r[46]=6;continue;}
  if(confused){do{target=roll(rng,1,7);}while(s->types[target]==255);r[48]=128;r[47]=128>>target;r[46]=4;continue;}
  seen=0;
  do{
   /* A812 consumes RNG0 for the excluded first draw; A81F retries RNG1.
    * Removing this apparently redundant draw changes every later action. */
   previous=roll(rng,0,3);do{target=roll(rng,1,3);}while(target==previous);
   if(eligible(s->records[target])){r[47]=128>>target;break;}
   seen|=128>>target;
  }while(seen!=240);
  r[46]=r[47]?4:0;
 }
 return 1;
}
/* 34/8F57 descending quicksort, including swaps of equal keys. A stable
 * library sort changes tied agility/random ordering. Max recursion: 12. */
static void sort(uint8_t*k,uint8_t*ids,int8_t lo,int8_t hi){int8_t a=lo,b=hi;uint8_t pivot=k[lo],v;
 while(a<=b){while(k[b]<pivot)b--;while(k[a]>pivot)a++;if(a>b)break;
  v=k[b];k[b]=k[a];k[a]=v;v=ids[b];ids[b]=ids[a];ids[a]=v;b--;a++;
 }
 if(b>lo)sort(k,ids,lo,b);if(a<hi)sort(k,ids,a,hi);
}
void ff3_turn_order(const Ff3BattleResult*s,FF3BattleRng*rng,Ff3Turn*t) FF3_STATE_BANKED {
 uint8_t keys[12],ids[12],i,j=0,a;
 for(i=0;i<12;i++){keys[i]=roll(rng,1,255);ids[i]=i;}sort(keys,ids,0,11);
 for(i=0;i<12;i++)t->order[i]=ids[i]|128;
 for(i=0;i<4;i++){keys[i]=roll(rng,1,(uint8_t)(t->agility[i]*2))+t->agility[i];ids[i]=i;}sort(keys,ids,0,3);
 for(i=0;i<12;i++)if(t->order[i]>=136)t->order[i]=ids[j++];
 for(i=0,j=0;i<12;i++){a=t->order[i];if(a&128){if(s->records[4+(a&7)][1]&232)continue;}else if(s->records[a][1]&192)continue;t->order[j++]=a;}
 t->order[j]=255;
}

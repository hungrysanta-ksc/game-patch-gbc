#ifndef STATE_HOST
#pragma bank 120
#endif
#include <string.h>
#include "battle-command-cast.h"
#include "command-cast-assets.h"
#include "inventory.h"
#ifdef FF3_WORLD
extern volatile uint16_t scene_formation;
#define RESERVE_COMMAND
#include "world-extra.h"
/* AF77/B065 consumes an accuracy roll before B936. A4FE owns a
 * fresh record, but the presentation slot stays empty until B93A. */
static uint8_t reinforce(Ff3BattleResult*s,FF3BattleRng*rng,Ff3Fight*f,Ff3BattleCommand*c,Ff3StatusCast*v){
 uint8_t i,n,first,*a=s->records[s->actor];
 memset(c,0,sizeof(*c));memset(v,0,sizeof(*v));memset(f,0,sizeof(*f));
 memset(s->actor_status,0,32);memset(f->messages,255,20);memset(v->messages,255,20);
 memset(f->target_number,255,4);memset(v->numbers,255,32);
 f->split_id=f->status_message=v->status_message=c->target=c->sub_name=255;
 c->effect=v->effect=20;c->attacker=s->actor+124;c->flags=192;
 s->script=1;s->escape=0;s->target=128;a[44]&=231;
 v->spell=72;memcpy(v->properties,cast_properties+576,8);
 ff3_battle_random(rng,1,0,99,&n);
 for(i=0;i<6&&s->types[i]!=255;i++);
 if(i==6){
  c->name=c->mask=v->mask=255;v->hit=c->hit=a[47];v->messages[0]=f->messages[0]=68;
  return 1;
 }
 first=rng->counter[1];
 do{ff3_battle_random(rng,1,0,3,&n);if(!n&&first==rng->counter[1])return 0;}while(!n);
 s->dead[i]=0;memcpy(s->records[4+i],reserve_record+(scene_formation==340?64:0),64);s->records[4+i][44]=128+i;
 c->mask=v->mask=n;c->name=200;c->hit=v->hit=1;
 return 1;
}
#endif
#include "episode-item.h"
uint8_t ff3_command_reservations(Ff3BattleResult*s,uint8_t*bag,uint8_t*running) FF3_STATE_BANKED {
 uint8_t i,used,equipped,count=0,pending[64];memcpy(pending,bag,64);
 /* Reuse selection's original return owner. Stage the 64-byte canonical
  * bag so a corrupt full-bag reservation cannot partially return a round. */
 for(i=0;i<4;i++){used=s->records[i][63];equipped=s->records[i][62];
  if(!ff3_inventory_return(pending,&used,&equipped))return 0;
  if(s->records[i][46]==6||s->records[i][46]==7)count++;
 }
 memcpy(bag,pending,64);for(i=0;i<4;i++)if(s->records[i][63])s->records[i][62]=s->records[i][63]=0;
 *running=count;return 1;
}
/* 34/9FD6 -> 35/A101. Resolve after the turn status gate. The
 * reservation has no user-selected target. Restore the RNG cursor so
 * an impossible random draw cannot partially commit the action. */
static uint8_t prepare_summon(Ff3BattleResult*s,FF3BattleRng*r,Ff3BattleCommand*c,Ff3StatusCast*v,const uint8_t*party,uint8_t level){
 uint8_t *a=s->records[s->actor],job,i=0,kind=2,flags,mask,start,draw;
 if(!party||level>=8||a[46]!=255-level*7||a[47]||a[48]||!a[7+level])return 0;
 job=party[(uint16_t)s->actor*64];
 if(job!=19&&job!=20){
  ff3_battle_random(r,1,0,99,&draw);kind=draw>=50;
 }
 memset(v,0,sizeof(*v));v->spell=91+level*3+kind;
 memcpy(v->properties,cast_properties+(uint16_t)v->spell*8,8);
 if(v->properties[5]&128){mask=240;flags=64;}
 else if(v->properties[5]&64){mask=255;flags=192;}
 else{
  start=r->counter[1];
  do{
   ff3_battle_random(r,1,0,7,&i);
   if(!(s->records[4+i][1]&224))break;
   if(start==r->counter[1]){r->counter[1]=start-(job!=19&&job!=20);return 0;}
  }while(1);
  mask=128>>i;flags=128;
 }
 a[7+level]--;a[47]=128>>s->actor; /* 9E9F self before the recursive call */
 memset(s->actor_status,0,32);s->target=flags;s->escape=0;s->script=1;
 v->mask=ff3_status_targets(s,mask,flags&128,v->spell,0);
 memset(c,0,sizeof(*c));c->attacker=s->actor;c->flags=(flags&128)?64:0;
 c->target=(flags&64)?136:128+i;c->name=33+v->spell-91;return 1;
}
/* The validation copy belongs only to ordinary A367/A3BB. Release it
 * before AF77, and never hold it underneath the recursive A101 summon. */
static uint8_t stage_cast(Ff3BattleResult*s,Ff3StatusCast*v,const uint8_t*party,uint8_t id,uint8_t item,uint8_t cmd,uint8_t hits,uint8_t mask,uint8_t none){
 Ff3StatusCast candidate;
 memset(&candidate,0,sizeof(candidate));candidate.spell=id;candidate.item=item;candidate.item_id=item?FF3_ITEM_EFFECT(cmd):0;candidate.item_hits=hits;candidate.mask=mask;
 if(!none){if(id>=115)return 0;memcpy(candidate.properties,cast_properties+(uint16_t)id*8,8);
  if(!ff3_status_cast_valid(s,&candidate,party))return 0;
 }
 memcpy(v,&candidate,sizeof(*v));return 1;
}
uint8_t ff3_command_cast(Ff3BattleResult*s,FF3BattleRng*rng,Ff3Fight*f,Ff3BattleCommand*c,Ff3StatusCast*v,uint8_t*bag,uint8_t level,const uint8_t*party) FF3_STATE_BANKED {
 uint8_t*a,cmd,item,id,hits=0,slot=255,i,t,none=0,debit=0,mask,flags,summoned=0;
 if(s->actor>=12||s->result)return 0;a=s->records[s->actor];cmd=a[46];mask=a[47];flags=a[48];
 if(s->actor<4&&!(a[44]&24)&&(a[44]&135)==s->actor&&cmd>=206&&(cmd-206)%7==0&&!(a[1]&192)&&!(a[2]&225)){
  /* A101 selects the summon before entering AF77. Release the job,
   * mask and draw temporaries before nested evasion and audio service. */
  if(!prepare_summon(s,rng,c,v,party,level))return 0;
  id=v->spell;summoned=1;goto resolve;
 }
 /* 9E9F reserves the actor itself only at execution. A7E4 has no target. */
 if(s->actor>=4&&cmd==77&&(a[44]&159)==s->actor+140&&!(a[1]&192)&&!(a[2]&193)&&!mask&&!flags){
  mask=a[47]=128>>(s->actor-4);flags=a[48]=128;
 }
 /* A943 already redirected a confused monster's spell. $9E84 only
  * cancels sleep/paralysis. Keep rejecting impossible jump requests
  * and raw party confusion before the BF17 owner has resolved it. */
 if((a[1]&192)||(a[2]&(s->actor>=4?193:225))||!mask||(flags&63)||(!(flags&128)&&(mask&15))||(a[44]&135)!=(s->actor<4?s->actor:s->actor+124))return 0;
#ifdef FF3_WORLD
 if(s->actor>=4&&cmd==72&&(a[44]&16)&&flags==128)return reinforce(s,rng,f,c,v);
#endif
 if(a[44]&16){item=0;id=cmd;}
 else if(a[44]&8){item=1;id=FF3_ITEM_EFFECT(cmd);}
 else if(cmd>=200){item=0;id=cmd-200;if(s->actor<4){if(level>=8||((cmd-206)%7==0&&cmd>=206))return 0;debit=1;}}
 else return 0;
 if(item){
  if(!id||(id>=87&&id<152)||id>=200)return 0;
  if(id<87){id=cast_weapons[(uint16_t)id*8+4]&127;hits=1;none=id==127;}
  else{id=cast_items[id-152];none=id==127||((s->flags&16)&&cmd==173);
   if(!none){for(i=0;i<32;i++)if(bag[i]==cmd){slot=i;break;}if(slot==255)return 0;hits=FF3_ITEM_EFFECT(cmd)<166?0:cast_item_hits[FF3_ITEM_EFFECT(cmd)-166];}}
 }
 if(!stage_cast(s,v,party,id,item,cmd,hits,mask,none))return 0;
 /* 9F33 -> A367/A3BB -> A65E -> AF77. Validate once, then preserve
  * original MP-before-filter / inventory-after-filter ordering. */

 if(debit)a[7+level]--;
 v->mask=ff3_status_targets(s,mask,flags&128,item?FF3_ITEM_EFFECT(cmd):id,item);
 if(slot!=255){if(!--bag[slot+32])bag[slot]=0;}
 memset(c,0,sizeof(*c));c->effect=20;c->attacker=s->actor<4?s->actor:s->actor+124;c->flags=(s->actor>=4?128:0)|((flags&128)?64:0);
 for(t=0;!(mask&(128>>t));t++);c->target=(flags&64)?136:((flags&128)?128+t:t);c->name=item?cmd:id|128;c->sub_name=255;c->mask=c->hit=mask;
 memset(s->actor_status,0,32);s->target=flags;s->escape=0;s->script=1;
 memset(f,0,sizeof(*f));memset(f->messages,255,20);memset(f->target_number,255,4);f->split_id=f->status_message=255;
 if(none){v->hit=c->mask=c->hit=v->mask;v->effect=c->effect=24;v->status_message=255;memset(v->numbers,255,32);memset(v->messages,255,20);v->messages[0]=f->messages[0]=81;return 1;}
resolve:
 ff3_status_cast_calculate(s,rng,f,v,party);
 if(summoned){
  c->sub_name=v->status_message;c->mask=v->mask;c->hit=v->hit;c->effect=v->effect;
  memcpy(f->messages,v->messages,20);f->split_id=255;return v->effect!=255;
 }
 if(v->effect==255){
  /* Records and RNG are local to the caller until publication. The bag
   * alone points into the live game state. Roll back its debit on failure. */
  if(slot!=255){bag[slot]=cmd;bag[slot+32]++;}
  return 0;
 }
 if((id==77||id==78)&&v->effect==20)c->target=255;
#ifdef FF3_WORLD
 if((id==67||id==78)&&v->messages[0]==68)c->target=c->name=255;
#endif
 c->effect=v->effect;c->mask=v->mask;c->hit=v->hit;c->sub_name=v->status_message;
 memcpy(f->messages,v->messages,20);f->split_id=255;f->critical=0;return 1;
}

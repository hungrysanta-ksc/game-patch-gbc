#ifndef STATE_HOST
#pragma bank 72
#endif
#include <string.h>
#include "battle-job.h"
#include "battle-job-assets.h"

/* ABA4..AC64. Two independent A564 rolls. The persistent inventory is
 * split into IDs and quantities here, interleaved at $60C0 on NES.
 * A full existing stack fails before scanning vacancies. */
static uint8_t steal(FF3BattleRng*rng,uint8_t*bag,const uint8_t*r,const uint8_t*t){
 uint8_t i,v,id;
 if(!(t[44]&128))return 0;
 ff3_battle_random(rng,1,0,255,&v);
 if(v>=(uint8_t)(r[0]+r[15])||(t[1]&232))return 0;
 ff3_battle_random(rng,1,0,255,&v);
 i=v<48?0:v<96?1:v<144?2:3;
 id=job_steal_items[(t[54]&31)*4+i];
 if(!id)return 0;
 for(i=0;i<32;i++)if(bag[i]==id){
  if((uint8_t)(bag[32+i]+1)>=100)return 0;
  bag[32+i]++;return id;
 }
 for(i=0;i<32;i++)if(!bag[i]){bag[i]=id;bag[32+i]++;return id;}
 return 0;
}

uint8_t ff3_job_execute(Ff3BattleResult*s,FF3BattleRng*rng,Ff3Fight*f,Ff3BattleCommand*c,uint8_t*bag) FF3_STATE_BANKED {
 uint8_t a=s->actor,i,j,cmd,mask,*r,*t,v,*m=f->messages;
 if(a>=4||s->result)return 0;
 r=s->records[a];cmd=r[46];mask=r[47];
 if((r[44]&159)!=a||(r[1]&192)||(r[2]&192))return 0;
 if(cmd!=8&&cmd!=9&&(cmd<12||cmd>18))return 0;
 if(cmd==14&&!bag)return 0;
 if(cmd==15||cmd>=17){if(mask)return 0;}
 else{
  if(!mask||(mask&(mask-1))||(r[48]&127)||(!(r[48]&128)&&(cmd<=9||(mask&15))))return 0;
  if(cmd==9)return 2;
  if(cmd==16)for(i=0;i<2;i++)if(f->equipment[i]>=70&&f->equipment[i]<74)return 2;
 }
 /* 8213 -> 9E93. With no selected target, 9F87 fills both the
  * action tuple and the two independently owned graphics masks. */
 if(!mask){r[47]=mask=128>>a;r[48]=0;}
 memset(c,0,sizeof(*c));c->effect=cmd;c->attacker=a;c->mask=c->hit=mask;c->sub_name=255;
 for(i=0;!(r[47]&(128>>i));i++);
 s->target=r[48];c->target=i|s->target;c->flags=s->target>>1;
 t=s->records[i+(s->target?4:0)];
 memset(s->actor_status,0,32);s->escape=0;s->script=1;
 memset(m,255,20);f->message_count=f->critical=0;
 memset(f->actual_hits,0,4);memset(f->target_number,255,4);f->split_id=f->status_message=255;
 c->name=57+cmd;
 switch(cmd){
 case 8: /* A9D8: landing is an automatic action for the next round. */
  if(r[1]&40){c->effect=24;m[0]=59;break;}
  r[39]=2;s->actor_status[2*a+1]=1;r[46]=9;break;
 case 12: /* AB73 */
  c->effect=24;memcpy(m+10,t+3,4);m[0]=(t[1]&128)?59:63;break;
 case 13: /* AB0C: ASL shifts A, then TYA on the first match replaces
           * the accumulator. An enemy with multiple weaknesses still
           * reports just its first set bit among bits 7..1. */
  c->effect=24;
  if(t[1]&128){m[0]=59;break;}
  for(j=0;j<7&&!(t[18]&(128>>j));j++);
  m[0]=j==7?67:72+j;f->message_count=1;break;
 case 14:
  c->effect=24;v=steal(rng,bag,r,t);m[0]=v?41:53;if(v)m[10]=v;break;
 case 15: /* AC6F. Third charge halves current HP, truncating toward zero. */
  if(r[1]&40){m[0]=59;break;}
  if(++r[39]>=3){
   r[39]=0;r[3]=(r[3]>>1)|(r[4]<<7);r[4]>>=1;
   if(!(r[3]|r[4]))s->actor_status[2*a]=128;
   f->critical=1;m[0]=47;
  }
  break;
 case 16: /* ACD5 without a harp */
  c->effect=24;c->name=255;m[0]=66;break;
 case 17: /* AD16. Compute ONCE from slot zero and write all eight. */
  if(s->flags&1){m[0]=59;break;}
  v=s->records[4][0];v=v<3?0:v-3;
  for(i=4;i<12;i++)s->records[i][0]=v;
  m[0]=50;c->target=255;break;
 case 18: /* AD75: the saturating branch also overwrites $78D8. */
  m[0]=49;
  for(i=0;i<4;i++){
   v=s->records[i][25];if(v>=246)c->target=v=255;else v+=10;
   s->records[i][25]=v;
  }
  break;
 }
 return 1;
}

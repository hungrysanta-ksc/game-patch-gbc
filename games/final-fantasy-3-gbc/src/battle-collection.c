#ifndef STATE_HOST
#pragma bank 118
#endif
#include <string.h>
#include "battle-collection.h"
#include "battle-context.h"
#include "battle-command-cast.h"
#include "inventory.h"
#include "episode-item.h"
static void project(const Ff3BattleResult*s,const Ff3Fight*f,Ff3Party*p){uint8_t i,view[2];
 for(i=0;i<4;i++){const uint8_t*r=s->records[i];p->status1[i]=r[1];p->status2[i]=r[2];
  ff3_status_normalize(r[1],r[2],view);p->display[i]=view[0];p->defense[i]=r[35];p->saved[i]=f->defending[i];
  p->flags[i]=r[44];p->used[i]=r[63];memcpy(p->action+i*3,r+46,3);
 }
}
uint8_t ff3_collection(Ff3BattleResult*s,Ff3Fight*f,uint8_t*bag,Ff3Party*ui,uint8_t op,const uint8_t*args) FF3_STATE_BANKED {
 Ff3Party p;uint8_t i,equipped;
 if(s->result||(op>6&&op!=9)||((!op||op==6)&&ui->phase!=255))return 0;
 if(op==5){
  if(ui->phase!=FF3_PARTY_READY)return 0;
  if(!ff3_command_reservations(s,bag,&f->running))return 0;
  ui->magic=0;project(s,f,ui);ui->phase=FF3_COLLECTION_CONFIRMED;return 1;
 }
 if(op&&op!=6&&(ui->actor>=4||ui->phase!=FF3_PARTY_SELECT))return 0;
 memcpy(&p,ui,sizeof(p));if(!op||op==6){memset(&p,0,sizeof(p));memset(p.command,255,4);memset(p.slot,255,4);}project(s,f,&p);
 /* 34/81A0 runs before 986F: restore ALL four, even if A433 skips an
  * uncontrollable suffix. Stage in the projection for atomic rejection. */
 if(op==6)for(i=0;i<4;i++)if(p.saved[i]){p.defense[i]=p.saved[i];p.saved[i]=0;}
 if(op==3){if(args[0]>=6)return 0;ff3_party_pick(&p,args[0],args[1]);}
 else{
  /* 35/B8D1: after the learned spell and target have been checked.
   * Neither the item reservation nor the MP owner runs here. */
  if(op==9){
   i=p.actor;
   if(p.command[i]!=21||args[0]>=56||(args[0]%7==6?(args[1]||args[2]):!args[1])||
      (args[2]&63)||(!(args[2]&128)&&(args[1]&15))||p.used[i]||
      !s->records[i][14-args[0]/7])return 0;
   p.action[3*i]=p.command[i]=200+args[0];
   /* B8DF..B8E9: C8 + the first summon is also the blank code FF. */
   if(p.command[i]==255)p.magic|=128>>i;
   p.action[3*i+1]=args[1];p.action[3*i+2]=args[2];p.actor++;
  }
  if(op==2)ff3_party_previous(&p);
  if(op==4){if(args[0]!=p.command[p.actor]||!ff3_party_accept(&p,args[0],args[1],args[2]))return 0;}
  ff3_party_enter(&p);
  /* 34/991E..993F: 80 and 88 return before the first manual input.
   * Keep the preceding automatic status choices and the enemy plan.
   * End of turn clears bit 7, retaining the reversed rows in bit 3. */
  if((s->first&128)&&p.phase==FF3_PARTY_SELECT){p.actor=4;p.phase=FF3_PARTY_READY;}
  if(p.phase==FF3_PARTY_RETURN_ITEM){i=p.actor;equipped=s->records[i][62];
   if(!ff3_inventory_return(bag,p.used+i,&equipped))return 0;
   s->records[i][62]=equipped;p.phase=FF3_PARTY_SELECT;
  }
 }
 /* Only the fields written by 986F/9A42/reservation consumers are copied
  * back. No stale HP/status/monster record can escape a menu projection. */
 for(i=0;i<4;i++){uint8_t*r=s->records[i];r[35]=p.defense[i];r[44]=p.flags[i];r[63]=p.used[i];memcpy(r+46,p.action+i*3,3);f->defending[i]=p.saved[i];}
 memcpy(ui,&p,sizeof(p));return 1;
}
/* 35/B5BA..B5FF -> 34/986F. Reserve during selection, return at 8374,
 * debit only in A3BB's executor. Equipment uses never debit the bag. */
uint8_t ff3_collection_item(Ff3BattleResult*s,Ff3Fight*f,uint8_t*bag,const uint8_t*equipment,Ff3Party*ui,uint8_t slot,uint8_t mask,uint8_t flags) FF3_STATE_BANKED {
 Ff3Party p;uint8_t staged[64],actor=ui->actor,id,i,equipped,returned=255;
 if(s->result||actor>=4||ui->phase!=FF3_PARTY_SELECT||ui->command[actor]!=20||slot>33||(flags&63)||(!(flags&128)&&(mask&15)))return 0;
 id=slot<32?bag[slot]:equipment[3+(slot-32)*2];
 if(!id||id>=200||(id>=87&&id<152&&(slot>=32||FF3_ITEM_EFFECT(id)==id))||s->records[actor][63])return 0;
 memcpy(&p,ui,sizeof(p));project(s,f,&p);memcpy(staged,bag,64);
 if(slot<32){if(!ff3_inventory_reserve(staged,slot,p.used+actor))return 0;}else p.used[actor]=id;
 p.flags[actor]|=8;p.action[actor*3]=id;p.action[actor*3+1]=mask;p.action[actor*3+2]=flags;
 p.actor++;ff3_party_enter(&p);
 if(p.phase==FF3_PARTY_RETURN_ITEM){i=p.actor;equipped=s->records[i][62];if(!ff3_inventory_return(staged,p.used+i,&equipped))return 0;returned=i;p.phase=FF3_PARTY_SELECT;}
 memcpy(bag,staged,64);s->records[actor][62]=slot>=32;if(returned!=255)s->records[returned][62]=0;
 for(i=0;i<4;i++){uint8_t*r=s->records[i];r[35]=p.defense[i];r[44]=p.flags[i];r[63]=p.used[i];memcpy(r+46,p.action+i*3,3);f->defending[i]=p.saved[i];}
 memcpy(ui,&p,sizeof(p));return 1;
}

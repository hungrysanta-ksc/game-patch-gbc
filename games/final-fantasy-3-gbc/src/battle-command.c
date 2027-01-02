#ifndef STATE_HOST
#ifdef FF3_PAIRED
#pragma bank 56
#else
#pragma bank 119
#endif
#endif
#ifdef FF3_PAIRED
#define FF3_SPLIT_OWNER
#endif
#include "battle-command.h"
#include "battle-context.h"
#include "battle-ailment.h"
#include "battle-equipment.h"
#include <string.h>
#ifdef FF3_ROUTE
void ff3_native_service(void) NONBANKED;
#endif
static uint8_t unsupported_split(const uint8_t*r){
#ifdef FF3_PAIRED
 (void)r;return 0;
#else
 return r[56]==79;
#endif
}
static uint8_t slot(uint8_t id){return id<4?id:id-4;}
static uint8_t name(uint8_t id){return id<4?id:128+id-4;}
static void display(const Ff3BattleResult*s,uint8_t*out){uint8_t i;for(i=0;i<4;i++)ff3_status_normalize(s->records[i][1],s->records[i][2],out+i*2);}
/* 9E5F/9E81 are execution-time gates, BEFORE magic/item dispatch and MP.
 * A queued spell can therefore become action 0/1 without spending its cost.
 * Do not drop combined low status bits when recovery decrements its counter. */
static uint8_t status_action(Ff3BattleResult*s,FF3BattleRng*rng,Ff3Fight*f,Ff3BattleCommand*c){
 uint8_t a=s->actor,*r=s->records[a],dead=r[1]&192,sleep=r[2]&192,t,mask=r[47];
 /* BC66 clears the command, not the target. Groups keep all their
  * bits through 9E93. A zero mask takes 9F87 even with a stale side. */
 if(!dead&&!sleep&&mask&&((r[48]&63)||(!(r[48]&128)&&!(mask&240))))return 0;
 memset(c,0,sizeof(*c));c->attacker=name(a);c->target=c->name=c->sub_name=255;c->flags=a>=4?128:0;
 memset(s->actor_status,0,32);s->escape=0;
 memset(f->messages,255,20);f->message_count=f->critical=0;
 memset(f->actual_hits,0,4);memset(f->target_number,255,4);f->split_id=f->status_message=255;
 /* A68A/9FA8 do not select a script: retain the caller's current 78D5. */
 if(dead){r[46]=0;r[44]&=231;c->attacker=255;s->target=r[48];return 1;}
 if(sleep){r[46]=1;r[44]&=231;}
 if(sleep||!mask){r[47]=mask=128>>slot(a);r[48]=a>=4?128:0;}
 for(t=0;!(mask&(128>>t));t++);if(r[48]&128){c->flags|=64;c->target=128|t;}else c->target=t;
 s->target=r[48];c->mask=c->hit=mask;
 if(r[48]&64)c->target=136; /* 9EC8 overrides the first-slot label. */
 if(!r[46]){c->no_effect=1;return 1;}
 c->effect=1;c->target=255;
 return ff3_ailment_recover(rng,r,s->actor_status+slot(a)*2,&c->name);
}
uint8_t ff3_command_execute(Ff3BattleResult*s,FF3BattleRng*rng,Ff3Fight*f,Ff3BattleCommand*c,const uint8_t*jobs,uint8_t*cover,uint8_t*loadout) FF3_STATE_BANKED {
 uint8_t a=s->actor,t,i,mask,cmd,*r,*target,v,hits,old,blocked=0,seen=0,knight=255,row=0,eligible=0;
 uint16_t hp,best=0;
 cover[0]=cover[1]=0;
 if(a>=12||s->result)return 0;r=s->records[a];cmd=r[46];mask=r[47];
 if((r[44]&135)!=name(a))return 0;
 if((r[1]&192)||(r[2]&192)||(cmd<=1&&!(r[44]&24)))return status_action(s,rng,f,c);
#ifdef FF3_PAIRED
 /* AA11 and ACD5 share 801E with fight. Keep the original record ID
  * through arithmetic (e.g. drain checks it) and through graphics. */
 if(a<4&&(cmd==9||cmd==16)){
  if(!mask||(cmd==9&&r[48]!=128))return 0;
  cmd=4;
 }
 if((r[44]&24)||((r[2]&1)&&r[46]!=9))return 0;
#else
 if(r[44]&24||r[2]&1)return 0;
#endif
 if(cmd<2||cmd>7||(cmd<4&&a>=4))return 0;
 if(cmd==7&&a>=4)return 0;
 if(cmd==5&&a>=4)return 0;
 if(cmd==6&&a<4){for(i=0;i<8&&s->types[i]==255;i++);if(i==8)return 0;}
 /* 9E9F -> 9F87 resolves A877/A8AB/A8B5 targetless defend/run reservations after
  * execution-time status gates, including a stale target-side byte. */
 if(cmd!=4&&!mask){r[47]=mask=128>>slot(a);r[48]=a<4?0:128;}
 /* The supported physical reservation is one target. A300 reselects
  * only at execution, after A104's original-target cover boundary. */
 if(!mask||(mask&(mask-1))||(r[48]&127))return 0;
 for(t=0;!(mask&(128>>t));t++);if(!(r[48]&128)&&t>=4)return 0;
 t+=(r[48]&128)?4:0;target=s->records[t];
 if(cmd==4){
  if((target[44]&135)!=name(t)||!(r[3]|r[4]))return 0;
  blocked=(target[1]&192)||(target[2]&1);
  if(blocked){
   /* Preflight every possible A300 pointer before consuming any RNG. */
   for(i=(t<4?0:4);i<(t<4?4:12);i++)if((s->records[i][44]&135)!=name(i)||(i>=4&&unsupported_split(s->records[i])))return 0;
  }else if(!(target[3]|target[4])||(t>=4&&unsupported_split(target)))return 0;
  /* A104..A179: original target flags select the near-fatal bit. Scan
   * resident jobs/records once; no RNG and no derived-state cache.
   * Equal HP retains the earliest slot. Jump is NOT an eligibility gate;
   * 9E8A can retarget again after this caller temporarily changes rows. */
  if(a>=4&&(s->near&(128>>(target[44]&7)))&&!blocked&&!(target[2]&32)){
   knight=0;
   for(i=0;i<4;i++){
    hp=0;
    if(jobs[i]==7&&!(s->records[i][1]&193)&&!(s->records[i][2]&224)){
     eligible++;hp=(uint16_t)s->records[i][3]|((uint16_t)s->records[i][4]<<8);
    }
    if(hp>best){best=hp;knight=i;}
   }
   if(!eligible)knight=255;
   else{
    if((s->records[knight][44]&135)!=name(knight))return 0;
    if((s->records[knight][1]&192)||(s->records[knight][2]&1))
     for(i=(t<4?0:4);i<(t<4?4:12);i++)if((s->records[i][44]&135)!=name(i)||(i>=4&&unsupported_split(s->records[i])))return 0;
   }
  }
  if(a<4&&((r[49]|r[50])&4||f->equipment[0]==65||f->equipment[1]==65)&&!loadout)return 0;
  if(a<4&&loadout){
   if(loadout[0]>=22||loadout[67]!=f->equipment[0]||loadout[69]!=f->equipment[1])return 0;
   for(i=64;i<67;i++)if(loadout[i]>=152)return 0;
   if(loadout[67]>=98||loadout[69]>=98)return 0;
  }
 }
 memset(c,0,sizeof(*c));c->effect=cmd;c->attacker=name(a);c->target=name(t);c->flags=(a>=4?128:0)|(t>=4?64:0);c->mask=c->hit=mask;c->name=c->sub_name=255;
 memset(s->actor_status,0,32);s->escape=0;s->target=r[48];
 memset(f->messages,255,20);f->message_count=0;f->critical=0;f->actual_hits[0]=f->actual_hits[1]=f->animation_hits[0]=f->animation_hits[1]=0;
 memset(f->target_number,255,4);f->split_id=f->status_message=255;
#ifdef FF3_PAIRED
 c->effect=r[46];
 if(c->effect==9){r[2]&=254;r[39]=2;}
 else
#endif
 s->script=1;
 /* 35/A7DF..A822. The action, not its reservation, toggles both
  * independently owned row bits. Status cancellation already returned. */
 if(cmd<4){c->target=255;c->name=cmd+0x39;r[51]^=1;if(loadout)loadout[79]^=1;return 1;}
 if(cmd==5){c->target=255;c->name=62;v=r[35];f->defending[a]=v;r[35]=v>=128?255:v*2;return 1;}
 if(cmd>=6){if(!ff3_result_run(s,rng,cmd==7))return 0;c->name=s->name;c->target=s->target_name;f->messages[0]=s->message;return 1;}
 if(knight!=255){
  cover[0]=c->mask=128>>knight;cover[1]=128>>(target[44]&7);
  t=knight;target=s->records[t];row=target[51];target[51]&=254;
  blocked=(target[1]&192)||(target[2]&1);
 }
 /* A2BA runs before AND after retargeting; retain the initial target's
  * staged status, even when a different record supplies damage/defense. */
 old=t;memcpy(s->actor_status+slot(a)*2,r+1,2);memcpy(s->target_status+slot(old)*2,target+1,2);
 if(blocked){
  for(;;){
#ifdef FF3_ROUTE
   /* A300 can retry an arbitrary number of removed slots, particularly
    * after a back attack. Let the audio producer run between full draws. */
   ff3_native_service();
#endif
   ff3_battle_random(rng,1,0,(r[48]&128)?7:3,&v);t=v+((r[48]&128)?4:0);target=s->records[t];
   if(!(target[1]&192)&&!(target[2]&1)){r[47]=c->mask=128>>v;c->target=name(t);break;}
   /* A33D counts ONLY slots 0..3, even with an enemy range of 0..7.
    * The enemy caller ignores exhaustion; the party caller cancels. */
   if(v<4)seen|=1<<v;
   if(seen==15){
    if(!(r[48]&128)){
     if(f->running&&a>=4)target[39]--; /* A275's incoming carry is set. */
     c->effect=0;c->target=255;c->name=0;s->script=0;
     if(s->target_status[slot(old)*2]&128)f->messages[0]=26;
     return 1;
    }
    break;
   }
  }
 }
 f->target_slot=slot(t);f->target_mask=mask; /* A300 does not replace 7E9B. */
 memcpy(f->actor,r,64);memcpy(f->target,target,64);
 if(!ff3_fight_selected(rng,f))return 0;
 memcpy(r,f->actor,64);memcpy(target,f->target,64);
#ifdef FF3_PAIRED
 /* AA1F jumps directly to 801E. No A104/A215 hit name, ammunition
  * debit, forced fight script or post-hit wakeup on landing. */
 if(c->effect==9){
  c->hit=f->target_mask;c->sub_name=f->status_message;
  memcpy(s->actor_status+slot(a)*2,f->actor_status,2);
  memcpy(s->target_status+slot(t)*2,f->target_status,2);
  return 1;
 }
#endif
 /* A215 does not increment the queue index. A29E's death message can
  * overwrite 52. Restore through the FINAL calculation pointer. */
 if(cover[0]){f->messages[f->message_count]=82;target[51]=row;}
 c->hit=f->target_mask;c->sub_name=f->status_message;
 /* A1AC..A212 chooses visible weapons separately from damage equipment. */
 if(a<4&&!(r[1]&40)){
  c->weapons[0]=f->equipment[0];c->weapons[1]=f->equipment[1];
  if(c->weapons[0]){if(c->weapons[0]>=88)c->weapons[0]=0;if(c->weapons[1]){if(c->weapons[1]>=88)c->weapons[1]=0;}else if(c->weapons[0]>=74)c->weapons[0]=0;}
  else if(c->weapons[1]>=74)c->weapons[1]=0;
 }
 /* A229 is an eight-bit ADC before the 32-hit clamp. */
 hits=f->actual_hits[0]+f->actual_hits[1];c->name=hits<33?hits:32;
 if(c->name&&!(f->target_status[0]&128)&&(f->target_status[1]&24)){
  v=((f->target_status[1]&24)-8)&24;
  if(v){f->target_status[1]-=8;target[2]=f->target_status[1];}
  else{
   v=f->target_status[1];f->target_status[1]&=7;target[2]=f->target_status[1];
   if(a==t){f->actor_status[1]=f->target_status[1];r[2]=target[2];}
   for(i=0;!(v&128);i++)v<<=1;c->sub_name=i+2;
   target[44]&=231;target[46]=0;
  }
 }
#ifdef FF3_PAIRED
 /* A28D follows the wake-up test. BFBD copies the post-damage record
  * but clears both ailments, unlike the active B9A0 multiply command. */
 if(t>=4&&target[56]==79){
  uint8_t n=split_slot(r,f->target_status,f->animation_hits,s->types);
  if(n!=255){
   uint8_t *copy=s->records[4+n];memcpy(copy,target,64);
   copy[44]=128+n;copy[46]=copy[1]=copy[2]=0;
   s->dead[n]=s->target_status[n*2]=0;
   f->split_id=s->types[t-4];f->messages[f->message_count]=111;
  }
 }
#endif
 if(f->target_status[0]&128)f->messages[f->message_count]=t<4?26:27;
 s->script=0;memcpy(s->actor_status+slot(a)*2,f->actor_status,2);memcpy(s->target_status+slot(t)*2,f->target_status,2);
 /* A2BC..A30E consumes once per executed fight, not once per hit or
  * displayed flight. A1AC's visible weapons remain the pre-consumption IDs. */
 if(a<4&&loadout)ff3_equipment_consume(loadout,loadout+64,r);
 f->status_message=c->sub_name;memcpy(f->actor,r,64);memcpy(f->target,target,64);
 return 1;
}
void ff3_command_script(const Ff3BattleResult*s,const Ff3Fight*f,const Ff3BattleCommand*c,Ff3ActionScript*out,uint8_t speed) FF3_STATE_BANKED {
 memset(out,0,sizeof(*out));out->script=s->script;out->effect=c->effect;out->speed=speed;out->result=s->result;
 out->names[0]=c->attacker;out->names[1]=c->name;out->names[2]=c->target;out->names[3]=c->sub_name;memcpy(out->messages,f->messages,10);
}
void ff3_command_animation(const Ff3BattleResult*s,const Ff3Fight*f,const Ff3BattleCommand*c,Ff3Animation*out,uint8_t layout) FF3_STATE_BANKED {
 memset(out,0,sizeof(*out));out->effect=c->effect;out->flags=c->flags;out->escape=s->escape;out->split=f->split_id;out->layout=layout;
 out->attacker=128>>slot(s->actor);out->targets=c->mask;out->hit=c->hit;memcpy(out->hits,f->animation_hits,2);
 display(s,out->previous);memcpy(out->status,out->previous,8);memcpy(out->dead,s->dead,8);memcpy(out->types,s->types,8);memset(out->numbers,255,32);
 if(c->target!=255)memcpy(out->numbers+((c->effect==4||c->effect==9||c->effect==16)?f->target_slot:(c->target&7))*2,f->target_number,2);
 memcpy(out->numbers+16+slot(s->actor)*2,f->actor_number,2);
}
uint8_t ff3_command_commit(Ff3BattleResult*s,Ff3Animation*out,uint8_t cannon) FF3_STATE_BANKED {
 if(!ff3_result_status(s,cannon,out->summon))return 0;
 if(!cannon)display(s,out->status);
 memcpy(out->dead,s->dead,8);memcpy(out->types,s->types,8);return 1;
}

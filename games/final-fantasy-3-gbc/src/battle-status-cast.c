#ifndef STATE_HOST
#pragma bank 120
#endif
#include "battle-status-cast.h"
#include "battle-ailment.h"
#include <string.h>
#ifdef FF3_SCENE_LAYOUT
void ff3_native_service(void) NONBANKED;
#endif
static uint16_t word(const uint8_t*p){return p[0]|((uint16_t)p[1]<<8);}
static void put(uint8_t*p,uint16_t n){p[0]=(uint8_t)n;p[1]=n>>8;}
uint8_t ff3_status_targets(const Ff3BattleResult*s,uint8_t mask,uint8_t enemy,uint8_t id,uint8_t item) FF3_STATE_BANKED {
 uint8_t i,base=enemy?4:0;const uint8_t*t;
 if(!mask)return 0;for(i=0;!(mask&(128>>i));i++);
 t=s->records[base+i];
 if(item){if(id==0xa9||(id==0xaa&&!(t[1]&128)))return mask;}
 else if(id==4||id==0x19||((id==0x12||id==0x0b)&&!(t[1]&128)))return mask;
 for(i=0;i<(enemy?8:4);i++){t=s->records[base+i];if((t[1]&192)||(t[2]&1))mask&=(uint8_t)~(128>>i);}
 return mask;
}
static void ineffective(Ff3Fight*f){f->target_mask&=(uint8_t)~(128>>f->target_slot);}
/* B8E7: ally->ally skips evasion only for NONZERO hits. Small forms cancel
 * evasion attempts, blindness halves chance; RNG cadence is retained. */
static uint8_t evade(FF3BattleRng*r,Ff3Fight*f,const uint8_t*a,const uint8_t*t,uint8_t hits){uint8_t n;
 if(!((a[44]|t[44])&128)&&hits)return hits;
 n=ff3_physical_hits(r,(t[1]&40)?0:t[19],(t[1]&4)?t[20]>>1:t[20]);
 hits=hits>=n?hits-n:0;if(!hits)ineffective(f);return hits;
}
static void death(uint8_t*r,uint8_t*status){
 if(status[0]&((r[44]&128)?224:128))r[3]=r[4]=0;
 /* BDF4 follows INY (Z clear), so the zero-HP check still executes. */
 if(!(r[3]|r[4]))status[0]|=128;
}
/* Death against undead jumps directly to B23F (not normal damage/reflect).
 * BB44 and BD24 preserve original wrapping and effective-heal numerals. */
static void undead_heal(FF3BattleRng*r,Ff3Fight*f,uint8_t*a,uint8_t*t,const uint8_t*p,uint8_t hits,uint8_t count){Ff3Physical d;uint16_t n,hp,max,old;
 if(!hits){ineffective(f);return;}
 if((p[5]&7)==6&&count==1){t[3]=t[5];t[4]=t[6];return;}
 memset(&d,0,sizeof(d));d.attack=p[2];d.defense=t[21];d.multiplier=2;d.hits=hits;d.targets=count;d.attacker_flags=a[44];d.target_flags=t[44];
 ff3_physical_damage(r,&d,&n);old=word(t+3);hp=old+n;max=word(t+5);if(hp>max){hp=max;n=hp-old;}put(t+3,hp);put(f->target_number,n|0x8000);
}
/* 31/B17C, B88F. Absorption jumps to B23F before evasion. B6DD resets
 * its multiplier to two. The source's B8C0 ASL3 clears the boost bits. */
static uint8_t elemental(FF3BattleRng*r,Ff3Fight*f,uint8_t*a,uint8_t*t,Ff3StatusCast*c,uint8_t hits,uint8_t count){
 const uint8_t*p=c->properties;Ff3Physical d;uint16_t power,hp,n;
 if((t[36]&1)&&(t[32]&p[0])){c->message_kind=2;undead_heal(r,f,a,t,p,hits,count);return hits;}
 hits=evade(r,f,a,t,hits);if(!hits)return 0;
 memset(&d,0,sizeof(d));d.multiplier=(t[18]&p[0])?4:((t[32]&p[0])||t[32]==2)?1:2;
 power=(uint16_t)p[2]+(a[(p[5]&16)?17:16]>>1);d.defense=t[21];
 if((t[1]&40)||t[39]){power<<=1;d.defense=0;}
 d.attack=(uint8_t)power;d.attack_high=power>>8;d.hits=hits;d.targets=(p[5]&64)?1:count;
 d.attacker_flags=a[44];d.target_flags=t[44];ff3_physical_damage(r,&d,&n);
 if(!n)n=1;put(f->target_number,n);hp=word(t+3);put(t+3,hp>n?hp-n:0);
 return hits;
}
static uint8_t effect(FF3BattleRng*r,Ff3Fight*f,uint8_t*a,uint8_t*t,Ff3StatusCast*c,uint8_t hits,uint8_t count,uint8_t*dead,const uint8_t*party){uint8_t e=c->properties[4],mask=c->properties[3],threshold;
 /* 31/B5AA..B5E6: unconditional after caller target filtering. No hit/RNG
  * roll, numeral or status cure. Read maximum MP from the canonical party,
  * write current HP/MP to the battle owner; field commit belongs to the end. */
 if(!e)return elemental(r,f,a,t,c,hits,count);
 if(e==20){t[3]=t[5];t[4]=t[6];party+=(uint16_t)(t[44]&7)*64+49;for(threshold=0;threshold<8;threshold++)t[7+threshold]=party[threshold*2];return hits;}
 /* 31/B233 branches to the same B23F restorative routine on living targets. */
 if(e==24||e==1){undead_heal(r,f,a,t,c->properties,hits,count);return hits;}
 if(e==5&&(t[18]&128)&&!(f->target_status[0]&128)){c->message_kind=4;e=4;}
 if(e==4){
  if((t[18]&128)&&c->spell==1){c->message_kind=5;undead_heal(r,f,a,t,c->properties,hits,count);return hits;}
  hits=evade(r,f,a,t,hits);if(!hits)return hits;
  if(((t[44]&128)&&(f->boss&128))||((mask&32)&&(f->target_status[0]&64))||(t[36]&mask)){ineffective(f);return hits;}
  threshold=(a[0]>>1)+(a[0]>>2);if(c->spell==0x16&&t[0]>=threshold){ineffective(f);return hits;}
  ff3_ailment_apply(f,a,t,mask);return hits;
 }
 if(e==7){
  if((a[44]|t[44])&128){hits=evade(r,f,a,t,hits);if(!hits)return hits;}
  if((t[44]&128)&&(f->boss&128))ineffective(f);else ff3_ailment_toggle(f,t,mask);return hits;
 }
 if(!hits){ineffective(f);return hits;}
 if(e==6)ff3_ailment_cure(f,a,t,mask);
 else if(f->target_status[0]&128){ff3_ailment_revive(r,f,a,t,c->properties[2]);if(t[44]&128)dead[t[44]&7]=0;}
 else{hits=0;ineffective(f);}return hits;
}
uint8_t ff3_status_cast_valid(const Ff3BattleResult*s,const Ff3StatusCast*c,const uint8_t*party) FF3_STATE_BANKED {
 const uint8_t*a;uint8_t base,limit,i;
 if(s->actor>=12||s->result||c->item>1||c->spell>=115||((c->properties[4]<4||c->properties[4]>7)&&!(c->item&&((!c->properties[4]&&!c->properties[3])||(c->spell==52&&c->item_id==20&&c->properties[4]==1)||(c->spell==63&&c->properties[4]==24)||(c->spell==64&&c->properties[4]==20&&party))))||
    (c->properties[4]==5&&c->properties[3]!=128)||!c->mask)return 0;
 a=s->records[s->actor];base=(a[48]&128)?4:0;limit=base?8:4;
 if(c->properties[4]==20&&base)return 0; /* Enemy MP aliasing is not a supported caller. */
 if((a[44]&135)!=(s->actor<4?s->actor:s->actor+124)||(a[1]&192)||(a[2]&225)||(!base&&(c->mask&15)))return 0;
 if(c->item){if(!(a[44]&8)||!c->item_id||(c->item_id>=87&&c->item_id<152)||c->item_id>=200)return 0;}
 else if((a[44]&8)||(!(a[44]&128)&&(a[44]&16)&&c->spell>=80))return 0;
 for(i=0;i<limit;i++)if(c->mask&(128>>i)){if((s->records[base+i][44]&135)!=(base?128+i:i))return 0;if(!c->properties[4]&&s->records[base+i][38]&&!(s->records[base+i][1]&192)&&!(s->records[base+i][2]&1))return 0;if((c->properties[4]==24||c->properties[4]==1)&&(s->records[base+i][18]&128))return 0;}
 return 1;
}
uint8_t ff3_status_cast(Ff3BattleResult*s,FF3BattleRng*rng,Ff3Fight*f,Ff3StatusCast*c) FF3_STATE_BANKED {
 if(!ff3_status_cast_valid(s,c,0))return 0;
 c->mask=ff3_status_targets(s,c->mask,s->records[s->actor][48]&128,c->item?c->item_id:c->spell,c->item);
 ff3_status_cast_calculate(s,rng,f,c,0);return 1;
}
void ff3_status_cast_calculate(Ff3BattleResult*s,FF3BattleRng*rng,Ff3Fight*f,Ff3StatusCast*c,const uint8_t*party) FF3_STATE_BANKED {
 uint8_t *a,*t,i,base,limit,ai,ti,hits,count=0,stat,chance,raw;
 a=s->records[s->actor];base=(a[48]&128)?4:0;limit=base?8:4;ai=(a[44]&7)*2;
 c->hit=c->mask;
 c->effect=20;c->message_kind=0;c->status_message=255;memset(c->numbers,255,32);memset(c->messages,255,20);s->script=1;
 /* AF83 item caller bypasses silence/toad and starts with its ROM multiplier. */
 raw=(a[44]&16)?c->spell:(uint8_t)(c->spell+200);
 if(!c->item){
  if((a[1]&48)&&!((a[1]&32)&&raw==246)){
   c->messages[0]=(a[1]&32)?83:80;c->effect=24;return;
  }
 }
 a[44]&=231;memset(f,0,sizeof(*f));memset(f->messages,255,20);f->status_message=255;f->boss=s->flags;f->target_mask=c->mask;
 for(i=0;i<8;i++)count+=!!(c->mask&(128>>i));hits=c->item_hits;
 for(i=0;i<limit;i++){
#ifdef FF3_SCENE_LAYOUT
  /* A2BA/B065 target boundary: retain staged status while supplying the
   * existing timer consumer between foreground calculation groups. */
  ff3_native_service();
#endif
  t=s->records[base+i];ti=(t[44]&7)*2;f->target_slot=i;memcpy(f->actor_status,a+1,2);memcpy(f->target_status,t+1,2);
  memcpy(s->actor_status+ai,f->actor_status,2);memcpy(s->target_status+ti,f->target_status,2);memset(f->target_number,255,2);f->deaths=0;
  if(f->actor_status[0]&192)break;
  if(!(c->mask&(128>>i)))continue;
  if(!c->item){
   stat=a[(c->properties[5]&16)?17:16];chance=(stat>>1)+c->properties[1];if(f->actor_status[0]&4)chance>>=1;
   hits=ff3_physical_hits(rng,1+(stat>>4)+(a[15]>>5)+(a[0]>>4),chance);
   if(((a[51]&224)>>3)&c->properties[0])hits+=hits/5;
  }
  hits=effect(rng,f,a,t,c,hits,count,s->dead,party);
  if(f->target_number[1]!=255)memcpy(c->numbers+ti,f->target_number,2);
  death(t,f->target_status);death(a,f->actor_status);
  memcpy(s->actor_status+ai,f->actor_status,2);memcpy(s->target_status+ti,f->target_status,2);
 }
 c->hit=f->target_mask;c->status_message=f->status_message;memcpy(c->messages,f->messages,20);
}

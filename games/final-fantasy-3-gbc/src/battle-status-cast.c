#ifndef STATE_HOST
#ifdef FF3_SCENE_LAYOUT
#pragma bank 119
#else
#pragma bank 120
#endif
#endif
#include "battle-status-cast.h"
#include "battle-turn.h"
#include "battle-ailment.h"
#define FF3_REFLECT_TABLE
#include "command-cast-assets.h"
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
/* 31/B6DD is shared by healing, absorption, Protect and Haste. The
 * latter two consume the damage roll even when saturated. */
static uint16_t restorative(FF3BattleRng*r,const uint8_t*a,const uint8_t*t,const uint8_t*p,uint8_t hits,uint8_t count){
 Ff3Physical d;uint16_t n;
 memset(&d,0,sizeof(d));d.attack=p[2];d.defense=t[21];d.multiplier=2;d.hits=hits;d.targets=count;d.attacker_flags=a[44];d.target_flags=t[44];
 ff3_physical_damage(r,&d,&n);return n;
}
/* 31/B704 and B752 reuse the high byte from the first addition when
 * increasing the second stat. Neither effect publishes a numeral. */
static void enhance(Ff3Fight*f,uint8_t*t,uint16_t n,uint8_t hits,uint8_t haste){
 uint8_t first=haste?25:35,second=haste?30:21;uint16_t sum;
 if(haste?(t[25]==255||t[30]==255||t[23]>=16||t[28]>=16):(t[35]==255&&t[21]==255)){ineffective(f);return;}
 sum=t[first]+n;t[first]=sum>255?255:sum;
 sum=t[second]+(uint8_t)n+(sum&0xff00);t[second]=sum>255?255:sum;
 if(haste){t[23]+=hits;if(t[23]>16)t[23]=16;t[28]+=hits;if(t[28]>16)t[28]=16;}
}
/* Death against undead jumps directly to B23F (not normal damage/reflect).
 * BB44 and BD24 preserve original wrapping and effective-heal numerals. */
static void undead_heal(FF3BattleRng*r,Ff3Fight*f,uint8_t*a,uint8_t*t,const uint8_t*p,uint8_t hits,uint8_t count){uint16_t n,hp,max,old;
 if(!hits){ineffective(f);return;}
 if((p[5]&7)==6&&count==1){t[3]=t[5];t[4]=t[6];return;}
 n=restorative(r,a,t,p,hits,count);old=word(t+3);hp=old+n;max=word(t+5);if(hp>max){hp=max;n=hp-old;}put(t+3,hp);put(f->target_number,n|0x8000);
}
/* 31/B17C, B88F. Absorption jumps to B23F before evasion. B6DD resets
 * its multiplier to two. The source's B8C0 ASL3 clears the boost bits. */
static uint8_t elemental(FF3BattleRng*r,Ff3Fight*f,uint8_t*a,uint8_t*t,Ff3StatusCast*c,uint8_t hits,uint8_t count){
 const uint8_t*p=c->properties;Ff3Physical d;uint16_t power,hp,n;
 if((t[36]&1)&&(t[32]&p[0])){c->message_kind=2;undead_heal(r,f,a,t,p,hits,count);return hits;}
 hits=evade(r,f,a,t,hits);if(!hits)return 0;
 memset(&d,0,sizeof(d));d.multiplier=(t[18]&p[0])?4:((t[32]&p[0])||t[32]==2)?1:2;
 /* B18D: these exclusions cancel the entire hit, before BB44. */
 if(((p[3]&3)&&(f->boss&128))||((p[3]&2)&&t[1]>=p[3])){ineffective(f);return hits;}
 power=(uint16_t)p[2]+(a[(p[5]&16)?17:16]>>1);d.defense=t[21];
 if((f->actor[9]&40)||t[39]){power<<=1;d.defense=0;}
 d.attack=(uint8_t)power;d.attack_high=power>>8;d.hits=hits;
 /* B1F0 writes $2A for the rest of the cast. A later absorption
  * reaches B23F before B1F0 and sees this updated divisor. */
 if(p[5]&64)f->actor[10]=1;d.targets=f->actor[10];
 d.attacker_flags=a[44];d.target_flags=t[44];ff3_physical_damage(r,&d,&n);
 if(!n)n=1;put(f->target_number,n);hp=word(t+3);put(t+3,hp>n?hp-n:0);
 /* BCFF branches with Y=3 on an exact KO. BCF5 clears record +2
  * in that case, leaving the staged status page unchanged. */
 if(hp==n)t[2]=0;
 /* BE43 runs only on carry from BCD2. AF83 items skip B0A6;
  * the zero divisor at this command boundary yields zero at FC92,
  * but BB28 still consumes its rolls. */
 if(hp>n&&p[3]&&!(t[36]&p[3])){
  uint8_t chance=c->item?0:(uint8_t)(((uint16_t)hits*100)/f->actual_hits[0]);
  if(ff3_physical_hits(r,hits,chance))ff3_ailment_apply(f,a,t,p[3]);
 }
 return hits;
}
static uint8_t effect(FF3BattleRng*r,Ff3Fight*f,uint8_t*a,uint8_t*t,Ff3StatusCast*c,uint8_t hits,uint8_t count,uint8_t*dead,const uint8_t*party){uint8_t e=c->properties[4],mask=c->properties[3],threshold;
 /* 31/B5AA..B5E6: unconditional after caller target filtering. No hit/RNG
  * roll, numeral or status cure. Read maximum MP from the canonical party,
  * write current HP/MP to the battle owner; field commit belongs to the end. */
 /* 31/BA9C routes the summon-specific effect numbers. */
 /* 31/B679. Terrain $52 uses effect $33, another B17C entry. */
 /* B654 also jumps straight to B17C for particle beam. */
 if((e>=25&&e<=48)||e==51||e==23){
  if(e==26)return hits; /* B657: failed kick */
  if(e==28||e==31||e==43)e=4;
  else if(e==34)e=1;
  else if(e==40)e=10;
  else if(e==46)e=9;
  else e=0;
 }
#ifdef FF3_WORLD
 /* 31/B51F compares the high byte after the low-byte borrow. Full
  * health clears the graphics mask only. Otherwise BCD2 sees HP x4
  * before the actor is killed and both status pages go through B129. */
 if(e==18){
  uint16_t hp=word(a+3),remaining=word(t+3),damage=hp<<2;
  if((uint16_t)(hp-word(a+5))<256){c->mask=0;f->messages[0]=68;return hits;}
  put(f->target_number,damage);put(t+3,remaining>damage?remaining-damage:0);
  a[3]=a[4]=0;a[1]=128;return hits;
 }
 if(e==3){
  hits=evade(r,f,a,t,hits);
  if(!hits||((t[44]&128)&&(f->boss&128))||!((a[44]^t[44])&135)){ineffective(f);return hits;}
  ff3_drain_spell(r,f,a,t,c->properties[2],hits,count,c->numbers);return hits;
 }
#endif
 /* Une's Clone. B276 keeps the carry from 2*power's ADC clear
  * for Tornado, so HP must strictly exceed the rolled value. */
 if(e==2){
  hits=evade(r,f,a,t,hits);if(!hits)return 0;
  if((t[44]&128)&&(f->boss&128)){ineffective(f);return hits;}
  ff3_battle_random(r,1,0,c->properties[2],&threshold);threshold+=c->properties[2];
  if(word(t+3)>threshold)put(t+3,threshold);else ineffective(f);
  return hits;
 }
 /* 31/B474..B48B. Summon B682 jumps to the same Haste handler. */
 if(e==8||e==9){
  if(!hits)ineffective(f);
  else enhance(f,t,restorative(r,a,t,c->properties,hits,count),hits,e==9);
  return hits;
 }
 /* B48C uses a wrapping counter on the selected actor. */
 if(e==10){if(hits)t[38]++;else ineffective(f);return hits;}
 /* 31/B49B..B4C8. Erase preserves the two low bits. The HP query
  * writes a message payload and effect 12 is an explicit return. */
 if(e==11){
  hits=evade(r,f,a,t,hits);if(!hits)return 0;
  if((t[44]&128)&&(f->boss&128))ineffective(f);else t[32]&=3;
  return hits;
 }
 if(e==12)return hits;
 if(e==13){memcpy(f->messages+10,t+3,4);return hits;}
 if(!e)return elemental(r,f,a,t,c,hits,count);
 if(e==20){t[3]=t[5];t[4]=t[6];party+=(uint16_t)(t[44]&7)*64+49;for(threshold=0;threshold<8;threshold++)t[7+threshold]=party[threshold*2];return hits;}
 /* 31/B233 branches to the same B23F restorative routine on living targets. */
 if(e==24||e==1){if(t[18]&128){c->message_kind=1;return elemental(r,f,a,t,c,hits,count);}undead_heal(r,f,a,t,c->properties,hits,count);return hits;}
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
/* A367 and AF77 select the same ordinary effect for either side. Enemy
 * specials and the A3BB equipped/item entry retain their own guards. */
static uint8_t ordinary_spell(uint8_t id,uint8_t e){
 if(!e)return id==2||id==7;
 if(e==1)return id==10||id==24||id==38||id==52;
 if(e==2)return id==3;
#ifdef FF3_WORLD
 if(e==3)return id==9;
#endif
 return (e==8&&id==26)||(e==9&&id==19)||(e==10&&id==12)||(e==11&&id==23)||(e==12&&id==54)||(e==13&&id==31);
}
uint8_t ff3_status_cast_valid(const Ff3BattleResult*s,const Ff3StatusCast*c,const uint8_t*party) FF3_STATE_BANKED {
 const uint8_t*a;uint8_t base,limit,i;
 if(s->actor>=12||s->result||c->item>1||c->spell>=115||(
#ifdef FF3_WORLD
    !(s->actor>=4&&!c->item&&(((c->spell==56||c->spell==58||c->spell==61||c->spell==65||c->spell==74)&&!c->properties[4])||(c->spell==78&&c->properties[4]==14)||(c->spell==66&&c->properties[4]==23)||(c->spell==67&&c->properties[4]==18)))&&
#endif
    (c->properties[4]<4||c->properties[4]>7)&&!(!c->item&&ordinary_spell(c->spell,c->properties[4]))&&
    !(!c->properties[4]&&(c->item||c->spell==0||c->spell==5||c->spell==14||c->spell==15||c->spell==17||c->spell==21||c->spell==29||c->spell==35||c->spell==36||c->spell==42||c->spell==45||c->spell==49||c->spell==50||c->spell==28||c->spell==37||c->spell==43||c->spell==60||(s->actor>=4&&(c->spell==57||c->spell==59))))&&!(s->actor>=4&&c->spell==77&&c->properties[4]==19&&!c->item)&&!(c->item&&((c->spell==52&&c->item_id==20&&c->properties[4]==1)||(c->spell==63&&c->properties[4]==24)||(c->spell==64&&c->properties[4]==20&&party))))||
    (c->properties[4]==5&&c->properties[3]!=128)||!c->mask)return 0;
 /* 34/9E84 cancels sleep/paralysis. Confused enemies have already
  * been retargeted by the AI and may still cast on their own side. */
 a=s->records[s->actor];base=(a[48]&128)?4:0;limit=base?8:4;
 if(c->properties[4]==20&&base)return 0; /* Enemy MP aliasing is not a supported caller. */
 if((a[44]&135)!=(s->actor<4?s->actor:s->actor+124)||(a[1]&192)||(a[2]&(s->actor>=4?193:225))||(!base&&(c->mask&15)))return 0;
 if(c->item){if(!(a[44]&8)||!c->item_id||(c->item_id>=87&&c->item_id<152)||c->item_id>=200)return 0;}
 else if((a[44]&8)||(!(a[44]&128)&&(a[44]&16)&&c->spell>=80))return 0;
 for(i=0;i<limit;i++)if(c->mask&(128>>i)){if((s->records[base+i][44]&135)!=(base?128+i:i))return 0;}
 return 1;
}
uint8_t ff3_status_cast(Ff3BattleResult*s,FF3BattleRng*rng,Ff3Fight*f,Ff3StatusCast*c) FF3_STATE_BANKED {
 if(!ff3_status_cast_valid(s,c,0))return 0;
 c->mask=ff3_status_targets(s,c->mask,s->records[s->actor][48]&128,c->item?c->item_id:c->spell,c->item);
 ff3_status_cast_calculate(s,rng,f,c,0);return c->effect!=255;
}
/* 31/B9FA..BA9B. During AF77 fight.actor[] is not a physical
 * record. Its first nine bytes mirror 7EB8 and the eight 7EB9 masks.
 * A reflected hit is resolved once, even if its recipient has Reflect. */
static uint8_t* redirect(Ff3BattleResult*s,FF3BattleRng*r,Ff3Fight*f,uint8_t*t,uint8_t spell,uint8_t slot){
 uint8_t lo,hi,k,*u,start;
 if(!t[38]||spell>=112||!((s->records[s->actor][44]^t[44])&128)||
    !(cast_reflect[spell>>3]&(128>>(spell&7))))return t;
 t[38]=0;lo=(t[44]&128)?0:4;hi=lo?11:3;
 /* One full RNG-table cycle exhausts every possible draw. A malformed
  * encounter cannot stall the timer producer on an impossible rebound. */
 start=r->counter[1];
 for(;;){
  ff3_battle_random(r,1,lo,hi,&k);u=s->records[k];
  if(!(u[1]&192)&&!(u[2]&1))break;
  if(r->counter[1]==start)return 0;
 }
 f->actor[0]|=128>>(t[44]&7);f->actor[slot+1]=128>>(k-lo);
 return u;
}
void ff3_status_cast_calculate(Ff3BattleResult*s,FF3BattleRng*rng,Ff3Fight*f,Ff3StatusCast*c,const uint8_t*party) FF3_STATE_BANKED {
 uint8_t *a,*t,*original,i,index,base,limit,ai,ti,hits,count=0,stat,chance,raw,at;uint16_t n;
 a=s->records[s->actor];base=((c->spell>=91&&c->spell<=114?s->target:a[48])&128)?4:0;limit=base?8:4;ai=(a[44]&7)*2;
 c->hit=c->mask;
 c->effect=20;c->message_kind=0;c->status_message=255;memset(c->numbers,255,32);memset(c->messages,255,20);s->script=1;
 /* AF83 item caller bypasses silence/toad and starts with its ROM multiplier. */
 raw=(a[44]&16)?c->spell:(uint8_t)(c->spell+200);
 /* AF94..AF98 bypasses silence and toad for AA5D terrain. */
 if(!c->item&&!(raw>=80&&raw<88&&(a[44]&144)==16)){
  if((a[1]&48)&&!((a[1]&32)&&raw==246)){
   c->messages[0]=(a[1]&32)?83:80;c->effect=24;return;
  }
 }
 a[44]&=231;memset(f,0,sizeof(*f));memset(f->messages,255,20);f->status_message=255;f->boss=s->flags;f->target_mask=c->mask;
#ifdef FF3_WORLD
 /* B04A selects the first record even for an empty target mask.
  * B936 and B9A0 clone the live actor, never the fresh A4FE template. */
 if(c->spell==78){
  s->actor_status[ai+1]=a[2];s->target_status[1]=s->records[base][2];
  stat=a[16];chance=(stat>>1)+c->properties[1];if(a[1]&4)chance>>=1;
  ff3_physical_hits(rng,1+(stat>>4)+(a[15]>>5)+(a[0]>>4),chance);
  for(i=0;i<4;i++)s->actor_status[2*i]=s->target_status[2*i]=s->records[4+i][1];
  for(i=0;i<6&&s->types[i]!=255;i++);
  if(i==6){c->mask=255;c->messages[0]=68;return;}
  c->mask=s->types[s->actor-4];c->hit=1;s->dead[i]=0;
  t=s->records[4+i];memcpy(t,a,64);t[44]=128+i;t[46]=0;
  s->actor_status[2*i]=s->target_status[2*i]=0;
  return;
 }
#endif
 if(c->spell>=91&&c->spell<=114){
  /* A027..A063 reuses $1A for doubled job level before writing
   * both +00 and +0F. The temporary 13th actor never occupies a slot. */
  f->target[0]=f->target[15]=a[15]<<1;f->target[16]=a[16]<<1;f->target[17]=a[17]<<1;
  f->target[3]=3;f->target[44]=128;f->target[1]=a[1]&48;
  a=f->target;ai=0;f->messages[0]=120+c->spell-91;
 }
 for(i=0;i<8;i++)count+=!!(c->mask&(128>>i));f->actor[10]=count;hits=c->item_hits;
 for(i=0,index=base;i<limit;i++,index++){
#ifdef FF3_SCENE_LAYOUT
  /* A2BA/B065 target boundary: retain staged status while supplying the
   * existing timer consumer between foreground calculation groups. */
  ff3_native_service();
#endif
  /* B129 skips B11C on a reflected miss. B14E can then walk past
   * enemy 7 during the four ally iterations. Model only the fields
   * A2BA/B17C read in the adjacent NES scratch, never index record 12.
   * $7875/$78F5 are empty here. $78B5 +1 holds the saved target high
   * byte ($75 for either early slot), +32 the script, +36 the status
   * message and +44 the unused message byte. No real slot is created. */
  if(index<12)t=s->records[index];
  else{
   t=f->target;memset(t,0,64);
   if(index==13){t[1]=0x75;t[32]=s->script;t[36]=f->status_message;t[44]=255;}
  }
  ti=(t[44]&7)*2;f->target_slot=i;memcpy(f->actor_status,a+1,2);memcpy(f->target_status,t+1,2);
  memcpy(s->actor_status+ai,f->actor_status,2);memcpy(s->target_status+ti,f->target_status,2);memset(f->target_number,255,2);f->deaths=0;
  if(f->actor_status[0]&192)break;
  if(!(c->mask&(128>>i)))continue;
  if(!c->item){
   stat=a[(c->properties[5]&16)?17:16];chance=(stat>>1)+c->properties[1];if(f->actor_status[0]&4)chance>>=1;
   f->actual_hits[0]=1+(stat>>4)+(a[15]>>5)+(a[0]>>4);hits=ff3_physical_hits(rng,f->actual_hits[0],chance);
   if(((a[51]&224)>>3)&c->properties[0])hits+=hits/5;
  }
  if(c->spell==77){shift_weakness(rng,a);break;}
  /* B658/B688/B6B0 consume the first selected slot's hit rolls
   * then return directly through B4CF without the normal death pass. */
  if(c->spell==91||c->spell==108||c->spell==113){
   uint8_t roll=255;
   if(!(f->boss&128))ff3_battle_random(rng,1,0,99,&roll);
   if(roll>=(c->spell==91?80:60))f->messages[0]=59;
   else if(c->spell==91)s->result=2;
   else if(c->spell==108){for(at=0;at<16;at+=2)s->target_status[at]|=128;}
   else{t[3]=t[4]=0;s->target_status[ti]|=128;}
   break;
  }
  original=t;f->actor[9]=f->target_status[0]; /* B1D3 retains the original $64. */
  if(!c->properties[4]){
   t=redirect(s,rng,f,t,c->spell,i);if(!t){c->effect=255;return;}
  }
  /* BBF3 reindexes the staged E0 array by the redirected record's
   * flags. Deliberately keep it distinct from the HP and numeral pages. */
  if(t!=original){ti=(t[44]&7)*2;memcpy(f->target_status,s->target_status+ti,2);}
  hits=effect(rng,f,a,t,c,hits,f->actor[10],s->dead,party);
  if(t!=original&&!(t[3]|t[4]))t[1]|=128;
  if(t!=original&&f->target_number[1]!=255){
   /* B0F3: add repeated rebounds into the second AD2B page. */
   at=16+2*(t[44]&7);n=word(f->target_number);
   if(c->numbers[at+1]!=255)n+=word(c->numbers+at);
   put(c->numbers+at,n);
  }else{
   if(f->target_number[1]!=255)memcpy(c->numbers+ti,f->target_number,2);
   if(t!=original)index=(t[44]&7)+((t[44]&128)?4:0);
   death(t,f->target_status);
  }
  death(a,f->actor_status);
  memcpy(s->actor_status+ai,f->actor_status,2);memcpy(s->target_status+ti,f->target_status,2);
 }
 c->hit=f->target_mask;c->status_message=f->status_message;memcpy(c->messages,f->messages,20);
}

#ifndef STATE_HOST
#pragma bank 56
#include "battle-encounter.h"
#include "exploration.h"
#include "scene-layout-config.h"
#include "memory.h"
void ff3_native_service(void) NONBANKED;
#else
#include <stdint.h>
extern uint8_t scene_background,terrain_map;
#endif
#include <string.h>
#include "battle-terrain-job.h"
#include "battle-terrain-job-assets.h"

/* 35/AAC3. The field's bank-1 workspace follows its DATA image in
 * WRAM7. Never consult the reused live workspace during a battle. */
static uint8_t terrain_id(uint8_t flags){
 uint8_t id=scene_background;
 if(id<8)return 80+id;
 if(id==18)return 85;
#ifdef STATE_HOST
 id=terrain_map;
#else
 if(!ff3_wram_copy(7,FF3_FIELD_DATA_BYTES+((uint16_t)&field.map-0xd000u),&id,1,0))return 0;
#endif
 id=terrain_maps[id];
 id=(flags&8)?id>>4:id&15;
 return id<8?80+id:0;
}

uint8_t ff3_terrain_select(Ff3BattleResult*s,FF3BattleRng*rng,uint8_t*out) FF3_STATE_BANKED {
 uint8_t id=terrain_id(s->flags),i,seen=0,start=rng->counter[1],*t;
 if(!id||s->result)return 0;
 if(!(TERRAIN_SINGLE&(128>>(id-80)))){out[0]=255;out[1]=192;return 1;}
 /* 31/A300..A364 tests all eight slots, but only the first four
  * rejections participate in the original exhaustion test. Never
  * publish stale $7E99 on exhaustion or a malformed RNG table. */
 do{
  ff3_battle_random(rng,1,0,7,&i);t=s->records[4+i];
  if(!(t[1]&192)&&!(t[2]&1)){out[0]=128>>i;out[1]=128;return 1;}
  seen|=128>>i;
#ifndef STATE_HOST
  ff3_native_service();
#endif
 }while((seen&240)!=240&&rng->counter[1]!=start);
 return 0;
}

uint8_t ff3_terrain_execute(Ff3BattleResult*s,FF3BattleRng*rng,Ff3Fight*f,Ff3BattleCommand*c,Ff3StatusCast*v,const uint8_t*party) FF3_STATE_BANKED {
 uint8_t a=s->actor,*r,id,i,mask,flags;uint16_t hp,damage;
 if(a>=4||s->result)return 0;
 r=s->records[a];mask=r[47];flags=r[48];
 if(r[46]!=11||(r[44]&159)!=a||(r[1]&192)||(r[2]&225)||!mask||(flags!=128&&flags!=192))return 0;
 id=terrain_id(s->flags);if(!id)return 0;
 /* AA5D writes the internal spell number before A367. No level or
  * inventory debit. A65E may remove every originally selected slot. */
 r[44]|=16;r[46]=id;
 memset(v,0,sizeof(*v));v->spell=id;
 memcpy(v->properties,terrain_properties+(uint16_t)(id-80)*8,8);
 v->mask=ff3_status_targets(s,mask,128,id,0);
 memset(c,0,sizeof(*c));c->attacker=a;c->flags=64;c->name=id|128;
 for(i=0;!(mask&(128>>i));i++);
 c->target=(flags&64)?136:128+i;
 memset(s->actor_status,0,32);s->target=flags;s->escape=0;s->script=1;
 ff3_status_cast_calculate(s,rng,f,v,party);
 if(v->effect==255)return 0;
 c->effect=v->effect=20;c->mask=v->mask;c->hit=v->hit;c->sub_name=v->status_message;
 f->split_id=255;
 if(!v->hit){
  /* AAA6 tests borrow, not zero. Exact equality leaves HP zero but
   * does not stage death here. Backfire uses the second numeral page. */
  i=2*a;damage=((uint16_t)r[5]|((uint16_t)r[6]<<8))>>2;
  hp=(uint16_t)r[3]|((uint16_t)r[4]<<8);
  if(hp<damage){hp=0;s->actor_status[i]=128;}else hp-=damage;
  r[3]=(uint8_t)hp;r[4]=hp>>8;
  v->numbers[16+i]=(uint8_t)damage;v->numbers[17+i]=damage>>8;
  v->message_kind=3;
 }
 return 1;
}

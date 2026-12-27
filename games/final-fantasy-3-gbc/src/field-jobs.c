#if defined(STATE_HOST) || defined(FF3_WORLD)
#ifndef STATE_HOST
#pragma bank 76
#endif
#include <string.h>
#include "field-jobs.h"
#include "battle-equipment.h"
#include "field-job-assets.h"

#ifdef STATE_HOST
#define service() ((void)0)
#else
void ff3_native_service(void) NONBANKED;
#define service ff3_native_service
#endif

/* Only the 1024-byte field state survives. The live party loader reads the
 * same records on the next encounter. No cached battle record is patched. */
static uint8_t valid(const uint8_t *c){
 const uint8_t *e=c+256;
 return c[0]<22&&c[1]<99&&e[0]<0x98&&e[1]<0x98&&e[2]<0x98&&e[3]<0x62&&e[5]<0x62;
}
/* 3E/D10B -> 34/803D -> 31/AA16. Only c and e persist in the menu. */
static void rebuild(uint8_t *c){
 uint8_t battle[64];
 ff3_equipment_update(c,c+256,battle);
 service();
}

/* 3C/9D68,9DCE -> 9362. Match before filling holes. A stack of 99
 * still accepts the removal, clamping after the original byte addition. */
static uint8_t remove_slot(uint8_t *bag,uint8_t *c,uint8_t slot){
 uint8_t *e=c+256,id=e[slot],i,n;
 if(!id)return 0;
 for(i=0;i<32&&bag[i]!=id;i++);
 if(i==32)for(i=0;i<32&&bag[i];i++);
 if(i==32)return 0x6b;
 n=bag[32+i]+(slot<3?1:e[slot+1]);
 bag[i]=id;bag[32+i]=n>99?99:n;
 e[slot]=0;if(slot>=3)e[slot+1]=0;
 rebuild(c);
 return 0x6e;
}
uint8_t ff3_jobs_unequip(uint8_t *state,uint8_t actor,uint8_t slot) FF3_STATE_BANKED {
 uint8_t *c,result=0,r;
 if(actor>=4)return 0;
 c=state+256+(uint16_t)actor*64;
 if(!valid(c))return 0;
 /* 3D/A5EF has no status restriction. 3C/9DA2 removes 5,3,2,1,0
  * in order, stopping on failure without rolling back earlier items. */
 if(slot!=FF3_JOBS_ALL){
  if(slot>5||slot==4)return 0;
  return remove_slot(state+192,c,slot);
 }
 for(slot=5;;slot--){
  if(slot==4)continue;
  r=remove_slot(state+192,c,slot);
  if(r==0x6b)return r;
  if(r)result=r;
  if(!slot)return result;
 }
}

static uint8_t weapon_type(uint8_t id){
 if(id<0x46||id>=0x57)return 0;
 return id<0x4a?3:id<0x4f?1:2;
}
/* 9C01 calls remove first. Only empty slots reach 9C3C. */
uint8_t ff3_field_equip(uint8_t *s,uint8_t actor,uint8_t slot,uint8_t bag) FF3_STATE_BANKED {
 uint8_t *c,*e,*b=s+192,id,j,n=1,i;
 if(actor>=4||bag>=32||slot>5||slot==4)return 0;
 c=s+256+(uint16_t)actor*64;e=c+256;j=c[0];id=b[bag];
 if(e[slot]||!valid(c)||!id||!b[32+bag])return 0;
 if(id>=0x98||!(field_masks[(uint16_t)id*3+(j>>3)]&(1u<<(j&7))))return 0x6f;
 if(slot<3){
  if(id<0x62||slot!=(id<0x72?0:id<0x8b?1:2))return 0x6f;
 }else{
  uint8_t other=e[slot^6],type=weapon_type(id);
  if(id>=0x62||(other&&field_pairs[type*4+weapon_type(other)]))return 0x6f;
  if(type==2)n=b[32+bag]>20?20:b[32+bag];
 }
 /* 90B9 finds the first matching stack, even if selected later. */
 for(i=0;b[i]!=id;i++);
 if(b[32+i]<n)return 0;
 e[slot]=id;if(slot>=3)e[slot+1]=n;
 b[32+i]-=n;if(!b[32+i])b[i]=0;
 rebuild(c);return 1;
}

/* A097..A15A. A48A draws once from the field stream on a legal
 * potion target, even at full HP. A33C debits only after success. */
uint8_t ff3_field_medicine(uint8_t *s,uint8_t actor,uint8_t bag,FF3FieldRng *rng) FF3_STATE_BANKED {
 uint8_t *b=s+192,*c,id,i,mask,p;
 uint16_t hp,cap,add=0;
 if(actor>=4||bag>=32||!b[32+bag])return 0;
 c=s+256+(uint16_t)actor*64;id=b[bag];
 if(id<0xa6||id>0xaf)return 0;
 if(id<=0xa8){
  if(c[2]&192)return 0;
  if(id==0xa8){
   c[12]=c[14];c[13]=c[15];
   for(i=48;i<64;i+=2)c[i]=c[i+1];
  }else{
   p=id==0xa6?30:120;
   add=3*(p+(((uint16_t)p*(ff3_field_random(rng)>>1))>>8));
  }
 }else if(id==0xa9){
  if(!(c[2]&128))return 0;
  c[2]^=128;add=1;
 }else{
  mask=64u>>(id-0xaa);
  if(id!=0xad&&!(c[2]&mask))return 0;
  c[2]^=mask;
 }
 if(add){
  hp=c[12]|((uint16_t)c[13]<<8);cap=c[14]|((uint16_t)c[15]<<8);
  hp+=add;if(hp>cap)hp=cap;
  c[12]=hp;c[13]=hp>>8;
 }
 if(!--b[32+bag])b[bag]=0;
 return 1;
}

/* 3D/A61B gates entry, 3F/F38A tests consecutive bits. F17E uses an
 * inclusive last index and the last sentinel permits all 22 labels. */
static uint8_t count(const uint8_t *state){
 uint8_t f=state[33]&31,i=0;
 if(!f)return 0;
 while(f&1){i++;f>>=1;}
 return job_counts[i];
}
uint8_t ff3_jobs_count(const uint8_t *state) FF3_STATE_BANKED {
 return count(state);
}
static void save_skill(uint8_t *c){
 uint8_t *to=c+256+16+c[0]*2;
 to[0]=c[16];to[1]=c[17];
}
uint8_t ff3_jobs_open(uint8_t *state,uint8_t actor) FF3_STATE_BANKED {
 uint8_t *c,n=count(state);
 if(!n||actor>=4)return 0;
 c=state+256+(uint16_t)actor*64;
 if((c[2]&0xc0)||!valid(c))return 0;
 save_skill(c); /* 3C/962F -> 96BA, before even the first input */
 return n;
}
void ff3_jobs_close(uint8_t *state,uint8_t actor) FF3_STATE_BANKED {
 uint8_t *c;
 if(actor>=4)return;
 c=state+256+(uint16_t)actor*64;
 if(valid(c))rebuild(c); /* 3C/9624 even after B */
}

static uint8_t distance(uint8_t x,uint8_t y){return x>y?x-y:y-x;}
/* 3D/AD85 writes an ephemeral 7200 table. With no field WRAM cache,
 * read only the requested pairs from the same immutable job rows. */
static uint8_t cost(const uint8_t *c,uint8_t job){
 uint8_t a=job_base[c[0]*8],b=job_base[job*8];
 uint8_t cp=(distance(a>>4,b>>4)+distance(a&15,b&15))*4;
 uint8_t skill=c[256+16+job*2];
 return cp>skill?cp-skill:0;
}
uint8_t ff3_jobs_cost(const uint8_t *state,uint8_t actor,uint8_t job) FF3_STATE_BANKED {
 const uint8_t *c;
 if(actor>=4||job>=count(state))return 0;
 c=state+256+(uint16_t)actor*64;
 return c[0]<22?cost(c,job):0;
}
/* 3C/96A5 followed by 3D/AE23. Preserve error precedence. */
static uint8_t permission(const uint8_t *state,uint8_t actor,uint8_t job){
 const uint8_t *c,*e;
 if(actor>=4||job>=count(state))return 0;
 c=state+256+(uint16_t)actor*64;e=c+256;
 if((c[2]&0xc0)||!valid(c)||job==c[0])return 0;
 if(c[1]<job_base[job*8+1])return 0x3a;
 if(e[0]|e[1]|e[2]|e[3]|e[5])return 0x71;
 if(state[27]<cost(c,job))return 0x72;
 return 0x70;
}
uint8_t ff3_jobs_check(const uint8_t *state,uint8_t actor,uint8_t job) FF3_STATE_BANKED {
 return permission(state,actor,job);
}

static uint8_t cap(uint8_t value){return value>99?99:value;}
/* 3D/ABCA..AD40: replay levels in descending order. MP grows by one
 * for each set bit, base stats use the low three bits of the first byte. */
static void growth(uint8_t *c,uint8_t job){
 const uint8_t *base=job_base+job*8,*mp=job_mp+base[7]*8;
 const uint8_t *p=job_growth+(uint16_t)job*196+c[1]*2;
 uint8_t i,stats,magic,bonus,level=c[1];
 memcpy(c+18,base+2,5);
 c[2]|=1;
 for(i=0;i<8;i++)c[49+i*2]=mp[i];
 while(level){
  if(!(level&7))service();
  level--;p-=2;stats=p[0];magic=p[1];bonus=stats&7;
  for(i=18;i<23;i++,stats<<=1)if(stats&128)c[i]=cap(c[i]+bonus);
  for(i=63;magic;i-=2,magic<<=1)if(magic&128)c[i]=cap(c[i]+1);
 }
 memcpy(c+23,c+18,5);
 for(i=48;i<64;i+=2)if(c[i]>c[i+1])c[i]=c[i+1];
}
uint8_t ff3_jobs_apply(uint8_t *state,uint8_t actor,uint8_t job) FF3_STATE_BANKED {
 uint8_t *c,*from;
 if(permission(state,actor,job)!=0x70)return 0;
 c=state+256+(uint16_t)actor*64;
 state[27]-=cost(c,job);
 save_skill(c); /* 3D/AB9E saves again on confirmation */
 from=c+256+16+job*2;
 c[0]=job;c[16]=from[0];c[17]=from[1];
 growth(c,job);
 service();
 rebuild(c);
 return 1;
}
#endif

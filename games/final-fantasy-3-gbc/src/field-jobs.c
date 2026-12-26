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

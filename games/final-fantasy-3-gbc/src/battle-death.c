#ifndef STATE_HOST
#ifdef FF3_PAIRED
#pragma bank 151
#else
#pragma bank 119
#endif
#endif
#include "battle-death.h"
#include <string.h>
uint8_t ff3_death_start(Ff3Death*s) FF3_STATE_BANKED {
 uint8_t i,j,v[5]={255,255,255,128,0},carry,next;
 if(s->back>1||s->ticket||s->frame||s->wait||s->done)return 0;
 for(i=0;i<13;i++){
  memcpy(s->gradient+i*5,v,5);s->x[i]=s->back?6:25;carry=0;
  for(j=0;j<5;j++){next=v[j]&1;v[j]=(v[j]>>1)|(carry<<7);carry=next;}
 }s->wait=2;s->ticket=1;return 1;
}
uint8_t ff3_death_ack(Ff3Death*s,uint16_t ticket) FF3_STATE_BANKED {
 uint8_t i,j,carry,next,*p;
 if(!s->ticket||s->ticket!=ticket||s->done||!s->wait)return 0;
 if(--s->wait){s->ticket++;return 1;}
 for(i=0;i<13;i++){
  p=s->gradient+i*5;carry=0;for(j=5;j;j--){next=p[j-1]>>7;p[j-1]=(p[j-1]<<1)|carry;carry=next;}
  if(carry)s->x[i]+=s->back?1:-1;
 }s->frame++;if(s->frame==37)s->done=1;else s->wait=2;s->ticket++;return 1;
}
uint8_t ff3_death_remove(Ff3BattleResult*s,uint8_t mask,uint8_t reward,uint8_t*counts) FF3_STATE_BANKED {
 return ff3_death_slots(s->types,mask,reward,counts,&s->remaining);
}
uint8_t ff3_death_slots(uint8_t*types,uint8_t mask,uint8_t reward,uint8_t*counts,uint8_t*remaining) FF3_STATE_BANKED {
 uint8_t i,t,n=0;if(reward>1)return 0;
 for(i=0;i<8;i++)if(types[i]>3&&types[i]!=255)return 0;
 for(i=0;i<8;i++){t=types[i];if(mask&(128>>i)){if(reward&&t!=255)counts[t]++;types[i]=255;}else if(t!=255)n++;}
 *remaining=n;return 1;
}

#if defined(FF3_PAIRED) && !defined(STATE_HOST)
#include "battle-workspace.h"
#include "text-vblank.h"
void ff3_native_service(void) NONBANKED;
void ff3_party_copy(uint8_t bank,const void*src,void*dst,uint16_t n) NONBANKED;
/* BB94..BCCB advances row r by clamp(frame-r,0,25). Index the
 * resident graphics-13 stamps by that displacement once per wipe.
 * The edge is NOT monotone. Only a fully white prefix and a fully
 * black suffix can bypass the original bitplane compositor.
 * D740 is free until residual objects are unpacked. */
#define first ((uint8_t*)0xd740)
#define after ((uint8_t*)0xd754)
void ff3_death_bands(uint8_t bank,const uint8_t*stamps,const uint8_t*edges,uint8_t back) BANKED {
 uint8_t i,x,j,id,v,bits[8],*p=battle_workspace.map;
 for(i=0;i<4;i++){ff3_party_copy(bank,stamps+160u*i,p+160u*i,160);ff3_native_service();}
 memset(text_staging,0,256);memset(first,26,20);memset(after,0,20);
 for(i=0;i<=25;i++){
  p=battle_workspace.map+20u*(back?6+i:25-i);
  for(x=0;x<20;x++){
   id=p[x];v=text_staging[id];
   if(!v){
    ff3_party_copy(bank,edges+8u*id,bits,8);
    v=bits[0]==255?1:bits[0]?3:2;
    for(j=1;j<8;j++)if(bits[j]!=bits[0])v=3;
    text_staging[id]=v;ff3_native_service();
   }
   if(v!=1&&first[x]==26)first[x]=i;
   if(v!=2)after[x]=i+1;
  }
  ff3_native_service();
 }
}
/* A fully erased cell has no remaining BG or residual OBJ ink. */
void ff3_death_clear(uint8_t bank,const uint8_t*entry,uint8_t n) BANKED {
 uint8_t k,x,y,j,*o=(uint8_t*)0xd740;
 ff3_party_copy(bank,entry,&k,1);
 y=k/20;x=k%20;battle_workspace.map[(uint16_t)y*32+x]=0;
 for(j=0;j<n;j++,o+=4)if(o[0]==32+y*8&&o[1]==8+x*8)o[0]=0;
 ff3_native_service();
}
/* A single occupied slot owns all ink in its cell. Store a conservative
 * first picture and length. Keep mixed slots, clipped columns and long
 * intervals on the full mask path. */
uint8_t ff3_death_span(const uint8_t*c) BANKED {
 uint8_t i,r,lo=13,hi=0,x=c[0],start,end;
 if(c[23]||!first[x])return 255;
 for(i=0;i<8;i++)if(c[15+i]){
  r=(c[7+i]-48)>>3;
  if(r<lo)lo=r;if(r>hi)hi=r;
 }
 start=first[x]+lo;end=after[x]+hi;
 /* A column crossing a layout gap may never go fully black. Code
  * seven skips the intact prefix only, never the trailing edge. */
 if(start>31)return 255;
 if(after[x]>25||end<start||end-start>6)return start|224;
 return start|((end-start)<<5);
}
#endif

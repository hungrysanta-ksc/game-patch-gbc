/* Differential test adapter. Build with STATE_HOST and game-state.c.
 * No fixtures or ROM bytes are linked to the exported source. */
#include "../src/battle-victory.c"
#include <stdio.h>
int main(int argc,char**argv){
 uint8_t state[1024],rec[256],i,msg;Ff3Victory v;FF3BattleRng rng;
 FILE*in,*out;
 if(argc!=3||!(in=fopen(argv[1],"rb"))||!(out=fopen(argv[2],"wb")))return 1;
 while(fread(state,1,1024,in)==1024){
  memset(&v,0,sizeof(v));
  if(fread(rec,1,256,in)!=256||fread(v.ids,1,4,in)!=4||fread(v.counts,1,4,in)!=4||
     fread(v.uses,1,16,in)!=16||fread(&rng,1,259,in)!=259)return 2;
  for(i=0;i<4;i++){v.status[i]=rec[64*i+1];v.multiplier[i]=rec[64*i+53];}
  if(!tally(&v,&rng,state))return 3;
  while((msg=advance(&v,&rng,state))!=0){
   fputc(msg,out);fputc(v.subject,out);fputc(v.value&255,out);fputc(v.value>>8,out);
  }
  fputc(0,out);fwrite(state,1,1024,out);fwrite(rng.counter,1,3,out);
 }
 fclose(out);fclose(in);return 0;
}

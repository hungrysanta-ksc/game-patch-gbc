#ifndef STATE_HOST
#pragma bank 182
#endif
#include <string.h>
#include "battle-victory.h"
#include "battle-victory-assets.h"
#ifdef STATE_HOST
#define service() ((void)0)
#else
void ff3_native_service(void) NONBANKED;
#define service ff3_native_service
#endif

static uint16_t word(const uint8_t*p){return p[0]|((uint16_t)p[1]<<8);}
static void add(uint8_t*dst,uint16_t n,uint8_t high){
 uint16_t old=word(dst);n+=old;dst[0]=n;dst[1]=n>>8;dst[2]+=high+(n<old);
}
static uint8_t roll(FF3BattleRng*rng,uint8_t high){
 uint8_t n;ff3_battle_random(rng,1,0,high,&n);return n;
}
/* BFB3: a full matching stack leaves X on the quantity byte. The
 * original odd-stride scan cannot reach $40. Stop without corrupting RAM. */
static uint8_t give(uint8_t*bag,uint8_t id){
 uint8_t i;
 for(i=0;i<32;i++)if(bag[i]==id){
  if(bag[32+i]>=99)return 0;
  bag[32+i]++;return 1;
 }
 for(i=0;i<32;i++)if(!bag[i]){bag[i]=id;bag[32+i]++;return 1;}
 return 0;
}
static void drop(Ff3Victory*s,FF3BattleRng*rng,uint8_t*bag,uint8_t p){
 uint8_t n,k,id;
 if(roll(rng,6)>=(p>>5))return;
 n=roll(rng,255);
 k=n<48?0:n<96?1:n<144?2:n<192?3:n<216?4:n<240?5:n<252?6:7;
 id=victory_items[(p&31)*8+k];
 if(id&&give(bag,id)&&s->length<48)s->drops[s->length++]=id;
}
static uint8_t tally(Ff3Victory*s,FF3BattleRng*rng,uint8_t*state){
 uint8_t i,count,alive=0;uint16_t xp;const uint8_t*row;
 for(i=0;i<4;i++)if(!(s->status[i]&192)){
  if(state[256+(uint16_t)i*64]>=22)return 0;
  alive++;
 }
 if(!alive)return 0;
 /* BC29 divides each monster's EXP before multiplying by the death count. */
 for(i=0;i<4;i++){
  count=s->counts[i];if(!count)continue;
  row=victory_rows+(uint16_t)s->ids[i]*6;
  xp=word(row)/alive;
  do{
   add(s->xp,xp,0);add(s->gil,word(row+2),0);
   drop(s,rng,state+192,row[5]);s->cp+=row[4];service();
  }while(--count);
 }
 add(state+28,word(s->gil),s->gil[2]);
 if(s->cp){s->cp=(s->cp>>2)+1;state[27]=state[27]>255-s->cp?255:state[27]+s->cp;}
 return 1;
}
static uint8_t skill(Ff3Victory*s,uint8_t*c){
 uint8_t i,m=s->multiplier[s->actor];uint16_t sum=c[17];
 for(i=0;i<4;i++){sum+=(uint16_t)s->uses[s->actor*4+i]*(m>>6)*4;m<<=2;}
 if(sum<100){c[17]=sum;return 0;}
 c[17]=0;if(c[16]>=98)return 0;c[16]++;return 1;
}
static uint8_t at_least(const uint8_t*x,const uint8_t*t){
 return x[2]==t[2]?word(x)>=word(t):x[2]>t[2];
}
static uint8_t growth(Ff3Victory*s,FF3BattleRng*rng,uint8_t*c){
 const uint8_t*g;uint16_t hp;uint8_t i,n,l=c[1],v=c[20],mask;
 add(c+3,word(s->xp),s->xp[2]);
 /* BE5E's SBC inherits clear carry from the 24-bit sum. The actual
  * compare and replacement immediates differ in the middle byte. */
 if(c[5]>0x98||(c[5]==0x98&&word(c+3)>0x967f)){c[3]=0x7f;c[4]=0x99;c[5]=0x98;}
 if(l>=98||!at_least(c+3,victory_levels+(uint16_t)l*3))return 0;
 c[1]++;n=v+roll(rng,v>>1)+c[1]*2;hp=word(c+14)+n;
 if(hp>9999)hp=9999;c[14]=hp;c[15]=hp>>8;
 g=victory_growth+(uint16_t)c[0]*196+(uint16_t)l*2;
 mask=g[0];n=mask&7;
 for(i=18;i<23;i++,mask<<=1)if(mask&128){
  c[i]=c[i]+n>99?99:c[i]+n;c[i+5]=c[i+5]+n>99?99:c[i+5]+n;
 }
 mask=g[1];for(i=49;i<64;i+=2,mask>>=1)if((mask&1)&&c[i]<99)c[i]++;
 return 1;
}
/* BD3B..BF7B: advance exactly once per completed 8FF7 script. */
static uint8_t advance(Ff3Victory*s,FF3BattleRng*rng,uint8_t*state){
 uint8_t*c;
 s->subject=255;
 if(s->stage==0){s->value=word(s->gil);s->stage++;return 45;}
 if(s->stage==1){s->value=s->cp;s->stage++;return 46;}
 if(s->stage==2){s->value=word(s->xp);s->stage++;return 64;}
 if(s->stage<3+s->length){s->value=s->drops[s->stage++-3];return 41;}
 s->value=0;
 while(s->actor<4){
  service();
  if(s->status[s->actor]&192){s->actor++;continue;}
  c=state+256+(uint16_t)s->actor*64;s->subject=s->actor;
  if(s->stage!=255){s->stage=255;if(skill(s,c))return 34;}
  s->stage=3+s->length;s->actor++;
  if(growth(s,rng,c))return 32;
 }
 return 0;
}

#ifndef STATE_HOST
#include "battle-motion-sprites.h"
#include "battle-strike-video.h"
#include "battle-script-video.h"
#include "battle-status-oam.h"
#include "battle-party-oam.h"
#include "battle-entry-tail.h"
#include "battle-message.h"
#include "battle-live-party.h"
#include "text-vblank.h"
#include "memory.h"
void ff3_party_copy(uint8_t bank,const void*src,void*dst,uint16_t n) NONBANKED;
extern Ff3EntryDisplay party_motion;
extern Ff3StatusOam status_state;
extern Ff3EntryTail status_tail;
extern Ff3PartyOam party_state;
extern volatile uint8_t party_page,party_pending;
extern uint8_t next_page;
extern uint8_t __at(0xdc00) party_oam0[160];
extern uint8_t __at(0xdd00) party_oam1[160];
extern uint8_t ff3_game_state[1024];
extern volatile uint8_t party_work,party_error;
void ff3_party_refresh_present(void) BANKED;
#define random_state ((FF3BattleRng*)0xd600)
/* Arm the prepared page several blanks ahead. A busy audio tick can
 * straddle the previous frame without slipping the requested OAM swap. */
static void schedule_pose(uint16_t start,uint8_t frames){
 uint16_t elapsed;
 while((uint16_t)(sys_time-start)<(uint8_t)(frames-5)){service();__asm halt __endasm;}
 next_page=party_page^1;
 __critical {
  elapsed=sys_time-start;
  party_pending=elapsed<frames?frames-elapsed:1;
 }
 while(party_pending){service();__asm halt __endasm;}
}
/* B284..B2F5. Reuse normal pose 2 and load the six extra tiles per job
 * only after command icons and attack tiles have been released. */
static uint8_t cheer(void){
 uint8_t i,k,form;uint16_t start=0;
 memset(status_state.status,255,4);memset(status_state.targets,0,4);
 for(i=0;i<4;i++){
  uint8_t job=ff3_game_state[256+(uint16_t)i*64];if(job>=22)return 0;
  ff3_party_copy(182,victory_pose+(uint16_t)job*96,text_staging,96);
  ff3_text_copy(0,0x8390+(uint16_t)i*96,text_staging,96);service();
 }
 for(i=0;i<4;i++){
  form=party_motion.status[i];if(!(form&192))party_motion.pose[i]=form&5?14:17+i;
 }
 ff3_party_refresh_present();if(party_error)return 0;
 start=sys_time;party_work=2;
 /* Only the six objects of each eligible actor change. Prepare the
  * next shadow while the current pose is visible, leaving the other
  * objects (including any stone fragments) at their published slots. */
 for(k=1;k<=4;k++){
  uint8_t*next=party_page?party_oam0:party_oam1;
  memcpy(next,party_page?party_oam1:party_oam0,160);
  for(i=0;i<4;i++){
   form=party_motion.status[i];if(form&192)continue;
   if(k==4){ff3_entry_tail_pose(&status_tail,i);party_state.pose[i]=status_tail.motion.pose[i];}
   else party_state.pose[i]=form&5?(k&1?11:14):(k&1?2:17+i);
   if(!ff3_party_actor_oam(&party_state,i,text_staging)||
      !ff3_party_actor_oam_v6(text_staging,party_state.battle_type==0x88,i,next+32+i*24))return 0;
   service();
  }
  schedule_pose(start,k==4?53:32);
  memcpy(party_motion.pose,party_state.pose,4);
  start+=32;
 }
 return 1;
}
uint8_t ff3_victory_begin(void) BANKED {
 Ff3Victory*s=FF3_VICTORY;uint8_t i;
 if(!cheer())return 0;
 memset(s,0,sizeof(*s));
 for(i=0;i<4;i++){
  if(!ff3_wram_copy(5,(uint16_t)i*64+1,s->status+i,1,0)||
     !ff3_wram_copy(5,(uint16_t)i*64+53,s->multiplier+i,1,0))return 0;
  ff3_motion_rng_copy(battle_rng_cursor.variant,i*64,random_state->table+(uint16_t)i*64);service();
 }
 if(!ff3_wram_copy(5,1020,s->counts,4,0)||!ff3_wram_copy(5,FF3_COMMAND_USES,s->uses,16,0))return 0;
 memcpy(s->ids,message_monsters+8,4);
 memcpy(random_state->counter,battle_rng_cursor.counter,3);
 return tally(s,random_state,ff3_game_state);
}
uint8_t ff3_victory_next(void) BANKED {
 Ff3Victory*s=FF3_VICTORY;
 s->message=advance(s,random_state,ff3_game_state);
 memcpy(battle_rng_cursor.counter,random_state->counter,3);
 if(!s->message)return 0;
 memset(&action_script,0,sizeof(action_script));
 action_script.script=s->subject==255?2:4;action_script.effect=2;action_script.result=64;
 action_script.speed=ff3_game_state[16]&7;
 memset(action_script.names,255,4);memset(action_script.messages,255,10);
 action_script.names[0]=s->subject;action_script.messages[0]=s->message;
 action_request=1;return 1;
}
#endif

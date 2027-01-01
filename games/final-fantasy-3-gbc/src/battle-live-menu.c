#pragma bank 117
#include <gb/cgb.h>
#include <string.h>
#include "battle-live-menu.h"
#include "battle-live-command.h"
#include "battle-live-ui.h"
#include "battle-live-items.h"
#include "battle-live-item-video.h"
#include "episode-item.h"
#include "battle-live-party.h"
#include "battle-select.h"
#include "battle-party.h"
#include "battle-entry-tail.h"
#include "battle-status-video.h"
#include "battle-status-oam.h"
#include "battle-dense-oam.h"
extern uint8_t __at(0xd6a0) animation_base[160];
#include "battle-workspace.h"
#include "battle-encounter.h"
#include "battle-effect-freeze.h"
#include "battle-script-video.h"
#include "memory.h"
#include "text-vblank.h"
#include "live-menu-assets.h"
#include "battle-row.h"
#include "battle-row-select.inc"
#include "strike-assets.h"
#ifdef FF3_ROUTE
#include "journey-offsets.h"
#endif
uint8_t menu_request,menu_enabled,menu_error;
static uint8_t menu_clock,hand_x,hand_y;
typedef struct {Ff3Target target;uint8_t row,held,repeat;} Menu;
extern Ff3EntryTail status_tail;
extern Ff3EntryDisplay party_motion;
extern Ff3StatusOam status_state;
extern volatile uint8_t party_error;
extern uint8_t ff3_game_state[1024],party_work;
#include "battle-profile.h"
extern volatile uint8_t native_request,native_argument;
void ff3_native_service(void) NONBANKED;
void ff3_party_copy(uint8_t,const void*,void*,uint16_t) NONBANKED;
void ff3_party_refresh_present(void) BANKED;
void ff3_status_command_palette(void) BANKED;
#define ui ((Ff3Party*)0xd600)
#define env ((Ff3TargetEnv*)0xd640)
static uint8_t move(uint16_t at,void*p,uint8_t n,uint8_t write){if(!ff3_wram_copy(5,at,p,n,write)){menu_error=1;return 0;}ff3_native_service();return 1;}
static uint8_t collect(uint8_t op,uint8_t a,uint8_t b,uint8_t c){uint8_t q[4];q[0]=op;q[1]=a;q[2]=b;q[3]=c;if(!move(1496,q,4,1))return 0;turn_request=4;ff3_live_turn_update();if(turn_error){menu_error=2;return 0;}if(!move(1440,ui,55,0))return 0;
 memcpy(status_state.targets,ui->selected,4);return 1;}
static void hp_records(void){uint8_t i;for(i=0;i<4;i++)if(!move(i*64,(uint8_t*)ui+i*64,64,0))return;}
uint8_t menu_step_actor(void) BANKED {return hand_x;}
static void step(uint8_t actor,uint8_t back){uint8_t i,direction,mode=menu_enabled;
 /* The old selection actor ($53) steps back even after the collector has
  * moved to another actor. No glyph/CHR reload: all poses remain resident. */
 if(actor>=4){menu_error=9;return;}menu_enabled=4;hand_x=actor;
 direction=ff3_entry_step(&party_motion,actor,back);
 do{
  ff3_entry_motion_direction(&party_motion,direction);
  for(i=0;i<4;i++){status_state.x[i]=party_motion.x[i];status_state.y[i]=party_motion.y[i];}
  ff3_party_refresh_present();if(party_error){menu_error=10;return;}
  for(i=0;i<4&&party_motion.x[i]==party_motion.destination[i];i++);
 }while(i<4);
 memcpy(&status_tail.motion,&party_motion,sizeof(party_motion));ff3_entry_tail_pose(&status_tail,actor);
 party_motion.pose[actor]=status_tail.motion.pose[actor];ff3_party_refresh_present();
 if(menu_enabled==8)dense_state=4; /* next actor needs a new stationary set */
 menu_enabled=mode;
}
static void show(void){uint8_t commands[4],queued[5];
 if(!move(1440,ui,55,0))return;
 while(ui->phase==FF3_PARTY_AUTO)if(!collect(7,0,0,0))return;
 /* hp_records reuses the projection, so retain the 7BE1 flag first. */
 memcpy(queued,ui->command,4);queued[4]=ui->magic;
 if(ui->phase==FF3_PARTY_READY){if(!collect(5,0,0,0))return;memset(status_state.targets,0,4);menu_enabled=3;hp_records();ff3_live_ui_menu(queued,queued,0,(uint8_t*)ui);return;}
 if(ui->phase!=FF3_PARTY_SELECT){menu_error=8;return;}
 ff3_party_copy(43,live_menu_jobs+(uint16_t)ff3_game_state[256+(uint16_t)ui->actor*64]*4,commands,4);
 /* Restore max HP from canonical records before applying command labels. */
 hp_records();
 if(!ff3_live_ui_menu(commands,queued,1,(uint8_t*)ui)){menu_error=3;return;}
 if(!move(1440,ui,55,0))return;step(ui->actor,0);
}
static void environment(void){uint8_t i,raw[2];
 /* Layout is source slot navigation, independent of the compact positions. */
 extern const uint8_t live_menu_layouts[];
 ff3_party_copy(43,live_menu_layouts+(uint16_t)status_tail.layout*8,env->layout,8);memcpy(env->monsters,status_tail.types,8);
 for(i=0;i<4;i++){env->party[i]=i;if(!move(i*64+1,raw,2,0))return;env->excluded[i]=raw[1]&1;}
 env->back=encounter_type==0x88;
}
/* $AD/$AE are the selection, never a substitute first-target index.
 * Use the two command cursor bytes for a mask and page during targeting. */
static void cursor(const Menu*m){
 if(menu_enabled==9){const uint8_t*p=(const uint8_t*)&m->target;hand_x=p[4];hand_y=104+(p[1]-p[3])*8;}
 else if(menu_enabled==1){hand_x=4;hand_y=104+m->row*8;}
 /* 9DCC duplicates a single party bit in both nibbles. 9AF2 only
  * consumes the upper four and 9B8C masks the same nibble on accept. */
 else if(menu_enabled==2||menu_enabled==6){hand_x=m->target.ad?m->target.ad:(m->target.ae&240);hand_y=m->target.ad?0:8;}
 ff3_party_refresh_present();
}
static void hand(uint8_t*out,uint8_t x,uint8_t y){uint8_t i;
 /* 32/92CB mirrors the whole hand in a back attack. The command
  * and inventory hands still point right into the fixed text. */
 uint8_t flip=menu_enabled!=1&&menu_enabled!=9&&encounter_type==0x88;
 /* A7CD replaces, rather than overlays, the hand in its four slots.
  * The arrow has no separate OAM or scanline reservation. */
 if(menu_enabled==10){out[0]=y&127;out[1]=x;out[2]=93;out[3]=(y&128)?35:3;memset(out+4,0,12);return;}
 for(i=0;i<4;i++,out+=4){out[0]=y+16+(i>>1)*8;out[1]=x+8+((i^flip)&1)*8;out[2]=89+i;out[3]=flip?35:3;}
}
#ifdef FF3_PAIRED
extern uint8_t __at(0xd4c0) status_source[64];
#else
extern uint8_t status_source[64];
#endif
/* Keep the actual 9F11 page, including holes. Adapt only its anchor:
 * NES Y is one before the top, V6 has an 8px formation retreat. */
static uint8_t numerals(uint8_t*out,uint8_t n){
 uint8_t i,x,y,back=encounter_type==0x88;
 for(i=0;i<8;i++){
  const uint8_t*q=status_source+32+i*4;
  if(q[0]==240)continue;
  if(n>=40||q[0]<39||q[0]>143)return 0;
  x=(back?248-q[3]:q[3])-16;y=q[0]-39;
  if(status_tail.layout==9){x=(uint16_t)x*2/3;y=(uint16_t)y*2/3+26;}
  else{x-=((x+7)>>3);y-=((y+7)>>3);y+=25;}
#ifdef FF3_ROUTE
  /* 9F11 uses the same target column as the enemy plane. The first
   * confirmation can project to x=0 in hardware OAM coordinates. */
  {const uint8_t*d=journey_offsets[party_profile-4];
   x+=d[0];if(!d[3])x+=(i>>1)*d[2];else if(i>=d[3])x+=d[2];y+=d[i&1?4:1];
   if(x<8)x=8;
  }
#endif
  if(x<8||x>160)return 0;
  out[n*4]=y;out[n*4+1]=back?168-x:x;
  out[n*4+2]=q[1];out[n*4+3]=q[2];n++;
 }
 return n;
}
/* Stream actors AND residuals. Reserve 8..23 for the original two
 * hand pages and 24..31 for all eight confirmations. While stepping,
 * keep the moving actor in the unused hand area, including toad hops. */
static uint8_t menu_plan(uint8_t*out,uint8_t moving){
 uint8_t i,n=0,first=8+hand_x*6;uint8_t*p;
 if(dense_state!=2||moving||menu_enabled==7){
  uint8_t fixed=8-FF3_MENU_DIGITS;
  /* Pose 9 starts eight rows later. The first two 3x2 cells can
   * use their owner's blank 9F11 icon slots until the next rebuild.
   * This removes two tight HBlank deadlines without delaying TIMA. */
  i=8;
  if(party_motion.pose[0]==9&&status_state.status[0]==255&&(!moving||first!=8)&&
     !out[2]&&!out[6]&&out[34]==1&&out[38]==2){
   memcpy(out,out+32,8);i=10;
  }
  /* Keep leading enemy fragments in the unused end of the numeral
   * range AFTER copying the actors. The full two pages of hands remain
   * available during group selection. */
  for(;i<40;i++){
   if(i>=32&&i<32+fixed)continue;
   if(moving&&i>=first&&i<first+6)continue;
   p=out+i*4;
   if(*p&&(p[2]||(p[3]&8))){memcpy(animation_base+n*4,p,4);n++;}
  }
  if(!ff3_dense_begin(animation_base,n))return 0;
  if(moving){memmove(out+32,out+first*4,24);menu_enabled=8;}
  if(fixed)memcpy(out+128-fixed*4,out+128,fixed*4);
  memcpy(out+128,animation_base+128,32);
  memset(out+(moving?56:32),0,128-fixed*4-(moving?56:32));
 }
 return !dense_error;
}
static void read_hand(uint8_t id,uint8_t *xy){
#ifdef FF3_PAIRED
 ff3_hand_xy(party_profile,id,xy);
#else
 uint16_t off=(uint16_t)(party_profile-4)*24+id*2;
 ff3_party_copy(FF3_HAND_BANK,live_menu_anchors+off,xy,2);
#endif
}
#ifdef FF3_ROUTE
/* 9F11 leaves two transparent CHR 0 records per unaffected member.
 * Reuse only these holes on fresh stationary pages. Keep all six actor
 * records and the enemy residuals at their original offsets for BE89.
 * This avoids 21 timed rewrites in the castle's five-enemy back attack. */
static uint8_t single_page(uint8_t*out,uint8_t n,uint8_t digits){
 uint8_t i,j=0,stepping=menu_enabled==4||menu_enabled==7,need=n+digits-(stepping?40:36),xy[2],id=0;
 for(i=0;i<8;i++)if(!out[i*4+2]&&!(out[i*4+3]&24))j++;
 if(j<need)return 0;
 if(digits&&!numerals(animation_base,0)){menu_error=14;return 1;}
 if(menu_enabled==1||menu_enabled==10)hand(animation_base+digits*4,hand_x,hand_y);
 else if(!stepping){
  while(!(hand_x&(128>>id)))id++;
  read_hand(id,xy);
  if(xy[0]>144||xy[1]>128){menu_error=4;return 1;}
  hand(animation_base+digits*4,xy[0],xy[1]);
 }
 for(i=j=0;j<need;i++)if(!out[i*4+2]&&!(out[i*4+3]&24)){
  memcpy(out+i*4,animation_base+j*4,4);j++;
 }
 if(n<40)memcpy(out+n*4,animation_base+j*4,(40-n)*4);
 return 1;
}
#endif
void ff3_live_menu_objects(uint8_t*out) BANKED {uint8_t i,n=0,id,xy[2],delta,first=0,limit=8,count=0,digits=0,moving=menu_enabled==4;
 if(menu_enabled==3){if(dense_state)ff3_dense_stop();return;}
 if(!menu_enabled||menu_enabled>10)return;
 if(menu_enabled==8){if(!numerals(out,24))menu_error=14;return;}
 for(i=0;i<8;i++)if(status_source[32+i*4]!=240)digits++;
 /* No hand during BE89. A dense page still needs its release below. */
 if(moving&&!dense_state&&!digits)return;
 for(n=40;n&&!out[(n-1)*4];n--);
 if(menu_enabled==2||menu_enabled==6){
  if(!hand_x){menu_error=5;return;}
  for(i=0;i<8;i++)if(hand_x&(128>>i))count++;
 }
#ifdef FF3_ROUTE
 if(!dense_state&&n+digits>36&&(menu_enabled==1||menu_enabled==10||(menu_enabled==2&&count==1&&!(hand_y&8)))&&single_page(out,n,digits))return;
#endif
 if(moving||menu_enabled==7){
#ifdef FF3_ROUTE
  /* BE89/9F11 refresh all icon slots while targets are confirmed.
   * With eight residuals (329), put only the overflow numerals in
   * transparent slots. Keep both actor and enemy indices stable. */
  if(!dense_state&&n+digits>40&&single_page(out,n,digits))return;
#endif
  if(n+digits<=40){
   if(dense_state)ff3_dense_stop();
   if(digits&&!numerals(out,n))menu_error=14;
   return;
  }
 }
 /* The normal two-enemy layout leaves eight transparent status
  * objects when nobody has an icon. Reuse only those empty slots.
  * Stationary pages are fresh, and BE89 regenerates all eight on entry.
  * This keeps the two-item-hand raster independent of multiplexing. */
 if(!dense_state&&digits&&n<=32&&count<=2){
  for(i=0;i<8;i++)if(out[i*4+2]||(out[i*4+3]&24))break;
  if(i==8){if(!numerals(out,0)){menu_error=14;return;}digits=0;}
 }
 if(dense_state||n+digits>36||(menu_enabled==5&&n+digits>32)||(count>1&&
   (digits||n>32||status_state.status[0]!=255||status_state.status[1]!=255||status_state.status[2]!=255||status_state.status[3]!=255))){
  if(!menu_plan(out,moving)){menu_error=13;return;}
  if(!numerals(out,24)){menu_error=14;return;}
  n=8;
 }else if(digits){n=numerals(out,n);if(!n){menu_error=14;return;}}
 if(moving||menu_enabled==7)return;
 if(menu_enabled==5){ff3_live_items_objects(out,n);return;}
 if(menu_enabled==1||menu_enabled==9||menu_enabled==10){hand(out+n*4,hand_x,hand_y);return;}
 if(!dense_state&&n<32)n=32;
 /* 32/9A93 alternates physical nibbles, not groups of four live
  * targets. A single bit always selects its own half. */
 if(!(hand_y&8)&&count>1&&((hand_x&15)||dense_state)){
  hand_y^=32;hand_y|=16;
  if(hand_y&32)first=4;else limit=4;
 }
 for(i=first;i<limit;i++)if(hand_x&(128>>i)){
  ff3_native_service();id=(hand_y&8)+i;
  read_hand(id,xy);
  if(id>=8){delta=party_motion.x[i]-((party_motion.rows[i]&1)?224:208);xy[0]+=encounter_type==0x88?(uint8_t)-delta:delta;}
  if(xy[0]>144||xy[1]>128){menu_error=4;return;}
  if(n>36)n=0;hand(out+n*4,xy[0],xy[1]);n+=4;
 }
}
static uint8_t item_finish(Menu*m,uint8_t actor,uint8_t accept){Ff3LiveItems s;uint8_t slot;
 if(!ff3_live_items_read(&s)){menu_error=12;return 0;}
 if(!ff3_live_items_equipment(actor)){menu_error=12;return 0;}
 slot=s.cursor.column?(s.cursor.column-1)*4+s.cursor.row:32+(s.cursor.row>>1);
 if(!collect(accept?8:1,accept?slot:0,accept?m->target.b4:0,accept?m->target.b5:0))return 0;
 menu_enabled=1;m->row=0;ff3_live_ui_restore();step(actor,1);show();return 1;
}
/* 35/B655..B874. The list and the target never own the cursor together.
 * The first four target bytes hold highest level, row, column and scroll. */
uint8_t ff3_live_ui_spells(const uint8_t*rows,uint8_t focus) BANKED;
static uint8_t spell_row(uint8_t actor,uint8_t level,uint8_t*row){
 uint16_t offset=(uint16_t)actor*64;
 uint8_t bits,id,j=3,job=ff3_game_state[256+offset];
 memset(row,255,6);
 if(level>=8)return 1;
 if(job>=22||!move(offset+7+level,row+1,1,0))return 0;
 row[0]=level+1;row[2]=ff3_game_state[305+offset+2*level];
 bits=ff3_game_state[519+offset+level]&127;
 for(id=(7-level)*7;bits&&j<6;bits>>=1,id++)if(bits&1){
  /* B74A: retain the name even if B8FD denies the current job.
   * The early-close bit in the property table is private to B964. */
  const uint8_t*entry=live_learned_spells+(uint16_t)id*5;
  row[j++]=(entry[4-(job>>3)]&(1<<(job&7)))?id:id|128;
 }
 return 1;
}
static uint8_t spell_page(uint8_t actor,uint8_t top,uint8_t focus){
 uint8_t rows[24],i;
 for(i=0;i<4;i++)if(!spell_row(actor,top-i,rows+i*6))return 0;
 return ff3_live_ui_spells(rows,focus);
}
/* 35/B9F0..BA25: both spells and item effects skip manual targeting.
 * Only death/stone affect this eight-slot scan. A65E handles later
 * changes and jumping. C0 is retained even for a single survivor. */
static uint8_t auto_enemies(Ff3Target*t){
 uint8_t i,status;
 t->b4=0;t->b5=192;
 for(i=0;i<8;i++){
  if(!move((uint16_t)(i+4)*64+1,&status,1,0))return 0;
  if(!(status&192))t->b4|=128>>i;
 }
 return 1;
}
static void spell_key(Menu*m,uint8_t actor,uint8_t key){
 uint8_t *p=(uint8_t*)&m->target,old=p[3],col=p[2],row[6],id,property;
 const uint8_t*entry;
 key&=(uint8_t)(~key)+1;
 if(key==2){
  /* B8EE -> 99FD -> 9955 initializes the command cursor again. */
  m->row=0;ff3_live_ui_restore();menu_enabled=1;
  if(!collect(1,0,0,0))return;
  step(actor,1);show();return;
 }
 if(key==1){
  if(!spell_row(actor,p[0]-p[1],row)){menu_error=15;return;}
  id=row[3+p[2]];
  /* B88D denies Mini in restricted battles without hiding its name. */
  if(id==47&&!move(819,&property,1,0))return;
  if(id>=56||(id==47&&(property&16))||!row[1]){native_argument=6;native_request=7;return;}
  native_argument=5;native_request=7; /* B8BB, only after B877 succeeds */
  entry=live_learned_spells+(uint16_t)id*5;property=entry[1];
  memset(&m->target,0,sizeof(m->target));
  /* B979 -> BA27 summons reserve only their ID. B983 -> B9F0
   * reserves an automatic group without writing a cursor number. */
  if(!(property&24)||(property&64)){
   if((property&64)&&!auto_enemies(&m->target))return;
   if(!collect(9,id,m->target.b4,m->target.b5))return;
   ff3_live_ui_restore();menu_enabled=1;m->row=0;step(actor,1);show();return;
  }
  /* B964 -> B9A4 closes the list to expose HP before Cure targets. */
  if(entry[0]&64)ff3_live_ui_restore();
  environment();if(!ff3_target_valid(env)){menu_error=4;return;}
  ff3_target_begin(&m->target,env,((property&32)?0:1)|((property&128)?2:0));
  m->row=id;menu_enabled=6;return;
 }
 if(key==16&&p[1]){p[1]--;if(p[1]<p[3])p[3]--;}
 if(key==32&&p[1]<p[0]){p[1]++;if(p[1]-p[3]==4)p[3]++;}
 if(key==64&&p[2])p[2]--;
 if(key==128&&p[2]<2)p[2]++;
 p[4]=33+36*p[2];
 if((old!=p[3]||col!=p[2])&&!spell_page(actor,p[0]-p[3],p[2]))menu_error=15;
}
/* 34/9951..99C6: first horizontal input arms that side. The second
 * enters A71C/A750 with a hidden list slot (4/5). Reuse target scratch
 * for the direction latch, then the pending command and exact cancel key.
 * While choosing a row the targeting hand has no other owner. */
static void choose_row(Menu*m,uint8_t actor,uint8_t key){
 Ff3Row s;
 if(menu_enabled==1){
  if(m->target.ad!=key){m->target.ad=key;return;}
  s.actor=actor;s.formation=encounter_type;
  s.command=2+((key==128)^(encounter_type==0x88));
  /* 88A4 applies back-attack reversal to the in-battle equipment copy. */
  s.equipment_row=ff3_game_state[527+(uint16_t)actor*64]^(encounter_type==0x88);
  if(!collect(3,s.command+2,s.command,0))return;
  if(!row_begin(&s)){menu_error=7;return;}
  native_argument=s.phase==FF3_ROW_REJECTED?6:5;native_request=7;
  if(s.phase==FF3_ROW_PENDING){
   m->target.ad=s.command;m->target.ae=s.cancel;m->repeat=8;
   hand_x=s.arrow_x-(encounter_type==0x88?8:72);
   hand_y=(s.arrow_y-17-actor*4)|((s.arrow_attr&64)?128:0);
   /* The packed menu bank has no CHR alignment contract. */
   ff3_party_copy(43,live_menu_hand+64,text_staging,16);ff3_text_copy(0,0x85d0,text_staging,16);
   menu_enabled=10;return;
  }
 }else{
  s.phase=FF3_ROW_PENDING;s.actor=actor;s.command=m->target.ad;s.cancel=m->target.ae;
  row_key(&s,key);
  if(s.phase==FF3_ROW_PENDING)return;
  if(s.phase==FF3_ROW_RESERVED){native_argument=s.sound;native_request=7;}
 }
 if(!collect(s.phase==FF3_ROW_RESERVED?4:1,s.command,0,0))return;
 memset(&m->target,0,sizeof(m->target));m->row=0;menu_enabled=1;step(actor,1);show();
}
static void input_poll(void){Menu m;Ff3LiveItems item;uint8_t key,held,gb,cmd,actor,event,i,raw,waits=1,commands[4],now=(uint8_t)sys_time;
 if(menu_request==1||menu_request==2){menu_request=menu_request==2?3:0;if(turn_phase){menu_error=6;return;}party_work=2;turn_request=1;ff3_live_turn_update();if(turn_error){menu_error=2;return;}
  memset(&m,0,sizeof(m));m.repeat=8;if(!collect(6,0,0,0))return;menu_enabled=1;
  ff3_live_party_command();if(live_party_error){menu_error=11;return;}
  /* B304 -> B52A restores the system CHR at command entry. A hit
   * or item pose can borrow $39..$3E after the preceding input round.
   * Reuse the resident system set, once per round, never per actor. */
  ff3_text_rom_copy(0,0x83a0,54,strike_restore+(uint16_t)FF3_PARTY_SHARED(party_profile)*512+16,64);
  ff3_native_service();
  if(command_serial)ff3_status_command_palette();
  /* Menu-only OBJ slots: after status icons, before damage numerals.
   * Bank 1 belongs to resident enemy BG patterns and must stay untouched. */
  ff3_party_copy(43,live_menu_hand,text_staging,64);ff3_text_copy(0,0x8590,text_staging,64);show();move(1504,&m,sizeof(m),1);cursor(&m);menu_clock=(uint8_t)sys_time;party_work=0;return;
 }
 if(menu_enabled==3||now==menu_clock)return;
 if(native_request){ff3_native_service();if(native_request)return;}
 menu_clock=now;
 if(!move(1504,&m,sizeof(m),0))return;gb=joypad();held=(gb&J_A?1:0)|(gb&J_B?2:0)|(gb&J_UP?16:0)|(gb&J_DOWN?32:0)|(gb&J_LEFT?64:0)|(gb&J_RIGHT?128:0);
 key=ff3_input_repeat(m.held,held,&m.repeat);m.held=held;if(!key){move(1504,&m,sizeof(m),1);if(((menu_enabled==2||menu_enabled==6)&&(hand_y&16))||dense_state||status_state.targets[0]||status_state.targets[1]||status_state.targets[2]||status_state.targets[3])ff3_party_refresh_present();if(menu_enabled==5){party_work=2;if(!ff3_live_items_idle())menu_error=12;party_work=0;}return;}
 if(menu_enabled!=10&&!(menu_enabled==9&&(key&1))&&!(menu_enabled==1&&(key==64||key==128)&&m.target.ad==key)){
  native_argument=(key&1)&&menu_enabled!=5?5:24;native_request=7;
 }
 party_work=2;if(!move(1440,ui,55,0))return;actor=ui->actor;
 if(menu_enabled==1){key&=(uint8_t)(~key)+1;ff3_party_copy(43,live_menu_jobs+(uint16_t)ff3_game_state[256+(uint16_t)actor*64]*4,commands,4);m.row=ff3_command_cursor(m.row,commands[2]==255,key);
  if(key==1||key==2)m.target.ad=0;
  if(key==2){if(!collect(2,0,0,0))return;m.row=0;step(actor,1);show();}
  else if(key==1){cmd=commands[m.row];if(cmd!=4&&cmd!=5&&cmd!=6&&cmd!=7&&cmd!=20&&cmd!=21
#ifdef FF3_PAIRED
      &&cmd!=8&&(cmd<11||cmd>18)
#endif
   ){
#ifdef FF3_WORLD
    /* A field job change can expose commands without an action body.
     * Reject with the error sound before reserving a turn or target. */
    native_argument=6;native_request=7;
#else
    menu_error=32+cmd;
#endif
    goto done;}if(!collect(3,m.row,cmd,0))return;
   if(cmd==4
#ifdef FF3_PAIRED
      ||cmd==8||cmd==12||cmd==13||cmd==14||cmd==16
#endif
   ){environment();if(!ff3_target_valid(env)){menu_error=4;goto done;}memset(&m.target,0,11);ff3_target_begin(&m.target,env,0);menu_enabled=2;}
   else if(cmd==21){
    if(!move(819,&raw,1,0))return;
    for(i=8;i&&!ff3_game_state[303+(uint16_t)actor*64+i*2];i--);
    if(!i||(raw&64)){m.row=0;native_argument=6;native_request=7;if(!collect(1,0,0,0))return;goto done;}
    memset(&m.target,0,sizeof(m.target));m.target.ad=i-1;((uint8_t*)&m.target)[4]=33;
    menu_enabled=7;ff3_party_refresh_present();
    if(!ff3_live_item_open()||!spell_page(actor,i-1,0)){menu_error=15;goto done;}
    menu_enabled=9;
   }
   else if(cmd==20){menu_enabled=7;ff3_party_refresh_present();if(!ff3_live_items_open(actor)){menu_error=12;goto done;}menu_enabled=5;}
   else {if(!collect(4,cmd,0,0))return;m.row=0;step(actor,1);show();}
  }else if(key&192)choose_row(&m,actor,key);
 }else if(menu_enabled==10){choose_row(&m,actor,key);
 }else if(menu_enabled==9){spell_key(&m,actor,key);
 }else if(menu_enabled==5){
  if(!ff3_live_items_read(&item)){menu_error=12;goto done;}
  /* B301/B3xx scroll with the current physical hands still displayed;
   * B4D4 repositions them after the six waits. Do not blank their OAM. */
  menu_enabled=7;event=ff3_live_items_key(key);menu_enabled=5;
  if(event==255){menu_error=12;goto done;}
  /* 35/AF4C..AF76 pins the second hand, confirms and waits 16 frames. */
  if(key==1&&!item.cursor.selected&&!event){native_argument=5;native_request=7;waits=16;}
  if(event==FF3_ITEM_ERROR){native_argument=6;native_request=7;}
  else if(event==FF3_ITEM_CLOSE||event==FF3_ITEM_EQUIP){if(!item_finish(&m,actor,0))goto done;}
  else if(event==FF3_ITEM_USE){
   if(!ff3_live_items_read(&item)){menu_error=12;goto done;}memset(&m.target,0,sizeof(m.target));
   if(!(item.property&24)){if(!item_finish(&m,actor,1))goto done;}
   else if(item.property&64){if(!auto_enemies(&m.target)||!item_finish(&m,actor,1))goto done;}
   else{environment();if(!ff3_target_valid(env)){menu_error=4;goto done;}ff3_target_begin(&m.target,env,((item.property&32)?0:1)|((item.property&128)?2:0));menu_enabled=6;if(FF3_ITEM_EFFECT(item.id)>=166&&FF3_ITEM_EFFECT(item.id)<=168)ff3_live_ui_restore();}
  }
 }else{
  environment();ff3_target_input(&m.target,env,key);
  if(!m.target.ad&&!m.target.ae){
   /* 32/9C1A,9C30 precede the action caller. Only manual enemy
    * confirmation writes $AD, never a party $B4 or an automatic group. */
   if(!move(1440+22+actor,&m.target.selected,1,1))return;
   if(menu_enabled==6&&ui->command[actor]==21){
    if(!collect(m.target.b4?9:1,m.row,m.target.b4,m.target.b5))return;
    ff3_live_ui_restore();menu_enabled=1;m.row=0;step(actor,1);show();
   }else if(menu_enabled==6){if(!item_finish(&m,actor,!!m.target.b4))goto done;}
   else{
    cmd=ui->command[actor];
#ifdef FF3_PAIRED
    /* A9BE asks for a new target on a friendly jump. A848 accepts
     * allies for Peep, Scan, Steal and Sing, just as for Fight. */
    if(cmd==8&&m.target.b4&&!(m.target.b5&128)){
     memset(&m.target,0,sizeof(m.target));ff3_target_begin(&m.target,env,0);goto done;
    }
#endif
    menu_enabled=1;if(m.target.b4){if(!collect(4,cmd,m.target.b4,m.target.b5))return;}else if(!collect(1,0,0,0))return;
    m.row=0;step(actor,1);show();}}
 }
 done:move(1504,&m,sizeof(m),1);do{cursor(&m);}while(--waits);party_work=0;
}

/* Ordered execution needs no menu/input frame on the stack. Keep its
 * automatic caller separate from the temporary item/target selection state. */
void ff3_live_menu_poll(void) BANKED {
 if(dense_error&&menu_enabled&&menu_enabled!=3)menu_error=13;
 if(menu_error||(!menu_request&&!menu_enabled)||command_phase||action_request||action_enabled)return;
 /* Normal confirmation owns the whole ordered turn. Request 2 is an
  * explicit diagnostic hold, retained as 3 without allocating more RAM. */
 if(menu_enabled==3&&menu_request!=3){
  turn_request=turn_phase==1?2:turn_phase==2?3:5;ff3_live_turn_update();
  if(turn_error){menu_error=2;return;}
  if(!turn_phase){menu_enabled=0;menu_request=1;}return;
 }
 input_poll();
}

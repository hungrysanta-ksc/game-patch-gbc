#include <gb/gb.h>
#include <gb/cgb.h>
#include "battle-turn.h"
#include "battle-select-fixture.h"
volatile uint8_t state_ready,state_status,state_failure,state_start;
volatile uint32_t state_case;
volatile uint16_t state_index;
static uint8_t bank=17;
static const uint8_t *position=(const uint8_t*)0x4000;
static FF3BattleRng rng;
static struct {Ff3BattleResult result;Ff3Turn turn;uint8_t numbers[32],operation;Ff3EnemyPlan plan;} s;
static uint8_t expected[884];
static uint8_t byte(void){uint8_t v;SWITCH_ROM(bank);v=*position++;if(position==(const uint8_t*)0x8000){bank++;position=(const uint8_t*)0x4000;}return v;}
static uint16_t word(void){uint16_t n=byte();return n|((uint16_t)byte()<<8);}
static void delta(uint8_t*p){uint16_t n=word(),index;while(n--){index=word();p[index]=byte();}}
void main(void){uint16_t i;uint8_t ok,result;cpu_fast();state_ready=0xa5;while(!state_start)wait_vbl_done();for(i=0;i<256;i++)rng.table[i]=byte();
 for(state_case=0;state_case<SELECT_CASES;state_case++){
  delta((uint8_t*)&s);for(i=0;i<sizeof(s);i++)expected[i]=((uint8_t*)&s)[i];for(i=0;i<3;i++)rng.counter[i]=byte();ok=byte();delta(expected);
  result=1;if(s.operation==6)ff3_turn_entry(&s.result,&rng,&s.plan);else if(s.operation==5)result=ff3_turn_rows(&s.result,s.turn.agility[0]);else if(s.operation==4)result=ff3_turn_poison(&s.result,s.numbers);else if(s.operation==3)ff3_turn_begin(&s.result);else if(s.operation==2)result=ff3_turn_auto(&s.result,&rng,s.result.actor);else if(s.operation)ff3_turn_order(&s.result,&rng,&s.turn);else result=ff3_turn_enemies(&s.result,&rng,&s.plan);
  if(result!=ok){state_failure=3;break;}
  for(i=0;i<sizeof(s);i++)if(((uint8_t*)&s)[i]!=expected[i]&&!state_failure){state_failure=1;state_index=i;}
  for(i=0;i<3;i++)if(rng.counter[i]!=byte()&&!state_failure){state_failure=1;state_index=sizeof(s)+i;}if(state_failure)break;
 }state_status=state_failure?2:1;while(1)wait_vbl_done();
}

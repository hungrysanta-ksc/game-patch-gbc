#include <gb/gb.h>
#include <gb/cgb.h>
#include "battle-collection.h"
#include "battle-select-fixture.h"
volatile uint8_t state_ready,state_status,state_failure,state_start;
volatile uint32_t state_case;
volatile uint16_t state_index;
static uint8_t bank=17;
static const uint8_t*position=(const uint8_t*)0x4000;
static struct {Ff3BattleResult s;Ff3Fight f;Ff3Party ui;uint8_t bag[64],op,args[3];} row;
typedef char row_size[sizeof(row)==1126?1:-1];
static uint8_t byte(void){uint8_t v;SWITCH_ROM(bank);v=*position++;if(position==(const uint8_t*)0x8000){bank++;if(bank==118)bank=121;position=(const uint8_t*)0x4000;}return v;}
void main(void){uint16_t i;uint8_t expected,*p=(uint8_t*)&row;cpu_fast();state_ready=0xa5;while(!state_start)wait_vbl_done();
 for(state_case=0;state_case<SELECT_CASES;state_case++){
  for(i=0;i<sizeof(row);i++)p[i]=byte();expected=byte();
  if(ff3_collection(&row.s,&row.f,row.bag,&row.ui,row.op,row.args)!=expected){state_failure=3;break;}
  for(i=0;i<sizeof(row);i++)if(p[i]!=byte()&&!state_failure){state_failure=1;state_index=i;}
  if(state_failure)break;
 }state_status=state_failure?2:1;while(1)wait_vbl_done();
}

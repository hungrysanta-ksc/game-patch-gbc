static const uint8_t top[]={0,4,6,10};
static uint8_t back(void){return status_tail.motion.battle_type==0x88;}
static uint8_t column(uint8_t state){uint8_t row=state>>2;return row==2?(back()?6:12):(back()?row*2:16+row*2);}

#ifdef FF3_PAIRED
/* Save publication is banked and independent of the status directory. */
#pragma bank 52
#else
#pragma bank 10
#endif
#include <string.h>
#include "game-state.h"
#ifdef FF3_WORLD
void ff3_native_service(void) NONBANKED;
/* Keep a verified previous generation in the spare half of SRAM bank 0.
 * Write the AE97 marker last so an interrupted copy cannot look committed. */
static uint8_t publish(uint8_t *dst,const uint8_t *src){
 uint16_t i;
 dst[25]=0;memcpy(dst,src,25);memcpy(dst+26,src+26,102);
 for(i=128;i<FF3_STATE_BYTES;i+=128){ff3_native_service();memcpy(dst+i,src+i,128);}
 ff3_native_service();
 if(memcmp(dst,src,25)||memcmp(dst+26,src+26,102))return 0;
 for(i=128;i<FF3_STATE_BYTES;i+=128){ff3_native_service();if(memcmp(dst+i,src+i,128))return 0;}
 ff3_native_service();
 dst[25]=src[25];return ((volatile uint8_t*)dst)[25]==0x5a;
}
#endif
static uint8_t *slot_address(uint8_t slot){return (uint8_t*)(0xa000u+(uint16_t)(slot-1)*FF3_STATE_BYTES);}
uint8_t ff3_save_write(uint8_t slot,const uint8_t *state) BANKED {
 uint8_t valid;
 if(slot<1||slot>3||!ff3_state_valid(state)){DISABLE_RAM;return 0;}
 ENABLE_RAM;SWITCH_RAM(0);
#ifdef FF3_WORLD
 {
  uint8_t *dst=slot_address(slot);
  ff3_native_service();
  valid=ff3_state_valid(dst);
  ff3_native_service();
  valid=!valid||publish(dst+4096,dst);
  if(valid)valid=publish(dst,state);
  DISABLE_RAM;return valid;
 }
#else
 memcpy(slot_address(slot),state,FF3_STATE_BYTES);
 valid=memcmp(slot_address(slot),state,FF3_STATE_BYTES)==0;DISABLE_RAM;return valid;
#endif
}
uint8_t ff3_save_read(uint8_t slot,uint8_t *state) BANKED {
 uint8_t valid;
 if(slot<1||slot>3){DISABLE_RAM;return 0;}
 ENABLE_RAM;SWITCH_RAM(0);valid=ff3_state_valid(slot_address(slot));
 if(valid)memcpy(state,slot_address(slot),FF3_STATE_BYTES);
#ifdef FF3_WORLD
 else if(ff3_state_valid(slot_address(slot)+4096)){
  memcpy(state,slot_address(slot)+4096,FF3_STATE_BYTES);valid=1;
 }
#endif
 DISABLE_RAM;return valid;
}

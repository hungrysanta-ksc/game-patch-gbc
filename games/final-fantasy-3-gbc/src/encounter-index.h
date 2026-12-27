#ifndef FF3_ENCOUNTER_INDEX_H
#define FF3_ENCOUNTER_INDEX_H
#include <stdint.h>
/* The caller has already matched both bytes of $7CED and executed
 * 2F/A0B7 + 34/87BE. Read only this formation's rows from the same
 * switched bank. IDs 0..3 are diagnostic and never fallback targets. */
static uint16_t ff3_encounter_index(uint8_t row,const uint8_t *counts,uint8_t back){
 uint16_t key,i,end;
 if(row>=ENCOUNTER_FORMATIONS||back>1||((counts[0]|counts[1]|counts[2]|counts[3])&0xf0))return 0;
 key=((uint16_t)counts[0]<<12)|((uint16_t)counts[1]<<8)|(counts[2]<<4)|counts[3];
 end=encounter_starts[row+1];
 for(i=encounter_starts[row];i<end;i++)
  if(encounter_tuples[i]==key)return 4u+2u*i+back;
 return 0;
}
#endif

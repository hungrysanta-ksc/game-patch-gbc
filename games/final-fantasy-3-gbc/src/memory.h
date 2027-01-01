#ifndef FF3_MEMORY_H
#define FF3_MEMORY_H
#include <gb/gb.h>
/* Bank 1 owns the live stack and active field/window workspace. Other WRAM
 * banks are storage, never a mapped execution mode. No pointers escape them.
 * Bank 2: diagnostics [0,464). Item battle build: bank 5 [0x400,0x500)
 * stores equipment-derived character records. Other mode storage is reserved. */
/* FF70 selects physical bank 1 for both 000 and 001. Some CGB
 * implementations keep 000 when the first write selects bank 1 again.
 * Test the mapping, including ignored high bits, before using the stack. */
#define FF3_WRAM_IS_HOME(svbk) (((svbk)&0x06u)==0u)
#define FF3_WRAM_DIAGNOSTICS 2u
#define FF3_WRAM_SNAPSHOT_BYTES 232u
#define FF3_WRAM_CHUNK 16u
#ifdef FF3_SCENE_LAYOUT
#define FF3_LIVE_STACK_FLOOR 0xde00u
#elif defined(FF3_EXPLORATION)
#define FF3_LIVE_STACK_FLOOR 0xdcb0u
#else
#define FF3_LIVE_STACK_FLOOR 0xdb70u
#endif
/* Main-thread only, non-reentrant. Entry/exit physical bank 1; buffer is ordinary
 * C000..DFFF RAM (including a caller's stack). Complete range validation
 * precedes writes. write=0 reads storage, write=1 writes storage.
 * Bank 1 is restored and interrupt state preserved after each <=16B chunk. */
uint8_t ff3_wram_copy(uint8_t bank,uint16_t offset,void *buffer,uint16_t count,uint8_t write) NONBANKED;
#ifdef FF3_PAIRED
/* Foreground battle owner only. One WRAM5 record at D600 + slot*64. */
uint8_t ff3_wram_record(uint8_t slot,uint8_t write) NONBANKED;
#endif
void ff3_memory_init(void) NONBANKED;
extern volatile uint8_t memory_busy,memory_fault;
/* Diagnostic probe runs only on an explicit verifier request. */
void ff3_memory_probe(void) BANKED;
extern volatile uint8_t memory_probe_request,memory_probe_done;
extern volatile uint16_t memory_probe_cases,memory_probe_failures;
#endif

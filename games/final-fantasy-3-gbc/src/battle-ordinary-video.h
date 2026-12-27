#ifndef FF3_ORDINARY_VIDEO_H
#define FF3_ORDINARY_VIDEO_H
#include <gb/gb.h>
/* 34/85A1 issues these only after owner 29 returns its scratch. */
uint8_t ff3_ordinary_video(uint8_t owner,uint8_t *phase) BANKED;
void ff3_ordinary_quake(uint8_t *ink) BANKED;
uint8_t ff3_ordinary_ring(uint8_t *out,uint8_t n) BANKED;
void ff3_enemy_ink(uint8_t *out) BANKED;
uint8_t ff3_enemy_wave(uint8_t t,uint8_t beam) BANKED;
#endif

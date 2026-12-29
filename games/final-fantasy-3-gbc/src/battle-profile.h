#ifndef FF3_BATTLE_PROFILE_H
#define FF3_BATTLE_PROFILE_H
#include <stdint.h>
#ifdef FF3_PAIRED
typedef uint16_t Ff3Profile;
#define FF3_DIVIDES(id) ((id)>=314u && (id)<=321u)
#ifdef __SDCC
#define FF3_XY_BANKED __banked
#else
#define FF3_XY_BANKED
#endif
void ff3_hand_xy(Ff3Profile profile,uint8_t id,uint8_t *xy) FF3_XY_BANKED;
void ff3_number_xy(Ff3Profile profile,uint8_t *xy) FF3_XY_BANKED;
#define FF3_CENTER_BANK 215
#ifdef __SDCC
uint8_t ff3_center_profile(void) __nonbanked;
#else
uint8_t ff3_center_profile(void);
#endif
#define FF3_CENTER_PROFILE ff3_center_profile()
#else
typedef uint8_t Ff3Profile;
#define FF3_DIVIDES(id) 0
#define FF3_HAND_BANK 43
#define FF3_NUMBER_BANK 195
#define FF3_CENTER_BANK 54
#define FF3_CENTER_PROFILE party_profile
#endif
extern volatile Ff3Profile party_profile;
#endif

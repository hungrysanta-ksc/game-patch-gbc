uint8_t ff3_strike_party_ready(uint8_t right,uint8_t left) BANKED {uint8_t r,l;
 if(right>=88||left>=88)return 0;
 ff3_party_copy(53,strike_props+(uint16_t)right*3,&r,1);ff3_party_copy(53,strike_props+(uint16_t)left*3,&l,1);
 /* A0CB pairs bow/arrow; other valid bodies retain their original owner. */
 if((r==3&&l==8)||(r==8&&l==3))return 1;
 return (r<=2||(r>=4&&r<=7)||r==9)&&(l<=2||(l>=4&&l<=7)||l==9);
}

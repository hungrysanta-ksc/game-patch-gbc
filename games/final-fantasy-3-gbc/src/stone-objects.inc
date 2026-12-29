void ff3_live_stone_objects(uint8_t*out,uint8_t shifted) BANKED {uint8_t x,i,j,n,o[4],first=shifted?8:0;uint16_t start=1056+(uint16_t)resident_page*128;
 if(!stone_live)return;
 /* CGB ignores OBJ bit 4; use it as a renderer-owned tag so a flash
  * residual with the same palette/tile range cannot be mistaken for stone. */
 for(i=0;i<40;i++)if(out[i*4+3]&16)out[i*4]=0;
 if(!ff3_wram_copy(6,start,&n,1,0)){stone_error=7;return;}
 if((stone_state[0]&3)==0)n+=2;
 for(i=0;i<n;i++){
  ff3_native_service();
  if((stone_state[0]&3)==0&&i<2){x=column(stone_state[0])*8;o[0]=24;o[1]=x+8+i*8;o[2]=212+i;o[3]=23;}
  else if(!ff3_wram_copy(6,start+1+(uint16_t)(i-((stone_state[0]&3)==0?2:0))*4,o,4,0)){stone_error=7;return;}
  for(j=first;j<first+24;j++)if(!out[j*4]||!out[j*4+2])break;
  if(j==first+24){for(j=shifted?0:32;j<(shifted?8:40);j++)if(!out[j*4]||!out[j*4+2])break;if(j==(shifted?8:40)){stone_error=6;return;}}
  memcpy(out+j*4,o,4);
 }
}

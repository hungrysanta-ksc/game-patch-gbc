uint8_t ff3_live_stone_overlap(uint8_t x,uint8_t y) BANKED {uint8_t actor,kind,c,tx,ty,id,b=back();
 for(actor=0;actor<4;actor++){kind=stone_state[actor]&3;if(kind==3)continue;
  tx=column(stone_state[actor])*8;if((uint16_t)x+8<=tx||x>=(uint16_t)tx+16)continue;
  for(c=0;c<10;c++){ty=(top[actor]+c/2)*8;if((uint16_t)y+8<=ty||y>=(uint16_t)ty+8)continue;
   ff3_party_copy(127,live_stone_ids+(uint16_t)b*120+(actor*3+kind)*10+c,&id,1);if(id!=255)return 1;
  }
 }return 0;
}

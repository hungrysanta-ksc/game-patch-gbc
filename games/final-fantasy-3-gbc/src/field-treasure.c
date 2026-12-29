/* 3A/918A and 3F/EA3D. No parallel inventory or per-map opening flags.
 * The generated index preserves original scan order even when two room
 * entrances share the same contents and switches. */
#pragma bank 75
#include "exploration.h"
#include "platform.h"
#include "story-field.h"
#include "npc-dialogue.h"
#include "field-treasure.h"

static uint16_t room(void){return (field.world?256u:0u)+field.map;}
static uint8_t *flag(uint8_t id){return ff3_game_state+(field.world?96:64)+(id>>3);}
static uint8_t mask(uint8_t id){return 1u<<(id&7);}

/* A fresh layout contains $7C. Post-battle/job-menu display restoration may
 * still own a modified room, so never rebuild unrelated tiles here. */
void ff3_treasure_restore(void) BANKED {
 uint16_t page=room(),i,end=treasure_offsets[page+1];
 for(i=treasure_offsets[page];i<end;i++){
  uint16_t at=treasure_cells[i];
  uint8_t id=treasure_ids[i];
  if(map_workspace.tiles[at]==0x7c&&!(*flag(id)&mask(id)))map_workspace.tiles[at]=0x7d;
 }
}

/* 3C/937E prefers an existing stack anywhere in $60C0..DF to a lower
 * empty slot. F586 adds to the corresponding quantity and saturates. */
static uint8_t give_item(uint8_t item){
 uint8_t i,count,*bag=ff3_game_state+192;
 for(i=0;i<32;i++)if(bag[i]==item)break;
 if(i==32)for(i=0;i<32;i++)if(!bag[i])break;
 if(i==32)return 0;
 bag[i]=item;
 count=bag[32+i]+((item>=0x4f&&item<0x57)?20:1);
 bag[32+i]=count>99?99:count;
 return 1;
}

/* F5FF..F63F actually branches on the high byte alone. */
static void give_gil(uint8_t item){
 uint8_t *gil=ff3_game_state+28;
 uint16_t price=treasure_prices[item],n=gil[0]+(uint8_t)price;
 gil[0]=n;
 n=(n>>8)+gil[1]+(price>>8);gil[1]=n;gil[2]+=n>>8;
 if(gil[2]>=0x98){gil[0]=0x7f;gil[1]=0x96;gil[2]=0x98;}
}

void ff3_treasure_check(void) BANKED {
 uint16_t at,page,i,end;
 uint8_t id,tile,item,chest;
 if((field.target_x|field.target_y)&32)return;
 at=(uint16_t)field.target_y*32+field.target_x;
 tile=map_workspace.tiles[at];
#ifdef FF3_PAIRED
 /* E917 -> E968 tests the character currently displayed by $600E.
  * $71 becomes a numbered $90..9F tile on the NES at 918A. */
 if(tile==0x71){
  if(ff3_game_state[256u+ff3_game_state[14]]==8){
   ff3_game_state[33]|=64;npc_text_id=0x17a;
  }else npc_text_id=0x103;
  goto show;
 }
#endif
 if(tile<0x78||tile>0x7c)return;
 page=room();end=treasure_offsets[page+1];
 for(i=treasure_offsets[page];i<end;i++)if(treasure_cells[i]==at)break;
 if(i==end){field.error=2;return;}
 id=treasure_ids[i];
 if(!(*flag(id)&mask(id)))return;
 chest=tile==0x7c;
 ff3_event_audio(0xbf);
 text_context.item=item=treasure_items[(field.world?256u:0u)+id];
 if(chest&&(map_workspace.properties[1]&32)){
  give_gil(item);npc_text_id=0x101;
 }else if(!give_item(item))npc_text_id=0x150;
 else if(!chest)npc_text_id=0x176;
 else if(id>=0xe0){
  /* F5A1: no encounter roll. The field dispatches the pending trigger
   * only after closing the message, using the ordinary battle boundary. */
  field.trigger=0x20;field.battle=id;npc_text_id=0x102;
 }else npc_text_id=0x159;
 if(npc_text_id!=0x150){
  *flag(id)^=mask(id);
  if(chest)ff3_field_refresh_tile(at,0x7d);
 }
#ifdef FF3_PAIRED
show:
#endif
 npc_draw_valid=0;field.dialogue_frame=field.frame;
 if(ff3_text_open_source(npc_text_id))field.mode=2;
}

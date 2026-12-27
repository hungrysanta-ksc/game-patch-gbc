/* Cold menu or post-FA5B. D000..D3FF is the one-slot AE97 staging buffer.
 * Party metadata and one 5x5-tile strip replace retired battle scratch.
 * The end ticket at D800 and audio/transfer state stay live. */
typedef struct {
 uint8_t valid,selection,speed[4],pal[12],keys,held,delay;
 uint8_t names[96],color[25],map[360];
} LoadMenu;
#define load_ui ((LoadMenu*)0xd400)
#define slot_image ((uint8_t*)0xd000)
#define strip ((uint8_t*)0xd600)
typedef char preview_limit[sizeof(LoadMenu)<=512?1:-1];
static const uint8_t narrow[][7]={
 {7,5,5,5,5,5,7},{2,6,2,2,2,2,7},{7,1,1,7,4,4,7},{7,1,1,7,1,1,7},{5,5,5,7,1,1,1},
 {7,4,4,7,1,1,7},{7,4,4,7,5,5,7},{7,1,1,2,2,2,2},{7,5,5,7,5,5,7},{7,5,5,7,1,1,7},
 {1,1,2,2,2,4,4},{4,4,4,4,4,4,7},{0,0,0,5,5,5,2}
};
static void ink(uint8_t x,uint8_t y,const uint8_t *rows,uint8_t shift){
 uint8_t j,*t=strip+(x>>3)*16;
 for(j=0;j<7;j++,y++)t[(y>>3)*80+(y&7)*2]|=rows[j]<<shift;
}
static void small_number(uint16_t n,uint8_t last,uint8_t y){
 do{ink(last,y,narrow[n%10],(last&4)?1:5);last-=4;n/=10;}while(n);
}
static uint16_t value(const uint8_t *a){return a[0]+((uint16_t)a[1]<<8);}
static void preview(uint8_t slot){
 uint8_t col,row,j,*a,*cells,job,s,graphic,id,pal,first=32+slot*50;
 LoadMenu *u=load_ui;
 u->valid|=1<<slot;u->speed[slot]=slot_image[16]&7;
 for(col=0;col<2;col++){
  for(j=0;j<5;j++){
   cells=u->map+(3+slot*5+j)*20+5+col*9;
   ff3_party_copy(126,restart_tiles+16*cells[0],strip+j*80,16);
   for(row=1;row<5;row++)memcpy(strip+j*80+row*16,strip+j*80,16);
   for(row=0;row<5;row++)cells[row]=first++;
  }
  for(row=0;row<2;row++){
   uint8_t member=col+row*2,y=4+row*16;
   a=slot_image+256+member*64;job=a[0]&63;s=a[2];id=slot*4+member;
   if(job>=22){defeat_error=5;return;}
   graphic=(s&128)?44:(s&64)?22+job:(s&32)?45:(s&8)?46:job;
   pal=(s&192)?3:(s&32)?2:u->color[!job&&member?21+member:job];
   u->pal[id]=pal;
   ff3_party_copy(126,slot_chr+(uint16_t)graphic*96,text_staging,96);
   ff3_text_copy(1,0x8000+(uint16_t)id*96,text_staging,96);
   for(j=0;j<3;j++)ink(j*8,y,u->names+member*24+j*8,0);
   ink(24,y,narrow[11],5);ink(28,y,narrow[12],1);small_number(a[1]+1,36,y);
   small_number(value(a+12),12,y+8);ink(16,y+8,narrow[10],5);small_number(value(a+14),32,y+8);
   ff3_native_service();
  }
  for(j=0;j<5;j++){
   memcpy(text_staging,strip+j*80,80);
   ff3_text_copy(0,0x8000+(uint16_t)(first-25+j*5)*16,text_staging,80);
  }
 }
 /* Save sequence $6014. Keep the save sequence visible off selection. */
 cells=u->map+(6+slot*5)*20+3;
 ff3_party_copy(126,restart_tiles+16*cells[0],strip,16);
 small_number(slot_image[20]%100,4,0);cells[0]=182+slot;
 memcpy(text_staging,strip,16);ff3_text_copy(0,0x8000+(182+slot)*16,text_staging,16);
}
static void load_previews(void){
 LoadMenu *u=load_ui;uint8_t i;
 memset(u,0,sizeof(*u));u->selection=3;u->speed[3]=5;
 ff3_party_copy(126,restart_map,u->map,360);
 ff3_party_copy(126,slot_names,u->names,96);
 ff3_party_copy(126,slot_color,u->color,25);
 for(i=0;i<3;i++){
  ff3_native_service();
  if(ff3_save_read(i+1,slot_image))preview(i);
  if(defeat_error)return;
 }
 ff3_party_copy(126,slot_pal,text_staging,32);ff3_text_palette_range(0,0,4,text_staging);
 u->map[38]=185;
 ff3_party_copy(126,slot_speed+80,text_staging,16);ff3_text_copy(0,0x8b90,text_staging,16);
 /* A used to advance defeat can still be down during VRAM uploads.
  * Arm confirmation only after a release on the visible menu. */
 u->keys=J_A;
}
static void load_cursor(void){
 LoadMenu *u=load_ui;uint8_t row=u->selection,page=party_page^1,i,j,*out=page?party_oam1:party_oam0;
 uint8_t valid=u->valid&(1<<row),top=row==3?5:24+row*40;
 memset(out,0,160);ff3_party_copy(126,restart_cursor,text_staging,RESTART_CURSOR_BYTES);
 for(i=0;i<RESTART_CURSOR_BYTES;i+=4){
  out[i]=text_staging[i]-text_staging[0]+top+16;out[i+1]=text_staging[i+3]-text_staging[3]+10;
  out[i+2]=220+i/4;out[i+3]=3|((text_staging[i+2]&64)>>1)|((text_staging[i+2]&128)>>1);
 }
 if(valid)for(j=0;j<24;j++,i+=4){
  uint8_t member=j/6,tile=j%6;
  out[i]=top+16+(member>>1)*16+(tile>>1)*8;
  out[i+1]=8+((member&1)?72:0)+(member<2?20:4)+(tile&1)*8;
  out[i+2]=row*24+j;out[i+3]=8|u->pal[row*4+member];
 }
 next_page=page;party_pending=1;
 ff3_party_copy(126,slot_speed+u->speed[valid?row:3]*16,text_staging,16);
 ff3_text_copy(0,0x8b90,text_staging,16);
}
extern volatile uint8_t native_argument,native_request;
static void load_sound(uint8_t id){
 while(native_request){ff3_native_service();__asm halt __endasm;}
 native_argument=id;native_request=7;
}
static void load_tick(void){
 LoadMenu *u=load_ui;uint8_t k,d,hit,n;
 frame();if(party_pending)return;
 k=joypad();d=(k&3)|((k&4)<<1)|((k&8)>>1);hit=k&~u->keys;u->keys=k;
 if(!d)u->held=u->delay=0;
 else if(d==u->held){if(++u->delay>=16)u->held=0;}
 else{
  u->held=d;load_sound(24);
  if(d>=4)u->selection=(u->selection+(d>=8?3:1))&3;
  else{
   n=u->selection;if(!(u->valid&(1<<n)))n=3;
   u->speed[n]=(u->speed[n]+(d>=2?7:1))&7;
  }
  load_cursor();
 }
 n=u->selection;
 if(!(hit&J_A))return;
 if(u->valid&(1<<n)){
  load_sound(5);
  /* BA96..BAC4 read again on confirmation, never use the last preview. */
  if(!ff3_save_read(n+1,ff3_game_state)){defeat_error=5;return;}
  ff3_game_state[16]=u->speed[n];scene_result=128|(n+1);
 }else{
#ifdef FF3_PAIRED
  /* BA84 and BA94 both branch to BAC6. No SRAM write. Avoid binding
   * a new game to an occupied slot until save-slot choice exists. */
  load_sound(5);ff3_state_init(ff3_game_state);ff3_game_state[16]=u->speed[3];
  if(n==3)for(n=0;n<3&&(u->valid&(1<<n));n++){}
  scene_result=0xc0|(n==3?0:n+1);
#else
  return;
#endif
 }
 scene_event_resume=0;command_phase=command_request=turn_request=0;scene_request=2;
}

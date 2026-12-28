/* 2F/B1CF -> 33/AAB8, then 2F/B1C1 -> 33/AA15. The takeoff and
 * landing belong to different turns. The live jump bit owns visibility,
 * not a pointer to this action's temporary OAM or its graphics bank. */
#include "strike-assets.h"
#include "jump-assets.h"
typedef struct {
 Ff3EntryDisplay step;
 Ff3PartyOam view;
 uint8_t stage,direction,t,count,xy[4];
} JumpVideo;
typedef char jump_scratch_fit[(sizeof(JumpVideo)<=128)?1:-1];
static void jump_sound(uint8_t id){
 while(native_request){ff3_native_service();__asm halt __endasm;}
 native_argument=id&127;native_request=7;
}
static uint8_t jump_motion(void){
 /* The first 24 bytes are the six NES objects, the rest is private to
  * the jump until capture() returns the scratch to the number owner. */
 JumpVideo *j=(JumpVideo*)(animation_source+32);
 uint8_t a=animation_state.actor,b=party_state.battle_type==0x88,land=animation_video_owner==25;
 uint8_t page=party_page^1,*out=page?party_oam1:party_oam0,*obj=out+32+24*a;
 uint8_t i,k,y,x,t,n,done=0,actor=1,face;
 if(a>=4||dense_state||effect_signed)return 3;
 /* AAD0, AAEF and AA94 use A3DD, including A456's confusion flip. */
 face=(party_motion.status[a]&8)?128:0;
 party_work=2;ff3_native_service();
 if(!animation_video_frames){
  memcpy(&j->view,&party_state,sizeof(j->view));j->view.hidden[a]=0;
  memcpy(&j->step,&party_motion,sizeof(j->step));j->direction=ff3_entry_step(&j->step,a,0);
  j->t=0;j->stage=0;
  ff3_text_rom_copy(0,0x8390,54,strike_jobs+(uint16_t)status_tail.jobs[a]*256,256);
  if(land){
   i=animation_state.target;if(i>=8)goto fault;
   ff3_party_copy(FF3_CENTER_BANK,strike_centers+(uint16_t)FF3_CENTER_PROFILE*32+i*4,j->xy,4);
   ff3_party_copy(50,effect_seeds+(uint16_t)NUMBER_SEED(party_profile)*96+32+i,&y,1);
   if(y<16)goto fault;
   j->count=(y-8)>>3;
   /* Project the target anchor once, retain the source step count.
    * Reserve the entire diagonal on either side of the 16x24 body. */
   n=8+2*j->count;
   if(j->xy[2]<n)j->xy[2]=n;
   if(j->xy[2]>160-n)j->xy[2]=160-n;
   j->xy[3]=j->xy[3]>80?80:j->xy[3];
   memcpy(text_staging,jump_tiles,96);ff3_text_copy(0,0x8490,text_staging,96);
   memcpy(text_staging,jump_palette,8);ff3_text_palette_range(0,3,1,text_staging);
   j->stage=3;
  }
 }
 memcpy(out,animation_base,160);
 switch(j->stage){
 case 0: /* B38E: use the shared front/back walk and small/toad poses. */
 case 6:
  ff3_entry_motion_direction(&j->step,j->direction);
  if(j->step.x[a]==j->step.destination[a])j->stage++;
  break;
 case 1:
  if(!j->t)jump_sound(0xc4);
  j->step.pose[a]=3|face;if(++j->t==16)j->stage++;break;
 case 2:
  j->step.x[a]-=2;j->step.y[a]-=8;j->step.pose[a]=7|face;
  if(j->step.y[a]<10)j->stage=7;
  break;
 case 3: /* A9D1/AA54/AA6B. Six native tiles cross the selected target. */
  actor=0;n=j->count;t=j->t;
  if(t==n)jump_sound(0xb6);
  y=(uint16_t)(t<=n?t:2*n-t)*j->xy[3]/n;
  x=j->xy[2]+(b?2*t-2*n:2*n-2*t);
  for(i=0;i<6;i++){
   obj[0]=17+y+jump_shape[i*4];obj[1]=x+(b?8-jump_shape[i*4+3]:jump_shape[i*4+3]);
   obj[2]=73+i;obj[3]=b?35:3;obj+=4;
  }
  if(++j->t==2*n){j->stage++;j->t=0;}break;
 case 4:
  actor=0;memset(obj,0,24);
  if(++j->t==32){
   /* Reconstruct $7E22 and $C4 from $AAA6 and the original 2:8
    * trajectory. No graphics scratch has to live across a turn. */
   n=(jump_y[a]-2)>>3;j->step.x[a]=j->step.destination[a]-2*n;
   j->step.y[a]=jump_y[a]-8*n;j->stage++;
  }break;
 case 5:
  j->step.x[a]+=2;j->step.y[a]+=8;j->step.pose[a]=8|face;
  if(j->step.y[a]==jump_y[a]){j->direction=ff3_entry_step(&j->step,a,1);j->stage++;}
  break;
 default: /* AC3A restores the actor. The airborne slot stays hidden. */
  done=1;actor=land;party_state.hidden[a]=!land;
  if(land){j->step.pose[a]=party_motion.pose[a];party_state.pose[a]=party_motion.pose[a];}
  else memset(obj,0,24);
 }
 if(actor){
  j->view.x[a]=j->step.x[a];j->view.y[a]=j->step.y[a];j->view.pose[a]=j->step.pose[a];
  if(!ff3_party_actor_oam(&j->view,a,animation_source)||!ff3_party_actor_oam_v6(animation_source,b,a,obj))goto fault;
 }
 if(stone_live){ff3_live_stone_objects(out,1);if(stone_error)goto fault;}
 /* A jump may straddle the top. Count only the visible rows of those
  * objects, including any residuals relocated by the stone renderer. */
 memset(animation_lines,0,144);
 for(i=0;i<40;i++){
  if(!(i&7))ff3_native_service();
  if(out[4*i])for(k=0;k<8;k++){y=out[4*i]+k-16;if(y<144&&++animation_lines[y]>10)goto fault;}
 }
 next_page=page;party_pending=1;
 while(party_pending){ff3_native_service();__asm halt __endasm;}
 animation_video_frames++;if(animation_video_probe)animation_video_gate=1;
 if(done){
  ff3_text_rom_copy(0,0x8390,54,strike_restore+(uint16_t)FF3_PARTY_SHARED(party_profile)*512,512);
  ff3_party_copy(54,strike_restore_pal+(uint16_t)FF3_PARTY_SHARED(party_profile)*8,text_staging,8);
  ff3_text_palette_range(0,3,1,text_staging);ff3_live_party_command();
 }
 party_work=0;return done;
 fault:party_work=0;return 3;
}

#ifdef FF3_BANKED_RUNTIME
#pragma bank 8
#endif
#include "audio-channel.h"
#define R(a) FF3_RAM(s)[(a)-0x7f40]
#if defined(FF3_EFFECTS) && defined(FF3_SINGLE_ENGINE)
/* Original X is a channel 0..6. Every channel field is in the 192-byte
 * RAM image; its largest offset is 185+6. Keep this bounded index 8-bit. */
#define C(a) FF3_RAM(s)[(uint8_t)((a)-0x7f40+ch)]
#else
#define C(a) R((a)+ch)
#endif
#if (defined(FF3_OPENING_VIDEO) || defined(FF3_AUDIO_FAST)) && defined(FF3_BANKED_RUNTIME)
/* Only literal bank-36 table bases with bounded byte indices use this path.
 * Script/envelope pointers still use the checked mapped reader. */
extern const uint8_t ff3_audio_bank36[];
#define TABLE(a) ff3_audio_bank36[(uint16_t)(a)-0x8000u]
#else
#define TABLE(a) FF3_READ(ops,a)
#endif

#if defined(FF3_SINGLE_ENGINE) && (defined(FF3_OPENING_VIDEO) || defined(FF3_AUDIO_FAST))
/* Static helpers share the product engine instance. Keep its public ABI,
 * but do not pass unused state/callback pointers through every helper. */
#define CHANNEL_CONTEXT
#define CHANNEL_ARGS
#define READER_CONTEXT
#define READER_ARGS
#else
#define CHANNEL_CONTEXT FF3AudioState *s,const FF3ChannelOps *ops,
#define CHANNEL_ARGS s,ops,
#define READER_CONTEXT const FF3ChannelOps *ops,
#define READER_ARGS ops,
#endif

#if defined(FF3_DIRECT_CHANNELS) && defined(FF3_SCENE_LAYOUT) && defined(FF3_BANKED_RUNTIME)
#include "volume-pointers.h"
#endif

static uint16_t word(READER_CONTEXT uint16_t address) {
#if defined(FF3_SINGLE_ENGINE) && (defined(FF3_OPENING_VIDEO) || defined(FF3_AUDIO_FAST))
    return ff3_engine_read_word(address);
#else
    uint8_t lo=FF3_READ(ops,address);
    return lo|((uint16_t)FF3_READ(ops,(uint16_t)(address+1))<<8);
#endif
}
/* (D3),Y wraps the cursor after the byte read. Keep Y as a byte
 * instead of taking its address and spilling it on every operand. */
#define NEXT(base) FF3_READ(ops,(uint16_t)((base)+y++))
static void emit(CHANNEL_CONTEXT uint8_t reg,uint8_t value) {
    FF3_APU(s)[reg]=value;
#ifdef FF3_SINGLE_ENGINE
    ff3_output(reg,value);
#else
    ops->write(reg,value);
#endif
}
/* 36/84FF..857C. This preserves ownership/key-off behavior, not a generic mute. */
static void end(CHANNEL_CONTEXT uint8_t ch,uint8_t format,uint8_t effect) {
    uint8_t i;
    C(0x7f4a)&=0x7f;
    if(format==3){
        if(effect)R(0x7f4b)|=2;
        if(effect||!(R(0x7f4f)&128))emit(CHANNEL_ARGS 4,0x30);
    }else if(format==1){
        if(effect)R(0x7f4d)|=2;
        if(effect||!(R(0x7f50)&128))emit(CHANNEL_ARGS 12,0x30);
    }else if(format==2)emit(CHANNEL_ARGS 8,0x80);
    else if(format)emit(CHANNEL_ARGS 0,0x30);
    if(effect){if(!((R(0x7f4f)|R(0x7f50))&128))R(0x7f49)=0;}
    else {for(i=0;i<5;i++)if(R(0x7f4a+i)&128)return;R(0x7f42)=0;}
}
/* 36/831D..8352. Y is an 8-bit index; a full wrap of only ties never ends. */
static uint8_t decay(CHANNEL_CONTEXT uint8_t ch,uint8_t note,uint16_t pointer) {
    uint16_t duration=TABLE(0x8815+(note&15));
    uint8_t y=0,value;
    do{
        value=NEXT(pointer);
        if(value<0xd0||value>=0xe0){C(0x7f97)=(uint8_t)duration;C(0x7f9e)=(uint8_t)(duration>>8);return 1;}
        duration=(uint16_t)(duration+TABLE(0x8815+(value&15)));
    }while(y);
    return 0;
}
/* Keep the per-note commit outside the control loop. This also
 * shortens the lifetime of the loop counter and branch operands. */
static uint8_t note(CHANNEL_CONTEXT uint8_t ch,uint8_t format,uint8_t op,uint16_t pointer) {
    uint8_t index,octave;
    C(0x7f51)=(uint8_t)pointer;C(0x7f58)=(uint8_t)(pointer>>8);
    C(0x7f5f)=TABLE(0x8805+(op&15));
    if(op>=0xd0)return 1;
    if(op>=0xc0){C(0x7f4a)|=2;return 1;}
    C(0x7f4a)=(C(0x7f4a)|1)&0xfd;
    C(0x7fba)=C(0x7fc8)=C(0x7fdd)=C(0x7ff9)=C(0x7ff2)=0;
    if(!format){if(R(0x7f44)>=5)emit(CHANNEL_ARGS 17,255);return 1;}
    if(format!=2&&!decay(CHANNEL_ARGS ch,op,pointer))return 0;
    octave=C(0x7f66);
    index=(uint8_t)((uint8_t)(octave<<3)+(uint8_t)(octave<<2)+((octave>>5)&1));
    index=(uint8_t)(index+(op>>4));
    if(format==1)C(0x7f6d)=TABLE(0x87bd+index);
    else {index=(uint8_t)(index<<1);C(0x7f6d)=TABLE(0x872d+index);C(0x7f74)=TABLE(0x872e + index);}
    return 1;
}

/* 36/84AF..84FE. The depth wraps from FF to zero for the outer
 * counter. FC jumps until exhausted. FD exits on an odd count.
 * Keep these addresses out of the ordinary note decoder's stack. */
static uint8_t loop_jump(CHANNEL_CONTEXT uint8_t ch,uint8_t op) {
    uint8_t *depth=&C(0x7fa5);
    uint8_t *count=*depth?&C(0x7fb3):&C(0x7fac);
    if(op==0xfc){
        if(--*count)return 1;
        --*depth;
        return 0;
    }
    if(!(*count&1))return 0;
    --*depth;
    return 1;
}
/* 36/820B..8506. Share X's channel base across all control operands
 * instead of materializing each field address at loop entry. */
#define TRACK(a) track[(a)-0x7f40]
static uint8_t command(CHANNEL_CONTEXT uint8_t ch,uint8_t format,uint8_t effect) {
    uint8_t *track=FF3_RAM(s)+ch;
    uint16_t base=TRACK(0x7f51)|((uint16_t)TRACK(0x7f58)<<8),guard;
    uint8_t y=0,op,value,lo;
    for(guard=0;guard<1024;guard++){
        op=NEXT(base);
        if(op<0xe0)return note(CHANNEL_ARGS ch,format,op,(uint16_t)(base+y));
        if(op==0xe0){R(0x7f45)=NEXT(base);continue;}
        if(op<=0xee){TRACK(0x7f90)=op-0xdf;continue;}
        if(op<=0xf4){TRACK(0x7f66)=op-0xef;continue;}
        if(op<=0xf7){TRACK(0x7f89)=(uint8_t)(0x30+((op-0xf5)<<6));TRACK(0x7fc1)=NEXT(base);TRACK(0x7feb)=NEXT(base);continue;}
        if(op==0xf8){TRACK(0x7f82)=NEXT(base);continue;}
        if(op==0xf9||op==0xfa){TRACK(0x7f66)=op==0xf9?4:5;TRACK(0x7fc1)=op==0xf9?0:1;TRACK(0x7f90)=op==0xf9?8:15;continue;}
        if(op==0xfb){value=NEXT(base);TRACK(0x7fa5)++;if(TRACK(0x7fa5))TRACK(0x7fb3)=value;else TRACK(0x7fac)=value;continue;}
        if(op==0xff){end(CHANNEL_ARGS ch,format,effect);return 1;}
        if(op!=0xfe&&!loop_jump(CHANNEL_ARGS ch,op)){y+=2;continue;}
        /* FC continuing, FD odd, FE: high operand is read before base changes. */
        lo=NEXT(base);value=FF3_READ(ops,(uint16_t)(base+y));base=lo|((uint16_t)value<<8);y=0;
    }
    return 0;
}
#undef TRACK
#undef NEXT
static uint8_t script(CHANNEL_CONTEXT uint8_t ch,uint8_t format,uint8_t effect) {
    if(ch>6||format>4)return 0;
    if(!(C(0x7f4a)&128))return 1;
    if(!C(0x7f5f)&&!command(CHANNEL_ARGS ch,format,effect))return 0;
    /* The original decrements even after FF disables the channel. */
    C(0x7f5f)--;
    if(C(0x7f97)||C(0x7f9e)){if(!C(0x7f97))C(0x7f9e)--;C(0x7f97)--;}
    return 1;
}

#if defined(__SDCC) && defined(FF3_VOLUME_COUNT)
#if FF3_VOLUME_COUNT != 41
#error Review the phase stride in the resident envelope reader
#endif
/* 36:8595..86D4. Keep X as BC throughout a channel and (D8) in
 * DE. The modulation sum is temporary, never fed back to 7FE4.
 * A = channel, E = effect. The caller already checked ch <= 6. */
static void volume(uint8_t ch,uint8_t effect) __naked {
 ch;effect;
 __asm
 ld c,a
 ld b,#0
 ld hl,#_ff3_state+122
 add hl,bc
 ld a,(hl)
 cp #3
 jr c,93101$
 xor a
 jr 93104$
93101$:
 cp #1
 jr nz,93102$
 ld hl,#_ff3_state+87
 add hl,bc
 ld a,(hl)
 ld hl,#_ff3_state+94
 add hl,bc
 or (hl)
 jr nz,93102$
 ld hl,#_ff3_state+122
 add hl,bc
 inc (hl)
 ld hl,#_ff3_state+136
 add hl,bc
 ld (hl),#0
93102$:
 ld hl,#_ff3_state+129
 add hl,bc
 ld a,(hl)
 bit 7,a
 jr z,93105$
 ld a,(_ff3_state+4)
 cp #5
 ccf
 sbc a,a
93104$:
 ld hl,#_ff3_state+59
 add hl,bc
 ld (hl),a
 ret
93105$:
 push de
 ld hl,#_ff3_state+122
 add hl,bc
 ld e,(hl)
 cp #41
 jr nc,93109$
 inc e
 dec e
 jr z,93107$
 add a,#41
 dec e
 jr z,93107$
 add a,#41
93107$:
 add a,a
 ld l,a
 ld h,b
 ld de,#_ff3_volume_pointers
 add hl,de
 ld a,(hl+)
 ld d,(hl)
 ld e,a
 jr 93110$
93109$:
 ; Keep both checked, ordered reads for non-directory instruments.
 push bc
 push de
 add a,a
 ld l,a
 ld h,b
 ld de,#0x9a7c
 add hl,de
 ld d,h
 ld e,l
 call _ff3_engine_read_word
 pop de
 ld a,e
 add a,a
 ld l,a
 ld h,#0
 add hl,bc
 ld d,h
 ld e,l
 call _ff3_engine_read_word
 ld d,b
 ld e,c
 pop bc
93110$:
 ld hl,#_ff3_state+122
 add hl,bc
 ld a,(hl)
 or a
 jr nz,93111$
 ; Attack: read Y, then look ahead at the wrapped successor.
 ld hl,#_ff3_state+136
 add hl,bc
 ld a,(hl)
 inc (hl)
 call 93130$
 ld hl,#_ff3_state+164
 add hl,bc
 ld (hl),a
 ld hl,#_ff3_state+136
 add hl,bc
 ld a,(hl)
 call 93130$
 bit 7,a
 jp z,93122$
 ld hl,#_ff3_state+122
 add hl,bc
 inc (hl)
 ld hl,#_ff3_state+136
 add hl,bc
 ld (hl),#0
 jp 93122$
93111$:
 ; Sustain/release. Subtract 100 only after the byte addition wraps.
 ld hl,#_ff3_state+164
 add hl,bc
 ld a,(hl)
 or a
 jr z,93113$
 ld hl,#_ff3_state+136
 add hl,bc
 ld a,(hl)
 or a
 jr nz,93112$
 inc (hl)
 call 93130$
 ld hl,#_ff3_state+150
 add hl,bc
 ld (hl),a
 ld hl,#_ff3_state+143
 add hl,bc
 ld (hl),#0
93112$:
 ld hl,#_ff3_state+150
 add hl,bc
 ld a,(hl)
 ld hl,#_ff3_state+157
 add hl,bc
 add a,(hl)
 ld (hl),a
 sub #100
 jr c,93114$
 ld (hl),a
 ld hl,#_ff3_state+164
 add hl,bc
 dec (hl)
 jr nz,93114$
93113$:
 pop de
 ld hl,#_ff3_state+122
 add hl,bc
 ld (hl),#3
 xor a
 jp 93104$
93114$:
 ld hl,#_ff3_state+143
 add hl,bc
 ld a,(hl)
 or a
 jr nz,93117$
 ld hl,#_ff3_state+136
 add hl,bc
 ld a,(hl)
 call 93130$
 or a
 jr z,93122$
 bit 7,a
 jr z,93116$
 ld hl,#_ff3_state+136
 add hl,bc
 add a,(hl)
 ld (hl),a
 call 93130$
93116$:
 ld hl,#_ff3_state+143
 add hl,bc
 ld (hl),a
 ld hl,#_ff3_state+136
 add hl,bc
 inc (hl)
 inc (hl)
93117$:
 ld hl,#_ff3_state+143
 add hl,bc
 dec (hl)
 ld hl,#_ff3_state+136
 add hl,bc
 ld a,(hl)
 dec a
 call 93130$
 ld hl,#_ff3_state+164
 add hl,bc
 bit 7,a
 jr z,93119$
 add a,(hl)
 jr c,93123$
 xor a
 jr 93123$
93119$:
 add a,(hl)
 cp #16
 jr c,93123$
 ld a,#15
 jr 93123$
93122$:
 ld hl,#_ff3_state+164
 add hl,bc
 ld a,(hl)
93123$:
 pop de
 ld d,a
 ld hl,#_ff3_state+80
 add hl,bc
 ld a,(hl)
 swap a
 and #0xf0
 or d
 ld d,a
 ld a,e
 or a
 ld a,d
 jr nz,93124$
 call 93125$
 ld d,a
 ld a,(_ff3_state+4)
 swap a
 and #0xf0
 or d
93124$:
 call 93125$
 jp 93104$
93125$:
 ld l,a
 ld h,b
 ld de,#_ff3_audio_bank36+2085
 add hl,de
 ld a,(hl)
 ret
93130$:
 ; Read logical (D8),Y. Keep the checked mapper at both edges.
 ld l,a
 ld h,b
 add hl,de
 ld a,h
 sub #128
 cp #32
 jr nc,93131$
 ld h,a
 push de
 ld de,#_ff3_audio_bank36
 add hl,de
 pop de
 ld a,(hl)
 ret
93131$:
 push bc
 push de
 ld d,h
 ld e,l
 call _ff3_engine_read
 pop de
 pop bc
 ret
 __endasm;
}
#else
static void output_volume(CHANNEL_CONTEXT uint8_t ch,uint8_t effect,uint8_t value) {
    uint8_t index=(uint8_t)(C(0x7f90)<<4)|value;
    if(!effect)index=(uint8_t)(R(0x7f44)<<4)|TABLE(0x8825+index);
    C(0x7f7b)=TABLE(0x8825+index);
}
/* 36/8595..86D4. Modulation affects temporary output, not base envelope value. */
static void volume(CHANNEL_CONTEXT uint8_t ch,uint8_t effect) {
    uint8_t phase=C(0x7fba),y,value,delta;uint16_t table,pointer,sum;
    if(phase>=3){C(0x7f7b)=0;return;}
    if(phase==1&&!C(0x7f97)&&!C(0x7f9e)){C(0x7fba)++;C(0x7fc8)=0;}
    if(C(0x7fc1)&128){C(0x7f7b)=R(0x7f44)>=5?255:0;return;}
#ifdef FF3_VOLUME_COUNT
    /* Phase 1 can advance before lookup. Only the immutable pointer
     * is shared; cursor, fade, delta and pitch still run every tick. */
    if(C(0x7fc1)<FF3_VOLUME_COUNT){
        uint8_t index=C(0x7fc1);
        if(C(0x7fba))index+=C(0x7fba)==1?FF3_VOLUME_COUNT:2*FF3_VOLUME_COUNT;
        pointer=ff3_volume_pointers[index];
    }else
#endif
    {
        table=word(READER_ARGS 0x9a7c+(uint8_t)(C(0x7fc1)<<1));
        pointer=word(READER_ARGS (uint16_t)(table+(uint8_t)(C(0x7fba)<<1)));
    }
    if(!C(0x7fba)){
        y=C(0x7fc8);C(0x7fe4)=FF3_READ(ops,(uint16_t)(pointer+y));C(0x7fc8)++;y++;
        if(FF3_READ(ops,(uint16_t)(pointer+y))&128){C(0x7fba)++;C(0x7fc8)=0;}
        output_volume(CHANNEL_ARGS ch,effect,C(0x7fe4));return;
    }
    if(C(0x7fe4)){
        y=C(0x7fc8);
        if(!y){C(0x7fd6)=FF3_READ(ops,pointer);C(0x7fc8)++;C(0x7fcf)=0;}
        value=(uint8_t)(C(0x7fd6)+C(0x7fdd));C(0x7fdd)=value;
        if(value>=100){C(0x7fdd)=value-100;C(0x7fe4)--;}
    }
    if(!C(0x7fe4)){C(0x7fba)=3;C(0x7f7b)=0;return;}
    value=C(0x7fe4);y=C(0x7fc8);
    if(!C(0x7fcf)){
        delta=FF3_READ(ops,(uint16_t)(pointer+y));
        if(!delta){output_volume(CHANNEL_ARGS ch,effect,value);return;}
        if(delta&128){y=(uint8_t)(y+delta);delta=FF3_READ(ops,(uint16_t)(pointer+y));}
        C(0x7fcf)=delta;y+=2;C(0x7fc8)=y;
    }
    y--;delta=FF3_READ(ops,(uint16_t)(pointer+y));sum=(uint16_t)value+delta;
    value=(uint8_t)sum;
    if(delta&128){if(sum<256)value=0;}else if(value>=16)value=15;
    C(0x7fcf)--;output_volume(CHANNEL_ARGS ch,effect,value);
}
#endif
/* 36/86D5..872C. Clamp only the low period byte; never carry into the high byte. */
static void pitch(CHANNEL_CONTEXT uint8_t ch) {
    uint16_t pointer,sum;uint8_t y,value,delta;
    if(C(0x7feb)&128)return;
    if(C(0x7ff9)){C(0x7ff9)--;return;}
    pointer=word(READER_ARGS 0x9eab+(uint8_t)(C(0x7feb)<<1));
    if(!C(0x7ff9)){
        y=C(0x7ff2);value=FF3_READ(ops,(uint16_t)(pointer+y));
        if(!value)return;
        if(value&128){y=(uint8_t)(y+value);value=FF3_READ(ops,(uint16_t)(pointer+y));}
        C(0x7ff9)=value;y+=2;C(0x7ff2)=y;y--;
        delta=FF3_READ(ops,(uint16_t)(pointer+y));sum=(uint16_t)C(0x7f6d)+delta;
        if(delta&128)C(0x7f6d)=sum<256?0:(uint8_t)sum;
        else C(0x7f6d)=sum>255?255:(uint8_t)sum;
    }
    C(0x7ff9)--;
}
static uint8_t envelope(CHANNEL_CONTEXT uint8_t ch,uint8_t effect) {
    if(ch>6)return 0;
    if(!(C(0x7f4a)&128))return 1;
    if(C(0x7f4a)&2){C(0x7f7b)=0;return 1;}
    volume(CHANNEL_ARGS ch,effect);pitch(CHANNEL_ARGS ch);return 1;
}

uint8_t ff3_channel_script(FF3AudioState *s,const FF3ChannelOps *ops,uint8_t ch,uint8_t format,uint8_t effect) {
    return script(CHANNEL_ARGS ch,format,effect);
}
uint8_t ff3_channel_envelope(FF3AudioState *s,const FF3ChannelOps *ops,uint8_t ch,uint8_t effect) {
    return envelope(CHANNEL_ARGS ch,effect);
}
#ifdef FF3_DIRECT_CHANNELS
extern uint8_t ff3_error;
/* 81E6 and 857D. D2 is FF only for the two effect channels.
 * Decode failures must reach the same driver fault as the dispatcher. */
#if defined(__SDCC) && defined(FF3_VOLUME_COUNT)
/* 36:81E6. Keep the no-command tick in registers. Zero duration
 * must still pass through the full command and post-FF decrement. */
void ff3_script_tick(uint8_t ch,uint8_t format) __naked {
 ch;format;
 __asm
 cp #7
 jr nc,93203$
 ld c,a
 ld a,e
 cp #5
 jr nc,93203$
 ld b,#0
 ld hl,#_ff3_state+10
 add hl,bc
 bit 7,(hl)
 ret z
 ld hl,#_ff3_state+31
 add hl,bc
 ld a,(hl)
 or a
 jr z,93202$
 dec (hl)
 ld hl,#_ff3_state+87
 add hl,bc
 ld a,(hl)
 or a
 jr nz,93201$
 ld hl,#_ff3_state+94
 add hl,bc
 ld a,(hl)
 or a
 ret z
 dec (hl)
 ld hl,#_ff3_state+87
 add hl,bc
93201$:
 dec (hl)
 ret
93202$:
 ld a,c
 cp #5
 sbc a,a
 cpl
 push af
 inc sp
 ld a,c
 call _script
 or a
 ret nz
93203$:
 ld hl,#_ff3_error
 ld (hl),#3
 ret
 __endasm;
}
#else
void ff3_script_tick(uint8_t ch,uint8_t format) {
    if(!script(ch,format,ch>=5?255:0))ff3_error=3;
}
#endif
void ff3_envelope_tick(uint8_t ch,uint8_t effect) {
    if(!envelope(ch,effect))ff3_error=3;
}
#endif

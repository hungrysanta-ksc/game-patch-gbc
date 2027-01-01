import fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {ROOT,input,hash,check} from './source.mjs';
import {makeChannelFixtures} from './channel-fixtures.mjs';
import {parseSymbols} from './scene-link-layout.mjs';
import {checkVolumeLink} from './audio-volume.mjs';

// Exercise the actual linked SM83 channel object. Host C exercises only
// the portable algorithm. Page 8 remains resident while a case executes.
const {data,local}=await input();
const build=ROOT+'/build/scene-paired',out=ROOT+'/build/paired-channel';
await fs.mkdir(out,{recursive:true});
const report=JSON.parse(await fs.readFile(build+'/report.json'));
const asset=report.inputs.filter(i=>i.path.endsWith('.c')&&!i.path.startsWith('src/'))
 .findIndex(i=>i.path.endsWith('audio-bank8.c'));
check(asset>=0,'Build the paired cartridge first');
const cases=makeChannelFixtures(data).cases.filter(c=>!c.op||/^(song|effect)-/.test(c.label));
const records=Buffer.concat(cases.map(c=>c.bytes));
await fs.writeFile(out+'/channel-assets.h','#define CHANNEL_CASES '+cases.length+'u\n#define CHANNEL_FIRST_BANK 9\n');
await fs.writeFile(out+'/paired.c',`
#include <gb/gb.h>
#include <string.h>
#include "audio-channel.h"
FF3AudioState ff3_state;
uint8_t ff3_error;
static uint8_t source(uint16_t address);
static void write(uint8_t reg,uint8_t v);
uint8_t ff3_engine_read(uint16_t a){return source(a);}
uint16_t ff3_engine_read_word(uint16_t a){
 uint8_t lo=source(a);
 return lo|((uint16_t)source((uint16_t)(a+1))<<8);
}
void ff3_output(uint8_t r,uint8_t v){write(r,v);}
static uint8_t compare(FF3AudioState *s,uint8_t ch,uint8_t format,uint8_t effect,uint8_t env){
 uint8_t saved=CURRENT_BANK;
 ff3_state=*s;
 SWITCH_ROM(8);
 if(env)ff3_envelope_tick(ch,effect);else ff3_script_tick(ch,format);
 SWITCH_ROM(saved);
 *s=ff3_state;
 return !ff3_error;
}
#define ff3_channel_script(s,o,ch,f,e) compare(s,ch,f,e,0)
#define ff3_channel_envelope(s,o,ch,e) compare(s,ch,0,e,1)
#include "audio-channel-test.c"
`);
const cc=local.gbdk+'/bin/lcc.exe';
check(hash(await fs.readFile(cc))===JSON.parse(await fs.readFile(ROOT+'/spec/toolchain.json')).gbdk.lccSha256,'GBDK mismatch');
execFileSync(cc,['-msm83:gb','-DFF3_SINGLE_ENGINE','-DFF3_AUDIO_FAST','-DFF3_PAIRED','-I'+out,'-I'+ROOT+'/src',
 '-Wm-yC','-Wm-yt0x1b','-Wm-ya4','-Wm-yo256','-Wl-j','-o','paired.gbc','paired.c',build+'/audio-channel.o',build+'/asset-'+asset+'.o'],{cwd:out,stdio:'inherit'});
const rom=await fs.readFile(out+'/paired.gbc');
const s=parseSymbols(await fs.readFile(out+'/paired.noi','utf8'));
checkVolumeLink(data,rom,s._ff3_volume_pointers);
const at=8*16384+(s._ff3_audio_bank36&16383);
check((s._ff3_audio_bank36>>>16)===8&&rom.subarray(at,at+8192).equals(data.subarray(16+54*8192,16+55*8192)),'Resident channel bank');
const start=9*16384;
check(start+records.length<rom.length&&rom.subarray(start).every(v=>v===255),'Free fixture pages');
records.copy(rom,start);
for(const negative of [false,true]){
 if(negative)rom[start+cases[0].expectedOffset]^=1;
 rom.writeUInt16BE(0,334);
 rom.writeUInt16BE(rom.reduce((a,b)=>a+b,0)&65535,334);
 await fs.writeFile(out+(negative?'/negative.gbc':'/paired.gbc'),rom);
}
console.log(JSON.stringify({cases:cases.length,recordBytes:records.length}));

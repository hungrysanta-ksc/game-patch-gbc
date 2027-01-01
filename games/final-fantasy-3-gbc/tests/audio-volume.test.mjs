import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {input} from '../tools/source.mjs';
import {makeChannelFixtures} from '../tools/channel-fixtures.mjs';
import {volumePointers,volumeHeader,checkVolumeLink} from '../tools/audio-volume.mjs';

test('resolve all instrument phases in phase order and reject bank crossings',()=>{
 const data=Buffer.alloc(16+55*8192),bank=data.subarray(16+54*8192);
 const pointers=Array(123);
 for(let id=0;id<41;id++){
  const address=0x9ace+6*id;
  bank.writeUInt16LE(address,0x1a7c+id*2);
  for(let phase=0;phase<3;phase++){
   const ptr=0x8000+id*3+phase;
   bank.writeUInt16LE(ptr,address-0x8000+phase*2);
   pointers[phase*41+id]=ptr;
  }
 }
 assert.deepEqual(volumePointers(data),pointers);
 const rom=Buffer.alloc(9*16384);
 pointers.forEach((p,i)=>rom.writeUInt16LE(p,8*16384+i*2));
 checkVolumeLink(data,rom,0x84000);
 assert.throws(()=>checkVolumeLink(data,rom,0x74000),/bank 8/);
 rom[8*16384]++;
 assert.throws(()=>checkVolumeLink(data,rom,0x84000),/Mismatch/);
 bank.writeUInt16LE(0xa000,0x1ace);
 assert.throws(()=>volumePointers(data),/Nonresident/);
 bank.writeUInt16LE(0x9fff,0x1a7e);
 bank.writeUInt16LE(0x8000,0x1ace);
 assert.throws(()=>volumePointers(data),/resident bank/);
});

test('run channel captures against 6502 state and ordered writes with both lookup paths',
 {skip:!process.env.FF3_HOST_CC||!process.env.FF3_AUDIO_ROM_TEST},async()=>{
 const {data}=await input();
 const f=makeChannelFixtures(data);
 assert.equal(f.coverage.commands.length,256);
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-volume-'));
 try{
  const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc));
  const inc=path.resolve('src');
  await fs.mkdir(path.join(dir,'gb'));
  await fs.writeFile(path.join(dir,'gb/gb.h'),'#define BANKED\n');
  await fs.writeFile(path.join(dir,'volume-pointers.h'),volumeHeader(data));
  const bytes=data.subarray(16+54*8192,16+55*8192);
  // The scalar harness has a private state; pass it through the paired
  // driver's single instance and use exactly the captured reads for scripts.
  await fs.writeFile(path.join(dir,'paired.c'),`
#define FF3_EFFECTS
#define FF3_SINGLE_ENGINE
#define FF3_BANKED_RUNTIME
#define FF3_AUDIO_FAST
#define FF3_PAIRED
#define FF3_SCENE_LAYOUT
#include "audio-channel.c"
FF3AudioState ff3_state;
uint8_t ff3_error;
const uint8_t ff3_audio_bank36[]={${[...bytes].join(',')}};
static uint8_t source(uint16_t address);
static void write(uint8_t reg,uint8_t v);
uint8_t ff3_engine_read(uint16_t address){return source(address);}
uint16_t ff3_engine_read_word(uint16_t a){
 uint8_t lo=source(a);
 return lo|((uint16_t)source((uint16_t)(a+1))<<8);
}
void ff3_output(uint8_t r,uint8_t v){write(r,v);}
#define ff3_channel_script(s,o,ch,f,e) (ff3_state=*(s),ff3_script_tick(ch,f),*(s)=ff3_state,!ff3_error)
#define ff3_channel_envelope(s,o,ch,e) (ff3_state=*(s),ff3_envelope_tick(ch,e),*(s)=ff3_state,!ff3_error)
#define word fixture_word
#define CHANNEL_HOST
#include "audio-channel-test.c"
`);
  for(const paired of [false,true]){
   // The artificial envelopes replace ROM pointers with RAM tables.
   // Run these on the general reader only. All original captures use both.
   const cases=paired?f.cases.filter(c=>!c.op||/^(song|effect)-/.test(c.label)):f.cases;
   const files=paired?['paired.c']:[path.join(inc,'audio-channel.c'),path.join(inc,'audio-channel-test.c')];
   const exe=path.join(dir,msvc?'channel.exe':'channel');
   const build=spawnSync(cc,msvc?['/nologo','/std:c11','/I.','/I'+inc,...(paired?[]:['/DCHANNEL_HOST']),...files,'/Fe:'+exe]:
    ['-std=c11','-I.','-I'+inc,...(paired?[]:['-DCHANNEL_HOST']),...files,'-o',exe],{cwd:dir,encoding:'utf8'});
   assert.equal(build.status,0,build.stdout+build.stderr);
   await fs.writeFile(path.join(dir,'fixture.bin'),Buffer.concat(cases.map(c=>c.bytes)));
   const result=spawnSync(exe,['fixture.bin',String(cases.length)],{cwd:dir,encoding:'utf8'});
   assert.equal(result.status,0,result.stdout+result.stderr);
   console.log(paired?'paired':'scalar',result.stdout.trim());
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {ROOT,input} from '../tools/source.mjs';
import {addTextAssets} from '../tools/korean-text.mjs';
import {eventTextHeader} from '../tools/battle-victory-source.mjs';

const {local,data}=await input();
const {groups,text}=await addTextAssets(data,{groups:{},provenance:[]},local.text,{verify:false});
const header=await eventTextHeader(local.text,true,data,true);
const index=header.match(/static const uint16_t event_return_index\[\]\[3\]=\{.*\};/)[0];
const events=new Map([...index.matchAll(/\{(\d+),(\d+),(\d+)\}/g)].map(([,id,start,size])=>[+id,[+start,+size]]));
const bindings=new Map(text.sourceIds.map((id,handle)=>[id,[handle,text.messages[handle].length]]));

test('Opening F1 06..08 live at the front of the independent translation directory',()=>{
 const ids=[...events.keys()];
 assert.deepEqual(ids,[...ids].sort((a,b)=>a-b));
 assert.ok(ids.filter(id=>id<6).length>=3);
 assert.ok([...bindings.keys()].some(id=>events.has(id)),'Also exercise event priority');
 for(const [row,id] of [6,7,8].entries()){
  assert.equal(events.has(id),false);
  assert.equal(groups.textBindings[0].readUInt16LE(row*4),id);
  assert.equal(groups.textBindings[0].readUInt16LE(row*4+2),bindings.get(id)[0]);
 }
});

// Compile the game's lookup itself. The stand-in for bank switching exposes
// Korean asset handles as offsets, so equal-length messages remain distinct.
// No original or translated text is part of the test fixture.
test('EE9A resolves every paired lookup, including low and high translation fallbacks',{
 skip:!process.env.FF3_HOST_CC&&'Set FF3_HOST_CC to run the native lookup'
},async()=>{
 const source=await fs.readFile(ROOT+'/src/text-window.c','utf8');
 const body=source.match(/static uint8_t lookup\([^;\n]+\)\{[\s\S]*?\n\}/)[0];
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-lookup-'));
 try{
  await fs.mkdir(path.join(dir,'gb'));
  await fs.writeFile(path.join(dir,'gb/gb.h'),'#include <stdint.h>\n#define NONBANKED\n#define BANKED\n');
  await fs.writeFile(path.join(dir,'lookup.c'),`#include <stdio.h>
#include <string.h>
#include "text-window.h"
#define FF3_SCENE_LAYOUT
${index}
static const uint8_t pointers[]={${[...groups.sourceTextPointers[0]]}};
static const uint8_t bindings[]={${[...groups.textBindings[0]]}};
static const uint16_t lengths[]={${text.messages.map(b=>b.length)}};
static uint8_t error;
static uint8_t fail(uint8_t e){error=e;return 0;}
uint8_t ff3_asset_open(uint8_t kind,uint16_t id,FF3Asset *out){
 out->bank=kind;out->offset=id;
 if(kind==FF3_KOREAN_TEXT&&id<sizeof(lengths)/sizeof(*lengths))out->length=lengths[id];
 else if(!id&&kind==FF3_TEXT_POINTERS)out->length=sizeof(pointers);
 else if(!id&&kind==FF3_TEXT_BINDINGS)out->length=sizeof(bindings);
 else return 0;
 return 1;
}
uint8_t ff3_asset_read(const FF3Asset *asset,uint16_t offset,void *out,uint16_t size){
 if(offset+size>asset->length)return 0;
 const uint8_t *bytes=asset->bank==FF3_TEXT_POINTERS?pointers:bindings;
 memcpy(out,bytes+offset,size);return 1;
}
${body}
int main(void){
 for(uint16_t i=0;i<=1712;i++){
  FF3Asset result={0};
  error=0;
  if(lookup(i,&result))printf("%s %d %d\\n",result.bank?"binding":"event",result.offset,result.length);
  else if(error==TEXT_UNTRANSLATED)puts("untranslated");
  else if(error==TEXT_SOURCE)puts("invalid");
  else return 1;
 }
 return 0;
}
`);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'lookup.exe':'lookup';
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?
   ['/nologo','/std:c11','/I.','/I'+ROOT+'/src','lookup.c','/Fe:'+exe]:
   ['-std=c11','-I.','-I'+ROOT+'/src','lookup.c','-o',exe];
  function run(cmd,argv){
   const r=spawnSync(cmd,argv,{cwd:dir,encoding:'utf8'});
   if(r.error)throw r.error;
   assert.equal(r.status,0,r.stdout+r.stderr);
   return r.stdout;
  }
  run(cc,args);
  const result=run(path.join(dir,exe),[]).trim().split(/\r?\n/);
  assert.equal(result.length,1713);
  for(const [id,line]of result.entries()){
   const pointer=id<1712?data.readUInt16LE(0x30010+id*2):0;
   const expected=pointer<0x0d60||pointer>=0xe000?'invalid':
    events.has(id)?'event '+events.get(id).join(' '):
    bindings.has(id)?'binding '+bindings.get(id).join(' '):'untranslated';
   assert.equal(line,expected,'Source text '+id);
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

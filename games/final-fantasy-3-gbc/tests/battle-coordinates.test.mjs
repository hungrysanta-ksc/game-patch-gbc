import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {ROOT} from '../tools/source.mjs';
import {anchorSource} from '../tools/encounter-screen-assets.mjs';

function rows(count,period){
 const data=Buffer.alloc(16*count);
 for(let n=0;n<count;n++){
  const key=n%period;
  for(let j=0;j<8;j++)data.writeUInt16LE((key+123*j)&65535,n*16+2*j);
 }
 return data;
}

test('Target coordinates retain complete rows past 1024 profiles, including high offset bits',()=>{
 for(const period of [140,369]){
  const raw=rows(1242,period);
  const packed=anchorSource('test',raw);
  const [data,offsets]=[...packed.matchAll(/\{([\d,]+)\}/g)].map(m=>Buffer.from(m[1].split(',').map(Number)));
  assert.equal(data.length,16*period);
  assert.equal(offsets.length,2*1242);
  for(let i=0;i<1242;i++){
   const pos=offsets.readUInt16LE(i*2);
   assert.deepEqual(data.subarray(pos,pos+16),raw.subarray(16*i,16*i+16));
  }
 }
 assert.throws(()=>anchorSource('test',Buffer.alloc(15)),/Incomplete/);
 assert.throws(()=>anchorSource('test',rows(1024,1024)),/capacity/);
});

test('Banked target reads cover both party facings and eight physical slots',{skip:!process.env.FF3_HOST_CC},async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-coords-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const hands=rows(1239,369),numbers=rows(1242,140);
 const expected=Buffer.concat(Array.from({length:1242},(_,i)=>Buffer.concat([
  ...(i<4?[]:[hands.subarray((i-3)*16,(i-2)*16),hands.subarray((i&1)*8,(i&1)*8+8)]),
  numbers.subarray(i*16,(i+1)*16)
 ])));
 await fs.writeFile(path.join(dir,'xy.c'),`
#include <stdio.h>
#include <stdint.h>
#define FF3_PAIRED
${anchorSource('live_menu_anchors',hands)}
${anchorSource('effect_anchors',numbers)}
#include "battle-coordinates.inc"
int main(void){
 uint16_t n;
 uint8_t id,xy[16];
 FILE *f=fopen("actual.bin","wb");
 if(!f)return 1;
 for(n=0;n<1242;n++){
  if(n>=4)for(id=0;id<12;id++){
   ff3_hand_xy(n,id,xy);fwrite(xy,1,2,f);
  }
  ff3_number_xy(n,xy);fwrite(xy,1,16,f);
 }
 return fclose(f);
}`);
 const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'xy.exe':'xy';
 const args=/^cl(\.exe)?$/i.test(path.basename(cc))?
  ['/nologo','/std:c11','/I'+ROOT+'/src','xy.c','/Fe:'+exe]:['-std=c11','-I'+ROOT+'/src','xy.c','-o',exe];
 for(const [cmd,argv]of [[cc,args],[path.join(dir,exe),[]]]){
  const r=spawnSync(cmd,argv,{cwd:dir,encoding:'utf8'});if(r.error)throw r.error;
  assert.equal(r.status,0,r.stdout+r.stderr);
 }
 assert.deepEqual(await fs.readFile(path.join(dir,'actual.bin')),expected);
});

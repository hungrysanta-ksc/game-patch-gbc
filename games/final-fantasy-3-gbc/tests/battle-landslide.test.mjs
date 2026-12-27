import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {input,ROOT} from '../tools/source.mjs';
import {landslideAssets,landslideHeader,landslideReference} from '../tools/battle-landslide.mjs';
import {motionRngVariants} from '../tools/battle-motion-sprites.mjs';
import {magicAssets} from '../tools/battle-magic-assets.mjs';
const {data}=await input(),{tables}=motionRngVariants(data);
test('B589 and BA95 produce six lossless 8x16 patterns, including the two staggered columns',()=>{
 const {slide_cells:cells,slide_palette:palette,slide_tiles:tiles}=landslideAssets(data);
 const record=magicAssets(data).records[87];
 assert.deepEqual(palette,record.subarray(512,520));
 for(const [index,id] of cells.entries()){
  const at=[0,2,1,3,4,6,5,8,10,9,11,7][index]*16;
  assert.deepEqual(tiles.subarray(at,at+16),id?record.subarray(16*(id-73),16*(id-72)):Buffer.alloc(16));
 }
});

if(process.env.FF3_HOST_CC)test('B9EF..BA94 all 64 constructions, 21 poses, 2 variants and both directions',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-slide-'));
 try{
  await fs.writeFile(path.join(dir,'battle-landslide.h'),landslideHeader(data));
  await fs.writeFile(path.join(dir,'test.c'),`
#include <stdio.h>
#include "battle-landslide.c"
static uint8_t rng[512]={${[...tables]}};
int main(void){
 Slide s;uint8_t b,i,v,f,raw[160],cells[160],n;
 FILE *out=fopen("answers.bin","wb");if(!out)return 1;
 for(b=0;b<2;b++)for(i=0;i<=20;i++)for(v=0;v<2;v++){
  begin(&s,i,b);memcpy(s.random,rng+256*v,64);
  for(f=0;f<64;f++){
   n=draw(&s,raw,cells);if(n>22)return 2;
   fwrite(raw,1,160,out);fputc(n,out);fwrite(cells,4,n,out);
  }
  fputc(s.cursor,out);
 }
 return fclose(out);
}`);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'slide.exe':'slide',files=['test.c'];
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/std:c11','/DSTATE_HOST','/DFF3_PAIRED','/I.','/I'+ROOT+'/src',...files,'/Fe:'+exe]:
   ['-std=c11','-DSTATE_HOST','-DFF3_PAIRED','-I.','-I'+ROOT+'/src',...files,'-o',exe];
  for(const [cmd,argv] of [[cc,args],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,argv,{cwd:dir,encoding:'utf8'});
   if(r.error)throw r.error;
   assert.equal(r.status,0,r.stdout+r.stderr);
  }
  const bytes=await fs.readFile(path.join(dir,'answers.bin'));
  let p=0,peak=0,lines=0;
  for(let b=0;b<2;b++)for(let i=0;i<=20;i++)for(let v=0;v<2;v++){
   const {frames,finalCursor}=landslideReference(data,tables.subarray(v*256,v*256+256),i,b);
   for(const raw of frames){
    assert.deepEqual(bytes.subarray(p,p+160),raw);
    p+=160;
    const n=bytes[p++],hist=Array(144).fill(0);
    peak=Math.max(peak,n);
    let k=0;
    for(let j=0;j<144&&raw[j]!==240;j+=24){
     const x=b?247-raw[j+3]:raw[j+3],y=raw[j]+1,small=!raw[j+1];
     const screen=(x/8)*5-1;
     for(let a=0;a<(small?2:4);a++,k++){
      const [ty,tx,tile,flags]=bytes.subarray(p,p+4);p+=4;
      const dx=small?a?0:8:(a%2)*8;
      assert.equal(tx-8,b?152-screen-dx:screen+dx);
      assert.equal(ty-16,9*(y-8)/12+(small?a*8:a>=2?16:0));
      assert.equal(flags,b?43:11);assert.equal(tile,(small?8:0)+2*a);
      assert.ok(tx>=8&&tx<=160&&ty>=16&&ty<=144);
      for(let j=0;j<16;j++)hist[ty-16+j]++;
     }
    }
    assert.equal(k,n);
    lines=Math.max(lines,...hist);
   }
   assert.equal(bytes[p++],finalCursor);
  }
  assert.equal(bytes.length,p);assert.equal(peak,22);assert.ok(lines<=6);
  t.diagnostic('5376 source OAM comparisons, peak '+peak+' tall effect objects, '+lines+' per scanline');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

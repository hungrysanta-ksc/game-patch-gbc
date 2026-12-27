import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {urAssets,sleepPalette} from '../tools/ur-town.mjs';
const {data}=await input(),{shops,beds}=urAssets(data);
test('Ur E9D3 shop pointers, free bed selectors and both palette passes',()=>{
 assert.deepEqual(shops.map(s=>[s.map,s.id,s.type,s.list.length]),[[3,243,10,1],[4,238,8,5],[5,231,7,5],[8,227,9,3]]);
 assert.deepEqual(beds,[8,9].flatMap(map=>[7,9].map(x=>[map,x,8,36,62])));
 const {bytes,cuts}=sleepPalette(data,8);
 assert.deepEqual(cuts,[9,18]);assert.equal(bytes.length,32*cuts[1]);
 assert.deepEqual(bytes,sleepPalette(data,9).bytes);
});
test('B281 and B248 round the complete transaction in the original order',()=>{
 const c=stateCpu(data),m=c.m;c.banks=[60,61,62,63];
 for(const {list} of shops)for(const item of list){
  const price=data.readUInt16LE(0x21e10+item*2);
  m[0x7ba8]=price;m[0x7bb0]=price>>8;m[0x7bb8]=0;
  for(const [i,count] of [1,4,10].entries()){
   m[0x64]=i;c.call(0xb281);
   const total=count*price;
   assert.equal(m[0x7b90]+256*m[0x7b98]+65536*m[0x7ba0],total-((total*[0,26,51][i]>>8)&65535));
  }
  for(const n of [1,4,99]){
   m[0x8e]=0;m[0x60c0]=item;m[0x60e0]=n;m[0x64]=+(n>1);c.call(0xb248);
   assert.equal(m[0x61]+256*m[0x62]+65536*m[0x63],Math.floor(price*n/2));
  }
 }
});

import {summonProgram} from '../tools/summon-program.mjs';
test('Odin retains every visible tile, palette, sound and duration on the six-enemy plane',()=>{
 const a=summonProgram(data,16,'paired'),b=summonProgram(data,16,'ur');
 const cells=p=>p.body.flatMap(([y,x,id,pal])=>[0,1].flatMap(bottom=>{
  const glyph=p.patterns[(id-16)/2].subarray(16*bottom,16*bottom+16);
  return glyph.some(Boolean)?[[x,y+bottom*8,pal,glyph.toString('hex')].join('/')]:[];
 })).sort();
 assert.equal(b.body.length,34);assert.deepEqual(cells(b),cells(a));
 assert.equal(b.frames,a.frames);assert.equal(b.sounds,a.sounds);
 assert.deepEqual(b.palettes,a.palettes);
});

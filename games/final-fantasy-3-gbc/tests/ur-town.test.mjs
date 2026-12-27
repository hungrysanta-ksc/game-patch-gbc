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

import {kazusAssets,kazusMaps,shopMasks} from '../tools/ur-town.mjs';
import {worldDoors} from '../tools/story-field-source.mjs';
test('E6C6 desert selector requires the rumor and an unclaimed ship',()=>{
 const c=stateCpu(data),m=c.m,at=0x50010+data.readUInt16LE(0x58890);
 for(const heard of [0,1])for(const claimed of [0,1]){
  m.set(data.subarray(at,at+64),0x7b00);m[0x602a]=heard;m[0x6027]=claimed<<7;m[0x6c]=0;
  c.call(0x9319);assert.equal(m[0x6c],heard&&!claimed?16:0);
 }
 const {steps,poses}=kazusAssets(data);
 assert.deepEqual(steps[0],[10,8,28,26,51]);
 assert.equal(steps.filter(v=>v[3]===36&&v[4]===62).length,4);
 assert.deepEqual(worldDoors(data,true).filter(([w,m])=>!w&&m===10).map(v=>v[4]),[101,14,12,11,15,16,17]);
 assert.ok(kazusMaps.every(m=>!data[0x73e10+m]));
 for(const sand of [0,56])for(const rotor of [40,96])for(let rise=0;rise<16;rise++){
  const lines=new Uint8Array(144);
  for(let i=0;i<14;i++){
   const y=i<10?poses[sand+i*4]:poses[rotor+(i-10)*4]-rise;
   for(let k=y-16;k<y-8;k++)lines[k]++;
  }
  assert.ok(Math.max(...lines)<=10);
 }
});
test('Ur D113 availability for every stock item and every job',()=>{
 const masks=shopMasks(data,shops),c=stateCpu(data);
 for(const [i,shop] of shops.entries())for(const [k,id] of shop.list.entries()){
  for(let job=0;job<22;job++){
   const actor=job%4;c.banks=[52,53,62,63];c.x=actor*64;c.m[0x6100+c.x]=job;
   c.a=id;c.call(0x8009);
   assert.equal(!!(masks[i*24+k*3+(job>>3)]&(1<<(job&7))),!c.a);
  }
 }
});

test('92F3 Cid changes his reply after F2 3F, not merely after F2 50',()=>{
 const c=stateCpu(data),m=c.m,at=0x50010+data.readUInt16LE(0x58210+2*44);
 for(const heard of [0,1])for(const acquired of [0,1]){
  m.set(data.subarray(at,at+64),0x7b00);m[0x602a]=heard;m[0x6027]=acquired<<7;
  c.call(0x9319);
  assert.equal(m[0x6c],acquired?2:191);
  assert.equal(512+data[at+(acquired?6:5)],acquired?549:562);
 }
});

test('Kazus step 26 stays inactive until the later guest event',()=>{
 const c=stateCpu(data),m=c.m,at=0x50010+data.readUInt16LE(0x58890+2*26);
 for(const [bits,event] of [[0,0],[4,51],[8,0],[12,0]]){
  m.set(data.subarray(at,at+64),0x7b00);m[0x6022]=bits;m[0x6c]=255;
  c.call(0x9319);
  assert.equal(m[0x6c],event);
 }
});

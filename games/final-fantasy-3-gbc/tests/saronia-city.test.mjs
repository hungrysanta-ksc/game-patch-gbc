import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,segment} from '../tools/state-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {originalTreasure} from '../tools/treasure-source.mjs';
import {guestArt} from '../tools/exploration-assets.mjs';
import {cgbPalette} from '../tools/field-source.mjs';
import {eventTextHeader} from '../tools/battle-victory-source.mjs';
import {saroniaShops,urAssets,sleepPalette,surfaceShopKey,shopMasks} from '../tools/ur-town.mjs';

const {data:r,local}=await input();
const {groups:g}=makeMapAssets(r,{verify:false});
const script=id=>decodeEvent(r,r.readUInt16LE(0x58610+2*id)).commands;
const record=(table,id)=>0x50010+r.readUInt16LE(table+2*id);
const npc=0x58410,step=0x58890,guest=0x58870;
function event(table,id,...flags){
 const c=stateCpu(r),m=c.m,start=record(table,id);
 m.set(r.subarray(start,start+64),0x7b00);
 for(const flag of flags)m[0x6020+(flag>>3)]|=1<<(flag&7);
 c.call(0x9319);
 return m[0x6c];
}

test('The pub floor selects event 83 until the battle, guest and switch have completed',()=>{
 const c=stateCpu(r),m=c.m,p=g.properties[332],t=g.layout[g.selection[332][0]];
 c.banks=[58,59,62,63];m[120]=3;m.set(p,0x780);m.set(t,0x7400);c.call(0x918a);
 const tile=m[0x7400+32*9+4];
 assert.equal(g.collision[p[0]>>5][t[32*9+4]*2+1],240);
 assert.equal(m[0x720+(m[0x500+tile]&15)],54);
 assert.equal(event(step,54),83);
 assert.equal(event(step,54,52),0);
 assert.deepEqual(script(83).filter(x=>x.op>=204&&x.op!==252).map(x=>[x.op,x.operand]),[
  [248,45],[241,50],[241,51],[241,52],[247,124],[241,53],[241,54],
  [248,44],[248,126],[238,6],[204,undefined],[245,80],[242,52],[255,undefined]
 ]);
 assert.equal(event(guest,5),243);
 assert.equal(event(guest,5,105),244);
 assert.deepEqual([243,244].map(id=>script(id).slice(0,2).map(x=>[x.op,x.operand])),[
  [[241,218],[242,105]],[[241,219],[243,105]]
 ]);
});

test('BA5D skips shadow guest 4 when choosing the guest graphics pages through Une',()=>{
 const palette=Buffer.from(guestArt(r).split('guest_colors[]={')[1].split('}')[0].split(',').map(Number));
 assert.equal(palette.length,8*8);
 for(const [id,page] of [[1,152],[2,153],[3,154],[5,155],[6,156],[7,157],[8,158]]){
  for(const [status,expected] of [[0,page],[8,151],[32,150],[40,150]]){
   const c=stateCpu(r),m=c.m;c.banks=[58,59,62,63];m[0x600b]=id;
   for(let i=0;i<4;i++)m[0x6102+64*i]=status;
   segment(c,0xba5d,0xbaf1);
   assert.deepEqual([m[0x65],m[0x64]],[14,expected]);
   c.call(0x9091);
   assert.deepEqual(palette.subarray(8*(id-1),8*id),cgbPalette([...m.subarray(0x3d8,0x3dc)]));
  }
 }
});

test('Two independent F6 gifts are gated by Alus, each receipt and Garuda',()=>{
 for(const [id,op,item,flag] of [[159,45,127,84],[160,46,27,85]]){
  assert.equal(event(npc,id),1);
  assert.equal(event(npc,id,52),op);
  assert.equal(event(npc,id,52,flag^1),op);
  assert.equal(event(npc,id,52,flag),3);
  assert.equal(event(npc,id,52,43),4);
  assert.deepEqual(script(op).map(x=>[x.op,x.operand]),[
   [246,item],[240,1],[248,23],[252,192],[248,126],[242,flag],[255,undefined]
  ]);
 }
});

test('Dragon Spire chests share the real save switches and do not reopen',()=>{
 let state=Buffer.alloc(1024);state.fill(255,64,128);
 const items=[];
 for(const y of [2,22])for(const [x,dy] of [[27,0],[29,0],[26,1],[30,1],[27,2],[29,2]]){
  const found=originalTreasure(r,state,3,207,x,y+dy,g);
  assert.equal(found.text,345);
  items.push(found.item);state=found.state;
  assert.equal(originalTreasure(r,state,3,207,x,y+dy,g),null);
 }
 assert.deepEqual(items,[127,26,108,127,169,108,127,26,108,169,26,108]);
});

test('Eight shops and two inns retain their own stock, jobs and palette',()=>{
 const {shops,beds}=urAssets(r,saroniaShops);
 assert.deepEqual(shops.map(({map,id,type})=>[map,id,type]),[
  [246,240,8],[247,227,9],[248,246,10],[250,233,7],
  [251,228,9],[252,244,10],[253,234,7],[254,245,10]
 ]);
 assert.deepEqual(shops[3].list,[26,27]);
 const masks=shopMasks(r,shops),c=stateCpu(r);c.banks=[52,53,62,63];
 for(const [j,item] of shops[3].list.entries())for(let job=0;job<22;job++){
  c.x=0;c.m[0x6100]=job;c.a=item;c.call(0x8009);
  assert.equal(!!(masks[3*24+j*3+(job>>3)]&(1<<(job&7))),!c.a);
 }
 assert.throws(()=>surfaceShopKey(48));
 assert.deepEqual(beds,[298,302].flatMap(i=>[6,7,8,11].map(x=>[i,x,3,36,62])));
 for(const i of [298,302])assert.deepEqual(sleepPalette(r,i),sleepPalette(r,8));
 assert.deepEqual([...r.subarray(record(npc,225),record(npc,225)+2)],[16,175]);
 assert.deepEqual([191,192].map(i=>event(npc,i)),[148,148]);
 assert.deepEqual(script(event(npc,184)).map(x=>x.op),[240,226,226,248,207,253,255]);
});

test('All city conversations resolve to local text across the three story phases',async()=>{
 const header=await eventTextHeader(local.text,true,r,true);
 const ids=new Set([...header.matchAll(/\{(\d+),\d+,\d+\}/g)].map(match=>Number(match[1])));
 for(const id of [50,51,52,53,54,218,219,750])assert.ok(ids.has(id),'Missing text '+id);
 for(const actor of [42,43,70,79,84,85,86,87,88,89,90,91,92,93,94,99,110,111,112,113,
  116,117,118,119,120,121,122,123,124,159,160,184,187,213]){
  let ptr=record(npc,actor);
  while(r[ptr]!==255)ptr=r.indexOf(255,ptr)+2;
  for(const flags of [[],[52],[52,84,85],[52,43]]){
   for(const cmd of script(event(npc,actor,...flags)))if(cmd.op===240){
    const text=768+r[ptr+2+cmd.operand];
    assert.ok(ids.has(text),'Missing text '+text+' on actor '+actor);
   }
  }
 }
});

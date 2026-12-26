import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {worldSlot} from '../tools/world-source.mjs';
import {sourceInitialState,sourceSeal,stateCpu} from '../tools/state-source.mjs';
import {journeyCatalog} from '../tools/encounter-catalog.mjs';
import {statusVideoOracle} from '../tools/battle-status-video.mjs';
import {terrainAssets,terrainApply,terrainColor} from '../tools/battle-terrain.mjs';
import {entryAssets} from '../tools/battle-entry-source.mjs';
import {storyPlacement} from '../tools/battle-resident-bg.mjs';
const {data}=await input();

test('C0CD camera and C6A1 terrain retain actual gates and wrapped rows in both worlds',()=>{
 for(const [world,x,y,slot,gateY,id]of [[0,37,23,1,23,107],[3,196,49,3,48,181]]){
  const battery=Buffer.alloc(8192),s=sourceInitialState(data);
  s[46]=world?63:1;
  const sealed=sourceSeal(data,s,[world,0,x-7,y-7]);sealed.copy(battery,slot*1024);
  const {region:r,state}=worldSlot(data,battery,slot);
  assert.deepEqual(state,sealed);assert.deepEqual([r.x,r.y],[x,y]);
  const c=stateCpu(data);c.banks=[58,59,62,63];c.m.set(state,0x6000);c.m[0x78]=world;c.call(0x8f43);
  for(const row of [255,0,63,64,127,128,191,192,gateY]){
   c.m[0x2c]=row;c.m[0x30]=1;c.call(0xcc47);
   assert.deepEqual(r.cells.subarray(row*256,row*256+256),Buffer.from(c.m.subarray(0x7100,0x7200)));
  }
  const tile=r.cells[gateY*256+x];
  assert.equal(r.collision[tile*2]&129,128);assert.equal(r.gates[r.collision[tile*2+1]],id);
  if(world){
   const exit=data[0x401b+16*(id+256)]&63;
   assert.deepEqual([r.exits[exit],r.exits[exit+64]],[x,y]);
  }
 }
});
test('Do not silently dismount, load a flooded map or accept corrupted SRAM',()=>{
 const b=Buffer.alloc(8192),s=sourceInitialState(data);
 for(const [world,vehicle,flag]of [[3,4,0],[3,0,128],[2,0,0]]){
  s[17]=flag;sourceSeal(data,s,[world,vehicle,0,0]).copy(b,1024);
  assert.throws(()=>worldSlot(data,b,1),/On-foot/);
 }
 b[1300]^=1;assert.throws(()=>worldSlot(data,b,1),/AE97/);
 assert.throws(()=>worldSlot(data,b,0),/slot/);
});
test('Entrance groups, separate lower row and every masked terrain pixel',()=>{
 const maps=journeyCatalog(data,true);
 assert.deepEqual(maps.formations,[35,36,38,39,326,327,328]);
 for(const id of [38,39])assert.equal(storyPlacement(id,[2,0,0,0],true).bottom,2);
 const masks=entryAssets(data).tables.find(t=>t.name==='masks').bytes;
 for(const [formation,counts,terrain]of [[35,[1,1,0,0],9],[326,[2,0,0,0],84]]){
  const p=statusVideoOracle(data,{formation,counts,terrain,partyStatus:[0,0,0,0],back:false});
  const a=terrainAssets(p,true),bytes=Buffer.alloc(256);
  assert.equal(a.map.every((t,i)=>t>=8*(i/20|0)&&t<8+8*(i/20|0)),true);
  for(let m=0;m<masks.length;m+=8){
   const src=a.source.map((v,i)=>v&masks[m+(i&7)]);
   for(let r=0;r<4;r++)terrainApply(a,bytes,r,src.subarray(r*64,r*64+64));
   for(let y=0;y<11;y++)for(let x=0;x<160;x++){
    const sx=Math.floor(x*256/160),at=p.initialPpu[0x2020+32*(y>>3)+(sx>>3)]*16-1536+(y&7),bit=7-(sx&7);
    const color=((src[at]>>bit)&1)|(((src[at+8]>>bit)&1)<<1);
    const pal=a.attributes[(y>>3)*20+(x>>3)]&3;
    assert.equal(terrainColor(a,bytes,p.bgPalette,x,y),p.bgPalette.readUInt16LE(8*pal+color*2));
   }
  }
 }
});

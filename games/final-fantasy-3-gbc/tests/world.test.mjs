import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {worldSlot} from '../tools/world-source.mjs';
import {segment,sourceInitialState,sourceSeal,stateCpu} from '../tools/state-source.mjs';
import {journeyCatalog} from '../tools/encounter-catalog.mjs';
import {statusVideoOracle} from '../tools/battle-status-video.mjs';
import {terrainAssets,terrainApply,terrainColor} from '../tools/battle-terrain.mjs';
import {entryAssets} from '../tools/battle-entry-source.mjs';
import {residentEnemy,storyPlacement} from '../tools/battle-resident-bg.mjs';
import {initializedBattle} from '../tools/battle-transition-source.mjs';
import {physicalRng} from '../tools/battle-physical-source.mjs';
import {reinforcementAssets} from '../tools/reinforcement-source.mjs';
import {magicAssets} from '../tools/battle-magic-assets.mjs';
import {magicSource} from '../tools/battle-magic-source.mjs';
import {blizzardAssets} from '../tools/live-command-assets.mjs';
import {deathMachine,deathOwnership} from '../tools/battle-death-resources.mjs';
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
 for(const [formation,counts,terrain]of [[35,[1,1,0,0],9],[326,[2,0,0,0],84],...[0,2,7].map(t=>[60,[2,0,0,0],t])]){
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

test('BC68, BCE6 and BD2C select the source slot on the correct page',()=>{
 for(const [world,x,y,group] of [[0,37,24,60],[3,196,49,103],[3,159,57,91]]){
  const catalog=journeyCatalog(data,true,world),row=catalog.groups.find(g=>g.id===group);
  const c=stateCpu(data);c.banks=[46,61,62,63];
  c.m[0x78]=world;c.m[0x27]=x-7;c.m[0x28]=y-7;
  const seen=new Set();
  for(let i=0;i<256;i++){
   c.m[0xf5]=i;c.m[0xf6]=0;c.m[0xf7]=i;c.call(0xbc68);
   assert.equal(c.m[0xf7],(i+(data[0x7fe10+((i+1)&255)]<5))&255);
   c.m[0xf5]=60;c.m[0xf6]=0;c.m[0xf7]=i;c.call(0xbc68);
   const slot=data[0x7bd88+(data[0x7fe10+((i+1)&255)]&63)];
   seen.add(slot);assert.equal(c.m[0x6a]+(world?256:0),row.slots[slot]);
  }
  assert.equal(seen.size,8);
 }
});
test('AF77/B936 uses the first vacant slot, or message 68 with no new record',()=>{
 const {record}=reinforcementAssets(data);
 for(let i=1;i<=6;i++){
  const {m}=initializedBattle(data,{formation:327,counts:[1,0,0,0],back:false,terrain:84,rows:[0,0,0,0]});
  const c=m.c,b=c.m;c.banks=[52,53,62,63];b[0x7cf6]=26;c.call(0x8213);
  b.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
  b.set(physicalRng(data),0x7be3);b.set([17,0,239],21);
  b[0x7ac2]=0;b[0x7acb]=128;b.fill(255,0x78da,0x78ee);b.fill(255,0x7e4f,0x7e6f);
  b.fill(1,0x7db0,0x7daf+i);b.fill(1,0x7da8,0x7da7+i);b.fill(128,0x7ec5,0x7ecc);
  b.set([144,0,72,128,128],0x7675+44);
  const before=Buffer.from(b.subarray(0x76b5,0x7875));
  c.call(0x9de4);
  assert.equal(b[0x7ec2],20);assert.equal(b[0x7e99],i<6?1:255);
  assert.equal(b[0x78da],i<6?255:68);assert.equal(b[22],i<6?3:1);
  if(i<6){record.copy(before,(i-1)*64);before[(i-1)*64+44]=128+i;}
  assert.deepEqual(Buffer.from(b.subarray(0x76b5,0x7875)),before);
 }
});

test('BB61 snow preserves every source dot across both patterns and directions',()=>{
 const tiles=magicAssets(data).records[58],ice=blizzardAssets(data,tiles);
 const poses=magicSource(data,{spell:58,enemySpecial:17,mask:240,profile:0}).frames.filter(f=>f.pc===0xbb94);
 assert.deepEqual([ice.ice_a.length/4,ice.ice_b.length/4,Math.max(...ice.ice_lines)],[29,30,6]);
 for(const back of [false,true])for(const [i,oam] of [[0,ice.ice_a],[4,ice.ice_b]]){
  const src=Buffer.alloc(160*144),dst=Buffer.alloc(src.length);
  function draw(bytes,at,h,x,y,pixels){
   for(let row=0;row<h;row++)for(let k=0;k<8;k++){
    const v=((bytes[at+row*2]>>(7-k))&1)|(((bytes[at+row*2+1]>>(7-k))&1)<<1);
    if(!v)continue;
    const px=back?159-x-k:x+k;
    assert.ok(px>=0&&px<160&&row+y>=0&&row+y<144);
    const address=160*(y+row)+px;
    assert.equal(pixels[address],0);pixels[address]=v;
   }
  }
  for(let j=0;j<160;j+=4){
   const [y,t,,x]=poses[i].raw.subarray(j,j+4);
   draw(tiles,(t-73)*16,8,x-88,y-24,src);
  }
  for(let j=0;j<oam.length;j+=4)draw(ice.ice_tiles,oam[j+2]*16,16,oam[j+1]-8,oam[j]-16,dst);
  assert.deepEqual(dst,src);
 }
});

test('B959 publishes one through six enemies without changing previously visible pixels',()=>{
 for(const back of [false,true]){
  const o={formation:327,counts:[1,0,0,0],terrain:84,back};
  const {owner,base}=deathOwnership(data,{...o,reserve:true});
  for(let count=1;count<=6;count++){
   const {m,p}=deathMachine(data,o),c=m.c,mask=256-(256>>count);
   c.m.fill(1,0x7db0,0x7daf+count);
   c.a=mask;segment(c,0xb959,0xb985);
   c.a=0xa0;c.x=0x20;m.call(0xba4a);
   p.initialPpu=Buffer.from(m.ppu.bytes);
   const actual=residentEnemy(p);
   assert.equal(c.m[0x7dd2],count);
   for(let i=0;i<owner.length;i++){
    const j=(i/160|0)*448+i%160;
    assert.equal(actual.words[j],(owner[i]&mask)?base.words[j]:0);
   }
  }
 }
});

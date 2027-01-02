import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {sourceInitialState,sourceSeal} from '../tools/state-source.mjs';
import {excludeEnemyEscapes} from '../tools/campaign-resume.mjs';
import {journeySlot} from '../tools/journey-save.mjs';
import {journeyCatalog} from '../tools/encounter-catalog.mjs';
import {magicAssets} from '../tools/battle-magic-assets.mjs';
import {magicSource} from '../tools/battle-magic-source.mjs';
import {lightningAssets,enemySpellAssets} from '../tools/live-command-assets.mjs';
import {cgbPalette} from '../tools/field-source.mjs';

test('AE5C → AE97 accepts a complete slot only, including story availability and key count',async()=>{
 const {data}=await input(),battery=Buffer.alloc(8192);
 const s=sourceInitialState(data);
 const read=(world,slot)=>{
  const sealed=sourceSeal(data,s,[world,0,0,0]);
  sealed.copy(battery,slot*1024);
  const got=journeySlot(data,battery,slot);
  assert.deepEqual(got.state,sealed);
  return got.route;
 };
 s[32]&=247;s[47]&=253;
 assert.throws(()=>read(0,1),/Castle unavailable/);
 s[32]|=8;assert.equal(read(0,1),'hein');
 s[32]&=247;s[47]|=2;assert.equal(read(0,2),'hein');
 s[179]|=1;s[223]=157;s[255]=0;
 assert.throws(()=>read(3,3),/without key/);
 s[255]=1;assert.equal(read(3,3),'amon');
 s[179]&=254;s[223]=s[255]=0;assert.equal(read(3,3),'amon');
 battery[3072+512]^=1;
 assert.throws(()=>journeySlot(data,battery,3),/AE97/);
 assert.throws(()=>journeySlot(data,battery.subarray(1),2),/8 KiB/);
 assert.throws(()=>journeySlot(data,battery,0),/slot/);
 assert.throws(()=>read(1,1),/overworld/);
});

test('Castle and Eureka group slots retain the original high page and terrain',async()=>{
 const {data}=await input(),c=journeyCatalog(data);
 assert.deepEqual(c.maps.map(m=>[m.world,m.map,m.group,m.background]),
  [[0,142,42,78],[0,143,42,78],[3,236,161,85],[3,237,162,85]]);
 assert.deepEqual(c.formations.sort((a,b)=>a-b),[40,41,42,44,331,332,333,334,335]);
 assert.equal(c.groups.length,3);
 for(const g of c.groups){
  assert.equal(g.slots.length,8);
  for(const id of g.slots){
   assert.equal(id>>8,g.page>>8);
   assert.equal(c.terrainByFormation[id],g.page?85:78);
  }
 }
});

test('BC3B enemy Toad uses the full B91A program for both orientations',async()=>{
 const {data}=await input();
 for(const profile of [0,2]){
  const opts={profile,spell:46,mask:64};
  const toad=magicSource(data,{...opts,enemySpecial:8}),ordinary=magicSource(data,opts);
  assert.deepEqual(toad.sounds,ordinary.sounds);
  assert.deepEqual(toad.frames.map(f=>[f.pc,f.raw,f.palette]),ordinary.frames.map(f=>[f.pc,f.raw,f.palette]));
  assert.equal(toad.frames.filter(f=>f.pc===0xb7ad).length,24);
 }
});

test('BB66 preserves every flipped half of every bolt and the 97C3 flash colour',async()=>{
 const {data}=await input(),{records}=magicAssets(data);
 const {bolt_tiles:tiles,bolt_oam:oam,bolt_lines:lines}=lightningAssets(data,records[59]);
 const source=magicSource(data,{spell:59,enemySpecial:18,mask:240,profile:0});
 const {raw}=source.frames.find(f=>f.pc===0xbb94);
 assert.equal(oam.length,24*4);assert.equal(raw.length,40*4);
 assert.ok(Math.max(...lines)<=6);
 const expected=Buffer.alloc(24*32);
 for(let i=0;i<raw.length;i+=4){
  const [y,t,a,x]=raw.subarray(i,i+4);
  const obj=oam.findIndex((v,j)=>j%4===0&&v===((y-24)&~15)+16&&oam[j+1]===x-80);
  assert.ok(obj>=0);
  for(let r=0;r<8;r++)for(let b=0;b<2;b++){
   const byte=records[59][(t-73)*16+2*(a&128?7-r:r)+b];
   for(let k=0;k<8;k++)if(byte&(1<<k))
    expected[obj*8+2*((y-24)%16+r)+b]|=1<<(a&64?7-k:k);
  }
 }
 for(let j=0;j<oam.length;j+=4){
  const pos=oam[j+2]*16;
  assert.deepEqual(tiles.subarray(pos,pos+32),expected.subarray(j*8,j*8+32));
 }
 assert.deepEqual(enemySpellAssets(data,records[57]).boss_ink.subarray(6),cgbPalette([39,22,0,0]).subarray(0,4));
});

test('Enemy flight removes only an executed self-targeted escape from BB94',()=>{
 const records=Buffer.alloc(12*64),types=[0,1,1,255,255,255,255,255];
 for(let i=0;i<4;i++)records[64*i]=76;
 for(let i=0;i<3;i++){
  const at=256+64*i;
  records[at]=60;records[at+1]=128;records[at+3]=i?100:0;
  records[at+46]=i===2?4:6;records[at+47]=128>>i;records[at+48]=128;
 }
 const counts=Buffer.from([1,2,0,0]);
 assert.deepEqual(excludeEnemyEscapes(records,types,counts,7),[1]);
 assert.deepEqual([...counts],[1,1,0,0]);
 records[0]=75;
 assert.throws(()=>excludeEnemyEscapes(records,types,counts,7),/Enemy flight/);
 records[0]=76;records[320+47]=128;
 assert.throws(()=>excludeEnemyEscapes(records,types,counts,7),/Enemy flight/);
});

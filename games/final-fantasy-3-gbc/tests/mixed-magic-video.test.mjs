import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {initializedBattle} from '../tools/battle-transition-source.mjs';
import {animationAssets} from '../tools/battle-animation-source.mjs';
import {magicSource} from '../tools/battle-magic-source.mjs';
import {magicAssets,ordinaryVideoHeader} from '../tools/battle-magic-assets.mjs';
import {magicSequenceReference} from '../tools/battle-magic-frames.mjs';
import {statusCastTables} from '../tools/battle-status-cast-source.mjs';

const {data}=await input(),{properties}=statusCastTables(data),sounds=animationAssets(data).tables.sounds;
test('B64F changes side for one reflected hit, preserving the unreflected targets and restoring priority',()=>{
 const id=49,waits=magicSequenceReference(data,id).waits;
 for(const back of [false,true])for(const enemy of [false,true]){
  // Slots 0 and 2 rebound to different slots, 1 misses and 3 takes a normal hit.
  const {frames,sounds}=magicSource(data,{profile:back?2:0,spell:id,mask:176,enemy,
   reflect:[160,64,0,enemy?32:1,0,0,0,0,0]});
  const hits=frames.filter(f=>f.pc===0xb7ad),shields=frames.filter(f=>f.pc===0xb5bf);
  assert.equal(hits.length,3*waits);
  assert.equal(shields.length,8);
  for(let i=0;i<8;i++){
   assert.equal(shields[i].enemy,enemy);assert.equal(shields[i].target,i<4?0:2);
   assert.equal(shields[i].raw[1]===240,i%4===0);
  }
  for(let i=0;i<hits.length;i++){
   const group=Math.floor(i/waits),frame=hits[i];
   assert.equal(frame.enemy,group<2?!enemy:enemy);
   assert.equal(frame.target,[1,enemy?2:7,3][group]);
   assert.deepEqual(frame.raw,hits[i&~3].raw);
  }
  assert.equal(frames.filter(f=>f.pc===0xb70e).length,3);
  assert.equal(sounds.length,4);
 }
});

// The body belongs to the current spell, while B954 chooses the branch
// from the target side (not the caster). Execute the actual enemy caller.
function enemyCast(spell,monster,back,hit){
 const {m}=initializedBattle(data,{formation:3,rows:[0,1,0,1],terrain:0,back}),c=m.c;
 m.call(0xb469);m.call(0xb304);m.call(0xafd8);
 c.m[0x7e88]=spell;c.m[0x7e9d]=properties[spell*8+6];c.m[0x7e9a]=monster?192:128;
 c.m[0x7e99]=c.m[0x7e89]=128;c.m[0x7e9b]=hit;
 c.m[0x52]=c.m[0xcc]=c.m[0x7eb8]=c.m[0xc9]=0;c.m[0xca]=sounds[spell];
 c.x=c.m[0x95]=0;c.m[0x7e98]=128;
 const step=c.step.bind(c),observed=new Map(),at=a=>observed.get(a)||0;
 c.step=function(){
  if(this.banks[1]===0x33)observed.set(this.pc,at(this.pc)+1);
  step();
 };
 m.call(0xb15e);
 for(const pc of [0xb0e6,0xb10d,0xb129,0xb288])assert.equal(at(pc),0);
 assert.equal(at(0xbb12),1);
 return at;
}
test('B954 shares the 64 party shake waits while B994 uses distinct source pages for attacks 7 and 61',()=>{
 const assets=magicAssets(data).records;
 const arrays=Object.fromEntries(Array.from(ordinaryVideoHeader(data).matchAll(/form_quake_(\w+)\[\]=\{([\d,]+)\}/g),
  m=>[m[1],Buffer.from(m[2].split(',').map(Number))]));
 assert.deepEqual(arrays.tiles,assets[61].subarray(0,192));
 assert.deepEqual(arrays.palette,assets[61].subarray(512,520));
 assert.notDeepEqual(arrays.tiles,assets[7].subarray(0,192));
 for(const spell of [7,61])for(const monster of [false,true])for(const hit of [0,128]){
  const at=enemyCast(spell,monster,spell===61,hit);
  assert.equal(at(0xb994),monster&&hit?1:0);
  assert.equal(at(0x8620),monster&&hit?64:0);
  for(const pc of [0xb976,0xb979,0xb989,0xb98c])assert.equal(at(pc),monster||!hit?0:16);
 }
});
test('B9E6 runs the enemy Meteor body only on a hit, and B922 trims only successful revival',()=>{
 for(const hit of [0,128]){
  const at=enemyCast(2,false,true,hit);
  assert.equal(at(0xba8d),hit?64:0);
  for(const spell of [4,25]){
   const r=enemyCast(spell,true,false,hit),sequence=magicSequenceReference(data,spell,hit?16:0);
   assert.equal(r(0xb7ad),sequence.waits);
   assert.equal(r(0xb70e),1);
  }
 }
});

import {enemyWaveAssets} from '../tools/battle-magic-assets.mjs';
import {motionRngTable} from '../tools/battle-motion-sprites.mjs';
import {nativePartyTiles} from '../tools/battle-party-oam-source.mjs';
import {cgbPalette} from '../tools/field-source.mjs';

// Compare every projected pixel plane against NES OAM, independently
// of the 8D30 decoder and 8x16 packing used in the build.
test('AED2 / 8BD5 retain all visible ink and palette indices for both RNG tables',()=>{
 const a=enemyWaveAssets(data);
 for(const [spell,seed] of [[65,0],[65,2],[66,0]]){
  const {m}=initializedBattle(data,{formation:377,rows:[0,0,0,0],terrain:0}),{c}=m;
  m.call(0xb469);m.call(0xb304);m.call(0xafd8);
  const step=c.step.bind(c),beam=spell===66;
  c.m.set(motionRngTable(data,seed),0x7be3);
  let t=0,green=0;
  function draw(dst,tiles,n,x,y,flags,height){
   for(let i=0;i<height;i++)for(let j=0;j<8;j++){
    const dx=x+j,dy=y+i;if(dx<80||dx>=240)continue;
    const pos=n*16+(flags&128?height-1-i:i)*2,k=flags&64?j:7-j;
    const ink=((tiles[pos]>>k)&1)|(((tiles[pos+1]>>k)&1)<<1);
    if(ink)dst[dy*160+dx-80]=ink;
   }
  }
  c.step=function(){
   if(c.pc===0x8a1b&&c.banks[0]===16)green++;
   if(c.pc===(beam?0x8be6:0xaef9)){
    const expected=Buffer.alloc(160*192),actual=Buffer.alloc(expected.length);
    const tiles=nativePartyTiles(m.ppu.bytes.subarray(0x1490,0x1530));
    assert.deepEqual(beam?a.beam_ink:a.sea_ink,cgbPalette(m.ppu.bytes.subarray(0x3f1c,0x3f20)));
    for(let i=512;i<672;i+=4){
     if(c.m[i]>=192||c.m[i+1]<73)continue;
     draw(expected,tiles,c.m[i+1]-73,c.m[i+3],c.m[i],c.m[i+2],8);
    }
    if(t&&beam){
     for(let j=0;j<20;j++){
      const n=a.beam_index[Math.min(t-1,7)*20+j];
      if(n!==255)draw(actual,a.beam_tiles,n,120+t*8+(j&3)*8,a.beam_y[t-1]+16*(j>>2),0,16);
     }
    }else if(t){
     const f=t-1;
     for(let j=0;j<27;j++){
      const i=j>>2,x=(176+f+(f&3)+a.sea_x[i+seed/2*7]+8*(j&3))&255;
      draw(actual,a.sea_tiles,seed*27+j*2,x,45+(f&1)+16*i,0,16);
     }
    }
    const diff=expected.findIndex((v,i)=>v!==actual[i]);
    assert.equal(diff,-1,[spell,seed,t,diff%160,Math.floor(diff/160),expected[diff],actual[diff]].join('/'));t++;
   }
   step();
  };
  c.m[0x7e88]=spell;c.m[0x7e9d]=beam?9:10;c.m[0x7e9a]=128;
  c.m[0x7e99]=c.m[0x7e9b]=240;c.m[0xcc]=1;c.m[0x52]=0;m.call(0xb15e);
  assert.equal(t,beam?13:88);assert.equal(green,beam?104:0);
 }
});

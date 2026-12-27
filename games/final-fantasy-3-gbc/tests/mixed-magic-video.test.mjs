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

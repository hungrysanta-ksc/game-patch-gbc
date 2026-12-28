import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {pairedCatalog} from '../tools/encounter-catalog.mjs';
import {enterpriseSteps,worldDoors} from '../tools/story-field-source.mjs';
import {ancientShops,urAssets,sleepPalette} from '../tools/ur-town.mjs';

import {stateCpu} from '../tools/state-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';

const {data:r}=await input();
test('Enterprise, Tokkul coast and Owen entrance keep all eight BD4D rolls',()=>{
 const {maps,groups}=pairedCatalog(r);
 for(const [match,expected]of [
  [m=>m.vehicle===3,[53,53,54,54,55,55,56,56]],
  [m=>m.sector===9,[57,58,57,58,57,58,59,59]],
  [m=>m.map===124,[22,22,22,23,23,24,24,24]]]){
  const owner=maps.find(m=>!m.world&&match(m));
  assert.deepEqual(groups.find(g=>!g.page&&g.id===owner.group).slots,expected);
 }
});
test('Tokkul houses, Ancient facilities and the pre-dive trigger come from ROM',()=>{
 const doors=worldDoors(r,true).filter(d=>!d[0]);
 for(const [id,x,y,next]of [[55,13,11,56],[55,20,20,58],[56,5,3,57],[58,8,3,59],
  [60,7,6,61],[60,27,8,62],[60,18,10,63],[60,11,14,64],[60,20,20,66]])
  assert.ok(doors.some(d=>d.slice(1).join()===[id,x,y,next].join()));
 const {shops,beds}=urAssets(r,ancientShops);
 assert.deepEqual(shops.map(s=>[s.id,s.type,s.list.length,s.list.at(-1)]),
  [[233,7,8,84],[240,8,5,123],[247,10,7,240],[247,10,7,240],[229,9,8,175]]);
 assert.deepEqual(sleepPalette(r,66).bytes,sleepPalette(r,8).bytes);
 const at=0x50010+r.readUInt16LE(0x58210+226*2);
 assert.deepEqual([...r.subarray(at,at+2)],[6,175]);
 assert.deepEqual(enterpriseSteps(r),[[55,19,27,32,0],[55,19,28,32,0],[124,17,13,42,70],[135,11,9,44,73],...beds]);
});

test('9319 separates the later capture from the first visit and Frog from Mini',()=>{
 const c=stateCpu(r);c.banks=[60,61,62,63];
 function select(id){
  const at=0x50010+r.readUInt16LE(0x58890+id*2);
  c.m.set(r.subarray(at,at+64),0x7b00);c.call(0x9319);
  return c.m[0x6c];
 }
 for(const flags of [0,2,64,66,128,192]){
  c.m[0x6023]=flags;c.m[0x602e]=flags;
  assert.equal(select(32),(flags&66)===64?58:0);
  assert.equal(select(42),flags&64?69:70);
 }
 const first=id=>decodeEvent(r,r.readUInt16LE(0x58610+2*id)).commands[0];
 assert.equal(first(69).op,250);assert.equal(first(69).operand,125);
 assert.equal(first(70).op,241);assert.equal(first(70).operand,101);
});

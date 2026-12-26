import test from 'node:test';import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';import {battleCpu} from '../tools/battle-placement-source.mjs';
import {segment} from '../tools/state-source.mjs';
import {encounterCatalog,eventEncounterCatalog} from '../tools/encounter-catalog.mjs';
import {encounterEntryOriginal} from '../tools/encounter-entry-source.mjs';import {sourceInitialState} from '../tools/state-source.mjs';
test('six cave maps share four original groups and deduplicate all four formations',async()=>{
 const {data}=await input(),c=encounterCatalog(data,[181,111,115,112,22,113]);
 assert.deepEqual(c.maps.map(m=>m.group),[0,0,1,2,3,3]);assert.deepEqual(c.groups.map(g=>g.id),[0,1,2,3]);assert.deepEqual(c.formations,[0,1,2,3]);assert.ok(c.maps.every(m=>m.background===8));
 for(const g of c.groups)assert.equal(g.slots.length,8);
 const state=sourceInitialState(data);for(const id of c.formations)for(let seed=0;seed<256;seed++){const e=encounterEntryOriginal(data,id,seed,state);assert.ok(e.counts.reduce((a,b)=>a+b)>0);assert.equal(e.types.filter(v=>v!==255).length,e.counts.reduce((a,b)=>a+b));}
});
test('catalog rejects mixed terrain, duplicates and invalid map IDs',async()=>{
 const {data}=await input();for(const maps of [[],[181,181],[181,29],[-1],[256],[1.5]])assert.throws(()=>encounterCatalog(data,maps));
});
test('F7 preserves its continuation and forwards the world to the original 9-bit consumer',async()=>{
 const {data}=await input(),events=eventEncounterCatalog(data),state=sourceInitialState(data);
 assert.deepEqual(events.map(e=>[e.event,e.index,e.formation,e.monster]),[[142,3,83,210],[167,2,365,180]]);
 for(const e of events){
  assert.equal(e.resumeOffset,e.offset+2);
  const c=battleCpu(data,0x1d);c.m[0x71]=e.operand;c.m[0x78]=e.world;c.m[0x6b]=8;c.call(0xb70f);
  assert.deepEqual([c.m[0xab],c.m[0x44]],[32,64]);
  segment(c,0xc04f,0xfa2f);
  assert.deepEqual([...c.m.slice(0x7ced,0x7cf0)],[e.operand,0,8]);
  c.banks=[0x2e,0x2f,0x3e,0x3f];segment(c,0x9e8e,0x9e98);
  assert.equal(c.m[0x7ced]+256*c.m[0x7cee],e.formation);
  segment(c,0xa02a,0xa0b7);segment(c,0x9d6b,0x9d84);
  assert.deepEqual([c.m[0x7d6b],c.m[0x7d73],c.a],[e.monster,129,42]);
  for(let i=0;i<256;i++){
   const r=encounterEntryOriginal(data,e.formation,i,state);
   assert.deepEqual(r.counts,[1,0,0,0]);assert.equal(r.ids[0],e.monster);
   assert.equal(r.layout,6);assert.equal(r.type,0);assert.equal(r.first,0);
  }
 }
});

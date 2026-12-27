import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {cartridgeInventory} from '../tools/cartridge-inventory.mjs';
import {battleCpu} from '../tools/battle-placement-source.mjs';

const {data}=await input();
const {summary:s,prg,formations,issues,groups,multiTerrain,chests,events}=cartridgeInventory(data);

test('Both NES PRG partitions cover the payload once and preserve unknown bytes',()=>{
 const sum=obj=>Object.values(obj).reduce((a,b)=>a+b,0);
 assert.equal(prg.totalBytes,524288);
 assert.equal(sum(prg.byKind),prg.totalBytes);
 assert.equal(sum(prg.byDomain),prg.totalBytes);
 assert.equal(prg.unclassifiedBytes,16);
 assert.equal(prg.byDomain.unclassified,prg.unclassifiedBytes);
 assert.throws(()=>cartridgeInventory(data.subarray(16)),/Unsupported inventory ROM/);
});
test('BD4D addresses every group, keeping the page and the caller terrain separate',()=>{
 assert.equal(s.physicalGroups,256);
 assert.equal(groups.length,117);
 assert.equal(new Set(groups.map(g=>g.page|g.group)).size,groups.length);
 const refs=groups.flatMap(g=>g.refs);
 assert.equal(new Set(refs.filter(r=>r.mapIndex!==undefined).map(r=>r.mapIndex)).size,512);
 assert.equal(new Set(refs.filter(r=>r.address!==undefined).map(r=>r.address)).size,87);
 assert.deepEqual(groups.find(g=>g.page===256&&g.group===161).ids,[333,334,334,333,332,331,335,335]);
 assert.equal(multiTerrain.length,22);
 assert.deepEqual(multiTerrain.find(x=>x.id===3).backgrounds,[8,10]);
 assert.equal(s.groupFormationIds,174);
});
test('Direct chest IDs bypass the group table, F7 retains both possible caller pages',()=>{
 assert.equal(events.length,40);
 assert.deepEqual(events.find(q=>q.event===71).candidates,[82,338]);
 assert.equal(chests.length,26);
 assert.ok(chests.some(r=>r.index===488&&r.formation===494));
 assert.equal(s.eventCandidateIds,76);
 assert.equal(s.chestFormationIds,19);
 assert.equal(s.candidateIds,253);
 const unresolved=formations.filter(f=>(f.group||f.event||f.chest)&&f.combinations.some(c=>c.issue));
 assert.deepEqual(unresolved.map(f=>f.id),[132,144,145,338]);
 assert.ok(unresolved.every(f=>f.event&&!f.group&&!f.chest));
 assert.equal(s.candidateUnresolvedTuples,9);
 assert.equal(s.candidateProfiles,1238);
});
test('Complete cartesian inventory does not discard unresolved placements or conflate front/back with IDs',()=>{
 assert.equal(formations.length,512);
 assert.equal(s.countTuples,1841);
 assert.equal(s.validTuples,815);
 assert.equal(s.profiles,2*s.validTuples);
 assert.equal(s.unresolvedTuples,1026);
 assert.deepEqual(issues,{'empty-monster-group':24,'positive-count-for-sentinel':976,
  'occupied-slot-outside-layout':20,'slot-assignment-overlap':6});
 assert.equal(s.zeroSeedTuples,0);
 assert.ok(formations.every((f,i)=>f.id===i&&f.combinations.reduce((n,c)=>n+c.seeds,0)===256));
});
test('A02A complete loader and independent FC27 generation agree with shared count-row probes',()=>{
 const c=battleCpu(data);
 for(const seed of [0,1,2,3,126,255])for(const id of [3,82,333,340,494]){
  c.m.fill(0,0,256);c.a=seed;c.p&=254;c.call(0xfc27);
  c.m[0x7ced]=id;c.m[0x7cee]=id>>8;c.call(0xa02a);
  const counts=c.m.subarray(0x7d6f,0x7d73).join();
  const hit=formations[id].combinations.find(p=>p.counts.join()===counts);
  assert.ok(hit&&hit.seeds>0&&!hit.issue);
  c.call(0x9faa);
  assert.equal(c.m[0x7d7b],hit.layout);
 }
});

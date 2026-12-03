import test from 'node:test';import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {sourceWeaponStock,weaponStockSeed,weaponCommandCases} from '../tools/battle-weapon-stock-source.mjs';
import {R} from '../tools/battle-result-source.mjs';
import {sourceCommand} from '../tools/battle-command-source.mjs';
test('arrow quantities decrement once and rebuild only at exhaustion, preserving unrelated records',async()=>{
 const {data}=await input();for(const pair of [[74,79],[79,74],[65,0],[0,65],[65,65]])for(const q of [0,1,2,20,255]){
  const s=weaponStockSeed(data,...pair,q),r=sourceWeaponStock(data,s);let exhausted=false;
  for(const [i,hand]of [[0,67],[1,69]])if(pair[i]===79||pair[i]===65){assert.equal(r[hand+1],(q-1)&255);assert.equal(r[hand],q===1?0:pair[i]);exhausted||=q===1;}
  if(!exhausted){assert.deepEqual(r.subarray(0,64),s.subarray(0,64));assert.deepEqual(r.subarray(128),s.subarray(128));}
  for(const i of [128,129,130,131,132,172,174,175,176,191])assert.equal(r[i],s[i]);
 }
});
test('source checks arrow flags before current shuriken IDs and preserves byte wrap',async()=>{
 const {data}=await input();for(const q of [0,1,2,3]){const s=weaponStockSeed(data,65,0,q);s[177]=4;const r=sourceWeaponStock(data,s);assert.equal(r[68],q===1?0:(q-2)&255);assert.equal(r[67],q===1||q===2?0:65);}
});
test('depleted attacks retain the weapon picture while death and sleep gates spend nothing',async()=>{
 const {data}=await input(),rows=weaponCommandCases(data).filter(r=>r.s[R.actor]===0&&r.loadout[67]===74&&r.loadout[70]===1);
 for(const row of rows){const r=sourceCommand(data,row);assert.equal(r.ok,1);if((row.s[1]&192)||(row.s[2]&192)){assert.deepEqual(r.loadout,row.loadout);continue;}
  assert.equal(r.loadout[69],0);assert.equal(r.loadout[70],0);assert.deepEqual([...r.call.subarray(8,10)],row.s[1]&40?[0,0]:[74,79]);assert.equal(r.s[49]|r.s[50],0);
 }
});

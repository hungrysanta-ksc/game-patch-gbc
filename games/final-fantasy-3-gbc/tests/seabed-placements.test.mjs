import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {pairedCatalog,seabedFloors} from '../tools/encounter-catalog.mjs';
import {originalFormation} from '../tools/battle-placement-source.mjs';
import {deathOwnership} from '../tools/battle-death-resources.mjs';
import {hitFlashAssets} from '../tools/battle-hit-assets.mjs';
import {slashPlan,summonProgram} from '../tools/summon-program.mjs';

test('Seabed A02A count ranges, A247 death coverage and every A738/Odin target',async()=>{
 const {data}=await input(),catalog=pairedCatalog(data);
 const regular=summonProgram(data,16,'paired').body,coast=summonProgram(data,16,'tokkul').body;
 const maps=catalog.maps.filter(m=>m.world===4&&seabedFloors.includes(m.map));
 assert.deepEqual(maps.map(m=>[m.map,m.group,m.background]),[[122,123,13],[224,131,16],[133,135,10]]);
 let views=0,targets=0;
 for(const {group,background:terrain} of maps){
  const {slots}=catalog.groups.find(g=>g.page===256&&g.id===group);
  for(const formation of new Set(slots)){
   const {ranges}=originalFormation(data,formation);
   // A02A chooses each count independently. Keep intermediate sizes
   // and combinations as well as the two extrema and both directions.
   const choices=ranges.reduce((rows,{min,max})=>rows.flatMap(r=>
    Array.from({length:max-min+1},(_,i)=>r.concat(min+i))),[[]]);
   for(const counts of choices)for(const back of [false,true]){
    const ctx=[formation,counts.join(''),+back].join('/');
    // Execute BAA2/BB13/A247, checking that every visible pixel has
    // exactly one source slot and no two projected rows collide.
    const {p,owner,types,base}=deathOwnership(data,{formation,counts,back,terrain});
    const flash=hitFlashAssets(data,p,base);
    assert.ok(base.objects.length<=8&&base.patterns.length<=3584,ctx);
    for(let i=0;i<base.words.length;i++)if(base.words[i]){
     const x=i%448;
     assert.ok(back?x>=28&&x<160:x<132,ctx+' sprite moved off its side');
    }
    const odin=[306,308].includes(formation)?coast:regular;
    for(let slot=0;slot<8;slot++)if(types[slot]!==255){
     assert.ok(owner.includes(128>>slot),ctx+' missing slot '+slot);
     const objects=flash.objects.subarray(slot*64,slot*64+64);
     assert.equal(slashPlan(objects,odin).length,10,ctx);
     targets++;
    }
    views++;
   }
  }
 }
 assert.deepEqual([views,targets],[80,226]);
});

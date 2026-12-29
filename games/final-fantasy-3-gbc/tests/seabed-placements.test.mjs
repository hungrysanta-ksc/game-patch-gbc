import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {pairedCatalog,seabedFloors} from '../tools/encounter-catalog.mjs';
import {stateCpu,segment} from '../tools/state-source.mjs';
import {offset} from '../tools/render-budget-source.mjs';
import {battleCpu,originalFormation} from '../tools/battle-placement-source.mjs';
import {deathOwnership} from '../tools/battle-death-resources.mjs';
import {hitFlashAssets} from '../tools/battle-hit-assets.mjs';
import {slashPlan,summonProgram} from '../tools/summon-program.mjs';

const {data}=await input(),catalog=pairedCatalog(data);
const maps=catalog.maps.filter(m=>m.world===4&&seabedFloors.includes(m.map));
test('Indoor BDB9 keeps distinct BD4D weights on floors that reuse all enemy art',()=>{
 assert.deepEqual(maps.map(m=>m.map).sort((a,b)=>a-b),[122,123,124,125,126,127,128,129,130,131,132,133,134,135,224,225,227,228]);
 const direct=catalog.chests.filter(r=>seabedFloors.includes(r.index-256));
 assert.deepEqual(direct.map(r=>r.formation).sort((a,b)=>a-b),Array.from({length:12},(_,i)=>499+i));
 const battle=battleCpu(data);
 battle.m[0x7ed8]=4;segment(battle,0x9e8e,0x9e98);
 const page=battle.m[0x7cee]<<8;
 assert.equal(page,256);
 const random=offset(63,0xfe00),rollTable=offset(61,0xbd78);
 for(const {map,group,background} of maps){
  const c=stateCpu(data),bg=stateCpu(data),m=c.m;
  bg.banks=[58,57,62,63];c.banks[0]=46;
  m[0x78]=bg.m[0x78]=4;m[0x48]=bg.m[0x48]=map;
  bg.call(0x8538);segment(bg,0xe8aa,0xe8bb);segment(c,0xbdc9,0xbdd2);
  assert.deepEqual([c.a,bg.m[0x6b],bg.m[0xf8]],[group,background,10]);
  const {slots}=catalog.groups.find(g=>g.page===page&&g.id===group);
  m[0xf8]=bg.m[0xf8];
  // Keep the step and formation cursors independent. If both ran
  // in lockstep the threshold would hide the rarer BD78 slots.
  const step=data.subarray(random,random+256).findIndex(n=>n<m[0xf8]);
  assert.ok(step>=0);
  const seen=new Set();
  for(let i=0;i<256;i++){
   m[0xab]=m[0xf6]=m[0x6c]=0;m[0xf5]=(step-1)&255;m[0xf7]=i;
   c.call(0xbdb9);
   const next=(i+1)&255,slot=data[rollTable+(data[random+next]&63)];
   assert.deepEqual([m[0xab],m[0xf7],page|m[0x6a]],[32,next,slots[slot]]);
   assert.equal(catalog.terrainByFormation[slots[slot]],background);
   seen.add(slot);
  }
  assert.equal(seen.size,8);
 }
});

test('Seabed A02A count ranges, A247 death coverage and every A738/Odin target',()=>{
 const regular=summonProgram(data,16,'paired').body,coast=summonProgram(data,16,'tokkul').body;
 const drawn=new Set();
 let views=0,targets=0;
 for(const {group,background:terrain} of maps){
  const {slots}=catalog.groups.find(g=>g.page===256&&g.id===group);
  for(const formation of slots){
   if(drawn.has(formation))continue;
   drawn.add(formation);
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
 assert.deepEqual([drawn.size,views,targets],[15,86,244]);
});

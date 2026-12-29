import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {summitBattles} from '../tools/encounter-catalog.mjs';
import {residentEnemy,storyPlacement} from '../tools/battle-resident-bg.mjs';
import {risingBoss} from '../tools/battle-boss-cells.mjs';
import {statusVideoOracle} from '../tools/battle-status-video.mjs';
import {hitFlashAssets} from '../tools/battle-hit-assets.mjs';

const {data}=await input();
test('Summit B909 and BEA4 preserve every dot across both directions, with A738 and 32 terrain slots',()=>{
 for(const [g,{formation,background:terrain}] of summitBattles(data).entries()){
  const chunks=g?36:28,counts=[1,0,0,0];
  for(const back of [false,true]){
   const p=statusVideoOracle(data,{formation,counts,back,terrain,bossVideo:true});
   const {dx,dy}=storyPlacement(formation,counts,back);
   assert.equal(p.tailSeed[66]&31,g+7);
   p.enemyXOffset=dx;p.enemyYOffsets=[dy,dy];p.initialPpu=p.extra.at(-1).ppu;p.frames=[];
   const bg=residentEnemy(p);
   hitFlashAssets(data,p,bg);
   assert.equal(bg.objects.length,0);
   assert.equal(bg.patterns.length/16,g?138:104);
   const r=risingBoss(data,p,bg);
   assert.deepEqual([r.raw.length,r.index.length,r.hashes.length,r.fallHashes.length],
    [64*chunks,chunks+1,8*chunks,8*chunks]);
   for(let k=0;k<chunks;k++)if(r.index[k+1]!==r.index[k]){
    const at=r.index[k],slot=r.code[at];
    assert.ok(slot>=Math.max(128,bg.patterns.length/16)+32);
    assert.ok(slot+r.code[at+1]<=256);
   }
   assert.notEqual(r.hashes[0],r.hashes.at(-1));
  }
 }
});

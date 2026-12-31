import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {sourceInitialState} from '../tools/state-source.mjs';
import {worldRegion} from '../tools/world-source.mjs';
import {offset} from '../tools/render-budget-source.mjs';
import {originalFormation} from '../tools/battle-placement-source.mjs';
import {partyEntryOracle} from '../tools/battle-party-oam-source.mjs';
import {terrainAssets} from '../tools/battle-terrain.mjs';

const {data}=await input();

test('C19D flooded land reuses the Water Cave bindings in all 72 terrain and placement cases',()=>{
 const state=sourceInitialState(data);
 state[8]=2;state[15]=0;
 const {travel,cells,collision}=worldRegion(data,state);
 const foot=travel[0],terrains=new Set();
 // CC47 and 8F43 include shorelines off the campaign path. A gate
 // owns its second property as a destination, never a backdrop.
 for(const tile of cells){
  const mask=collision[tile*2];
  if((mask&64)&&!(mask&128)&&!(mask&foot[0]))terrains.add(collision[tile*2+1]);
 }
 assert.deepEqual(terrains,new Set([0,2,7]));
 const first=offset(0x2e,0x94f0)+foot[6]*8;
 const formations=new Set([...data.subarray(first,first+8)].map(id=>256+id));
 assert.deepEqual(formations,new Set([279,281,282]));
 const cave=data[offset(0x39,0xbc00)+256+67];
 assert.equal(cave,10);
 // Bank 195 uses a common source formation in encounter-screen-assets.
 // The loader replaces only its 256-byte source and BG palette row 2.
 const outdoor=new Map();
 for(const terrain of terrains){
  const p=partyEntryOracle(data,{formation:60,counts:[2,0,0,0],terrain,back:false});
  assert.equal(p.terrainSource.length,256);
  outdoor.set(terrain,p);
 }
 let compared=0;
 for(const formation of formations){
  const {ranges}=originalFormation(data,formation);
  function visit(counts){
   if(counts.length<ranges.length){
    const {min,max}=ranges[counts.length];
    for(let n=min;n<=max;n++)visit([...counts,n]);
    return;
   }
   for(const back of [false,true]){
    const options={formation,counts,back};
    const base=partyEntryOracle(data,{...options,terrain:cave}),binding=terrainAssets(base,true);
    for(const [terrain,shared] of outdoor){
     const where=[formation,...counts,+back,terrain].join('/');
     const actual=partyEntryOracle(data,{...options,terrain}),target=terrainAssets(actual,true);
     for(const key of ['map','attributes','bindings','luts','spans'])
      assert.ok(binding[key].equals(target[key]),key+' '+where);
     assert.deepEqual(actual.terrainSource,shared.terrainSource,'CHR '+where);
     const palette=Buffer.from(base.bgPalette);
     shared.bgPalette.copy(palette,16,16,24);
     assert.deepEqual(actual.bgPalette,palette,'BG palette '+where);
     compared++;
    }
   }
  }
  visit([]);
 }
 assert.equal(compared,72);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {mixtures,mixedProof,specials,specialProof} from '../tools/mixed-magic.mjs';

test('special evidence requires both waves, a natural reserve, split, copy and self destruction',()=>{
 const mixed=fixture(),seed=mixed.results[0];
 const proof={...mixed,results:Object.entries(specials).map(([k,{id:spell}])=>{
  const id=Number(k);
  return {...seed,id,queued:{id},mixture:{spell,player:{serial:1},monster:{serial:2,hit:64},
   others:id===12?[{spell:78}]:id===26?[{spell:67}]:[],reserve:id===4?2:0,extended:[65,66].includes(spell)}};
 })};
 const split={...mixed,results:[{...seed,mixture:{split:true}}]};
 assert.equal(specialProof(proof,'fixture',mixed,split).attacks.length,16);
 for(const change of [
  p=>p.results[0].mixture.reserve=0,p=>p.results[1]=p.results[0],
  p=>p.results.find(r=>r.id===11).mixture.extended=false,
  p=>p.results.find(r=>r.id===12).mixture.others=[],
  p=>p.results.find(r=>r.id===26).mixture.others=[],
  p=>p.results[0].timerSpreadMs=0.5,p=>p.results[0].stack=0
 ]){
  const bad=structuredClone(proof);change(bad);
  assert.throws(()=>specialProof(bad,'fixture',mixed,split));
 }
 assert.throws(()=>specialProof(proof,'fixture',mixed,{...split,romSha256:'other'}));
});
// Synthetic report shapes only. No ROM or emulator claims in these tests.
function fixture(){
 const results=Object.entries(mixtures).map(([key,{id:spell}])=>{
  const id=Number(key),cancelled=id===51,redirect=id===12?96:id===25?128:0;
  return {id,formation:327,owner:29,exit:'choice',mp:[4,4,4,3,3],window:{selectable:1},
   queued:{id},frames:2,stack:1,sampledLine:10,writes:2,sfx:1,timerSpreadMs:0.4,
   mixture:{spell,cancelled,others:[],player:{serial:1,redirect:id===49?128:0,second:id===49},
    monster:cancelled?undefined:{serial:2,redirect,hit:id===11?0:64,second:!!redirect}}};
 });
 return {verified:true,romSha256:'fixture',results};
}
test('mixed casts require complete, distinct controller observations on one cartridge',()=>{
 const valid=fixture();
 assert.equal(mixedProof(valid,'fixture').reflected,4);
 assert.throws(()=>mixedProof(valid,'other'));
 for(const change of [
  r=>r[0]=r[1],r=>r[0].mixture=undefined,r=>r[0].stack=0,r=>r[0].timerSpreadMs=0.5,
  r=>r[0].sampledLine=11,r=>r[0].mp[1]=3,r=>r[0].sfx=0,r=>r[0].writes=0,
  r=>r.find(x=>x.id===51).mixture.cancelled=false,r=>r.find(x=>x.id===11).mixture.monster.hit=1,
  r=>r.find(x=>x.id===12).mixture.monster.second=false,r=>r.find(x=>x.id===49).mixture.player.redirect=0,
  r=>r.find(x=>x.id===25).mixture.others.push({serial:2})
 ]){
  const bad=fixture();change(bad.results);
  assert.throws(()=>mixedProof(bad,'fixture'));
 }
});

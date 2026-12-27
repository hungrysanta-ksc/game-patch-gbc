import test from 'node:test';import assert from 'node:assert/strict';import {input} from '../tools/source.mjs';import {emptyParty,sourceParty} from '../tools/battle-party-source.mjs';import {originalSelectionView} from '../tools/battle-select-view-source.mjs';import {selectionSequence,selectionStep} from '../tools/battle-party-verifier.mjs';
test('source collector skips dead/stone/jump but stops for automatic actions and reserved item returns',async()=>{const {data}=await input();let s=emptyParty();s[26]=128;s[27]=64;s[32]=1;s[34]=128;s[35]=64;s=sourceParty(data,s,1);assert.equal(s[0],3);assert.equal(s[1],0);s=emptyParty();s[30]=32;assert.equal(sourceParty(data,s,1)[1],2);s=emptyParty();s[50]=5;assert.equal(sourceParty(data,s,1)[1],3);s=emptyParty();s.fill(248,34,38);assert.deepEqual([...sourceParty(data,s,1).subarray(0,2)],[4,1]);});
test('A8B5 queues Thief escape without a target and the HP row requests 0627',async()=>{
 const {data}=await input(),s=emptyParty();
 for(const mask of [0,128]){
  s.set([mask,mask],11);
  assert.deepEqual([...sourceParty(data,s,4,[7]).subarray(10,13)],[7,mask,mask]);
 }
 assert.deepEqual(originalSelectionView(data,{actor:1,queued:[7,255,255,255]}).labels,[{actor:0,id:0x627}]);
});
test('previous actor skips excluded/jumping records and restores saved defense on re-entry',async()=>{const {data}=await input();let s=emptyParty();s[0]=3;s[32]=1;s[35]=128;s[42]=99;s[38]=5;s=sourceParty(data,s,2);assert.equal(s[0],0);s=sourceParty(data,s,1);assert.equal(s[38],99);assert.equal(s[42],0);});
test('four commands, party targeting, mixed defend/run, cancel and unsupported callers use original routines',async()=>{const {data}=await input(),p=JSON.parse(JSON.stringify([false,true].map(back=>{const source=originalSelectionView(data,{back});return {source,env:source.env};})));let s,ready=0,cancel=0;const commands=new Set(),callers=new Set();for(const r of selectionSequence()){const old=s;s=selectionStep(data,p[r.page],s,r);for(const c of s.display)if(c!==255)commands.add(c);if(s.mode===2){if(s.party[1]===1){ready++;assert.equal(s.party[0],4);assert.ok([...s.display].every(c=>[3,4,5,6].includes(c)));}else callers.add(s.dispatch);}if(r.op===9&&r.key===2&&old.party[0]>s.party[0]){cancel++;assert.equal(s.display[s.party[0]],255);}}assert.equal(ready,6);assert.equal(cancel,10);assert.deepEqual([...commands].sort(),[3,4,5,6]);assert.deepEqual([...callers].sort((a,b)=>a-b),[20]);});
test('HP row consumer chooses command strings and preserves unselected maximum HP',async()=>{const {data}=await input();const v=originalSelectionView(data,{actor:3,queued:[4,5,6,255]});assert.deepEqual(v.labels,[{actor:0,id:0x624},{actor:1,id:0x625},{actor:2,id:0x626}]);assert.deepEqual(v.hp[3].value.slice(5),[255,255,131,130]);for(let i=0;i<3;i++)assert.notDeepEqual(v.hp[i].value.slice(5),v.hp[3].value.slice(5));});
test('live row caller keeps the original cleared target bytes and unchanged row until execution',async()=>{
 const {data}=await input();
 for(const back of [0,1]){const source=originalSelectionView(data,{back:!!back}),p=JSON.parse(JSON.stringify({source,env:source.env}));let s=selectionStep(data,p,null,{op:8,page:back});const d=back?64:128,key=k=>{s=selectionStep(data,p,s,{op:9,page:back,key:k});};
  s.party.set([0x5a,0xa5],11);key(d);key(d);assert.equal(s.mode,5);assert.equal(s.rowState[1]&1,0);const pending=Buffer.from(s.rowState);key(3);assert.deepEqual(s.rowState,pending);key(d^192);assert.equal(s.mode,0);assert.equal(s.display[0],255);
  key(d);key(d);key(1);assert.equal(s.party[0],1);assert.deepEqual([...s.party.subarray(10,13)],[3,0,0]);assert.equal(s.display[0],3);assert.equal(s.rowState[1],pending[1]);key(2);assert.equal(s.party[0],0);assert.equal(s.display[0],255);
  const labels=originalSelectionView(data,{back:!!back,actor:2,queued:[2,3,255,255]}).labels;assert.deepEqual(labels,[{actor:0,id:0x622},{actor:1,id:0x623}]);
 }
});

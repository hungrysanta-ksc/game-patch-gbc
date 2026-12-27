import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {sourceInitialState} from '../tools/state-source.mjs';
import {sourceEquip,sourceJobChange,sourceMenuClear} from '../tools/field-jobs-source.mjs';
import {selectionTables} from '../tools/battle-select-source.mjs';
import {livePartyAssets,livePartyOriginal} from '../tools/live-party-source.mjs';
import {jobEntryOriginal,verifyJobEntry} from '../tools/job-entry-source.mjs';

const {data}=await input();
function changed(actor,job){
 const s=sourceInitialState(data,0),c=256+actor*64,e=c+256;
 s[14]=64*actor;s[27]=255;s[33]=31;s[c]=job?0:1;s[c+1]=75;
 s[e+15]=(job>>2)&1; // Alternate rows independently of the leader slot.
 s.fill(0,e,e+7);s.fill(99,c+48,c+64);
 s[e+16+2*job]=42;s[e+17+2*job]=93;
 const to=sourceJobChange(data,s,actor,job);
 assert.equal(to.check,0x70);
 return sourceMenuClear(data,to.state);
}

test('9CE3 reuses the changed party and 9A69 selects all four commands for each of 22 jobs',()=>{
 const table=selectionTables(data).tables.ff3_job_commands;
 for(let job=0;job<22;job++){
  const actor=job%4,state=changed(actor,job),c=256+64*actor;
  const original=jobEntryOriginal(data,state,{formation:36,seed:43});
  // The party-only path stops before enemy setup. The full caller goes
  // through FDF3, all 12 rows, status projection and enemy planning.
  const party=livePartyOriginal(data,state);
  assert.deepEqual(original.records.subarray(0,256),party.records);
  assert.deepEqual(original.state,state);
  assert.deepEqual(original.commands[actor],[...table.subarray(job*4,job*4+4)]);
  const r=original.records.subarray(actor*64);
  assert.equal(r[15],42);
  assert.equal(r[51]&1,(job>>2)&1);
  assert.equal(original.state[14],64*actor);
  assert.equal(original.state[c+17],93);
  for(let i=0;i<8;i++){
   assert.equal(r[7+i],state[c+48+i*2]);
   assert.ok(r[7+i]<=state[c+49+i*2]);
  }
  assert.deepEqual(r.subarray(18,38),state.subarray(c+28,c+48));
 }
});

test('opening audit rejects stale gear, skill, magic, enemy plan, RNG or job graphics',()=>{
 const state=changed(2,1);
 state[192]=43;state[224]=1;
 const worn=sourceEquip(data,state,2,3,0);
 assert.equal(worn.result,1);
 const entry={formation:327,seed:138},ref=jobEntryOriginal(data,worn.state,entry);
 const vram=Buffer.alloc(16384),p=livePartyAssets(data).live_party_patterns;
 for(let i=0;i<4;i++){
  const j=worn.state[256+64*i];
  p.copy(vram,16+224*i,224*j,224*(j+1));
 }
 // Synthetic capture for the audit's failure paths only. Emulator evidence
 // comes from the separate first-encounter battery replay.
 Object.assign(entry,{counts:ref.counts,type:ref.type,party:ref.state});
 const shot={label:'job-open',mode:1,turn:1,canonical:ref.state,records:ref.records,rng:ref.rng,screen:{vram}};
 const verify=changes=>verifyJobEntry(data,worn.state,entry,{...shot,...changes});
 const current=verify({})[2];
 assert.equal(current.gear[3],43);
 assert.equal(current.attack[0],worn.state[384+35]);
 assert.equal(current.defense,worn.state[384+45]);
 assert.equal(current.rank,43);
 const stale=(src,i)=>{const b=Buffer.from(src);b[i]^=1;return b;};
 assert.throws(()=>verify({canonical:stale(ref.state,643)}),/Command field records/);
 for(const i of [128+15,128+7,128+25,256+46]){
  assert.throws(()=>verify({records:stale(ref.records,i)}),/First battle records/);
 }
 assert.throws(()=>verify({rng:stale(ref.rng,1)}),/RNG/);
 assert.throws(()=>verify({screen:{vram:stale(vram,16+224*2)}}),/CHR/);
});

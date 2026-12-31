import {input} from '../tools/source.mjs';
import {sourceSeal,sourceValid} from '../tools/state-source.mjs';
import {prepareBossTest,auditBossRest} from '../tools/boss-preparation.mjs';
import {victoryReference,rewardTables} from '../tools/battle-victory-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {battleDuration,campaignBossTiming} from '../tools/boss-timing.mjs';

function ready(){
 const party=Buffer.alloc(1024);
 for(let i=0;i<4;i++)party.writeUInt16LE(164,268+i*64);
 return party.toString('hex');
}

test('CGB boss budgets use LCD frames at both boundaries',()=>{
 assert.deepEqual([17918,17919,35836,35837,175780].map(n=>battleDuration(n).verdict),
  ['pass','review','review','fail','fail']);
 for(const value of [0,-1,0.5,NaN])assert.throws(()=>battleDuration(value));
});
test('Boss time includes entry and field return, never a neighboring fight or a failed escape',()=>{
 const entry={label:'random',party:ready(),cycles:2,frames:80000,formation:80};
 const end={label:'return',cycles:3,frames:92000,formation:80,result:64};
 const run=(...shots)=>campaignBossTiming({shots},80);
 assert.equal(run({label:'return',cycles:2},entry,end).frames,12000);
 for(const bad of [{result:2},{frames:115837},{formation:81},{cycles:4}]){
  assert.throws(()=>run(entry,{...end,...bad}));
 }
 // An injured member with nonzero HP can still be incapacitated.
 const party=Buffer.from(entry.party,'hex');
 for(const status of [64,128]){
  party[386]=status;
  assert.throws(()=>run({...entry,party:party.toString('hex')},end),/KO or petrified/);
 }
 assert.throws(()=>run(entry,entry,end));
 assert.throws(()=>run(entry));
});

test('Frame accounting rejects gaps without treating single steps as pure input delay',()=>{
 const shots=[{label:'random',party:ready(),cycles:1,formation:81,frames:9},{label:'return',cycles:2,formation:81,frames:19,result:64}];
 const sample=frames=>campaignBossTiming({shots,audio:frames.map(frame=>({frame}))},81);
 const valid=sample([8,9,10,18,19,20]);
 assert.equal(valid.sampledActionFrames,8);
 assert.equal(valid.singleFrames,2);
 assert.throws(()=>sample([9,10,19]));
 assert.throws(()=>sample([9,10,18]));
});

test('Boss setup copies slot 1 and reproduces NES attribute and MP growth for every job',async()=>{
 const {data}=await input(),position=[0,0,56,25];
 const battery=Buffer.alloc(32768,0xa5),raw=Buffer.alloc(1024);
 const {victory_levels:xp}=rewardTables(data);
 for(let job=0;job<22;job++){
  raw[256]=job;
  for(let i=256;i<512;i+=64){
   raw[i+1]=11;raw[i+20]=10;raw[i+14]=100;raw[i+16]=7;
  }
  const state=sourceSeal(data,raw,position);
  state.copy(battery);
  const original=Buffer.from(battery),src={state,battery,position,slot:1};
  const out=prepareBossTest(data,src,13);
  assert.deepEqual(battery,original);
  assert.deepEqual(out.battery.subarray(1024),original.subarray(1024));
  assert.equal(out.path,undefined);
  assert.ok(sourceValid(data,out.state));
  const ref=Buffer.from(state);
  ref.writeUIntLE(xp.readUIntLE(33,3),259,3);
  const expected=victoryReference(data,{state:ref,records:Buffer.alloc(256),ids:[0,1,2,3],
   counts:[1,1,0,0],uses:Buffer.alloc(16),rng:Buffer.alloc(259,127)}).state;
  const s=out.state;
  assert.equal(s[257],12);assert.equal(s[272],7);
  assert.deepEqual(s.subarray(274,284),expected.subarray(274,284));
  for(let j=305;j<320;j+=2){
   assert.equal(s[j],expected[j]);assert.equal(s[j-1],s[j]);
  }
  assert.equal(s.readUInt16LE(268),s.readUInt16LE(270));
  assert.deepEqual(prepareBossTest(data,out,12).state,s);
  assert.throws(()=>prepareBossTest(data,src,100));
 }
});

test('Pre-boss test recovery must be declared, same-frame and limited to HP, MP and ailments',()=>{
 const s=Buffer.from(ready(),'hex');
 for(let k=1;k<4;k++)s[270+64*k]=164;
 s[258]=0x36;s[305]=5;s[270]=207;
 const before={label:'summit',frames:55,state:s.toString('hex'),field:'00'};
 s[258]=0x20;s[304]=5;s[268]=207;
 const after={...before,label:'test-rest',state:s.toString('hex')};
 const run=(t,flags={})=>auditBossRest({inputOnly:false,bossRest:true,...flags,
  storyShots:[before,t,{...t,label:'challenge',frames:80},{...t,label:'challenge',frames:104}]},'summit');
 const [member]=run(after).changes;
 assert.equal(member.hp,43);assert.equal(member.mp[0],5);assert.equal(member.statusCleared,22);
 assert.throws(()=>run(after,{inputOnly:true}));
 assert.throws(()=>run({...after,frames:56}));
 for(const index of [27,40,193,258,272]){
  const changed=Buffer.from(s);changed[index]^=1;
  assert.throws(()=>run({...after,state:changed.toString('hex')}));
 }
});

test('Only an explicit Water altar test can raise a fallen member, never stone or a different map',()=>{
 const run=(raise,status,map=218)=>{
  const f=Buffer.alloc(80),s=Buffer.alloc(1024);
  f[0]=63;f[1]=9;f[23]=2;f[24]=map;
  s[386]=status;s[398]=160;
  const before={label:'altar',frames:10,state:s.toString('hex'),field:f.toString('hex')};
  s[386]=0;s[396]=160;
  const after={...before,label:'test-rest',state:s.toString('hex')};
  return auditBossRest({inputOnly:false,bossRest:true,storyShots:[
   before,after,{...after,label:'challenge',frames:11}
  ]},'altar',undefined,raise);
 };
 assert.equal(run(true,128).changes[2].statusCleared,128);
 assert.throws(()=>run(false,128),/KO/);
 assert.throws(()=>run(true,64),/stone/);
 assert.throws(()=>run(true,128,71),/outside/);
 assert.throws(()=>run(true,160),/mutation/);
});

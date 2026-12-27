import test from 'node:test';
import assert from 'node:assert/strict';
import {jobStatusProof} from '../tools/battle-job-proof.mjs';

function sample(){
 const cases=[['dead-row',2,0],['stone-steal',14,0],['sleep-charge',15,1],
  ['paralysis-terrain',11,1],['confused-terrain',11,0],['toad-jump',8,24],['poison-sleep',8,1],['poison-hit',8,1]];
 return {verified:true,romSha256:'same',results:cases.map(([status,command,effect])=>({
  verified:true,romSha256:'same',controlled:status,formation:36,roundOnly:true,
  actions:[{actor:0,serial:4,status,command,effect,inventoryUnchanged:true,mpUnchanged:true,
   nextActor:status==='toad-jump'?0:1,hp:100,nextHP:status==='dead-row'?0:status==='stone-steal'?100:90,
   mask:255,target:136,hitHP:30,secondSerial:5,secondScript:status==='poison-hit'?0:5,
   secondEffect:status==='poison-hit'?4:1,hitSerial:6,hitTarget:0,returnSerial:8},
   ...[1,2,3].map(actor=>({actor,serial:actor}))],
  frames:20,apuWrites:200,effects:3,timerSpreadMs:0.2,stackMargin:35,sampledObjects:39,sampledLine:9
 }))};
}
test('paired capacity rejects stale or duplicated interruptions, dropped actions and missing next turn',()=>{
 assert.equal(jobStatusProof(sample(),'same').cases,8);
 for(const breakRun of [
  rows=>rows.pop(),rows=>rows[0]=rows[1],rows=>rows[1].romSha256='different',
  rows=>rows[2].actions[0].command=11,rows=>rows[3].actions.pop(),
  rows=>rows[4].actions[0].effect=20,rows=>rows[5].effects=0,
  rows=>rows[6].actions[0].secondScript=0,rows=>rows[6].actions[0].secondSerial=4,
  rows=>rows[7].actions[0].hitTarget=2,rows=>rows[7].actions[0].returnSerial=6,
  rows=>rows[0].actions[0].nextHP=1,rows=>rows[1].actions[0].nextHP=99,
  rows=>rows[4].actions[0].mask=128,rows=>rows[5].actions[0].mpUnchanged=false,
  rows=>rows[5].actions[0].inventoryUnchanged=false,rows=>rows[7].actions[0].hitHP=90,
  rows=>rows[4].sampledLine=11,rows=>rows[0].timerSpreadMs=0.5
 ]){
  const proof=sample();breakRun(proof.results);assert.throws(()=>jobStatusProof(proof,'same'));
 }
});

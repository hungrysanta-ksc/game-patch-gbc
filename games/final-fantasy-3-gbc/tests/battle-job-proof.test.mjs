import test from 'node:test';
import assert from 'node:assert/strict';
import {offset} from '../tools/render-budget-source.mjs';
import {jobStatusProof,jobGrowthProof,jobChangeProof,jobEntryProof} from '../tools/battle-job-proof.mjs';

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

function growthSample(){
 const rom=Buffer.alloc(524304);
 rom[offset(0x39,0xbb1a)+4]=0x55; // four points in each column
 const results=['terrain','row-charge','jump','steal','bag'].map(id=>{
  const uses=[1,0,0,0,0,2,0,0,1,0,0,0,1,0,0,0];
  const growth={id,fullState:true,resumed:true,turns:2,uses,eligible:[true,true,false,true],
   before:[[1,0],[9,99],[12,99],[99,99]],after:[[1,4],[10,0],[12,99],[99,0]],
   skills:[1],notices:4,noticePixels:92160,resumeFrames:100,resumeEffects:1,resumeApuWrites:50,
   resumeStack:123,resumeSpreadMs:0.31};
  const actions=[0,1,2,3].map(actor=>({actor,job:0,serial:actor+1,command:4,slot:0}));
  if(id==='terrain')Object.assign(actions[1],{command:11,terrainSpell:80});
  if(id==='row-charge'){
   Object.assign(actions[0],{command:3,slot:5,steps:8});
   Object.assign(actions[1],{command:15,slot:1});
  }
  if(id==='jump')Object.assign(actions[0],{command:8,landing:5});
  if(id==='bag'){
   growth.before[1]=[98,99];growth.after[1]=[99,0];
   growth.before[2]=[98,99];growth.after[2]=[98,99];
   Object.assign(actions[1],{command:14,stolen:0});
  }
  if(id==='steal'||id==='bag'){
   growth.stolen=id==='bag'?166:0;
   Object.assign(actions[2],{command:14,stolen:growth.stolen});
  }
  return {...sample().results[0],controlled:undefined,roundOnly:false,editedSlot:true,actions,growth};
 });
 const flight=[0,1].map(pass=>({pass,world:0,romSha256:'same',frames:40,effects:2,apuWrites:222,timerSpreadMs:0.28,
  encounters:[35,35,36],escapes:[0,1].map(()=>({formation:35,frames:48}))}));
 return [{verified:true,romSha256:'same',results},'same',rom,flight];
}
test('paired growth rejects stale, incomplete, duplicate and miscalculated victories or escapes',()=>{
 const result=jobGrowthProof(...growthSample());
 assert.equal(result.cases,5);assert.equal(result.frames,600);assert.equal(result.escapes,2);
 assert.equal(result.maxSpread,0.31);assert.equal(result.minStack,35);
 for(const damage of [
  rows=>rows.pop(),rows=>rows[1]=rows[0],rows=>rows[2].romSha256='stale',
  rows=>rows[0].growth.after[3][1]=99,rows=>rows[0].growth.eligible[2]=true,
  rows=>rows[1].growth.uses[5]=1,rows=>rows[1].actions[0].slot=1,rows=>rows[2].actions[0].landing=0,
  rows=>rows[3].growth.stolen=166,rows=>rows[4].actions[2].stolen=0,rows=>rows[4].growth.skills=[],rows=>rows[4].actions[1].stolen=166,
  rows=>rows[2].growth.resumed=false,rows=>rows[1].growth.noticePixels--,rows=>rows[1].growth.fullState=false,
  rows=>rows[0].growth.resumeEffects=0,rows=>rows[0].growth.resumeSpreadMs=0.5,
  (_,flight)=>flight[0].escapes.pop(),(_,flight)=>flight[1].romSha256='stale'
 ]){
  const args=growthSample();damage(args[0].results,args[3]);assert.throws(()=>jobGrowthProof(...args));
 }
});

test('paired job switches use post-battle progress, destination discounts and both battery generations',async()=>{
 const {input}=await import('../tools/source.mjs'),{data}=await input();
 function setup(){
  const growth={},results=[];
  for(const [id,actor,old,target,cost,back,before,other] of [
   ['terrain',2,1,4,15,0,[27,0],[2,52]],
   ['row-charge',2,1,4,15,0,[26,48],[2,52]],
   ['row-charge',3,3,2,16,1,[16,0],[1,0]]]){
   const run=growth[id]??=growthSample()[0].results[0];
   run.actions[actor].job=old;
   Object.assign(run.growth,{id,eligible:[true,true,true,true]});
   run.growth.after[actor]=before;
   const visits=[15,11,0].map((screens,pass)=>({pass,cost:[cost,back][pass],
    frames:100,stack:110,apuWrites:80,effects:3,spread:0.3,fields:pass===2?1:2,
    screens,pixels:screens*160*144,periods:pass===2?[]:[16,15]}));
   results.push({id,actor,old,target,weapon:43,cp:[165,165-cost,165-cost-back],skills:[before,other,[...before]],visits});
  }
  return [{verified:true,romSha256:'same',results},'same',data,growth];
 }
 const summary=jobChangeProof(...setup());
 assert.deepEqual([summary.cases,summary.boots,summary.screens,summary.fields],[3,9,78,15]);
 for(const damage of [
  q=>q.pop(),q=>q[2]=q[1],q=>q[0].weapon=0,q=>q[1].skills[2][1]=0,q=>q[2].cp[2]++,
  q=>q[0].visits[1].periods=[15,15],q=>q[0].visits[0].screens--,q=>q[0].visits.pop(),
  q=>q[2].visits[1].cost=0,q=>q[1].visits[2].effects=0,(_,g)=>g.terrain.romSha256='stale',
  (_,g)=>g['row-charge'].growth.after[3]=[15,99]
 ]){
  const args=setup();damage(args[0].results,args[3]);assert.throws(()=>jobChangeProof(...args));
 }
});

test('first battles reject stale commands, wrong CP, incomplete equipment, missing refusals and skipped actions',async()=>{
 const {input}=await import('../tools/source.mjs'),{data}=await input();
 const {jobChangeRules}=await import('../tools/job-change-planner.mjs');
 const {prices}=jobChangeRules(data),base=offset(0x34,0x9b21);
 const rows=[
  ['red',[5,21],[5,4,'mp']],['white',[3,4,'job']],
  ['steal',[8,14],[9,12],[9,13]],['terrain',[10,11],[13,15]],
  ['jump',[11,8],[16,17]],['sing',[16,16],[16,18]]
 ].map(([id,...picks],n)=>{
  const actors=[],actions=[],changes=[];
  for(let actor=0;actor<4;actor++){
   const [job,command,refused]=picks[actor]??[0,4];
   const commands=[...data.subarray(base+4*job,base+4*job+4)];
   actors.push({actor,job,commands,gear:[0,0,0,0,0],rank:2,progress:50,attack:[10,10],defense:7});
   if(actor<picks.length)changes.push({actor,from:0,to:job,cost:Math.max(0,prices[0][job]-1),rank:2});
   const effect=({11:20,12:24,13:24,14:24,16:24,21:20})[command]??command;
   actions.push({actor,command,slot:commands.indexOf(command),effect,serial:actor+1+(n===3?5:0),refused,
    ...(command===11?{terrainMap:181,terrainSpell:82}:{}),
    ...(command===21?{spell:35,mp:[3,2],queue:{actor,id:35,pixels:592}}:{})});
  }
  if(id==='white')changes.unshift({actor:0,from:3,to:0,cost:prices[3][0],rank:1});
  return {...sample().results[0],controlled:undefined,id,formation:n<2?35:327,type:n===3?136:0,forced:n===3?5:0,windows:4,pixels:8512,actors,actions,changes,
   books:Array.from({length:n===0?2:n===1?1:0},()=>({pixels:6080}))};
 });
 const verify=results=>jobEntryProof({verified:true,romSha256:'same',results},'same',data);
 const {cases,windows,pixels}=verify(rows);
 assert.deepEqual([cases,windows,pixels],[6,24,51072]);
 for(const damage of [
  r=>r.pop(),r=>r[0]=r[1],r=>r[0].romSha256='old',r=>r[1].formation=327,
  r=>r[3].forced=0,r=>r[3].actions[0].terrainSpell=80,r=>r[3].actions[0].serial=3,
  r=>r[0].books.pop(),r=>r[0].actions[0].queue.id=55,
  r=>r[2].changes.pop(),r=>r[1].changes=[],r=>r[3].changes[0].cost++,r=>r[1].changes[1].from=1,
  r=>r[0].actors[0].rank++,r=>r[4].actors[0].gear.pop(),r=>r[0].actors[1].commands[3]=0,
  r=>r[5].actors[0].gear[4]=70,r=>r[2].actions[0].slot++,r=>r[3].actions[1].effect=0,
  r=>r[1].actions[0].refused='mp',r=>r[0].actions[0].mp[1]++,r=>r[0].actions[1].refused=null,
  r=>r[4].actions[0].serial=2,r=>r[2].pixels--,r=>r[1].sampledLine=11,r=>r[3].effects=0
 ]){
  const copy=structuredClone(rows);damage(copy);assert.throws(()=>verify(copy),String(damage));
 }
});

import {offset} from './render-budget-source.mjs';
import {check} from './source.mjs';

// Ailments, scripts, job poses, jump, dispatch, hits, reservation, live commands, exit and growth.
// Count each local code area independently of unoccupied ROM banks.
export const jobBanks=[16,45,46,49,56,63,118,120,125,182];

function validRun(q,sha){
 return q.verified&&q.romSha256===sha&&[36,327].includes(q.formation)&&
  q.actions?.length===4&&q.actions.every((a,i)=>a.actor===i&&a.serial>0)&&
  q.frames>0&&q.effects>0&&q.apuWrites>0&&q.stackMargin>0&&
  q.timerSpreadMs>=0&&q.timerSpreadMs<0.5&&q.sampledLine>0&&q.sampledLine<=10&&
  q.sampledObjects>0&&q.sampledObjects<=40;
}

// Only count the independent job encounters on this exact linked image.
// Display sweeps, assisted replacement probes and replays are separate.
export function jobProof(proof,sha){
 check(proof.verified&&proof.romSha256===sha&&proof.results?.length===9,'Missing or stale job battle evidence');
 const all=proof.results;
 for(const q of all){
  check(!q.controlled&&!q.growth&&validRun(q,sha),'Incomplete job battle run');
 }
 const actions=all.flatMap(q=>q.actions);
 check(all.some(q=>q.formation===36&&!q.editedSlot&&!q.roundOnly&&q.actions[0].steps===8)&&
  all.some(q=>q.formation===327&&!q.editedSlot&&q.actions.every(a=>a.steps===8))&&
  all.some(q=>q.formation===36&&!q.roundOnly&&q.actions.some(a=>a.terrainSpell===80))&&
  all.some(q=>q.formation===327&&q.actions.some(a=>a.terrainSpell===82)),'Row persistence or terrain dispatch');
 check([2,3,8,11,12,13,14,15,16,17,18].every(cmd=>actions.some(a=>a.command===cmd))&&
  actions.some(a=>a.command===8&&a.landing>a.serial)&&
  [16,24].every(effect=>actions.some(a=>a.command===16&&a.effect===effect))&&
  [true,false].every(ok=>actions.some(a=>a.command===14&&!!a.stolen===ok)),'Incomplete job branches');
 return metrics(all);
}

// Controlled results must never stand in for unmodified battle outcomes.
export function jobStatusProof(proof,sha){
 const expected=new Map([
  ['dead-row',[null,0]],['stone-steal',[14,0]],['sleep-charge',[15,1]],
  ['paralysis-terrain',[11,1]],['confused-terrain',[11,0]],
  ['toad-jump',[8,24]],['poison-sleep',[8,1]],['poison-hit',[8,1]]
 ]);
 check(proof.verified&&proof.romSha256===sha&&proof.results?.length===expected.size,'Missing or stale job status evidence');
 for(const q of proof.results){
  const pair=expected.get(q.controlled);
  check(pair&&!q.growth&&q.formation===36&&q.roundOnly&&validRun(q,sha),'Duplicate or incomplete job status run');
  const a=q.actions[0];
  check(a.status===q.controlled&&a.effect===pair[1]&&
   (pair[0]===null?[2,3].includes(a.command):a.command===pair[0]),'Incorrect interrupted command');
  check(a.mpUnchanged&&a.inventoryUnchanged&&a.nextActor===(a.status==='toad-jump'?0:1),
   'Missing cancellation, cost or selection evidence');
  if(a.status==='confused-terrain')check(a.mask===255&&a.target===136,'Lost cancelled group mask');
  if(a.status==='dead-row')check(a.nextHP===0,'Dead actor regained HP');
  if(a.status==='stone-steal')check(a.nextHP===a.hp&&a.hp>0,'Petrified actor lost HP');
  if(a.status.startsWith('poison-'))check(a.hp>a.nextHP&&a.nextHP>0,'Missing poison damage');
  if(a.status==='poison-sleep')check(a.secondSerial===a.serial+1&&a.secondScript===5&&
   a.secondEffect===1&&a.returnSerial>a.secondSerial,'Missing inherited poison script');
  if(a.status==='poison-hit')check(a.secondSerial===a.serial+1&&a.secondScript===0&&a.secondEffect===4&&
   a.hitSerial>a.secondSerial&&a.hitTarget===0&&a.hitHP<a.nextHP&&a.returnSerial>a.hitSerial,'Missing attack on sleeping target');
  expected.delete(q.controlled);
 }
 return metrics(proof.results);
}

// Recompute job progress from the source ROM rather than trusting a
// previous run's labels. $8271 can count two uses in a column per turn.
export function jobGrowthProof(proof,sha,rom,flight){
 const expected=new Set(['terrain','row-charge','jump','steal','bag']);
 const rows=proof.results,details=[];
 check(proof.verified&&proof.romSha256===sha&&rows?.length===expected.size,'Missing or stale growth evidence');
 for(const q of rows){
  const g=q.growth,a=q.actions;
  check(g&&expected.delete(g.id)&&q.editedSlot&&!q.controlled&&!q.roundOnly&&q.formation===36&&validRun(q,sha),'Duplicate or invalid growth battle');
  check(g.fullState&&g.resumed&&g.resumeFrames>0&&g.resumeEffects>0&&g.resumeApuWrites>0&&
   g.resumeStack>0&&g.resumeSpreadMs>=0&&g.resumeSpreadMs<0.5,'Incomplete battery or audio checks');
  check(Number.isInteger(g.turns)&&g.turns>0&&g.uses?.length===16&&
   g.uses.every(n=>Number.isInteger(n)&&n>=0&&n<=Math.min(255,2*g.turns))&&
   g.before?.length===4&&g.after?.length===4&&g.eligible?.length===4,'Incomplete party counters');
  const notices=[];
  for(let i=0;i<4;i++){
   const [level,jp]=g.before[i],job=a[i].job;
   check(Number.isInteger(job)&&job>=0&&job<22&&typeof g.eligible[i]==='boolean'&&
    Number.isInteger(level)&&level>=1&&level<=99&&Number.isInteger(jp)&&jp>=0&&jp<100,'Invalid job state');
   const weight=rom[offset(0x39,0xbb1a)+5*job+4];
   let total=jp;
   if(g.eligible[i])for(let k=0;k<4;k++)total+=4*g.uses[i*4+k]*((weight>>(6-2*k))&3);
   const up=total>=100&&level<99;
   if(up)notices.push(i);
   check(g.after[i][0]===level+Number(up)&&g.after[i][1]===(total>=100?0:total),'Incorrect skill settlement');
  }
  check(notices.length&&JSON.stringify(g.skills)===JSON.stringify(notices)&&
   g.notices>=notices.length&&g.noticePixels===g.notices*160*144,'Incomplete skill notices');
  if(g.id==='terrain')check(a[1].command===11&&a[1].terrainSpell===80&&g.before[3][0]===99&&g.after[3][1]===0,'Terrain and cap');
  if(g.id==='row-charge')check(a[0].slot===5&&a[0].steps===8&&a[1].command===15&&a[1].slot===1&&g.uses[5]===2,'Overlapping row counters');
  if(g.id==='jump')check(a[0].command===8&&a[0].landing>a[0].serial&&g.turns>=2,'Lost auto landing');
  if(g.id==='steal'||g.id==='bag')check((g.id==='bag'?g.stolen>0:g.stolen===0)&&
   a.some(t=>t.command===14&&t.stolen===g.stolen),'Missing theft outcome');
  if(g.id==='bag')check(!g.eligible[2]&&g.eligible[1]&&a[2].stolen===g.stolen&&a[1].stolen===0&&
   g.before[2][0]===98&&g.before[2][1]===99&&g.after[1][0]===99&&notices.includes(1),'Lost KO after theft');
  details.push({id:g.id,turns:g.turns,before:g.before,after:g.after,skills:g.skills,notices:g.notices,stolen:g.stolen});
 }
 check(flight?.length===2&&flight.every((q,i)=>q.romSha256===sha&&q.pass===i&&q.world===0&&
  q.frames>0&&q.effects>0&&q.apuWrites>0&&q.timerSpreadMs>=0&&q.timerSpreadMs<0.5)&&
  flight[0].encounters?.join()==='35,35,36'&&flight[0].escapes?.length===2&&
  flight[0].escapes.every(q=>q.formation===35&&q.frames===48),'Missing paired escape and return');
 const runs=rows.map(q=>{
  const g=q.growth;
  return {...q,frames:q.frames+g.resumeFrames,apuWrites:q.apuWrites+g.resumeApuWrites,effects:q.effects+g.resumeEffects,
   timerSpreadMs:Math.max(q.timerSpreadMs,g.resumeSpreadMs),stackMargin:Math.min(q.stackMargin,g.resumeStack)};
 });
 return {...metrics(runs),details,escapes:flight[0].escapes.length};
}
function metrics(all){
 const sum=key=>all.reduce((n,q)=>n+q[key],0),max=key=>Math.max(...all.map(q=>q[key]));
 return {cases:all.length,edited:all.filter(q=>q.editedSlot).length,frames:sum('frames'),apuWrites:sum('apuWrites'),
  effects:sum('effects'),maxSpread:max('timerSpreadMs'),minStack:Math.min(...all.map(q=>q.stackMargin)),
  sampledObjects:max('sampledObjects'),sampledLine:max('sampledLine')};
}

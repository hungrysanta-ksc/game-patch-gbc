import {check} from './source.mjs';

// Ailments, scripts, job poses, jump, dispatch, hits and live commands.
// Count each local code area independently of unoccupied ROM banks.
export const jobBanks=[16,45,46,49,56,63,120];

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
  check(!q.controlled&&validRun(q,sha),'Incomplete job battle run');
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
  check(pair&&q.formation===36&&q.roundOnly&&validRun(q,sha),'Duplicate or incomplete job status run');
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
function metrics(all){
 const sum=key=>all.reduce((n,q)=>n+q[key],0),max=key=>Math.max(...all.map(q=>q[key]));
 return {cases:all.length,edited:all.filter(q=>q.editedSlot).length,frames:sum('frames'),apuWrites:sum('apuWrites'),
  effects:sum('effects'),maxSpread:max('timerSpreadMs'),minStack:Math.min(...all.map(q=>q.stackMargin)),
  sampledObjects:max('sampledObjects'),sampledLine:max('sampledLine')};
}

import {check} from './source.mjs';

// Only count the independent job encounters on this exact linked image.
// Display sweeps, assisted replacement probes and replays are separate.
export function jobProof(proof,sha){
 check(proof.verified&&proof.romSha256===sha&&proof.results?.length===9,'Missing or stale job battle evidence');
 const all=proof.results;
 for(const q of all){
  check(q.verified&&q.romSha256===sha&&[36,327].includes(q.formation)&&
   q.actions?.length===4&&q.actions.every((a,i)=>a.actor===i&&a.serial>0)&&
   q.frames>0&&q.effects>0&&q.apuWrites>0&&q.stackMargin>0&&
   q.timerSpreadMs>=0&&q.timerSpreadMs<0.5&&q.sampledLine>0&&q.sampledLine<=10&&
   q.sampledObjects>0&&q.sampledObjects<=40,'Incomplete job battle run');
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
 const sum=key=>all.reduce((n,q)=>n+q[key],0),max=key=>Math.max(...all.map(q=>q[key]));
 return {cases:all.length,edited:all.filter(q=>q.editedSlot).length,frames:sum('frames'),apuWrites:sum('apuWrites'),
  effects:sum('effects'),maxSpread:max('timerSpreadMs'),minStack:Math.min(...all.map(q=>q.stackMargin)),
  sampledObjects:max('sampledObjects'),sampledLine:max('sampledLine')};
}

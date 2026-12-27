import {liveStatusMagic} from './live-command-assets.mjs';
import {sourceSpellEligibility} from './battle-item-use-source.mjs';
import {offset} from './render-budget-source.mjs';
import {jobChangeRules,jobPlanner} from './job-change-planner.mjs';
import {check} from './source.mjs';

// Ailments, scripts, job poses, jump, dispatch, hits, reservation, live commands, exit and growth.
// Count each local code area independently of unoccupied ROM banks.
export const jobBanks=[13,16,42,43,45,46,49,56,63,74,76,117,118,120,125,182];


// Assertions apply to an actual controller capture. Synthetic status
// fixtures and ROM-only checks do not count as completed live actions.
export function ordinaryProof(proof,sha,rom){
 const expected=new Set([...liveStatusMagic(rom)].flatMap((v,i)=>v===2?[i]:[])),rows=proof.results;
 check(proof.verified&&proof.romSha256===sha&&expected.size===29&&rows?.length===29,'Stale ordinary spell evidence');
 for(const r of rows){
  const group=[2,7,22].includes(r.id),form=r.id===46||r.id===47;
  check(!r.mixture&&expected.delete(r.id)&&sourceSpellEligibility(rom,r.id,r.job)&&r.level===8-Math.floor(r.id/7)&&
   r.mode===(group?9:6)&&r.formation===327&&r.owner===29&&r.mp.join()==='4,4,4,3,3'&&r.mask>0&&
   (!group||r.flags===192)&&(!form||r.hit&&r.post===35)&&(r.id!==8||r.post===34)&&
   (r.exit==='choice'||r.exit==='field')&&r.window.selectable===1&&r.window.pixels===6080&&
   r.queued.id===r.id&&r.queued.pixels===592&&r.frames>0&&r.stack>0&&r.sampledLine>0&&r.sampledLine<=10&&
   r.writes>0&&r.sfx>0&&r.timerSpreadMs>=0&&r.timerSpreadMs<0.5,'Invalid ordinary spell evidence '+r.id);
 }
 const jobs=[...new Set(rows.map(r=>r.job))].sort((a,b)=>a-b);
 check(jobs.join()==='3,4,5,6,14,17,18,20','Missing casting job');
 const total=k=>rows.reduce((s,r)=>s+r[k],0);
 const opponents=rows.flatMap(r=>r.opponents??[]);
 check(opponents.every(x=>x.serial>0&&x.spell>=0&&x.spell<56&&x.spell%7!==6),'Invalid AI spell record');
 return {count:rows.length,jobs,...(opponents.length?{opponents:opponents.length}:{}),frames:total('frames'),apuWrites:total('writes'),effects:total('sfx'),
  groups:rows.filter(r=>r.mode===9).length,returns:rows.filter(r=>r.exit==='field').length,
  pixels:rows.reduce((s,r)=>s+r.queued.pixels+r.window.pixels,0),
  maxSpreadMs:Math.max(...rows.map(r=>r.timerSpreadMs)),stackMargin:Math.min(...rows.map(r=>r.stack)),
  sampledLine:Math.max(...rows.map(r=>r.sampledLine))};
}

function validRun(q,sha,formationOK=[36,327].includes(q.formation)){
 return q.verified&&q.romSha256===sha&&formationOK&&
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

// A verified victory is the only input to these visits. Re-evaluate
// both prices in the maker using the pre-switch job's *active* rank.
export function jobChangeProof(proof,sha,rom,growth){
 const keys=new Set(['terrain/2','row-charge/2','row-charge/3']);
 check(proof.verified&&proof.romSha256===sha&&proof.results?.length===keys.size,'Stale job switch report');
 const rules=jobChangeRules(rom),planner=jobPlanner(rules),visits=[];
 for(const q of proof.results){
  const {actor,old,target,weapon,skills,cp}=q,run=growth[q.id],g=run?.growth;
  check(keys.delete(q.id+'/'+actor)&&validRun(run,sha)&&g?.id===q.id&&g.fullState&&g.resumed&&g.eligible[actor]&&
   run.actions[actor].job===old&&g.after[actor].join()===skills[0].join()&&skills[2].join()===skills[0].join(),
   'Missing actual victory or restored job');
  check(old!==target&&weapon>0&&q.visits?.length===3&&cp.length===3&&skills.length===3,'Missing weapon or save cycle');
  const ranks=Array(22);ranks[old]=skills[0];ranks[target]=skills[1];
  // Full level and unlock eligibility isolate the price from other gates.
  const {out,back}=planner.plan({job:old,level:99,bits:31,cp:cp[0],gear:[],status:0,skills:ranks},target);
  check(out.reason==='ok'&&back?.reason==='ok'&&out.remaining===cp[1]&&back.remaining===cp[2]&&
   q.visits[0].cost===out.cost&&q.visits[1].cost===back.cost,'Incorrect switch or return cost');
  for(const [i,v] of q.visits.entries()){
   check(v.pass===i&&v.frames>0&&v.stack>0&&v.apuWrites>0&&v.effects>0&&v.spread>=0&&v.spread<0.5&&
    v.fields===(i<2?2:1)&&v.screens===[15,11,0][i]&&v.pixels===v.screens*160*144,'Incomplete job change boot or menu');
   check(v.periods?.length===(i<2?2:0)&&v.periods.every(n=>Math.abs(n-16)<=1)&&
    (i===2||Math.abs(v.periods[0]+v.periods[1]-32)<=1),'Missing change pose cycle');
   visits.push(v);
  }
 }
 check(proof.results.some(q=>q.skills[0][1]>0)&&[true,false].every(free=>proof.results.some(q=>(q.visits[1].cost===0)===free)),
  'Need partial progress and both free and paid returns');
 const sum=k=>visits.reduce((n,v)=>n+v[k],0);
 return {cases:proof.results.length,boots:visits.length,frames:sum('frames'),apuWrites:sum('apuWrites'),effects:sum('effects'),
  screens:sum('screens'),fields:sum('fields'),minStack:Math.min(...visits.map(v=>v.stack)),maxSpread:Math.max(...visits.map(v=>v.spread)),
  details:proof.results.map(({id,actor,old,target,skills,cp})=>({id,actor,old,target,skills,cp}))};
}
// Replay 9A69's four command IDs and AD85's discount from the same source
// ROM. No battle takes place between the changes on one approach to a fight.
export function jobEntryProof(proof,sha,rom){
 const ids=new Set(['red','white','steal','terrain','jump','sing']),seen=new Set(),details=[];
 const range=(v,n)=>Number.isInteger(v)&&v>=0&&v<n;
 const bytes=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(x=>range(x,256));
 check(proof.verified&&proof.romSha256===sha&&proof.results?.length===ids.size,'Missing first encounter evidence');
 const {prices}=jobChangeRules(rom),base=offset(0x34,0x9b21);
 for(const q of proof.results){
  const {id,formation,type,forced,actors,changes,actions}=q;
  const region=range(formation,512)&&((formation<256)===(id==='red'||id==='white'));
  check(ids.delete(id)&&!q.boss&&!q.controlled&&validRun(q,sha,region)&&
   q.windows===4&&q.pixels===4*56*38&&actors?.length===4&&changes?.length>0&&
   new Set(actions.map(a=>a.serial)).size===4,'Incomplete first battle or menu evidence');
  check(q.books?.length===(id==='red'?2:id==='white'?1:0)&&q.books.every(b=>b.pixels===160*38),
   'Missing learned spell window');
  check([0,128,136].includes(type)&&Number.isInteger(forced)&&
   ((type&128)?forced>0&&forced<=12:forced===0)&&actions.every(a=>a.serial>forced),
   'Unexpected manual action before the enemy round');
  const last=[];
  for(const c of changes){
   const prev=last[c.actor];
   check(range(c.actor,4)&&range(c.from,22)&&range(c.to,22)&&c.from!==c.to&&(!prev||prev.to===c.from)&&
    range(c.rank,100)&&c.rank>0&&c.cost===Math.max(0,prices[c.from][c.to]-c.rank+1),'Incorrect first battle job change');
   last[c.actor]=c;
  }
  for(const [i,p] of actors.entries()){
   const {job,commands,rank,progress,gear,attack,defense}=p,a=actions[i],cmd=a.command;
   check(p.actor===i&&range(job,22)&&range(rank,100)&&rank>0&&range(progress,100)&&
    (!last[i]||(job===last[i].to&&rank===last[i].rank))&&bytes(gear,5)&&bytes(attack,2)&&range(defense,256),
    'Incorrect first battle party');
   check(bytes(commands,4)&&commands.every((n,j)=>n===rom[base+4*job+j])&&
    range(a.slot,4)&&commands[a.slot]===cmd&&Number.isInteger(a.serial),'Stale job command slot');
   const effect=cmd===11||cmd===21?20:[12,13,14,16].includes(cmd)?24:cmd;
   check(a.effect===effect,'First battle action not executed');
   if(cmd>=8||a.refused!=null)check(last[i],'Tested action requires an actual job change');
   if(cmd===11)check(a.terrainMap===181&&a.terrainSpell===82,'Wrong suspended map or terrain attack');
   if(cmd===16)check(gear.slice(3).every(w=>w<70||w>73),'Expected Sing without harp');
   if(cmd===21)check(a.spell===35&&a.queue?.id===a.spell&&a.queue.actor===i&&a.queue.pixels===74*8&&bytes(a.mp,2)&&a.mp[0]===a.mp[1]+1,'Missing learned spell or MP debit');
   if(a.refused!=null){
    check(cmd===4&&commands.includes(21)&&['job','mp'].includes(a.refused),'Invalid spell fallback');
    seen.add(a.refused);
   }
   seen.add(cmd);
  }
  details.push({id,formation,type,forced,changes,actors,actions});
 }
 check([8,11,12,13,14,15,16,17,18,21,'job','mp'].every(c=>seen.has(c)),'Incomplete first battle command coverage');
 return {...metrics(proof.results),windows:details.length*4,pixels:details.length*4*56*38,details};
}

function metrics(all){
 const sum=key=>all.reduce((n,q)=>n+q[key],0),max=key=>Math.max(...all.map(q=>q[key]));
 return {cases:all.length,edited:all.filter(q=>q.editedSlot).length,frames:sum('frames'),apuWrites:sum('apuWrites'),
  effects:sum('effects'),maxSpread:max('timerSpreadMs'),minStack:Math.min(...all.map(q=>q.stackMargin)),
  sampledObjects:max('sampledObjects'),sampledLine:max('sampledLine')};
}

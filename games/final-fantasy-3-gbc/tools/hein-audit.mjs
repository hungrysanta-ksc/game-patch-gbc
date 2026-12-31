import {check} from './source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {stateCpu} from './state-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {storyTrace,scriptState} from './story-field-audit.mjs';
import {storySites,worldExit} from './story-field-source.mjs';
import {fieldOriginal} from './exploration-source.mjs';
import {originalTreasure} from './treasure-source.mjs';
import {sourceFieldCast} from './field-jobs-source.mjs';
import {rewardTables} from './battle-victory-source.mjs';
import {springParty} from './tozus-audit.mjs';
import {lodge} from './vikings-audit.mjs';
import {denseSchedule} from './battle-dense-oam-audit.mjs';
import {auditWalkingParty} from './campaign-resume.mjs';

const buf=s=>Buffer.from(s,'hex');
const status=[258,322,386,450];
const quantity=(s,id)=>s.subarray(192,224).reduce((n,v,i)=>n+(v===id?s[224+i]:0),0);

// C911 calls 9274 before dispatching a size-dependent gate. 9319 reads
// the condition list from a different directory for characters and steps.
function select(data,state,id,event,npc=false){
 const c=stateCpu(data),m=c.m;
 c.banks=[60,61,62,63];
 const address=0x50010+data.readUInt16LE((npc?0x58210:0x58890)+2*id);
 m.set(data.subarray(address,address+64),0x7b00);m.set(state,0x6000);
 if(!npc&&id===44)c.call(0x9274);
 c.call(0x9319);
 check(m[0x6c]===event,'Hein journey selector 9319 '+id+' -> '+event);
 return Buffer.from(m.subarray(0x6000,0x6400));
}

// Both the original post-crystal fixture and the live slot take this
// route. Only the latter includes the extra walk and save boundaries.
export function auditHeinCampaign(data,q,log,profiles,sound,{previous=null}={}){
 const campaign=!previous;
 const shot=label=>{
  const s=q.storyShots.find(t=>t.label===label);
  check(s,'Missing Hein capture '+label);return s;
 };
 const state=l=>buf(shot(l).state),f=l=>buf(shot(l).field);
 const worldAt=(l,x,y)=>shot(l).world&&[x,y].every((v,i)=>((shot(l).origin[i]+f(l)[i]+7)&255)===v);
 const xy=l=>[...f(l).subarray(0,2)].map(v=>(v+7)&63);
 const visible=(l,id)=>!!(state(l)[128+(id>>3)]&(1<<(id&7)));
 const flag=(l,n)=>!!(state(l)[32+(n>>3)]&(1<<(n&7)));
 const labels=['fire-exit','dwarves','keeper','opened','passage','alive','cache','treasure','supplied','ship','tokkul',
  'capture-done','hole-done','tiny','escape-done','human','corridor','rooms','upper','ramp','approach','released'];
 check(labels.map(l=>f(l)[24]).join()==='255,85,86,86,91,91,91,91,87,255,55,135,135,135,136,136,137,141,138,142,139,255'&&
  labels.every((l,i)=>!i||shot(l).frames>shot(labels[i-1]).frames),'Dwarf vault, Tokkul and castle landings');
 check(worldAt('fire-exit',37,23)&&!f('fire-exit')[79]&&(campaign?state('resumed').equals(state('fire-exit')):
  state('fire-exit').subarray(192).equals(previous.subarray(192))),'Post-crystal party, spells and jobs');
 const site=storySites(data)[0],trace=storyTrace(data,site);
 const script=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
 function event(from,to,id,expected,npc=false){
  const p=select(data,state(from),id,expected,npc);
  check(scriptState(data,site,p,script(expected)).equals(state(to)),'Hein event state '+expected);
 }
 event('dwarves','keeper',83,206);
 event('keeper','opened',157,207,true);
 check(flag('keeper',89)&&flag('keeper',87)&&flag('keeper',30)&&!flag('keeper',90)&&
  [157,218].every(n=>visible('keeper',n)&&!visible('opened',n))&&!visible('keeper',103)&&visible('opened',103),'Keeper F5 and F4');
 const spring=campaign?'spring-before':'passage';
 check(springParty(data,state(spring),148).equals(state('alive'))&&
  status.every(i=>!(state('alive')[i]&192)&&state('alive').readUInt16LE(i+10)>0),'Vault spring E8/DF');
 const loot=originalTreasure(data,state('cache'),0,91,10,28);
 check(xy('cache').join()==='10,29'&&loot&&!loot.battle&&loot.text===shot('vault-loot-text-0').text&&
  loot.state.equals(state('treasure')),'91F7 and EA3D vault chest');
 const inn=lodge(data,state('rest-desk'),225);
 check(inn.state.equals(state('supplied'))&&status.every(i=>state('supplied').readUInt16LE(i+10)===state('supplied').readUInt16LE(i+12)),
  'Dwarf inn price and recovery');
 check(worldAt('ship',38,32)&&f('ship')[79]===3&&!flag('tokkul',25)&&flag('tokkul',30),'Enterprise voyage');
 event('tokkul','capture-done',32,58);
 event('capture-done','hole-done',44,73);
 event('tiny','escape-done',44,72);
 for(const [from,label,small]of [['hole-done','tiny',8],['escape-done','human',0]]){
  const before=label+'-target',cast=sourceFieldCast(data,state(before),3,247,4,...f(before).subarray(14,16));
  check(state(from).equals(state(before))&&cast.result===1&&cast.state.equals(state(label+'-cast'))&&
   cast.state.equals(state(label))&&Buffer.from(cast.rng).equals(f(label).subarray(14,16))&&
   status.every(i=>(cast.state[i]&8)===small),'99EB Mini target, charges and RNG '+label);
 }
 check(flag('capture-done',126)&&xy('hole-done').join()==='11,10'&&status.every(i=>!(state('hole-done')[i]&8))&&
  [181,182,170,171].every(n=>!visible('escape-done',n)),'Capture, blocked exit and Mini escape');
 const walks=[];
 if(campaign){
  labels.push('spring-before','embark');
  check(worldAt('embark',38,30)&&state('released').equals(state('save-before')),'Dwarf embarkation and saved forest exit');
  for(const path of [
   ['fire-exit','dwarves','keeper'],['opened','passage','spring-before'],['alive','cache'],['treasure','rest-desk'],
   ['supplied','embark','ship','tokkul'],['capture-done','hole-done'],['human','corridor','rooms','upper','ramp','approach']
  ])walks.push(auditWalkingParty(data,q,path,'Hein',()=>0));
  check(walks.reduce((n,w)=>n+w.encounters,0)+1===q.entries.length,'Hein encounter count');
 }
 const before=state(q.bossRest?'test-rest':'approach'),after=state('released');
 const {x:wx,y:wy}=worldExit(data),entry=q.entries.at(-1);
 const current=profiles.find(t=>t.profile===entry.profile);
 check(entry.boss&&entry.formation===site.formation&&entry.terrain===site.background&&buf(entry.monsters)[8]===site.monster&&
  current?.key[0]===site.formation&&buf(entry.counts).equals(Buffer.from(current.key.slice(1,5)))&&
  buf(entry.monsters).subarray(0,8).equals(Buffer.from(current.types))&&q.entries.filter(t=>t.formation===83).length===1&&
  q.entries.some(e=>e.formation>=40&&e.formation<=44),'Hein and regular castle formations');
 let clustered=0,bossPlans=0,bossWrites=0,minLeadLines=null;
 for(const {initial,records,count,frames} of q.denseRuns){
  const plan=buf(records);
  denseSchedule(buf(initial),plan,count);
  if(count>=9)clustered++;
  if(frames<entry.frames)continue;
  bossPlans++;bossWrites+=count;
  // This is the planned lead to the first row, not observed IRQ latency.
  // A GBC OAM Y is biased by 16. TIMA may use part of this interval.
  for(let i=0;i<count*6;i+=6){
   const lead=plan[i+2]-16-plan[i];
   if(minLeadLines===null||lead<minLeadLines)minLeadLines=lead;
  }
 }
 check(bossWrites>0,'Hein OAM updates');
 if(!campaign)check(clustered>0,'Observe the late castle OAM cluster');
 for(const id of [41,42]){
  const group=profiles.filter(p=>p.key[0]===id);
  check(group.some(p=>p.types[5]!==255)&&group.every(p=>p.types.length===8&&p.types[6]===255&&p.types[7]===255),'Menu spare slots '+id);
 }
 const front=fieldOriginal(data,1,f('approach')).field;
 check(xy('approach').join()==='4,24'&&buf(shot('approach').part1)[0]===site.npc&&
  fieldOriginal(data,3,front,buf(shot('approach').part1),buf(shot('approach').part2)).field[21]===1,'E494 Hein contact');
 const challenge=scriptState(data,site,select(data,before,site.npc,site.event,true),trace.before);
 check(challenge.equals(buf(entry.party))&&q.storyShots.filter(t=>t.label==='challenge').every(t=>t.state===challenge.toString('hex'))&&
  shot('challenge').text===site.text,'Original pre-F7 reservation');
 const exit=q.shots.findLast(s=>s.label===(campaign?'return':'boss-return')),victory=q.victories.at(-1);
 const returned=buf(victory.state),records=buf(victory.records);
 check(exit.formation===83&&exit.result===64&&victory.label==='returned'&&exit.party===victory.state&&
  victory.pc===site.resumeOffset-0x58010&&records[816]===64&&(records[257]&128)&&!records.readUInt16LE(259),'Hein death and F7 return');
 check(scriptState(data,site,returned,trace.after).equals(state('event-done'))&&state('event-done').equals(after)&&
  shot('event-done').pc===trace.after.at(-1).offset-0x58010+1,'Forest FF and persistent result');
 // A stale text register on a walking snapshot is not a displayed page.
 // Check the actual windows and the post-F0/F1 PC, including repeat pages.
 const pages=q.storyShots.filter(t=>/^(?:(?:hint-85|vault-key|spring|sleep|capture|hole)-text-|challenge$|text-)/.test(t.label));
 const windows=[];
 for(const [id,f0]of [[206],[207,649],[148,750],[175],[58],[73],[72],[site.event,site.text]]){
  for(const command of script(id))if(command.op===0xf0||command.op===0xf1){
   windows.push([command.op===0xf0?f0:command.operand,command.offset-0x58010+2]);
  }
 }
 const opened=pages.filter((s,i)=>!i||s.pc!==pages[i-1].pc);
 check(opened.length===windows.length&&opened.every((s,i)=>s.pc===windows[i][1])&&
  pages.every(s=>windows.some(([id,pc])=>s.text===id&&s.pc===pc)),'Hein dialogue windows and script positions');
 const forest=pages.find(t=>t.text===162),crowd=buf(pages.find(t=>t.text===170).part1);
 check(buf(forest.field)[24]===173&&xy(forest.label).join()==='21,21'&&
  Array.from({length:6},(_,i)=>[...crowd.subarray((i+1)*16+4,(i+1)*16+6)]).join()==='4,26,3,26,5,26,4,27,3,27,5,27','Castle party and forest stop');
 check(worldAt('released',wx,wy)&&flag('released',25)&&!flag('released',3)&&!flag('released',121)&&!visible('released',176),
  'Forest and world exit');
 const gate=stateCpu(data);gate.m.set(after,0x6000);const seen=[],step=gate.step.bind(gate);
 gate.step=function(){seen.push(this.pc);step();};gate.call(0xd566);
 check(seen.join()===[0xd566,0xd569,0xd56b,0xd5a3,0xd5a6,0xd5a7,0xd5a8,0xd5a2].join(),'Castle absent on next world update');
 // Hein takes the normal enemy erasure path. Do not require a giant
 // monster's 160-row reveal. A subsequent slot save adds menu sounds.
 const calls=sound.requests,fanfare=calls.findLastIndex(r=>r.op===2&&r.arg===7);
 const bossSong=calls.findLastIndex(r=>r.op===2&&r.arg===42);
 check(bossSong>=0&&fanfare>bossSong&&calls.slice(bossSong,fanfare).filter(r=>r.op===7&&r.arg===49).length===1&&
  !/world-(rise|fall):/.test(log),'Normal Hein death sound before victory');
 const tail=calls.slice(fanfare+1).map(r=>[r.op,r.arg]);
 check(JSON.stringify(campaign?tail.slice(0,trace.sound.length):tail)===JSON.stringify(trace.sound),'F7 return, forest and world sounds');
 const pay=rewardTables(data).victory_rows.subarray(site.monster*6,(site.monster+1)*6);
 const living=status.filter(i=>!(returned[i]&192)).length,gil=pay.readUInt16LE(2),xp=Math.floor(pay.readUInt16LE()/living);
 check(living&&after.readUIntLE(28,3)-before.readUIntLE(28,3)===gil&&
  status.every(i=>after.readUIntLE(i+1,3)-before.readUIntLE(i+1,3)===((returned[i]&192)?0:xp)),'Hein reward and EXP');
 check(quantity(after,site.reserve)===quantity(before,site.reserve)+1,'F6 Wind Fang');
 return {labels,walks,clustered,plans:q.denseRuns.length,bossPlans,bossWrites,minLeadLines,loot:loot.item,living,xp,gil,landing:[wx,wy]};
}

// Read the record through 31/A4F6, independently of the GBC plan.
// 34/A7C5 reserves 4D on the third turn. B57A can draw the same
// weakness again. A shift must not consume an elemental script entry.
export function auditHeinRounds(data,q){
 const site=storySites(data)[0],c=battleCpu(data,0x18);
 c.m[0x7d6b]=site.monster;c.m.set(physicalRng(data),0x7be3);
 c.a=c.y=0;c.call(0xa4f6);
 const ref=Buffer.from(c.m.subarray(0x7675,0x76b5));
 const shots=q.storyShots.filter(t=>t.label.startsWith('barrier-'));
 const entry=q.entries.at(-1),won=q.victories.find(t=>t.label==='campaign-'+(q.entries.length-1));
 check(shots.length&&entry.formation===site.formation&&won&&won.frames>shots.at(-1).frames,'Hein turn boundaries');
 let cursor=1,weak;
 return shots.map(({label,frames,flight},i)=>{
  const plan=buf(flight.plan),enemy=buf(flight.enemy),party=buf(flight.party);
  const next=i+1<shots.length?buf(shots[i+1].flight.party):buf(won.records);
  const clock=i%3,command=enemy[46],hp=enemy.readUInt16LE(3);
  check(label==='barrier-'+i&&(i?frames>shots[i-1].frames:frames>=entry.frames)&&
   plan.length===6&&plan[2]===site.monster&&plan[0]===clock&&enemy.length===64&&
   party.length===256&&next.length>=256,'Hein turn sequence '+i);
  check(enemy.subarray(55).equals(ref.subarray(55))&&enemy[0]===ref[0]&&
   enemy.readUInt16LE(5)===ref.readUInt16LE(5)&&hp>0&&hp<=ref.readUInt16LE(5)&&
   (i||hp===ref.readUInt16LE(3)),'Hein enemy record '+i);
  check([4,8,16].includes(enemy[18])&&enemy[32]===(255^enemy[18])&&
   (!clock||weak===enemy[18]),'Hein weakness / absorption '+i);
  weak=enemy[18];
  if(clock===2)check(command===77&&(enemy[44]&16),'Hein Barrier Shift '+i);
  else{
   check(command===4||command===ref[55+cursor],'Hein script '+i);
   if(command!==4)cursor=cursor%8+1;
   check([128,64,32,16].includes(enemy[47])&&enemy[48]===0,'Single ally target '+i);
  }
  check(plan[1]===cursor,'Hein script cursor '+i);
  const spent=Array.from({length:4},(_,actor)=>{
   let tier=0;
   for(let j=0;j<8;j++){
    const at=64*actor+7+j,n=party[at]-next[at];
    if(!n)continue;
    check(n===1&&!tier,'One MP charge per caster '+i);
    tier=j+1;
   }
   return tier;
  });
  return {frames,hp,weak,command,cursor,spent};
 });
}

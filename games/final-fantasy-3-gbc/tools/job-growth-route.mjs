import fs from 'node:fs/promises';
import {screenshotRgb} from './map-pixels.mjs';
import {screen} from './battle-screen.mjs';
import {check} from './source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {victoryReference} from './battle-victory-source.mjs';
import {jobLeaveReference} from './battle-job-leave-source.mjs';

// Only the sealed private save is edited. These are the active levels /
// progress bytes, not the inactive job archive. Queue order, awards,
// messages and battery writes come from the linked cartridge.
export const growthCases=[
 {id:'terrain',commands:'5,11,5,5',progress:[0,99,99,99]},
 {id:'row-charge',commands:'row,15,4,4',progress:[0,99,0,99]},
 {id:'jump',commands:'8,5,5,5',progress:[99,0,99,0]},
 {id:'steal',commands:'14,4,4,4',progress:[99,0,0,99]},
 {id:'bag',commands:'4,14,14,4',progress:[0,99,99,0]}
];
export function prepareGrowth(s,trial){
 for(let i=0;i<4;i++)s[273+i*64]=trial.progress[i];
 if(trial.id==='bag'){
  s[257+128]=80; // trained thief against a living target
  for(let i=1;i<4;i++)if(s[256+64*i]===8){
   s[272+64*i]=97;s[275+64*i]=73;
  }
  // Separate the two thieves' turns. Start the trained thief with 1 HP
  // so the enemy can KO them after stealing. No scripted combat results.
  s[467]=18;s[403]=31;s.writeUInt16LE(1,396);
 }
 if(trial.id==='terrain')s[272+3*64]=98; // already at displayed level 99
}
const bytes=h=>Buffer.from(h,'hex');
const levels=s=>[0,1,2,3].map(i=>[s[272+64*i]+1,s[273+64*i]]);
export async function checkGrowth(data,trial,{actual,original,actions,requests,resumed,out,photos}){
 const [entry]=actual.entries,get=label=>actual.victories.find(x=>x.label===label);
 const result=get('result'),ret=get('returned'),before=bytes(result.state),records=bytes(result.records);
 const uses=bytes(result.uses),counts=bytes(result.counts),meter=battleCpu(data,0x1a);
 // 8271 runs once per confirmed, non-surprised queue. A cancelled
 // target entry is not counted. An unexecuted confirmed slot is.
 for(const turn of actual.journeyTurns){
  const slots=bytes(turn);
  check(slots.length===4,'8271 slot count');
  meter.m.set(slots,0x7ac3);meter.call(0x8271);
 }
 check(actual.journeyTurns.length&&uses.equals(meter.m.subarray(0x78f0,0x7900)),'8271 slot counters '+trial.id);
 const first=bytes(actual.journeyTurns[0]);
 check(first.every((slot,i)=>slot===bytes(actual.menuShots.find(q=>q.label==='job-queued-'+i).ui)[6+i]),'First reservation slots');
 check(records[816]===64&&counts.equals(bytes(entry.counts)),'BB49 eligible victory');
 const v=victoryReference(data,{state:before,records,uses,counts,ids:bytes(entry.monsters).subarray(8),
  rng:Buffer.concat([original.table,bytes(result.rng).subarray(1)])});
 const notices=actual.victories.filter(x=>x.label.startsWith('notice-')),skills=[];
 check(notices.length===v.messages.length&&requests.filter(r=>r.op===2&&r.arg===7).length===1,'Reward notices and fanfare');
 for(const [i,[id,actor,value]] of v.messages.entries()){
  const shot=notices[i],script=bytes(shot.action);
  check(script[0]===(actor===255?2:4)&&script[5]===actor&&script[9]===id&&script[23]===3&&
   bytes(shot.reward).readUInt16LE(92)===value,'8FF7 reward notice '+i);
  if(id===34)skills.push(actor);
  // BB49 yields to 8FF7 for each skill notice, before the next
  // character's own skill and experience have been processed.
  for(let member=0;member<4;member++){
   const p=272+64*member,expected=actor!==255&&member<=actor?v.state:before;
   check(bytes(shot.state).readUInt16LE(p)===expected.readUInt16LE(p),'Skill publication order '+i+'/'+member);
  }
  const png=await fs.readFile(photos[shot.shot]);
  check(screenshotRgb(png).equals(screen(shot.screen)),'Published reward pixels '+i);
  await fs.writeFile(out+'/'+shot.label+'.png',png);
 }
 check(skills.length&&bytes(notices.at(-1).rng).subarray(1).equals(v.counter),'Skill notices and final growth RNG');
 const leave=jobLeaveReference(data,{state:v.state,records,battle:entry.formation});
 const state=bytes(ret.state),saved=actual.storyShots.find(x=>x.label==='saved');
 check(leave.updated===4&&state.equals(leave.state)&&ret.state===actual.shots.find(x=>x.label==='return').party,'8306/8315 persistent party');
 check(saved.state===resumed.storyShots[0].state&&resumed.storyShots[0].world===1&&
  state.subarray(192).equals(bytes(saved.state).subarray(192)),'AE97 job, field or inventory state on fresh boot');
 const prior=bytes(entry.party),after=levels(state);
 check(levels(before).every(([level,jp],i)=>level===prior[272+i*64]+1&&jp===trial.progress[i]),'Proficiency changed before BB49');
 // Only row and successful theft can change the canonical party in
 // these queues before BB49. No charge, jump or defend state may leak.
 const expected=Buffer.from(prior);
 for(const action of actions){
  if(action.steps)expected[527+action.actor*64]^=1;
  if(action.stolen){
   const bag=expected.subarray(192,224),k=bag.includes(action.stolen)?bag.indexOf(action.stolen):bag.indexOf(0);
   check(k>=0,'Stolen item slot');
   bag[k]=action.stolen;expected[224+k]++;
  }
 }
 check(before.equals(expected),'Unexpected pre-reward field mutation');
 const proof={id:trial.id,eligible:[0,1,2,3].map(i=>!(records[1+64*i]&192)),turns:actual.journeyTurns.length,uses:[...uses],skills,before:levels(before),after,
  notices:notices.length,noticePixels:notices.length*160*144,fullState:true,resumed:true,
  resumeFrames:resumed.frames,resumeEffects:resumed.sound.requests.filter(t=>t.op===7).length,
  resumeApuWrites:resumed.sound.bus[6],resumeSpreadMs:resumed.sound.timerSpreadMs,resumeStack:resumed.stack.untouched};
 if(trial.id==='terrain'){
  check(actions[1].terrainSpell===80&&skills.includes(1)&&after[3][0]===99&&!skills.includes(3),'Terrain or capped skill');
 }else if(trial.id==='row-charge'){
  check(first[0]===5&&first[1]===1&&uses[5]===2&&skills.includes(1)&&state[527]===(prior[527]^1),'Row counter overlap or persistence');
 }else if(trial.id==='jump'){
  const menu=label=>actual.menuShots.find(x=>x.label==='job-'+label);
  check(actions[0].landing&&bytes(menu('airborne').ui)[0]===1&&bytes(menu('next').ui)[0]===0&&
   bytes(actual.journeyTurns[1])[0]===255,'Jump auto reservation or party handoff');
 }else{
  const id=actions.find(a=>a.stolen)?.stolen;
  if(trial.id==='bag'){
   check(actions[1].stolen===0&&actions[2].stolen===166&&(records[129]&128),'Expected successful thief to fall');
   check(after[2][0]===98&&after[2][1]===99&&!skills.includes(2)&&
    after[1][0]===99&&after[1][1]===0&&skills.includes(1),'Fallen and surviving thief proficiency');
  }else check(actions[0].stolen===0,'Expected failed steal');
  proof.stolen=id??0;
  if(id){
   const count=s=>s.subarray(192,224).reduce((n,x,k)=>n+(x===id?s[224+k]:0),0);
   check(count(before)===count(prior)+actions.filter(a=>a.stolen===id).length&&count(state)>=count(before),'Stolen item lost at settlement');
  }
 }
 return proof;
}

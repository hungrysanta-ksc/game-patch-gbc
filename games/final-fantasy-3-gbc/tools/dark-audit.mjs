import {actorPositions} from './tower-mirror-source.mjs';
import {darkTrace} from './dark-source.mjs';
import {darkGuardians} from './encounter-catalog.mjs';
import {sourceFieldCast} from './field-jobs-source.mjs';
import {victoryReference} from './battle-victory-source.mjs';
import {jobLeaveReference} from './battle-job-leave-source.mjs';
import {screen} from './battle-screen.mjs';
import {check} from './source.mjs';
import {finalTrace} from './final-source.mjs';

const unpack=s=>Buffer.from(s,'hex');
const reverse=path=>Array.from(path,d=>({U:'D',D:'U',L:'R',R:'L'})[d]).reverse().join('');

export function darkSteps({guardians=[],sealed,credits}){
 const central=sealed??credits;
 return guardians.map(({path,hub})=>hub+path+'UUUUUUUU'+'D'.repeat(10)+'DU'+'U'.repeat(10)+'D'.repeat(10)+reverse(hub+path)).join('')+
  (central?central.hub+central.bridge+central.approach.slice(0,-1):'');
}

export async function auditWarriors({data,g,q,shot,party,atCell,sound,battles,returns,guardians,auditEntry,photo,isolate=false,campaign=false}){
 const pages=[],messages=[],branches=[];
 let mask=0;
 const sites=darkGuardians(data),actors=label=>actorPositions(unpack(shot(label).part1)).join();
 let prior=party('dark-return'),notices=0,heals=0;
 for(const {map:arm,index:i} of guardians){
  const {formation,index,map}=sites[i],p=g.properties[256+arm];
  atCell('arm-'+i,arm,p[0]&31,p[1]&31);
  atCell('crystal-'+i,map,10,18);atCell('approach-'+i,map,10,14);atCell('won-'+i,map,10,12);
  atCell('sealed-'+i,map,10,8);atCell('free-'+i,map,10,8);
  atCell('reenter-'+i,map,10,18);atCell('again-'+i,map,10,8);atCell('hub-'+i,205,16,12);
  const start=party('approach-'+i),n=battles.indexOf(formation),afterBattle=unpack(returns[n].party);
  if(isolate)check(start.equals(prior),'Carried party '+i);
  const ref=darkTrace(data,g,start,i,{afterBattle}),site=ref.sites[0];
  check(ref.sites.length===1&&site.formation===formation,'Guardian dispatch '+i);
  const {r,stats}=auditEntry(site,index);
  check([0,64,128,192].every(k=>stats.subarray(k+3,k+7).equals(start.subarray(k+268,k+272))),'AA00 guardian HP '+i);
  if(campaign){
   // The campaign already checks BB49 and job progress at the actual
   // cycle with auditRewards. No isolated end-of-fight input here.
   const win=q.victories.find(v=>v.label==='campaign-'+n);
   check(win?.resume===site.pc&&returns[n].result===64,'Guardian reward '+i);
  }else{
   const result=q.victories.filter(v=>v.frames>q.entries[n].frames&&v.frames<=returns[n].frames);
   const first=result[0],end=result.at(-1),records=unpack(first.records);
   check(first.label==='result'&&records[816]===64&&end.label==='returned'&&end.state===returns[n].party&&
    first.resume===site.pc&&end.pc===site.pc&&!end.resume,'F7 victory '+i);
   const victory=victoryReference(data,{state:unpack(first.state),records,uses:unpack(first.uses),counts:unpack(first.counts),
    ids:r.ids,rng:Buffer.concat([r.table,unpack(first.rng).subarray(1)])});
   const leave=jobLeaveReference(data,{state:victory.state,records,battle:formation});
   const awards=result.filter(v=>v.label.startsWith('notice-'));
   check(afterBattle.equals(leave.state)&&awards.length===victory.messages.length,'BB49 and 8306 '+i);
   for(const [k,[id,who,value]] of victory.messages.entries()){
    const notice=awards[k],script=unpack(notice.action);
    check(script[9]===id&&script[5]===who&&script[23]===3&&unpack(notice.reward).readUInt16LE(92)===value&&
     (await photo(notice)).equals(screen(notice.screen)),'Reward and LCD '+i+'/'+k);
    notices++;
   }
  }
  for(const [label,event] of [['won-',ref.scene],['free-',ref.release]]){
   check(shot(label+i).pc===event.pc&&actors(label+i)===event.actors.join(),'D219 termination '+label+i);
  }
  check(party('won-'+i).equals(ref.victory)&&party('sealed-'+i).equals(ref.victory)&&
   party('free-'+i).equals(ref.saved),'Independent battle and release flags '+i);
  const branchPages=q.storyShots.filter(s=>['guardian-','warrior-','again-'].some(t=>s.label.startsWith(t+i+'-text-')));
  const replay=branchPages.filter(s=>s.label.startsWith('again-'));
  check(replay.length>0&&replay.every(s=>s.text===ref.revisit.dialogue)&&
   party('again-'+i).equals(ref.saved)&&actors('again-'+i)===ref.revisit.actors.join(),'E39E and repeat F0 '+i);
  pages.push(...branchPages);
  messages.push(...ref.pages,ref.repeatPage);
  let from=shot('approach-'+i).serial;
  for(const [op,arg] of ref.audio){
   const k=sound.requests.findIndex((r,j)=>j>=from&&r.op===op&&r.arg===arg);
   check(k>=0&&k<shot('free-'+i).serial,'Crystal cue '+i+' '+op+'/'+arg);from=k+1;
  }
  // Query 217 on copies of actual pre-fight, post-victory and
  // post-conversation states. This never moves the running party.
  const bit=8<<i,won=party('won-'+i),saved=party('free-'+i);
  check(!(mask&bit)&&(start[39]&120)===mask&&(start[43]&120)===mask&&
   (won[39]&120)===(mask|bit)&&(won[43]&120)===mask,'Guardian flag alone '+i);
  mask|=bit;
  check((saved[39]&120)===mask&&(saved[43]&120)===mask,'Warrior flag '+i);
  const choices=[start,won,saved].map(s=>finalTrace(data,g,s).formation);
  const target=mask===120?376:400;
  check(choices.join()===[400,target,target].join(),'9319 and final F7 '+i);
  branches.push(choices);
  if(campaign)continue;
  // Reconstruct every paid menu action from the current spell book.
  // Arise, Raise, Esuna, Curaja. A successful spell can unlock the next.
  prior=ref.saved;
  for(let who=0;who<4;who++){
   const a=256+64*who;
   for(const id of [0xcc,0xe1,0xd3,0xd2]){
    const status=prior[a+2],mask=id===0xd3?64:id===0xd2?0:128;
    if(mask?!(status&mask):(status&192)||prior.readUInt16LE(a+12)===prior.readUInt16LE(a+14))continue;
    const tier=7-Math.floor((id-200)/7),bit=1<<((id-200)%7);
    const mage=[0,1,2,3].find(k=>!(prior[258+64*k]&240)&&prior[304+tier*2+64*k]&&(prior[519+tier+64*k]&bit));
    if(mage===undefined)continue;
    const cast=sourceFieldCast(data,prior,mage,id,who,0,0);
    check(cast.result===1,'99EB field spell '+i+'/'+who+'/'+id);prior=cast.state;heals++;
   }
  }
  check(prior.equals(party('ready-'+i)),'MP and HP after recovery '+i);
 }
 check(party('all-free').equals(party('hub-'+guardians.at(-1).index))&&(party('all-free')[39]&120)===120&&
  (party('all-free')[43]&120)===120&&!(party('all-free')[182]&15),'All four crystals and warriors');
 if(campaign){
  atCell('warriors-idle',205,16,12);
  check(party('warriors-idle').equals(party('all-free')),'Stable after fourth return');
 }
 return {pages,messages,branches,notices,heals};
}

// The dark hub is not an AE5C save point. These two section probes
// start with the earlier route's exact party and two sets of switches,
// never an edited checkpoint, formation, battle RNG or command record.
import {sourceFieldCast} from './field-jobs-source.mjs';
import {fireWarpAssets} from './world-source.mjs';
import {auditWarpDma} from './fire-audit.mjs';
import {check} from './source.mjs';
import {verifyCloudFrames} from './battle-final-assets.mjs';
import {actorPositions} from './tower-mirror-source.mjs';
import {finalTrace,finalReunion} from './final-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {sourceEnd} from './battle-command-source.mjs';
import {jobLeaveReference} from './battle-job-leave-source.mjs';

const unpack=hex=>Buffer.from(hex,'hex');

export function auditFinal({data,g,q,shot,party,atCell,sound,fights,returns,auditEntry,incomplete,defeat,enemySounds,busLog,campaign=false}){
 atCell('hub',205,16,12);atCell('bridge',216,15,31);
 atCell('final-room',217,16,30);atCell('before-cloud',217,16,8);
 let prepared=party('final-room'),heals=0;
 // Campaign uses its own stocked field bag. auditRestores checks each
 // A033 use against the ROM. Verify the state chain around those uses.
 if(campaign&&!incomplete){
  for(const s of q.storyShots.slice(q.storyShots.indexOf(shot('final-room'))+1,q.storyShots.indexOf(shot('before-cloud')))){
   if(s.label.startsWith('use-'))check(unpack(s.state).equals(prepared),'Field treatment continuity');
   else {check(s.label.startsWith('used-'),'Unexpected final-room action');prepared=unpack(s.state);heals++;}
  }
 }else if(!incomplete)for(let who=0;who<4;who++){
  const at=256+64*who;
  if((prepared[at+2]&192)||prepared.readUInt16LE(at+12)>=prepared.readUInt16LE(at+14))continue;
  const mage=[0,1,2,3].find(i=>!(prepared[258+64*i]&240)&&prepared[312+64*i]&&(prepared[523+64*i]&8));
  if(mage===undefined)continue;
  const cast=sourceFieldCast(data,prepared,mage,224,who,0,0);
  check(cast.result===1,'Field Curaga '+who);prepared=cast.state;heals++;
 }
 check(party('hub').equals(party(campaign?(incomplete?'dark-idle':'warriors-idle'):'start'))&&prepared.equals(party('before-cloud')),'Final approach party and healing costs');
 const cue=(from,to,op,arg)=>sound.requests.slice(shot(from).serial,shot(to).serial).some(r=>r.op===op&&r.arg===arg);
 check(cue('bridge','final-room',...(party('final-room')[34]&4?[2,62]:[5,127])),'E8CE room 217 music');
 const start=party('before-cloud'),ref=finalTrace(data,g,start);
 const {formation,gate}=ref;
 const commands=decodeEvent(data,data.readUInt16LE(0x58610+2*gate)).commands;
 const i=commands.findIndex(op=>op.op===247);
 check(gate===(incomplete?102:101)&&formation===(incomplete?400:376)&&i>=0&&
  q.entries.map(e=>e.formation).join()===[...fights,formation].join(),'Original final F7 branch');
 check(returns.map(r=>r.formation).join()===(defeat?fights:[...fights,formation]).join()&&
  returns.every(r=>r.result===(campaign&&r.formation===377?0:64)),'Final route fight results');
 const pages=q.storyShots.filter(s=>s.label.startsWith('final-text-'));
 check(pages.filter(s=>s.page===1&&unpack(s.field)[24]===217).map(s=>s.text).join()===ref.pages.map(p=>p.id).join(),'Final F1 sequence');
 const {stats}=auditEntry(ref.sites[0],i);
 check([0,64,128,192].every(k=>stats.subarray(k+3,k+7).equals(start.subarray(k+268,k+272))),'AA00 final HP');
 let serial=shot('before-cloud').serial;
 for(const [op,arg] of ref.audio){
  const k=sound.requests.findIndex((r,j)=>j>=serial&&r.op===op&&r.arg===arg);
  check(k>=0&&k<shot('call-'+formation).serial,'Final event sound '+op+'/'+arg);serial=k+1;
 }
 let warpFrames=0;
 if(!incomplete){
  // EF 0D here borrows slot zero from 217, not the fire crystal
  // stars. The four warriors have left and only the leader remains.
  const warp=fireWarpAssets(data,8,true),prior=Buffer.alloc(160);
  warp.oam[0].copy(prior,0,0,16);
  check(unpack(q.warpTiles).equals(warp.tiles),'217 overlap CHR');
  warpFrames=auditWarpDma(q.warpPages,warp.oam,busLog,prior);
 }
 const outcome=shot('last-outcome'),{result}=outcome.flight;
 const flow=sourceEnd(data,formation,result),exit=flow.at(-1);
 check(shot('last-menu')&&result===(defeat?128:64)&&exit.request===(defeat?10:9),'FA7C final result');
 const turns=q.roundShots.filter(t=>t.formation===formation);
 let beams=0;
 for(const [j,turn] of turns.entries()){
  const call=unpack(turn.call),enemy=unpack(turn.enemy);
  if(!(call[1]&128)||call[0]!==20)continue;
  if(incomplete)check(enemy[4]===enemy[6],'9E31 invincible Cloud HP '+j);
  const spell=call[6]-128,next=turns[j+1]?.request??outcome.serial;
  check(spell===66&&sound.requests.slice(turn.request,next).some(r=>r.op===7&&r.arg===(enemySounds[spell]&127)),'Cloud beam audio '+j);
  beams++;
 }
 const prefix=campaign?(incomplete?'sealed-':'final-'):'cloud-';
 check(beams&&shot(prefix+'attack')&&shot(prefix+'beam'),'Visible final beam');
 if(defeat){
  const loss=shot(prefix+'loss'),end=shot(prefix+'defeat'),animation=flow.find(e=>e.request===3);
  const failed=unpack(outcome.flight.party);
  check(end&&!q.storyShots.some(s=>s.label==='after-cloud'||s.label==='ending')&&animation.waitA&&loss.flight.message===0x63c&&
   unpack(loss.flight.action)[9]===animation.message&&sound.requests.slice(loss.serial,end.serial).some(r=>r.op===2&&r.arg===animation.song),
   formation+' waits for A and restarts without resuming '+gate);
  check([0,64,128,192].every(k=>(failed[k+1]&128)&&!failed.readUInt16LE(k+3)),'Entire party knocked out');
 }else{
  const result=q.victories.find(v=>v.label==='final-result'),records=unpack(result.records);
  const leave=jobLeaveReference(data,{state:unpack(result.state),records,battle:formation});
  check(records[816]===64&&result.resume===ref.pc&&!flow.some(r=>r.request===4),'No BB49 rewards for final Cloud');
  leave.state[16]=8;
  check(shot('after-cloud').pc===ref.pc&&party('after-cloud').equals(leave.state),'811C and AF3B final party');
  const samples=q.storyShots.filter(s=>s.label.startsWith('collapse-'));
  const faded=campaign&&samples.length===4?shot('last-outcome'):null;
  if(faded){
   check(faded.frames-samples[3].frames>=1409-samples[3].flight.current+79,'BF93 and BFB8 fade duration');
   samples.push(faded);
  }
  const collapse=verifyCloudFrames(data,samples,false,faded);
  // There must be at least one uninterrupted pair of LCD edges per
  // interval between dissolve samples. The first and last stores
  // can straddle VBlank. Extra held frames still require both edges.
  const split=[...busLog.matchAll(/ending-split:([\d,]+)/g)].at(-1)?.[1].split(',').map(Number);
  check(split&&split[0]>=collapse.at(-1).wait-1&&(!faded||split[0]===1409)&&split[0]===split[1]&&split[2]===0&&
   split[3]>=105&&split[3]<=110,'BF93 cloud band and lower panel '+split);
  for(const {screen} of q.storyShots.filter(s=>s.label.startsWith('collapse-'))){
   const v=unpack(screen.vram);
   check([0x1800,0x1c00].some(base=>v.subarray(base,base+64).some(Boolean)&&
    v.subarray(base+416,base+576).every(n=>!n)&&v.subarray(base+8608,base+8768).every(n=>n===8)),
    'BF93 blank command page and stationary terrain');
  }
  const cues=sound.requests.slice(shot('last-menu').serial,shot('after-cloud').serial);
  const fade=cues.findLastIndex(r=>r.op===6);
  check(fade>=0&&cues.slice(fade).filter(r=>r.op===7).map(r=>r.arg).join()==='67,67,67,14'&&
   cue('last-outcome','after-cloud',5,127),'BF93 and room 217 return music');
  const dma=[...busLog.matchAll(/ending-dma:([\d,]+)/g)].at(-1)?.[1].split(',').map(Number);
  check(dma&&dma[0]===1+6*247+5*100+7*32+62&&dma[1]>0&&dma[1]<=dma[0]&&dma[2]===0&&dma[3]===2,'DC page transfers '+dma);
  const copy=[...busLog.matchAll(/ending-copy:([\d,]+)/g)].at(-1)?.[1].split(',').map(Number);
  check(copy&&copy[0]===copy[1]&&copy[0]>=dma[0]*608&&copy[2]===0&&copy[3]===0,'DC HDMA source, bank, destination and byte count');
  const ending=shot('ending'),state=Buffer.from(leave.state);
  state[181]&=127; // F5 AF
  const reunion=finalReunion(data,g,state);
  check(party('reunion').equals(state)&&party('ending').equals(state),'F5 AF carried into FA FE');
  atCell('ending',reunion.map,...reunion.position);
  check(ending.pc===reunion.pc&&actorPositions(unpack(ending.part1)).join()===reunion.actors.join(),'Reunion state');
  ref.pages.push(...reunion.pages);
  const songs=sound.requests.slice(shot('after-cloud').serial,ending.serial).map(r=>[r.op,r.arg]);
  check(songs.join()===[[2,60],[5,127],[2,55],...reunion.audio].join(),'DC and FA FE audio '+songs);
  console.log({collapse,split,dma,copy,songs});
 }
 console.log({gate,formation,heals,warpFrames,beams,result,actions:turns.length,exit:exit.request,pc:defeat?undefined:shot('ending').pc});
 return {pages,messages:ref.pages,beams,gate,formation};
}

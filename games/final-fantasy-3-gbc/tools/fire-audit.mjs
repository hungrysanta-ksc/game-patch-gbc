import {fieldOam} from './exploration-pixels.mjs';
import {sourceEquipmentStats} from './battle-equipment-source.mjs';
import {urAssets} from './ur-town.mjs';
import {purchaseItems} from './vikings-audit.mjs';
import {check} from './source.mjs';
import {fireRoom} from './story-field-source.mjs';
import {fireWarpAssets} from './world-source.mjs';
import {rewardTables} from './battle-victory-source.mjs';
import {stateCpu,segment} from './state-source.mjs';
import {sourceJobChange,sourceEquip,sourceUnequip} from './field-jobs-source.mjs';
import {originalTreasure} from './treasure-source.mjs';
import {auditWalkingParty} from './campaign-resume.mjs';

const buf=s=>Buffer.from(s,'hex');

// Shared by the historical cave save and the continuous Dwarf journey.
// The latter also recorded 81, so only its second boss owns these pages.
export function auditFire(data,actual,catalog,log,returned,landing,second=false){
 const risePattern=second?/second-rise:([0-9:,]+)/g:/world-rise:([0-9:,]+)/g;
 const fallPattern=second?/second-fall:(\d+):(\d+):([0-9:,]+)/g:/world-fall:(\d+):(\d+):([0-9:,]+)/g;
 const get=label=>actual.storyShots.find(s=>s.label===label);
 const exits=actual.shots.filter(s=>s.label==='return');
 let bossDeath;
 const entry=actual.entries.at(-1),exit=exits.at(-1),before=buf(entry.party),win=buf(exit.party);
 const room=get('fire'),post=get('fire-return'),jobs=get('jobs'),heal=get('restored'),warp=get('warp-start');
 check(buf(room.part1)[16]===160&&!(buf(room.state)[35]&64)&&!(buf(room.state)[33]&2),'Fire room original pre-battle state');
 check(actual.shots.some(s=>s.label==='fire-guard-0')&&actual.entries.filter(e=>e.formation===82).length===1&&
  entry.formation===82&&entry.terrain===15&&buf(entry.monsters)[8]===209&&exit.result===64,'One Salamander victory');
 const {reveal:expectedRise,fallHashes}=catalog.profiles.find(q=>q.profile===entry.profile);
 const rise=[...log.matchAll(risePattern)].slice(-8).flatMap(m=>m[1].split(','));
 check(rise.length===160&&expectedRise.length===160&&
  rise.every((s,i)=>s===(i+1)+':'+expectedRise[i]),'Every B909 tile and palette index '+rise.length+'/'+rise.findIndex((s,i)=>s!==(i+1)+':'+expectedRise[i]));
 // BB44 restores the party on a separate OAM publication. During
 // that handoff the last (fully erased) boss page is still visible.
 const lines=[...log.matchAll(fallPattern)];
 const seen=Number(lines.at(-1)?.[2]),batches=lines.slice(-Math.ceil(seen/20));
 check([160,161].includes(seen)&&batches.every(m=>m[1]==='1'&&Number(m[2])===seen),'One BB72 wait before BEA4');
 const fall=batches.flatMap(m=>m[3].split(','));
 check(fall.length===seen&&fallHashes?.length===160,'All BEA4 tile and palette hashes');
 const mismatch=fall.findIndex((s,i)=>{const step=Math.min(i,159);return s!==step+':'+fallHashes[step];});
 check(mismatch===-1,'BEA4 tile or palette mismatch at '+mismatch);
 bossDeath={initialWaits:1,pictures:fallHashes.length,restoredPages:seen-160};
 check((before[35]&64)&&(before[148]&1)&&!(before[151]&128)&&!(before[147]&128),'F2 sets progress before F7 without preempting F5');
 // The first sample owns the rewards and may already include F5.
 // auditRewards checks the full intermediate state. Replay only the
 // remaining visibility changes up to the second field sample.
 const cpu=stateCpu(data),m=cpu.m,stateOf=s=>buf(s.state);
 cpu.banks=[58,59,62,63];m.set(win,0x6000);
 if(win[148]&1){m[0x71]=160;cpu.call(0xb6ef);}
 for(const arg of [191,159]){m[0x71]=arg;cpu.call(0xb6ea);}
 check(!buf(post.part1)[16]&&stateOf(post).equals(m.subarray(0x6000,0x6400)),'F5/F4 visibility after F7');
 const row=rewardTables(data).victory_rows.subarray(209*6,210*6);
 const eligible=[258,322,386,450].map(off=>!(win[off]&192)),xp=Math.floor(row.readUInt16LE(0)/eligible.filter(Boolean).length);
 const gain=off=>win.readUIntLE(off,3)-before.readUIntLE(off,3);
 check(gain(28)===row.readUInt16LE(2)&&eligible.every((alive,i)=>gain(259+64*i)===(alive?xp:0)),'BC29 fire rewards');
 check(!(stateOf(get('crystal'))[33]&2)&&jobs.text===31&&(stateOf(jobs)[33]&2)&&heal.text===0x249,'Fire job switch and subsequent dialogue');
 m.set(stateOf(jobs),0x6000);m[0x71]=0xe8;
 for(const pc of [0xb7b0,0xb881,0xb862])cpu.call(pc);
 check(stateOf(heal).equals(m.subarray(0x6000,0x6400)),'Fire crystal HP, MP and status masks');
 const direction=buf(warp.field)[4],ref=fireWarpAssets(data,8);
 check(direction===1&&buf(actual.warpTiles).equals(ref.tiles),'Turn upward into the original EF 0D pattern set');
 // The up press turns the leader on the last field camera before EF 0D.
 // Re-run D8D3 and B1EE at the pre-reset DMA clock. The crystal NPCs
 // also change frame, so neither the idle screenshot nor star 1 suffices.
 const fieldPage=clock=>{
  const field=buf(warp.field);field[4]=8;field[73]=clock;
  return fieldOam(data,{},field,buf(warp.part1),buf(warp.part2),{...warp,oamClock:clock}).oam;
 };
 const warpFrames=auditWarpDma(actual.warpPages,ref.oam,log,fieldPage);
 m.set(stateOf(warp),0x6000);m[0x71]=126;cpu.call(0xb6e0);
 check(stateOf(returned).equals(m.subarray(0x6000,0x6400)),'Fire warp preserves party and sets switch 126');
 m[0x71]=15;cpu.call(0xb750);segment(cpu,0xe2da,0xe2f5);
 check(landing.join()===[m[0x27]+7,m[0x28]+7].join(),'Explicit F9 world coordinates');
 return {bossDeath,warpFrames};
}

function auditFireTrigger(data,q,story){
 const room=fireRoom(data),initial=story(q.bossRest?'test-rest':'fire'),guard=story('challenge');
 const c=stateCpu(data),m=c.m,start=buf(initial.field).readUInt16LE(28);
 const [x,y,id,event]=room.steps.find(s=>s[2]===room.trigger);
 const f=buf(guard.field);
 check(initial.frames<guard.frames&&guard.text===27&&f[24]===room.map&&f.readUInt16LE(28)===start+5&&
  ((f[0]+7)&63)===x&&((f[1]+7)&63)===y-1,'Event 71 step and scripted approach to F1 1B');
 const at=0x50010+data.readUInt16LE(0x58890+2*id);
 m.set(data.subarray(at,at+64),0x7b00);
 m.set(buf(initial.state),0x6000);
 // From (6,19), three ordinary steps precede the switch at (6,15).
 // The last step to (6,14) belongs to event 71 and is not a pad command.
 c.banks=[58,59,62,63];
 for(let k=1;k<=4;k++){
  m[0x34]=0;c.call(0xa0b1);
 }
 c.banks=[60,61,62,63];c.call(0x9319);
 check(m[0x6c]===event&&buf(guard.state).equals(m.subarray(0x6000,0x6400)),'9319 first Fire Cave trigger');
 c.banks=[58,59,62,63];m[0x71]=30;c.call(0xb6e0);
 m[0x71]=data[room.resumeOffset-1];c.call(0xb70f);
 check(m[0x6a]===room.formation&&m[0x44]===64&&q.entries.at(-1).formation===room.formation&&
  buf(q.entries.at(-1).party).equals(m.subarray(0x6000,0x6400)),'Event 71 F2 1E precedes F7');
 m.set(buf(story('fire-return').state),0x6000);c.banks=[60,61,62,63];c.call(0x9319);
 check(!m[0x6c],'9319 prevents a repeated Fire Cave battle');
}

// Follow event 71 to F7, then reuse the same visibility, reward, crystal
// and warp checks as the isolated boss fixture. The whole cave route can
// also start on the old two-boss diagnostic (second=true).
export function auditFireCampaign(data,q,log,profiles,sound,song=data[0x76037],second=false){
 const shot=label=>{
  const s=q.storyShots.find(t=>t.label===label);
  check(s,'Missing Fire Cave capture '+label);
  return s;
 };
 const state=l=>buf(shot(l).state),f=l=>buf(shot(l).field);
 const world=l=>shot(l).origin.map((o,i)=>(o+f(l)[i]+7)&255);
 const xy=l=>[...f(l).subarray(0,2)].map(x=>(x+7)&63);
 const labels=['outside','fire-ship','fire-coast','volcano','next-floor','deeper','closed-rock','open-rock',
  'passage','fire','fire-return','crystal','jobs','restored','warp-start','fire-exit'];
 check(labels.map(l=>f(l)[24]).join()==='255,255,255,107,108,109,109,109,110,149,149,149,149,149,149,255','Dwarf to Fire Cave floors');
 for(const [l,at] of [['closed-rock','25,4'],['open-rock','25,4'],['passage','3,11'],['fire','6,19'],
  ['fire-return','6,14'],['crystal','6,9'],['warp-start','6,6']])
  check(xy(l).join()===at,'Fire route '+l);
 check(world('outside').join()==='38,30'&&world('fire-ship').join()==='38,32'&&f('fire-ship')[79]===3&&
  world('fire-coast').join()==='37,24'&&!f('fire-coast')[79]&&
  state('fire-coast')[1]===36&&state('fire-coast')[2]===24,'Sail around ridge and land');
 for(const name of ['outside','fire','fire-exit']){
  const p=state(name);
  check((p[42]&128)&&!p[11]&&!p.subarray(192,224).some((id,i)=>id===154&&p[224+i]),'Theft flag 87 and horn '+name);
 }
 const out=shot('fire-exit'),landing=world('fire-exit');
 const fire=auditFire(data,q,{profiles},log,out,landing,second);
 const cpu=stateCpu(data),m=cpu.m;
 cpu.banks=[58,59,62,63];fire.lavaSteps=0;
 for(const step of q.commands){
  const field=buf(step.after);
  if(field[24]<107||field[24]>110)continue;
  m.set(buf(step.partyBefore),0x6000);m[0x34]=field[5];cpu.call(0xa0b1);
  if((field[8]&8)&&!field[9]){cpu.call(0xa09b);fire.lavaSteps++;}
  check(buf(step.partyAfter).subarray(256).equals(m.subarray(0x6100,0x6200)),'A0B1/A09B cave floor HP');
 }
 check(fire.lavaSteps>0&&sound.requests.filter(r=>r.op===7&&r.arg===64).length>=fire.lavaSteps,'Lava sounds');
 const jobs=l=>Math.max(...[0,1,2,3].map(i=>sourceJobChange(data,state(l),i).count));
 fire.jobCounts=['crystal','jobs','fire-exit'].map(jobs);
 check(fire.jobCounts.join()==='6,10,10','3F/F38A fire jobs available after warp');
 m.set(state('crystal'),0x6000);m[0x71]=9;cpu.call(0xb6e0);
 check(state('jobs').equals(m.subarray(0x6000,0x6400)),'Event 76 F2 09 expands the job list');
 const calls=sound.requests.slice(sound.requests.findLastIndex(r=>r.op===2&&r.arg===61));
 let pos=-1;
 for(const [op,arg]of [[2,61],[2,42],[2,7],[2,54],[5,127],[2,23],[4,126],[7,92],[7,20],[2,song]]){
  pos=calls.findIndex((r,i)=>i>pos&&r.op===op&&r.arg===arg);
  check(pos>=0,'Fire sound order '+op+'/'+arg);
 }
 check(calls.filter(r=>r.op===7&&r.arg===60).length===20,'Salamander death sounds');
 if(!second){
  check(state('resumed').equals(state('outside'))&&state('fire-exit').equals(state('save-before')),'Loaded and saved Fire party');
  const chests=[['wind1',107,9,7,178],['wind2',107,27,19,178],['blade',108,20,28,41]];
  for(const [key,map,x,y,item] of chests){
   const from=key+'-before',to=key+'-after',[px,py]=xy(from);
   labels.push(from,to);
   const t=originalTreasure(data,state(from),0,map,x,y);
   check(f(from)[24]===map&&Math.abs(x-px)+Math.abs(y-py)===1&&t?.item===item&&
    t.text===shot(key+'-text-0').text&&t.state.equals(state(to)),'EA3D Cave treasure '+key);
  }
  check(state('blade-after').equals(state('ice-before'))&&state('ice-before')[643]===43,'Fire sword before exchange');
  const empty=sourceUnequip(data,state('ice-before'),2,3).state,slot=empty.subarray(192,224).indexOf(41);
  check(slot!==-1,'Freeze sword in inventory');
  const equipped=sourceEquip(data,empty,2,3,slot);
  check(equipped.result===1&&equipped.state.equals(state('ice-after'))&&equipped.state[643]===41,'9C3C Freeze sword');
  labels.push('ice-after');
  const stops=['ice-cave','ice-hall','ice-shop','helm-2','helm-3','ice-bridge','embark'];
  labels.push(...stops);
  check(stops.map(l=>f(l)[24]).join()==='85,86,89,89,89,85,255'&&world('embark').join()==='38,30','Dwarf armory return');
  const stock=urAssets(data,[87,88,89]).shops.find(s=>s.id===242);
  const purchase=purchaseItems(data,state('helms-list'),102,2);
  check(stock.list[1]===102&&purchase.state.equals(state('purchase')),'B281 two Ice Helms');
  let armor=purchase.state;
  for(const hero of [2,3]){
   const bag=sourceUnequip(data,armor,hero,0).state;
   const result=sourceEquip(data,bag,hero,0,bag.subarray(192,224).indexOf(102));
   check(result.result===1&&result.state.equals(state('helm-'+hero))&&result.state[512+64*hero]===102,'Ice Helm '+hero);
   armor=result.state;
  }
  const paths=[
   ['outside','ice-cave','ice-hall','ice-shop','helms-list'],['helm-3','ice-bridge','embark'],
   ['embark','fire-ship','fire-coast','volcano','wind1-before'],
   ['wind1-after','wind2-before'],['wind2-after','next-floor','blade-before'],
   ['ice-after','deeper','closed-rock','open-rock','passage','fire'],
   ['fire-return','crystal'],['restored','warp-start']
  ];
  fire.walks=paths.map(path=>auditWalkingParty(data,q,path,'Fire Cave',()=>0));
  check(fire.walks.reduce((n,w)=>n+w.encounters,0)+1===q.entries.length,'Every Fire Cave encounter');
  // AA16 recomputes attack elements and armor resistances, not just
  // the equipment IDs. Verify both the field and live combat copies.
  const entry=buf(q.entries.at(-1).party),v=q.victories.at(-1),battle=buf(v.records);
  const windCount=p=>p.subarray(192,224).reduce((n,id,i)=>n+(id===178?p[224+i]:0),0);
  const uses=buf(v.uses),returned=buf(q.shots.filter(t=>t.label==='return').at(-1).party);
  for(const hero of [2,3]){
   const c=256+64*hero,e=c+256;
   const reference=sourceEquipmentStats(data,Buffer.concat([entry.subarray(c,c+64),entry.subarray(e,e+64),Buffer.alloc(64)]));
   check(entry.subarray(c+28,c+48).equals(reference.subarray(146,166)),'NES equipment stats '+hero);
  }
  fire.gear={
   attempts:[entry[417],entry[422]],
   ice:entry[416],fireResistance:[entry[426],entry[490]],
   winds:windCount(entry)-windCount(returned),
   iceMp:[0,1,3].map(i=>entry[304+64*i]-battle[7+64*i]),
   front:!(battle[179]&1),attacks:uses[8],items:uses[15]
  };
  check(entry[643]===41&&entry[645]===40&&entry[640]===102&&entry[704]===102&&
   (entry[416]&8)&&(battle[150]&8)&&[426,490].every(k=>entry[k]&16)&&
   [160,224].every(k=>battle[k]&16),'AA16 ice attack and fire resistance');
  check(windCount(entry)===2&&fire.gear.winds>0&&uses[15]>=fire.gear.winds&&uses[8]>0,'Command choices and wind consumption');
  check(fire.gear.front&&(entry[655]&1)&&[0,1].every(i=>entry[519+64*i]===2&&
   fire.gear.iceMp[i]>0&&fire.gear.iceMp[i]<=uses[i*4+1]),'Front rank and Blizzard MP at victory');
  auditFireTrigger(data,q,shot);
 }
 return {...fire,labels,landing};
}

export function auditWarpDma(pages,expected,log,prior){
 let warpFrames=0;
 // FF46 owns the presentation boundary. Debugger frame stops
 // independently check physical OAM but can miss a DMA between stops.
 const records=[...log.matchAll(/world-stars:(\d+):([0-9:,]+)/g)];
 const count=Number(records.at(-1)?.[1]);
 const stars=records.slice(-Math.ceil(count/20)).flatMap(m=>m[2].split(','));
 check(count>=112&&stars.length===count,'Complete warp DMA trace '+count);
 const digest=page=>page.reduce((h,b)=>(h*33+b)>>>0,0);
 const hashes=expected.map(digest);
 // EF can own the script before A20C resets the field clock.
 // Admit a single old page only with a physical sample of it.
 // Require the whole new sequence below.
 if(!stars[0].startsWith('1:')){
  const old=stars.shift(),[clock,hash]=old.split(':').map(Number);
  if(typeof prior==='function')prior=prior(clock);
  // Before A20C, both the fire crystal and room 217 can hold a page.
  // Prove every additional FF46 and corresponding LCD sample repeats
  // the exact same field page before testing the reset boundary.
  const held=stars[0]===old;
  while(stars[0]===old){
   const [a,b]=pages;
   check(prior&&a?.clock===clock&&buf(a.oam).equals(prior)&&
    Number.isInteger(a.frames)&&b?.frames===a.frames+1,'Held field DMA at warp entry');
   stars.shift();pages=pages.slice(1);
  }
  if(held&&pages[1]?.clock===clock){
   check(pages[0].clock===clock&&buf(pages[0].oam).equals(prior)&&
    pages[1].frames===pages[0].frames+1,'Field sample before first FF46');
   pages=pages.slice(1);
  }
  // The old DMA can be observed at the reset, or one frame before
  // it. In the latter case clock 1 can already show star 1, provided
  // the samples are contiguous and that next DMA is in the trace.
  const first=pages.findIndex(p=>p.clock===1);
  check(clock>1&&clock<=112&&stars[0].startsWith('1:')&&
   (first===0||first===1&&pages[0].clock===clock)&&prior&&digest(prior)===hash&&
   buf(pages[0].oam).equals(prior)&&
   (first===0||buf(pages[1].oam).equals(prior)||
    (Number.isInteger(pages[0].frames)&&pages[1].frames===pages[0].frames+1&&
     stars[0]==='1:'+hashes[0]&&buf(pages[1].oam).equals(expected[0]))),'Previous field DMA at warp entry');
 }
 const transitions=new Set();
 let last;
 for(const line of stars){
  const [clock,hash]=line.split(':').map(Number);
  if(warpFrames<112&&clock===warpFrames+1&&hash===hashes[warpFrames]){
   if(last===warpFrames+':'+hashes[warpFrames-1])transitions.add(clock);
   warpFrames++;
  }
  else check(warpFrames>0&&[warpFrames,warpFrames+1].includes(clock)&&hash===hashes[warpFrames-1],'Warp DMA '+line+' after '+warpFrames);
  last=line;
 }
 check(warpFrames===expected.length&&warpFrames===112,'All EF 0D pages '+warpFrames);
 auditWarpOam(pages,expected,log,transitions);
 return warpFrames;
}

export function auditWarpOam(pages,expected,log,transitions){
 // EF is already active while the previous field clock still owns OAM.
 // Start at the first star. Require the last physical page independently
 // of whether the debugger stopped between its DMA and the return DMA.
 const start=pages.findIndex(p=>p.clock===1);
 const observed=pages.slice(start);
 const last=[...log.matchAll(/world-last-star:([a-f0-9]{320})/g)].at(-1);
 const finalPage=last?buf(last[1]):observed.at(-1)?.clock===112?buf(observed.at(-1).oam):null;
 check(start>=0&&observed.length>=112&&finalPage?.equals(expected[111]),'Physical OAM through final warp frame');
 let midCopy=false;
 for(const [i,{clock,oam,frames}] of observed.entries()){
  const page=buf(oam);
  if(clock===1&&!page.equals(expected[0]))continue;
  const from=expected[clock-2],to=expected[clock-1];
  if(page.equals(to)){midCopy=false;continue;}
  if(!midCopy&&from&&page.equals(from))continue;
  // A debugger stop can land inside FF46. Both complete source DMAs
  // must already be verified in sequence. Require consecutive stops,
  // the preceding physical page and a complete final sample. Only the
  // exact new prefix followed by the old suffix is possible mid-copy.
  const before=observed[i-1],after=observed[i+1];
  // Consecutive stops can both be inside FF46. Each intermediate
  // page must be a checked prefix/suffix split at the next clock.
  // Leave midCopy set until a complete current page closes the run.
  // A stop on clock N-1 may itself precede its DMA. Accept N-2
  // only when the observer verified both consecutive DMA boundaries
  // and the sample below contains the exact N-1 suffix.
  const preceding=before&&buf(before.oam);
  check(transitions?.has(clock)&&Number.isInteger(frames)&&
   before?.frames===frames-1&&before.clock===clock-1&&
   (midCopy||preceding.equals(from)||(clock>=3&&transitions.has(clock-1)&&preceding.equals(expected[clock-3])))&&
   after?.frames===frames+1&&[clock,clock+1].includes(after.clock)&&
   page.length===160,'Warp LCD sample '+clock);
  let n=0;
  while(n<160&&page[n]===to[n])n++;
  check(n>0&&n<160&&page.subarray(n).equals(from.subarray(n)),'Warp DMA prefix '+clock);
  midCopy=true;
 }
 check(!midCopy,'Warp LCD sample without completed DMA');
}

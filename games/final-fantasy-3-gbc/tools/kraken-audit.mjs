import fs from 'node:fs/promises';
import {addTextAssets,parseTsv,glyphFor,fontMap} from './korean-text.mjs';
import {eventLines} from './battle-victory-source.mjs';
import {urText} from './ur-town.mjs';
import {textPage,windowRgb} from './text-reference.mjs';
import {screenshotRgb} from './map-pixels.mjs';
import {check} from './source.mjs';
import {stateCpu,segment} from './state-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {restoredPatterns} from './story-field-source.mjs';
import {scriptState} from './story-field-audit.mjs';
import {ariaEventState,ariaSelection} from './aria-audit.mjs';
import {krakenRoom} from './encounter-catalog.mjs';
import {sourceJobChange,sourceMenuClear,sourceEquip} from './field-jobs-source.mjs';
import {sourceEquipmentStats} from './battle-equipment-source.mjs';
import {auditWalkingParty} from './campaign-resume.mjs';
import {auditFieldMenu} from './field-menu-audit.mjs';
import {auditLandings} from './division-route.mjs';
import {vehicleGraphics,worldRegion} from './world-source.mjs';

const buf=s=>Buffer.from(s,'hex');
const flags=(data,state,world,ops)=>scriptState(data,{fieldWorld:world},state,ops);
const commands=data=>decodeEvent(data,data.readUInt16LE(0x58610+2*79)).commands;

// Compare each debugger poll against the ROM's strided 9406 -> 943E
// update. A poll inside a copy can only see an ascending prefix. If
// both polls are mid-copy, every changed byte of the intervening page
// must still be visible in the second poll.
export function auditWaterReveal(data,samples){
 const writes=[...restoredPatterns(data)];
 check(writes.length===513&&samples[0]===writes[0].toString('hex'),'94FF water pattern page');
 let count=0,partial=0,inferred=0,complete=true;
 for(const hex of samples.slice(1)){
  const observed=buf(hex),prev=writes[count];
  if(prev.equals(observed)){complete=true;continue;}
  const next=writes[++count];
  check(next&&observed.length===next.length,'Unexpected water page '+count);
  complete=next.equals(observed);
  if(complete)continue;
  const prefix=(a,b)=>{
   if(!b||b.equals(observed))return false;
   let cut=0;
   while(observed[cut]===b[cut])cut++;
   return cut>0&&a.subarray(cut).equals(observed.subarray(cut));
  };
  if(!prefix(prev,next)){
   check(prefix(next,writes[count+1])&&next.every((v,i)=>v===prev[i]||v===observed[i]),
    'Torn water update '+count);
   inferred++;count++;
  }
  partial++;
 }
 check(complete&&count===512,'All 512 water pattern writes');
 return {writes:count,samples:samples.length,partial,inferred};
}

// 3B/B5BA and B5EF change $78, leaving the previous save's $6008
// untouched. 3C/939B consumes the temporary request during C0F3.
export function waterRestoration(data,won){
 const ops=commands(data);
 const c=stateCpu(data);c.banks=[58,59,62,63];
 c.m.set(won,0x6000);c.m[0x78]=2;
 for(const t of ops){
  if(t.op===0xd9)c.call(0xb5ba);
  if(t.op===0xf2)c.m.set(flags(data,c.m.subarray(0x6000,0x6400),2,[t]),0x6000);
  if(t.op===0xde)c.call(0xb5ef);
  if(t.op===0xf9)break;
 }
 const world=c.m[0x78];
 check(world===3&&(c.m[0x6011]&128)&&c.m[0x6008]===won[8],'Restoration pending on live page 3');
 c.m[0x6011]&=127;
 const state=Buffer.from(c.m.subarray(0x6000,0x6400)),gate=ops.find(t=>t.op===0xf9).operand&63;
 return {state,world,x:data[0x890+gate],y:data[0x8d0+gate]};
}

// No field input between these pages. Only script-directed player
// steps (including the inn walk) can tick A0B1 poison.
function steps(data,party,n){
 const c=stateCpu(data);c.banks=[58,59,62,63];c.m.set(party,0x6000);
 for(let j=0;j<n;j++)c.call(0xa0b1);
 return Buffer.from(c.m.subarray(0x6000,0x6400));
}

// D247 leaves the previous direction in $20 on an FE fetch. Run the
// complete D219 sequence from the first inn dialogue up to D4, since
// counting only the dispatched C0/C2 opcodes misses both FE strides.
export function innDirections(data,ops=commands(data)){
 const c=stateCpu(data),m=c.m;
 const start=ops.find(t=>t.op===0xf1&&t.operand===40).offset-0x50010;
 const stop=ops.find(t=>t.op===0xd4).offset-0x50010;
 m[0x72]=start&255;m[0x73]=start>>8;m[0x6c]=79;m[0x78]=3;
 const dirs=[];
 for(let i=0;i<256;i++){
  if(m[0x72]+256*m[0x73]===stop&&!m[0x17])return dirs;
  m[0x76]=0;c.banks=[60,61,62,63];c.call(0xd219);
  if(m[0x20])dirs.push(m[0x20]);
 }
 throw Error('D219 did not reach the Amur recovery');
}

// The live save may still carry the earlier warp's spin bit. During
// FC80 the restored world runs D8F4 until the $19 accumulator wraps.
// FB enters the inn after that update, not at the first surface poll.
function settledSurface(data,state){
 if(!(state[47]&64))return state;
 const c=stateCpu(data);c.m.set(state,0x6000);
 for(let i=0;i<64;i++)segment(c,0xd8f4,0xd91d);
 check(!(c.m[0x602f]&64),'D904 spin end');
 return Buffer.from(c.m.subarray(0x6000,0x6400));
}

export function waterInn(data,state){
 const ops=commands(data),activated=flags(data,settledSurface(data,state),3,ops.filter(t=>t.op===0xf4));
 const walked=steps(data,activated,innDirections(data,ops).length);
 const healed=ariaEventState(data,walked,79,ops.filter(t=>[0xd4,0xd5,0xe8].includes(t.op)));
 return flags(data,healed,3,ops.slice(ops.findIndex(t=>t.op===0xe8)));
}

export function waterMage(data,state){
 const change=sourceJobChange(data,state,1,4);
 check(state[320]===8&&change.count===10&&change.check===0x70,'Thief can return to Black Mage');
 let party=sourceMenuClear(data,change.state);
 for(const [part,id] of [[0,98],[1,115]]){
  const slot=party.subarray(192,224).findIndex((item,i)=>item===id&&party[224+i]);
  check(slot>=0,'Arc still owns gear '+id);
  const gear=sourceEquip(data,party,1,part,slot);
  check(gear.result===1&&gear.state[576+part]===id,'Arc equips '+id);
  party=gear.state;
 }
 return {party,cost:change.costs[4]};
}

function records(q,sound){
 const shot=label=>{
  const hits=q.storyShots.filter(s=>s.label===label);
  check(hits.length===1,'Unique Kraken capture '+label);return hits[0];
 };
 const state=l=>buf(shot(l).state),f=l=>buf(shot(l).field);
 const xy=l=>shot(l).origin.map((o,i)=>(o+f(l)[i]+7)&255);
 const room=l=>[...f(l).subarray(0,2)].map(n=>(n+7)&63);
 const calls=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(r=>[r.op,r.arg].join('/')).join();
 return {shot,state,f,xy,room,calls};
}

// Keep the pre-battle party distinct from BB49's return state. F7
// suspends event 79, whose flag and guest updates span both sides.
export function auditWaterEvent(data,q,sound){
 const {shot,state,f,xy,room,calls}=records(q,sound);
 const ops=commands(data),site=krakenRoom(data);
 const index=q.entries.findIndex(e=>e.formation===site.formation),boss=q.entries[index];
 const turns=q.shots.filter(t=>t.label==='return'&&t.formation===site.formation);
 const entry='mini-encounter-'+index;
 check(ops[site.index].operand===site.operand&&ops[site.index+1].offset===site.resumeOffset&&
  boss&&boss.terrain===site.background&&boss.counts==='01000000'&&buf(boss.monsters)[8]===site.monster&&
  q.entries.filter(e=>e.formation===site.formation).length===1&&turns.length===1&&turns[0].result===64&&
  state(entry).equals(buf(boss.party)),'Event 79 Kraken formation, victory and F7 continuation');
 const start=state('water-intro-0'),won=buf(turns[0].party);
 const alone=ariaEventState(data,start,79,ops.filter(t=>t.op===0xee)),walked=steps(data,alone,3);
 check(start[11]===5&&alone[11]===0&&ariaSelection(data,start,'tile',site.npc)===79&&
  f(entry).readUInt16LE(28)-f('water-intro-0').readUInt16LE(28)===3,'EE00 and three ambush steps');
 const expected=Buffer.from(walked);
 for(let j=0;j<256;j+=64){
  const member=expected.subarray(256+j,320+j),gear=expected.subarray(512+j,576+j);
  const stats=sourceEquipmentStats(data,Buffer.concat([member,gear,Buffer.alloc(64)]));
  member.set(stats.subarray(0,64));gear.set(stats.subarray(64,128));
 }
 check(expected.equals(state(entry)),'AA16 exact Kraken entry after the guest leaves');
 const restored=waterRestoration(data,won);
 const {state:live,world,x,y}=restored;
 check(live.equals(state('surface'))&&f('surface')[23]===world&&xy('surface').join()===[x,y].join()&&
  !ariaSelection(data,live,'tile',site.npc),'D9, F20D, DE and F9 restore the surface and retire the altar');
 const active=flags(data,settledSurface(data,live),world,ops.filter(t=>t.op===0xf4));
 const texts=ops.filter(t=>t.op===0xf1);
 const pages=q.storyShots.filter(s=>/^water-(intro-|end-text-)/.test(s.label));
 const values=[start,alone,walked,walked,won,won,won,active,steps(data,active,1)];
 let page=0;
 for(const [i,t] of texts.entries()){
  const begin=page;
  while(pages[page]?.text===t.operand){
   const s=pages[page++];
   check(s.pc===t.offset-0x58010+2&&buf(s.state).equals(values[i])&&
    (i<4?s.frames<boss.frames:s.frames>turns[0].frames)&&
    (i<7?s.frames<shot('surface').frames:s.frames>shot('surface').frames),'Event 79 text state '+t.operand);
  }
  check(page>begin,'Event 79 missing text '+t.operand);
 }
 check(page===pages.length&&texts.length===values.length,'All water dialogue pages');
 const dirs=innDirections(data,ops);
 check(dirs.join()==='4,4,1,1,1,1,4,4,4,4,4'&&
  room('amur').join()==='4,18'&&f('amur')[24]===79,'FB inn, D219 movement and E39E to Amur');
 const end=state('amur');
 const counts=[won,live,end].map(s=>sourceJobChange(data,s,0).count);
 check(waterInn(data,live).equals(end)&&f('amur').readUInt16LE(28)-f('surface').readUInt16LE(28)===dirs.length&&
  shot('amur').pc===ops.at(-1).offset-0x58010+1&&counts.join()==='10,10,17'&&end[11]===0,
  'Inn walk, D4/D5, E8 and delayed F20A job release');
 const poisonous=s=>[258,322,386,450].some(i=>(s[i]&194)===2)?',7/22':'';
 const step=poisonous(start);
 check(calls('water-intro-0',entry)==='2/14,7/3'+step+step+',7/47,7/89,7/90'+step+',2/42','Kraken music and ambush effects');
 const shakes=ops.slice(site.index+1).flatMap((t,i,tail)=>{
  if(t.op!==0xd0&&t.op!==0xd1)return [];
  return Array(tail[i+1].op===0xfe?tail[i+1].operand:1).fill('7/'+(88+(t.op&1)));
 });
 check(calls('water-end-text-0','surface')===shakes.join()+',5/127,7/14,7/20,2/4,7/8,7/14,5/127,7/14'&&
  calls('surface','amur')==='8/127,7/19,2/6,2/6'+poisonous(live).repeat(dirs.length-1)+',7/3'+poisonous(live)+',7/19,2/6',
  'D0/D1, F8, C0F3, 939B, inn and door requests');
 return {formation:site.formation,guest:[start[11],end[11]],texts:texts.map(t=>t.operand),pages:page,
  counts,world,x,y,innSteps:dirs.length,reveal:auditWaterReveal(data,q.waterFrames)};
}

export async function dialogueWindows(data,q,local,pages,bindings=[]){
 const {text}=await addTextAssets(data,{groups:{},provenance:[]},local.dialogue,{verify:false});
 const story=parseTsv(await fs.readFile(local.text.translationDir+'/story_mes_ko.txt','utf8'));
 const lines=new Map(urText(story));
 for(const [id,key] of bindings)lines.set(id,Array.isArray(key)?
  key.map(k=>story.get(k)).join('\\n').replaceAll('~','ー'):story.get(key));
 const font=fontMap(await fs.readFile(local.text.font)),dir=q.home+'/Screenshots/';
 font.set('H',0x77);font.set('M',0x78);font.set('P',0x79);
 const files=(await fs.readdir(dir)).filter(n=>n.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 // Rebuild each window from the local script bindings and original
 // glyphs. The open field above the 64-pixel window is not sampled here.
 const blank=Buffer.alloc(160*144*3);
 let words,more=false,page=0,offset=0,pixels=0;
 for(const s of pages){
  if(s.page===1){
   check(!more,'Unfinished dialogue before '+s.label);
   const line=Array.from(eventLines(lines.get(s.text)),ch=>ch==='\n'?1:0x8000+glyphFor(ch,font));
   words=Buffer.alloc((line.length+1)*2);
   line.forEach((w,i)=>words.writeUInt16LE(w,i*2));page=offset=0;
  }else check(more,'Extra dialogue page '+s.label);
  check(s.page===++page,'Dialogue order '+s.label);
  const window=textPage(words,offset);
  more=window.more;offset=window.offset;
  const image=screenshotRgb(await fs.readFile(dir+files[s.shot]));
  const rgb=windowRgb(blank,window,text.glyphs);
  check(rgb.subarray(80*160*3).equals(image.subarray(80*160*3)),'Korean dialogue pixels '+s.label);
  pixels+=160*64;
 }
 check(!more,'Incomplete Amur dialogue');
 return pixels;
}

export async function auditKrakenCampaign(data,q,sound,local){
 const {shot,state,f,xy,room,calls}=records(q,sound);
 const event=auditWaterEvent(data,q,sound);
 event.dialoguePixels=await dialogueWindows(data,q,local,q.storyShots.filter(t=>/^water-(intro-|end-text-)/.test(t.label)));
 const rooms={cave:67,door:67,open:67,passage:81,bridge:82,water2:69,water3:70,water4:71,
  sanctum:218,mage:218,altar:218,surface:255,inn:80,amur:79,returned:79,'amur-out':255,
  'save-before':255,'save-closed':255};
 const captures=Object.keys(rooms).map(shot);
 const restored=s=>s.frames>=shot('surface').frames;
 for(const [i,s] of captures.entries()){
  const field=buf(s.field);
  check(s.flight?.submitted?.length&&(!i||captures[i-1].frames<s.frames)&&field[23]===(restored(s)?3:2)&&
   field[24]===rooms[s.label]&&!!s.world===(field[24]===255)&&buf(s.state)[11]===(restored(s)?0:5),
   'Kraken live region, room and guest '+s.label);
 }
 for(const s of q.storyShots.filter(t=>t.label.startsWith('cure-before-'))){
  const t=shot(s.label.replace('before','after'));
  check(s.frames<t.frames&&[s,t].every(p=>p.flight?.submitted?.length&&buf(p.field)[23]===2&&buf(p.state)[11]===5)&&
   f(s.label)[24]===f(t.label)[24]&&xy(s.label).join()===xy(t.label).join(),'Stationary Cure '+s.label);
  captures.push(s,t);
 }
 const labels=[...captures,shot('jobs17')].sort((a,b)=>a.frames-b.frames).map(s=>s.label);
 check(xy('resumed').join()==='201,154'&&state('resumed')[8]===2&&state('resumed')[11]===5&&
  ariaSelection(data,state('resumed'),'tile',48)===77,'Resume with Aria and crystal shard');
 function trigger(label){
  const c=stateCpu(data);c.m.set(state(label),0x6000);c.m[0x42]=f(label)[79];c.call(0x9274);
  return Buffer.from(c.m.subarray(0x6000,0x6400));
 }
 const door=trigger('door');
 check(ariaSelection(data,door,'tile',48)===77&&room('door').join()==='22,29'&&
  calls('door','open')==='7/89'&&ariaEventState(data,door,77).equals(state('open'))&&
  !ariaSelection(data,state('open'),'tile',48),'Open the seal with the shard exactly once');
 const {party,cost}=waterMage(data,state('sanctum'));
 check(room('sanctum').join()==='6,21'&&room('mage').join()==='6,21'&&
  party.equals(state('mage'))&&state('sanctum')[27]-party[27]===cost,'Arc job, equipment and capacity');
 check(room('altar').join()==='6,16'&&room('challenge').join()==='6,16'&&
  state(q.bossRest?'test-rest':'altar').equals(state('challenge'))&&
  trigger('challenge').equals(state('water-intro-0')),'Altar and first dialogue after 9274');
 const walks=[
  ['resumed','cave','door'],['open','passage','bridge','water2','water3','water4','sanctum'],
  ['mage','altar'],['returned','amur-out','save-before']
 ].map(leg=>auditWalkingParty(data,q,leg,'Kraken',()=>restored(shot(leg[0]))?0:5));
 check(walks.reduce((n,w)=>n+w.encounters,1)===q.entries.length&&
  walks.reduce((n,w)=>n+w.steps,0)===q.commands.length,'Every walk and encounter from the temple to Amur');
 const {actor,pick}=shot('jobs17').flight,amur=state('amur');
 const menu=sourceJobChange(data,amur,actor);
 check(actor===[258,322,386,450].findIndex(i=>!(amur[i]&192))&&pick===16&&
  menu.count===pick+1&&menu.state.equals(state('jobs17'))&&sourceMenuClear(data,menu.state).equals(state('returned'))&&
  shot('amur').frames<shot('jobs17').frames&&shot('jobs17').frames<shot('returned').frames,
  'Final Water job selectable and B closes the menu without changing job');
 const jobs=await auditFieldMenu(data,local,q,{actor,expected:new Map([['jobs17',{page:'list',pick}]])});
 check(jobs.choices===menu.count,'All jobs drawn');
 const live=state('surface');live[8]=event.world;
 const region=worldRegion(data,live),v=buf(shot('surface').screen.vram);
 check(vehicleGraphics(data,live).vehicles.equals(v.subarray(8704,11264))&&
  region.graphics.equals(Buffer.concat([v.subarray(4096,6144),v.subarray(2048,4096)]))&&
  region.continent.equals(v.subarray(8192,8448)),'Restored terrain, continent and vehicle tiles');
 check(region.gates[commands(data).find(t=>t.op===0xfb).operand]===80&&
  room('inn').join()==='3,4'&&state('inn').equals(settledSurface(data,state('surface')))&&calls('surface','inn')==='8/127,7/19,2/6,2/6'&&
  xy('amur-out').join()===[event.x,event.y].join()&&xy('save-before').join()==='171,183'&&
  state('save-closed')[8]===event.world,'FB to Amur and exit/save on restored world');
 const pixels=jobs.pixels+
  await auditLandings(data,worldRegion(data,state('resumed')),{home:q.home,storyShots:captures.filter(s=>!restored(s))})+
  await auditLandings(data,region,{home:q.home,storyShots:captures.filter(restored).map(s=>({...s,hideLeader:s.label==='surface'}))});
 check(pixels===labels.length*160*144,'All Kraken field and job pictures');
 const end=state('save-closed'),rows=[256,320,384,448];
 return {labels,pixels,walks,steps:q.commands.length,encounters:q.entries.length,event,jobs,
  job:{actor:1,before:8,after:party[320],cost,gear:[...party.subarray(576,578)],mp:[...party.subarray(368,384)]},
  levels:walks.at(-1).levels,hp:rows.map(i=>end.readUInt16LE(i+12)),status:rows.map(i=>end[i+2])};
}

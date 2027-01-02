import {auditWarriors,darkSteps} from './dark-audit.mjs';
import {auditFinal} from './verify-finale.mjs';
import {scriptState} from './story-field-audit.mjs';
import {animationAssets} from './battle-animation-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {fireWarpAssets} from './world-source.mjs';
import {auditWarpDma} from './fire-audit.mjs';
import {xandeOpening,xandeTrace} from './xande-source.mjs';
import {sourceEquip,sourceUnequip,sourceJobChange,sourceMenuClear} from './field-jobs-source.mjs';
import {sourceEnd} from './battle-command-source.mjs';
import {jobLeaveReference} from './battle-job-leave-source.mjs';
import {screenshotRgb} from './map-pixels.mjs';
import {summitTrace,actorPositions} from './tower-mirror-source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {statusVideoOracle} from './battle-status-video.mjs';
import {sourceColumn,sourceRow} from './battle-resident-bg.mjs';
import {makeObjectAssets} from './object-assets.mjs';
import {cgbPalette} from './field-source.mjs';
import {fieldPixels} from './exploration-pixels.mjs';
import {windowRgb,textPage} from './text-reference.mjs';
import {eventLines,eventTextHeader} from './battle-victory-source.mjs';
import {addTextAssets,parseTsv,glyphFor,fontMap} from './korean-text.mjs';
import {dogaText} from './doga-text.mjs';
import {stateCpu,segment} from './state-source.mjs';
import fs from 'node:fs/promises';
import {check} from './source.mjs';
const unpack=s=>Buffer.from(s,'hex');

export function auditMirror({data,g,party,shot,q,sound}){
 const trace=summitTrace(data,g,party('front')),end=shot('end')?.serial;
 const transfers=q.shots.filter(s=>s.label.startsWith('summit-room-')).map(s=>+s.label.slice(12));
 const pages=q.storyShots.filter(s=>s.label.startsWith('summit-text-'));
 {
  check(transfers.join()===trace.rooms.join(),'FA/FD target order '+transfers);
  check(pages.filter(s=>s.page===1).map(s=>s.text).join()===trace.pages.map(p=>p.id).join(),'F1 messages');
  check(shot('end').pc===trace.pc&&actorPositions(unpack(shot('end').part1)).join()===trace.actors.join(),'Exit PC and actors');
  check(party('front').equals(party('end')),'Mirror preserves inventory and player state');
  check(sound.requests.slice(end-trace.audio.length,end).map(r=>[r.op,r.arg]).join()===trace.audio.join(),'F8, D1, transition effects and E8CE songs');
 }
 return {trace,end,transfers,pages};
}

export function summitEntry({data,q,shot,battles,catalog},{pc,formation,state},index){
 const n=battles.indexOf(formation),e=q.entries[n],call=shot('call-'+formation),entry=shot('mini-encounter-'+n);
 check(e.formation===formation&&call.flight.index===index&&call.flight.world===3&&call.flight.resume===pc&&
  call.pc===pc&&call.state===e.party&&entry.state===e.party&&state.equals(unpack(e.party)),'Live F7 dispatch '+formation);
 const r=encounterEntryOriginal(data,formation,e.seed,state,0),stats=unpack(entry.flight.records);
 check(e.type===r.type&&e.counts===Buffer.from(r.counts).toString('hex')&&
  e.monsters===Buffer.from([...r.types,...r.ids]).toString('hex'),'A02A formation '+formation);
 // B909 retires its transient tiles before the command menu. Compare
 // actual colours to the final NES plane, independent of VRAM slot IDs.
 const boss=catalog.profiles.find(p=>p.profile===e.profile);
 const p=statusVideoOracle(data,{formation,counts:r.counts,terrain:e.terrain,back:e.type===136,bossVideo:![373,374].includes(formation),partyStatus:[0,0,0,0]});
 const b=p.extra.at(-1).ppu,vram=unpack(entry.screen.vram),pal=unpack(entry.screen.bgPalette);
 const oam=unpack(entry.screen.oam),obj=unpack(entry.screen.objPalette);
 const base=0x1840+(entry.screen.itemRaster.top&8?1024:0),top=boss.enemyYOffsets[0];
 check(boss.key[0]===formation&&(formation!==371&&formation!==377||top===4),'Boss placement '+formation);
 for(let y=top;y<top+84;y++)for(let x=0;x<160;x++){
  const dx=x-boss.enemyXOffset,sx=sourceColumn(p,dx),sy=sourceRow(p,dx,y-top);
  const page=0x2000+((sx>>8)&1)*1024,tx=(sx&255)>>3,ty=sy>>3,n=b[page+ty*32+tx]*16+(sy&7),bit=7-(sx&7);
  const pl=(b[page+0x3c0+(ty>>2)*8+(tx>>2)]>>(((ty&2)<<1)+(tx&2)))&3;
  const v=(b[n]>>bit&1)|((b[n+8]>>bit&1)<<1);
  const k=base+(y>>3)*32+(x>>3),attr=vram[k+8192],off=8192+vram[k]*16+2*(y&7);
  const shade=(vram[off]>>(7-(x&7))&1)|((vram[off+1]>>(7-(x&7))&1)<<1);
  // 374 keeps two split-colour tiles in the residual OBJ slots.
  // Compare the actual second layer too, not just the background.
  let color=pal.readUInt16LE(8*(attr&7)+2*shade);
  for(let j=128;j<160;j+=4){
   const a=x+8-oam[j+1],c=y+32-oam[j],flags=oam[j+3];
   if((a|c)>>>3||!(flags&8))continue;
   const row=8192+16*oam[j+2]+2*(flags&64?7-c:c),shift=flags&32?a:7-a;
   const dot=(vram[row]>>shift&1)|((vram[row+1]>>shift&1)<<1);
   if(dot){color=obj.readUInt16LE(8*(flags&7)+2*dot);break;}
  }
  check((attr&8)&&color===p.bgPalette.readUInt16LE(v?8*pl+2*v:0),'Boss dot '+[formation,x,y]);
 }
 return {n,r,stats};
}

export async function summitWindows({data,assets,local,photo,pages,messages,storyText,spinDraw=0}){
 const towerWords=new Map();
 if(storyText){
  const story=parseTsv(await fs.readFile(local.text.translationDir+'/story_mes_ko.txt','utf8'));
  const lines=new Map(dogaText(story)),font=fontMap(await fs.readFile(local.text.font));
  for(const {id} of messages.filter(m=>lines.has(m.id))){
   const line=Array.from(eventLines(lines.get(id)),ch=>ch==='\n'?1:0x8000+glyphFor(ch,font));
   const bytes=Buffer.alloc((line.length+1)*2);
   line.forEach((v,i)=>bytes.writeUInt16LE(v,2*i));towerWords.set(id,bytes);
  }
 }
 // Compare every OAM byte, 80 field scanlines and the complete Korean
 // window. Independently lay out uncompressed words, so a bad dictionary
 // code, a cut page or a cross-bank overrun cannot validate itself.
 const {groups,text}=await addTextAssets(data,makeObjectAssets(data,assets,{verify:false}),local.dialogue,{verify:false});
 const header=await eventTextHeader(local.text,true,data,false);
 const raw=Buffer.from(header.match(/event_return_text\[\]=\{([^}]+)\}/)[1].split(',').map(Number));
 let group=-1,page=0,offset=0,more=false,words;
 for(const s of pages){
  if(s.page===1){
   check(!more,'Incomplete previous F1');
   group++;page=offset=0;
   if(towerWords.has(s.text))words=towerWords.get(s.text);
   else{
    const [,start,length]=header.match(new RegExp('{'+s.text+',([0-9]+),([0-9]+)}')).map(Number);
    words=raw.subarray(start,start+length);
   }
  }else check(more,'Extra page '+s.label);
  const f=unpack(s.field),expected=messages[group],map=(f[23]?256:0)+f[24];
  check(s.page===++page&&s.text===expected.id&&s.pc===expected.pc&&f[24]===expected.map&&
   s.flight.hidden===expected.hidden&&actorPositions(unpack(s.part1)).join()===expected.actors.join(),'D219 actors and PC '+s.label);
  const party=unpack(s.state),leader=256+party[14],status=party[leader+2];
  const c=stateCpu(data);c.banks=[58,59,62,63];c.m.set(party,0x6000);c.m[0x78]=f[23];c.call(0x9091);
  const paletteBytes=cgbPalette([...c.m.subarray(0x3d0,0x3d8)]);
  const leaderGraphics=groups.npcGraphics[status&32?22:status&8?23:party[leader]&63];
  // Most windows hold the preceding mode-3 cutscene. With F0/F1
  // as the very first command (1 or 172), mode 1 already submitted
  // the contact page and B1EE consumed E494's face bit. Mode 2
  // reconstructs that bit from the contact slot. Use the published
  // clock, before D219 updates dialogue_frame for the text window.
  const contact=f[22]!==255&&[1,172].some(n=>s.pc===data.readUInt16LE(0x58610+2*n)-0x8000+2);
  f[19]=contact?2:3;f[73]=s.oamClock;
  if(contact)f[74]=s.oamClock;
  const picture=fieldPixels(data,{groups,world:null,leaderGraphics},{exploration:{map,paletteBytes}},
   {...s,...s.screen,hideLeader:expected.hidden,spinDraw:s.text===205?spinDraw:0,field:f.toString('hex')});
  const lcd=await photo(s);
  const window=textPage(words,offset);
  offset=window.offset;more=window.more;
  check(windowRgb(picture,window,text.glyphs).equals(lcd),'F1 scene '+s.label);
 }
 check((!more||pages.at(-1).label==='xande-dialogue'&&page===1)&&group+1===messages.length,'Final F1/F0 incomplete');
 return pages.length*160*144;
}

// Follow the actual return from Eureka. The locked tower entry (187)
// and the already-open mirror landing (156) share an upstairs exit.
export async function auditSummitJourney({data,assets,local,root,q,shot,party,atCell,sound,plan,busLog,expectDefeat=false}){
 const {groups:g}=assets,{ascent,approach,xande,weapons=[]}=plan;
 let state=party('tower-ready');
 for(const [actor,slot,id] of weapons){
  const removed=sourceUnequip(data,state,actor,slot);
  check(removed.result===0x6e,'9D9B sword removal');
  state=removed.state;
  const bag=state.subarray(192,224).indexOf(id);
  check(bag>=0,'Eureka weapon in stock '+id);
  const swap=sourceEquip(data,state,actor,slot,bag);
  check(swap.result===1&&swap.state.equals(party('summit-weapon-'+id)),'9C3C weapon '+id);
  state=swap.state;
 }
 const throughGate=Boolean(xande.exit),summitPath=xande.approach+(xande.exit??'');
 const directions=ascent.map(a=>a.path).join('')+approach+summitPath;
 const extra=darkSteps(plan);
 const steps=q.commands.slice(-directions.length-extra.length);
 check(steps.length===directions.length+extra.length,'Steps through the Dark World');
 for(const [i,d] of [...extra].entries()){
  const step=steps[directions.length+i];
  check(unpack(step.before)[24]>=205&&unpack(step.after)[4]===({U:8,D:4,L:2,R:1})[d],'Dark World step '+i);
 }
 check(unpack(steps[0].before)[24]===156,'Start at the unlocked mirror landing');
 let offset=0;
 for(const {map,path} of [...ascent,{map:203,path:approach},{map:204,path:summitPath}]){
  for(const d of path){
   const {before,after}=steps[offset++];
   check(unpack(before)[24]===map&&unpack(after)[4]===({U:8,D:4,L:2,R:1})[d],'Summit step '+offset);
  }
 }
 for(const [i,{map}] of ascent.entries()){
  const next=ascent[i+1]?.map??203,p=g.properties[256+next];
  atCell('above-'+map,next,p[0]&31,p[1]&31);
 }
 if(plan.ninjas){
  const first=q.storyShots.indexOf(shot('summit-job-0'));
  const prior=q.storyShots[first-1];
  check(prior.label==='above-196'||prior.label.startsWith('used-'),'Final healing before jobs');
  let live=unpack(prior.state);
  for(const [actor,gear]of plan.ninjas.entries()){
   const empty=sourceUnequip(data,live,actor);
   const job=sourceJobChange(data,empty.state,actor,21);
   check(job.count===22&&job.check===112&&job.costs[21]===(plan.trained?0:40)&&job.state[272+64*actor]===(plan.trained?98:0),'Summit Ninja eligibility '+actor);
   live=sourceMenuClear(data,job.state);
   for(const [slot,id]of gear){
    const k=live.subarray(192,224).indexOf(id);
    check(k>=0,'Available item '+id);
    const equip=sourceEquip(data,live,actor,slot,k);
    check(equip.result===1,'Ninja gear '+id);
    live=equip.state;
   }
   check(live.equals(party('summit-job-'+actor)),'Job, capacity and equipment '+actor);
  }
  check(live.equals(party('summit-ready')),'Four Ninjas at the summit');
 }
 atCell('front',203,9,8);atCell('end',204,7,28);atCell('audience',204,7,11);
 check(party('summit-ready').equals(party('front'))&&party('audience').equals(party('end')),'Party on both approaches');
 const {trace,end,transfers,pages}=auditMirror({data,g,party,shot,q,sound});
 const opening=xandeOpening(data,g,party('audience')),site=opening.site;
 let cursor=end;
 for(const [op,arg]of opening.audio){
  const i=sound.requests.findIndex((r,j)=>j>=cursor&&r.op===op&&r.arg===arg);
  check(i>=0&&i<shot('call-371').serial,'Event 172 audio '+op+'/'+arg);
  cursor=i+1;
 }
 const battles=q.entries.map(e=>e.formation);
 const catalog=JSON.parse(await fs.readFile(root+'/encounter-resources.json','utf8'));
 const {n,stats}=summitEntry({data,q,shot,battles,catalog},site,1);
 const returned=q.shots.filter(s=>s.label==='return')[n],resume=shot('xande-return');
 const outcome=shot('xande-outcome').flight,records=unpack(outcome.party);
 const final=q.victories.filter(s=>s.label==='campaign-'+n);
 check(final.length===1&&final[0].resume===site.pc&&final[0].frames===shot('xande-outcome').frames&&
  unpack(final[0].records)[816]===64&&unpack(final[0].records).subarray(0,256).equals(records),
  'One terminal snapshot at the scripted victory');
 const exit=sourceEnd(data,371,outcome.result).at(-1);
 check((throughGate?battles[n+1]===377:n===battles.length-1)&&stats.readUInt16LE(259)===21000&&stats.readUInt16LE(261)===21000&&
  q.roundShots.some(s=>s.formation===371)&&shot('xande-menu').frames<shot('xande-outcome').frames,'Live Xande battle');
 check(exit.request===9&&exit.result===64&&returned.result===64&&returned.formation===371&&outcome.result===64&&
  returned.party===resume.state&&resume.flight.owner===172&&resume.flight.active,'FA7C returns control to event 172');
 // 0173 bypasses BB49. Compare all 1024 bytes, including experience,
 // inventory, money, equipment and KO state, after the 811C copy.
 const leave=jobLeaveReference(data,{state:site.state,records,battle:371,result:64});
 check(leave.state.equals(party('xande-return')),'811C without normal rewards');
 for(const k of [0,64,128,192]){
  check(stats.subarray(k+3,k+7).equals(site.state.subarray(268+k,272+k)),'AA00 live HP '+k);
 }
 const files=(await fs.readdir(q.home+'/Screenshots')).filter(n=>n.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 const photo=async s=>screenshotRgb(await fs.readFile(q.home+'/Screenshots/'+files[s.shot]));
 const dialogue=q.storyShots.filter(s=>s.label.startsWith('audience-text-'));
 const held=shot('xande-dialogue');
 // D8F4 advances on sprite draws, not on LCD frames. F1 can freeze
 // the page before the 64th draw. A completed spin resets the field
 // counter to zero. Reconstruct the NES flag at that exact boundary.
 const spin=stateCpu(data);
 spin.banks=[58,59,62,63];spin.m.set(leave.state,0x6000);
 if(leave.state[47]&64){
  const submitted=unpack(held.field)[69]||64;
  check(submitted>=unpack(resume.field)[69]&&submitted<=64,'D8F4 draw count');
  for(let i=0;i<submitted;i++)segment(spin,0xd8f4,0xd91d);
 }
 const song=sound.requests[resume.serial-1];
 check(held.frames>=resume.frames+60&&held.page===1&&held.text===205&&party('xande-dialogue').equals(Buffer.from(spin.m.subarray(0x6000,0x6400)))&&
  song.op===2&&song.arg===37&&song.tick<unpack(q.audio.at(-1).consumed).readUInt32LE(0),
  'Return song consumed before the next input');
 // Finish the same D8F4 sequence before comparing the next F7. A
 // frozen mid-spin F1 snapshot is not the party passed to battle.
 if(leave.state[47]&64)for(let i=unpack(held.field)[69]||64;i<64;i++)segment(spin,0xd8f4,0xd91d);
 const ref=xandeTrace(data,g,party('audience'),{afterXande:Buffer.from(spin.m.subarray(0x6000,0x6400))});
 const tail=q.storyShots.filter(s=>s.label.startsWith('cloud-text-'));
 const messages=throughGate?ref.pages:ref.pages.slice(0,opening.pages.length+1);
 const textPixels=await summitWindows({data,assets,local,photo,pages:[...pages,...dialogue,held,...tail],
  messages:[...trace.pages,...messages],storyText:true,spinDraw:unpack(held.field)[69]});
 const portalLog=plan.credits?busLog.replaceAll('world-star','final-star').replaceAll('world-last-star','final-last-star')
  .replaceAll('portal-stars','world-stars').replaceAll('portal-last-star','world-last-star'):busLog;
 const cloud=throughGate?auditCloudJourney({data,q,shot,party,battles,catalog,ref,atCell,end,sound,busLog:portalLog}):undefined;
 let dark;
 if(plan.guardians||plan.sealed){
  const returns=q.shots.filter(s=>s.label==='return');
  const auditEntry=(site,index)=>summitEntry({data,q,shot,battles,catalog},site,index);
  const args={data,g,q,shot,party,atCell,sound,battles,returns,auditEntry,campaign:true};
  const branch=plan.guardians?await auditWarriors({...args,guardians:plan.guardians,photo}):
   auditFinal({...args,fights:battles.slice(0,-1),
    incomplete:true,defeat:true,enemySounds:animationAssets(data).tables.sounds,busLog});
  if(plan.credits){
   const finale=auditFinal({...args,q:{...q,warpTiles:q.finalTiles,warpPages:q.finalPages},fights:battles.slice(0,-1),
    incomplete:false,defeat:expectDefeat,enemySounds:animationAssets(data).tables.sounds,busLog});
   if(expectDefeat){
    const windows=await summitWindows({data,assets,local,photo,pages:finale.pages,messages:finale.messages,storyText:true});
    console.log({windows,defeatFrames:shot('final-defeat').frames-q.entries.at(-1).frames});
   }else{
    if(plan.selfCare){
     const used=q.roundShots.filter(t=>t.formation===376).map(t=>unpack(t.call))
      .filter(c=>c[0]===20&&c[1]<4&&c[6]===168);
     const count=label=>{
      const p=party(label);let total=0;
      for(let i=192;i<224;i++)if(p[i]===168)total+=p[i+32];
      return total;
     };
     check(used.length>0&&used.every(c=>c[2]===c[1]&&c[4]===(128>>c[1]))&&
      count('before-cloud')-count('after-cloud')===used.length,'Self-targeted Elixirs and final bag');
    }
    console.log('DC verified',await (await import('./verify-epilogue.mjs')).verifyEpilogue(data,local.text,q.storyShots));
    const tour=await (await import('./verify-homecoming.mjs')).auditHomecoming(data,g,q,sound,busLog);
    console.log('DD verified',await (await import('./verify-roll.mjs')).verifyRoll(data,local,q));
    const windows=await summitWindows({data,assets,local,photo,pages:[...finale.pages,...tour.pages],
     messages:[...finale.messages,...tour.messages],storyText:true});
    console.log({windows,finalFrames:returns.at(-1).frames-q.entries.at(-1).frames});
   }
  }
  const pixels=await summitWindows({data,assets,local,photo,pages:branch.pages,messages:branch.messages,storyText:true});
  dark={steps:extra.length,pixels,branches:branch.branches,formation:branch.formation,beams:branch.beams};
 }
 const start=shot('tower-ready').frames;
 const ordinary=q.entries.filter(e=>e.frames>start&&e.frames<q.entries[n].frames);
 check(ordinary.length>0&&ordinary[0].party===state.toString('hex'),'First upper-floor encounter inherits equipment');
 return {steps:offset,ordinary:ordinary.length,transfers,textPixels,mirrorPages:pages.length,audiencePages:dialogue.length,
  cloud,dark,xandeFrames:returned.frames-q.entries[n].frames,hp:[0,64,128,192].map(k=>records.readUInt16LE(k+3))};
}

export function auditCloudPresentation({q,shot,flow,sound,enemySounds}){
 const formation=377;
 let beams=0;
 const loss=shot('cloud-loss'),animation=flow.find(e=>e.request===3);
 const beam=shot('cloud-beam'),effect=unpack(beam.flight.animation),oam=unpack(beam.flight.oam);
 check((shot('cloud-attack').flight.actor&128)&&effect[0]===20&&effect[3]===66&&
  oam[92]>8&&oam[92]<160&&oam[93]>0&&oam[93]<168,'0179 visible beam OBJ');
 check(loss.flight.message===0x63c&&unpack(loss.flight.action)[9]===animation.message&&
  !animation.waitA&&sound.requests.slice(loss.serial,shot('revived').serial).some(r=>r.op===2&&r.arg===animation.song),'0179 attack, message and requiem');
 const turns=q.roundShots.filter(t=>t.formation===formation);
 for(const [j,turn] of turns.entries()){
  const call=unpack(turn.call),enemy=unpack(turn.enemy);
  if(!(call[1]&128))continue;
  check(enemy[4]===enemy[6],'9E31 restores the high HP byte on enemy turn '+j);
  if(call[0]!==20)continue;
  const spell=call[6]-128,next=turns[j+1]?.request??loss.serial;
  check(spell===66&&sound.requests.slice(turn.request,next).some(r=>r.op===7&&r.arg===(enemySounds[spell]&127)),'0179 beam SFX '+j);
  beams++;
 }
 check(beams>0,'Cloud used the original beam');
 return beams;
}

export function auditDarkGate({data,q,shot,party,ref,end,sound,busLog}){
 const gate=q.shots.filter(s=>s.label.startsWith('portal-room-')).map(s=>+s.label.slice(12));
 check(gate.join()===ref.rooms.join()&&shot('dark-world').pc===ref.pc,'Event 96 rooms and exit');
 check(shot('revived').pc===ref.scene.pc&&party('revived').equals(ref.revived)&&
  actorPositions(unpack(shot('revived').part1)).join()===ref.scene.actors.join(),'D219 resurrection, party and remaining witnesses');
 check(party('dark-world').equals(party('dark-return')),'Control restored after 96');
 let serial=end;
 for(const [op,arg] of ref.audio){
  const i=sound.requests.findIndex((r,j)=>j>=serial&&r.op===op&&r.arg===arg);
  check(i>=0&&i<shot('dark-world').serial,'Script audio '+op+'/'+arg);
  serial=i+1;
 }
 // Room 73 uses the same A20C stars as the Fire crystal. F2 7E
 // precedes EF 0D. E244 draws once, then D8D3 takes the remaining
 // spin poses from $F0. Keep A20C's star trajectory for every frame.
 const portal=decodeEvent(data,data.readUInt16LE(0x58610+2*96)).commands;
 const facing=portal.findLast(c=>c.op>=0xc4&&c.op<=0xc7);
 const direction=data[0x761da+(facing.op&3)];
 const warp=fireWarpAssets(data,direction),spin=stateCpu(data),regs=spin.m;
 check(unpack(q.warpTiles).equals(warp.tiles),'Portal overlap patterns');
 regs[0x2d]=1;regs[0x33]=direction;regs[0x602f]=64;
 for(let i=0;i<=warp.oam.length;i++){
  regs[0x26]=0;regs[0xf0]=i;spin.y=0;spin.call(0xd8d3);
  check(regs[0x26]===16&&!!(regs[0x602f]&64)===(i<63),'D8D3 pose '+i);
  if(!i)continue;
  for(let j=0;j<16;j+=4){
   const [y,t,a,x]=regs.subarray(512+j,516+j);
   warp.oam[i-1].set([y-31,x-32,t+192,10+(a&1)+((a&192)>>1)+((a&32)<<2)],j);
  }
 }
 // The field DMA preceding EF shows just this character facing C6.
 // The same unrotated pose reappears after D8D3 clears switch 126.
 const priorPage=Buffer.alloc(160);warp.oam.at(-1).copy(priorPage,0,0,16);
 const warpFrames=auditWarpDma(q.warpPages,warp.oam,busLog,priorPage);
 return {gate,warpFrames};
}

function auditCloudJourney({data,q,shot,party,battles,catalog,ref,atCell,end,sound,busLog}){
 const site=ref.sites[1],ops=decodeEvent(data,data.readUInt16LE(0x58610+2*172)).commands;
 const index=ops.findIndex(c=>c.op===247&&c.operand+256===377);
 check(site.formation===377&&ops[index+1].op===242&&ops[index+1].operand===126,'Second F7 then F2 7E');
 const {n,stats}=summitEntry({data,q,shot,battles,catalog},site,index);
 const returned=q.shots.filter(s=>s.label==='return')[n],resume=shot('cloud-return');
 const outcome=shot('cloud-outcome'),last=unpack(outcome.flight.party);
 const flow=sourceEnd(data,377,outcome.flight.result),exit=flow.at(-1);
 check(q.boots===1&&n===battles.indexOf(371)+1&&stats.readUInt16LE(259)===65000&&stats.readUInt16LE(261)===65000&&
  shot('cloud-menu').frames<shot('cloud-beam').frames&&shot('cloud-beam').frames<outcome.frames,'First Cloud encounter');
 check(outcome.flight.result===128&&exit.request===9&&exit.result===0&&returned.formation===377&&returned.result===0&&
  resume.flight.result===0&&resume.flight.owner===172&&resume.flight.active,'FA7C scripted loss resumes D219');
 // 0179 skips 8306. By the first field snapshot D219 has already
 // executed F2 7E. No fallen battle records or rewards may leak out.
 const expected=scriptState(data,{fieldWorld:3},site.state,[ops[index+1]]);
 check(returned.party===resume.state&&expected.equals(party('cloud-return')),'0179 no party writeback');
 const revived=party('revived'),hp=[];
 for(const k of [0,64,128,192]){
  const p=k+256;
  check(stats.subarray(k+3,k+7).equals(site.state.subarray(p+12,p+16)),'377 inherits HP '+k);
  check((last[k+1]&128)&&!last.readUInt16LE(k+3),'0179 fallen member '+k);
  hp.push(revived.readUInt16LE(p+12));
  check(!revived[p+2]&&hp.at(-1)>0&&hp.at(-1)===revived.readUInt16LE(p+14)&&
   revived.subarray(p+48,p+64).every((v,j)=>j%2||v===revived[p+49+j]),'E8 00 HP, MP and status '+k);
 }
 const beams=auditCloudPresentation({q,shot,flow,sound,enemySounds:animationAssets(data).tables.sounds});
 atCell('revived',204,7,11);atCell('portal',204,7,8);
 for(const label of ['dark-world','dark-return','dark-idle']){
  atCell(label,205,16,12);
  check(party(label).equals(revived),'Party after revival '+label);
 }
 const {gate,warpFrames}=auditDarkGate({data,q,shot,party,ref,end,sound,busLog});
 return {beams,hp,gate,warpFrames,frames:returned.frames-q.entries[n].frames};
}

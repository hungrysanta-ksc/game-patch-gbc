// Load the party after the two actual door events, preserving its
// completed gate, carried equipment and flags. AE5C sets the location
// outside the tower; no scripted landings are injected during the climb.
import {towerPaths} from './story-field-source.mjs';
import {summitTrace,actorPositions} from './tower-mirror-source.mjs';
import {xandeTrace} from './xande-source.mjs';
import {auditFinal} from './verify-finale.mjs';
import {darkTrace} from './dark-source.mjs';
import {darkGuardians} from './encounter-catalog.mjs';
import {sourceFieldCast} from './field-jobs-source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {sourceEnd} from './battle-command-source.mjs';
import {animationAssets} from './battle-animation-source.mjs';
import {statusVideoOracle} from './battle-status-video.mjs';
import {sourceColumn,sourceRow} from './battle-resident-bg.mjs';
import {makeObjectAssets} from './object-assets.mjs';
import {cgbPalette} from './field-source.mjs';
import {screenshotRgb} from './map-pixels.mjs';
import {fieldPixels} from './exploration-pixels.mjs';
import {windowRgb,textPage} from './text-reference.mjs';
import {eventLines,eventTextHeader,victoryReference} from './battle-victory-source.mjs';
import {jobLeaveReference} from './battle-job-leave-source.mjs';
import {screen} from './battle-screen.mjs';
import {addTextAssets,parseTsv,glyphFor,fontMap} from './korean-text.mjs';
import {dogaText} from './doga-text.mjs';
import {decodeEvent} from './registry-core.mjs';
import fs from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ROOT,input,hash,check} from './source.mjs';
import {stateCpu,sourceSeal,sourceValid} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {campaign,worldRegion,fireWarpAssets} from './world-source.mjs';
import {auditWarpDma} from './fire-audit.mjs';
import {auditLandings} from './division-route.mjs';

const {data,local}=await input(),dir=ROOT+'/build/scene-paired';
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const prior=await read(process.argv[2]),reuse=process.argv.includes('--reuse');
const argus=process.argv.find(v=>v.startsWith('--argus='))?.slice(8);
const unpack=s=>Buffer.from(s,'hex');
const first=await read(argus),edge=first.storyShots.find(s=>s.label==='edge');
const a=unpack(edge.field),xy=edge.origin.map((o,i)=>(o+a[i])&255);
check(first.done&&edge.world&&xy.join()==='120,59'&&a[79]===4,'Argus checkpoint');
const resume={state:sourceSeal(data,unpack(edge.state),[0,4,...xy]),counter:Buffer.from([a[14],a[15],a[76]])};
const {bytes,file:rom,symbols:all}=await campaign(data,{resume}),romSha256=hash(bytes),image=rom.split('/').at(-1);
// Concurrent routes get their own SRAM and captures. Never truncate
// the shared image while another emulator has the same ROM open.
if(!reuse)try{await fs.writeFile(rom,bytes,{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;}
check(hash(await fs.readFile(rom))===romSha256&&!((await readRegion(ROOT,'paired')).stats.staleSources.length),'Use the current paired route');


const finale=process.argv.includes('--finale'),incomplete=process.argv.includes('--incomplete');
const pause=Number(process.argv.find(v=>v.startsWith('--pause='))?.slice(8)??0);
check(Number.isInteger(pause)&&pause>=0&&pause<=1800&&(finale||!pause),'--pause=0..1800 is available with --finale');
// Only the assertions differ. A delayed final step is normal input,
// and the same captured run can never validate both outcomes.
const expectDefeat=process.argv.includes('--expect-defeat');
// Battle RNG includes the live field phase. Even an immediate final
// step can lose. Keep the assertion explicit for both input schedules.
check(!expectDefeat||(finale&&!incomplete),'Use --expect-defeat with --finale for formation 376 only');
const defeat=incomplete||expectDefeat;
const reverseGuardians=process.argv.includes('--reverse-guardians');
const dark=reverseGuardians||process.argv.includes('--guardians');
const isolate=process.argv.includes('--events-only'),xande=dark||process.argv.includes('--xande');
const tactic=process.argv.find(v=>v.startsWith('--tactic='))?.slice(9);
const partyPath=process.argv.find(v=>v.startsWith('--party='))?.slice(8);
check((!tactic&&!partyPath)||(xande&&tactic==='sages'&&partyPath),'Use --xande --party=<NES save> --tactic=sages');
check(!incomplete||finale,'Use --incomplete with --finale');
check(!finale||(!xande&&!isolate&&!tactic&&!partyPath),'Supply a completed guardian route without other options');
const previous=finale?prior.storyShots.find(s=>s.label===(incomplete?'dark-return':'all-free')):prior.storyShots.at(-1);
check(previous,'Missing tower route checkpoint');
const state=unpack(previous.state);
if(finale){
 const pos=unpack(previous.field);
 check(prior.done&&prior.boots===1&&pos[23]===3&&pos[24]===205&&pos[0]===9&&pos[1]===5&&
  (state[39]&120)===(incomplete?0:120)&&(state[43]&120)===(incomplete?0:120),'Unaltered dark hub checkpoint');
}else check(prior.done&&prior.boots===1&&previous.label==='up'&&unpack(previous.field)[24]===188&&
 !(state[160]&16)&&!(state[179]&1)&&![163,157].some(k=>state.subarray(192,224).includes(k)),
 'Supply both completed key uses');
const gate=data[0x4010+442*16+11]&63;
const at=[data[0x890+gate],data[0x8d0+gate]];
if(partyPath){
 // A separate combat fixture for the summit. Only the character,
 // equipment, spell and skill pages come from slot one. The earlier
 // campaign owns both accepted keys, the bag and every event flag.
 const original=(await fs.readFile(partyPath)).subarray(0,1024);
 check(original.length===1024&&sourceValid(data,original,1),'AE97 NES party slot one');
 check([1,3].every(i=>original[256+64*i]===20&&(original[526+64*i]&64)&&original[318+64*i]),'Two Sages with learned eighth-tier summons and MP');
 original.copy(state,256,256,1024);
}
const supplied=sourceSeal(data,state,[3,0,...at.map(v=>v-7)]);
check(sourceValid(data,supplied,2)&&state.subarray(32).equals(supplied.subarray(32)),'Carried state');
const battery=Buffer.alloc(32768,255);supplied.copy(battery,1024);

const out=dir+'/summit-'+(pause?'read-'+pause+'-':'')+(finale?incomplete?'incomplete-':'finale-':'')+(tactic?'sage-':'')+(reverseGuardians?'reverse-guardians-':dark?'guardians-':xande?'xande-':'')+(isolate?'events-':'')+romSha256.slice(0,12),output=out+'/result.json',config=out+'/boot.json';
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/summit-');
if(!reuse){
 await fs.mkdir(home+'/Saves');
 await fs.writeFile(home+'/Saves/'+image.replace('.gbc','.srm'),battery);
}
const symbols=Object.fromEntries(Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535).map(([k,v])=>[k.slice(1),v]));
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit=(finale?'local finaleAudit=true\nlocal warpEvent=101\n':'')+(dark?'local warriorAudit=true\n':'')+(xande?'local towerAudit=true\nlocal towerDestination=205\nlocal warpEvent=96\n':'')+'local bossFormation=83\nlocal journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
const runner=out+'/probe',dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
console.log(out);
await fs.mkdir(out,{recursive:true});
const run=promisify(execFile);
if(!reuse)await run(local.dotnet,['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config'],{env});

const {up,guardians,finale:route}=towerPaths(data,dark||finale,finale);
if(reverseGuardians)guardians.reverse();
const ascent=up.map((path,i)=>({map:[187,188,189,193,192,190,191,195,196][i],path}));
const summit={approach:'U'.repeat(17),exit:'UUU'};
const spec={towerMirror:finale?{finale:route,isolate,pause}:{ascent,isolate,approach:'UUUUUULLUUUURRUU',...(xande?{xande:summit}:{}),...(dark?{guardians}:{})},
 tozus:{dark:[]},paired:true,worldBoot:2,journey:'surface',towerBattles:true,wait:0,dll,home,rom,symbols,romSha256,
 dllSha256:hash(await fs.readFile(dll)),runnerSha256:hash(await fs.readFile(runner+'/VerifyDungeon.dll')),auditPath,audit,output};
if(!reuse){
 await fs.writeFile(config,JSON.stringify(spec));
 try{await run(local.dotnet,[runner+'/VerifyDungeon.dll',config],{cwd:ROOT,env,timeout:4*60*60*1000,maxBuffer:8e6});}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
}
check(JSON.stringify(await read(config))===JSON.stringify(spec),'Verification configuration');
const q=await read(output),shot=label=>q.storyShots.find(s=>s.label===label);

const boot=Buffer.from(supplied);
for(let n=0;n<4;n++){
 boot[14]=(boot[14]+64)&255;
 if(!(boot[258+boot[14]]&192))break;
}
check(q.done&&q.romSha256===romSha256&&q.boots===1&&q.home===home&&shot('start').state===boot.toString('hex'),'Probe boot');
check(q.stack.untouched>32&&(!q.entries.length||q.stack.guard==='a7'.repeat(16)),'DE00 stack mark and DDF0 battle guard');
const busLog=await fs.readFile(output+'.audit.log','utf8');
const sound=await auditJourneyAudio(data,dir,q,busLog);
const summary={frames:q.frames,stack:q.stack.untouched,requests:sound.requests.length,
 sfx:sound.requests.filter(r=>r.op===7).length,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs};

console.log({...summary,steps:q.commands.length,isolate,home});
const field=name=>unpack(shot(name).field),party=name=>unpack(shot(name).state);

const w=worldRegion(data,supplied),assets=makeMapAssets(data,{verify:false}),{groups:g}=assets;
const atCell=(label,map,x,y)=>{
 const f=field(label),s=shot(label);
 const xy=s.world?s.origin.map((o,i)=>(o+f[i]+7)&255):[(f[0]+7)&63,(f[1]+7)&63];
 check(f[23]===3&&f[24]===map&&xy.join()===[x,y].join(),'Location '+label);
};

atCell('start',255,...at);
if(!finale){
 atCell('entered',187,15,27);
 for(const [i,{map}] of ascent.entries()){
  const next=ascent[i+1]?.map??203,p=g.properties[256+next];
  atCell('above-'+map,next,p[0]&31,p[1]&31);
 }
 atCell('front',203,9,8);atCell('end',204,7,28);
}
// Recheck movement with the actual per-room encounter rates. Only
// --events-only clears them on the tower and crystal approaches in the local probe.
const cpu=stateCpu(data),m=cpu.m,fights=[];
const reverse=path=>Array.from(path,d=>({U:'D',D:'U',L:'R',R:'L'})[d]).reverse().join('');
const directions=finale?route.hub+route.bridge+route.approach.slice(0,-1):'U'+ascent.map(a=>a.path).join('')+spec.towerMirror.approach+(xande?summit.approach+summit.exit:'')+
 guardians.map(({path,hub})=>hub+path+'UUUUUUUU'+'D'.repeat(10)+'DU'+'U'.repeat(10)+'D'.repeat(10)+reverse(hub+path)).join('');
check(q.commands.length===directions.length,'Tower steps');
let rolls=0;
for(const [i,step] of q.commands.entries()){
 const a=unpack(step.before),b=unpack(step.after),map=a[24],index=256+map;
 check(a[23]===3&&step.speed===1&&b[4]===({U:8,D:4,L:2,R:1})[directions[i]],'Motion '+i);
 if(map===255)continue;
 const x=(b[0]+7)&63,y=(b[1]+7)&63,tile=g.layout[g.selection[index][0]][32*y+x];
 const prop=g.collision[g.properties[index][0]>>5][2*tile];
 check(x===b[11]&&y===b[12]&&tile!==undefined,'Tower tile '+i);
 if(prop&128)continue;
 m[0xa5]=a[6];cpu.a=m[0x44]=prop;cpu.call(0xe3b4);
 check(!(cpu.p&1)&&m[0xa5]===b[6],'E3B4 collision '+i);
 const rate=isolate&&((map>=187&&map<=196)||dark&&[205,206,210,211,212].includes(map))?0:data[0x73e10+index];
 check(a[25]===rate,'E8AA rate '+map);
 if(!(prop&64))continue;
 m[0x78]=3;m[0x48]=map;m[0xf8]=rate;m[0x6c]=m[0xab]=0;
 m[0xf5]=a[14];m[0xf6]=a[15];m[0xf7]=a[76];m[0x6a]=a[77];cpu.call(0xbdb9);
 check(m[0xf5]===b[14]&&m[0xf6]===b[15]&&m[0xf7]===b[76]&&m[0x6a]===b[77]&&m[0xab]===b[10],'BDB9 '+map);
 if(b[10]===32)fights.push(256+b[77]);
 rolls++;
}
const battles=q.entries.map(e=>e.formation),returns=q.shots.filter(s=>s.label==='return');
const scripted=xande?[371,377,...guardians.map(a=>372+a.index)]:[];
if(!finale)check(battles.filter(f=>scripted.includes(f)).join()===scripted.join()&&battles.filter(f=>!scripted.includes(f)).join()===fights.join()&&
 returns.map(s=>s.formation).join()===battles.join()&&
 returns.every(s=>s.result===(s.formation===377?0:64)),'Ascent battles and returns');

const trace=finale?null:summitTrace(data,g,party('front')),end=shot('end')?.serial;
const transfers=q.shots.filter(s=>s.label.startsWith('summit-room-')).map(s=>+s.label.slice(12));
const pages=q.storyShots.filter(s=>s.label.startsWith('summit-text-'));
if(!finale){
 check(transfers.join()===trace.rooms.join(),'FA/FD target order '+transfers);
 check(pages.filter(s=>s.page===1).map(s=>s.text).join()===trace.pages.map(p=>p.id).join(),'F1 messages');
 check(shot('end').pc===trace.pc&&actorPositions(unpack(shot('end').part1)).join()===trace.actors.join(),'Exit PC and actors');
 check(party('front').equals(party('end')),'Mirror preserves inventory and player state');
 check(sound.requests.slice(end-trace.audio.length,end).map(r=>[r.op,r.arg]).join()===trace.audio.join(),'F8, D1, transition effects and E8CE songs');
}
const messages=trace?[...trace.pages]:[],towerWords=new Map();
const files=(await fs.readdir(home+'/Screenshots')).filter(n=>n.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
const photo=async s=>screenshotRgb(await fs.readFile(home+'/Screenshots/'+files[s.shot]));
const catalog=xande||finale?await read(dir+'/encounter-resources.json'):null;
const enemySounds=xande||finale?animationAssets(data).tables.sounds:null;
function auditEntry({pc,formation,state},index){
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
if(finale){
 const branch=auditFinal({data,g,q,shot,party,atCell,sound,fights,returns,auditEntry,incomplete,defeat,enemySounds,busLog});
 pages.push(...branch.pages);messages.push(...branch.messages);
 if(!defeat){
  console.log('DC verified',await (await import('./verify-epilogue.mjs')).verifyEpilogue(data,local.text,q.storyShots));
  const tour=await (await import('./verify-homecoming.mjs')).auditHomecoming(data,g,q,sound,busLog);
  pages.push(...tour.pages);messages.push(...tour.messages);
  console.log('DD verified',await (await import('./verify-roll.mjs')).verifyRoll(data,local,q));
 }
}
if(xande){
 atCell('audience',204,7,11);atCell('revived',204,7,11);atCell('portal',204,7,8);
 atCell('dark-world',205,16,12);atCell('dark-return',205,16,12);
 check(party('audience').equals(party('end')),'Summit approach');
 const [afterXande,afterCloud]=returns.slice(battles.indexOf(371),battles.indexOf(371)+2).map(s=>unpack(s.party));
 const ref=xandeTrace(data,g,party('audience'),{afterXande,afterCloud});
 const commands=decodeEvent(data,data.readUInt16LE(0x58610+2*172)).commands;
 const sites=commands.flatMap((op,i)=>op.op===247?[i]:[]);
 check(sites.length===2&&ref.sites.length===2,'Event 172 F7 count');
 let beams=0;
 for(const [i,{pc,formation,state}] of ref.sites.entries()){
  const {n,r,stats}=auditEntry({pc,formation,state},sites[i]);
  const outcome=shot(i?'cloud-outcome':'xande-outcome'),last=unpack(outcome.flight.party);
  const flow=sourceEnd(data,formation,outcome.flight.result),exit=flow.at(-1);
  check(exit.request===9&&exit.result===returns[n].result&&outcome.flight.result===(i?128:64),'FA7C return '+formation);
  if(!i&&tactic==='sages')for(const actor of [1,3]){
   const offset=318+64*actor;
   check(afterXande[offset]<state[offset]&&q.roundShots.some(t=>{
    const call=unpack(t.call);
    return t.formation===formation&&call[0]===20&&call[1]===actor;
   }),'Live Sage summon and MP '+actor);
  }
  for(const k of [0,64,128,192]){
   const p=k+256;
   check(stats.subarray(k+3,k+7).equals(state.subarray(p+12,p+16)),'AA00 HP '+formation);
   if(!i){
    check(afterXande.readUIntLE(p+3,3)===state.readUIntLE(p+3,3)&&afterXande[p+2]===(last[k+1]&254)&&
     afterXande.readUInt16LE(p+12)===last.readUInt16LE(k+3)&&
     last.subarray(k+7,k+15).every((v,j)=>v===afterXande[p+48+2*j]),'0173 no rewards, commit HP/MP/status '+k);
   }else{
    check((last[k+1]&128)&&!last.readUInt16LE(k+3),'0179 fallen member '+k);
    check(afterCloud.subarray(p,p+64).equals(state.subarray(p,p+64)),'0179 no party copy '+k);
   }
  }
  if(i){
   const loss=shot('cloud-loss'),animation=flow.find(e=>e.request===3);
   check(shot('cloud-attack')&&loss.flight.message===0x63c&&unpack(loss.flight.action)[9]===animation.message&&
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
  }
 }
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
 const dialogue=q.storyShots.filter(s=>s.label.startsWith('audience-text-'));
 check(dialogue.filter(s=>s.page===1).map(s=>s.text).join()===ref.pages.map(p=>p.id).join(),'Xande F1 sequence');
 pages.push(...dialogue);messages.push(...ref.pages);
 if(dark){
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
  console.log({guardians:guardians.map(({index})=>sites[index].formation),notices,heals});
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
 console.log({summitBattles:ref.sites.map(s=>s.formation),beams,gate,warpFrames,scriptRequests:ref.audio.length,xandePages:dialogue.length});
}
if(xande||finale){
 const story=parseTsv(await fs.readFile(local.text.translationDir+'/story_mes_ko.txt','utf8'));
 const lines=new Map(dogaText(story)),font=fontMap(await fs.readFile(local.text.font));
 for(const {id} of messages.filter(m=>lines.has(m.id))){
  const line=Array.from(eventLines(lines.get(id)),ch=>ch==='\n'?1:0x8000+glyphFor(ch,font));
  const bytes=Buffer.alloc((line.length+1)*2);
  line.forEach((v,i)=>bytes.writeUInt16LE(v,2*i));towerWords.set(id,bytes);
 }
}
const captures=q.storyShots.filter(s=>s.flight?.submitted&&!s.label.startsWith('flight-'));
check(captures.length===(finale?5:dark?67:xande?18:13)&&captures.every(s=>s.flight.guards==='a7'.repeat(64)),'Landing count and field guards');
const pixels=await auditLandings(data,w,{home,storyShots:captures});
check(pixels===captures.length*160*144,'Arrival LCD');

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
  {...s,...s.screen,hideLeader:expected.hidden,field:f.toString('hex')});
 const lcd=await photo(s);
 const window=textPage(words,offset);
 offset=window.offset;more=window.more;
 check(windowRgb(picture,window,text.glyphs).equals(lcd),'F1 scene '+s.label);
}
check(!more&&group+1===messages.length,'Final F1/F0 incomplete');
console.log({rolls,fights,pixels,dialogPixels:pages.length*160*144,transfers,pages:pages.length,mirrorRequests:trace?.audio.length});

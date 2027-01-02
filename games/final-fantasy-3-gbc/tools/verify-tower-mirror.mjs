import {darkSteps,auditWarriors} from './dark-audit.mjs';
// Load the party after the two actual door events, preserving its
// completed gate, carried equipment and flags. AE5C sets the location
// outside the tower; no scripted landings are injected during the climb.
import {towerPaths} from './story-field-source.mjs';
import {auditCloudPresentation,auditDarkGate,auditMirror,summitEntry,summitWindows} from './summit-audit.mjs';
import {xandeTrace} from './xande-source.mjs';
import {auditFinal} from './verify-finale.mjs';
import {sourceEnd} from './battle-command-source.mjs';
import {animationAssets} from './battle-animation-source.mjs';
import {screenshotRgb} from './map-pixels.mjs';
import {decodeEvent} from './registry-core.mjs';
import fs from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ROOT,input,hash,check} from './source.mjs';
import {stateCpu,sourceSeal,sourceValid} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {campaign,worldRegion} from './world-source.mjs';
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
const directions=finale?route.hub+route.bridge+route.approach.slice(0,-1):'U'+ascent.map(a=>a.path).join('')+spec.towerMirror.approach+(xande?summit.approach+summit.exit:'')+
 darkSteps({guardians});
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

const {trace,end,transfers,pages}=finale?{trace:null,transfers:[],pages:[]}:
 auditMirror({data,g,party,shot,q,sound});
const messages=trace?[...trace.pages]:[];
const files=(await fs.readdir(home+'/Screenshots')).filter(n=>n.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
const photo=async s=>screenshotRgb(await fs.readFile(home+'/Screenshots/'+files[s.shot]));
const catalog=xande||finale?await read(dir+'/encounter-resources.json'):null;
const enemySounds=xande||finale?animationAssets(data).tables.sounds:null;
const auditEntry=(site,index)=>summitEntry({data,q,shot,battles,catalog},site,index);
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
   beams=auditCloudPresentation({q,shot,flow,sound,enemySounds});
  }
 }
 const {gate,warpFrames}=auditDarkGate({data,q,shot,party,ref,end,sound,busLog});
 const dialogue=q.storyShots.filter(s=>s.label.startsWith('audience-text-'));
 check(dialogue.filter(s=>s.page===1).map(s=>s.text).join()===ref.pages.map(p=>p.id).join(),'Xande F1 sequence');
 pages.push(...dialogue);messages.push(...ref.pages);
 if(dark){
  const route=await auditWarriors({data,g,q,shot,party,atCell,sound,battles,returns,guardians,auditEntry,photo,isolate});
  pages.push(...route.pages);messages.push(...route.messages);
  console.log({branches:route.branches,notices:route.notices,heals:route.heals});
 }
 console.log({summitBattles:ref.sites.map(s=>s.formation),beams,gate,warpFrames,scriptRequests:ref.audio.length,xandePages:dialogue.length});
}
const captures=q.storyShots.filter(s=>s.flight?.submitted&&!s.label.startsWith('flight-'));
check(captures.length===(finale?5:dark?67:xande?18:13)&&captures.every(s=>s.flight.guards==='a7'.repeat(64)),'Landing count and field guards');
const pixels=await auditLandings(data,w,{home,storyShots:captures});
check(pixels===captures.length*160*144,'Arrival LCD');

await summitWindows({data,assets,local,photo,pages,messages,storyText:xande||finale});
console.log({rolls,fights,pixels,dialogPixels:pages.length*160*144,transfers,pages:pages.length,mirrorRequests:trace?.audio.length});

// Reuse the private party and inventory after both Doga keys. Separate
// AE5C landings isolate the southern altar and northern seals.
// Route inputs: keys→springs→earth→both/final, keys→denied and
// springs→tower. Additional --mode=365, 366, 367, 369 or facilities
// probes use the same Earth checkpoint and key. The guardian --summon
// option uses the second member's learned spells. The facilities-only
// --summons fixture sets the three optional boss flags before sealing.
// Only the descent (231..240) and post-mirror walk (156) isolate rates.
import {towerPaths} from './story-field-source.mjs';
import {descentFor,passage241} from './verify-eureka.mjs';
import {sourceJobChange} from './field-jobs-source.mjs';
import {scriptState,storyTrace} from './story-field-audit.mjs';
import {decodeEvent} from './registry-core.mjs';
import fs from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ROOT,input,hash,check} from './source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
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

const mode=process.argv.find(s=>s.startsWith('--mode='))?.slice(7)??'earth';
const previous=prior.storyShots.at(-1),state=unpack(previous.state);
const summons=process.argv.includes('--summons');
if(summons){
 check(mode==='facilities','--summons requires --mode=facilities');
 state[38]|=7;
}
const route=descentFor(data,state,mode);
check(route||['springs','earth','denied','tower','both'].includes(mode),'Select an Earth or seal route');
const earth=mode==='earth',final=mode==='final',cleared=mode==='both'||!!route;
check(prior.done&&prior.boots===1&&
 (cleared?previous.label==='shore':(earth||mode==='tower')?previous.label==='rested':previous.label.startsWith('key-'))&&
 (state[33]&31)===(cleared?15:7)&&(state[38]&192)===192&&
 [163,157].every(k=>state.subarray(192,224).includes(k)),'Supply a completed '+(cleared?'earth':'key')+' result');
const gate=data[0x4010+(earth?437:442)*16+11]&63;
const at=mode==='springs'?[126,192]:[data[0x890+gate],data[0x8d0+gate]];
const supplied=sourceSeal(data,state,[3,0,...at.map(v=>v-7)]);
check(sourceValid(data,supplied,2)&&state.subarray(32).equals(supplied.subarray(32)),'Carried state');
const battery=Buffer.alloc(32768,255);supplied.copy(battery,1024);
// The alternate approach checks the menu before walking, moving the
// first encounter to a different battle tick. It is a stress case and
// this save can legitimately lose to the repeated reinforcements.
const direct=mode==='tower'&&!process.argv.includes('--inspect-jobs');
// An immediate challenge can lose to four spells at the right pedestal.
// Inspect the current Earth job list and cancel before the rematch.
const inspectJobs=route?.challenge&&process.argv.includes('--inspect-jobs');
const cast=process.argv.includes('--summon');
if(cast)check(route?.challenge&&state[320]===19,'--summon requires a guardian and a Summoner in position two');
const variant=(direct?'-direct':summons?'-summons':inspectJobs?'-jobs':'')+(cast?'-cast':'');
const out=dir+'/earth-'+mode+variant+'-'+romSha256.slice(0,12),output=out+'/result.json',config=out+'/boot.json';
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/earth-');
if(!reuse){
 await fs.mkdir(home+'/Saves');
 await fs.writeFile(home+'/Saves/'+image.replace('.gbc','.srm'),battery);
}
const symbols=Object.fromEntries(Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535).map(([k,v])=>[k.slice(1),v]));
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local bossFormation=83\nlocal journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
const runner=out+'/probe',dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
console.log(out);
await fs.mkdir(out,{recursive:true});
const run=promisify(execFile);
if(!reuse)await run(local.dotnet,['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config'],{env});
const spec={...(direct?{skipTowerJobs:true}:{}),
 ...(cast?{altarSummon:true}:{}),
 ...(route?{lowerIsolation:true}:mode==='both'?{mirrorIsolation:true}:{}),
 earthSeals:{mode,...route,...(inspectJobs?{inspectJobs:true}:{}),
  tower:(cleared?towerPaths(data).fromEureka[0].path:towerPaths(data).up[0]).slice(0,-1)},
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
const sound=await auditJourneyAudio(data,dir,q,await fs.readFile(output+'.audit.log','utf8'));
const summary={frames:q.frames,stack:q.stack.untouched,requests:sound.requests.length,
 sfx:sound.requests.filter(r=>r.op===7).length,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs};
console.log({...summary,steps:q.commands.length,formations:q.entries.map(e=>e.formation),
 isolatedRates:spec.lowerIsolation?'231..240':spec.mirrorIsolation?'156':'none',
 switches33:[state[33],unpack(q.storyShots.at(-1).state)[33]]});
const field=name=>unpack(shot(name).field),party=name=>unpack(shot(name).state);

const w=worldRegion(data,supplied),{groups:g}=makeMapAssets(data,{verify:false});
const atCell=(label,map,x,y)=>{
 const f=field(label),s=shot(label);
 const xy=s.world?s.origin.map((o,i)=>(o+f[i]+7)&255):[(f[0]+7)&63,(f[1]+7)&63];
 check(f[23]===3&&f[24]===map&&xy.join()===[x,y].join(),'Location '+label);
};
const lines=label=>[...new Set(q.storyShots.filter(s=>s.label.startsWith(label+'-text-')).map(s=>s.text))].join();
const ops=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
const apply=(initial,commands)=>scriptState(data,{fieldWorld:3},initial,commands);
const objects=label=>unpack(shot(label).part1);
const qty=(record,id)=>record.subarray(192,224).reduce((n,v,i)=>n+(v===id?record[224+i]:0),0);
const soundOrder=list=>{
 let n=-1;
 for(const [op,arg] of list){
  n=sound.requests.findIndex((r,i)=>i>n&&r.op===op&&r.arg===arg);
  check(n>=0,'Missing sound or cue '+op+'/'+arg);
 }
};
atCell('start',255,...at);
const returns=q.shots.filter(s=>s.label==='return');
check(returns.length===q.entries.length,'One successful return per entry');
for(const [i,e] of q.entries.entries()){
 const sample=shot('mini-encounter-'+i);
 const stats=unpack(sample.flight.records),entered=unpack(e.party);
 const r=encounterEntryOriginal(data,e.formation,e.seed,entered,0);
 check(e.type===r.type&&e.counts===Buffer.from(r.counts).toString('hex')&&
  e.monsters===Buffer.from([...r.types,...r.ids]).toString('hex'),'A02A formation '+i);
 check(sample.state===e.party&&stats.length===256&&[0,64,128,192].every(k=>
  stats.subarray(k+3,k+7).equals(entered.subarray(k+268,k+272))),'AA00 HP '+i);
 check(returns[i].formation===e.formation&&returns[i].result===64,'Victory '+i);
}
const cpu=stateCpu(data),m=cpu.m;
const shopSwitch=mode==='facilities'?shot('eureka-switch'):null;
const openLayout=shopSwitch?passage241(data,g):null;
let rolls=0;
const fights=[];
for(const step of q.commands){
 const a=unpack(step.before),b=unpack(step.after),map=a[24],index=256+map;
 if(map===255)continue;
 const tiles=g.layout[g.selection[index][0]],col=g.collision[g.properties[index][0]>>5];
 const x=(b[0]+7)&63,y=(b[1]+7)&63;
 const changed=map===241&&openLayout&&a.readUInt16LE(28)>=field('eureka-switch').readUInt16LE(28);
 const tile=(changed?openLayout:tiles)[32*y+x];
 const prop=col[2*tile];
 check(x===b[11]&&y===b[12]&&step.speed===1&&a[23]===3,'Room motion '+map);
 if(prop&128){
  if(map===240&&x===14&&y===5)check(tile===0x60&&!b[10],'Pre-summons crossing 21');
  continue;
 }
 m[0xa5]=a[6];cpu.a=m[0x44]=prop;cpu.call(0xe3b4);
 check(!(cpu.p&1)&&m[0xa5]===b[6],'E3B4 collision '+map);
 const rate=((route&&map>=231&&map<=240)||(mode==='both'&&map===156))?0:data[0x73e10+index];
 check(a[25]===rate,'E8AA encounter rate '+map);
 if(!(prop&64))continue;
 m[0x78]=3;m[0x48]=map;m[0xf8]=rate;m[0x6c]=m[0xab]=0;
 m[0xf5]=a[14];m[0xf6]=a[15];m[0xf7]=a[76];m[0x6a]=a[77];cpu.call(0xbdb9);
 check(m[0xf5]===b[14]&&m[0xf6]===b[15]&&m[0xf7]===b[76]&&m[0x6a]===b[77]&&m[0xab]===b[10],'BDB9 '+map);
 if(b[10]===32)fights.push(256+b[77]);
 rolls++;
}
const boss=earth?364:final?368:route?.challenge?.formation;
check([...fights,...(boss?[boss]:[])].join()===q.entries.map(e=>e.formation).join(),'Natural and scripted battles');
function eventBattle(script,from,to){
 const list=ops(script),index=list.findIndex(o=>o.op===247),e=q.entries.at(-1),site=shot('dispatch-'+boss).flight;
 check(site.script===script&&site.world===3&&site.resume===list[index+1].offset-0x58010&&
  256+list[index].operand===boss&&apply(party(from),list.slice(0,index)).equals(unpack(e.party)),
  'Exact F7 continuation '+script);
 check(shot(to).pc===list.at(-1).offset-0x58010+1&&
  apply(unpack(returns.at(-1).party),list.slice(index+1)).equals(party(to)),'Post-battle FF '+script);
}
function jobMenu(from,label,to,count){
 const {actor,last}=shot(label).flight;
 const source=sourceJobChange(data,party(from),actor);
 check(source.count===count&&last===source.count-1,'F38A last job '+label);
 check(source.state.equals(party(to)),'96BA skill cache and D10B after cancel '+label);
}
function heal(initial,mask,revive){
 const c=stateCpu(data);c.banks=[58,59,62,63];c.m.set(initial,0x6000);c.m[0x71]=mask;
 c.call(0xb7b0);if(revive)c.call(0xb5fc);c.call(0xb881);c.call(0xb862);
 return Buffer.from(c.m.subarray(0x6000,0x6400));
}
if(mode==='springs'){
 atCell('manor',57,10,3);atCell('hall',58,8,31);
 check(lines('revive')==='994'&&lines('heal')==='995'&&
  heal(party('library'),63,true).equals(party('rested')),'Doga recovery after the keys');
}else if(earth){
 atCell('labyrinth',181,15,30);atCell('earth',219,10,17);atCell('altar',219,10,11);
 jobMenu('start','water-jobs','prepared',17);
 check([1,2,3,4].every(n=>objects('earth')[16*n]===153)&&lines('titan')==='66','Earth guardians');
 eventBattle(92,'earth','titan-return');
 check([1,2,3,4].every(n=>!objects('altar')[16*n])&&objects('altar')[80]===138&&
  lines('crystal')==='67,79'&&!(party('altar')[33]&8)&&
  q.storyShots.filter(s=>s.label.startsWith('crystal-text-')).every(s=>!(unpack(s.state)[33]&8))&&
  apply(party('altar'),ops(93)).equals(party('unlocked')),'F2 11 after F1 4F');
 jobMenu('unlocked','earth-jobs','revisit-text-0',20);
 check(lines('revisit')==='775'&&heal(party('revisit-text-0'),232,false).equals(party('restored')),'Event 197 healing');
 atCell('exit',181,15,25);atCell('shore',255,...at);
 soundOrder([[2,54],[7,92],[2,42],[2,7],[2,54],[5,127],[2,23],[4,126],[2,2]]);
}else{
 atCell('tower',187,15,27);
 if(mode==='tower'&&!direct)jobMenu('start','water-jobs','prepared',17);
 function use(name,script,id,offset,object,line){
  const before=party(name+'-locked'),after=party(name+'-result'),offer=shot(name+'-offer');
  check(lines(name+'-hint')===String(line)&&objects(name+'-locked')[offset]===object&&
   before.equals(unpack(offer.state))&&offer.flight.pick===before.subarray(192,224).indexOf(id)&&
   qty(before,id)===1,'EA9C correct key '+id);
  check(apply(before,ops(script)).equals(after)&&objects(name+'-result')[offset]===(script===103?object:0)&&
   qty(after,id)===(script===103?1:0),'Consumption and visibility '+id);
 }
 if(mode!=='tower'){
  atCell('eureka-locked',74,14,13);use('eureka',mode==='denied'?103:183,157,16,152,968);
  if(mode==='denied'){
   check(lines('eureka-use')==='235'&&party('denied').equals(party('eureka-locked')),'Blocked without Earth');
   atCell('denied',74,14,13);
  }else{
   atCell('eureka-in',231,15,5);
   check(party('eureka-in')[47]&64,'Mirror crossing');
  }
 }
 if(mode==='tower'||mode==='both'){
  if(cleared){atCell('eureka-back',75,14,10);atCell('return',156,15,18);}
  atCell('tower-locked',cleared?156:187,15,4);use('tower',105,163,0,4,774);
  atCell('up',188,15,5);
  check(qty(party('up'),157)===(cleared?0:1)&&party('up').equals(party('tower-result')),'Independent seals');
 }
 if(route){
  const descent=spec.earthSeals.descent;
  for(const [k,{map}] of descent.slice(0,-1).entries()){
   const next=descent[k+1].map,p=g.properties[256+next];
   atCell('down-'+map,next,p[0]&31,p[1]&31);
  }
 }
 if(mode==='facilities'){
  atCell('down-240',241,9,19);
  const before=party('down-239');
  check(((before[38]&7)===7?apply(before,ops(12)):before).equals(party('down-240')),'Shop dispatch 21 and event 12');
  const {auditShops}=await import('./verify-eureka-shops.mjs');
  await auditShops({data,q,shot,party,atCell,qty,lines,soundOrder});
 }
 if(route?.challenge){
  const {script,map,x,y,npc,slot,reward,text,end}=route.challenge;
  if(inspectJobs)jobMenu('down-'+map,'altar-jobs','pedestal',20);
  atCell('pedestal',map,x,y);eventBattle(script,'pedestal','guardian-return');
  const before=party('pedestal'),after=party('guardian-return');
  if(cast){
   const mp=p=>Array.from({length:8},(_,t)=>p[368+2*t]);
   const start=mp(before),finish=mp(after);
   let spent=0;
   for(let t=7;t>=0;t--){
    const cost=start[t]-finish[t];
    check(cost>=0&&(!cost||(before[583+t]&64)),'Spent only learned summon MP at tier '+(t+1));
    spent+=cost;
   }
   check(spent>0,'Live summon cost');
   console.log({summoner:1,start,finish,spent});
  }
  check(lines('guardian')===String(text)&&lines('guardian-end')===String(end)&&
   qty(party('guardian-text-0'),165)===qty(before,165)+1&&qty(after,165)===qty(before,165)&&
   objects('pedestal')[slot]===npc&&!objects('recheck')[slot]&&
   qty(after,reward)===qty(before,reward)+1&&after.equals(party('recheck'))&&
   shot('recheck').pc===shot('guardian-return').pc,'Guardian reward, removal and second contact '+npc);
  const trace=storyTrace(data,{event:script,index:ops(script).findIndex(o=>o.op===247),song:g.properties[256+map][10]});
  const endSerial=shot('guardian-return').serial;
  const cues=sound.requests.slice(endSerial-trace.sound.length,endSerial).map(r=>[r.op,r.arg]);
  check(JSON.stringify(cues)===JSON.stringify(trace.sound),'D1 sounds and F8 requests after victory '+script);
 }
 if(final){
  atCell('pedestal',240,9,7);eventBattle(107,'pedestal','guardian-return');
  check(lines('guardian')==='99'&&lines('guardian-end')==='100'&&
   qty(party('guardian-text-0'),165)===qty(party('pedestal'),165)+1&&
   qty(party('guardian-end-text-0'),165)===qty(party('guardian-text-0'),165)&&
   !(party('guardian-end-text-0')[33]&16)&&qty(party('recheck'),165)===qty(party('pedestal'),165)&&
   objects('pedestal')[0]===157&&!objects('recheck')[0]&&
   qty(party('recheck'),20)===qty(party('pedestal'),20)+1,
   'F6, reserved slot, E7, permanent reward and no repeat');
  soundOrder([[2,7],[7,89],[7,89],[2,23],[4,126]]);
  jobMenu('guardian-return','final-jobs','recheck',22);
 }
}
const captures=q.storyShots.filter(s=>s.flight?.submitted);
check(captures.length>0&&captures.every(s=>s.flight.guards==='a7'.repeat(64)),'D7F0 D940 DB60 DCA0 guards');
const pixels=await auditLandings(data,w,{home,storyShots:captures},(groups,map,s)=>{
 if(map===497&&shopSwitch&&s.frames>=shopSwitch.frames){
  groups.layout=groups.layout.slice();
  groups.layout[groups.selection[map][0]]=openLayout;
 }
});
check(pixels===captures.length*160*144,'Landing LCD captures');
console.log({mode,variant,rolls,pixels,home});

// Cold-menu continuation only. No relocation, forced RNG or lower-floor rate overrides.
import fs from 'node:fs/promises';
import {basename} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ROOT,input,hash,check} from './source.mjs';
import {eurekaTour} from './verify-eureka.mjs';
import {towerPaths} from './story-field-source.mjs';
import {campaign} from './world-source.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {earthRoute,auditEarthRoad,earthSupplies,towerSupplies} from './earth-route.mjs';
import {auditCampaignResume,auditCampaignSave,auditCampaignBattles,auditRewards} from './campaign-resume.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';

const {data,local}=await input(),read=async f=>JSON.parse(await fs.readFile(f,'utf8'));
const credits=process.argv.includes('--credits');
const expectDefeat=process.argv.includes('--expect-defeat');
check(!expectDefeat||credits,'Expected defeat is for the 376 comparison only');
const prefix=process.argv.find(v=>v.startsWith('--compare='))?.slice(10);
const selfCare=process.argv.includes('--self-care');
const elixir=Number(process.argv.find(v=>v.startsWith('--elixir='))?.slice(9)??0);
check(Number.isInteger(elixir)&&elixir>=0&&elixir<=9999&&(!elixir||credits),'Final battle Elixir threshold');
const dark=credits||process.argv.includes('--guardians'),sealed=process.argv.includes('--sealed');
check(!(dark&&sealed),'Choose one Dark World route');
const care=process.argv.includes('--remedies');
const revive=care||process.argv.includes('--revive'),trained=process.argv.includes('--trained');
check(!elixir||revive,'Elixir use requires --revive or --remedies');
check(!selfCare||(credits&&elixir&&revive),'Self-care requires final battle remedies and an Elixir threshold');
check(!revive||trained,'Revival uses the trained guardian route');
check(!trained||dark,'Training applies only to the guardian tour');
const cloud=dark||sealed||process.argv.includes('--cloud'),chapter=credits?(selfCare?'self-':'credits-')+elixir:care?'remedies':revive?'revive':trained?'trained':dark?'warriors':sealed?'sealed':'cloud';
const option=process.argv.find(a=>a==='--summit'||a.startsWith('--summit='))??(cloud?'--summit':undefined);
const strategy=option?.split('=')[1]??(option?'armor':'journey'),summit=Boolean(option);
check(['journey','equipped','ninja','lances','armor'].includes(strategy),'Unknown summit equipment plan');
const ninjas=['ninja','lances','armor'].includes(strategy),armed=strategy==='equipped';
const root=ROOT+'/build/scene-paired',reuse=process.argv.includes('--reuse'),tour=summit||process.argv.includes('--tour');
const source=process.argv.find(a=>a.startsWith('--from='))?.slice(7);
check(source,tour?'Pass --tour --from=build/ascent295/boot.json':'Pass --from=path/to/keys/boot.json');
const origin=await read(source),prior=await read(origin.output);
const original=await fs.readFile(origin.home+'/Saves/'+basename(origin.rom,'.gbc')+'.srm');
check(prior.done&&prior.home===origin.home&&prior.romSha256===hash(await fs.readFile(origin.rom))&&
 prior.storyShots.at(-1).label==='save-closed'&&prior.storyShots.at(-1).state===original.subarray(0,1024).toString('hex'),'Campaign save provenance');
const {bytes,file,symbols:all}=await campaign(data,{write:!reuse}),romSha256=hash(bytes);
const symbols=Object.fromEntries(Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535).map(([k,v])=>[k.slice(1),v]));
const runnerName=cloud?chapter+'-'+strategy:summit?'summit-live-'+(ninjas?'ninja':strategy):tour?'eureka-tour':'earth295-climb';
const runner=ROOT+'/build/'+runnerName+'-runner',dll=ROOT+'/build/debug-poll/MesenCore.dll',auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const run=args=>promisify(execFile)(local.dotnet,args,{cwd:ROOT,timeout:5400000,maxBuffer:8e6,
 env:{...process.env,DOTNET_ADD_GLOBAL_TOOLS_TO_PATH:'false',APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'}});
if(!reuse)await run(['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config']);
const dllSha256=hash(await fs.readFile(dll)),runnerSha256=hash(await fs.readFile(runner+'/VerifyDungeon.dll'));
const audit=(credits?'local creditsAudit=true\nlocal finaleAudit=true\n':dark?'local warriorAudit=true\n':sealed?'local sealedAudit=true\n':'')+(credits?'local warpEvent=96\n':cloud?'local warpEvent=96\nlocal towerAudit=true\nlocal towerDestination=205\n':'')+(dark?'local callBatch=42\n':summit?'local callBatch=32\n':'')+'local dragonAudit=true\nlocal journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
const saved=original.subarray(0,1024);
// The earlier cartridge is still verified above. A table relocation
// may change its digest, so require an explicit comparison replay.
const baseline=prefix?await read(prefix):null;
if(baseline)check(tour&&baseline.done&&baseline.boots===1&&baseline.inputOnly&&
 baseline.romSha256===prior.romSha256&&baseline.storyShots.at(-1).label==='warriors-idle','Original full guardian replay');
if(tour)check(prior.boots===1&&(baseline||prior.romSha256===romSha256)&&prior.storyShots.some(s=>s.label==='unlocked')&&
 [0,1,2,3].every(i=>saved[256+64*i]===14&&saved[257+64*i]+1===50),'Verified checkpoint and four level 50 Mystic Knights');
let cp=tour?{state:saved,battery:original,position:[saved[8],saved[15],saved[9],saved[10]],slot:1,romSha256}:
 earthSupplies(data,original,romSha256);
const level=Number(process.argv.find(v=>v.startsWith('--level='))?.slice(8)??53);
for(const last of tour?[true]:[false,true]){
 if(last)cp=towerSupplies(data,cp,level,tour,trained);
 const name=cloud?chapter+'-'+strategy+'-'+level:summit?'summit-live-'+strategy+'-'+level:tour?'tour-care-'+level:(last?'climb'+level:'ascent')+'295';
 const dir=ROOT+'/build/'+name,output=dir+'/result.json',path=dir+'/boot.json';
 const grove=earthRoute(data,cp.state,last);
 if(tour)grove.earthRoad.tour=eurekaTour(data,cp.state);
 if(summit){
  const {fromEureka:ascent,guardians,finale}=towerPaths(data,dark||sealed,sealed||credits);
  grove.earthRoad.summit={ascent,approach:'UUUUUULLUUUURRUU',xande:{approach:'U'.repeat(17)}};
  if(cloud)grove.earthRoad.summit.xande.exit='UUU';
  if(dark)grove.earthRoad.summit.guardians=guardians;
  if(trained){
   check(ninjas,'Choose a Ninja loadout for training');
   grove.earthRoad.summit.trained=true;
   if(revive)grove.earthRoad.summit.revive=true;
   if(care)grove.earthRoad.summit.remedies=true;
  }
  if(credits){
   grove.earthRoad.summit.credits=finale;
   if(selfCare)grove.earthRoad.summit.selfCare=true;
   if(elixir)grove.earthRoad.summit.elixir=elixir;
  }
  if(sealed)grove.earthRoad.summit.sealed=finale;
  if(ninjas){
   const hands=strategy==='armor'?[[56,55],[54,64],[52,27],[51,27]]:
    [[56,55],[54,64],[52,51],strategy==='lances'?[27,27]:[47,47]];
   const gloves=strategy==='armor'?[149,149,148,147]:[142];
   grove.earthRoad.summit.ninjas=hands.map(([r,l],i)=>
    [[3,r],[5,l],[0,108],[1,131],...(gloves[i]?[[2,gloves[i]]]:[])]);
  }
  if(armed)grove.earthRoad.summit.weapons=[[0,5,56],[2,3,55],[3,3,64]];
 }
 if(!reuse){
  const home=await fs.mkdtemp(ROOT+'/.local/earth-');
  await fs.mkdir(home+'/Saves');await fs.mkdir(dir,{recursive:true});
  await fs.writeFile(home+'/Saves/'+basename(file,'.gbc')+'.srm',cp.battery);
  const boot={campaignResume:true,grove,desch:true,canaan:true,sasune:true,djinn:true,kazus:true,ur:true,wind:true,
   paired:true,worldBoot:0,opening:0,altar:origin.altar,towerBattles:true,tactic:'guarded',journey:'hein',wait:0,
   valleyResume:origin.valleyResume,dll,home,rom:file,symbols,romSha256,dllSha256,runnerSha256,auditPath,audit,output};
  await fs.writeFile(path,JSON.stringify(boot));await run([runner+'/VerifyDungeon.dll',path]);
 }
 const boot=await read(path),q=await read(output);
 check(q.inputOnly&&q.home===boot.home&&boot.romSha256===romSha256&&boot.runnerSha256===runnerSha256&&boot.dllSha256===dllSha256&&
  !boot.lowerIsolation&&!boot.mirrorIsolation&&boot.audit===audit&&JSON.stringify(boot.grove)===JSON.stringify(grove)&&!boot.earthSeals&&!boot.keyIsolation,'Live route identity');
 await auditCampaignResume(data,file,cp,q,{saveAgain:!last});
 if(baseline){
  for(const key of ['entries','commands'])check(JSON.stringify(q[key].slice(0,baseline[key].length))===JSON.stringify(baseline[key]),'Unchanged '+key);
  for(const [i,t] of baseline.storyShots.entries()){
   check(['label','frames','state','serial','field'].every(k=>q.storyShots[i]?.[k]===t[k]),'Replay diverged at '+t.label);
  }
  console.log({prior:baseline.romSha256,matched:baseline.storyShots.length,steps:baseline.commands.length,battles:baseline.entries.length});
 }
 if(credits)check(q.entries.at(-1).formation===376&&q.storyShots.at(-1).label===(expectDefeat?'final-defeat':'credits'),'Final battle endpoint');
 // 0173 skips rewards. 0179 suppresses the party copy and clears the
 // loss result. Check these two exits independently of normal wins.
 // Retain the original cycle IDs for encounters after 0179. The
 // unweakened 0190 terminates at the restart menu, without a return.
 let rewardedBattles,enemyEscapes;
 if(summit){
  const skip=new Set([371,377,400,376]),returns=q.shots.filter(s=>s.label==='return');
  check(q.done&&returns.length===q.entries.length-Number(sealed||expectDefeat)&&returns.every((s,i)=>
   s.cycles===i+1&&s.formation===q.entries[i].formation&&s.result===(s.formation===377?0:64)),'Summit battle results');
  check(!sealed||q.entries.at(-1).formation===400,'Sealed battle is terminal');
  const excluded=new Set(q.entries.flatMap((e,i)=>skip.has(e.formation)?['campaign-'+i]:[]));
  const rewards=auditRewards(data,{...q,shots:q.shots.filter(s=>s.label!=='return'||!skip.has(s.formation)),
   victories:q.victories.filter(s=>!excluded.has(s.label))});
  check(rewards.length===returns.filter(s=>!skip.has(s.formation)).length,'Every ordinary and guardian victory');
  rewardedBattles=rewards.length;enemyEscapes=rewards.flatMap(r=>r.escaped).length;
 }else rewardedBattles=auditCampaignBattles(data,q,false,true).results.length;
 const busLog=await fs.readFile(output+'.audit.log','utf8');
 const sound=await auditJourneyAudio(data,root,q,busLog);
 const evidence=await auditEarthRoad(data,q,sound,last,grove.earthRoad.tour,
  summit?{plan:grove.earthRoad.summit,local,root,busLog,expectDefeat}:null);
 const results=q.shots.filter(s=>s.label==='return').map(s=>[s.formation,s.result]);
 console.log({last,tour,level:last?level:undefined,romSha256,frames:q.frames,steps:q.commands.length,results,stack:q.stack.untouched,
  rewardedBattles,enemyEscapes,requests:sound.requests.length,sfx:sound.requests.filter(r=>r.op===7).length,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs,...evidence});
 if(!last)cp=await auditCampaignSave(data,file,q,{previous:cp});
 if(process.argv.includes('--cross-only'))break;
}
const link=await readRegion(ROOT,'paired'),{stats,linked}=link;
const {verifyResidentViews}=await import('./verify-profile-pool.mjs');
check(!stats.staleSources.length,'Refresh paired build');
const {fixedRomFree,fixedWramFree,commonGap,suspensionFree}=stats;
const free=[3,254,52,56,77].map(k=>[k,16384-linked.banks.get(k)]);
check([fixedRomFree,fixedWramFree,commonGap,suspensionFree,...free.map(x=>x[1])].every(v=>v>0),'Scene headroom');
if(credits)check(free[0][1]>=4096&&free[1][1]>=2048,'Audio and summit bank headroom');
console.log({views:verifyResidentViews(link),fixedRomFree,fixedWramFree,commonGap,suspensionFree,free});

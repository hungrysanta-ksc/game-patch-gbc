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
import {auditCampaignResume,auditCampaignSave,auditCampaignBattles} from './campaign-resume.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';

const {data,local}=await input(),read=async f=>JSON.parse(await fs.readFile(f,'utf8'));
const cloud=process.argv.includes('--cloud');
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
const runnerName=cloud?'cloud-'+strategy:summit?'summit-live-'+(ninjas?'ninja':strategy):tour?'eureka-tour':'earth295-climb';
const runner=ROOT+'/build/'+runnerName+'-runner',dll=ROOT+'/build/debug-poll/MesenCore.dll',auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const run=args=>promisify(execFile)(local.dotnet,args,{cwd:ROOT,timeout:5400000,maxBuffer:8e6,
 env:{...process.env,DOTNET_ADD_GLOBAL_TOOLS_TO_PATH:'false',APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'}});
if(!reuse)await run(['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config']);
const dllSha256=hash(await fs.readFile(dll)),runnerSha256=hash(await fs.readFile(runner+'/VerifyDungeon.dll'));
const audit=(cloud?'local warpEvent=96\nlocal towerAudit=true\nlocal towerDestination=205\n':'')+(summit?'local callBatch=32\n':'')+'local dragonAudit=true\nlocal journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
const saved=original.subarray(0,1024);
if(tour)check(prior.boots===1&&prior.romSha256===romSha256&&prior.storyShots.some(s=>s.label==='unlocked')&&
 [0,1,2,3].every(i=>saved[256+64*i]===14&&saved[257+64*i]+1===50),'Same cartridge and four level 50 Mystic Knights');
let cp=tour?{state:saved,battery:original,position:[saved[8],saved[15],saved[9],saved[10]],slot:1,romSha256}:
 earthSupplies(data,original,romSha256);
const level=Number(process.argv.find(v=>v.startsWith('--level='))?.slice(8)??53);
for(const last of tour?[true]:[false,true]){
 if(last)cp=towerSupplies(data,cp,level,tour);
 const name=cloud?'cloud-'+strategy+'-'+level:summit?'summit-live-'+strategy+'-'+level:tour?'tour-care-'+level:(last?'climb'+level:'ascent')+'295';
 const dir=ROOT+'/build/'+name,output=dir+'/result.json',path=dir+'/boot.json';
 const grove=earthRoute(data,cp.state,last);
 if(tour)grove.earthRoad.tour=eurekaTour(data,cp.state);
 if(summit){
  const {fromEureka:ascent}=towerPaths(data);
  grove.earthRoad.summit={ascent,approach:'UUUUUULLUUUURRUU',xande:{approach:'U'.repeat(17)}};
  if(cloud)grove.earthRoad.summit.xande.exit='UUU';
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
 // 0173 skips rewards. 0179 suppresses the party copy and clears the
 // loss result. Check these two exits independently of normal wins.
 const scripted=cloud?[371,377]:summit?[371]:[],limit=q.entries.length-scripted.length;
 if(summit)check(q.done&&q.entries.slice(limit).map(e=>e.formation).join()===scripted.join()&&
  !q.victories.some(s=>s.label==='campaign-'+(limit+1)),'Summit continuation and no victory after loss');
 const rewarded=summit?{...q,entries:q.entries.slice(0,limit),shots:q.shots.filter(s=>!scripted.includes(s.formation)),
  victories:q.victories.filter(s=>s.label!=='campaign-'+limit)}:q;
 const battles=auditCampaignBattles(data,rewarded,false,true);
 const busLog=await fs.readFile(output+'.audit.log','utf8');
 const sound=await auditJourneyAudio(data,root,q,busLog);
 const evidence=await auditEarthRoad(data,q,sound,last,grove.earthRoad.tour,
  summit?{plan:grove.earthRoad.summit,local,root,busLog}:null);
 const results=q.shots.filter(s=>s.label==='return').map(s=>[s.formation,s.result]);
 console.log({last,tour,level:last?level:undefined,romSha256,frames:q.frames,steps:q.commands.length,results,stack:q.stack.untouched,
  rewardedBattles:battles.results.length,requests:sound.requests.length,sfx:sound.requests.filter(r=>r.op===7).length,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs,...evidence});
 if(!last)cp=await auditCampaignSave(data,file,q,{previous:cp});
 if(process.argv.includes('--cross-only'))break;
}
const link=await readRegion(ROOT,'paired'),{stats,linked}=link;
const {verifyResidentViews}=await import('./verify-profile-pool.mjs');
check(!stats.staleSources.length,'Refresh paired build');
const {fixedRomFree,fixedWramFree,commonGap,suspensionFree}=stats;
const free=[3,52,56,77].map(k=>[k,16384-linked.banks.get(k)]);
check([fixedRomFree,fixedWramFree,commonGap,suspensionFree,...free.map(x=>x[1])].every(v=>v>0),'Scene headroom');
console.log({views:verifyResidentViews(link),fixedRomFree,fixedWramFree,commonGap,suspensionFree,free});

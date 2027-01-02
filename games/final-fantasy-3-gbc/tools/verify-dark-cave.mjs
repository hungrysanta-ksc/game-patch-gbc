import {darkRoute,auditDark} from './dark-route.mjs';
// Resume directly from the Invincible at the end of the verified Une itinerary.
// AE5C writes the world, vehicle and current camera. No warp or RNG edits.
import fs from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ROOT,input,hash,check} from './source.mjs';
import {sourceSeal,sourceValid} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {campaign} from './world-source.mjs';

const {data,local}=await input(),dir=ROOT+'/build/scene-paired';
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const prior=await read(process.argv[2]),reuse=process.argv.includes('--reuse');
const argus=process.argv.find(v=>v.startsWith('--argus='))?.slice(8);
const unpack=s=>Buffer.from(s,'hex');
const first=await read(argus),edge=first.storyShots.find(s=>s.label==='edge');
const a=unpack(edge.field),xy=edge.origin.map((o,i)=>(o+a[i])&255);
check(first.done&&edge.world&&xy.join()==='120,59'&&a[79]===4,'Argus checkpoint');
const resume={state:sourceSeal(data,unpack(edge.state),[0,4,...xy]),counter:Buffer.from([a[14],a[15],a[76]])};
const {bytes,file:rom,symbols:all}=await campaign(data,{resume,write:!reuse}),romSha256=hash(bytes),image=rom.split('/').at(-1);
check(hash(await fs.readFile(rom))===romSha256&&!((await readRegion(ROOT,'paired')).stats.staleSources.length),'Use the current paired route');
const saved=prior.storyShots.find(s=>s.label==='flight'),joined=unpack(saved.state),origin=unpack(saved.field);
const position=saved.origin.map((o,i)=>(o+origin[i]+7)&255);
check(prior.done&&prior.boots===1&&saved.world&&origin[23]===3&&origin[79]===7&&
 position.join()==='251,65'&&!joined[11]&&(joined[40]&16)&&(joined[43]&128),'Supply a completed Une itinerary');
const shoreFile=process.argv.find(v=>v.startsWith('--shore='))?.slice(8);
const parent=shoreFile?await read(shoreFile):null;
const shore=parent?.storyShots.find(s=>s.label==='ridge');
let supplied=sourceSeal(data,joined,[3,7,...position.map(v=>v-7)]);
check(sourceValid(data,supplied,2)&&supplied.subarray(256).equals(joined.subarray(256)),'AE5C carried party');
// Optional second boot for an independent natural encounter. Provenance
// is the labelled --events-only diagnostic, after its Falgabard victory.
if(shoreFile){
 const q=await read(shoreFile.replace(/result\.json$/,'boot.json')),a=unpack(shore.field);
 check(parent.done&&parent.boots===1&&parent.romSha256===romSha256&&q.tozus.dark&&q.divisionWalkOnly&&
  parent.storyShots[0].state===supplied.toString('hex')&&shore.world&&a[79]===0&&a[23]===3&&
  shore.origin.map((o,i)=>(o+a[i]+7)&255).join()==='211,95','Supply this ROM’s --events-only disembarkation');
 const live=unpack(shore.state);
 supplied=sourceSeal(data,live,[3,0,204,88]);
 check(sourceValid(data,supplied,2)&&supplied.subarray(256).equals(live.subarray(256)),'AE5C shore party');
}
const entranceOnly=process.argv.includes('--entrance'),airOnly=process.argv.includes('--patrol');
const legs=darkRoute(data,supplied,{entranceOnly,airOnly,shoreFile});
const battery=Buffer.alloc(32768,255);supplied.copy(battery,1024);
const eventsOnly=process.argv.includes('--events-only');
check(Number(eventsOnly)+Number(entranceOnly)+Number(airOnly)+Number(!!shoreFile)<=1,'Use one audit mode');
const out=dir+(eventsOnly?'/dark-events-':entranceOnly?'/dark-entrance-':airOnly?'/dark-patrol-':shoreFile?'/shore232-':'/dark-')+romSha256.slice(0,12),output=out+'/result.json',config=out+'/boot.json';
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/dark-');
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
const spec={...(eventsOnly?{divisionWalkOnly:true}:{}),tozus:{dark:legs,...(shoreFile?{shore:true}:{}),mage:3,aria:true,supplies:true},paired:true,worldBoot:2,journey:'surface',towerBattles:true,wait:0,dll,home,rom,symbols,romSha256,
 dllSha256:hash(await fs.readFile(dll)),runnerSha256:hash(await fs.readFile(runner+'/VerifyDungeon.dll')),auditPath,audit,output};
if(!reuse){
 await fs.writeFile(config,JSON.stringify(spec));
 try{await run(local.dotnet,[runner+'/VerifyDungeon.dll',config],{cwd:ROOT,env,timeout:4*60*60*1000,maxBuffer:8e6});}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
}
check(JSON.stringify(await read(config))===JSON.stringify(spec),'Verification configuration');
const q=await read(output),shot=label=>q.storyShots.find(s=>s.label===label);
// The paired cartridge selects SRAM slot 2 with Select held at boot.
// On foot F72C rotates only the displayed living member, never the party.
const boot=Buffer.from(supplied);
if(shoreFile){
 for(let i=0;i<4;i++){
  boot[14]=(boot[14]+64)&255;
  if(!(boot[258+boot[14]]&192))break;
 }
}
check(q.done&&q.romSha256===romSha256&&q.boots===1&&q.stack.untouched&&q.home===home&&shot('air').state===boot.toString('hex'),'Probe boot');
const sound=await auditJourneyAudio(data,dir,q,await fs.readFile(output+'.audit.log','utf8'));
const summary={frames:q.frames,stack:q.stack.untouched,requests:sound.requests.length,
 sfx:sound.requests.filter(r=>r.op===7).length,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs};
console.log({...summary,steps:q.commands.length,formations:q.entries.map(e=>e.formation)});
console.log(await auditDark(data,q,sound,legs,(await read(dir+'/encounter-resources.json')).profiles,local,{shoreFile,eventsOnly}));

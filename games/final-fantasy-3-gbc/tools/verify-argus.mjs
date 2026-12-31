// Continue the post-Hein party in a private cartridge. The only
// transformation is the original AE5C save boundary, before boot.
import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {campaign} from './world-source.mjs';
import {sourceSeal} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {verifyResidentViews} from './verify-profile-pool.mjs';
import {auditArgusCampaign} from './argus-audit.mjs';

const {local,data}=await input(),dir=ROOT+'/build/scene-paired',runner=ROOT+'/build/argus-runner';
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const previous=await read(process.argv[2]),landing=previous.storyShots.find(t=>t.label==='released');
check(previous.done&&landing?.world,'Pass the completed Hein result.json as the first argument');
const field=Buffer.from(landing.field,'hex'),party=Buffer.from(landing.state,'hex');
const x=(landing.origin[0]+field[0])&255,y=(landing.origin[1]+field[1])&255;
check(x===34&&y===59&&!field[79]&&!party[11],'Hein checkpoint');
const resume={state:sourceSeal(data,party,[0,0,x,y]),counter:Buffer.from([field[14],field[15],field[76]])};
const {bytes,symbols:all,region,file}=await campaign(data,{write:true,resume});
const heal=!process.argv.includes('--no-cure'),tozus={mage:3,argus:true,heal};
const romSha256=hash(bytes),out=dir+'/argus-route-'+romSha256.slice(0,12)+(heal?'-cure':'')+(process.argv.includes('--poll')?'-fast':'');
const output=out+'/result.json',config=out+'/boot.json',reuse=process.argv.includes('--reuse');
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/mesen-argus-');
const symbols=Object.fromEntries(Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535).map(([k,v])=>[k.slice(1),v]));
const dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local bossFormation=83\nlocal journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
if(!reuse&&!process.argv.includes('--built'))await promisify(execFile)(local.dotnet,['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config'],{env});
const spec={tozus,paired:true,worldBoot:0,journey:'hein',towerBattles:true,wait:0,dll,home,rom:file,symbols,romSha256,
 dllSha256:hash(await fs.readFile(dll)),runnerSha256:hash(await fs.readFile(runner+'/VerifyDungeon.dll')),auditPath,audit,output};
if(!reuse){
 await fs.mkdir(out,{recursive:true});await fs.writeFile(config,JSON.stringify(spec));
 console.log(out,tozus);
 try{await promisify(execFile)(local.dotnet,[runner+'/VerifyDungeon.dll',config],{cwd:ROOT,env,timeout:1200000,maxBuffer:8e6});}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
}
const q=await read(output);
check(JSON.stringify(await read(config))===JSON.stringify(spec)&&q.done&&q.boots===1&&q.stack.untouched>0&&q.romSha256===romSha256&&q.home===home,'Argus boot');
const log=await fs.readFile(output+'.audit.log','utf8');
const sound=await auditJourneyAudio(data,dir,q,log);
const {pixels}=await auditArgusCampaign(data,q,sound,region,{previous:resume.state,heal});
const link=await readRegion(ROOT,'paired'),residentViews=verifyResidentViews(link);
check(!link.stats.staleSources.length&&link.stats.fixedRomFree>0&&link.stats.fixedWramFree>0,'Cartridge capacity');
console.log({residentViews,frames:q.frames,stack:q.stack.untouched,formations:q.entries.map(e=>e.formation),steps:q.commands.length,
 pixels,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs,requests:sound.requests.length,sfx:sound.requests.filter(t=>t.op===7).length});

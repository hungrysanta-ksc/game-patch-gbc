// Continue the actual Enterprise voyage in a private cartridge. The only
// transformation is the original AE5C save boundary, before boot.
import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {campaign} from './world-source.mjs';
import {sourceSeal} from './state-source.mjs';
import {auditOwen} from './shrine-audit.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {passageLayout} from './desch-audit.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {verifyResidentViews} from './verify-profile-pool.mjs';
import {auditLandings} from './division-route.mjs';

const {local,data}=await input(),dir=ROOT+'/build/scene-paired',runner=ROOT+'/build/mini-runner';
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const previous=await read(process.argv[2]),landing=previous.storyShots.find(t=>t.label==='offshore');
check(previous.done&&landing?.world,'Pass the completed Enterprise result.json as the first argument');
const field=Buffer.from(landing.field,'hex'),party=Buffer.from(landing.state,'hex');
const x=(landing.origin[0]+field[0])&255,y=(landing.origin[1]+field[1])&255;
check(x===56&&y===28&&field[79]===3&&party[11]===3,'Enterprise checkpoint');
const resume={state:sourceSeal(data,party,[0,3,x,y]),counter:Buffer.from([field[14],field[15],field[76]])};
const {bytes,symbols:all,region,file}=await campaign(data,{write:true,resume});
const crowd=process.argv.includes('--crowd');
const rest=process.argv.includes('--rest');
const tozus={mage:3,owen:true,...(crowd?{crowd:true}:rest?{rest:true}:{})};
const romSha256=hash(bytes),out=dir+(crowd?'/valley-':rest?'/rest-':'/owen-')+romSha256.slice(0,12);
const output=out+'/result.json',config=out+'/boot.json',reuse=process.argv.includes('--reuse');
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/mesen-owen-');
const symbols=Object.fromEntries(Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535).map(([k,v])=>[k.slice(1),v]));
const dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local bossFormation=80\nlocal journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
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
check(JSON.stringify(await read(config))===JSON.stringify(spec)&&q.done&&q.boots===1&&q.stack.untouched>0&&q.romSha256===romSha256&&q.home===home,'Owen boot');
const log=await fs.readFile(output+'.audit.log','utf8');
const sound=await auditJourneyAudio(data,dir,q,log);
const shot=label=>{
 const s=q.storyShots.find(t=>t.label===label);
 check(s,'Missing shot '+label);return s;
};
if(crowd){
 const state=l=>Buffer.from(shot(l).state,'hex');
 const shots=q.storyShots.filter(s=>s.label.startsWith('crowd'));
 check(shots.length===8&&shots.every(s=>Buffer.from(s.field,'hex')[24]===67),'Valley samples');
 const bag=state('once').subarray(192,224).indexOf(246);
 check(bag>=0&&state('once')[224+bag]===1&&state('learn')[224+bag]===0&&!state('learn')[192+bag]&&
  !(state('once')[520]&16)&&state('learn')[520]===(state('once')[520]|16),'Learn granted Toad scroll');
 const pixels=await auditLandings(data,region,{home:q.home,storyShots:[...shots,shot('learn')]},passageLayout(data));
 console.log({frames:q.frames,pixels,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs});
 process.exit(0);
}
const {labels,alive,appearance,removal}=auditOwen(data,q,log,(await read(dir+'/encounter-resources.json')).profiles);
const pixels=await auditLandings(data,region,{home:q.home,storyShots:labels.map(shot)},passageLayout(data));
// Native readers use an absolute pitch-table base. A capacity check alone
// cannot detect a preceding cell directory shifting that table.
const link=await readRegion(ROOT,'paired');
const conversion=await fs.readFile(dir+'/conversion.bin');
check(link.linked.symbols._text_audio_bank6===0x64000&&conversion.length===4128&&
 bytes.subarray(6*16384,6*16384+conversion.length).equals(conversion),'Mounted APU table');
const residentViews=verifyResidentViews(link);
console.log({residentViews,alive,appearance,removal,frames:q.frames,stack:q.stack.untouched,formations:q.entries.map(e=>e.formation),steps:q.commands.length,
 pixels,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs,sfx:sound.requests.filter(t=>t.op===7).length});

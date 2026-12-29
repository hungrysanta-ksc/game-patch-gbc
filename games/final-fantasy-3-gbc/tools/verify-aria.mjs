// Continue the post-Argus party in a private cartridge. The only
// transformation is the original AE5C save boundary, before boot.
import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {campaign,worldRegion} from './world-source.mjs';
import {scriptState} from './story-field-audit.mjs';
import {worldBoundary} from './world-boundary-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {sourceSeal} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {verifyResidentViews} from './verify-profile-pool.mjs';
import {auditLandings} from './division-route.mjs';

const {local,data}=await input(),dir=ROOT+'/build/scene-paired',runner=ROOT+'/build/aria-route';
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const previous=await read(process.argv[2]),landing=previous.storyShots.find(t=>t.label==='edge');
check(previous.done&&landing?.world,'Pass the completed Argus result.json as the first argument');
const field=Buffer.from(landing.field,'hex'),party=Buffer.from(landing.state,'hex');
const x=(landing.origin[0]+field[0])&255,y=(landing.origin[1]+field[1])&255;
check(x===120&&y===59&&field[79]===4&&!party[11],'Enterprise checkpoint');
const resume={state:sourceSeal(data,party,[0,4,x,y]),counter:Buffer.from([field[14],field[15],field[76]])};
const {bytes,symbols:all,region,file}=await campaign(data,{write:true,resume});
const tozus={mage:3,aria:true};
const romSha256=hash(bytes),out=dir+'/aria-route-'+romSha256.slice(0,12)+'-escape'+(process.argv.includes('--poll')?'-fast':'');
const output=out+'/result.json',config=out+'/boot.json',reuse=process.argv.includes('--reuse');
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/mesen-aria-');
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
check(JSON.stringify(await read(config))===JSON.stringify(spec)&&q.done&&q.boots===1&&q.stack.untouched>0&&q.romSha256===romSha256&&q.home===home,'Aria boot');
const log=await fs.readFile(output+'.audit.log','utf8');
const sound=await auditJourneyAudio(data,dir,q,log);
const shot=label=>{
 const s=q.storyShots.find(t=>t.label===label);
 check(s,'Missing shot '+label);return s;
};
const state=l=>Buffer.from(shot(l).state,'hex'),f=l=>Buffer.from(shot(l).field,'hex');
const xy=l=>shot(l).origin.map((o,i)=>(o+f(l)[i]+7)&255);
const calls=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(r=>[r.op,r.arg].join('/')).join();
const commands=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
const event=(a,b,id)=>{
 const stream=commands(id),expect=scriptState(data,{fieldWorld:2},state(a),stream);
 for(const {op,operand} of stream)if(op===0xee)expect[11]=operand;
 check(expect.equals(state(b)),'Original state '+id);
};
const captures=q.storyShots.filter(s=>s.flight?.submitted);
check(state('edge').equals(resume.state)&&xy('edge').join()==='127,66','Resume full party');
const ref=worldBoundary(data,{state:state('edge'),world:0,vehicle:4,x:127,y:66,direction:1});
check(f('flood')[23]===ref.world&&xy('flood').join()==='32,222'&&ref.state.equals(state('flood'))&&
 calls('edge','flood')==='2/'+ref.song+',7/'+(ref.sound&127),'C556 flooded world');
check(captures.slice(1).every(s=>f(s.label)[23]===2),'Keep flooded page across gates');
check(['wreck-air','wreck-sea','deck','cabin','joined','outside','aboard','temple','blessed','island','cave','passage','bridge','water2','water3','water4','sanctum'].map(l=>f(l)[24]).join()==='255,255,63,65,65,255,255,66,163,255,67,81,82,69,70,71,218','Room sequence');
check(['wreck-air','wreck-sea','deck','aboard','temple'].map(l=>f(l)[79]).join()==='4,3,0,3,0','Enterprise and walking');
check(['elder','sick','aria','shard','seal'].map(l=>shot(l+'-text-0').text).join()==='769,771,237,773,32','Source text selectors');
check(calls('offer','joined')==='7/5,7/9,2/44,4/126'&&calls('shard-text-0','blessed')==='2/23,4/126','F8 event sound order');
check(shot('revive-text-0').text===750&&shot('restore-text-0').text===751,'Temple spring selectors');
event('offer','joined',150);
check(state('joined')[11]===5&&state('joined').subarray(192,256).equals(state('offer').subarray(192,256)),'EE05 without E7');
check(state('thief')[256]===8&&state('thief')[27]<state('temple')[27],'Thief via field menu');
const rested=state('rested');
for(let at=256;at<512;at+=64){
 check(!(rested[at+2]&192)&&rested.readUInt16LE(at+12)===rested.readUInt16LE(at+14),'Spring HP');
 for(let i=48;i<64;i+=2)check(rested[at+i]===rested[at+i+1],'Spring MP');
}
event('shard-text-0','blessed',151);
check(state('blessed')[41]&128,'Shard');
event('door','open',77);
check(state('open')[41]&64&&state('sanctum')[11]===5,'Opened seal and retained guest');
check(((f('sanctum')[0]+7)&63)===6,'Sanctum x');
check(((f('sanctum')[1]+7)&63)===21,'Sanctum y');
check(q.entries.length&&q.entries.every(e=>!e.boss&&
 ((e.formation>=259&&e.formation<=262)||(e.formation>=279&&e.formation<=283))),'Flood encounter groups');
const surface=state('flood');surface[8]=2;
const pixels=await auditLandings(data,region,{home,storyShots:[shot('edge')]})+
 await auditLandings(data,worldRegion(data,surface),{home,storyShots:captures.slice(1)});
check(pixels===captures.length*160*144,'Complete picture set');
const link=await readRegion(ROOT,'paired'),residentViews=verifyResidentViews(link);
check(!link.stats.staleSources.length&&link.stats.fixedRomFree>0&&link.stats.fixedWramFree>0,'Cartridge capacity');
console.log({residentViews,frames:q.frames,stack:q.stack.untouched,formations:q.entries.map(e=>e.formation),steps:q.commands.length,
 pixels,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs,requests:sound.requests.length,sfx:sound.requests.filter(t=>t.op===7).length});

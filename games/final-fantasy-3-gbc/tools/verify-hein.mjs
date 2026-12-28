// Continue the post-crystal party in a private cartridge. The only
// transformation is the original AE5C save boundary, before boot.
import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {campaign} from './world-source.mjs';
import {storyTrace,scriptState} from './story-field-audit.mjs';
import {storySites,worldExit} from './story-field-source.mjs';
import {originalTreasure} from './treasure-source.mjs';
import {sourceSeal} from './state-source.mjs';
import {rewardTables} from './battle-victory-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {passageLayout} from './desch-audit.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {verifyResidentViews} from './verify-profile-pool.mjs';
import {denseSchedule} from './battle-dense-oam-audit.mjs';
import {auditLandings} from './division-route.mjs';

const {local,data}=await input(),dir=ROOT+'/build/scene-paired',runner=ROOT+'/build/hein-runner';
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const previous=await read(process.argv[2]),landing=previous.storyShots.find(t=>t.label==='fire-exit');
check(previous.done&&landing?.world,'Pass the completed fire result.json as the first argument');
const field=Buffer.from(landing.field,'hex'),party=Buffer.from(landing.state,'hex');
const x=(landing.origin[0]+field[0])&255,y=(landing.origin[1]+field[1])&255;
check(x===30&&y===16&&!field[79]&&!party[11],'Crystal checkpoint');
const resume={state:sourceSeal(data,party,[0,0,x,y]),counter:Buffer.from([field[14],field[15],field[76]])};
const {bytes,symbols:all,region,file}=await campaign(data,{write:true,resume});
const tozus={mage:3,castle:true};
const romSha256=hash(bytes),out=dir+'/hein-route-'+romSha256.slice(0,12)+(process.argv.includes('--poll')?'-fast':'');
const output=out+'/result.json',config=out+'/boot.json',reuse=process.argv.includes('--reuse');
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/mesen-hein-');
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
check(JSON.stringify(await read(config))===JSON.stringify(spec)&&q.done&&q.boots===1&&q.stack.untouched>0&&q.romSha256===romSha256&&q.home===home,'Castle boot');
const log=await fs.readFile(output+'.audit.log','utf8');
const sound=await auditJourneyAudio(data,dir,q,log);
let plans=0;
for(const {initial,records,count} of q.denseRuns){
 const plan=Buffer.from(records,'hex');
 denseSchedule(Buffer.from(initial,'hex'),plan,count);
 if(count>=9)plans++;
}
check(plans>0,'Observe the late castle OAM cluster');
const shot=label=>{
 const s=q.storyShots.find(t=>t.label===label);
 check(s,'Missing shot '+label);return s;
};
const state=l=>Buffer.from(shot(l).state,'hex'),f=l=>Buffer.from(shot(l).field,'hex');
const worldAt=(l,x,y)=>shot(l).world&&[x,y].every((v,i)=>((shot(l).origin[i]+f(l)[i]+7)&255)===v);
const visible=(l,id)=>!!(state(l)[128+(id>>3)]&(1<<(id&7)));
const flag=(l,n)=>!!(state(l)[32+(n>>3)]&(1<<(n&7)));
const labels=['fire-exit','keeper','opened','passage','alive','cache','treasure','supplied','ship','tokkul','capture-done','hole-done','tiny','escape-done','human','corridor','rooms','upper','ramp','approach','released'];
const status=[258,322,386,450];
const mapAt=(label,map)=>f(label)[24]===map;
check(worldAt('fire-exit',37,23)&&state('fire-exit').subarray(192).equals(party.subarray(192)),'Resume previous inventory, party, spells and jobs');
check(flag('keeper',89)&&flag('keeper',87)&&flag('keeper',30)&&!flag('keeper',90)&&
 [157,218].every(n=>visible('keeper',n)&&!visible('opened',n))&&!visible('keeper',103)&&visible('opened',103),'Keeper F5 and F4');
check(mapAt('passage',91)&&status.every(i=>!(state('alive')[i]&192)&&state('alive').readUInt16LE(i+10)>0),'Vault spring');
const loot=originalTreasure(data,state('cache'),0,91,10,28);
check(loot&&!loot.battle&&[64,192].every(i=>loot.state.subarray(i,i+64).equals(state('treasure').subarray(i,i+64))),'91F7 and EA3D vault chest');
check(status.every(i=>state('supplied').readUInt16LE(i+10)===state('supplied').readUInt16LE(i+12)),'Inn recovery');
check(worldAt('ship',38,32)&&f('ship')[79]===3&&mapAt('tokkul',55)&&!flag('tokkul',25)&&flag('tokkul',30),'Enterprise voyage');
check(flag('capture-done',126)&&mapAt('capture-done',135)&&mapAt('hole-done',135)&&
 status.every(i=>!(state('hole-done')[i]&8)&&(state('tiny')[i]&8)&&!(state('human')[i]&8))&&
 mapAt('escape-done',136)&&[181,182,170,171].every(n=>!visible('escape-done',n)),'Capture and Mini escape');
check([202,203,649,3,25,102,744,169,170,171,172,162,163].every(id=>q.storyShots.some(s=>s.text===id)),'Story text sequence');
const {x:wx,y:wy}=worldExit(data),before=state('approach'),after=state('released');
check(mapAt('approach',139)&&q.entries.at(-1).formation===83&&q.entries.at(-1).boss&&
 q.entries.some(e=>e.formation>=40&&e.formation<=44)&&q.storyShots.some(s=>Buffer.from(s.field,'hex')[24]===173)&&
 worldAt('released',wx,wy)&&flag('released',25)&&!flag('released',3)&&!flag('released',121)&&!visible('released',176),'Hein, forest and world exit');
const site=storySites(data)[0],trace=storyTrace(data,site);
check(scriptState(data,site,before,trace.before).equals(state('challenge')),'Original pre-F7 reservation');
const returned=Buffer.from(q.victories.at(-1).state,'hex');
check(scriptState(data,site,returned,trace.after).equals(state('event-done'))&&
 shot('event-done').pc===trace.after.at(-1).offset-0x58010+1,'Forest FF and persistent result');
const fanfare=sound.requests.findLastIndex(r=>r.op===2&&r.arg===7);
check(fanfare>=0&&JSON.stringify(sound.requests.slice(fanfare+1).map(r=>[r.op,r.arg]))===JSON.stringify(trace.sound),'F7 return, forest and world sounds');
const pay=rewardTables(data).victory_rows.subarray(210*6,211*6);
const living=status.filter(i=>!(after[i]&192)).length;
check(living&&after.readUIntLE(28,3)-before.readUIntLE(28,3)===pay.readUInt16LE(2)&&
 status.every(i=>after.readUIntLE(i+1,3)-before.readUIntLE(i+1,3)===
 ((after[i]&192)?0:Math.floor(pay.readUInt16LE()/living))),'Hein reward and EXP');
const quantity=s=>s[224+s.subarray(192,224).indexOf(158)];
check(after.subarray(192,224).includes(158)&&quantity(after)===(before.subarray(192,224).includes(158)?quantity(before):0)+1,'F6 Wind Fang');
const pixels=await auditLandings(data,region,{home:q.home,storyShots:labels.map(shot)},passageLayout(data));
// Native readers use an absolute pitch-table base. A capacity check alone
// cannot detect a preceding cell directory shifting that table.
const link=await readRegion(ROOT,'paired');
const conversion=await fs.readFile(dir+'/conversion.bin');
check(link.linked.symbols._text_audio_bank6===0x64000&&conversion.length===4128&&
 bytes.subarray(6*16384,6*16384+conversion.length).equals(conversion),'Mounted APU table');
const residentViews=verifyResidentViews(link);
const {profiles}=await read(dir+'/encounter-resources.json');
for(const id of [41,42]){
 const group=profiles.filter(p=>p.key[0]===id);
 check(group.some(p=>p.types[5]!==255)&&group.every(p=>p.types.length===8&&p.types[6]===255&&p.types[7]===255),'Menu spare slots '+id);
}
console.log({plans:q.denseRuns.length,clustered:plans,residentViews,frames:q.frames,stack:q.stack.untouched,formations:q.entries.map(e=>e.formation),steps:q.commands.length,
 pixels,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs,sfx:sound.requests.filter(t=>t.op===7).length});

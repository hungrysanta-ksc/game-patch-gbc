// Continue the actual Owen journey in a private cartridge. The only
// transformation is the original AE5C save boundary, before boot.
import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {campaign} from './world-source.mjs';
import {sourceSeal} from './state-source.mjs';
import {rewardTables} from './battle-victory-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {passageLayout} from './desch-audit.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {verifyResidentViews} from './verify-profile-pool.mjs';
import {auditLandings} from './division-route.mjs';

const {local,data}=await input(),dir=ROOT+'/build/scene-paired',runner=ROOT+'/build/mini-runner';
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const previous=await read(process.argv[2]),landing=previous.storyShots.find(t=>t.label==='released');
check(previous.done&&landing?.world,'Pass the completed Owen result.json as the first argument');
const field=Buffer.from(landing.field,'hex'),party=Buffer.from(landing.state,'hex');
const x=(landing.origin[0]+field[0])&255,y=(landing.origin[1]+field[1])&255;
check(x===56&&y===25&&!field[79]&&!party[11],'Owen checkpoint');
const resume={state:sourceSeal(data,party,[0,0,x,y]),counter:Buffer.from([field[14],field[15],field[76]])};
const {bytes,symbols:all,region,file}=await campaign(data,{write:true,resume});
const tozus={mage:3,dwarf:true};
const romSha256=hash(bytes),out=dir+'/dwarf-'+romSha256.slice(0,12);
const output=out+'/result.json',config=out+'/boot.json',reuse=process.argv.includes('--reuse');
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/mesen-dwarf-');
const symbols=Object.fromEntries(Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535).map(([k,v])=>[k.slice(1),v]));
const dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local bossFormation=81\nlocal journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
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
check(JSON.stringify(await read(config))===JSON.stringify(spec)&&q.done&&q.boots===1&&q.stack.untouched>0&&q.romSha256===romSha256&&q.home===home,'Dwarf boot');
const log=await fs.readFile(output+'.audit.log','utf8');
const sound=await auditJourneyAudio(data,dir,q,log);
const shot=label=>{
 const s=q.storyShots.find(t=>t.label===label);
 check(s,'Missing shot '+label);return s;
};
const state=l=>Buffer.from(shot(l).state,'hex'),f=l=>Buffer.from(shot(l).field,'hex');
const worldAt=(l,x,y)=>shot(l).world&&[x,y].every((v,i)=>((shot(l).origin[i]+f(l)[i]+7)&255)===v);
const visible=(l,id)=>!!(state(l)[128+(id>>3)]&(1<<(id&7)));
const labels=['released','ship','cavern','hall','inn','rested','return','lake','dry','frogs','deep','human','east','lower','den','boss','victory','horn','back-lower','back-east','back-deep','shore','back-hall','shadow','stand','stolen'];
const flag=(l,n)=>!!(state(l)[32+(n>>3)]&(1<<(n&7)));
const qty=l=>state(l).subarray(192,224).reduce((sum,id,i)=>sum+(id===154?state(l)[224+i]:0),0);
check(worldAt('released',63,32)&&worldAt('ship',63,35)&&f('ship')[79]===3,'Dwarf approach');
check(labels.slice(2).map(l=>f(l)[24]).join()==='85,86,87,87,86,90,90,90,116,116,117,118,119,119,119,119,118,117,116,90,86,86,86,86','Lake stair order');
check(shot('hint-text-0').text===101&&shot('challenge').text===724&&shot('pickup-text-0').text===725,'Hint, challenge and horn');
const charge=data[0x50010+data.readUInt16LE(0x58210+225*2)]*5;
const paying=[258,322,386,450].filter(i=>!(state('inn')[i]&192));
check(state('inn').readUIntLE(28,3)-state('rested').readUIntLE(28,3)===charge*paying.length&&
 paying.every(i=>state('rested').readUInt16LE(i+10)===state('rested').readUInt16LE(i+12)),'Inn price and recovery');
const mp=306+64*tozus.mage;
check(state('dry')[mp]===state('frogs')[mp]+1&&state('deep')[mp]===state('human')[mp]+1,'Toad charges');
for(let i=0;i<4;i++)check(state('frogs')[258+i*64]&32&&!(state('human')[258+i*64]&32),'Toad status');
check(q.entries.filter(e=>e.formation===81).length===1&&state('victory')[11]===4&&!flag('victory',28)&&!qty('victory'),'Shadow after victory');
check(flag('horn',28)&&qty('horn')===1&&qty('stand')===1&&state('stand')[11]===4&&flag('stand',29),'Horn and barrier');
check(!flag('stand',87)&&flag('stolen',87)&&!qty('stolen')&&!state('stolen')[11],'Theft');
check(!visible('boss',156)&&visible('victory',156)&&!visible('horn',156)&&
 [161,191,90].every(id=>visible('stand',id)&&!visible('stolen',id)),'F4/F5 visibility changes');
check([21,22,23,24].every(id=>q.storyShots.some(s=>s.text===id))&&sound.requests.some(r=>r.op===2&&r.arg===61),
 'Barrier and theft messages and F8 song');
check(q.entries.some(e=>e.formation!==81),'Lake encounters');
const gutsco=q.entries.find(e=>e.formation===81);
const {reveal,fallHashes}=(await read(dir+'/encounter-resources.json')).profiles.find(p=>p.profile===gutsco.profile);
const rise=[...log.matchAll(/world-rise:([0-9:,]+)/g)].slice(-Math.ceil(reveal.length/20)).flatMap(m=>m[1].split(','));
const lines=[...log.matchAll(/world-fall:(\d+):(\d+):([0-9:,]+)/g)];
const count=Number(lines.at(-1)?.[2]),end=lines.slice(-Math.ceil(count/20)),fall=end.flatMap(m=>m[3].split(','));
check(reveal.length===72&&rise.length===72&&rise.every((s,i)=>s===i+1+':'+reveal[i]),'Gutsco appearance');
check(fallHashes.length===72&&[72,73].includes(count)&&end.every(m=>m[1]==='1'&&Number(m[2])===count)&&
 fall.length===count&&fall.every((s,i)=>s===Math.min(i,71)+':'+fallHashes[Math.min(i,71)]),'Gutsco removal');
const pay=rewardTables(data).victory_rows.subarray(208*6,209*6);
const old=state('boss'),won=state('victory'),alive=[258,322,386,450].filter(i=>!(won[i]&192)).length;
check(won.readUIntLE(28,3)-old.readUIntLE(28,3)===pay.readUInt16LE(2)&&
 won[27]===old[27]+(pay[4]?(pay[4]>>2)+1:0)&&!(won[147]&8)&&(old[147]&8),'Gutsco rewards and removal');
for(const i of [258,322,386,450])check(won.readUIntLE(i+1,3)-old.readUIntLE(i+1,3)===
 (won[i]&192?0:Math.floor(pay.readUInt16LE()/alive)),'Gutsco EXP '+i);
const pixels=await auditLandings(data,region,{home:q.home,storyShots:labels.map(shot)},passageLayout(data));
// Native readers use an absolute pitch-table base. A capacity check alone
// cannot detect a preceding cell directory shifting that table.
const link=await readRegion(ROOT,'paired');
const conversion=await fs.readFile(dir+'/conversion.bin');
check(link.linked.symbols._text_audio_bank6===0x64000&&conversion.length===4128&&
 bytes.subarray(6*16384,6*16384+conversion.length).equals(conversion),'Mounted APU table');
const residentViews=verifyResidentViews(link);
console.log({residentViews,alive,appearance:rise.length,removal:fall.length,frames:q.frames,stack:q.stack.untouched,formations:q.entries.map(e=>e.formation),steps:q.commands.length,
 pixels,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs,sfx:sound.requests.filter(t=>t.op===7).length});

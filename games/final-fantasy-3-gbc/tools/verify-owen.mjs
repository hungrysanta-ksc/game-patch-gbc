// Continue the actual Enterprise voyage in a private cartridge. The only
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
const state=l=>Buffer.from(shot(l).state,'hex'),f=l=>Buffer.from(shot(l).field,'hex');
const worldAt=(l,x,y)=>shot(l).world&&[x,y].every((v,i)=>((shot(l).origin[i]+f(l)[i]+7)&255)===v);
if(crowd){
 const shots=q.storyShots.filter(s=>s.label.startsWith('crowd'));
 check(shots.length===8&&shots.every(s=>Buffer.from(s.field,'hex')[24]===67),'Valley samples');
 const bag=state('once').subarray(192,224).indexOf(246);
 check(bag>=0&&state('once')[224+bag]===1&&state('learn')[224+bag]===0&&!state('learn')[192+bag]&&
  !(state('once')[520]&16)&&state('learn')[520]===(state('once')[520]|16),'Learn granted Toad scroll');
 const pixels=await auditLandings(data,region,{home:q.home,storyShots:[...shots,shot('learn')]},passageLayout(data));
 console.log({frames:q.frames,pixels,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs});
 process.exit(0);
}
const labels=['offshore','ashore','valley','elder','gift','once','exit','board','tower','full','pool','dry','frogs','deep','human','voice',...Array.from({length:8},(_,i)=>'floor'+(126+i)),'summit','victory','released'];
const flag=(l,n)=>!!(state(l)[32+(n>>3)]&(1<<(n&7)));
const qty=l=>state(l).subarray(192,224).reduce((sum,id,i)=>sum+(id===246?state(l)[224+i]:0),0);
check(worldAt('offshore',63,35)&&f('valley')[24]===67&&f('elder')[24]===68,'Gulgan approach');
check(!flag('elder',26)&&flag('gift',26)&&qty('gift')===qty('elder')+1&&qty('once')===qty('gift'),'Single Toad grant');
check(f('dry')[24]===124&&f('deep')[24]===125&&shot('hint-text-0').text===101,'Owen water gate');
for(let i=0;i<4;i++)check(state('frogs')[258+i*64]&32&&!(state('human')[258+i*64]&32),'Toad status');
for(const [map,text]of [[125,17],[128,19],[129,18]])check(shot('hint-'+map+'-text-0').text===text,'Owen taunt '+map);
for(let i=126;i<=133;i++)check(f('floor'+i)[24]===i,'Owen stairs '+i);
check(f('summit')[24]===134&&q.entries.filter(e=>e.formation===80).length===1&&flag('victory',47),'Medusa victory');
check(shot('released').world&&state('victory')[11]===3&&!state('released')[11]&&flag('released',27)&&!flag('released',2),'Desch departure');
const medusa=q.entries.find(e=>e.formation===80);
const {reveal,fallHashes}=(await read(dir+'/encounter-resources.json')).profiles.find(p=>p.profile===medusa.profile);
const rise=[...log.matchAll(/world-rise:([0-9:,]+)/g)].slice(-Math.ceil(reveal.length/20)).flatMap(m=>m[1].split(','));
const lines=[...log.matchAll(/world-fall:(\d+):(\d+):([0-9:,]+)/g)];
const count=Number(lines.at(-1)?.[2]),end=lines.slice(-Math.ceil(count/20)),fall=end.flatMap(m=>m[3].split(','));
check(reveal.length===128&&rise.length===128&&rise.every((s,i)=>s===i+1+':'+reveal[i]),'Medusa appearance');
check(fallHashes.length===128&&[128,129].includes(count)&&end.every(m=>m[1]==='1'&&Number(m[2])===count)&&
 fall.length===count&&fall.every((s,i)=>s===Math.min(i,127)+':'+fallHashes[Math.min(i,127)]),'Medusa removal');
const pay=rewardTables(data).victory_rows.subarray(207*6,208*6);
const old=state('summit'),won=state('victory'),alive=[258,322,386,450].filter(i=>!(won[i]&192)).length;
check(won.readUIntLE(28,3)-old.readUIntLE(28,3)===pay.readUInt16LE(2)&&
 won[27]===old[27]+(pay[4]?(pay[4]>>2)+1:0)&&!(won[146]&1)&&(old[146]&1),'Medusa rewards and removal');
for(const i of [258,322,386,450])check(won.readUIntLE(i+1,3)-old.readUIntLE(i+1,3)===
 (won[i]&192?0:Math.floor(pay.readUInt16LE()/alive)),'Medusa EXP '+i);
check(worldAt('released',63,32)&&flag('offshore',2)&&!flag('victory',27)&&
 [704,705,706,707,708,709].every(id=>q.storyShots.some(s=>s.label.startsWith('desch-text-')&&s.text===id)),'Desch return sequence');
const whirlpool=l=>{
 const oam=Buffer.from(shot(l).screen.oam,'hex');
 return [...Array(40).keys()].filter(i=>oam[4*i]&&oam[4*i+2]<16&&(oam[4*i+3]&15)===12).length;
};
check(whirlpool('offshore')===4&&whirlpool('released')===0,'D54C visible whirlpool before and after F3');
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

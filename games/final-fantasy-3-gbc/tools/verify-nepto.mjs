// Continue the actual Tozus landing in a private cartridge. The only
// transformation is the original AE5C save boundary, before boot.
import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {campaign} from './world-source.mjs';
import {sourceSeal} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {passageLayout} from './desch-audit.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {verifyResidentViews} from './verify-profile-pool.mjs';
import {auditLandings} from './division-route.mjs';

const {local,data}=await input(),dir=ROOT+'/build/scene-paired',runner=ROOT+'/build/mini-runner';
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const previous=await read(process.argv[2]),landing=previous.storyShots.find(t=>t.label==='valley');
check(previous.done&&landing?.world,'Pass the completed --vikings result.json as the first argument');
const field=Buffer.from(landing.field,'hex'),party=Buffer.from(landing.state,'hex');
const x=(landing.origin[0]+field[0])&255,y=(landing.origin[1]+field[1])&255;
check(x===79&&y===85&&!field[79]&&party[11]===3,'Tozus landing');
const resume={state:sourceSeal(data,party,[0,0,x,y]),counter:Buffer.from([field[14],field[15],field[76]])};
const {bytes,symbols:all,region,file}=await campaign(data,{write:true,resume});
const facilities=process.argv.includes('--facilities'),sea=process.argv.includes('--sea');
check(!(facilities&&sea),'Select one route per boot');
const members=[0,1,2,3],tozus={mage:1,nepto:true,...(facilities?{facilities:true}:{}),...(sea?{sea:true}:{})};
const romSha256=hash(bytes),out=dir+(facilities?'/facilities-':sea?'/sea-':'/nepto-')+romSha256.slice(0,12);
const output=out+'/result.json',config=out+'/boot.json',reuse=process.argv.includes('--reuse');
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/mesen-tozus-');
const symbols=Object.fromEntries(Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535).map(([k,v])=>[k.slice(1),v]));
const dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local bossFormation=79\nlocal journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
if(!reuse&&!process.argv.includes('--built'))await promisify(execFile)(local.dotnet,['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config'],{env});
const spec={tozus,paired:true,worldBoot:0,journey:'hein',towerBattles:true,wait:0,dll,home,rom:file,symbols,romSha256,
 dllSha256:hash(await fs.readFile(dll)),runnerSha256:hash(await fs.readFile(runner+'/VerifyDungeon.dll')),auditPath,audit,output};
if(!reuse){
 await fs.mkdir(out,{recursive:true});await fs.writeFile(config,JSON.stringify(spec));
 console.log(out,tozus);
 try{await promisify(execFile)(local.dotnet,[runner+'/VerifyDungeon.dll',config],{cwd:ROOT,env,timeout:600000,maxBuffer:8e6});}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
}
const q=await read(output);
check(JSON.stringify(await read(config))===JSON.stringify(spec)&&q.done&&q.boots===1&&q.stack.untouched>0&&q.romSha256===romSha256&&q.home===home,'Nepto boot');
const log=await fs.readFile(output+'.audit.log','utf8');
const sound=await auditJourneyAudio(data,dir,q,log);
const shot=label=>{
 const s=q.storyShots.find(t=>t.label===label);
 check(s,'Missing shot '+label);return s;
};
const state=l=>Buffer.from(shot(l).state,'hex'),f=l=>Buffer.from(shot(l).field,'hex');
const worldAt=(l,x,y)=>shot(l).world&&[x,y].every((v,i)=>((shot(l).origin[i]+f(l)[i]+7)&255)===v);
const mask=l=>members.reduce((bits,i)=>bits|((state(l)[258+64*i]&8)?1<<i:0),0);
const gold=l=>state(l).readUIntLE(28,3);
const qty=(l,item)=>{
 const b=state(l),slot=b.subarray(192,224).indexOf(item);
 return slot<0?0:b[224+slot];
};
check(worldAt('valley',86,92)&&f('harbor')[24]===52,'Viking route');
check(gold('lodge')-gold('rested')===10*members.filter(i=>!(state('lodge')[258+64*i]&192)).length,'Viking inn fee');
const labels=['valley','hideout','lodge','rested','lodge-exit','harbor'];
if(!facilities){
 check(worldAt('north',83,80)&&f('enterprise')[79]===3&&worldAt('enterprise',80,80),'Enterprise boarding');
 labels.push('north','enterprise');
}
if(facilities){
 check(f('spring')[24]===53&&f('hall')[24]===52&&f('fired')[24]===52,'Spring and cannon route');
 check(members.some(i=>state('spring')[258+i*64]&128)&&members.every(i=>!(state('revived')[258+i*64]&192)&&state('revived').readUInt16LE(268+i*64)>0),'Spring revival');
 check(sound.requests.filter(r=>r.op===7).slice(-3).map(r=>r.arg).join()==='76,88,88','147 cannon and D0 shake');
 labels.push('spring','revived','hall','fired');
}else if(sea){
 check(!(state('intercepted')[35]&1)&&f('intercepted')[77]===87&&f('intercepted')[78]===5,'Nepto interception');
}else{
 const rat=q.entries.find(t=>t.formation===79);
 check(rat&&q.entries.some(t=>t.formation>=16&&t.formation<=21),'Temple battles');
 const {reveal,fallHashes}= (await read(dir+'/encounter-resources.json')).profiles.find(p=>p.profile===rat.profile);
 const rise=[...log.matchAll(/world-rise:([0-9:,]+)/g)].slice(-Math.ceil(reveal.length/20)).flatMap(m=>m[1].split(','));
 const lines=[...log.matchAll(/world-fall:(\d+):(\d+):([0-9:,]+)/g)];
 const count=Number(lines.at(-1)?.[2]),end=lines.slice(-Math.ceil(count/20));
 const fall=end.flatMap(m=>m[3].split(','));
 check(reveal.length===48&&rise.length===48&&rise.every((s,i)=>s===i+1+':'+reveal[i]),'Giant Rat appearance');
 check(fallHashes.length===48&&[48,49].includes(count)&&end.every(m=>m[1]==='1'&&Number(m[2])===count)&&
  fall.length===count&&fall.every((s,i)=>s===Math.min(i,47)+':'+fallHashes[Math.min(i,47)]),'Giant Rat removal');
 for(const [name,id]of [['temple',96],['cave',97],['east',99],['nest',100],['back-east',99],['back-cave',97],['back-statue',184]]){
  check(f(name)[24]===id&&mask(name)===15,'Mini route '+name);labels.push(name);
 }
 check(!(state('victory')[141]&2)&&(state('victory')[141]&4)&&qty('victory',155)===0,'F7 to 106');
 check(qty('jewel',155)===1&&(state('jewel')[42]&4)&&!(state('jewel')[35]&1),'Eye pickup');
 check(!qty('fang',155)&&qty('fang',160)===qty('offer',160)+1&&(state('fang')[35]&1),'Water Fang');
 check(shot('captain-text-0').text===637&&worldAt('open-sea',79,75)&&f('open-sea')[79]===3,'Captain and released gate');
 labels.push('victory','jewel','fang','coast','return','granted','port','open-sea');
}
const pixels=await auditLandings(data,region,{home:q.home,storyShots:labels.map(shot)},passageLayout(data));
const residentViews=verifyResidentViews(await readRegion(ROOT,'paired'));
console.log({residentViews,frames:q.frames,stack:q.stack.untouched,formations:q.entries.map(e=>e.formation),steps:q.commands.length,
 pixels,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs,sfx:sound.requests.filter(t=>t.op===7).length});

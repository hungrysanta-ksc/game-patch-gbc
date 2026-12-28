// Continue the actual Desch landing in a private cartridge. The only
// transformation is the original AE5C save boundary, before boot.
import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {campaign} from './world-source.mjs';
import {sourceSeal} from './state-source.mjs';
import {fieldJobAssets,sourceFieldCast,sourceFieldScroll} from './field-jobs-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {passageLayout} from './desch-audit.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {verifyResidentViews} from './verify-profile-pool.mjs';
import {auditLandings} from './division-route.mjs';

const {local,data}=await input(),dir=ROOT+'/build/scene-paired',runner=ROOT+'/build/mini-runner';
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const previous=await read(process.argv[2]),landing=previous.storyShots.find(t=>t.label==='desch');
check(previous.done&&landing?.world,'Pass the completed --desch result.json as the first argument');
const field=Buffer.from(landing.field,'hex'),party=Buffer.from(landing.state,'hex');
const x=(landing.origin[0]+field[0])&255,y=(landing.origin[1]+field[1])&255;
check(x===83&&y===74&&!field[79]&&party[11]===3,'Desch landing');
const resume={state:sourceSeal(data,party,[0,0,x,y]),counter:Buffer.from([field[14],field[15],field[76]])};
const {bytes,symbols:all,region,file}=await campaign(data,{write:true,resume});
const {masks}=fieldJobAssets(data),members=[0,1,2,3],known=i=>party[520+64*i];
const eligible=i=>{
 const job=party[256+i*64];
 return job<22&&(masks[3*(247-48)+(job>>3)]&(1<<(job&7)));
};
const canCast=i=>eligible(i)&&party[307+i*64]>=4;
const canLearn=i=>!(known(i)&32)&&known(i).toString(2).split('1').length<=3;
const mage=members.find(i=>canCast(i)&&(known(i)&32))??members.find(i=>canCast(i)&&canLearn(i));
check(mage!==undefined,'The route needs a Mini caster with four level-two MP after resting');
const student=known(mage)&32?(party.subarray(192,224).includes(247)?members.find(i=>!eligible(i)&&party[307+i*64]>0&&canLearn(i))??-1:-1):mage;
const vikings=process.argv.includes("--vikings");
const tozus={mage,student,...(vikings?{vikings:true}:{})},romSha256=hash(bytes),out=dir+(vikings?'/vikings-':'/tozus-')+romSha256.slice(0,12);
const output=out+'/result.json',config=out+'/boot.json',reuse=process.argv.includes('--reuse');
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/mesen-tozus-');
const symbols=Object.fromEntries(Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535).map(([k,v])=>[k.slice(1),v]));
const dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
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
check(JSON.stringify(await read(config))===JSON.stringify(spec)&&q.done&&q.boots===1&&q.stack.untouched>0&&q.romSha256===romSha256&&q.home===home,'Tozus boot');
const sound=await auditJourneyAudio(data,dir,q,await fs.readFile(output+'.audit.log','utf8'));
const shot=label=>{
 const s=q.storyShots.find(t=>t.label===label);
 check(s,'Missing shot '+label);return s;
};
const state=l=>Buffer.from(shot(l).state,'hex'),f=l=>Buffer.from(shot(l).field,'hex');
const worldAt=(l,x,y)=>shot(l).world&&[x,y].every((v,i)=>((shot(l).origin[i]+f(l)[i]+7)&255)===v);
const mask=l=>members.reduce((bits,i)=>bits|((state(l)[258+64*i]&8)?1<<i:0),0);
check(worldAt('desch-start',90,81)&&f('grove')[24]===185&&worldAt('clearing',92,81),'Copse route');
for(const [name,id] of [['restore',751],['revive',750],['cleanse',749]])
 check(shot(name+'-text-0').text===id&&f(name+'-done')[24]===185,'Spring '+name);
for(const i of members){
 const at=258+64*i;
 check(!(state('revive-done')[at]&128)&&state('cleanse-done')[at]===(state('revive-done')[at]&232),'Spring state');
}
if(student>=0){
 const before=state('clearing'),bag=before.subarray(192,224).indexOf(247);
 check(bag>=0&&sourceFieldScroll(data,before,student,bag).state.equals(state('learned')),'A170 inventory');
 if(student!==mage)check(state('learned').equals(state('denied'))&&state('denied')[306+64*student]>0,'Job rejection');
}
const casts=[['one',0,1],['normal',0,0],['mini',4,15]];
if(!vikings)casts.push(['restored',4,0]);
for(const [label,target,bits] of casts){
 const before=state(label+'-target'),after=state(label+'-cast');
 check(sourceFieldCast(data,before,mage,247,target,0,0).state.equals(after)&&mask(label)===bits,'99EB '+label);
}
check(worldAt('closed',95,96)&&f('closed')[9]===132&&mask('closed')===1&&!(state('closed')[46]&128),'Closed entrance');
check(q.commands.length&&q.commands.every(c=>c.speed===1),'Walking cadence');
const battles=q.storyShots.filter(t=>t.label.startsWith('mini-encounter-'));
check(battles.length&&battles.length===q.entries.length&&mask('mini-return')===15,'Natural encounter and return');
for(const [i,t] of battles.entries()){
 const b=Buffer.from(t.flight.records,'hex'),p=state(t.label);
 check(!q.entries[i].boss&&mask(t.label)===15&&b.length===256,'Mini encounter');
 for(const j of members){
  const k=j*64;
  // Temporary conditions may also be set by equipment at battle entry.
  check((b[k+1]&8)&&b.readUInt16LE(k+3)===p.readUInt16LE(k+268)&&
   b.subarray(k+22,k+37).equals(p.subarray(k+288,k+303)),'Mini must preserve the equipment record '+j);
 }
}
check(f('tozus')[24]===43&&(state('tozus')[46]&128)&&mask('tozus')===15,'FB 05');
check(!(state('tozus')[42]&64)&&(state('advice')[42]&64),'F2 86');
check(f('village')[24]===43&&f('village')[11]===15&&f('village')[12]===12&&mask('village')===15,'Village clearing');
check(state('advice').equals(state('restricted'))&&mask('protected')===15&&(vikings||worldAt('outside',95,96)),'Protected form');
const labels=['desch-start','grove','restore-done','revive-done','cleanse-done','clearing','one','closed','normal',
 'mini','mini-return','tozus','advice','protected','village'];
if(!vikings)labels.push('outside','restored');
else{
 const at={inn:46,'tozus-rested':46,'inn-exit':43,'magic-store':47,'bread-store':50,
  clinic:44,ill:44,healed:44,vault:45,treasures:45,tunnel:123,'tunnel-west':183,valley:255,hideout:51,vikings:51};
 for(const [label,map] of Object.entries(at)){
  labels.push(label);check(f(label)[24]===map&&mask(label)===15,'Mini route '+label);
 }
 const gold=l=>state(l).readUIntLE(28,3),qty=(l,item)=>{
  const b=state(l),slot=b.subarray(192,224).indexOf(item);
  return slot<0?0:b[224+slot];
 };
 check(qty('purchase',175)===qty('inn',175)+1&&gold('inn')-gold('purchase')===data.readUInt16LE(0x21e10+350),'Tozus antidote sale');
 const living=members.filter(i=>!(state('purchase')[258+64*i]&192));
 check(gold('purchase')-gold('tozus-rested')===20*living.length,'8E27 Tozus inn');
 check(shot('doctor-text-0').text===613&&!(state('ill')[34]&64)&&(state('healed')[34]&64)&&
  qty('healed',175)===qty('ill',175)-1,'Clinic item 23 / event 182');
 for(const id of [40,41]){
  const item=data[0x3c10+id],bit=1<<(id&7);
  check((state('vault')[69]&bit)&&!(state('treasures')[69]&bit)&&
   qty('treasures',item)===qty('vault',item)+1,'Shared chest '+id);
 }
 check(worldAt('valley',86,92),'West exit');
}
const pixels=await auditLandings(data,region,{home:q.home,storyShots:labels.map(shot)},passageLayout(data));
const residentViews=vikings?verifyResidentViews(await readRegion(ROOT,'paired')):undefined;
console.log({residentViews,frames:q.frames,stack:q.stack.untouched,formations:q.entries.map(e=>e.formation),steps:q.commands.length,
 pixels,mage,student,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs,sfx:sound.requests.filter(t=>t.op===7).length});

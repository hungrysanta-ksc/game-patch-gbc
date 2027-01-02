import {keyRoute,auditKeys} from './key-route.mjs';
// Test the two F7 continuations without splitting the event. Use the AE5C
// checkpoint above the mansion or start at the Dark Cave's outside landing.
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
const {bytes,file:rom,symbols:all}=await campaign(data,{resume}),romSha256=hash(bytes),image=rom.split('/').at(-1);
// Concurrent routes get their own SRAM and captures. Never truncate
// the shared image while another emulator has the same ROM open.
if(!reuse)try{await fs.writeFile(rom,bytes,{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;}
check(hash(await fs.readFile(rom))===romSha256&&!((await readRegion(ROOT,'paired')).stats.staleSources.length),'Use the current paired route');

const eventsOnly=process.argv.includes('--events-only'),reverse=process.argv.includes('--reverse');
const revisiting=process.argv.includes('--revisit'),full=process.argv.includes('--full');
const beforeFang=process.argv.includes('--before'),partial=process.argv.includes('--partial');
const skip=revisiting||beforeFang,voyage=process.argv.includes('--voyage');
check(Number(revisiting)+Number(beforeFang)+Number(partial)+Number(voyage)<=1,'Choose one portal condition');
check(!voyage||!eventsOnly,'Natural flight required');
const saved=beforeFang?prior.storyShots.find(s=>s.label==='fang-arrival'):
 partial?prior.storyShots.find(s=>s.label.startsWith('key-')&&s.flight?.submitted):prior.storyShots.at(-1);
const joined=unpack(saved.state),cleared=partial||revisiting;
check(prior.done&&prior.boots===1&&!saved.world&&unpack(saved.field)[24]===(cleared?121:147)&&
 !!(joined[36]&32)!==beforeFang&&joined.subarray(192,224).includes(161)!==beforeFang&&
 (partial?[64,128].includes(joined[38]&192):(joined[38]&192)===(revisiting?192:0))&&
 (joined[41]&16)===(cleared?16:0)&&(cleared?saved.label.startsWith('key-'):saved.label.startsWith('fang')),
 'Supply a completed '+(cleared?'duel':'dark cave')+' result');
// The separate voyage starts on the actual Invincible landing retained
// on entering the Dark Cave. Leave both vehicle records untouched.
if(voyage)check(joined.subarray(1,8).join()==='48,64,3,1,211,95,3','Both parked airships');
// Optional higher-level combat fixture. Keep all progression, vehicles
// and inventory from the Dark Cave checkpoint. Never export save data.
const partyFile=process.argv.find(v=>v.startsWith('--party='))?.slice(8);
check(!full||eventsOnly&&partyFile,'Use --full with --events-only and --party');
if(partyFile){
 check(!skip&&!partial&&!voyage,'Use --party only on a first duel');
 const record=(await fs.readFile(partyFile)).subarray(0x800,0xc00);
 check(record.length===1024&&sourceValid(data,record,3),'AE97 third slot');
 record.copy(joined,256,256,1024);
}
const supplied=sourceSeal(data,joined,voyage?[3,0,204,88]:[3,6,119,185]);
check(sourceValid(data,supplied,2)&&supplied.subarray(192).equals(joined.subarray(192)),'AE5C carried party');
const legs=keyRoute(data,supplied,{voyage,skip,partial,reverse});
const battery=Buffer.alloc(32768,255);supplied.copy(battery,1024);
const mode=voyage?'voyage':revisiting?'revisit':beforeFang?'before':partial?'partial':eventsOnly?'events':'route';
const out=dir+'/keys-'+(partyFile?'legacy-':'')+mode+'-'+(reverse?'reverse-':'')+(full?'full-':'')+romSha256.slice(0,12),output=out+'/result.json',config=out+'/boot.json';
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/keys-');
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
const spec={...(eventsOnly?{keyIsolation:true}:{}),tozus:{dark:legs,manorKeys:true,...(full?{fullBag:true}:{}),...(voyage?{fromCave:true}:{}),mage:3,aria:true},paired:true,worldBoot:2,journey:'surface',towerBattles:true,wait:0,dll,home,rom,symbols,romSha256,
 dllSha256:hash(await fs.readFile(dll)),runnerSha256:hash(await fs.readFile(runner+'/VerifyDungeon.dll')),auditPath,audit,output};
if(!reuse){
 await fs.writeFile(config,JSON.stringify(spec));
 try{await run(local.dotnet,[runner+'/VerifyDungeon.dll',config],{cwd:ROOT,env,timeout:4*60*60*1000,maxBuffer:8e6});}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
}
check(JSON.stringify(await read(config))===JSON.stringify(spec),'Verification configuration');
const q=await read(output),shot=label=>q.storyShots.find(s=>s.label===label);

const boot=Buffer.from(supplied);
if(voyage)for(let n=0;n<4;n++){
 boot[14]=(boot[14]+64)&255;
 if(!(boot[258+boot[14]]&192))break;
}
check(q.done&&q.romSha256===romSha256&&q.boots===1&&q.home===home&&shot('air').state===boot.toString('hex'),'Probe boot');
check(q.stack.untouched>32&&(!q.entries.length||q.stack.guard==='a7'.repeat(16)),'DE00 stack mark and DDF0 battle guard');
const sound=await auditJourneyAudio(data,dir,q,await fs.readFile(output+'.audit.log','utf8'));
const summary={frames:q.frames,stack:q.stack.untouched,requests:sound.requests.length,
 sfx:sound.requests.filter(r=>r.op===7).length,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs};
console.log({...summary,steps:q.commands.length,formations:q.entries.map(e=>e.formation)});
console.log(await auditKeys(data,q,sound,legs,(await read(dir+'/encounter-resources.json')).profiles,
 {voyage,skip,partial,cleared,beforeFang,eventsOnly,full}));

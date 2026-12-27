// Display-load diagnostic only. Use the unmodified bound ROM, the live
// party and the mode-2 display request port. Keep this separate from
// the mode-3, joypad-only world/encounter/reward/resume acceptance runs.
import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {bindPair} from './world-source.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';

const {data,local}=await input(),[a,one,b,two]=process.argv.slice(2);
const {bytes,symbols:all}=await bindPair(data,await fs.readFile(a),+one,await fs.readFile(b),+two);
const romSha256=hash(bytes),symbols=Object.fromEntries(Object.entries(all).filter(([k])=>k.startsWith('_')).map(([k,v])=>[k.slice(1),v]));
const dir=ROOT+'/build/scene-paired',runner=ROOT+'/build/world-sweep',out=runner+'/'+romSha256.slice(0,16);
const catalog=JSON.parse(await fs.readFile(dir+'/encounter-resources.json'));
const references=new Map(),fixtures=[];
for(const region of ['world','surface']){
 const flat=await readRegion(ROOT,region);
 for(const [i,key]of flat.keys.entries()){
  check(!references.has(key.join()),'Duplicate regional layout');
  references.set(key.join(),flat.parts[i]);
 }
}
// The older regional links stop at the two original routes. Decode
// additional entries from the NES before comparing the linked GBC LCD.
const {deathMachine}=await import('./battle-death-resources.mjs');
const {residentEnemy}=await import('./battle-resident-bg.mjs');
for(const p of catalog.profiles){
 const terrain=catalog.bounds.find(b=>b[0]+256*b[14]===p.key[0])[15];
 if(p.key[0]<=12||p.key[0]===254||p.key[0]===78||(p.key[0]>=45&&p.key[0]<=48)||p.key[0]===77||(p.key[0]>=312&&p.key[0]<=321)){
  const {p:source}=deathMachine(data,{terrain,formation:p.key[0],counts:p.key.slice(1,5),back:!!p.key[5]});
  const bg=residentEnemy(source);
  const raw=await fs.readFile(dir+'/generated/raw/encounter'+p.profile+'.chr');
  check(raw.subarray(0,bg.patterns.length).equals(bg.patterns),'Unmodified entry prefix');
  references.set(p.key.join(),{patterns:raw,maps:bg.maps,objects:bg.residual,palette:bg.palette});
 }
 const ref=references.get(p.key.join()),id=p.key[0];
 check(p.profile===4+fixtures.length&&ref&&hash(ref.patterns)===p.patternsSha256&&hash(ref.maps)===p.mapsSha256,'Unknown layout '+p.profile);
 const raw=await fs.readFile(dir+'/generated/raw/encounter'+p.profile+'.chr');
 check(raw.equals(ref.patterns),'Raw chr differs from regional link '+p.profile);
 fixtures.push({id,profile:p.profile,bytes:raw.length,terrain,counts:Buffer.from(p.key.slice(1,5)).toString('hex')});
}
check(fixtures.length===476&&new Set(catalog.profiles.map(p=>p.key.join())).size===references.size,'Incomplete display sweep');
const dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
const dllSha256=hash(await fs.readFile(dll)),reuse=process.argv.includes('--reuse');
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).filter(([,v])=>v>=0xc000&&v<=65535).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
const run=args=>promisify(execFile)(local.dotnet,args,{cwd:ROOT,env,maxBuffer:8e6,timeout:2400000});
await fs.mkdir(out,{recursive:true});
await fs.writeFile(out+'/verified.json',JSON.stringify({verified:false,romSha256}));
if(!reuse&&!process.argv.includes('--built'))await run(['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config']);
const rom=out+'/sweep.gbc',runnerSha256=hash(await fs.readFile(runner+'/VerifyDungeon.dll'));
if(!reuse)await fs.writeFile(rom,bytes);
check(hash(await fs.readFile(rom))===romSha256,'Sweep cartridge mismatch');

// One owner per emulation process, including battery, debugger and bus log.
// A shard runs consecutive entries on the same display to expose stale
// state, e.g. crossing 255→256. No state or RAM shared among workers.
const jobs=[];
for(const world of [0,3]){
 const list=fixtures.filter(f=>(f.id>=256)===!!world);
 check(list.length===(world?246:230),'Expected complete world page');
 for(let i=0;i<list.length;i+=46)jobs.push({world,profileSweep:list.slice(i,i+46)});
}
function checkPicture(q,f){
 const p=catalog.profiles[f.profile-4],ref=references.get(p.key.join());
 check(q.id===f.id&&q.profile===f.profile&&q.frames>q.loaded&&q.loaded>q.begin,'Sweep publication order '+f.profile);
 const maps=Buffer.alloc(704),oam=Buffer.alloc(32),bg=Buffer.from(q.bg,'hex');
 // Slots 2 and 3 are owned by the terrain/UI. Check every enemy
 // colour group the actual visible cells select, including 340's 5..7.
 const groups=new Set();
 for(let i=0;i<616;i++)if(i%56<20&&ref.patterns.subarray(16*ref.maps[i],16*(ref.maps[i]+1)).some(Boolean))groups.add(ref.maps[616+i]&7);
 for(const g of groups)check(g*8+8<=ref.palette.length&&bg.subarray(g*8,g*8+8).equals(ref.palette.subarray(g*8,g*8+8)),'Enemy palette '+p.profile+'/'+g);
 for(let y=0;y<22;y++)ref.maps.copy(maps,32*y,56*y,56*y+32);
 // Settled ring origin is zero. Icons occupy eight hardware entries,
 // the four heroes occupy 24, then the source enemy colour fragments.
 let count=0;
 for(let i=0;i<p.residualObjects;i++){
  const cell=ref.objects.subarray(5*i),x=cell.readUInt16LE(0);
  if(x>=160&&x<=440)continue;
  oam.set([cell[2]+16,x>440?x-440:x+8,cell[3],cell[4]],4*count++);
 }
 for(const [name,want]of Object.entries({chr:ref.patterns,settled:ref.patterns,maps,oam,palette:ref.palette.subarray(0,32)})){
  const got=Buffer.from(q[name],'hex');
  check(got.equals(want),'Sweep '+name+' mismatch at profile '+p.profile+', offset '+want.findIndex((v,i)=>got[i]!==v));
 }
 return count;
}
async function verify({world,profileSweep},i){
 const path=out+'/batch'+i,config=path+'.config',output=path+'.json';
 if(!reuse){
  const home=await fs.mkdtemp(ROOT+'/.local/mesen-sweep-');
  await fs.writeFile(config,JSON.stringify({journey:world?'amon':'hein',paired:true,profileSweep,dll,dllSha256,runnerSha256,home,rom,symbols,romSha256,auditPath,audit,output}));
  await run([runner+'/VerifyDungeon.dll',config]);
 }
 const spec=JSON.parse(await fs.readFile(config)),r=JSON.parse(await fs.readFile(output));
 check(spec.paired&&spec.audit===audit&&spec.dllSha256===dllSha256&&spec.runnerSha256===runnerSha256&&spec.home===r.home&&
  spec.romSha256===romSha256&&JSON.stringify(spec.profileSweep)===JSON.stringify(profileSweep),'Stale sweep batch '+i);
 check(r.romSha256===romSha256&&r.done&&r.boots===1&&r.entries.length===profileSweep.length,'Incomplete batch '+i);
 const {requests,bus,timerSpreadMs}=await auditJourneyAudio(data,dir,r,await fs.readFile(output+'.audit.log','utf8'));
 const effects=requests.filter(q=>q.op===7&&q.arg===24).length;
 check(effects===profileSweep.length&&requests.filter(q=>q.op===2).length>profileSweep.length,'Missing sound requests in '+i);
 const residuals=r.entries.reduce((sum,q,j)=>sum+checkPicture(q,profileSweep[j]),0);
 return {world,profiles:r.entries.map(q=>q.profile),frames:r.frames,apuWrites:bus[6],timerSpreadMs,effects,residuals};
}
// Let all observers close their own logs even if another worker fails.
const results=await Promise.allSettled(jobs.map(verify));
const errors=results.filter(result=>result.status==='rejected').map(result=>result.reason);
if(errors.length)throw new AggregateError(errors,'Display sweep failed');
const batches=results.map(r=>r.value),seen=batches.flatMap(b=>b.profiles);
check(new Set(seen).size===476&&seen.includes(255)&&seen.includes(256),'Incomplete paired placements');
const sum=k=>batches.reduce((s,b)=>s+b[k],0);
const report={romSha256,dllSha256,runnerSha256,profiles:seen.length,highIds:seen.filter(n=>n>=256).length,frames:sum('frames'),
 effects:sum('effects'),apuWrites:sum('apuWrites'),maxSpreadMs:Math.max(...batches.map(b=>b.timerSpreadMs)),residuals:sum('residuals'),
 scope:'Mode 2 diagnostic reloads with direct display and cursor sound requests. Includes both directions. No natural encounter, command or replacement coverage.'};
await fs.writeFile(out+'/verified.json',JSON.stringify({...report,batches},null,2)+'\n');
console.log(report);

import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {bindJourney} from './journey-save.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {playSeedOriginal} from './play-seed-source.mjs';
import {encounterOriginal} from './field-encounter-source.mjs';
import {nativeReference} from './native-reference.mjs';
import {sourceEquipmentStats} from './battle-equipment-source.mjs';
import {effectsAssets} from './battle-effects-assets.mjs';
import {sourceAction} from './engine-fixtures.mjs';

const {data,local}=await input();
const {route,state,file:rom,bytes,symbols:all}=await bindJourney(data,await fs.readFile(process.argv[2]),Number(process.argv[3]));
const symbols=Object.fromEntries(Object.entries(all).filter(([k])=>k.startsWith('_')).map(([k,v])=>[k.slice(1),v]));
const dir=ROOT+'/build/scene-journey',runner=ROOT+'/build/journey-runner',out=dir+'/'+route;
await fs.mkdir(out,{recursive:true});
const romSha256=hash(bytes),config=out+'/config.json',output=out+'/result.json',auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local journeyAudit=true\nlocal sym={'+Object.entries(symbols).filter(([,v])=>v>=0xc000&&v<=65535).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
if(!process.argv.includes('--reuse')){
 const home=await fs.mkdtemp(ROOT+'/.local/mesen-journey-');
 await fs.writeFile(config,JSON.stringify({journey:route,run:process.argv.includes('--run'),dll:local.mesenCore,home,rom,symbols,romSha256,auditPath,audit,output}));
 const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
 const jobs=process.argv.includes('--built')?[]:[['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config']];
 jobs.push([runner+'/VerifyDungeon.dll',config]);
 for(const args of jobs)try{const r=await promisify(execFile)(local.dotnet,args,{cwd:ROOT,env,maxBuffer:8e6,timeout:1200000});console.log(r.stdout);}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
}
const actual=JSON.parse(await fs.readFile(output)),log=await fs.readFile(output+'.audit.log','utf8');
check(actual.done&&actual.boots===1&&actual.romSha256===romSha256,'One boot, current cartridge');
const {groups:maps}=makeMapAssets(data,{verify:false});
const catalog=JSON.parse(await fs.readFile(dir+'/encounter-resources.json'));
const linked=(symbol,n)=>{
 const address=all['_'+symbol],at=(address>>>16)*16384+(address&16383);
 check(address&&n+(address&16383)<=16384,'Resource extent '+symbol);
 return bytes.subarray(at,at+n);
};
const hand=linked('live_menu_anchors',24*catalog.profiles.length);
const numbers=linked('effect_anchors',16*(catalog.profiles.length+4));
let anchors=0;
for(const p of catalog.profiles){
 for(const [i,type]of p.types.entries()){
  if(type===255)continue;
  const j=(p.profile-4)*24+2*i,k=p.profile*16+2*i;
  check(hand[j]<=144&&hand[j+1]<=128&&numbers[k]<=128&&numbers[k+1]<=136,'Complete cursor and four digits '+p.profile+'/'+i);
  anchors++;
 }
}
const [formation,...params]=catalog.profiles[0].key;
const glyphs=effectsAssets(data,[{formation,counts:params.slice(0,4),back:!!params[4],partyStatus:[0,0,0,0]}]).values.tiles;
check(anchors===208&&glyphs.length===528&&linked('effect_tiles',528).equals(glyphs),'Source number, MISS and recovery tiles');
const start=Buffer.from(actual.shots[0].party,'hex'),expected=Buffer.from(state);
if(!state[8]){
 for(const id of [181,182,170,171])expected[128+(id>>3)]&=~(1<<(id&7));
}else if(expected[179]&1){
 const k=expected.subarray(192,224).indexOf(157);
 if(!--expected[224+k])expected[192+k]=0;
 expected[179]&=254;
}
check(start.equals(expected),'Source save and approach switches');
const trip=actual.shots.filter(s=>s.label==='map').map(s=>Buffer.from(s.field,'hex')[24]);
check(trip.join()===(route==='hein'?'142,143,139':'236,237'),'Map order');
let rolls=0,prev=Buffer.alloc(79),battles=[];
for(const step of actual.commands){
 const a=Buffer.from(step.before,'hex'),b=Buffer.from(step.after,'hex');
 check([14,15,76].every(i=>prev[i]===a[i]),'RNG continuity across stairs and battles');
 check(b.readUInt16LE(28)===a.readUInt16LE(28)+1,'One tile per input');
 const map=a[24]+(a[23]?256:0);
 check(a[25]===data[0x73e10+map],'Map encounter rate');
 // Read the destination terrain from the original layer, including
 // no-encounter entrance/exit cells. Do not infer rolls from a trigger.
 const props=maps.properties[map],tile=maps.layout[maps.selection[map][0]][((b[1]+7)&31)*32+((b[0]+7)&31)];
 const flags=maps.collision[props[0]>>5][2*tile];
 if(!(flags&128)&&(flags&64)){
  rolls++;a[17]=0;const ref=encounterOriginal(data,14,a);
  check([14,15,76,77].every(i=>ref[i]===b[i])&&!!(ref[10]&32)===!!(b[10]&32),'Original BDB9/BD4D decision '+rolls);
  if(ref[10]&32)battles.push((a[23]?256:0)+ref[77]);
 }else check([14,15,76].every(i=>a[i]===b[i]),'Entrance does not roll');
 prev=b;
}
check(battles.length&&actual.entries.length===battles.length+1,'Random encounters precede F7');
const captures=[...log.matchAll(/encounter-entropy:(\d+):([a-f0-9]+):([a-f0-9]+)/g)].slice(-actual.entries.length);
const returns=actual.shots.filter(s=>s.label==='return');
for(const [i,e]of actual.entries.entries()){
 const c=captures[i],boss=i===battles.length;
 check(e.boss===boss&&e.formation===(boss?(route==='hein'?83:365):battles[i]),'Formation page');
 check(c&&Number(c[1])===e.seed&&playSeedOriginal(data,Buffer.from(c[2],'hex'),Buffer.from(c[3],'hex'))===e.seed,'Live play-state ADC '+i);
 const ref=encounterEntryOriginal(data,e.formation,e.seed,Buffer.from(e.party,'hex'));
 check(e.counts===Buffer.from(ref.counts).toString('hex')&&e.type===ref.type,'Original count and entry');
 const profile=catalog.profiles.find(p=>p.profile===e.profile);
 check(profile.key.join()===[e.formation,...ref.counts,+(ref.type===136)].join()&&e.terrain===(route==='hein'?78:85),'Selected resources');
 if(!boss){
  const s=returns[i],f=Buffer.from(s.field,'hex'),during=Buffer.from(c[2],'hex');
  check(s.cycles===i+1&&(s.result===64||s.result===2)&&[0,1,14,15,23,24,76].every(j=>f[j]===during[j]),'Return to same cell and RNG');
  const next=Buffer.from(actual.entries[i+1].party,'hex');
  // 88A4 copies the save to battle, then AA16 recomputes derived stats
  // after level/job gains. Restore the field row after back-attack inversion.
  const prior=Buffer.from(s.party,'hex');
  for(let j=256;j<512;j+=64){
   const row=j+256+15,flags=prior[row]&1;
   if(actual.entries[i+1].type===136)prior[row]^=1;
   const stats=sourceEquipmentStats(data,Buffer.concat([prior.subarray(j,j+64),prior.subarray(j+256,j+320),Buffer.alloc(64)]));
   stats.copy(prior,j,0,64);stats.copy(prior,j+256,64,128);
   prior[row]=(prior[row]&254)|flags;
  }
  check(prior.subarray(256).equals(next.subarray(256)),'Persistent party and equipment after AA16');
 }
}
const calls=new Map();
for(const [,q]of log.matchAll(/journey-call:([\d,]+)/g)){
 const [id,tick,op,arg]=q.split(',').map(Number);calls.set(id,{tick,op,arg});
}
// Field song may have been submitted before the bus observer attached.
if(!calls.has(1)&&actual.requests.length)calls.set(1,actual.requests[0]);
const requests=Array.from({length:actual.external},(_,i)=>calls.get(i+1));
check(requests.every(Boolean)&&requests.some(r=>r.op===7)&&requests.some(r=>r.op===2),'Every song and sound request');
const base=Buffer.from(actual.audioBase,'hex'),last=Buffer.from(actual.audio.at(-1).consumed,'hex');
const audio=nativeReference(data,await fs.readFile(dir+'/conversion.bin'),{plan:[],ticks:last.readUInt32LE(0)+32,beforeTick(c,t){for(const r of requests)if(r.tick===t)sourceAction(c,r.op,r.arg);}});
const initial=audio.advanceToEvent(base.readUInt32LE(4)).gbWrites;
let ticks=0,prior=actual.audio[0].timer,min=0,max=0,end;
for(const a of actual.audio){
 const b=Buffer.from(a.consumed,'hex');end=audio.advanceToEvent(b.readUInt32LE(4));
 check(end.ticks===b.readUInt32LE(0)&&end.sourceHash===b.readUInt16LE(8)&&end.gbHash===b.readUInt16LE(10),'Source and converted stream '+a.frame);
 ticks+=(a.timer-prior)&65535;prior=a.timer;
 const d=ticks/4096-(a.master-actual.audio[0].master)/a.rate;min=Math.min(min,d);max=Math.max(max,d);
}
const bus=[...log.matchAll(/roundtrip-bus:([\d,]+)/g)].at(-1)?.[1].split(',').map(Number);
check(bus&&[1,3,5,8].every(i=>bus[i]===0)&&bus[6]===end.gbWrites-initial&&bus[7]===end.gbHash,'Video and APU bus');
check(max-min<0.0005&&[...log.matchAll(/roundtrip-timer-if:(\d+)/g)].at(-1)?.[1]==='0','Timer continuity');
const report={route,trip,anchors,entryTypes:actual.entries.map(e=>e.type),sfx:requests.filter(r=>r.op===7).length,steps:actual.commands.length,rolls,battles,outcomes:returns.map(s=>s.result),boss:actual.entries.at(-1).formation,frames:actual.frames,requests:requests.length,apuWrites:bus[6],bus,timerSpreadMs:(max-min)*1000};
await fs.writeFile(out+'/verified.json',JSON.stringify(report,null,2));console.log(report);

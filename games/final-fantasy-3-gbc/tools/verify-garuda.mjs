import {auditNautilus,westPassage} from './saronia-audit.mjs';
// A separate victory probe. Never change the campaign save or the party
// in the continuous route. Reuse that run's actual Dragoon equipment.
import fs from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ROOT,input,hash,check} from './source.mjs';
import {sourceSeal,sourceValid} from './state-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {formationRecords} from './battle-resource-contracts.mjs';
import {victoryReference} from './battle-victory-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {decodeEvent} from './registry-core.mjs';
import {scriptState} from './story-field-audit.mjs';
import {campaign,worldRegion} from './world-source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {auditLandings} from './division-route.mjs';
import {originalTreasure} from './treasure-source.mjs';

const {data,local}=await input(),dir=ROOT+'/build/scene-paired';
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const prior=await read(process.argv[2]);
check(/^[0-9a-f]{64}$/.test(prior.romSha256),'Route ROM hash');
const nautilus=process.argv.includes('--nautilus'),reuse=process.argv.includes('--reuse');
const west=process.argv.includes('--west');
const argus=process.argv.find(v=>v.startsWith('--argus='))?.slice(8);
check(!west||(!argus&&!nautilus),'West wing uses the existing Nautilus image');
// Rebind to a new link using the same floating-continent checkpoint as
// verify-aria. A previous release's GBC image is never patched in place.
async function cartridge(){
 if(!argus){
  const file=dir+'/ff3-pair-'+prior.romSha256.slice(0,12)+'.gbc';
  const bytes=await fs.readFile(file);
  check(hash(bytes)===prior.romSha256,'Previous paired route');
  return {file,bytes};
 }
 const first=await read(argus),edge=first.storyShots.find(s=>s.label==='edge');
 const f=Buffer.from(edge.field,'hex'),xy=edge.origin.map((o,i)=>(o+f[i])&255);
 check(first.done&&edge.world&&xy.join()==='120,59'&&f[79]===4,'Argus checkpoint');
 const resume={state:sourceSeal(data,Buffer.from(edge.state,'hex'),[0,4,...xy]),counter:Buffer.from([f[14],f[15],f[76]])};
 return campaign(data,{resume,write:!reuse});
}
const {bytes,file:rom}=await cartridge(),romSha256=hash(bytes),image=rom.split('/').at(-1);
check(hash(await fs.readFile(rom))===romSha256,'Current paired route image');
const region=await readRegion(ROOT,'paired'),{symbols:all}=region.linked;
check(!region.stats.staleSources.length&&(!nautilus||argus),'Use the current paired route');
function checkpoint(){
 if(west){
  const won=prior.storyShots.find(s=>s.label==='garuda-done');
  check(prior.done&&prior.boots===1&&won&&prior.storyShots.some(s=>s.label==='doga-ready'),'Pass a completed Nautilus route');
  // Revisit the castle from its approach with the party at victory,
  // before taking any treasure or speaking to the engineers.
  return {supplied:sourceSeal(data,Buffer.from(won.state,'hex'),[3,0,75,60])};
 }
 const start=prior.storyShots.find(s=>s.label==='armed'),entry=prior.storyShots.find(s=>s.label.startsWith('mini-encounter-')&&s.frames>start?.frames);
 check(prior.done&&prior.boots===1&&start?.world&&entry?.flight?.records&&prior.entries.at(-1).formation===361,'Pass a Saronia result after Dragoon equipment and castle entry');
 let state=Buffer.from(start.state,'hex');
 const records=Buffer.from(entry.flight.records,'hex'),rng=Buffer.concat([physicalRng(data),Buffer.alloc(3)]);
 const actors=[0,1,2,3].map(i=>256+64*i);
 check(state[11]===6&&actors.every(i=>state[i]===11)&&records.length===256,'Prince and four Dragoons');
 // Exercise BB49 on the two types in formation 265 until the level fixture
 // is ready. No emulator RAM writes, victory override or combat seed override.
 let rewards=0;
 const {monsters:ids,countRanges}=formationRecords(data)[265];
 const counts=countRanges.map(n=>n&15);
 check(counts.join()==='2,2,0,0','Formation 265 maximum group');
 for(let i=0;i<4;i++)records[i*64+1]&=63;
 while(actors.some(i=>state[i+1]<32)){
  check(++rewards<=512,'BB49 progression');
  const next=victoryReference(data,{state,records,ids,counts,uses:Buffer.alloc(16),rng});
  state=next.state;next.counter.copy(rng,256);
 }
 for(const i of actors){
  state[i+2]&=63;
  state.writeUInt16LE(state.readUInt16LE(i+14),i+12);
 }
 return {supplied:sourceSeal(data,state,[3,0,75,67]),rewards,displayLevels:actors.map(i=>state[i+1]+1)};
}
const {supplied,rewards,displayLevels}=checkpoint();
check(sourceValid(data,supplied,2),'Surface save');
const ram=Buffer.alloc(32768,255);supplied.copy(ram,1024);
const out=dir+(west?'/west-route-':nautilus?'/nautilus-route-':'/garuda-proof-')+romSha256.slice(0,12),output=out+'/result.json',config=out+'/boot.json';
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/garuda-growth-');
if(!reuse){
 await fs.mkdir(home+'/Saves');
 await fs.writeFile(home+'/Saves/'+image.replace('.gbc','.srm'),ram);
}
const symbols=Object.fromEntries(Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535).map(([k,v])=>[k.slice(1),v]));
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local bossFormation=83\nlocal journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
const runner=ROOT+(west?'/build/west-probe':nautilus?'/build/nautilus-probe':'/build/garuda-probe'),dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
console.log(out);
await fs.mkdir(out,{recursive:true});
const run=promisify(execFile);
if(!reuse)await run(local.dotnet,['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config'],{env});
const spec={tozus:{...(west?{westProbe:true}:nautilus?{nautilus:true}:{}),garuda:true,castleProbe:true,mage:3,aria:true},paired:true,worldBoot:2,journey:'surface',towerBattles:true,wait:0,dll,home,rom,symbols,romSha256,
 dllSha256:hash(await fs.readFile(dll)),runnerSha256:hash(await fs.readFile(runner+'/VerifyDungeon.dll')),auditPath,audit,output};
if(!reuse){
 await fs.writeFile(config,JSON.stringify(spec));
 try{await run(local.dotnet,[runner+'/VerifyDungeon.dll',config],{cwd:ROOT,env,timeout:1200000,maxBuffer:8e6});}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
}
check(JSON.stringify(await read(config))===JSON.stringify(spec),'Verification configuration');
const q=await read(output),shot=label=>q.storyShots.find(s=>s.label===label);
check(q.done&&q.romSha256===romSha256&&q.boots===1&&q.stack.untouched&&q.home===home&&shot('castle-probe').state===supplied.toString('hex'),'Probe boot');
const sound=await auditJourneyAudio(data,dir,q,await fs.readFile(output+'.audit.log','utf8'));
const summary={frames:q.frames,stack:q.stack.untouched,requests:sound.requests.length,
 sfx:sound.requests.filter(r=>r.op===7).length,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs};
if(west){
 const party=n=>Buffer.from(shot(n).state,'hex');
 for(const [label,id] of Object.entries({castle:22,west:27,secret:27,west2:28,west3:29,west4:30})){
  const f=Buffer.from(shot(label).field,'hex');
  check(f[23]===3&&f[24]===id,'West wing '+label);
 }
 const box=originalTreasure(data,party('west4'),3,30,21,12,makeMapAssets(data,{verify:false}).groups);
 check(box?.item===169&&box.text===shot('westbox-text-0').text&&box.state.equals(party('west-end')),'West wing EA3D');
 const captures=q.storyShots.filter(s=>s.flight?.submitted);
 const pixels=await auditLandings(data,worldRegion(data,party('castle-probe')),{home,storyShots:captures},westPassage);
 check(pixels===8*160*144,'West wing snapshots');
 console.log({pixels,...summary});
}else{
 check((nautilus||q.entries.length===1)&&q.entries[0].formation===361&&q.entries[0].terrain===13&&q.entries[0].counts==='01000000','Garuda formation');
 check(shot('garuda-takeoff').frames<shot('garuda-landing').frames&&shot('garuda-done'),'Jump, land and win');
 const pages=prefix=>[...new Set(q.storyShots.filter(s=>s.label.startsWith(prefix)).map(s=>s.text))].join();
 check(pages('garuda-intro-')==='892,893,150,151,152,153,154,155'&&pages('garuda-end-text-')==='156,157','F0/F1 pages');
 const ops=decodeEvent(data,data.readUInt16LE(0x58610+2*158)).commands;
 const expected=scriptState(data,{fieldWorld:3},Buffer.from(shot('garuda-end-text-0').state,'hex'),ops.slice(ops.findIndex(c=>c.op===247)+1));
 expected[11]=0;expected[46]|=32;
 const end=shot('garuda-done');
 check(end.state===expected.toString('hex')&&Buffer.from(end.field,'hex')[24]===23&&(expected[37]&8)&&!(expected[165]&4)&&!(expected[168]&64)&&(expected[172]&48)===32,'Guest, door and event switches');
 const songs=sound.requests.slice(0,end.serial).filter(r=>r.op===2).map(r=>r.arg);
 check(songs.includes(46)&&songs.slice(-7).join()==='61,42,7,46,19,24,5','Conditional castle music');
 if(nautilus){
  console.log(await auditNautilus(data,q,end.frames,1));
 }
 console.log({rewards,displayLevels,songs,...summary});
}

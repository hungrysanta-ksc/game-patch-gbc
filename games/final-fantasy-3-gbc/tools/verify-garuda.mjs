// A separate victory probe. Never change the campaign save or the party
// in the continuous route. Reuse that run's actual Dragoon equipment.
import fs from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ROOT,input,hash,check} from './source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {stateCpu,sourceSeal,sourceValid} from './state-source.mjs';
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
 const pixels=await auditLandings(data,worldRegion(data,party('castle-probe')),{home,storyShots:captures},(g,map,s)=>{
  if(map!==283||s.label!=='secret')return;
  g.layout=[...g.layout];
  const id=g.selection[map][0],t=g.layout[id]=Buffer.from(g.layout[id]);
  // Each D6/D7 opens only the first remaining matching cell.
  for(const tile of [91,92,91,92]){
   const i=t.indexOf(tile);if(i>=0)t[i]+=2;
  }
 });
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
  const f=n=>Buffer.from(shot(n).field,'hex'),party=n=>Buffer.from(shot(n).state,'hex');
  const loc=n=>[f(n)[24],...[0,1].map(i=>shot(n).world?(shot(n).origin[i]+f(n)[i]+7)&255:(f(n)[i]+7)&63)];
  const path={gallery:[24,26,3],throne:[26,5,9],treasury:[23,10,30],'vault-lower':[39,13,4],courtyard:[22,15,14],
   hangar:[31,5,29],unlocked:[22,20,18],'castle-exit':[255,82,69],'nautilus-port':[255,83,71],
   'nautilus-air':[255,83,71],'wind-gate':[255,96,219],'wind-inside':[255,96,217],
   'doga-overhead':[255,126,192],'doga-parked':[255,126,192],'doga-manor':[57,10,3]};
  for(const [name,expected]of Object.entries(path))check(f(name)[23]===3&&loc(name).join()===expected.join(),'Landing '+name+' '+loc(name));
  const ids=n=>pages(n+'-text-'),ops=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
  const apply=(n,id)=>scriptState(data,{fieldWorld:3},party(n),ops(id));
  check(ids('king')==='903'&&ids('engineers')==='910,158,911'&&ids('engineers-again')==='912','King and engineer dialogue');
  const {groups}=makeMapAssets(data,{verify:false});
  let loot=party('treasury');
  for(const [map,x,y,name]of [[23,9,30,'s'],[23,9,29,'m'],[23,9,28,'n'],[39,26,15,'inner']]){
   const box=originalTreasure(data,loot,3,map,x,y,groups);
   check(box?.tile===125&&Number(ids('vault-'+name))===box.text,'EA3D chest '+name);
   loot=box.state;
  }
  check(loot.equals(party('vault-full')),'Castle rewards and chest switches');
  const ship=apply('hangar',159);
  check(!(party('hangar')[32]&64)&&(ship[32]&64)&&ship.equals(party('received'))&&ship.equals(party('unlocked')),'Engineer switch and repeated talk');
  check(ship.subarray(0,4).equals(Buffer.of(0,83,71,3))&&f('nautilus-port')[79]===0&&f('nautilus-air')[79]===6,'Dormant Enterprise slot becomes Nautilus');
  check(!(party('wind-gate')[47]&1)&&apply('wind-gate',41).equals(party('wind-inside'))&&(party('wind-inside')[47]&1),'F2 78 and C3');
  const r=worldRegion(data,ship),flight=q.commands.filter(t=>Buffer.from(t.before,'hex')[79]===6);
  // A neutral frame between every input restarts the first half-speed step.
  check(flight.length===179&&flight.every(t=>2*t.speed===r.travel[6][1]&&Buffer.from(t.after,'hex')[79]===6),'Nautilus movement');
  const afterGate=flight.slice(122);
  let x=96,y=217,encounters=0;
  const cpu=stateCpu(data),m=cpu.m;cpu.banks=[46,61,62,63];m.set(party('wind-inside'),0x6000);
  m[0x78]=3;m[0x42]=6;
  const gate=f('wind-inside');
  m[0xf5]=gate[14];m[0xf6]=gate[15];m[0xf7]=gate[76];
  check(flight.slice(0,122).every(t=>{const a=Buffer.from(t.before,'hex'),b=Buffer.from(t.after,'hex');return b[10]!==32&&a[14]===b[14]&&a[15]===b[15]&&a[76]===b[76];}),'No sky encounters outside the wind');
  for(const step of afterGate){
   const pre=Buffer.from(step.before,'hex'),post=Buffer.from(step.after,'hex'),d=post[4];
   check(pre[14]===m[0xf5]&&pre[15]===m[0xf6]&&pre[76]===m[0xf7],'Continuous sky encounter cursor');
   m[0x27]=x-7;m[0x28]=y-7;m[0xab]=m[0x6c]=0;
   x+=(d===1)-(d===2);y+=(d===4)-(d===8);
   const cell=r.cells[256*y+x];
   check((r.collision[cell*2]&208)===64,'Traversable corridor '+x+','+y);
   cpu.call(0xbc68);
   check(post[14]===m[0xf5]&&post[15]===m[0xf6]&&post[76]===m[0xf7]&&post[10]===(pre[76]===m[0xf7]?0:32),'BC68 cursor '+x+','+y);
   if(post[10]===32){
    const e=q.entries[++encounters];
    const original=encounterEntryOriginal(data,e.formation,e.seed,Buffer.from(e.party,'hex'));
    check(e.formation===256+m[0x6a]&&e.terrain===r.collision[2*cell+1]&&e.type===original.type&&
     e.counts===Buffer.from(original.counts).toString('hex'),'BC68 sky encounter '+encounters);
   }
  }
  check(x===126&&y===192&&f('doga-overhead')[79]===6&&f('doga-parked')[79]===0&&
   party('doga-parked').subarray(1,4).equals(Buffer.of(x,y,3)),'Landing and parking');
  const [foot,door]=q.commands.slice(-3,-1).map(t=>Buffer.from(t.after,'hex'));
  m.set(party('doga-parked'),0x6000);m[0x42]=0;m[0x27]=x-7;m[0x28]=y-7;cpu.call(0xbc68);
  check(encounters>0&&q.entries.length===encounters+1&&foot[79]===0&&foot[4]===8&&foot[10]===0&&
   foot[14]===m[0xf5]&&foot[15]===m[0xf6]&&foot[76]===m[0xf7]&&door[4]===1&&door[10]===128&&
   r.collision[r.cells[191*256+127]*2+1]===7,'BC68 on foot and Doga gate');
  check(ids('doga')==='55,56,57,58,226'&&ids('advice0')==='213'&&ids('advice1')==='214','Doga event and alternating advice');
  const joined=apply('doga-text-0',84);joined[11]=ops(84).find(t=>t.op===238).operand;
  check(joined[11]===7&&joined.equals(party('doga-follow'))&&joined.equals(party('doga-ready'))&&(joined[41]&1),'Doga guest and switches');
  const captures=q.storyShots.filter(s=>s.frames>=end.frames&&s.flight?.submitted);
  const pixels=await auditLandings(data,r,{home,storyShots:captures});
  check(captures.length>=20&&pixels===captures.length*160*144,'All castle and flight snapshots');
  console.log({pixels,steps:q.commands.length,air:flight.length,encounters,formations:q.entries.map(e=>e.formation)});
 }
 console.log({rewards,displayLevels,songs,...summary});
}

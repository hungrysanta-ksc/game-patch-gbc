import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {bindPair,worldSlot} from './world-source.mjs';
import {stateCpu,segment,sourceValid,sourceSeal} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {selectionTables} from './battle-select-source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';

const [a,one,b,three]=process.argv.slice(2),{local,data}=await input();
const {bytes,symbols:all}=await bindPair(data,await fs.readFile(a),+one,await fs.readFile(b),+three);
const resumeSlot=Number(process.argv.find(x=>x.startsWith('--resume='))?.slice(9));
const dir=ROOT+'/build/scene-paired',runner=ROOT+(resumeSlot?'/build/division-slot-runner':'/build/division-load-runner');
const romSha256=hash(bytes),symbolEntries=Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535);
const symbols=Object.fromEntries(symbolEntries.map(([k,v])=>[k.slice(1),v]));
const reuse=process.argv.includes('--reuse'),read=async p=>JSON.parse(await fs.readFile(p,'utf8')),buf=h=>Buffer.from(h,'hex');
const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
const run=async args=>{
 try{const x=await promisify(execFile)(local.dotnet,args,{cwd:ROOT,env,maxBuffer:8e6,timeout:process.argv.includes('--walk')?3600000:900000});console.log(x.stdout);}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
};
if(!reuse&&!process.argv.includes('--built'))await run(['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config']);
const dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
const dllSha256=hash(await fs.readFile(dll)),runnerSha256=hash(await fs.readFile(runner+'/VerifyDungeon.dll'));
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');

import {deathMachine} from './battle-death-resources.mjs';
import {residentEnemy} from './battle-resident-bg.mjs';
import {pairedCatalog} from './encounter-catalog.mjs';

const cave=worldSlot(data,await fs.readFile(a),+one),surface=worldSlot(data,await fs.readFile(b),+three);
const table=selectionTables(data).tables.ff3_job_commands;
const catalog=pairedCatalog(data);
import {sourceJobChange,sourceUnequip,sourceMenuClear} from './field-jobs-source.mjs';
import {divisionRoute,auditDivisionWalk,auditDetached,auditLandings} from './division-route.mjs';
const walking=process.argv.includes('--walk'),isolate=process.argv.includes('--isolate');
import {auditResume} from './verify-restart.mjs';
const trained=process.argv.includes('--trained');
check(!trained||(walking&&!isolate),'Training party only for full encounter walks');
const detached=process.argv.includes('--unused');
check(!isolate||walking,'Route required');
const maps=process.argv.find(x=>x.startsWith('--maps='))?.slice(7).split(',').map(Number)??(resumeSlot?[137]:detached?[174]:walking?(isolate?[137,164]:[164]):[137,143,145,170,173]);
// Optional controlled table coverage. The standard walks never write F7.
const requested=Number(process.argv.find(x=>x.startsWith('--formation='))?.slice(12));
const replace=process.argv.includes('--replace');
// Controlled 87BE entry for the cross-species trial only. Never
// flip a loaded map or overwrite an in-progress battle RNG cursor.
const divisionSeed=process.argv.includes('--back')?46:undefined;
if(divisionSeed!==undefined)check(replace,'Back attack needs the 318 reuse trial');
const report=[];
for(const id of maps){
 let state=Buffer.from(surface.state);
 if(resumeSlot){
  // One living character with one HP. Actual encounter, damage and
  // defeat flow execute without a write into the running game.
  for(let j=0;j<4;j++){
   state[258+j*64]=j?128:0;
   state.writeUInt16LE(j?0:1,268+j*64);
  }
 }
 if(trained){
  // Diagnostic late-game party. No live HP, RNG, encounter or outcome writes.
  check(id===137&&state[256]===21,'Use the ninja save');
  for(let j=0;j<4;j++){
   const a=256+64*j;
   state.copy(state,a+256,512,576);
   state[a]=21;state[a+1]=98;state[a+16]=98;
   state.fill(99,a+18,a+28);
   state.writeUInt16LE(9999,a+12);state.writeUInt16LE(9999,a+14);
  }
 }
 if(walking&&id===164){
  // The leader lacks a Run command. Apply the save's own unlocked
  // Thief job and pay its real cost via the NES menu before sealing.
  const t=sourceJobChange(data,sourceUnequip(data,state,0).state,0,8);
  check(t.check===112&&t.state[256]===8,'Thief for Escape');
  state=sourceMenuClear(data,t.state);
 }
 let divisionCounter;
 if(requested){
  check(requested>=314&&requested<=321,'Split fixture range');
  for(let n=0;n<256;n++){
   const c=stateCpu(data),m=c.m;
   m[0x78]=3;m[0x48]=id;m[0xf8]=255;m[0x6c]=m[0xab]=0;m[0xf5]=m[0xf6]=0;m[0xf7]=n;
   c.call(0xbdb9);
   if(m[0xab]===32&&m[0x6a]+256===requested){divisionCounter=n;break;}
  }
  check(divisionCounter!==undefined,'Formation not in group');
 }
 if(replace)check(requested===318,'Cross-species fixture');
 const plan=walking||detached?null:Array.from({length:4},(_,i)=>{
  const job=state[256+i*64],command=[0,2].includes(i)?5:4;
  const slot=table.subarray(job*4,job*4+4).indexOf(command);
  check(slot>=0,'Command row');
  return {job,slot,command,fightTarget:replace&&i===(divisionSeed===undefined?1:3)?'U':undefined};
 });
 const [x,y]=id===164?[45,64]:[212,95];
 const seed=sourceSeal(data,state,[3,0,x-7,y-7]);
 check(sourceValid(data,seed,+three),'AE97 battery');
 const out=dir+'/division/'+romSha256.slice(0,16)+'/'+(resumeSlot?'load-'+resumeSlot+'-':detached?'unused-':trained?'trained-':isolate?'travel-':walking?'route-':'')+id+(requested?'-'+requested:'')+(replace?'-reuse':'')+(divisionSeed!==undefined?'-back':''),rom=out+'/ff3-pair-'+romSha256.slice(0,12)+'.gbc';
 const config=out+'/boot.json',output=out+'/result.json';
 const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/mesen-division-');
 const spec={divisionSeed,divisionMap:id,divisionCounter,divisionReuse:replace,worldBoot:0,paired:true,ordinary:-1,jobRoute:plan,roundOnly:true,inside:id===170?'UD'.repeat(64):id===137?'DU'.repeat(64):'D'+'DU'.repeat(64),
  reinforce:false,wait:0,journey:'amon',dll,home,rom,symbols,romSha256,dllSha256,runnerSha256,auditPath,audit,output};
 if(walking){
  check(!requested&&!replace&&[137,164].includes(id),'World entrance');
  for(const k of ['divisionMap','jobRoute','ordinary','roundOnly','inside'])delete spec[k];
  Object.assign(spec,{divisionWalkOnly:isolate,worldBoot:1,divisionRoute:divisionRoute(data,id),ascent:true,towerBattles:id===137&&!isolate,jobThird:[...table].filter((_,i)=>i%4===2)});
 }
 if(detached){
  check(!walking&&!requested&&!replace&&id===174,'Detached probe');
  for(const k of ['jobRoute','ordinary','roundOnly','inside'])delete spec[k];
  Object.assign(spec,{worldBoot:1,unusedDoor:[6,59]});
 }
 if(resumeSlot){
  check(!walking&&!detached&&!replace&&!requested&&id===137&&+one===1&&+three===3&&[1,2,3].includes(resumeSlot),'Resume slots');
  for(const k of ['divisionMap','jobRoute','ordinary','roundOnly','inside'])delete spec[k];
  Object.assign(spec,{worldBoot:1,resumeSlot});
 }
 const disk=Buffer.alloc(32768,255);
 cave.state.copy(disk,(+one-1)*1024);seed.copy(disk,(+three-1)*1024);
 if(resumeSlot===2)surface.state.copy(disk,1024);
 if(!reuse){
  await fs.mkdir(out,{recursive:true});await fs.writeFile(rom,bytes);
  await fs.mkdir(home+'/Saves');await fs.writeFile(home+'/Saves/'+rom.split('/').at(-1).replace('.gbc','.srm'),disk);
  await fs.writeFile(config,JSON.stringify(spec));
  await run([runner+'/VerifyDungeon.dll',config]);
 }
 const q=await read(output);
 check(JSON.stringify(await read(config))===JSON.stringify(spec)&&(await fs.readFile(rom)).equals(bytes)&&q.done&&q.boots===1&&q.stack.untouched&&q.romSha256===romSha256&&(walking||detached||resumeSlot||q.entries.length===1),'Interrupted or stale run');
 if(resumeSlot){
  const sound=await auditJourneyAudio(data,dir,q,await fs.readFile(output+'.audit.log','utf8'));
  const verified=await auditResume(data,q,sound,disk.subarray(0,3072),resumeSlot,resumeSlot===1?cave.region:surface.region);
  report.push({...verified,frames:q.frames,stack:q.stack.untouched,writes:sound.bus[6],spread:sound.timerSpreadMs,sfx:sound.requests.filter(r=>r.op===7).length});
  console.log(JSON.stringify(report.at(-1)));
  continue;
 }
 if(walking||detached){
  const sound=await auditJourneyAudio(data,dir,q,await fs.readFile(output+'.audit.log','utf8'));
  const route=detached?auditDetached(data,q):auditDivisionWalk(data,catalog,spec,q);
  if(trained){
   check(buf(q.storyShots[0].state).equals(seed),'Trained battery at boot');
   check(!route.isolate&&route.rooms.length===11&&route.rooms.every(id=>id>=137&&id<=147)&&
    route.transitions===22&&route.steps===976&&route.rolls===954,'Complete 137..147 walk');
   check(q.shots.filter(s=>s.label==='return').every(s=>s.result===64),'All ordinary battles won');
  }
  const pixels=await auditLandings(data,surface.region,q);
  report.push({id,...route,trained,pixels,frames:q.frames,stack:q.stack.untouched,writes:sound.bus[6],spread:sound.timerSpreadMs,sfx:sound.requests.filter(r=>r.op===7).length});
  console.log(JSON.stringify(report.at(-1)));
  continue;
 }
 const entry=q.entries[0],{formation,type}=entry,back=type===136;
 if(divisionSeed!==undefined)check(back&&entry.seed===divisionSeed,'Source-selected rear attack');
 if(requested)check(formation===requested,'Wrong F7 fixture');
 const source=encounterEntryOriginal(data,formation,entry.seed,buf(entry.party));
 const room=catalog.maps.find(m=>m.map===id&&m.world===3),group=catalog.groups.find(g=>g.id===room.group&&g.page===256);
 check(group.slots.includes(formation)&&room.background===entry.terrain&&type===source.type&&source.counts.join()===buf(entry.counts).join(),'BD4D and A02A');
 const step=q.commands.at(-1),before=buf(step.before),after=buf(step.after),cpu=stateCpu(data),m=cpu.m;
 check(before[24]===id&&before[23]===3&&before[25]===data[0x73e10+256+id],'Entered source room');
 m[0x78]=3;m[0x48]=id;m[0xf8]=before[25];m[0x6c]=m[0xab]=0;
 m[0xf5]=before[14];m[0xf6]=before[15];m[0xf7]=before[76];m[0x6a]=before[77];cpu.call(0xbdb9);
 check(after[10]===32&&m[0xab]===32&&m[0xf5]===after[14]&&m[0xf6]===after[15]&&m[0xf7]===after[76]&&m[0x6a]+256===formation,'BDB9 last step');
 const sound=await auditJourneyAudio(data,dir,q,await fs.readFile(output+'.audit.log','utf8'));
 const vacant=replace?q.menuShots.find(s=>s.label.startsWith('job-execute-')&&(s.dead&128)):null;
 if(replace)check(vacant&&buf(vacant.visible)[0]===0,'Dead occupant before B93A');
 const pictures=q.menuShots.filter(s=>s===vacant||s.label==='job-open'||s.label==='job-next'||s.label.startsWith('division-'));
 check(pictures.some(s=>s.label.startsWith('division-'))&&pictures.at(-1).label==='job-next','Reveal and command recovery');
 const changes=[];
 for(const s of pictures){
  const live=buf(s.records).subarray(808,816);
  check(live.filter(t=>t<255).length===buf(s.records)[822],'B93A count');
  for(let slot=0;slot<6;slot++){
   check(!!(s.dead&(128>>slot))===(live[slot]===255),'BB0A slot '+slot);
   if(live[slot]!==255)check(buf(s.visible)[slot]===live[slot],'Visible occupant '+slot);
  }
  const {m,p}=deathMachine(data,{formation,counts:source.counts,back});
  const c=m.c;
  c.m.set(live,0x7daf);
  c.a=252;segment(c,0xb959,0xb985);c.a=0xa0;c.x=0x20;m.call(0xba4a);
  const bg=residentEnemy({...p,initialPpu:Buffer.from(m.ppu.bytes)}),v=buf(s.screen.vram);
  const start=0x1840+((s.screen.itemRaster.top&8)?1024:0);
  for(let y=1;y<11;y++)for(let x=back?5:0;x<(back?20:15);x++){
   const at=start+32*y+x,t=v[at],k=y*56+x,u=bg.maps[k],attr=v[at+8192];
   check((attr&8)&&v.subarray(8192+16*t,8208+16*t).equals(bg.patterns.subarray(16*u,16*u+16))&&(!u||attr===bg.maps[616+k]),'B959 plane '+[id,formation,s.label,x,y,t,u,attr]);
  }
  changes.push([...live.subarray(0,6)]);
 }
 if(replace)check(changes[0][0]===0&&changes[1][0]===255&&changes[2]?.[0]===1&&changes.at(-1)[0]===1,'Former caller not replaced');
 report.push({id,formation,divisionCounter,replace,counts:source.counts,type,frames:q.frames,stack:q.stack.untouched,changes,writes:sound.bus[6],spread:sound.timerSpreadMs,sfx:sound.requests.filter(r=>r.op===7).length});
 console.log(JSON.stringify(report.at(-1)));
}
await fs.writeFile(dir+'/division/'+romSha256.slice(0,16)+'/report-'+(resumeSlot?'load-'+resumeSlot+'-':detached?'unused-':trained?'trained-':isolate?'travel-':walking?'walk-':'')+maps.join('-')+(requested?'-'+requested:'')+(replace?'-reuse':'')+(divisionSeed!==undefined?'-back':'')+'.json',JSON.stringify({romSha256,report},null,2));

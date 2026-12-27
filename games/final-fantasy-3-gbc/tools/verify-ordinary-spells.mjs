import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {bindPair,worldSlot} from './world-source.mjs';
import {sourceValid,sourceSeal} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {originalSpellMenu} from './job-magic-entry-source.mjs';
import {selectionTables} from './battle-select-source.mjs';
import {verifySpellWindow,verifyQueuedSpell} from './job-spell-window.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {sourceTurn,turnSeed,TURN} from './battle-turn-source.mjs';
import {animationAssets} from './battle-animation-source.mjs';
import {motionRngTable} from './battle-motion-sprites.mjs';

const [a,one,b,three]=process.argv.slice(2),{local,data}=await input();
const {bytes,symbols:all}=await bindPair(data,await fs.readFile(a),+one,await fs.readFile(b),+three);
const dir=ROOT+'/build/scene-paired',runner=ROOT+'/build/ordinary-runner';
const romSha256=hash(bytes),symbolEntries=Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535);
const symbols=Object.fromEntries(symbolEntries.map(([k,v])=>[k.slice(1),v]));
const reuse=process.argv.includes('--reuse'),read=async p=>JSON.parse(await fs.readFile(p,'utf8')),buf=h=>Buffer.from(h,'hex');
const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
const run=async args=>{
 try{const x=await promisify(execFile)(local.dotnet,args,{cwd:ROOT,env,maxBuffer:8e6,timeout:900000});console.log(x.stdout);}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
};
if(!reuse&&!process.argv.includes('--built'))await run(['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config']);
const dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
const dllSha256=hash(await fs.readFile(dll)),runnerSha256=hash(await fs.readFile(runner+'/VerifyDungeon.dll'));
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');

import {sourceSpellEligibility} from './battle-item-use-source.mjs';
import {liveStatusMagic} from './live-command-assets.mjs';
import {statusCastTables} from './battle-status-cast-source.mjs';
import {sourceCommandCast,Q,COMMAND_CAST_BYTES} from './battle-command-cast-source.mjs';
const cave=worldSlot(data,await fs.readFile(a),+one),surface=worldSlot(data,await fs.readFile(b),+three);
import {mixtures as combinations,specials,splitProbe,auditMixture,checkCommit} from './mixed-magic.mjs';
const split=process.argv.includes('--split'),special=split||process.argv.includes('--special'),mixed=special||process.argv.includes('--mixed');
const mixtures=split?splitProbe:special?specials:combinations;
const table=selectionTables(data).tables.ff3_job_commands;
const {properties}=statusCastTables(data);
const enemySounds=special?animationAssets(data).tables.sounds:null;
const ids=[...liveStatusMagic(data)].flatMap((f,i)=>f===2?[i]:[]);
check(ids.length===29&&cave.slot===1&&surface.slot===3,'Expected 29 learned additions and both paired saves');
const only=process.argv.find(x=>x.startsWith('--ids='))?.slice(6).split(',').map(Number);
const selection=mixed?Object.keys(mixtures).map(Number):ids;
check(!only||only.every(n=>selection.includes(n)),'Unknown spell');
function checkSprites(shots){
 let peak=0;
 for(const {screen} of shots){
  const o=buf(screen.oam),lines=new Uint8Array(144);
  check(o.length===160,'OAM bytes');
  for(let i=0;i<160;i+=4){
   const y=o[i]-16;
   for(let row=Math.max(0,y);row<Math.min(144,y+((screen.lcdc&4)?16:8));row++)lines[row]++;
  }
  peak=Math.max(peak,...lines);
 }
 check(peak<=10,'OAM line overflow '+peak);return peak;
}
function compareAction(q,action,id,layout){
 const actor=buf(action.records)[820];
 const shots=q.menuShots,prev=shots.find(t=>t.label==='job-commit-'+(action.serial-1))??shots.find(t=>t.label===(mixed?'mixed-ready':'job-queued-3'));
 const rng=buf(prev.rng),input=Buffer.alloc(COMMAND_CAST_BYTES),seed=buf(prev.canonical),observed=buf(action.records);
 const depth=turnSeed(5);depth.set(buf(prev.records));depth[TURN+13]=layout;
 const rows=sourceTurn(data,depth);check(rows.ok,'8295 rows');
 input.set(buf(prev.records));input.set(rows.state.subarray(0,768));input[820]=actor;
 input.set(seed.subarray(256,512),Q.party);input.set(seed.subarray(192,256),Q.bag);
 input[Q.level]=7-Math.floor(id/7);
 const table=motionRngTable(data,rng[0]*2);
 let counters=rng.subarray(1);
 if(prev.label==='job-queued-3'||prev.label==='mixed-ready'){
  const order=turnSeed(1);order.set(buf(prev.records));for(let i=0;i<4;i++)order[TURN+13+i]=seed[280+i*64];
  counters=sourceTurn(data,order,counters,table).counters;
 }
 const ref=sourceCommandCast(data,input,counters,table),out=ref.state;
 const same=(at,end,hex)=>out.subarray(at,end).equals(buf(hex));
 const checks={accepted:ref.ok,call:same(Q.command,Q.bag,action.call),messages:same(Q.cast+48,Q.cast+68,action.messages),
  numbers:out.subarray(Q.cast+16,Q.cast+48).equals(buf(action.animation).subarray(48,80)),
  rng:ref.counters.equals(buf(action.rng).subarray(1)),diff:[...observed].flatMap((n,i)=>i<800&&n!==out[i]?[[i,n,out[i]]]:[]).slice(0,10)};
 check(checks.accepted&&checks.call&&checks.messages&&checks.numbers&&checks.rng&&!checks.diff.length,'9DE4 '+actor+'/'+id+' '+JSON.stringify(checks));
 return {ref};
}
// A private battery per choice. Mixtures stage reservations separately, after input.
async function verify(id){
 const state=Buffer.from(surface.state),level=7-Math.floor(id/7);
 // Include every job with an ordinary spell, not just the Sage.
 const caster=({1:17,3:18,7:4,10:3,30:5,38:6,39:14})[id]??20;
 check(sourceSpellEligibility(data,id,caster),'B8FD job/command '+id);
 const plan=Array.from({length:4},(_,actor)=>{
  const n=actor*64,job=actor?0:caster,command=actor?5:21,slot=table.subarray(job*4,job*4+4).indexOf(command);
  check(slot>=0,'Original command unavailable');
  state[256+n]=job;state.fill(0,512+n,527+n);
  if(actor)return {job,command,slot};
  state.fill(0,304,320);state[304+2*level]=state[305+2*level]=4;
  state[519+level]=1<<(id%7);
  return {job,command,slot,cast:true,down:0,auto:!!(properties[id*8+5]&64)};
 });
 if(split)plan[1]={job:0,command:4,slot:table.subarray(0,4).indexOf(4),fightTarget:'D'};
 // Target 3 has fallen before the battle. Other cases expose real recovery
 // instead of capping it at full HP, or give the form spells a skilled caster.
 if(id===4||id===25){
  state[450]=128;state.writeUInt16LE(0,460);plan[3].command=0;plan[0].target='U';
 }
 if([10,24,38,52].includes(id))state.writeUInt16LE(1700,268);
 if([11,18,53].includes(id))state[258]=2;
 if(id===46||id===47){
  state[257]=state[272]=state[278]=state[283]=99;
 }
 const seed=sourceSeal(data,state,[state[8],state[15],state[9],state[10]]);
 check(sourceValid(data,seed,3),'Invalid battery');
 const out=dir+(split?'/split/':special?'/special/':mixed?'/mixed/':'/ordinary/')+romSha256.slice(0,16)+'/'+id,rom=out+'/ff3-pair-'+romSha256.slice(0,12)+'.gbc';
 const config=out+'/boot.json',output=out+'/result.json';
 const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/mesen-ordinary-');
 const spec={mixedMagic:mixed?mixtures[id].ops:undefined,worldBoot:0,paired:true,ordinary:id,jobRoute:plan,roundOnly:true,inside:'UD'.repeat(8),reinforce:false,wait:0,journey:'amon',
  dll,home,rom,symbols,romSha256,dllSha256,runnerSha256,auditPath,audit,output};
 if(!reuse){
  await fs.mkdir(out,{recursive:true});await fs.writeFile(rom,bytes);
  const disk=Buffer.alloc(32768,255);cave.state.copy(disk);seed.copy(disk,2048);
  await fs.mkdir(home+'/Saves');await fs.writeFile(home+'/Saves/'+rom.split('/').at(-1).replace('.gbc','.srm'),disk);
  await fs.writeFile(config,JSON.stringify(spec));
  await run([runner+'/VerifyDungeon.dll',config]);
 }
 check(JSON.stringify(await read(config))===JSON.stringify(spec)&&(await fs.readFile(rom)).equals(bytes),'Stale probe');
 const q=await read(output),get=label=>q.menuShots.find(x=>x.label===label);
 check(q.done&&q.boots===1&&q.home===home&&q.romSha256===romSha256&&q.entries.length===1&&q.stack.untouched&&
  buf(q.storyShots[0].state).equals(seed),'Battery or interrupted battle');
 const entry=q.entries[0],original=encounterEntryOriginal(data,entry.formation,entry.seed,buf(entry.party));
 check(entry.formation===327&&entry.type===original.type&&buf(entry.counts).equals(Buffer.from(original.counts)),'Source encounter');
 const sound=await auditJourneyAudio(data,dir,q,await fs.readFile(output+'.audit.log','utf8'));
 const book=get('job-book-0'),cancel=get('job-close-0'),target=get('job-spell-0'),queue=get('job-queued-0'),next=get('job-next');
 const records=buf(book.records),page=originalSpellMenu(data,seed,records,0,records[819]),pick=page.rows[0].slots[0];
 check(pick.id===id&&pick.allowed&&pick.valid&&target.mode===(pick.mode===9?1:6)&&cancel.mode===1&&!buf(cancel.records)[46],'B877 / B953');
 const window=await verifySpellWindow(data,local,seed,book,0),queued=await verifyQueuedSpell(data,local,queue,0,id);
 const exec=q.menuShots.filter(x=>x.label.startsWith('job-execute-')),action=exec.find(x=>buf(x.records)[820]===0);
 const r=buf(action.records),name=get('spell-label'),body=get('spell-body'),post=get('spell-post');
 const main=compareAction(q,action,id,original.layout);
 // Also observe unedited A91B spell reservations. Reinforcement and other
 // monster-only scripts have their own proof and are not ordinary casts.
 const opponents=[];
 if(!mixed)for(const t of exec){
  const c=buf(t.call),spell=c[6]-128;
  if(c[0]!==20||!(c[1]&128)||spell<0||spell>=56||spell%7===6)continue;
  opponents.push({spell,...checkCommit(data,q,t,compareAction(q,t,spell,original.layout))});
 }
 const mixture=mixed?auditMixture(data,id,q,main,(t,spell)=>compareAction(q,t,spell,original.layout),mixtures):undefined;
 if(special){
  for(const t of exec){
   const call=buf(t.call),spell=call[6]-128;
   if(call[0]!==20||!(call[1]&128)||spell<56||spell>=80)continue;
   const end=get('job-commit-'+t.serial);
   const calls=sound.requests.slice(t.request,end.request);
   check(calls.some(x=>x.op===7&&x.arg===(enemySounds[spell]&127)),'Missing enemy SFX '+spell);
  }
 }
 if(pick.mode===9){
  let alive=0;
  for(let i=0;i<8;i++)if(!(records[257+64*i]&192))alive|=128>>i;
  check(buf(queue.records)[47]===alive&&buf(queue.records)[48]===192,'B9F0 group');
 }
 if(id===46||id===47)check(post?.owner===35&&get('spell-form')&&buf(action.call)[5],'BE01 form removal');
 if(id===4||id===25){
  const committed=buf(get('job-commit-'+action.serial).records);
  check((records[193]&128)&&!(committed[193]&128)&&committed.readUInt16LE(195)>0,'B3CF revival');
 }
 if(id===8)check(post?.owner===34,'Break palette');
 if([10,24,38,52].includes(id))check(!target.screen.itemRaster.active,'B964 early close');
 const sampledLine=checkSprites(q.menuShots);
 check(sound.requests.some(x=>x.op===7)&&sound.bus[6]>0,'Music and SFX');


 const at=7+level,mp=[book,cancel,queue,action].map(t=>buf(t.records)[at]);
 if(next){check(next.mode===1&&next.turn===1,'Next choice');mp.push(buf(next.records)[at]);}
 else{
  const returned=q.storyShots.find(t=>t.label==='returned'),commit=get('job-commit-'+action.serial);
  check(returned&&commit,'Victory return');
  // Phase 2 has applied $9422. BE01 already removed transformed monsters,
  // but the normal death caller still owns the occupied slots at this point.
  const final=buf(commit.records),types=final.subarray(808,816);
  check(final.subarray(800,808).every(v=>v&128)&&
   types.every((v,i)=>v===255||(final[257+64*i]&128)),'Victory status');
  if(id===46||id===47)check(!final[822]&&types.every(v=>v===255),'BE01 removal');
  else check(types.equals(r.subarray(808,816))&&final[822]===r[822],'Premature death removal');
  mp.push(buf(returned.state)[304+2*level]);
 }
 check(mp.join()==='4,4,4,3,3'&&buf(action.call)[6]===(id|128),'MP, spell ID or return');
 check(name&&body&&buf(body.animation)[3]===id,'Missing name or body '+[!!name,!!body]);
 return {id,mixture,opponents,level:level+1,mode:pick.mode,job:plan[0].job,formation:entry.formation,frames:q.frames,stack:q.stack.untouched,
  window,queued,mp,sampledLine,exit:next?'choice':'field',hit:buf(action.call)[5],mask:r[47],flags:r[48],owner:body.owner,post:post?.owner,sfx:sound.requests.filter(x=>x.op===7).length,
  writes:sound.bus[6],timerSpreadMs:sound.timerSpreadMs};
}
const todo=[...(only??selection)],results=[],fail=[];
await Promise.all(Array.from({length:4},async()=>{
 while(todo.length){
  const id=todo.shift();
  try{const row=await verify(id);results.push(row);console.log('PASS',JSON.stringify(row));}
  catch(e){fail.push(id);console.error('FAIL',id,e.stack);}
 }
}));
check(!fail.length,'Failed spells '+fail);
if(!only)await fs.writeFile(dir+(split?'/enemy-split.json':special?'/enemy-specials.json':mixed?'/mixed-magic.json':'/ordinary-spells.json'),JSON.stringify({verified:true,romSha256,dllSha256,runnerSha256,results:results.sort((a,b)=>a.id-b.id)},null,2)+'\n');

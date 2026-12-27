// One ordinary encounter. Input goes through 9951/99C6 and the real
// collection and turn owners. Only a private copy of the starting slot
// receives the test jobs, proficiency and base stats. Only --status probes
// stage a controlled hit result after choice. No test replaces the RNG.
import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {bindPair,worldSlot} from './world-source.mjs';
import {sourceSeal,sourceValid} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {sourceRow} from './battle-row-source.mjs';
import {originalSelectionView} from './battle-select-view-source.mjs';
import {selectionTables} from './battle-select-source.mjs';
import {growthCases,prepareGrowth,checkGrowth} from './job-growth-route.mjs';
import {statusCases,checkStatus} from './job-status-route.mjs';

const [floating,one,surface,three]=process.argv.slice(2);
const onSurface=process.argv.includes('--surface');
const {data,local}=await input(),slot=Number(onSurface?three:one);
const primary=await fs.readFile(floating),secondary=await fs.readFile(surface);
const {bytes,symbols:all}=await bindPair(data,primary,+one,secondary,+three);
const cave=worldSlot(data,primary,+one),maze=worldSlot(data,secondary,+three);
check(cave.region.world===0&&maze.region.world===3&&+one===1&&+three===3,'Expected the cave and labyrinth slots');
const [source,neighbor]=onSurface?[maze,cave]:[cave,maze];
const option=(name,def)=>process.argv.find(s=>s.startsWith('--'+name+'='))?.slice(name.length+3)??def;
const status=option('status',''),growth=option('growth','');
const trial=growthCases.find(x=>x.id===growth);
check(!growth||trial&&!status&&!onSurface&&!process.argv.includes('--round-only'),'Unknown growth probe or route');
const probe=statusCases.find(x=>x.id===status);
check(!status||probe&&!onSurface,'Unknown status probe or route');
const roundOnly=!!probe||process.argv.includes('--round-only');
const list=probe?[probe.token,...Array(3).fill(['row','14'].includes(probe.token)?'4':'5')]:(trial?.commands??option('commands','row')).split(',');
const wait=Number(option('wait','0'));
check(list.length<=4&&list.every(token=>/^(?:-|row|noharp|4|5|8|1[1-8])$/.test(token))&&Number.isInteger(wait)&&wait>=0&&wait<=120,'Command list or input delay');
const s=Buffer.from(source.state),table=selectionTables(data).tables.ff3_job_commands;
const jobs=Array.from({length:22},(_,i)=>[...table.slice(4*i,4*i+4)]);
const plan=Array.from({length:4},(_,i)=>{
 const n=64*i,c=256+n,e=512+n,token=list[i]??'-',old=s[c];
 if(token==='row')return {job:old,command:3-(s[e+15]&1),slot:4+(1-(s[e+15]&1))};
 const command=token==='-'?4:token==='noharp'?16:Number(token);
 check([4,5,8,11,12,13,14,15,16,17,18].includes(command),'Unsupported command '+token);
 const job=jobs[old].includes(command)?old:jobs.findIndex(row=>row.includes(command));
 check(job>=0,'Original selection table '+token);
 s[c]=job;
 if(job!==old||command===16){
  s.fill(0,e,e+7);
  if(command===16&&token!=='noharp'){s[e+3]=0x46;s[e+4]=1;} // ACD5 checks either hand
 }
 return {job,command,slot:jobs[job].indexOf(command)};
});
// Set private base agility for a hit before acting and the two poison
// orders. 9777 still sorts the live draws for both turns.
if(status==='poison-sleep'){s[275]=31;s[339]=19;s[467]=20;}
if(status==='poison-hit'){s[275]=18;s[403]=11;}
if(['dead-row','stone-steal','sleep-charge'].includes(status))s[275]=10;
if(trial)prepareGrowth(s,trial);
const seed=sourceSeal(data,s,[s[8],s[15],s[9],s[10]]);
check(sourceValid(data,seed,slot),'Invalid probe save');
const dir=ROOT+'/build/scene-paired',romSha256=hash(bytes),out=trial?dir+'/job-growth-'+growth:probe?dir+'/job-status-'+status:dir+(onSurface?'/jobs-surface-':'/jobs-')+list.join('-')+'-'+wait+(roundOnly?'-round':'');
const runner=ROOT+(probe||process.argv.includes('--status-matrix')?'/build/job-status-runner':'/build/job-runner'),rom=out+'/ff3-pair-'+romSha256.slice(0,12)+'.gbc';
const reuse=process.argv.includes('--reuse'),symbols=Object.fromEntries(Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535).map(([k,v])=>[k.slice(1),v]));
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
const dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
const run=async args=>{
 try{const x=await promisify(execFile)(local.dotnet,args,{cwd:ROOT,env,maxBuffer:8e6,timeout:1800000});console.log(x.stdout);}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
};
const build=()=>run(['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config']);
if(!reuse&&!process.argv.includes('--built'))await build();
const statusMatrix=process.argv.includes('--status-matrix'),growthMatrix=process.argv.includes('--growth-matrix');
check(!(statusMatrix&&growthMatrix),'Select one job matrix');
if(process.argv.includes('--matrix')||statusMatrix||growthMatrix){
 // A terrain cast can clear formation 36 before the dragoon lands.
 // Keep these in independent encounters rather than forcing the RNG.
 const cases=growthMatrix?growthCases.map(x=>[x.id]):statusMatrix?statusCases.map(x=>[x.id]):[
  ['row'],['row,12,13,14'],['15,16,17,18'],['noharp,5,5,5'],['8,5,5,5'],
  ['5,11,5,5','--surface'],['row,row,row,row','--surface'],['14,14,14,14','--surface'],
  ['5,11,5,5']
 ];
 const dest=dir+(growthMatrix?'/jobs-growth.json':statusMatrix?'/jobs-status.json':'/jobs-matrix.json');
 await fs.writeFile(dest,JSON.stringify({verified:false,romSha256}));
 const tasks=[];
 const scenario=async ([tokens,...flags],index)=>{
  const key=dir+(growthMatrix?'/job-growth-':statusMatrix?'/job-status-':flags.includes('--surface')?'/jobs-surface-':'/jobs-')+tokens.replaceAll(',','-')+'.log';
  const args=[process.argv[1],floating,one,surface,three,'--built',(growthMatrix?'--growth=':statusMatrix?'--status=':'--commands=')+tokens,...flags];
  if(!growthMatrix&&!statusMatrix&&index&&index<cases.length-1)args.push('--round-only');
  if(reuse)args.push('--reuse');
  if(process.argv.includes('--poll'))args.push('--poll');
  let text;
  try{text=(await promisify(execFile)(process.execPath,args,{env,maxBuffer:8e6,timeout:2000000})).stdout;}
  catch(e){await fs.writeFile(key,e.stdout+'\n'+e.stderr);throw new Error('Scenario '+tokens+' failed. See '+key);}
  await fs.writeFile(key,text);
  const result=JSON.parse(text.trim().split('\n').at(-1));
  check(result.verified&&result.romSha256===romSha256&&(!statusMatrix||result.controlled===tokens)&&(!growthMatrix||result.growth?.id===tokens),'Mixed cartridge matrix');
  console.log(tokens,result.formation,result.frames,result.apuWrites);
  return result;
 };
 const batch=statusMatrix||growthMatrix?2:3;
 for(let i=0;i<cases.length;i+=batch)tasks.push(...await Promise.allSettled(cases.slice(i,i+batch).map((row,k)=>scenario(row,i+k))));
 const errors=tasks.filter(x=>x.status==='rejected').map(x=>x.reason);
 if(errors.length)throw new AggregateError(errors,'Battle menu checks');
 const results=tasks.map(x=>x.value);
 const thefts=results.flatMap(x=>x.actions).filter(x=>x.command===14);
 if(!statusMatrix&&!growthMatrix)check(thefts.some(x=>x.stolen)&&thefts.some(x=>!x.stolen),'Both theft branches');
 await fs.writeFile(dest,JSON.stringify({verified:true,romSha256,results},null,2)+'\n');
 console.log('Verified job matrix',results.length);
 process.exit(0);
}
await fs.mkdir(out,{recursive:true});
await fs.writeFile(out+'/verified.json',JSON.stringify({verified:false,romSha256}));
const initial=Buffer.alloc(32768,255),at=(slot-1)*1024;
seed.copy(initial,at);neighbor.state.copy(initial,(neighbor.slot-1)*1024);
const read=async path=>JSON.parse(await fs.readFile(path));
const config=out+'/boot.json',output=out+'/result.json';
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/mesen-jobs-');
const save=home+'/Saves/'+rom.split('/').at(-1).replace('.gbc','.srm');
if(!reuse){
 await fs.writeFile(rom,bytes);
 await fs.mkdir(home+'/Saves',{recursive:true});await fs.writeFile(save,initial);
}
check((await fs.readFile(rom)).equals(bytes),'Mismatched cartridge');
const dllSha256=hash(await fs.readFile(dll)),runnerSha256=hash(await fs.readFile(runner+'/VerifyDungeon.dll'));
// Only the input recording depends on the field timing of this build.
// Wait before stepping into the encounter. Never write a seed or edit turn order.
const statusWait={'dead-row':12,'stone-steal':10,'sleep-charge':12};
const jobStepWait=probe?statusWait[status]??5:0;
const spec={...(jobStepWait?{jobStepWait}:{}),...(trial?{jobGrowth:growth}:{}),...(probe?{jobStatus:probe}:{}),worldBoot:0,paired:true,jobRoute:plan,roundOnly,inside:onSurface?'UD'.repeat(8):'DU'.repeat(31),reinforce:false,wait,journey:onSurface?'amon':'hein',dll,home,rom,symbols,romSha256,dllSha256,runnerSha256,auditPath,audit,output};
if(!reuse){
 await fs.writeFile(config,JSON.stringify(spec));await run([runner+'/VerifyDungeon.dll',config]);
 await fs.copyFile(save,output+'.srm');
}
check(JSON.stringify(await read(config))===JSON.stringify(spec),'Stale job test input');

let resumed;
if(trial){
 const second={...spec,worldBoot:2,output:out+'/resume.json'},restart=out+'/resume-boot.json';
 if(!reuse){
  await fs.writeFile(restart,JSON.stringify(second));await run([runner+'/VerifyDungeon.dll',restart]);
  await fs.copyFile(save,second.output+'.srm');
 }
 check(JSON.stringify(await read(restart))===JSON.stringify(second),'Stale growth resume input');
 resumed=await read(second.output);
 check(resumed.done&&resumed.boots===1&&resumed.home===home&&resumed.romSha256===romSha256&&
  resumed.stack.untouched>0&&!resumed.entries.length,'Fresh slot reload');
 check((await fs.readFile(second.output+'.srm')).equals(await fs.readFile(output+'.srm')),'Battery changed on resume');
 resumed.sound=await auditJourneyAudio(data,dir,resumed,await fs.readFile(second.output+'.audit.log','utf8'));
}
const actual=await read(output),buf=h=>Buffer.from(h,'hex');
check(actual.done&&actual.boots===1&&actual.romSha256===romSha256&&actual.home===home&&
 actual.entries.length===1&&actual.stack.untouched>0,'Interrupted encounter');
const entry=actual.entries[0],back=entry.type===136;
const original=encounterEntryOriginal(data,entry.formation,entry.seed,buf(entry.party));
check(entry.formation===(onSurface?327:36)&&entry.type===original.type&&buf(entry.counts).equals(Buffer.from(original.counts))&&
 buf(actual.storyShots[0].state).equals(seed),'Original encounter, counts or private slot mismatch');
const {requests,bus,timerSpreadMs}=await auditJourneyAudio(data,dir,actual,await fs.readFile(output+'.audit.log','utf8'));
const get=label=>{
 const q=actual.menuShots.find(q=>q.label==='job-'+label);
 check(q,'Missing job event '+label);return q;
};
const screens=actual.menuShots,executed=screens.filter(q=>q.label.startsWith('job-execute-'));
// Count hardware objects, including any horizontally hidden entries that
// still consume a scanline slot. These peaks cover the observed pictures.
let sampledObjects=0,sampledLine=0;
for(const {screen} of screens){
 const oam=buf(screen.oam),lines=new Uint8Array(144);
 check(oam.length===160&&!(screen.lcdc&4),'Expected 40 8x8 OAM slots');
 let n=0;
 for(let k=0;k<160;k+=4){
  const y=oam[k]-16;
  if(y<=-8||y>=144)continue;
  n++;
  for(let l=Math.max(y,0);l<Math.min(y+8,144);l++)lines[l]++;
 }
 sampledObjects=Math.max(sampledObjects,n);sampledLine=Math.max(sampledLine,...lines);
}
check(sampledLine<=10,'OAM scanline overflow');
const actor=q=>buf(q.records)[820],row=(q,i)=>buf(q.records)[64*i+51],position=(q,i)=>buf(q.canonical)[527+64*i];
const parts=(q,t)=>Array.from({length:40},(_,i)=>buf(q.screen.oam).subarray(4*i,4*i+4)).filter(v=>v[0]&&v[2]===t);
const terrainVictory=!onSurface&&!roundOnly&&list.join()==='5,11,5,5'&&!screens.some(q=>q.label==='job-next');
const open=get('open'),next=terrainVictory?null:get('next'),actions=[];
if(terrainVictory)check(buf(executed.at(-1).call)[0]===20,'First-round terrain victory');
const sound=(q,id)=>{
 const end=executed[executed.indexOf(q)+1]??next;
 check(requests.slice(q.request,end?.request).some(r=>r.op===7&&r.arg===id),'Missing action sound '+id);
};
const {menuTiles}=originalSelectionView(data,{formation:entry.formation,back,counts:[...buf(entry.counts)]});
for(const q of [open,next,...(status.startsWith('poison-')?[get('return')]:[])].filter(Boolean)){
 check(q.mode===1&&q.turn===1&&[89,90,91,92].every(t=>parts(q,t).length===1),'Four-tile command hand '+q.label);
 check(buf(q.screen.vram).subarray(89*16,93*16).equals(menuTiles.subarray(89*16,93*16)),'Command hand CHR');
 if(probe)check([89,90,91,92].every(t=>parts(q,t)[0].equals(parts(open,t)[0])),'Command hand position or palette after status');
}
for(let i=0;i<4;i++){
 const h=64*i,requested=plan[i],isRow=list[i]==='row',queued=get('queued-'+i);
 const cmd=isRow&&back?requested.command^1:requested.command;
 const slot=isRow?cmd+2:requested.slot;
 check(buf(queued.ui)[2+i]===cmd&&buf(queued.ui)[6+i]===slot&&buf(queued.records)[h+46]===cmd,'99C6 command, slot or action '+i);
 check(screens.filter(q=>q.serial===open.serial).every(q=>position(q,i)===position(open,i)&&row(q,i)===row(open,i)),'Premature row mutation');
 const q=executed.find(t=>actor(t)===i);
 // A lethal terrain cast can end the round ahead of slower guards.
 if(!q&&terrainVictory&&cmd===5){actions.push({actor:i,command:cmd,skipped:'victory'});continue;}
 check(q,'Action not executed '+i);
 const r=buf(q.records),call=buf(q.call),messages=buf(q.messages),effect=call[0];
 const previous=buf((executed[executed.indexOf(q)-1]??get('queued-3')).records);
 const expected=cmd===11?20:cmd>=12&&cmd<=14||list[i]==='noharp'?24:cmd;
 if(probe&&i===0){
  actions.push(checkStatus(data,probe,{get,executed,q,next,cmd,requested,screens,requests}));
  continue;
 }
 check(effect===expected&&call[1]===i,'Command execution '+i+' expected '+expected+' got '+effect);
 const runs={actor:i,job:requested.job,command:cmd,slot,serial:q.serial,effect};
 if(isRow){
  const denied=get('denied-'+i),opposite=position(open,i)&1?'R':'L';
  check(denied.mode===1&&buf(denied.ui)[0]===i&&requests[denied.request-1]?.op===7&&requests[denied.request-1].arg===6,'Same-row refusal '+i);
  const src=Buffer.alloc(16);src[0]=src[15]=i;src[1]=position(open,i)^Number(back);
  src[2]=entry.type;src[3]=cmd;src[12]=row(open,i);
  const pending=sourceRow(data,src,1),accepted=sourceRow(data,pending,2,1),ref=sourceRow(data,accepted,3);
  const arrow=Buffer.from([pending[7]-17-4*i,pending[10]-(back?8:72),pending[8],pending[9]&64?35:3]);
  for(const key of ['B',opposite,'A']){
   const latch=get('latch-'+i+'-'+key),sel=get('arrow-'+i+'-'+key);
   check(latch.mode===1&&sel.mode===10&&parts(sel,93).length===1&&parts(sel,93)[0].equals(arrow)&&
    [89,90,91,92].every(t=>parts(sel,t).length===0),'A7CD hand replacement '+i);
   check(buf(sel.screen.vram).subarray(93*16,94*16).equals(menuTiles.subarray(93*16,94*16)),'Row arrow CHR');
   if(key!=='A'){
    const cancel=get('cancel-'+i+'-'+key);
    check(cancel.mode===1&&buf(cancel.ui)[0]===i&&!buf(cancel.records)[h+46]&&parts(cancel,89).length===1,'A7AA cancel '+i+' '+key);
   }
  }
  check(accepted[6]===cmd&&row(q,i)===ref[12]&&position(q,i)===(ref[1]^Number(back))&&call[6]===ref[13]&&r[824]===ref[14],'A7DF execution '+i);
  check(row(next,i)===row(q,i)&&position(next,i)===position(q,i)&&buf(next.motion)[1+i]===(ref[12]&1),'Next row '+i);
  const start=ref[12]&1?208:224,delta=ref[12]&1?2:-2;
  const xs=actual.roundShots.filter(p=>p.member===i&&p.serial===q.serial).map(p=>p.x);
  check(xs.length===9&&xs.every((x,k)=>x===start+k*delta),'B45C row movement '+xs.join());
  runs.steps=xs.length-1;
 }else{
  check(buf(get('command-'+i).menu)[11]===slot,'Original command cursor '+i);
  if([4,8,12,13,14,16].includes(cmd)){
   const target=get('target-'+i),cancel=get('back-'+i);
   check(target.mode===2&&buf(target.ui)[0]===i&&cancel.mode===1&&buf(cancel.ui)[0]===i&&
    !buf(cancel.records)[h+46]&&buf(queued.records)[h+47]&&buf(queued.records)[h+48]===128,'Target cancellation or queue '+i);
  }
  if(cmd===8){
   const land=executed.find(v=>actor(v)===i&&buf(v.call)[0]===9);
   check(land&&land.serial>q.serial&&r[h+46]===9&&!(buf(land.records)[h+2]&1)&&!(buf(next.records)[h+2]&1),'A9D8 takeoff and landing');
   const up=get('takeoff'),air=get('airborne'),down=get('landing');
   check(up.owner===24&&up.picture>=11&&air.frames>up.frames&&buf(air.hidden)[i]&&buf(air.records)[h+2]&1&&
    down.owner===25&&down.picture>=7&&down.frames>air.frames&&!buf(next.hidden)[i],'Two-turn jump visibility');
   check([73,74,75,76,77,78].every(t=>parts(down,t).length===1),'All six landing sprites');
   sound(q,68);sound(land,54);runs.landing=land.serial;
  }
  if(cmd===11){
   check(r.subarray(h+7,h+15).equals(previous.subarray(h+7,h+15)),'Terrain spent MP');
   runs.terrainSpell=r[h+46];
   check(runs.terrainSpell===(onSurface?82:80)&&call[6]===(runs.terrainSpell|128),'Terrain selection');
  }
  if(cmd===12||cmd===13){
   const t=64*(4+(call[2]&7));
   if(cmd===12)check(messages[0]===63&&messages.subarray(10,14).equals(r.subarray(t+3,t+7)),'AB73 HP result');
   else{
    const k=Array.from({length:7},(_,j)=>j).find(j=>r[t+18]&(128>>j));
    check(messages[0]===(k===undefined?67:72+k),'AB0C weakness result');
   }
  }
  if(cmd===14){
   check(messages[0]===41||messages[0]===53,'Steal result');
   const before=buf((executed[executed.indexOf(q)-1]??get('queued-3')).canonical).subarray(192,256);
   const expect=Buffer.from(before);
   runs.stolen=messages[0]===41?messages[10]:0;
   if(messages[0]===41){
    const ids=expect.subarray(0,32),id=runs.stolen;
    const bag=ids.includes(id)?ids.indexOf(id):ids.indexOf(0);
    check(id&&bag>=0&&expect[32+bag]<99,'Steal slot');
    expect[bag]=id;expect[32+bag]++;
   }
   check(expect.equals(buf(q.canonical).subarray(192,256)),'Steal inventory update');
  }
  if([15,17,18].includes(cmd)){
   const pic=get('pose-'+q.serial),owner={15:22,17:26,18:27}[cmd];
   check(pic.owner===owner&&pic.picture>=20&&pic.serial===q.serial,'Job animation '+cmd);
   sound(q,{15:33,17:15,18:75}[cmd]);runs.owner=owner;
  }
  if(cmd===15)check(r[h+39]===previous[h+39]+1,'AC6F charge');
  if(list[i]==='noharp')check(messages[0]===66,'ACD5 no-harp message');
  if(cmd===17)for(let k=4;k<12;k++)check(r[k*64]===Math.max(0,previous[256]-3),'AD16 enemy levels');
  if(cmd===18)for(let k=25;k<256;k+=64)check(r[k]===Math.min(255,previous[k]+10),'AD75 party attack');
 }
 actions.push(runs);
}
const disk=await fs.readFile(output+'.srm');
if(roundOnly)check(disk.equals(initial),'Round-only test changed SRAM');
else{
 const returned=actual.shots.find(q=>q.label==='return'),saved=buf(actual.storyShots.find(q=>q.label==='saved').state);
 check(returned.result===64&&sourceValid(data,saved,slot),'Victory and field save');
 for(let i=0;i<4;i++){
  const p=527+64*i;
  check(saved[p]===position(next??open,i)&&buf(returned.party)[p]===saved[p],'Field row persisted '+i);
 }
 const expected=Buffer.from(initial);seed.copy(expected,at+4096);saved.copy(expected,at);
 check(disk.equals(expected),'Saved row, previous generation or other slot mismatch');
}
// Mesen assigns image numbers globally within this run, including field shots.
const captures=home+'/Screenshots';
const filenames=(await fs.readdir(captures)).filter(path=>path.endsWith('.png')).sort();
for(const {label,shot} of actual.shots){
 if(!/^job-(open|arrow-\d-A|pose-\d+|takeoff|airborne|landing|next|return)$/.test(label))continue;
 check(filenames[shot],'Missing capture '+label);
 await fs.copyFile(captures+'/'+filenames[shot],out+'/'+label+'.png');
}
const settlement=trial?await checkGrowth(data,trial,{actual,original,actions,requests,resumed,out,photos:filenames.map(name=>captures+'/'+name)}):undefined;
const report={verified:true,growth:settlement,...(probe?{controlled:status}:{}),romSha256,roundOnly,editedSlot:!seed.equals(source.state),formation:entry.formation,back,
 actions,frames:actual.frames,sampledObjects,sampledLine,stackMargin:actual.stack.untouched,apuWrites:bus[6],effects:requests.filter(t=>t.op===7).length,timerSpreadMs};
await fs.writeFile(out+'/verified.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report));

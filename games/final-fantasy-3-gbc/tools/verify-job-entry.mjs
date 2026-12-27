import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {bindPair,worldSlot} from './world-source.mjs';
import {sourceValid} from './state-source.mjs';
import {sourceJobChange,sourceMenuClear,sourceUnequip,sourceEquip} from './field-jobs-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {verifyJobEntry,verifyJobCommandWindows} from './job-entry-source.mjs';
import {originalSpellMenu} from './job-magic-entry-source.mjs';
import {selectionTables} from './battle-select-source.mjs';
import {sourceTerrainJob} from './battle-terrain-job-source.mjs';
import {verifySpellWindow,verifyQueuedSpell} from './job-spell-window.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {sourceJob} from './battle-job-source.mjs';
import {sourceTurn,turnSeed,TURN} from './battle-turn-source.mjs';
import {motionRngTable} from './battle-motion-sprites.mjs';

const [a,one,b,three]=process.argv.slice(2),{local,data}=await input();
const {bytes,symbols:all}=await bindPair(data,await fs.readFile(a),+one,await fs.readFile(b),+three);
const dir=ROOT+'/build/scene-paired',runner=ROOT+'/build/job-entry-runner';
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

// Select through the actual field and battle menus, without saving, reloading
// or changing memory between the last change of gear and the encounter.
// Each plan lists [member, new job, optional weapon from the bag].
const routes=[
 {id:'red',growth:'terrain',changes:[[1,5],[2,4]],picks:[5,21,21,5],books:{1:'cast',2:'mp'}},
 {id:'white',growth:'row-charge',changes:[[1,3],[2,4],[2,1,43],[3,2]],picks:[5,21,4,5],books:{1:'job'}},
 {id:'steal',changes:[[0,8],[1,9],[2,13]],picks:[14,12,15,4]},
 {id:'terrain',changes:[[0,9],[1,10],[2,16]],picks:[13,11,18,4]},
 {id:'jump',changes:[[0,11],[1,16]],picks:[8,17,5,4]},
 {id:'sing',changes:[[0,16],[1,8]],picks:[16,14,5,4]}
];
const table=selectionTables(data).tables.ff3_job_commands;
const surface=worldSlot(data,await fs.readFile(b),+three);
const cave=worldSlot(data,await fs.readFile(a),+one);
const keys=n=>'D'.repeat(n>>1)+(n&1?'R':'');
function fieldPath(start,route){
 const steps=[],changes=[],expected=new Map();
 let s=start;
 const add=(label,keys,phase,pick=0,msg=0)=>{
  steps.push({label,keys,phase,pick,msg});expected.set('job-'+label,s);
 };
 for(const [i,[actor,to,weapon]] of route.changes.entries()){
  const at=256+64*actor,from=s[at],choose='D'.repeat(actor)+'A';
  let open='SUUA';
  s=sourceMenuClear(data,s);
  if([0,1,2,3,5].some(k=>s[at+256+k])){
   const off=sourceUnequip(data,s,actor);
   check(off.result===0x6e,'Unequip '+route.id+'/'+actor);
   s=off.state;add('empty-'+i,'SDDA'+choose+'DDA',4,4,0x6e);
   s=sourceMenuClear(data,s);open='ABDDDA';
  }
  const q=sourceJobChange(data,s,actor,to);
  check(q.check===0x70&&q.state[at]===to&&s[27]-q.costs[to]===q.state[27],'AB8F change '+route.id+'/'+actor);
  changes.push({actor,from,to,cost:q.costs[to],rank:q.state[at+16]+1});
  s=q.state;add('applied-'+i,open+choose+keys(to)+'AA',1);
  s=sourceMenuClear(data,s);
  if(weapon){
   const bag=s.subarray(192,224).indexOf(weapon);
   check(bag>=0,'Returned weapon');
   const wear=sourceEquip(data,s,actor,3,bag);
   check(wear.result===1,'Equip returned weapon');
   s=wear.state;add('armed-'+i,'UUUA'+choose+'A'+keys(bag)+'A',4);
  }
  add('field-'+i,weapon?'BB':'B',0);
 }
 const plan=route.picks.map((command,i)=>{
  const job=s[256+64*i],slot=table.subarray(4*job,4*job+4).indexOf(command);
  check(slot>=0,'9A69 '+route.id+' actor '+i+' job '+job);
  const request=route.books?.[i];
  return {job,command,slot,...(request?{cast:request==='cast',down:request==='cast'?0:request==='job'?1:2}:{})};
 });
 return {changes,steps,expected,state:s,plan};
}

async function replay(route){
 const {id,growth}=route,out=dir+'/job-entry-'+id,homePath=out+'/boot.json',output=out+'/result.json';
 await fs.mkdir(out,{recursive:true});
 let disk=Buffer.alloc(32768,255),at=growth?0:2048;
 if(growth){
  const folder=dir+'/job-growth-'+growth,prior=await read(folder+'/verified.json');
  disk=await fs.readFile(folder+'/result.json.srm');
  check(prior.verified&&prior.romSha256===romSha256&&prior.growth.id===growth&&prior.growth.fullState&&prior.growth.resumed&&
   disk.equals(await fs.readFile(folder+'/resume.json.srm')),'Re-run growth victory '+growth+' first');
 }else{
  cave.state.copy(disk);surface.state.copy(disk,2048);
 }
 const start=disk.subarray(at,at+1024);
 check(sourceValid(data,start,growth?1:3),'AE97 battery');
 const {changes,steps,expected,state,plan}=fieldPath(start,route);
 const home=reuse?(await read(homePath)).home:await fs.mkdtemp(ROOT+'/.local/mesen-entry-');
 const rom=out+'/ff3-pair-'+romSha256.slice(0,12)+'.gbc',save=home+'/Saves/'+rom.split('/').at(-1).replace('.gbc','.srm');
 const spec={worldBoot:1,paired:true,jobSwitch:steps,jobRoute:plan,roundOnly:true,afterChange:'U',
  inside:(growth?'DU':'UD').repeat(128),journey:growth?'hein':'amon',dll,home,rom,symbols,romSha256,dllSha256,runnerSha256,auditPath,audit,output};
 if(!reuse){
  await fs.writeFile(rom,bytes);await fs.mkdir(home+'/Saves',{recursive:true});await fs.writeFile(save,disk);
  await fs.writeFile(homePath,JSON.stringify(spec));await run([runner+'/VerifyDungeon.dll',homePath]);
 }
 check(JSON.stringify(await read(homePath))===JSON.stringify(spec)&&(await fs.readFile(rom)).equals(bytes)&&
   (await fs.readFile(save)).equals(disk),'Stale entry replay or unexpected SRAM write');
 const q=await read(output),e=q.entries[0],shot=label=>q.storyShots.find(t=>t.label===label);
 check(q.done&&q.boots===1&&q.home===home&&q.romSha256===romSha256&&q.stack.untouched>0&&q.entries.length===1&&
  buf(shot('start').state).equals(start)&&shot('dungeon').frames<e.frames,'Need one continuous change and encounter');
 for(const [label,ref] of expected){
  const actual=buf(shot(label).state);
  check(actual.equals(ref),label+' differs at '+ref.findIndex((v,i)=>v!==actual[i]));
 }
 const sound=await auditJourneyAudio(data,dir,q,await fs.readFile(output+'.audit.log','utf8'));
 const get=label=>{const v=q.menuShots.find(t=>t.label==='job-'+label);check(v,'Missing '+id+' '+label);return v;};
 const open=get('open'),ambush=!!(e.type&128);
 const initial=ambush?get('ambush'):open,actors=verifyJobEntry(data,state,e,initial);
 const forced=q.menuShots.filter(t=>t.label.startsWith('job-surprise-'));
 check(open.mode===1&&open.turn===1&&open.serial===forced.length,'First manual order');
 if(ambush){
  const last=forced.at(-1);
  check(forced.length>0&&forced.some(v=>buf(v.records)[820]>=4&&buf(v.call)[0])&&
   forced.every(v=>v.mode===3&&(buf(v.records)[820]>=4||!buf(v.call)[0]))&&
   buf(open.records)[818]===(e.type&8)&&last.serial===open.serial,'993F enemy turn before commands');
 }
 const panels=await verifyJobCommandWindows(data,local,actors,q.menuShots);
 const battle=await auditOrders(route,actors,plan,state,q,get,sound);
 return {id,verified:true,romSha256,formation:e.formation,type:e.type,forced:forced.length,frames:q.frames,apuWrites:sound.bus[6],
  effects:sound.requests.filter(t=>t.op===7).length,timerSpreadMs:sound.timerSpreadMs,stackMargin:q.stack.untouched,
  ...panels,actors,changes,...battle};
}
function roll(queued){
 const s=turnSeed(1),rng=buf(queued.rng);s.set(buf(queued.records));for(let i=0;i<4;i++)s[TURN+13+i]=buf(queued.canonical)[280+i*64];
 return sourceTurn(data,s,rng.subarray(1),motionRngTable(data,rng[0]*2));
}
function replaySpecial(prev,q,order,layout){
 const s=buf(prev.records),r=buf(q.records),a=r[820],state=buf(prev.canonical);
 const f=Buffer.alloc(175),rng=buf(prev.rng);f[128]=state[515+64*a];f[129]=state[517+64*a];
 const rows=turnSeed(5);rows.set(s);rows[TURN+13]=layout;
 const updated=sourceTurn(data,rows);check(updated.ok,'8295 enemy depths');
 s.set(updated.state.subarray(0,768));s[820]=a;
 const row=sourceJob(data,{s,f,counters:order?.counters??rng.subarray(1),bag:state.subarray(192,256)},motionRngTable(data,rng[0]*2));
 return row;
}
async function auditOrders(route,actors,plan,state,q,get,sound){
 const shots=q.menuShots,exec=shots.filter(v=>v.label.startsWith('job-execute-'));
 const next=get('next'),last=get('queued-3'),order=roll(last),actions=[],books=[];
 const entry=q.entries[0],original=encounterEntryOriginal(data,entry.formation,entry.seed,state);
 check(next.mode===1&&next.turn===1&&next.serial>0&&exec.length&&
  buf(exec[0].order).subarray(0,9).equals(order.state.subarray(TURN,TURN+9)),'9777 order or next choice');
 let sampledObjects=0,sampledLine=0;
 for(const {screen} of shots){
  const o=buf(screen.oam),lines=new Uint8Array(144);
  check(!(screen.lcdc&4)&&o.length===160,'8x8 objects');
  let count=0;
  for(let k=0;k<160;k+=4){
   const y=o[k]-16;if(y<=-8||y>=144)continue;
   count++;for(let n=Math.max(0,y);n<Math.min(144,y+8);n++)lines[n]++;
  }
  sampledObjects=Math.max(sampledObjects,count);sampledLine=Math.max(sampledLine,...lines);
 }
 check(sampledLine<=10,'Command sprites exceed scanline capacity');
 for(const [actor,p] of plan.entries()){
  const c=get('command-'+actor),queued=get('queued-'+actor),v=exec.find(t=>buf(t.records)[820]===actor);
  check(v&&buf(c.menu)[11]===p.slot,'Selected row and active command '+actor);
  const k=exec.indexOf(v),prior=k?exec[k-1]:last,base=64*actor,call=buf(v.call),r=buf(v.records);
  const prev=k?shots.find(t=>t.label==='job-commit-'+prior.serial)??prior:prior;
  const a={actor,command:p.command,slot:p.slot,effect:call[0],serial:v.serial};
  let reserved=p.command;
  if(p.command===21){
   const book=get('book-'+actor),closed=get('close-'+actor),choice=get('spell-'+actor);
   const page=originalSpellMenu(data,state,buf(book.records),actor,buf(book.records)[819]);
   const {level,mp,slots}=page.rows[p.down],spell=slots[0],at=base+6+level;
   check(book.mode===9&&buf(book.menu)[1]===p.down&&buf(book.menu)[2]===0&&buf(book.ui)[0]===actor&&
    closed.mode===1&&buf(closed.menu)[11]===0&&
    buf(closed.ui)[0]===actor&&!buf(closed.records)[base+46]&&buf(closed.records)[at]===mp,'B8EE list cancellation');
   books.push(await verifySpellWindow(data,local,state,book,actor));
   if(p.cast){
    check(spell.id===35&&spell.mode===6&&choice.mode===6&&call[6]===(128|spell.id)&&
     buf(queued.records)[at]===mp&&r[at]===mp-1&&buf(next.records)[at]===mp-1,'B953 target and 9F33 MP debit');
    a.queue=await verifyQueuedSpell(data,local,queued,actor,spell.id);
    reserved=200+spell.id;a.spell=spell.id;a.mp=[mp,r[at]];
   }else{
    const denial=route.books[actor],back=get('denied-'+actor);
    check(!spell.valid&&choice.mode===9&&(denial==='mp'?spell.allowed&&mp===0:!spell.allowed&&mp>0)&&
     !buf(back.records)[base+46]&&buf(back.menu)[11]===0&&r[at]===mp&&buf(next.records)[at]===mp&&
     sound.requests.slice(book.request,back.request).some(t=>t.op===7&&t.arg===6),'Class or MP refusal '+actor);
    a.refused=denial;a.command=reserved=4;a.slot=0;
   }
  }
  const u=buf(queued.ui);
  check(u[2+actor]===reserved&&u[6+actor]===a.slot&&buf(queued.records)[base+46]===reserved,'Queue command and slot '+actor);
  if([4,8,12,13,14,16].includes(a.command)){
   const back=get('back-'+actor);
   check(get('target-'+actor).mode===2&&back.mode===1&&buf(back.menu)[11]===0&&
    buf(back.ui)[0]===actor&&!buf(back.records)[base+46],'9955 cancel target '+actor);
  }
  if([8,12,13,14,15,16,17,18].includes(a.command)){
   const ref=replaySpecial(prev,v,k?null:order,original.layout);
   check(ref.call.equals(call)&&ref.messages.subarray(0,20).equals(buf(v.messages))&&
    ref.counters.equals(buf(v.rng).subarray(1))&&ref.bag.equals(buf(v.canonical).subarray(192,256)),
    '9DE4 result, message, RNG or inventory '+actor);
   check(ref.s.subarray(0,768).equals(r.subarray(0,768)),'Post-command record '+actor+' byte '+ref.s.findIndex((n,i)=>n!==r[i]));
  }
  if(a.command===8){
   const landing=exec.find(t=>buf(t.records)[820]===actor&&buf(t.call)[0]===9);
   check(landing&&landing.serial>a.serial&&get('takeoff').owner===24&&get('landing').owner===25&&
    !buf(next.hidden)[actor],'Jump return');a.landing=landing.serial;
  }
  if([15,17,18].includes(a.command))check(get('pose-'+v.serial).owner===({15:22,17:26,18:27})[a.command],'Job animation');
  if(a.command===11){
   // Selection and execution each consult AAC3. Use the real pre-battle
   // map, pre-selection RNG, and flags rather than inferring from region.
   const map=buf(q.storyShots.find(t=>t.label==='dungeon').field)[24];
   const s=buf(queued.records),rng=buf(c.rng);s[820]=actor;
   const ref=sourceTerrainJob(data,{s,counters:rng.subarray(1),map,background:entry.terrain},
    motionRngTable(data,rng[0]*2));
   check(ref.selected.equals(s.subarray(base+47,base+49))&&ref.spell===r[base+46]&&
    call[6]===(ref.spell|128)&&r.subarray(base+7,base+15).equals(buf(prev.records).subarray(base+7,base+15)),
    'AA22 target, AAC3 terrain or MP');
   a.terrainMap=map;a.terrainSpell=ref.spell;
  }
  if(a.command===16)check(buf(v.messages)[0]===66,'Sing without harp');
  check(a.effect===([12,13,14,16].includes(a.command)?24:[11,21].includes(a.command)?20:a.command),'Execution '+actor+' got '+a.effect);
  actions.push(a);
 }
 return {actions,books,sampledLine,sampledObjects};
}

const only=process.argv.find(a=>a.startsWith('--case='))?.slice(7);
check(!only||routes.some(x=>x.id===only),'Unknown job entry case');
const dest=dir+'/jobs-entry.json',results=[];
if(!only)await fs.writeFile(dest,JSON.stringify({verified:false,romSha256}));
for(const route of routes){
 if(only&&only!==route.id)continue;
 const r=await replay(route);
 results.push(r);console.log(JSON.stringify(r));
}
if(!only)await fs.writeFile(dest,JSON.stringify({verified:true,romSha256,results},null,2)+'\n');

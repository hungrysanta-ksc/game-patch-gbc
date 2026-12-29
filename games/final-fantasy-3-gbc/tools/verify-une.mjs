// Resume directly from the surfaced party in the verified Lute itinerary.
// AE5C writes the world, vehicle and current camera. No warp or RNG edits.
import {worldDoors} from './story-field-source.mjs';
import {scriptState} from './story-field-audit.mjs';
import {decodeEvent} from './registry-core.mjs';
import fs from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ROOT,input,hash,check} from './source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {stateCpu,sourceSeal,sourceValid} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {campaign,worldRegion} from './world-source.mjs';
import {auditLandings} from './division-route.mjs';

const {data,local}=await input(),dir=ROOT+'/build/scene-paired';
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const prior=await read(process.argv[2]),reuse=process.argv.includes('--reuse');
const argus=process.argv.find(v=>v.startsWith('--argus='))?.slice(8);
const unpack=s=>Buffer.from(s,'hex');
const first=await read(argus),edge=first.storyShots.find(s=>s.label==='edge');
const a=unpack(edge.field),xy=edge.origin.map((o,i)=>(o+a[i])&255);
check(first.done&&edge.world&&xy.join()==='120,59'&&a[79]===4,'Argus checkpoint');
const resume={state:sourceSeal(data,unpack(edge.state),[0,4,...xy]),counter:Buffer.from([a[14],a[15],a[76]])};
const {bytes,file:rom,symbols:all}=await campaign(data,{resume,write:!reuse}),romSha256=hash(bytes),image=rom.split('/').at(-1);
check(hash(await fs.readFile(rom))===romSha256&&!((await readRegion(ROOT,'paired')).stats.staleSources.length),'Use the current paired route');
const saved=prior.storyShots.find(s=>s.label==='surface'),joined=unpack(saved.state),origin=unpack(saved.field);
const position=saved.origin.map((o,i)=>(o+origin[i]+7)&255);
check(prior.done&&prior.boots===1&&saved.world&&origin[23]===3&&origin[79]===6&&
 position.join()==='43,146'&&joined.subarray(192,224).includes(162)&&!joined[11]&&
 !(joined[39]&3)&&joined[41]&2,'Supply a completed --passage=131 result');
const supplied=sourceSeal(data,joined,[3,6,...position.map(v=>v-7)]);
check(sourceValid(data,supplied,2)&&supplied.subarray(256).equals(joined.subarray(256)),'AE5C carried party');
const {groups:g}=makeMapAssets(data,{verify:false}),w=worldRegion(data,supplied);
const dirs=[['U',0,-1],['D',0,1],['R',1,0],['L',-1,0]];
const pathfinder=stateCpu(data);
function room(id){
 const index=id+256,p=g.properties[index];
 return id===255?{layout:w.cells,col:w.collision,span:256}:
  {layout:g.layout[g.selection[index][0]],col:g.collision[p[0]>>5],span:32,spawn:[p[0]&31,p[1]&31]};
}
// Use E3B4 for indoor heights. Do not walk through intermediate gates,
// except the single triggered tile after Une clears the four stones.
function walkTo(id,from,x,y,gate=false){
 const {layout,col,span,spawn}=room(id),world=id===255;
 const queue=[[...(from??spawn),0,'']],seen=new Set();
 for(const [a,b,z,path]of queue){
  if(a===x&&b===y)return path;
  const key=4*(a+span*b)+z;
  if(seen.has(key))continue;
  seen.add(key);
  for(const[d,dx,dy]of dirs){
   const u=a+dx,v=b+dy;
   if(u<0||v<0||u>=span||v>=span)continue;
   const tile=layout[u+span*v],mask=col[2*tile];
   if(gate&&u===x&&v===y)return path+d;
   const cleared=id===164&&col[2*tile+1]===240;
   if(mask&128&&!cleared)continue;
   if(world){
    if(!(mask&w.travel[6][0]))queue.push([u,v,0,path+d]);
   }else{
    pathfinder.m[0xa5]=z;pathfinder.a=pathfinder.m[0x44]=cleared?0:mask;
    pathfinder.call(0xe3b4);
    if(!(pathfinder.p&1))queue.push([u,v,pathfinder.m[0xa5],path+d]);
   }
  }
 }
 throw Error('Unreachable landing '+[id,x,y]);
}
const legs=[];
function leg(name,map,at,x,y,gate=false){
 legs.push({name,map,path:walkTo(map,at,x,y,gate),x,y});
}
leg('une-land',255,position,44,125);
leg('shrine',255,[44,125],44,124,true);
leg('awake',62,null,14,11);
leg('join',62,[14,11],14,11);
leg('outside',62,[11,12],15,30,true);
leg('nautilus',255,[44,124],44,125,true);
leg('ruins-land',255,[44,125],48,64);
legs.push({name:'ruins',map:255,path:'LLLU',x:45,y:63});
leg('passage',164,null,24,15);
leg('camp',164,[24,15],11,26,true);
const market=process.argv.includes('--market');
if(market)leg('market',165,null,8,18);
leg('fork',165,market?[8,18]:null,10,28,true);
leg('first',167,null,29,4,true);
leg('second',172,null,29,7,true);
leg('third',173,null,0,31,true);
leg('fourth',177,null,0,23,true);
leg('dock',178,null,31,21,true);
leg('aboard',179,null,1,20,true);
leg('claim',180,null,22,11);
leg('flight',180,[10,12],22,11);
const battery=Buffer.alloc(32768,255);supplied.copy(battery,1024);
const out=dir+(market?'/unen-':'/une-')+romSha256.slice(0,12),output=out+'/result.json',config=out+'/boot.json';
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/une-');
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
const spec={tozus:{une:legs,mage:3,aria:true,supplies:true},paired:true,worldBoot:2,journey:'surface',towerBattles:true,wait:0,dll,home,rom,symbols,romSha256,
 dllSha256:hash(await fs.readFile(dll)),runnerSha256:hash(await fs.readFile(runner+'/VerifyDungeon.dll')),auditPath,audit,output};
if(!reuse){
 await fs.writeFile(config,JSON.stringify(spec));
 try{await run(local.dotnet,[runner+'/VerifyDungeon.dll',config],{cwd:ROOT,env,timeout:1200000,maxBuffer:8e6});}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
}
check(JSON.stringify(await read(config))===JSON.stringify(spec),'Verification configuration');
const q=await read(output),shot=label=>q.storyShots.find(s=>s.label===label);
check(q.done&&q.romSha256===romSha256&&q.boots===1&&q.stack.untouched&&q.home===home&&shot('air').state===supplied.toString('hex'),'Probe boot');
const sound=await auditJourneyAudio(data,dir,q,await fs.readFile(output+'.audit.log','utf8'));
const summary={frames:q.frames,stack:q.stack.untouched,requests:sound.requests.length,
 sfx:sound.requests.filter(r=>r.op===7).length,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs};
console.log({...summary,steps:q.commands.length,formations:q.entries.map(e=>e.formation)});
const field=name=>unpack(shot(name).field),party=name=>unpack(shot(name).state);


// Decode the persistent changes from D219. In particular the B item
// selector removes the Lute before F6 claims the newly empty bag slot.
// Korean line wrapping can repeat a text ID over consecutive pages.
const pages=name=>q.storyShots.filter(s=>s.label.startsWith(name+'-text-')).map(s=>s.text)
 .filter((id,i,all)=>id!==all[i-1]);
const requests=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(r=>r.op+'/'+r.arg);
const trace=(from,to,expected)=>{
 const all=requests(from,to);
 let cursor=0;
 for(const r of all)if(r===expected[cursor])cursor++;
 check(cursor===expected.length,'Audio '+to+' '+all);
};
const changes=(name,id)=>{
 const commands=decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
 const expected=scriptState(data,{fieldWorld:3},party(name),commands);
 for(const op of commands)if(op.op===238)expected[11]=op.operand;
 return expected;
};
function slot(name,i){return unpack(shot(name).part1)[i*16];}
check(slot('asleep',2)===136&&slot('asleep',1)===133&&
 !slot('awake',2)&&!slot('awake',1)&&slot('awake',3)===135,'E7 sleeping actors');
check(changes('asleep',184).equals(party('awake'))&&pages('awake').join()==='175,176,177,178','Lute event');
check(changes('awake',161).equals(party('join'))&&party('join')[11]===8&&
 !slot('join',3)&&pages('join').join()==='943,944','Fire Fang, guest and switch');
trace('asleep','awake',['2/4','2/23','2/27','5/127','2/38']);
trace('awake','join',['2/44','2/38','2/23','2/38']);
for(let i=1;i<=4;i++)check(slot('ruins',i)===137&&!slot('passage',i),'Blocked path '+i);
check((party('ruins')[39]&3)===2&&(party('passage')[39]&3)===3&&
 pages('passage').join()==='65,148','Trigger 60');
trace('ruins','passage',Array(4).fill(['7/89','7/88']).flat());
const pre=party('aboard'),claim=party('claim');
const expectedClaim=changes('aboard',162);
expectedClaim[4]=1; // EF 09 records the new airship before the cabin tour.
check(expectedClaim.equals(claim)&&claim.equals(party('flight')),'Event 162 writes and 163 handoff');
check(pre[11]===8&&!(pre[40]&16)&&!(pre[43]&128)&&claim[4]===1&&
 claim[11]===0&&(claim[40]&16)&&(claim[43]&128)&&(claim[166]&32),'Guest, airship, flags and object 53');
check(pages('claim').join()==='948,114,115,116,117,112,118,113'&&
 shot('takeoff').text===953,'Event 162 and second helm activation');
trace('aboard','claim',['7/88','2/49','2/35','2/35','7/88','2/43','2/33']);
const positionOf=name=>{
 const s=shot(name),f=field(name);
 return s.world?s.origin.map((o,i)=>(o+f[i]+7)&255):[(f[0]+7)&63,(f[1]+7)&63];
};
// B1 FE 05 blocks one step of the C1 FE 04 walk in the cabin.
// FE 10 outside the cabin has all 17 steps free, including the wrap.
check(positionOf('emergence-start').join()==='12,65'&&positionOf('claim').join()==='10,12'&&
 positionOf('takeoff').join()==='22,11'&&positionOf('flight').join()==='251,65'&&
 field('flight')[79]===7,'F9 and FD positions');
// Check that the current party and vehicle can resume at the next
// AE5C boundary. This tests the cartridge format without saving to disk.
const finish=sourceSeal(data,party('flight'),[3,7,...positionOf('flight').map(v=>v-7)]);
check([1,2,3].every(i=>sourceValid(data,finish,i))&&
 finish.subarray(32).equals(party('flight').subarray(32)),'AE97 flight checksum and progress');
// Sample the physical OAM at every debugger frame during EF 09.
// Each rotor phase may be visible over several host frames.
const positions=new Set(),reveal=stateCpu(data);
let scanlinePeak=0;
const physical=q.waterFrames.map(unpack),complete=new Set(),transfers=[];
for(const [i,o] of physical.entries()){
 const x=o[1],t=135-x;
 check(o.length===160,'Physical OAM length');
 if(i===0&&!o.some(Boolean))continue; // Last blank before first mask DMA.
 check(o[0]===81&&o[3]===136&&t>=0&&t<64,'A734 column');
 // A debugger frame can stop between two writes of the same FF46
 // transfer. Require a single byte-exact transition from the next
 // page to the preceding page. Both neighbours must independently
 // pass the CPU and scanline checks. A transition cannot earn a phase.
 const prior=physical[i-1],next=physical[i+1];
 if(prior&&next&&prior[1]===x+1&&next[1]===x&&!o.equals(next)&&!o.equals(prior)){
  let prefix=0,suffix=160;
  while(prefix<160&&o[prefix]===next[prefix])prefix++;
  while(suffix>0&&o[suffix-1]===prior[suffix-1])suffix--;
  if(suffix<=prefix&&suffix>0&&prefix<160){
   transfers.push({i,phase:t,suffix,prefix});
   continue;
  }
 }
 complete.add(i);
 positions.add(t);
 const n=o[20*4+3]===136?24:20;
 reveal.m[0xbc]=t;reveal.m[0xf0]=0;
 reveal.banks=[58,59,62,63];reveal.call(0xa734);reveal.call(0xa7e2);
 for(let j=0;j<n+16;j++){
  const mask=j<n,k=528+4*(mask?j:j+24-n);
  const [y,tile,attr,x]=reveal.m.subarray(k,k+4);
  check(o[j*4]===y-31&&o[j*4+1]===x-32&&o[j*4+2]===tile-(mask?183:64)&&
   o[j*4+3]===(mask?136:12),'A734/A7E2 OAM '+[t,j]);
 }
 if(n===20)for(let j=0;j<4;j++){
  const start=144+4*j;
  check(o[start]===o[80]+32&&o[start+1]===x+8*j&&o[start+2]===(!j||j===3?128:129)&&
   o[start+3]===(j===3?44:12),'Shadow '+[t,j]);
 }
 let peak=0;
 for(let y=16;y<160;y++){
  let count=0;
  for(let j=0;j<160;j+=4)if(o[j]<=y&&y<o[j]+8)count++;
  peak=Math.max(peak,count);
 }
 check(peak<=10,'EF 09 scanline peak '+peak);
 scanlinePeak=Math.max(peak,scanlinePeak);
}
for(const {i} of transfers)check(complete.has(i-1)&&complete.has(i+1),'Unverified OAM neighbour '+i);
check(positions.size===64,'A7E2 emergence phases '+positions.size);

const cpu=stateCpu(data),m=cpu.m;
const {profiles}=await read(dir+'/encounter-resources.json'),doors=worldDoors(data,true);
let battles=0,rolls=0,steps=0,edges=0;

function verifyEncounter(formation,terrain,vehicle,i){
 const e=q.entries[battles],sample=shot('mini-encounter-'+battles++);
 const original=encounterEntryOriginal(data,e.formation,e.seed,unpack(e.party),vehicle);
 const profile=profiles.find(p=>p.profile===e.profile);
 check(!e.boss&&e.formation===formation&&e.terrain===terrain&&
  e.type===original.type&&e.counts===Buffer.from(original.counts).toString('hex')&&
  profile?.key.join()===[e.formation,...original.counts,Number(original.type===0x88)].join()&&
  e.monsters===Buffer.from([...original.types,...original.ids]).toString('hex'),'A02A '+i);
 const active=unpack(sample.flight.records),state=unpack(e.party);
 check(sample.state===e.party&&active.length===256&&[0,64,128,192].every(k=>
  active.subarray(k+3,k+7).equals(state.subarray(k+268,k+272))),'AA00 HP '+i);
}

cpu.banks=[46,61,62,63];m.set(supplied,0x6000);m[0x78]=3;
const returns=q.shots.filter(s=>s.label==='return'),fought=new Set();
for(const [i,{name,map,path,x:targetX,y:targetY}]of legs.entries()){
 const from=legs[i-1]?.name??'air',to=legs[i+1]?.map??255,world=map===255;
 const {layout,col,span}=room(map);
 let [x,y]=positionOf(from);
 for(const [j,d]of [...path].entries()){
  const step=q.commands[steps++],a=unpack(step.before),b=unpack(step.after);
  const vehicle=a[79],flying=world&&vehicle===6,where=name+' '+steps;
  check(a[23]===3&&a[24]===map&&b[4]===({U:8,D:4,L:2,R:1})[d]&&
   step.speed===(flying?4:1)&&a[25]===(world?w.travel[vehicle][5]:data[0x73e10+256+map]),'Movement '+where);
  m[0x42]=vehicle;m[0x48]=map;m[0x27]=x-7;m[0x28]=y-7;
  m[0x6c]=m[0xab]=0;m[0xf8]=a[25];m[0x6a]=a[77];
  m[0xf5]=a[14];m[0xf6]=a[15];m[0xf7]=a[76];
  x+=(d==='R')-(d==='L');y+=(d==='D')-(d==='U');
  const tile=layout[y*span+x],mask=col[2*tile],code=col[2*tile+1];
  if(!world)check(b[11]===x&&b[12]===y,'Room target '+where);
  if((mask&128)&&!flying){
   if(map===164&&code===240){
    check(name==='camp'&&(party('passage')[39]&3)===3&&!b[10],'Event tile '+where);
    continue;
   }
   check(j===path.length-1,'Unexpected door '+where);
   if(world)check(b[10]===128&&b[9]===code&&w.gates[code]===to,'C1D9 '+where);
   else check(to===255?!code&&b[10]===64:b[10]===128&&
    doors.some(r=>r.join()===[3,map,x,y,to].join()),'E2AF/E2BC '+where);
   edges++;
   continue;
  }
  if(world){
   m[0x44]=mask;
   check(!(mask&w.travel[vehicle][0]),'World collision '+where);
  }else{
   m[0xa5]=a[6];cpu.a=m[0x44]=mask;cpu.call(0xe3b4);
   check(!(cpu.p&1)&&m[0xa5]===b[6],'E3B4 '+where);
  }
  if((mask&64)&&!flying){cpu.call(world?0xbc68:0xbdb9);rolls++;}
  const trigger=world?(m[0xf7]===a[76]?0:32):m[0xab];
  check(trigger===b[10]&&m[0xf5]===b[14]&&m[0xf6]===b[15]&&
   m[0xf7]===b[76]&&m[0x6a]===b[77],'BC68/BDB9 '+where);
  if(trigger===32){
   // $7D68 bit 7 inhibits both Run and Escape on these formations.
   if(map===177||map===178)check(returns[battles]?.result===64,'Unescapable group '+where);
   verifyEncounter(256+m[0x6a],world?code:data[0x73c10+256+map],vehicle,steps);
   fought.add(map);
  }
 }
 check(x===targetX&&y===targetY&&field(name)[24]===to,'Destination '+name);
}
check(steps===q.commands.length&&edges===11&&battles===q.entries.length&&returns.length===battles&&
 returns.every(s=>[2,64].includes(s.result))&&[164,167,172,173,177,178].every(map=>fought.has(map)),'All occupied floors and battle returns');
const captures=q.storyShots.filter(s=>s.flight?.submitted);
const pixels=await auditLandings(data,w,{home,storyShots:captures});
check(captures.length===legs.length+2&&pixels===captures.length*160*144,'All landing LCD captures');
console.log({edges,rolls,fought:[...fought],pixels,phases:positions.size,scanlinePeak,fullOam:complete.size,transfers});

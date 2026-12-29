// Reuse the real post-Doga save. Only joypad input after boot.
import fs from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ROOT,input,hash,check} from './source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {stateCpu,sourceSeal,sourceValid} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {decodeEvent} from './registry-core.mjs';
import {scriptState} from './story-field-audit.mjs';
import {campaign,worldRegion} from './world-source.mjs';
import {auditLandings} from './division-route.mjs';

const {data,local}=await input(),dir=ROOT+'/build/scene-paired';
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const prior=await read(process.argv[2]),reuse=process.argv.includes('--reuse');
const ceiling=process.argv.includes('--ceiling');
const argus=process.argv.find(v=>v.startsWith('--argus='))?.slice(8);
const unpack=s=>Buffer.from(s,'hex');
const first=await read(argus),edge=first.storyShots.find(s=>s.label==='edge');
const a=unpack(edge.field),xy=edge.origin.map((o,i)=>(o+a[i])&255);
check(first.done&&edge.world&&xy.join()==='120,59'&&a[79]===4,'Argus checkpoint');
const resume={state:sourceSeal(data,unpack(edge.state),[0,4,...xy]),counter:Buffer.from([a[14],a[15],a[76]])};
const {bytes,file:rom,symbols:all}=await campaign(data,{resume,write:!reuse}),romSha256=hash(bytes),image=rom.split('/').at(-1);
check(hash(await fs.readFile(rom))===romSha256&&!((await readRegion(ROOT,'paired')).stats.staleSources.length),'Use the current paired route');
const parked=prior.storyShots.find(s=>s.label==='ship'),air=prior.storyShots.find(s=>s.label==='nautilus');
const joined=unpack(parked.state),f0=unpack(parked.field),pos=parked.origin.map((v,i)=>(v+f0[i])&255);
check(prior.done&&prior.boots===1&&parked.world&&!f0[79]&&pos.join()==='119,185'&&!joined[11]&&
 (joined[32]&192)===192&&(joined[47]&1)&&joined.subarray(1,4).equals(Buffer.of(126,192,3))&&
 air.state===parked.state&&unpack(air.field)[79]===6,'Pass a completed Doga route');
const supplied=sourceSeal(data,joined,[3,0,...pos]);
check(sourceValid(data,supplied,2),'Surface save');
const ram=Buffer.alloc(32768,255);supplied.copy(ram,1024);
const out=dir+(ceiling?'/underwater-ceiling-':'/underwater-route-')+romSha256.slice(0,12),output=out+'/result.json',config=out+'/boot.json';
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/ocean-');
if(!reuse){
 await fs.mkdir(home+'/Saves');
 await fs.writeFile(home+'/Saves/'+image.replace('.gbc','.srm'),ram);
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
const spec={tozus:{underwater:true,...(ceiling?{ceiling:true}:{}),mage:3,aria:true},paired:true,worldBoot:2,journey:'surface',towerBattles:true,wait:0,dll,home,rom,symbols,romSha256,
 dllSha256:hash(await fs.readFile(dll)),runnerSha256:hash(await fs.readFile(runner+'/VerifyDungeon.dll')),auditPath,audit,output};
if(!reuse){
 await fs.writeFile(config,JSON.stringify(spec));
 try{await run(local.dotnet,[runner+'/VerifyDungeon.dll',config],{cwd:ROOT,env,timeout:1200000,maxBuffer:8e6});}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
}
check(JSON.stringify(await read(config))===JSON.stringify(spec),'Verification configuration');
const q=await read(output),shot=label=>q.storyShots.find(s=>s.label===label);
check(q.done&&q.romSha256===romSha256&&q.boots===1&&q.stack.untouched&&q.home===home&&shot('parked').state===supplied.toString('hex'),'Probe boot');
const sound=await auditJourneyAudio(data,dir,q,await fs.readFile(output+'.audit.log','utf8'));
const summary={frames:q.frames,stack:q.stack.untouched,requests:sound.requests.length,
 sfx:sound.requests.filter(r=>r.op===7).length,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs};
console.log({...summary,steps:q.commands.length,formations:q.entries.map(e=>e.formation)});
const field=name=>unpack(shot(name).field),party=name=>unpack(shot(name).state);
const locate=(name,w,x,y,v=6)=>{
 const f=field(name),s=shot(name);
 const cell=s.origin.map((o,i)=>(o+f[i]+7)&255);
 check(s.world&&f[23]===w&&f[24]===255&&f[79]===v&&cell.join()===[x,y].join(),
  name+' expected '+[w,x,y,v]+' got '+[f[23],...cell,f[79]]);
};
locate('parked',3,126,192,0);locate('normal',3,126,192,0);locate('air',3,126,192);
check([0,1,3].every(i=>!(party('normal')[258+64*i]&8)),'White magic removed Mini');
locate('wind',3,96,217);locate('outside',3,96,219);
locate('coast',3,96,227);locate('coast-refused',3,96,227);
locate('sea',3,96,228);locate('sea-b',3,96,228);
for(const name of ['submerged','submerged-b','ambient','school','return'])locate(name,4,96,228);
if(ceiling){
 locate('ceiling',4,159,204);locate('denied',4,159,204);
}else{
 locate('wrapped',4,96,0);locate('trench',4,96,38);
}
locate('surface',3,96,228);locate('grass',3,96,224);locate('landed',3,96,224,0);
const sw=party('wind'),event=decodeEvent(data,data.readUInt16LE(0x58610+2*42)).commands;
const gate=stateCpu(data);
gate.banks=[60,61,62,63];gate.m.set(sw,0x6000);gate.m[0x42]=6;gate.call(0x9274);
check((sw[47]&1)&&!(party('outside')[47]&1)&&scriptState(data,{fieldWorld:3},Buffer.from(gate.m.subarray(0x6000,0x6400)),event).equals(party('outside')),'9274, F3 78 and forced C2 step');
check(party('landed').subarray(1,4).equals(Buffer.of(96,224,3)),'Nautilus parking after D710');

// C1E4 checks the button edge and C7A5 reads the actual tile. A shoreline
// with the same attributes as the open sea still rejects the dive.
function originalPress(name,key){
 const c=stateCpu(data),m=c.m,s=shot(name),f=field(name);
 c.banks=[58,59,62,63];m.set(party(name),0x6000);m[0x78]=f[23];m[0x42]=m[0x46]=6;
 m[0x27]=s.origin[0]+f[0];m[0x28]=s.origin[1]+f[1];
 c.call(0x8f43);m[0x2c]=m[0x28]+7;m[0x30]=7;c.call(0xcc47);
 m[0x20]=key;c.call(0xd29a);c.push(0x4f);c.push(255);c.pc=0xc1e4;
 for(let i=0;i<300;i++){
  if([0xd710,0xd6a7,0xd6f2,0x5000].includes(c.pc))
   return [c.pc,c.p&1,m[0x7f49]];
  c.step();
 }
 throw Error('No C1E4 result for '+name);
}
const requests=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(r=>r.op+'/'+r.arg);
for(const [before,after,key,pc,carry,call]of [
 ['coast','coast-refused',128,0xd710,1,0],['sea','sea-b',64,0x5000,null,0],
 ['sea-b','submerged',128,0xd6f2,null,169],['submerged','submerged-b',64,0x5000,null,0],
 ...(ceiling?[['ceiling','denied',128,0x5000,1,0]]:[]),
 ['return','surface',128,0xd6a7,null,173],['grass','landed',128,0xd710,0,164]
]){
 const [dest,cue,fx]=originalPress(before,key);
 check(dest===pc&&(carry===null||cue===carry)&&fx===call,'NES command '+before);
 const trace=requests(before,after);
 if(call)check(trace[0]==='7/'+(fx&127),'Command sound '+before+' '+trace);
 else check(!trace.length&&party(before).equals(party(after))&&shot(before).revision===shot(after).revision,'Rejected '+before);
}
const pages={};
for(const [w,name] of [[3,'air'],[4,'submerged']]){
 const s=party(name);s[8]=w;s[15]=field(name)[79];pages[w]=worldRegion(data,s);
}
const down=requests('sea-b','submerged'),up=requests('return','surface');
console.log({down,up});
check(down.join()==='7/41,2/21,7/43'&&up.join()==='7/45,2/10,7/39,7/82,7/39','C93A world music, splash and engine');
for(const [a,b]of [['sea-b','submerged'],['return','surface']]){
 const pre=field(a),post=field(b);
 check(party(a).equals(party(b))&&[14,15,76].every(i=>pre[i]===post[i]),'State continuity '+a);
}
check(shot('submerged').worldSound===171&&shot('surface').worldSound===167,'C93A engine selection');

// BC68 sees the previous camera. Only the wind segment and the entire
// underwater walk advance the encounter cursor. Preserve it across C165,
// battle suspension, rebase and the 255/0 world seam.
const cpu=stateCpu(data),m=cpu.m;
cpu.banks=[46,61,62,63];m[0x42]=6;
const {profiles}=await read(dir+'/encounter-resources.json');
const seaGroups=new Set();
let current=0,x=126,y=192,wind=true,battles=0,seaSteps=0,seaBattles=0;
for(const step of q.commands){
 const pre=unpack(step.before),post=unpack(step.after),w=pre[23],r=pages[w],d=post[4];
 if(w!==current){
  m.set(party(w===4?'submerged':current?'surface':'air'),0x6000);
  if(!current){m[0xf5]=pre[14];m[0xf6]=pre[15];m[0xf7]=pre[76];}
  current=w;m[0x78]=w;
 }
 check(pre[79]===6&&post[79]===6&&post[23]===w&&step.speed===(w===4?1:4),'Ride speed '+[x,y,w,step.speed]);
 check(pre[14]===m[0xf5]&&pre[15]===m[0xf6]&&pre[76]===m[0xf7],'Counter between steps '+[x,y]);
 m[0x27]=x-7;m[0x28]=y-7;m[0xab]=m[0x6c]=0;m[0x44]=64;
 x=(x+(d===1)-(d===2))&255;y=(y+(d===4)-(d===8))&255;
 const cell=r.cells[256*y+x],mask=r.collision[2*cell],terrain=r.collision[2*cell+1];
 if(wind&&x===96&&y===218){
  check(terrain===148&&mask&128,'World event 42');wind=false;y++;m[0x602f]&=254;
 }else{
  check((mask&208)===64,'Traversable '+[x,y,w]);
  cpu.call(0xbc68);
 }
 if(w===4)seaSteps++;
 check(post[14]===m[0xf5]&&post[15]===m[0xf6]&&post[76]===m[0xf7]&&post[10]===(pre[76]===m[0xf7]?0:32),'BC68 decision '+[x,y,w]);
 if(post[10]===32){
  const e=q.entries[battles++],original=encounterEntryOriginal(data,e.formation,e.seed,unpack(e.party),pre[79]);
  check(e.formation===256+m[0x6a]&&e.terrain===terrain&&e.type===original.type&&
   e.counts===Buffer.from(original.counts).toString('hex'),'BC68 entry '+battles);
  const profile=profiles.find(p=>p.profile===e.profile),sample=shot('mini-encounter-'+(battles-1));
  check(profile?.key.join()===[e.formation,...original.counts,Number(original.type===0x88)].join()&&
   e.monsters===Buffer.from([...original.types,...original.ids]).toString('hex'),'A02A slots / facing '+battles);
  const active=unpack(sample.flight.records),state=unpack(e.party);
  check(!e.boss&&sample.state===e.party&&active.length===256&&
   [0,64,128,192].every(k=>active.subarray(k+3,k+7).equals(state.subarray(k+268,k+272))),
   'AA00 current and maximum HP '+battles);
  if(w===4){seaBattles++;seaGroups.add(e.formation);}
 }
}
check(!wind&&x===96&&y===224&&seaSteps===(ceiling?178:132)&&seaBattles&&battles===q.entries.length,'Natural encounters and ascent');
const captures=q.storyShots.filter(s=>s.flight?.submitted);
// 9442 owns a separate pool. Compare the whole update (even offscreen
// actors) whenever the OAM producer has finished publishing a page.
let pagesChecked=0,bubbles=false,school=false;
for(const s of captures.filter(s=>field(s.label)[23]===4)){
 for(const p of s.flight.submitted){
  if(unpack(p.field)[64])continue;
  const b=unpack(p.part2),c=stateCpu(data),m=c.m;
  c.banks=[58,59,62,63];m.set(b.subarray(66,132),0x110);
  m[0x34]=b[132];m[0xf1]=b[133];m[0xee]=b[134];m[0x33]=b[135];m[0xf0]=b[136];
  c.call(0x9442);
  check(b[136]===p.clock&&b[137]===m[0xee]&&b.subarray(0,66).equals(m.subarray(0x110,0x152)),'Ambient state '+s.label);
  pagesChecked++;
 }
 const o=unpack(s.screen.oam);
 for(let i=0;i<160;i+=4){
  if(!o[i]||o[i]>=160||!o[i+1]||o[i+1]>=168)continue;
  if(o[i+2]===0||o[i+2]===3||o[i+2]===4)bubbles=true;
  if(o[i+2]===1||o[i+2]===2)school=true;
 }
}
check(pagesChecked&&bubbles&&school,'Visible 9442 effects and complete ambient state');
console.log({pagesChecked,bubbles,school});
let pixels=0;
for(const w of [3,4]){
 const storyShots=captures.filter(s=>field(s.label)[23]===w);
 pixels+=await auditLandings(data,pages[w],{home,storyShots});
}
check(captures.length===19&&pixels===captures.length*160*144,'All world and underwater LCD captures');
console.log({pixels,seaSteps,seaBattles,battles,seaGroups:[...seaGroups]});

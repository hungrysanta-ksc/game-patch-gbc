// Resume the airborne party from a completed PR227-style route. Only
// the AE5C position and checksum change. The field and battle engines
// receive ordinary joypad input after boot.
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
import {depthsPlan,verifyDepths} from './verify-seabed-depths.mjs';
import {auditLandings} from './division-route.mjs';

const {data,local}=await input(),dir=ROOT+'/build/scene-paired';
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const prior=await read(process.argv[2]),reuse=process.argv.includes('--reuse');
const target=Number(process.argv.find(v=>v.startsWith('--room='))?.slice(7));
const gate=({122:[43,145],224:[94,84],133:[231,209]})[target];
check(gate,'Choose --room=122, --room=224 or --room=133');
const keyFixture=process.argv.includes('--key-fixture');
const supplies=process.argv.includes('--supplies');
const west=process.argv.includes('--west');
const passage=Number(process.argv.find(v=>v.startsWith('--passage='))?.slice(10)??0);
check(Number.isInteger(passage)&&(!passage||process.argv.includes('--depths')),'Use --passage with --depths');
const depths=process.argv.includes('--depths')?depthsPlan(data,target,west,keyFixture,passage):undefined;
check(depths||!west&&!supplies,'Use --west and --supplies with --depths');
const approach=[gate[0],gate[1]+(target===133?2:1)];

const argus=process.argv.find(v=>v.startsWith('--argus='))?.slice(8);
const unpack=s=>Buffer.from(s,'hex');
const first=await read(argus),edge=first.storyShots.find(s=>s.label==='edge');
const a=unpack(edge.field),xy=edge.origin.map((o,i)=>(o+a[i])&255);
check(first.done&&edge.world&&xy.join()==='120,59'&&a[79]===4,'Argus checkpoint');
const resume={state:sourceSeal(data,unpack(edge.state),[0,4,...xy]),counter:Buffer.from([a[14],a[15],a[76]])};
const {bytes,file:rom,symbols:all}=await campaign(data,{resume,write:!reuse}),romSha256=hash(bytes),image=rom.split('/').at(-1);
check(hash(await fs.readFile(rom))===romSha256&&!((await readRegion(ROOT,'paired')).stats.staleSources.length),'Use the current paired route');
const saved=prior.storyShots.find(s=>s.label==='submerged');
const joined=unpack(saved.state),origin=unpack(saved.field);
check(prior.done&&prior.boots===1&&saved.world&&origin[23]===4&&origin[79]===6&&
 (joined[32]&192)===192&&!(joined[47]&1)&&!joined[11],'Completed post-Doga underwater checkpoint required');
// Optional isolated test. The real post-Doga bag has no Magic Key.
const inputParty=Buffer.from(joined);
if(keyFixture){
 check(target===122&&depths&&inputParty[192]===255&&inputParty[224]===1,'Key fixture slot');
 inputParty[192]=0x98;
}
const supplied=sourceSeal(data,inputParty,[3,6,...approach.map(v=>v-7)]);
check(sourceValid(data,supplied,2)&&supplied.subarray(256).equals(joined.subarray(256)),'Airborne party checkpoint');
const battery=Buffer.alloc(32768,255);supplied.copy(battery,1024);
const out=dir+(depths?'/seabed-depths-':'/seabed-')+(passage?'passage-'+passage+'-':'')+(supplies?'supplied-':'')+(west?'west-':keyFixture?'key-':'')+target+'-'+romSha256.slice(0,12),output=out+'/result.json',config=out+'/boot.json';
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/seabed-');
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
const spec={tozus:{underwater:true,seabed:target,...(depths?{depths}:{}),...(supplies?{supplies}:{}),mage:3,aria:true},paired:true,worldBoot:2,journey:'surface',towerBattles:true,wait:0,dll,home,rom,symbols,romSha256,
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

const pages={};
for(const w of [3,4]){
 const state=Buffer.from(supplied);state[8]=w;pages[w]=worldRegion(data,state);
}
const {groups:g}=makeMapAssets(data,{verify:false}),key=target+256,props=g.properties[key];
const second=[gate[0]+(!depths&&target===122?1:0),gate[1]],end=[second[0],approach[1]];
const spawn=[props[0]&31,props[1]&31],pace=[spawn[0],spawn[1]+(target===224?0:1)];
const locate=(label,w,map,xy,rev)=>{
 const f=field(label),s=shot(label);
 const actual=s.world?s.origin.map((o,i)=>(o+f[i]+7)&255):[(f[0]+7)&63,(f[1]+7)&63];
 check(f[23]===w&&f[24]===map&&s.world===Number(map===255)&&s.revision===rev&&f[79]===6&&
  xy.join()===actual.join(),label+' expected '+[w,map,...xy,rev]+' got '+[f[23],f[24],...actual,s.revision,f[79]]);
 if(s.world)check(s.worldSound===pages[w].travel[6][4],'C93A engine '+label);
};
locate('air',3,255,approach,0);
locate('dive',4,255,approach,1);
locate('inside',4,target,spawn,2);
if(!depths){
 if(target===133)locate('equipped',4,target,spawn,2);
 locate('floor',4,target,pace,2);
 locate('gate',4,255,gate,3);
 locate('again',4,target,spawn,4);
 locate('gate-again',4,255,second,5);
}else verifyDepths(data,depths,{locate,shot,sound,gate});
const stairs=depths?.filter(op=>['lock','key','stair'].includes(op.action));
const revision=stairs?2+stairs.length:5;
locate('water',4,255,end,revision);
locate('surface',3,255,end,revision+1);
const trace=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(t=>t.op+'/'+t.arg);
check(trace('air','dive').join()==='7/41,2/21,7/43'&&trace('water','surface').join()==='7/45,2/10,7/39,7/82,7/39','Dive, ascent and engine changes');
for(const [from,to,expected]of [
 ['dive','inside',['7/19','2/'+props[10]]],
 ...(depths?[]:[['floor','gate',['7/20','2/21','7/43']],
 ['gate','again',['7/19','2/'+props[10]]],
 ['again','gate-again',['7/20','2/21','7/43']]])
]){
 const requests=trace(from,to);
 check(requests.slice(-expected.length).join()===expected.join(),'Gate audio '+from+' '+requests);
}
for(const [a,b] of [['air','dive'],['water','surface']]){
 check(party(a).equals(party(b))&&[14,15,76].every(i=>field(a)[i]===field(b)[i]),'C165 continuity '+a);
}

// C6B9 preserves gate bit 7 in world 4. C1D9 reads the surface gate
// table and E2BC restores the individual cell from which we entered.
// Match every edge, including the random cursors either side of battle.
const cpu=stateCpu(data),m=cpu.m,sea=pages[4];
cpu.banks=[46,61,62,63];m.set(supplied,0x6000);m[0x78]=4;m[0x42]=6;m[0x48]=target;
const counters=[14,15,76],ram=[0xf5,0xf6,0xf7];
counters.forEach((k,i)=>m[ram[i]]=field('dive')[k]);
const {profiles}=await read(dir+'/encounter-resources.json');
const fought=new Set();
let map=target;
let [x,y]=approach,door,indoors=false,rolls=0,encounters=0,battles=0,edges=0;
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
const returns=q.shots.filter(s=>s.label==='return');
let odin=false;
for(const [i,step] of q.commands.entries()){
 const a=unpack(step.before),b=unpack(step.after),d=b[4],world=!indoors;
 const key=map+256,layout=g.layout[g.selection[key][0]],collision=g.collision[g.properties[key][0]>>5];
 const dx=(d===1)-(d===2),dy=(d===4)-(d===8);
 check(a[23]===4&&a[24]===(world?255:map)&&a[79]===6&&step.speed===1&&
  a[25]===(world?sea.travel[6][5]:data[0x73e10+key])&&[1,2,4,8].includes(d),'Movement '+i);
 check(counters.every((k,j)=>a[k]===m[ram[j]]),'RNG before '+i);
 m[0x48]=map;m[0x27]=x-7;m[0x28]=y-7;m[0x6c]=m[0xab]=0;m[0x6a]=a[77];m[0xf8]=a[25];
 x+=dx;y+=dy;
 const col=world?sea.collision:collision,tile=world?sea.cells[256*y+x]:layout[32*y+x];
 const mask=col[2*tile],code=col[2*tile+1];
 if(!world)check(b[11]===x&&b[12]===y,'Room target '+i);
 if(mask&128){
  if(world){
   check(!(mask&sea.travel[6][0])&&b[10]===128&&b[9]===code&&sea.gates[code]===target,'C1D9 gate '+i);
   door=[x,y];[x,y]=spawn;
  }else if(stairs&&edges<stairs.length){
   const op=stairs[edges-1];
   check(op.map===map&&op.x===x&&op.y===y&&b[10]===(code?128:64),'E2AF/E2BC '+i);
   if(map===34){
    // Event 87 calls F7 before returning to the E2BC exit. It must
    // not advance the ordinary encounter cursors for room 228.
    const e=q.entries[battles],party=unpack(e.party);
    check(!odin&&returns[battles]?.result===64&&e.frames>shot('odin-text-0').frames&&
     e.frames<shot('odin-end-text-0').frames&&!(party[185]&32)&&!(party[38]&1)&&
     party.subarray(192,224).includes(165)&&unpack(e.monsters)[8]===202,'Odin entry and victory');
    verifyEncounter(381,data[0x73c10+key],a[79],i);
    odin=true;
   }
   map=op.next;[x,y]=op.arrival;
  }else{
   check(door&&b[10]===64&&code===0,'E2BC exit '+i);
   [x,y]=door;
  }
  indoors=world||Boolean(stairs&&edges<stairs.length);edges++;
 }else{
  if(world){
   check(!(mask&sea.travel[6][0]),'Nautilus collision '+i);
   m[0x44]=mask;
  }else{
   cpu.a=m[0x44]=mask;m[0xa5]=a[6];cpu.call(0xe3b4);
   check(!(cpu.p&1)&&m[0xa5]===b[6],'E3B4 '+i);
  }
  if(mask&64){cpu.call(world?0xbc68:0xbdb9);if(!world)rolls++;}
  // BDB9 queues $AB indoors. BC68 advances the formation cursor on
  // success and lets its world caller dispatch that battle directly.
  const trigger=world?(a[76]===m[0xf7]?0:32):m[0xab];
  check(trigger===b[10]&&m[0x6a]===b[77],'BC68/BDB9 '+i);
  if(b[10]===32){
   verifyEncounter(256+m[0x6a],world?code:data[0x73c10+key],a[79],i);
   if(!world){fought.add(map);encounters++;}
  }
 }
 check(counters.every((k,j)=>b[k]===m[ram[j]]),'RNG after '+i);
}
check(odin===(passage===34),'Exactly one F7 battle in the Odin itinerary');
check(!indoors&&edges===(stairs?1+stairs.length:4)&&[x,y].join()===end.join()&&encounters&&battles===q.entries.length&&
 returns.length===battles&&returns.every(s=>[2,64].includes(s.result)),'Return to ship');
if(depths)for(const {map}of depths)if(data[0x73e10+256+map])check(fought.has(map),'Natural encounter on '+map);
const captures=q.storyShots.filter(s=>s.flight?.submitted);
let pixels=0;
for(const w of [3,4]){
 const storyShots=captures.filter(s=>field(s.label)[23]===w);
 pixels+=await auditLandings(data,pages[w],{home,storyShots});
}
const pictures=depths?6+depths.length+(depths.length-stairs.length)+
 (keyFixture?2:Number(target===122)):9+Number(target===133);
check(captures.length===pictures&&pixels===captures.length*160*144,'All approach, room and return LCD captures');
console.log({target,edges,rolls,encounters,pixels});

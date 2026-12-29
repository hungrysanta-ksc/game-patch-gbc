// Resume directly from the Invincible at the end of the verified Une itinerary.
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
const saved=prior.storyShots.find(s=>s.label==='flight'),joined=unpack(saved.state),origin=unpack(saved.field);
const position=saved.origin.map((o,i)=>(o+origin[i]+7)&255);
check(prior.done&&prior.boots===1&&saved.world&&origin[23]===3&&origin[79]===7&&
 position.join()==='251,65'&&!joined[11]&&(joined[40]&16)&&(joined[43]&128),'Supply a completed Une itinerary');
const shoreFile=process.argv.find(v=>v.startsWith('--shore='))?.slice(8);
const parent=shoreFile?await read(shoreFile):null;
const shore=parent?.storyShots.find(s=>s.label==='ridge');
let supplied=sourceSeal(data,joined,[3,7,...position.map(v=>v-7)]);
check(sourceValid(data,supplied,2)&&supplied.subarray(256).equals(joined.subarray(256)),'AE5C carried party');
// Optional second boot for an independent natural encounter. Provenance
// is the labelled --events-only diagnostic, after its Falgabard victory.
if(shoreFile){
 const q=await read(shoreFile.replace(/result\.json$/,'boot.json')),a=unpack(shore.field);
 check(parent.done&&parent.boots===1&&parent.romSha256===romSha256&&q.tozus.dark&&q.divisionWalkOnly&&
  parent.storyShots[0].state===supplied.toString('hex')&&shore.world&&a[79]===0&&a[23]===3&&
  shore.origin.map((o,i)=>(o+a[i]+7)&255).join()==='211,95','Supply this ROM’s --events-only disembarkation');
 const live=unpack(shore.state);
 supplied=sourceSeal(data,live,[3,0,204,88]);
 check(sourceValid(data,supplied,2)&&supplied.subarray(256).equals(live.subarray(256)),'AE5C shore party');
}
const {groups:g}=makeMapAssets(data,{verify:false}),w=worldRegion(data,supplied);
// B66F tests the third tile. A gate on the way would interrupt the jump.
const dirs=[['U',0,-1],['D',0,1],['R',1,0],['L',-1,0]];
const mask=(x,y)=>w.collision[w.cells[(x&255)+(y&255)*256]*2];
function fly(from,[tx,ty]){
 const queue=[[...from,'']],seen=new Set();
 for(const [x,y,path]of queue){
  if(x===tx&&y===ty)return path;
  const key=x+256*y;
  if(seen.has(key))continue;
  seen.add(key);
  for(const [d,dx,dy]of dirs){
   const u=(x+dx)&255,v=(y+dy)&255;
   if(!(mask(u,v)&16))queue.push([u,v,path+d]);
   else if(!(mask(u,v)&160)&&(mask(u+dx,v+dy)&144)!==144&&!(mask(x+3*dx,y+3*dy)&(128|48)))
    queue.push([(x+3*dx)&255,(y+3*dy)&255,path+d.toLowerCase()]);
  }
 }
 throw Error('Unreachable ridge '+[tx,ty]);
}
const pathfinder=stateCpu(data);
function room(id){
 const index=id+256,p=g.properties[index];
 return id===255?{layout:w.cells,col:w.collision,span:256}: {layout:g.layout[g.selection[index][0]],col:g.collision[p[0]>>5],span:32,spawn:[p[0]&31,p[1]&31]};
}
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
   if(mask&128)continue;
   if(world){
    if(!(mask&w.travel[0][0]))queue.push([u,v,0,path+d]);
   }else{
    pathfinder.m[0xa5]=z;pathfinder.a=pathfinder.m[0x44]=mask;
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
function cruise(name,start,finish){
 const p=fly(start,finish),[x,y]=finish;
 check(p!==p.toUpperCase(),'Expect blocked ridges');
 legs.push({name,map:255,path:p,x,y});
}
leg('summon',180,null,12,15);
leg('vault',180,[12,15],13,15);
leg('depart',180,[13,15],22,11);
cruise('pass',position,[35,107]);
leg('village',255,[35,107],35,108,true);
leg('pool',49,null,15,23,true);
leg('revive',52,null,3,6);
leg('revived',52,[3,6],3,11,true);
leg('falls',49,[15,23],23,10,true);
leg('shinobi',51,null,27,6);
leg('kiku',51,[27,6],21,12,true);
leg('outside',49,[23,10],13,31,true);
leg('ship',255,[35,108],35,107);
leg('restart',180,null,22,11);
cruise('ridge',[35,107],[211,95]);
leg('cave',255,[211,95],212,94,true);
leg('coffer',137,null,15,14);
leg('kotetsu',137,[15,14],27,25);
let start=[27,25];
for(const [map,x,y]of [[137,27,28],[139,9,31],[138,0,16],[140,3,18],[142,26,7],[143,13,30],[144,0,31],[145,31,23],[146,27,3]]){
 leg('leave-'+map,map,start,x,y,true);
 start=null;
}
leg('fang',147,null,3,20);
// The bounded natural route keeps the same party, map inputs and combat.
const entranceOnly=process.argv.includes('--entrance');
if(entranceOnly)legs.length=1+legs.findIndex(l=>l.name==='kotetsu');
// Stop on the first exposed flight corridor. Trigger 94 at 191,98 still
// enables live aerial encounters. No artificial battle or alternate seed.
const airOnly=process.argv.includes('--patrol');
if(airOnly){
 legs.length=1+legs.findIndex(l=>l.name==='ridge');
 const section=legs.at(-1),path=fly([35,107],[208,107]);
 check(section.path.startsWith(path),'Common flight path');
 Object.assign(section,{name:'patrol',x:208,y:107,path});
}
if(shoreFile){
 legs.splice(0,legs.findIndex(l=>l.name==='cave'));
 legs.length=2;
}
const battery=Buffer.alloc(32768,255);supplied.copy(battery,1024);
const eventsOnly=process.argv.includes('--events-only');
check(Number(eventsOnly)+Number(entranceOnly)+Number(airOnly)+Number(!!shoreFile)<=1,'Use one audit mode');
const out=dir+(eventsOnly?'/dark-events-':entranceOnly?'/dark-entrance-':airOnly?'/dark-patrol-':shoreFile?'/shore232-':'/dark-')+romSha256.slice(0,12),output=out+'/result.json',config=out+'/boot.json';
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/dark-');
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
const spec={...(eventsOnly?{divisionWalkOnly:true}:{}),tozus:{dark:legs,...(shoreFile?{shore:true}:{}),mage:3,aria:true,supplies:true},paired:true,worldBoot:2,journey:'surface',towerBattles:true,wait:0,dll,home,rom,symbols,romSha256,
 dllSha256:hash(await fs.readFile(dll)),runnerSha256:hash(await fs.readFile(runner+'/VerifyDungeon.dll')),auditPath,audit,output};
if(!reuse){
 await fs.writeFile(config,JSON.stringify(spec));
 try{await run(local.dotnet,[runner+'/VerifyDungeon.dll',config],{cwd:ROOT,env,timeout:4*60*60*1000,maxBuffer:8e6});}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
}
check(JSON.stringify(await read(config))===JSON.stringify(spec),'Verification configuration');
const q=await read(output),shot=label=>q.storyShots.find(s=>s.label===label);
// The paired cartridge selects SRAM slot 2 with Select held at boot.
// On foot F72C rotates only the displayed living member, never the party.
const boot=Buffer.from(supplied);
if(shoreFile){
 for(let i=0;i<4;i++){
  boot[14]=(boot[14]+64)&255;
  if(!(boot[258+boot[14]]&192))break;
 }
}
check(q.done&&q.romSha256===romSha256&&q.boots===1&&q.stack.untouched&&q.home===home&&shot('air').state===boot.toString('hex'),'Probe boot');
const sound=await auditJourneyAudio(data,dir,q,await fs.readFile(output+'.audit.log','utf8'));
const summary={frames:q.frames,stack:q.stack.untouched,requests:sound.requests.length,
 sfx:sound.requests.filter(r=>r.op===7).length,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs};
console.log({...summary,steps:q.commands.length,formations:q.entries.map(e=>e.formation)});
const field=name=>unpack(shot(name).field),party=name=>unpack(shot(name).state);



const positionOf=name=>{
 const s=shot(name),f=field(name);
 return s.world?s.origin.map((o,i)=>(o+f[i]+7)&255):[(f[0]+7)&63,(f[1]+7)&63];
};
const count=(name,id)=>{
 const s=party(name);
 return s.subarray(192,224).reduce((v,n,i)=>v+(n===id?s[224+i]:0),0);
};
if(!shoreFile){
 const before=party('storage'),expected=Buffer.from(before);
 const slot=before.subarray(192,224).indexOf(167);
 check(count('air',153)===1&&!count('summon',153)&&slot>=0&&before[224+slot]>0,'Cabin storage inventory');
 // B4AE moves a complete stack to $6300+item. Verify all other bytes,
 // then require B504 to restore the exact inventory and storage array.
 expected[768+167]+=before[224+slot];
 expected[192+slot]=expected[224+slot]=0;
 check(party('deposit').equals(expected)&&party('withdraw-list').equals(expected)&&
  party('withdraw').equals(before)&&party('vault').equals(before),'B4AE/B504 storage round trip');
}
// C21E reuses A8 both at the end of a lift and on return from
// battle. An encounter on the landing tile interrupts the descent.
// Separate those two calls and validate the observed request order.
const [,,,flightSong,engine]=w.travel[7];
let command=0;
for(const {name,path}of legs){
 const length=[...path].reduce((n,k)=>n+(k===k.toUpperCase()?1:3),0);
 if(['pass','ridge','patrol'].includes(name)){
  const start=name==='pass'?'depart':'restart',end=name==='patrol'?name:name+'-flight';
  check(field(end)[79]===7,'Airborne '+end);
  if(name==='patrol')check(positionOf(name).join()==='208,107'&&(party(name)[47]&1),'Live air patrol');
  else check(field(name+'-cabin')[24]===180&&field(name)[79]===0,'Disembark '+name);
  const requests=sound.requests.slice(shot(start).serial,shot(end).serial);
  const expected=[],actual=[];
  let step=command,battle=false;
  for(const key of path){
   const jump=key===key.toLowerCase();
   if(jump)expected.push('lift');
   step+=jump?3:1;
   if(unpack(q.commands[step-1].after)[10]===32)expected.push('battle','resume');
   else if(jump)expected.push('land');
  }
  for(const [i,{op,arg}]of requests.entries()){
   if(op===2&&arg===32){
    check(!battle&&requests[i+1]?.op===7&&requests[i+1].arg===0,'Invincible cannon '+i);
    battle=true;actual.push('battle');
   }else if(op===2&&arg===flightSong){
    check(battle&&requests[i-1]?.op===2&&requests[i-1].arg===7,'Air victory '+i);
   }else if(op===7&&arg===(engine&127)&&requests[i-1]?.op===2&&requests[i-1].arg===flightSong){
    battle=false;actual.push('resume');
   }else if(!battle&&op===7&&(arg===44||arg===40))actual.push(arg===44?'lift':'land');
  }
  check(!battle&&expected.join()===actual.join(),'Air audio '+name+' '+actual.join());
 }
 command+=length;
}
const cpu=stateCpu(data),m=cpu.m;
const {profiles}=await read(dir+'/encounter-resources.json'),doors=worldDoors(data,true);
let battles=0,rolls=0,steps=0,edges=0,jumps=0;
const returns=q.shots.filter(s=>s.label==='return'),fought=new Set();
function encounter(formation,terrain,vehicle,i){
 const e=q.entries[battles],sample=shot('mini-encounter-'+battles),result=returns[battles++];
 const original=encounterEntryOriginal(data,e.formation,e.seed,unpack(e.party),vehicle);
 const profile=profiles.find(p=>p.profile===e.profile);
 check(!e.boss&&e.formation===formation&&(terrain===undefined||e.terrain===terrain)&&
  e.type===original.type&&e.counts===Buffer.from(original.counts).toString('hex')&&
  profile?.key.join()===[e.formation,...original.counts,Number(original.type===0x88)].join()&&
  e.monsters===Buffer.from([...original.types,...original.ids]).toString('hex'),'A02A '+i);
 const active=unpack(sample.flight.records),state=unpack(e.party);
 check(sample.state===e.party&&active.length===256&&[0,64,128,192].every(k=>
  active.subarray(k+3,k+7).equals(state.subarray(k+268,k+272))),'AA00 HP '+i);
 check(result.formation===formation&&result.result===64,'Victory '+i);
 return result;
}
cpu.banks=[46,61,62,63];m.set(supplied,0x6000);m[0x78]=3;

let pendingToggle=false;
for(const [index,{name,map,path,x:targetX,y:targetY}]of legs.entries()){
 const from=legs[index-1]?.name??(shoreFile?'air':'cabin'),world=map===255;
 const {layout,col,span}=room(map);
 let [x,y]=positionOf(from);
 for(const [j,move]of [...path].entries()){
  const d=move.toUpperCase(),jump=d!==move,[,dx,dy]=dirs.find(t=>t[0]===d);
  if(jump){
   jumps++;
   check(world&&(mask(x+dx,y+dy)&16)&&!(mask(x+dx*3,y+dy*3)&48),'B66F lift '+name+' '+j);
  }
  const previousSlot=unpack(q.commands[steps].before)[76];
  for(let h=0;h<(jump?3:1);h++){
   const step=q.commands[steps++],a=unpack(step.before),b=unpack(step.after);
   const vehicle=a[79],flying=world&&vehicle===7,where=name+' '+steps;
   check(a[23]===3&&a[24]===map&&b[4]===({U:8,D:4,L:2,R:1})[d]&&
    step.speed===(flying&&!jump?2:1)&&a[25]===(eventsOnly&&battles>0?0:world?w.travel[vehicle][5]:data[0x73e10+256+map]),'Movement '+where);
   // C21E clears the lift on an encounter at the third tile, before
   // the debugger can read the pose. The OAM and BC68 checks still apply.
   const interrupted=jump&&h===2&&b[10]===32&&step.jump===0;
   check(jump?(interrupted||step.jump===0x90)&&unpack(step.oam).length===160:
    step.jump===undefined&&step.oam===undefined,'Jump step '+where);
   m[0x42]=vehicle;m[0x48]=map;m[0x27]=x-7;m[0x28]=y-7;
   m[0x6c]=m[0xab]=0;m[0xf8]=a[25];
   if(h===0){m[0xf5]=a[14];m[0xf6]=a[15];m[0xf7]=previousSlot;m[0x6a]=a[77];}
   x=(x+dx)&255;y=(y+dy)&255;
   const n=layout[y*span+x],flags=col[2*n],code=col[2*n+1];
   if(!world)check(b[11]===x&&b[12]===y,'Room target '+where);
   if((flags&128)&&!flying){
    const to=field(name)[24];
    check(j===path.length-1,'Unexpected door '+where);
    if(world)check(b[10]===128&&b[9]===code&&w.gates[code]===to,'C1D9 '+where);
    else check(!code?b[10]===64:b[10]===128&&doors.some(r=>r.join()===[3,map,x,y,to].join()),'E2AF/E2BC '+where);
    edges++;
    continue;
   }
   if(world){
    m[0x44]=flags;
    check(jump||!(flags&w.travel[vehicle][0]),'World collision '+where);
   }else{
    m[0xa5]=a[6];cpu.a=m[0x44]=flags;cpu.call(0xe3b4);
    check(!(cpu.p&1)&&m[0xa5]===b[6],'E3B4 '+where);
   }
   // C72C dispatches the aerial-encounter toggle via D219. Its
   // final event tick still owns the first adjacent collision.
   const active=pendingToggle;
   pendingToggle=world&&code===148&&!!(flags&128);
   if(pendingToggle)m[0x602f]^=1;
   if(!active&&(flags&64)&&(!flying||(m[0x602f]&1))){
    // BC68 loads the vehicle rate from bank 46, not $F8. In the
    // zero-rate diagnostic execute its C711 draw and compare with
    // the injected rate. No slot is drawn on this path.
    if(world&&eventsOnly&&battles){
     cpu.call(0xc711);
     check(a[25]===0&&cpu.a>=a[25],'Isolated C711 draw '+where);
    }else cpu.call(world?0xbc68:0xbdb9);
    rolls++;
   }
   // During continuous C21E jumps the debugger may observe the
   // next collision on the same frame as the current step. Compare
   // the three ordered BC68 rolls at the completed landing instead.
   if(jump&&h<2)continue;
   const trigger=world?(m[0xf7]===previousSlot?0:32):m[0xab];
   check(trigger===b[10]&&m[0xf5]===b[14]&&m[0xf6]===b[15]&&
    m[0xf7]===b[76]&&m[0x6a]===b[77],'BC68/BDB9 '+where);
   if(trigger===32){
    encounter(256+m[0x6a],world?code:data[0x73c10+256+map],vehicle,steps);
    fought.add(map);
   }
  }
 }
 check(x===targetX&&y===targetY,'Destination '+name);
 if(name==='pass'||name==='ridge')check(positionOf(name).join()===[x,y].join(),'Landing '+name);
 const id={kotetsu:11,shinobi:164,fang:165}[name];
 if(id){
  const ops=decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
  const f7=ops.findIndex(c=>c.op===247),site={fieldWorld:3};
  let before=party(name+'-arrival');
  if(f7>=0){
   const e=q.entries[battles],victory=encounter(256+ops[f7].operand,undefined,0,name);
   check(scriptState(data,site,before,ops.slice(0,f7)).equals(unpack(e.party)),'F7 reservation '+name);
   before=unpack(victory.party);
  }
  check(scriptState(data,site,before,ops.slice(f7+1)).equals(party(f7<0?name:name+'-award')),'D219 '+name);
 }
}
check(steps===q.commands.length&&battles===q.entries.length&&returns.length===battles&&(eventsOnly?fought.size===0:fought.size>0),'Every step and fight');
for(const [name,npc,offset]of [['kotetsu',52,16],['fang',150,0]]){
 if(!legs.some(l=>l.name===name))continue;
 const before=shot(name+'-arrival'),after=shot(name);
 check(unpack(before.part1)[offset]===npc&&!unpack(after.part1)[offset]&&
  unpack(before.screen.oam).subarray(16,32).some(Boolean)&&
  !unpack(after.screen.oam).subarray(16,32).some(Boolean),'Removed actor OAM '+name);
}
const captures=q.storyShots.filter(s=>s.flight?.submitted);
const ordered=shoreFile?['air']:['air','cabin'];
for(const {name}of legs){
 if(name==='pass'||name==='ridge')ordered.push(name+'-flight',name+'-cabin');
 ordered.push(name);
}
check(captures.map(s=>s.label).join()===ordered.join(),'Complete landing capture sequence');
const pixels=await auditLandings(data,w,{home,storyShots:captures});
check(pixels===captures.length*160*144,'All landing LCD captures');
console.log({edges,rolls,jumps,fought:[...fought],pixels});

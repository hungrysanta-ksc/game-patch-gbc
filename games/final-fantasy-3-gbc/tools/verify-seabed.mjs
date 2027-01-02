// Resume the airborne party from a completed PR227-style route. Only
// the AE5C position and checksum change. The field and battle engines
// receive ordinary joypad input after boot.
import fs from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ROOT,input,hash,check} from './source.mjs';
import {sourceSeal,sourceValid} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {campaign,worldRegion} from './world-source.mjs';
import {depthsPlan,verifyDepths,auditSeabedSteps} from './verify-seabed-depths.mjs';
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

const {profiles}=await read(dir+'/encounter-resources.json');
const {edges,rolls,encounters}=auditSeabedSteps(data,q,{pages,supplied,target,field,approach,shot,profiles,g,spawn,stairs,end,passage,depths});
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

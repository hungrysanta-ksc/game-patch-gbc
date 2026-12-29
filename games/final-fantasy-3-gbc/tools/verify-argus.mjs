// Continue the post-Hein party in a private cartridge. The only
// transformation is the original AE5C save boundary, before boot.
import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {campaign,worldRegion,pairedPages} from './world-source.mjs';
import {scriptState} from './story-field-audit.mjs';
import {worldBoundary,boundaryFade} from './world-boundary-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {cgbPalette} from './field-source.mjs';
import {convertTiles} from './map-assets.mjs';
import {sourceSeal} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {verifyResidentViews} from './verify-profile-pool.mjs';
import {auditLandings} from './division-route.mjs';

const {local,data}=await input(),dir=ROOT+'/build/scene-paired',runner=ROOT+'/build/argus-runner';
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const previous=await read(process.argv[2]),landing=previous.storyShots.find(t=>t.label==='released');
check(previous.done&&landing?.world,'Pass the completed Hein result.json as the first argument');
const field=Buffer.from(landing.field,'hex'),party=Buffer.from(landing.state,'hex');
const x=(landing.origin[0]+field[0])&255,y=(landing.origin[1]+field[1])&255;
check(x===34&&y===59&&!field[79]&&!party[11],'Hein checkpoint');
const resume={state:sourceSeal(data,party,[0,0,x,y]),counter:Buffer.from([field[14],field[15],field[76]])};
const {bytes,symbols:all,region,file}=await campaign(data,{write:true,resume});
const heal=!process.argv.includes('--no-cure'),tozus={mage:3,argus:true,heal};
const romSha256=hash(bytes),out=dir+'/argus-route-'+romSha256.slice(0,12)+(heal?'-cure':'')+(process.argv.includes('--poll')?'-fast':'');
const output=out+'/result.json',config=out+'/boot.json',reuse=process.argv.includes('--reuse');
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/mesen-argus-');
const symbols=Object.fromEntries(Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535).map(([k,v])=>[k.slice(1),v]));
const dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local bossFormation=83\nlocal journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
if(!reuse&&!process.argv.includes('--built'))await promisify(execFile)(local.dotnet,['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config'],{env});
const spec={tozus,paired:true,worldBoot:0,journey:'hein',towerBattles:true,wait:0,dll,home,rom:file,symbols,romSha256,
 dllSha256:hash(await fs.readFile(dll)),runnerSha256:hash(await fs.readFile(runner+'/VerifyDungeon.dll')),auditPath,audit,output};
if(!reuse){
 await fs.mkdir(out,{recursive:true});await fs.writeFile(config,JSON.stringify(spec));
 console.log(out,tozus);
 try{await promisify(execFile)(local.dotnet,[runner+'/VerifyDungeon.dll',config],{cwd:ROOT,env,timeout:1200000,maxBuffer:8e6});}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
}
const q=await read(output);
check(JSON.stringify(await read(config))===JSON.stringify(spec)&&q.done&&q.boots===1&&q.stack.untouched>0&&q.romSha256===romSha256&&q.home===home,'Argus boot');
const log=await fs.readFile(output+'.audit.log','utf8');
const sound=await auditJourneyAudio(data,dir,q,log);
const shot=label=>{
 const s=q.storyShots.find(t=>t.label===label);
 check(s,'Missing shot '+label);return s;
};
const state=l=>Buffer.from(shot(l).state,'hex'),f=l=>Buffer.from(shot(l).field,'hex');
const xy=l=>shot(l).origin.map((o,i)=>(o+f(l)[i]+7)&255);
const calls=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(r=>[r.op,r.arg].join('/')).join();
const stock=l=>state(l).subarray(192,224).reduce((n,id,i)=>n+(id===156?state(l)[224+i]:0),0);
const commands=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
const event=(a,b,id)=>check(scriptState(data,{fieldWorld:0},state(a),commands(id)).equals(state(b)),'Original state '+id);
check(state('released').equals(resume.state)&&xy('released').join()==='41,66'&&!stock('released'),'Resume full Hein party');
check(q.entries.length&&f('ship')[79]===3&&f('before-upgrade')[79]===3&&!calls('ship','before-upgrade'),'No early takeoff');
check(['argus','stairs','hall','throne','king','coast','board','canaan','home'].map(l=>f(l)[24]).join()==='78,83,82,81,81,255,255,31,33','Castle and Canaan');
check(Buffer.from(shot('king').part1,'hex')[0]===183&&!(state('king')[35]&128),'Hein restored the king');
event('king','gift',143);
check(stock('gift')===1&&state('repeat').equals(state('gift'))&&calls('king','repeat')==='2/23,4/126','Single gift and song');
if(heal)check(state('coast')[496]<state('repeat')[496]&&state('coast').readUInt16LE(268)>state('repeat').readUInt16LE(268)&&
 [258,322,386,450].every(i=>!(state('flood')[i]&192)&&state('flood').readUInt16LE(i+10)>0),'Menu Cure and four survivors');
check(stock('workshop')===1&&['cancel','offer'].every(l=>state(l).equals(state('workshop'))),'Cancel leaves gear intact');
event('offer','ready',180);
check(!stock('upgrade-text-0')&&!(state('upgrade-text-3')[32]&16)&&(state('ready')[32]&16)&&
 state('after').equals(state('ready'))&&calls('upgrade-text-0','after')==='2/50,4/126,2/23,4/126','E7 before text and F2 after music');
const actor=l=>Buffer.from(shot(l).part1,'hex');
check(actor('workshop')[80]===192&&!actor('mechanic')[80]&&actor('mechanic')[96]===217&&
 actor('mechanic')[99]===13&&actor('ready')[80]===192&&!actor('ready')[96],'ACD1 slot swap, walk and return');
for(const [l,id] of [['gift',752],['repeat',753],['workshop',516],['upgrade-text-0',139],['ready',140],['after',765]])
 check(shot(l).text===id,'Message '+l);
check(['sea','lift','landed','land-blocked','edge','flood'].map(l=>f(l)[79]).join()==='3,4,3,4,4,4'&&
 xy('land-blocked').join()==='84,66'&&calls('sea','lift')==='7/42,2/10,7/38'&&
 calls('lift','landed')==='7/83,2/34,7/4'&&calls('landed','edge')==='7/42,2/10,7/38','Water landing and land refusal');
const [ex,ey]=xy('edge'),ref=worldBoundary(data,{state:state('edge'),world:0,vehicle:4,x:ex,y:ey,direction:1});
check(ref?.world===2&&ref.move&&ref.state.equals(state('flood'))&&xy('flood').join()===[ref.x,ref.y].join()&&
 f('flood')[23]===ref.world&&f('flood')[4]===ref.direction&&shot('flood').revision===shot('edge').revision+1&&
 shot('flood').worldSound===ref.sound&&calls('edge','flood')==='2/'+ref.song+',7/'+(ref.sound&127),'C556 / C859 flooded surface');
const frames=q.crossingFrames.filter(v=>v.lcdc===129);
const changes=v=>v.filter((x,i)=>!i||x!==v[i-1]);
check(changes(frames.map(v=>v.world)).join()==='0,2'&&frames.every(v=>v.transition===192&&v.bank===pairedPages[v.world?3:0]),'Page handoff');
for(const l of ['edge','flood']){
 const w=f(l)[23],observed=frames.filter(v=>v.world===w).map(v=>v.bgPalette.slice(0,64).toLowerCase());
 const expected=boundaryFade(data,state(l),w,!!w).map(p=>cgbPalette([...p]).toString('hex'));
 const starts=observed.flatMap((v,i)=>!i||v!==observed[i-1]?[i]:[]);
 check(changes(observed).join()===changes(expected).join()&&starts.slice(2).every((v,i)=>v-starts[i+1]===4),'D469 fade '+l);
}
const captures=q.storyShots.filter(s=>s.flight?.submitted);
const surface=state('flood');surface[8]=ref.world;
const flooded=worldRegion(data,surface),vram=Buffer.from(shot('flood').screen.vram,'hex');
// D81E modifies exactly four tiles during the transformation. A
// rejected landing and C966 preserve them. D789 restores the ship.
const lastLift=convertTiles(data.subarray(0x174d0,0x17510));
for(const label of ['sea','lift','landed','land-blocked','edge','flood']){
 const party=state(label);party[8]=f(label)[23];
 const expected=Buffer.from(worldRegion(data,party).vehicles);
 if(f(label)[79]===4)lastLift.copy(expected,0x400);
 check(expected.equals(Buffer.from(shot(label).screen.vram,'hex').subarray(8704,11264)),'BDE0/D81E resident vehicles '+label);
}
check(flooded.continent.equals(vram.subarray(8192,8448))&&
 flooded.graphics.equals(Buffer.concat([vram.subarray(4096,6144),vram.subarray(2048,4096)])),'Resident and replaced CHR');
const pixels=await auditLandings(data,region,{home,storyShots:captures.filter(s=>s.label!=='flood')})+
 await auditLandings(data,flooded,{home,storyShots:[shot('flood')]});
check(captures.length===26&&pixels===26*160*144,'Complete picture set');
const link=await readRegion(ROOT,'paired'),residentViews=verifyResidentViews(link);
check(!link.stats.staleSources.length&&link.stats.fixedRomFree>0&&link.stats.fixedWramFree>0,'Cartridge capacity');
console.log({residentViews,frames:q.frames,stack:q.stack.untouched,formations:q.entries.map(e=>e.formation),steps:q.commands.length,
 pixels,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs,requests:sound.requests.length,sfx:sound.requests.filter(t=>t.op===7).length});

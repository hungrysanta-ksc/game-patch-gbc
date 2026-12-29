// Load the party after the two actual door events, preserving its
// completed gate, carried equipment and flags. AE5C sets the location
// outside the tower; no scripted landings are injected during the climb.
import {towerPaths} from './story-field-source.mjs';
import {summitTrace,actorPositions} from './tower-mirror-source.mjs';
import {makeObjectAssets} from './object-assets.mjs';
import {cgbPalette} from './field-source.mjs';
import {screenshotRgb} from './map-pixels.mjs';
import {fieldPixels} from './exploration-pixels.mjs';
import {windowRgb,textPage} from './text-reference.mjs';
import {eventTextHeader} from './battle-victory-source.mjs';
import {addTextAssets} from './korean-text.mjs';
import fs from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ROOT,input,hash,check} from './source.mjs';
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
const {bytes,file:rom,symbols:all}=await campaign(data,{resume}),romSha256=hash(bytes),image=rom.split('/').at(-1);
// Concurrent routes get their own SRAM and captures. Never truncate
// the shared image while another emulator has the same ROM open.
if(!reuse)try{await fs.writeFile(rom,bytes,{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;}
check(hash(await fs.readFile(rom))===romSha256&&!((await readRegion(ROOT,'paired')).stats.staleSources.length),'Use the current paired route');


const isolate=process.argv.includes('--events-only');
const previous=prior.storyShots.at(-1),state=unpack(previous.state);
check(prior.done&&prior.boots===1&&previous.label==='up'&&unpack(previous.field)[24]===188&&
 !(state[160]&16)&&!(state[179]&1)&&![163,157].some(k=>state.subarray(192,224).includes(k)),
 'Supply both completed key uses');
const gate=data[0x4010+442*16+11]&63;
const at=[data[0x890+gate],data[0x8d0+gate]];
const supplied=sourceSeal(data,state,[3,0,...at.map(v=>v-7)]);
check(sourceValid(data,supplied,2)&&state.subarray(32).equals(supplied.subarray(32)),'Carried state');
const battery=Buffer.alloc(32768,255);supplied.copy(battery,1024);

const out=dir+'/summit-'+(isolate?'events-':'')+romSha256.slice(0,12),output=out+'/result.json',config=out+'/boot.json';
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/summit-');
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

const ascent=towerPaths(data).up.map((path,i)=>({map:[187,188,189,193,192,190,191,195,196][i],path}));
const spec={towerMirror:{ascent,isolate,approach:'UUUUUULLUUUURRUU'},
 tozus:{dark:[]},paired:true,worldBoot:2,journey:'surface',towerBattles:true,wait:0,dll,home,rom,symbols,romSha256,
 dllSha256:hash(await fs.readFile(dll)),runnerSha256:hash(await fs.readFile(runner+'/VerifyDungeon.dll')),auditPath,audit,output};
if(!reuse){
 await fs.writeFile(config,JSON.stringify(spec));
 try{await run(local.dotnet,[runner+'/VerifyDungeon.dll',config],{cwd:ROOT,env,timeout:4*60*60*1000,maxBuffer:8e6});}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
}
check(JSON.stringify(await read(config))===JSON.stringify(spec),'Verification configuration');
const q=await read(output),shot=label=>q.storyShots.find(s=>s.label===label);

const boot=Buffer.from(supplied);
for(let n=0;n<4;n++){
 boot[14]=(boot[14]+64)&255;
 if(!(boot[258+boot[14]]&192))break;
}
check(q.done&&q.romSha256===romSha256&&q.boots===1&&q.home===home&&shot('start').state===boot.toString('hex'),'Probe boot');
check(q.stack.untouched>32&&(!q.entries.length||q.stack.guard==='a7'.repeat(16)),'DE00 stack mark and DDF0 battle guard');
const sound=await auditJourneyAudio(data,dir,q,await fs.readFile(output+'.audit.log','utf8'));
const summary={frames:q.frames,stack:q.stack.untouched,requests:sound.requests.length,
 sfx:sound.requests.filter(r=>r.op===7).length,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs};

console.log({...summary,steps:q.commands.length,isolate,home});
const field=name=>unpack(shot(name).field),party=name=>unpack(shot(name).state);

const w=worldRegion(data,supplied),assets=makeMapAssets(data,{verify:false}),{groups:g}=assets;
const atCell=(label,map,x,y)=>{
 const f=field(label),s=shot(label);
 const xy=s.world?s.origin.map((o,i)=>(o+f[i]+7)&255):[(f[0]+7)&63,(f[1]+7)&63];
 check(f[23]===3&&f[24]===map&&xy.join()===[x,y].join(),'Location '+label);
};

atCell('start',255,...at);
atCell('entered',187,15,27);
for(const [i,{map}] of ascent.entries()){
 const next=ascent[i+1]?.map??203,p=g.properties[256+next];
 atCell('above-'+map,next,p[0]&31,p[1]&31);
}
atCell('front',203,9,8);atCell('end',204,7,28);
// Recheck movement with the actual per-room encounter rates. Only
// --events-only clears them on the tower approach in the local probe.
const cpu=stateCpu(data),m=cpu.m,fights=[];
const directions='U'+ascent.map(a=>a.path).join('')+spec.towerMirror.approach;
check(q.commands.length===directions.length,'Tower steps');
let rolls=0;
for(const [i,step] of q.commands.entries()){
 const a=unpack(step.before),b=unpack(step.after),map=a[24],index=256+map;
 check(a[23]===3&&step.speed===1&&b[4]===({U:8,D:4,L:2,R:1})[directions[i]],'Motion '+i);
 if(map===255)continue;
 const x=(b[0]+7)&63,y=(b[1]+7)&63,tile=g.layout[g.selection[index][0]][32*y+x];
 const prop=g.collision[g.properties[index][0]>>5][2*tile];
 check(x===b[11]&&y===b[12]&&tile!==undefined,'Tower tile '+i);
 if(prop&128)continue;
 m[0xa5]=a[6];cpu.a=m[0x44]=prop;cpu.call(0xe3b4);
 check(!(cpu.p&1)&&m[0xa5]===b[6],'E3B4 collision '+i);
 const rate=isolate&&map>=187&&map<=196?0:data[0x73e10+index];
 check(a[25]===rate,'E8AA rate '+map);
 if(!(prop&64))continue;
 m[0x78]=3;m[0x48]=map;m[0xf8]=rate;m[0x6c]=m[0xab]=0;
 m[0xf5]=a[14];m[0xf6]=a[15];m[0xf7]=a[76];m[0x6a]=a[77];cpu.call(0xbdb9);
 check(m[0xf5]===b[14]&&m[0xf6]===b[15]&&m[0xf7]===b[76]&&m[0x6a]===b[77]&&m[0xab]===b[10],'BDB9 '+map);
 if(b[10]===32)fights.push(256+b[77]);
 rolls++;
}
const victories=q.shots.filter(s=>s.label==='return'&&s.result===64);
check(fights.join()===q.entries.map(e=>e.formation).join()&&victories.map(s=>s.formation).join()===fights.join(),'Ascent battles and returns');

const trace=summitTrace(data,g,party('front'));
const transfers=q.shots.filter(s=>s.label.startsWith('summit-room-')).map(s=>+s.label.slice(12));
check(transfers.join()===trace.rooms.join(),'FA/FD target order '+transfers);
const pages=q.storyShots.filter(s=>s.label.startsWith('summit-text-'));
check(pages.filter(s=>s.page===1).map(s=>s.text).join()===trace.pages.map(p=>p.id).join(),'F1 messages');
check(shot('end').pc===trace.pc&&actorPositions(unpack(shot('end').part1)).join()===trace.actors.join(),'Exit PC and actors');
check(party('front').equals(party('end')),'Mirror preserves inventory and player state');
check(sound.requests.slice(-trace.audio.length).map(r=>[r.op,r.arg]).join()===trace.audio.join(),'F8, D1, transition effects and E8CE songs');
const captures=q.storyShots.filter(s=>s.flight?.submitted);
check(captures.length===13&&captures.every(s=>s.flight.guards==='a7'.repeat(64)),'Landing count and field guards');
const pixels=await auditLandings(data,w,{home,storyShots:captures});
check(pixels===captures.length*160*144,'Arrival LCD');

// Compare every OAM byte, 80 field scanlines and the complete Korean
// window. Independently lay out uncompressed words, so a bad dictionary
// code, a cut page or a cross-bank overrun cannot validate itself.
const {groups,text}=await addTextAssets(data,makeObjectAssets(data,assets,{verify:false}),local.dialogue,{verify:false});
const header=await eventTextHeader(local.text,true,data,false);
const raw=Buffer.from(header.match(/event_return_text\[\]=\{([^}]+)\}/)[1].split(',').map(Number));
const files=(await fs.readdir(home+'/Screenshots')).filter(n=>n.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
let group=-1,page=0,offset=0,more=false,words;
for(const s of pages){
 if(s.page===1){
  check(!more,'Incomplete previous F1');
  group++;page=offset=0;
  const [,start,length]=header.match(new RegExp('{'+s.text+',([0-9]+),([0-9]+)}')).map(Number);
  words=raw.subarray(start,start+length);
 }else check(more,'Extra page '+s.label);
 const f=unpack(s.field),expected=trace.pages[group],map=256+f[24];
 check(s.page===++page&&s.text===expected.id&&s.pc===expected.pc&&f[24]===expected.map&&
  s.flight.hidden===expected.hidden&&actorPositions(unpack(s.part1)).join()===expected.actors.join(),'D219 actors and PC '+s.label);
 const party=unpack(s.state),leader=256+party[14],status=party[leader+2];
 const c=stateCpu(data);c.banks=[58,59,62,63];c.m.set(party,0x6000);c.m[0x78]=f[23];c.call(0x9091);
 const paletteBytes=cgbPalette([...c.m.subarray(0x3d0,0x3d8)]);
 const leaderGraphics=groups.npcGraphics[status&32?22:status&8?23:party[leader]&63];
 // F1 holds the last mode-3 submission throughout the dialogue.
 f[19]=3;f[73]=s.oamClock;
 const picture=fieldPixels(data,{groups,world:null,leaderGraphics},{exploration:{map,paletteBytes}},
  {...s,...s.screen,hideLeader:expected.hidden,field:f.toString('hex')});
 const lcd=screenshotRgb(await fs.readFile(home+'/Screenshots/'+files[s.shot]));
 const window=textPage(words,offset);
 offset=window.offset;more=window.more;
 check(windowRgb(picture,window,text.glyphs).equals(lcd),'F1 scene '+s.label);
}
check(!more,'Final F1 incomplete');
console.log({rolls,fights,pixels,dialogPixels:pages.length*160*144,transfers,pages:pages.length,mirrorRequests:trace.audio.length});

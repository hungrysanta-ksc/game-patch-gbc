// The cartridge and the selected slot stay the same on all three boots.
// Use an isolated GBC battery, seeded with a verified original flight save.
import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {bindPair,worldSlot,pairedPages,travelTables} from './world-source.mjs';
import {worldBoundary,boundaryFade} from './world-boundary-source.mjs';
import {sourceSeal,sourceValid} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {verifyCrossingPixels} from './world-crossing-pixels.mjs';
import {cgbPalette} from './field-source.mjs';

const [floating,one,surface,three,flight]=process.argv.slice(2);
const {data,local}=await input(),slot=Number(three);
const other=await fs.readFile(floating),primary=await fs.readFile(surface);
const {bytes,symbols:all}=await bindPair(data,other,+one,primary,slot);
const {state,region:r}=worldSlot(data,await fs.readFile(flight),slot);
const neighbor=worldSlot(data,other,+one),world=r.world;
check(neighbor.region.world===0&&[2,3].includes(world)&&slot===3,'Expected actual airborne or Enterprise route');
const flooded=world===2;
check(flooded?r.x===167&&r.y===65&&state[15]===0:r.x===231&&r.y===210&&state[15]===6,'Unexpected position or ride');
const crossing={world,to:flooded?'R'.repeat(120)+'U'.repeat(99)+'R':'R'.repeat(57)+'D'.repeat(13),
 through:'D',back:'D',exit:'L',unsaved:['R','D'],loop:true};
const dir=ROOT+'/build/scene-paired',romSha256=hash(bytes),out=dir+'/crossing-'+world;
const runner=ROOT+'/build/world-crossing-'+world,rom=out+'/ff3-pair-'+romSha256.slice(0,12)+'.gbc';
const reuse=process.argv.includes('--reuse'),symbols=Object.fromEntries(Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535).map(([k,v])=>[k.slice(1),v]));
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
const dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
const run=async args=>{
 try{const x=await promisify(execFile)(local.dotnet,args,{cwd:ROOT,env,maxBuffer:8e6,timeout:900000});console.log(x.stdout);}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
};
await fs.mkdir(out,{recursive:true});
await fs.writeFile(out+'/verified.json',JSON.stringify({verified:false,romSha256}));
const initial=Buffer.alloc(32768,255),at=(slot-1)*1024;
state.copy(initial,at);neighbor.state.copy(initial,(neighbor.slot-1)*1024);
const read=async path=>JSON.parse(await fs.readFile(path));
const home=reuse?(await read(out+'/boot0.json')).home:await fs.mkdtemp(ROOT+'/.local/mesen-boundary-');
const save=home+'/Saves/'+rom.split('/').at(-1).replace('.gbc','.srm');
if(!reuse){
 if(!process.argv.includes('--built'))await run(['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config']);
 await fs.writeFile(rom,bytes);
 await fs.mkdir(home+'/Saves',{recursive:true});await fs.writeFile(save,initial);
}
check((await fs.readFile(rom)).equals(bytes),'Mismatched cartridge');
const dllSha256=hash(await fs.readFile(dll)),runnerSha256=hash(await fs.readFile(runner+'/VerifyDungeon.dll'));
for(let worldBoot=0;worldBoot<3;worldBoot++){
 const config=out+'/boot'+worldBoot+'.json',output=out+'/result'+worldBoot+'.json';
 const spec={worldBoot,paired:true,crossing,journey:'amon',dll,home,rom,symbols,romSha256,dllSha256,runnerSha256,auditPath,audit,output};
 if(!reuse){
  await fs.writeFile(config,JSON.stringify(spec));await run([runner+'/VerifyDungeon.dll',config]);
  await fs.copyFile(save,output+'.srm');
 }
 check(JSON.stringify(await read(config))===JSON.stringify(spec),'Stale boundary input '+worldBoot);
}

// Compare each accepted move with C556/C566/C966 on the live party.
// The current map is $78. $6008 changes only when a save is sealed.
const buf=x=>Buffer.from(x,'hex'),F=q=>buf(q.field);
const xy=q=>q.origin.map((v,i)=>(v+F(q)[i]+7)&255);
const steps=q=>F(q).readUInt16LE(28);
const bank=w=>pairedPages[w?3:0];
const compressed=frames=>frames.filter((v,i)=>!i||v!==frames[i-1]);
const battery=Buffer.from(initial),results=[],passes=[];
for(let pass=0;pass<3;pass++){
 const output=out+'/result'+pass+'.json',actual=await read(output);
 check(actual.done&&actual.boots===1&&actual.romSha256===romSha256&&actual.home===home&&
  !actual.entries.length,'Crossing route interrupted '+pass);
 results.push(actual);
 const {requests,bus,timerSpreadMs}=await auditJourneyAudio(data,dir,actual,await fs.readFile(output+'.audit.log','utf8'));
 const transfers=[],get=label=>actual.storyShots.find(s=>s.label===label);
 const start=get('start'),prior=battery.subarray(at,at+1024);
 check(buf(start.state).equals(prior)&&sourceValid(data,prior,slot)&&F(start)[23]===prior[8]&&
  F(start)[79]===prior[15]&&xy(start).every((v,i)=>v===((prior[9+i]+7)&255)),'Resume full party '+pass);
 for(const q of actual.storyShots){
  const f=F(q);
  check(f[25]===travelTables(data,f[23])[f[79]][5],'BC8C encounter rate '+q.label);
  check(q.world===1&&F(q)[24]===255&&q.worldFirstBank===bank(F(q)[23]),'World page '+q.label);
 }
 const approach=get(pass===2?'loop-approach':'approach');
 check(steps(approach)===(pass?1:crossing.to.length+Number(flooded))&&approach.state===start.state&&
  xy(approach).join()===(pass===1?'1,'+(flooded?95:97):'32,223'),'Unmodified flight '+pass);
 function cross(a,b,direction){
  const [x,y]=xy(a),from=F(a)[23],vehicle=F(a)[79];
  const ref=worldBoundary(data,{state:buf(a.state),world:from,vehicle,x,y,direction});
  check(ref&&ref.world===(from?0:world)&&ref.vehicle===(flooded?4:6)&&ref.move===!from&&
   xy(b).join()===[ref.x,ref.y].join()&&b.revision===a.revision+1&&F(b)[23]===ref.world&&
   F(b)[4]===ref.direction&&F(b)[79]===ref.vehicle&&steps(b)===steps(a)+Number(ref.move)&&
   buf(b.state).equals(ref.state),'C165/C859 party, position or step '+b.label);
  const ops=requests.slice(a.serial,b.serial);
  check(b.worldSound===ref.sound&&ops.length===2&&ops[0].op===2&&ops[0].arg===ref.song&&
   ops[1].op===7&&ops[1].arg===(ref.sound&127),'C93A song and engine sound '+b.label);
  const frames=actual.crossingFrames.filter(q=>q.frame>a.frames&&q.frame<=b.frames&&q.lcdc===129);
  check(compressed(frames.map(q=>q.world)).join()===[from,ref.world].join()&&
   frames.every(q=>q.bank===bank(q.world)&&q.transition===192),'Fade page handoff');
  const spans=[];
  for(const [q,enter] of [[a,false],[b,true]]){
   const w=F(q)[23],observed=frames.filter(k=>k.world===w).map(k=>k.bgPalette.slice(0,64).toLowerCase());
   const expected=boundaryFade(data,buf(q.state),w,enter).map(p=>cgbPalette([...p]).toString('hex'));
   check(compressed(observed).join()===compressed(expected).join(),'D469 colour order '+w+' '+enter);
   // Boundary frames include the LCD and OAM handoff. Interior steps
   // must keep the original four VBlank periods without a skipped shade.
   const changes=observed.flatMap((v,i)=>!i||v!==observed[i-1]?[i]:[]);
   check(changes.slice(2).every((k,i)=>k-changes[i+1]===4),'D469 hold '+w+' '+enter);
   spans.push(observed.length);
  }
  transfers.push({from,to:ref.world,x:ref.x,y:ref.y,vehicle,step:ref.move,frames:b.frames-a.frames,spans});
  return ref;
 }
 if(pass<2){
  const arrival=get('arrival'),ref=cross(approach,arrival,pass?2:4),snapshot=buf(arrival.state);
  snapshot[20]=snapshot[20]>=99?1:snapshot[20]+1;
  const sealed=sourceSeal(data,snapshot,[ref.world,ref.vehicle,(ref.x-7)&255,(ref.y-7)&255]);
  check(sourceValid(data,sealed,slot)&&buf(get('saved').state).equals(sealed)&&buf(get('unsaved').state).equals(sealed)&&
   xy(get('unsaved')).join()!==xy(arrival).join(),'AE5C/AE97 or unsaved step '+pass);
  prior.copy(battery,at+4096);sealed.copy(battery,at);
 }else{
  const middle=get('loop-floating');
  cross(approach,middle,4);
  cross(middle,get('loop-surface'),2);
 }
 check((await fs.readFile(output+'.srm')).equals(battery),'Unexpected SRAM changes '+pass);
 passes.push({pass,frames:actual.frames,transfers,apuWrites:bus[6],effects:requests.filter(q=>q.op===7).length,
  timerSpreadMs,stackMargin:actual.stack.untouched});
}
const screens=await verifyCrossingPixels(data,out,results);
const report={verified:true,romSha256,world,slot,screens,pixels:screens*160*144,passes};
await fs.writeFile(out+'/verified.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report));

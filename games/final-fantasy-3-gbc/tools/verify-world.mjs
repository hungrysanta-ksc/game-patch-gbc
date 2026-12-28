import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {auditFlee} from './battle-menu-motion.mjs';
import {input,ROOT,hash,check} from './source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {cannonReference,cannonResources} from './battle-opening-source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {journeyCatalog,pairedCatalog,crystalRooms,eurekaMaps} from './encounter-catalog.mjs';
import {labyrinthPaths,towerPaths} from './story-field-source.mjs';
import {bindPair,bindWorld,fireWarpAssets} from './world-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {rewardTables,victoryReference} from './battle-victory-source.mjs';
import {sourceSeal,sourceValid,stateCpu,segment} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {effectsAssets} from './battle-effects-assets.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {makeObjectAssets} from './object-assets.mjs';
import {fieldOam,fieldPixels} from './exploration-pixels.mjs';
import {reinforcementAssets} from './reinforcement-source.mjs';
import {originalTreasure} from './treasure-source.mjs';
import {deathOwnership} from './battle-death-resources.mjs';
import {residentColor} from './battle-resident-bg.mjs';
import {screenshotRgb} from './map-pixels.mjs';
import {sourceFieldCast,sourceEquip,sourceMedicine,sourceJobChange,sourceMenuClear,sourceUnequip} from './field-jobs-source.mjs';
const single=process.argv.includes('--job-single'),limits=process.argv.includes('--job-limits');
const injured=process.argv.includes('--kit-injured'),kit=injured||process.argv.includes('--kit');
const spells=process.argv.includes("--spells");
const jobs=spells||kit||single||limits||process.argv.includes('--jobs');
check(!(limits&&single),'Choose one job test');
const pairIndex=process.argv.indexOf('--paired'),paired=pairIndex!==-1;
if(paired){
 const flags=process.argv.slice(4);flags.splice(pairIndex-4,3);
 const valid=['--battle','--flee','--tower-replace-upper','--tower-replace-lower'];
 check(pairIndex>=4&&flags.filter(v=>valid.includes(v)).length===1&&flags.every(v=>valid.includes(v)||['--built','--reuse'].includes(v)||/^--wait=\d+$/.test(v)),
  'Use --paired <second NES battery> <second slot> and one battle, escape or replacement route');
}
const {data,local}=await input();
const batteryInput=await fs.readFile(process.argv[2]),probes=process.argv.includes('--vehicles');
const growth=process.argv.includes('--fire-growth'),fireLoss=process.argv.includes('--fire-loss');
check([growth,fireLoss,process.argv.includes('--fire')].filter(Boolean).length<=1,'Choose one fire room route');
let replacementSlot;
const replace=process.argv.includes('--tower-replace-upper')?0:process.argv.includes('--tower-replace-lower')?1:undefined;
// Button routes through both pairs of entrances. Start on the 232
// landing and return by the same door, with the original RNG running.
const branchOption=process.argv.find(s=>s.startsWith('--eureka-branch='));
const branch=branchOption?Number(branchOption.split('=')[1]):0;
check(!branchOption||[233,234,235,236].includes(branch),'Eureka branch 233..236');
const opposite={L:'R',R:'L',U:'D',D:'U'};
const reverse=s=>[...s].reverse().map(d=>opposite[d]).join('');
const downSteps=n=>'D'.repeat(n),leftSteps=n=>'L'.repeat(n),rightSteps=n=>'R'.repeat(n);
// Each path ends at a reachable turnaround, then reverses. Side rooms
// need one extra downward step from the landing to their type-zero exit.
const branchRoute={
 233:[downSteps(12)+'LLLDDLDLLLU','URULR','D',9,16,3,4,4,2,332],
 234:[downSteps(12)+'RRRDDRDRRRU','ULRRLR','D',23,16,17,4,18,3,334],
 // E3B4 keeps the chest approach on level 1. Walk it twice in
 // each direction to exercise natural encounters in this short passage.
 235:[downSteps(21)+leftSteps(7)+downSteps(8),downSteps(11)+'U'.repeat(10)+downSteps(10),'',9,31,9,2,9,13,333],
 236:[downSteps(12)+'RRRDDRDRRRRRRURUUU'+rightSteps(4)+downSteps(14)+leftSteps(8)+downSteps(4),
      downSteps(11)+'RRDDR'+downSteps(12)+leftSteps(6)+'UU'+leftSteps(5)+'DDD'+leftSteps(8)+'DD','',23,31,23,2,7,30,335]
}[branch];
const [approach,explore,exitStep,doorX,doorY,spawnX,spawnY,turnX,turnY,required]=branchRoute??[];
const trap=process.argv.includes('--eureka-chest');
check(!branch||(!trap&&!process.argv.includes('--eureka-stairs')),'Choose one Eureka path');
const eurekaWalk=branch||trap||process.argv.includes('--eureka-stairs')?{
 trap,branch,explore,leave:branch?reverse(explore)+exitStep:undefined,down:'D'.repeat(24),up:'U'.repeat(24),
 lower:branch?approach:trap?'D'.repeat(17)+'L'.repeat(13):'D'.repeat(21)+'L'.repeat(7)+'D'.repeat(7),
 back:branch?reverse(approach):trap?'R'.repeat(13)+'U'.repeat(17):'U'.repeat(7)+'R'.repeat(7)+'U'.repeat(21)
}:undefined;
const denied=process.argv.includes('--eureka-denied'),eureka=!!eurekaWalk||denied||process.argv.includes('--eureka'),towerGuard=process.argv.includes('--tower-guard'),towerSummon=process.argv.includes('--tower-battles'),towerBattles=towerGuard||towerSummon,towerCalls=replace!==undefined||process.argv.includes('--tower-calls'),climb=towerCalls||towerBattles||process.argv.includes('--climb'),tower=eureka||climb||process.argv.includes('--tower');
const {up,out:towerReturn}=tower?towerPaths(data):{up:[]},towerPath=up[0];
const ascent=climb?up.slice(1).map((path,i)=>({map:[188,189,193,192,190,191,195,196][i],path})):undefined;
check(!(denied&&eurekaWalk),'Separate gate rejection and descent');
check(!climb||!eureka,'Choose one mirror route');
const northKit=process.argv.includes('--north-kit');
const northJobs=northKit||process.argv.includes('--north-jobs'),northGate=northJobs||process.argv.includes('--north-chests');
const chests=northGate||process.argv.includes('--labyrinth-chests'),labyrinth=chests||process.argv.includes('--labyrinth');
if(chests||tower){
 // Only chest probes restore the two unopened bits. The tower route
 // keeps the original party, inventory, switches and encounter RNG.
 const slot=Number(process.argv[3]),source=batteryInput.subarray(slot*1024,(slot+1)*1024);
 // On the paired cartridge, use a separate diagnostic battery for the
 // north-exit shortcut. Bind both ROM pages from the untouched originals.
 const s=paired?(replacementSlot=Buffer.from(source)):source;
 check(slot===3&&sourceValid(data,s,slot)&&s[8]===3,'Northern routes require surface slot 3');
 if(!tower)s[109]|=6;
 // Separate negative probe only. Preserve the same key and visible gate.
 if(denied)s[33]&=~8;
 // A short, independent return-trip test begins at the original north
 // exit. The long route keeps the actual southern save coordinates.
 const exit=data[0x4010+442*16+11]&63;
 sourceSeal(data,s,tower||northGate?[3,0,data[0x890+exit]-7,data[0x8d0+exit]-7]:[s[8],s[11],s[9],s[10]]).copy(s);
}
const flee=process.argv.includes('--flee'),fire=growth||fireLoss||process.argv.includes('--fire'),maze=labyrinth||process.argv.includes('--maze');
const passage=process.argv.includes('--passage'),deep=fire||maze||passage||process.argv.includes('--deep'),titan=process.argv.includes('--titan'),earth=titan||process.argv.includes('--earth');
if(growth){
 // Isolated victory/warp coverage for the low-level cave slot. Feed the
 // original BB49 routine defeat credits for one local formation at a time.
 // No changes to the input battery on disk, event switches or live RNG.
 const s=batteryInput.subarray(1024,2048);
 check(Number(process.argv[3])===1&&sourceValid(data,s,1)&&s[8]===0&&s[257]===13,'Growth probe expects the cave save');
 const {ids,counts}=encounterEntryOriginal(data,37,s[16],s);
 const rng=Buffer.concat([physicalRng(data),s.subarray(16,19)]);
 const records=Buffer.alloc(256),uses=Buffer.alloc(16);
 let rounds=0;
 while(s[257]<20){
  check(++rounds<=220,'Growth probe level limit');
  const result=victoryReference(data,{state:s,records,ids,counts,uses,rng});
  result.state.copy(s);rng.set(result.counter,256);
 }
 const cpu=stateCpu(data);cpu.banks=[58,59,62,63];cpu.m.set(s,0x6000);
 for(const pc of [0xb881,0xb862])cpu.call(pc);
 sourceSeal(data,Buffer.from(cpu.m.subarray(0x6000,0x6400)),[s[8],s[11],s[9],s[10]]).copy(s);
 console.log('Diagnostic formation 37 reward repetitions',rounds);
}
if(titan){
 // The progressed slot already cleared the room. Rewind only the two
 // progress bits and the four guardians' shared visibility on a private
 // in-memory copy. Never rewrite the input file or alter combat RNG.
 const slot=Number(process.argv[3]),s=Buffer.from(batteryInput.subarray(slot*1024,(slot+1)*1024));
 check(slot===3&&s[8]===3&&sourceValid(data,s,slot),'Use a verified surface save for the pre-event probe');
 s[39]&=~4;s[33]&=~8;s[179]|=2;
 sourceSeal(data,s,[s[8],s[11],s[9],s[10]]).copy(batteryInput,slot*1024);
}
if(single){
 // A non-progressive crystal mask is only possible with edited data.
 const s=batteryInput.subarray(3072,4096);
 check(Number(process.argv[3])===3&&sourceValid(data,s,3)&&s[8]===3,'Single job needs the surface slot');
 s[33]=(s[33]&224)|2;
 sourceSeal(data,s,[3,s[15],s[9],s[10]]).copy(s);
}
if(spells){
 // Diagnostic party in an isolated, re-sealed copy. Keep the actual
 // region, vehicle, entrance, event flags and encounter counters.
 const slot=Number(process.argv[3]),s=batteryInput.subarray(slot*1024,(slot+1)*1024);
 check(sourceValid(data,s,slot)&&[0,3].includes(s[8]),'Valid magic probe slot');
 s[256]=20;s[258]=0;s.fill(0,519,527);
 s[519]=32;s[521]=16;s[524]=4;
 for(let i=0;i<8;i++)s[304+2*i]=s[305+2*i]=10;
 s[192]=s[8]?252:176;s[224]=2;
 if(s[8]){
  check(s[196]===176&&s[204]===164,'Surface item positions');
  for(let i=0;i<4;i++)s.writeUInt16LE(10+i,268+64*i);
  s[322]=0;s[386]=64;s[450]=128;s.writeUInt16LE(0,460);
 }
 sourceSeal(data,s,[s[8],s[15],s[9],s[10]]).copy(s);
}
if(kit){
 const s=batteryInput.subarray(3072,4096);
 check(Number(process.argv[3])===3&&sourceValid(data,s,3)&&s[8]===3,'Equipment probe needs surface slot 3');
 if(injured){
  s.writeUInt16LE(173,268);
  s[322]=130;s.writeUInt16LE(0,332);
  sourceSeal(data,s,[3,s[15],s[9],s[10]]).copy(s);
 }
}
if(limits){
 // Explicit stress copy, never a change to the player's file. Force all
 // unlocks and zero CP. Try dead, petrified and transformed party members.
 const s=batteryInput.subarray(3072,4096);
 check(Number(process.argv[3])===3&&sourceValid(data,s,3)&&s[8]===3,'Job limits need the surface slot');
 sourceUnequip(data,s,3).state.copy(s);s[33]|=31;s[27]=0;
 for(const [i,status] of [128,64,32,8].entries())s[258+i*64]=status;
 s.writeUInt16LE(0,268);
 sourceSeal(data,s,[3,s[15],s[9],s[10]]).copy(s);
}
const firstSlot=Number(process.argv[3]);
async function pairImage(){
 const other=await fs.readFile(process.argv[pairIndex+1]),secondSlot=Number(process.argv[pairIndex+2]);
 const a=await bindPair(data,batteryInput,firstSlot,other,secondSlot,{write:false});
 const b=await bindPair(data,other,secondSlot,batteryInput,firstSlot,{write:false});
 check(a.region.world!==b.region.world&&a.slot!==b.slot&&a.bytes.equals(b.bytes),
  'Both boot orders must use one identical cartridge and independent save slots');
 return {...a,neighbor:{slot:b.slot,state:b.state}};
}
const {file:baseFile,bytes,state,counter,region:r,slot,neighbor,symbols:all}=paired?await pairImage():await bindWorld(data,batteryInput,firstSlot,{write:false});
const symbols=Object.fromEntries(Object.entries(all).filter(([k])=>k.startsWith('_')).map(([k,v])=>[k.slice(1),v]));
// Even when formations and terrain are already linked, the banked
// A-button/step dispatcher must admit every new room's full property ID.
const sourceCatalog=paired?pairedCatalog(data):journeyCatalog(data,true,r.world);
const regions=sourceCatalog.maps.map(e=>e.map+(e.world?256:0));
regions.push(...(paired?[...crystalRooms,148]:[crystalRooms[+!!r.world]]));
const mapTable=Buffer.alloc(regions.length*2);
regions.forEach((id,i)=>mapTable.writeUInt16LE(id,i*2));
const dispatchBank=symbols.ff3_encounter_map>>>16;
check(dispatchBank&&bytes.subarray(dispatchBank*16384,(dispatchBank+1)*16384).includes(mapTable),
 'Stale encounter map table. Rebuild this world cartridge before walking it.');
const longFlight=process.argv.includes('--long-flight');
check(!longFlight||r.world===3,'Long flight requires the surface cartridge');
const ride=longFlight||process.argv.includes('--ride'),floor=flee||deep||process.argv.includes('--floor');
check(!passage||!r.world&&!ride,'Passage check requires the cave slot');
check(!jobs||!(ride||floor||probes||earth),'Use --jobs as a separate route');
check(!flee||(!ride&&!r.world&&!deep),'Flee test uses the first four steps of 108');
check(!fire||(!r.world&&!ride&&!passage),'Fire room requires the cave slot');
check(!maze||(r.world===3&&!ride&&!passage),'Maze requires the surface slot');
const there=r.world?'UUUULLULLLLLUUUUUUUUUUUUUUUURRRRRRRUUUUULLLLLLLLLLLLLU':'DDDLDDDDDLLLLLULLLDDDDDDDDLLLLLLDLLDDDDDDLDDLLLLLLUUULLDD';
const stairs=floor?[there,r.world?'DD':'DU',r.world?'RRRRRRRRRRRRRDDDDDLLLLLLLDDDDDDDDDDDDDDDDRRRRRDRRDDDD':'UURRDDDRRRRRRRUUUUUUUURRURRRRRRUUUUUUUURRRDRRRRRRUUUUUUUU']:undefined;
const west=process.argv.includes('--west'),terrain7=process.argv.includes('--terrain7');
const trail='L'.repeat(23)+'U'+'L'.repeat(9)+'D'.repeat(7)+'LDLDLLL';
if(deep){
 const down=r.world?'UUUULLLLLLLDDDLLLLUUUUUUUULLLLLLLLDDDDDDDDLLLLLLLLLUUUUUUUUUUUUUUUURRRRRRRRRRRRRUUURRRRUUUUURRRRRRRRRRRR':'DDRRUUUUUUULLLLLLLLDDDLDDDDDLLLLLLLUUUULLLLDDLLDDDDLLLLLDD';
 const walk=r.world?'LLLLLLLLLLLDDDDDLLLLDDDLLLLLLLLLLLLLDDDDDDDDDDDDDDDDRRRRRRRRRUUUUUUUURRRRRRRRDDDDDDDDRRRRUUURRRRRRRDDDDDD':'DDLDLDLLLULLLLUUUUUUURRUUUUUUUUUURUUURUU';
 stairs.push(down,walk,reverse(walk),reverse(down));
}
if(flee)stairs[1]='DDRRLLUU';
if(labyrinth)stairs.push(...labyrinthPaths(data,chests));
else if(maze){
 // 183 and 150 have separate room IDs. Walk into 184's lower loop
 // and return via the paired stair, not a synthetic parent pop.
 const corridor='RRRRDDDDDDDDLLLLDDDDRRRRRRRRDDDD';
 stairs.push(corridor+reverse(corridor)+'L');
}
check(!earth||r.world===3&&!floor&&!ride,'Choose a single surface room route');
const outside=terrain7?'RL'.repeat(21)+'L'.repeat(8)+'U'.repeat(11)+'D'.repeat(11)+'R'.repeat(8):west?trail+'LR'.repeat(7)+[...trail].reverse().map(d=>opposite[d]).join(''):process.argv.includes('--outside')?(r.world?'RL'.repeat(31):'D'+'RL'.repeat(30)):undefined;
const reinforce=process.argv.includes('--reinforce');
const wait=Number(process.argv.find(v=>v.startsWith('--wait='))?.slice(7)??0);
check(!(west||terrain7||reinforce)||r.world===3,'Surface route');
check(!outside||!reinforce,'Choose a single verification route');
const fight=outside||reinforce||process.argv.includes('--battle');
const dir=ROOT+'/build/'+(paired?'scene-paired':r.world?'scene-surface':'scene-world'),runner=ROOT+'/build/world-runner'+(paired?'-pair-'+r.world+(replacementSlot?'-replace-'+replace:''):branch?'-eureka-'+branch:trap?'-eureka-chest':eurekaWalk?'-eureka-stairs':eureka?'-eureka':towerCalls?'-tower-calls'+(replace===undefined?'':'-slot'+replace):towerSummon?'-ascent-summon':towerGuard?'-ascent-guard':climb?'-ascent-verified':tower?'-tower':spells?'-spells-'+r.world:kit?'-kit':single?'-single':limits?'-limits':jobs?'-jobs':northKit?'-north-kit':northJobs?'-north-jobs':northGate?'-north':labyrinth?'-labyrinth-through':probes?'-vehicles':growth?'-growth':fireLoss?'-loss':fire?'-crystal':flee?'-cave':''),out=dir+(branch?'/eureka-'+branch+'-':trap?'/eureka-chest-':eurekaWalk?'/eureka-stairs-':denied?'/eureka-denied-':eureka?'/eureka-':towerCalls?'/tower-calls'+(replace??'')+'-':towerSummon?'/ascent-summon-':towerGuard?'/ascent-guard-':climb?'/ascent-verified-':tower?'/tower-':spells?'/spells-':injured?'/kit-injured-':kit?'/kit-':single?'/single-':limits?'/limits-':jobs?'/jobs-':northKit?'/north-kit-':northJobs?'/north-jobs-':northGate?'/north-':labyrinth?(chests?'/labyrinth-chests-':'/labyrinth-checked-')+wait+'-':flee?'/flee-'+wait+'-':fire?(growth?'/fire-growth-':fireLoss?'/fire-loss-':'/fire-')+wait+'-':maze?'/maze-'+wait+'-':passage?'/passage-'+wait+'-':deep?'/deep-'+wait+'-':titan?'/titan-':earth?'/earth-':probes?'/probes-':longFlight?'/flight-':ride?'/ride-':floor?(wait?'/stairs-'+wait+'-':'/floor-'):terrain7?'/terrain7-':west?'/west-':outside?'/outside-':reinforce?'/reinforce-'+wait+'-':fight?'/route-':'/walk-')+r.world;
await fs.mkdir(out,{recursive:true});
// Each process reboots the same cartridge three times. A concurrent route
// must never replace that file between the battery save and resume.
const rom=out+'/'+baseFile.split('/').at(-1);
if(!process.argv.includes('--reuse'))await fs.writeFile(rom,bytes);
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua',romSha256=hash(bytes);
const audit=(replace!==undefined?'local replacementAudit=true\n':'')+(towerBattles&&!towerGuard?'local towerAudit=true\n':'')+'local journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).filter(([,v])=>v>=0xc000&&v<=65535).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
const reuse=process.argv.includes('--reuse');
await fs.writeFile(out+'/verified.json',JSON.stringify({verified:false,romSha256}));
const home=reuse?null:await fs.mkdtemp(ROOT+'/.local/mesen-world-');
const inside=fight&&!outside?(r.world?'UD'.repeat(8):'DU'.repeat(31)):undefined;
const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
const run=async args=>{
 try{const x=await promisify(execFile)(local.dotnet,args,{cwd:ROOT,env,maxBuffer:8e6,timeout:towerBattles?5400000:2400000});console.log(x.stdout);}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
};
if(!process.argv.includes('--built')&&!process.argv.includes('--reuse'))await run(['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config']);
if(probes){
 // Separate capability test only. AE5C seals mounted copies of the supplied
 // party. The two real playthroughs never enter here or edit their state.
 check(!reuse,'Run fresh vehicle probes');
 const results=[];
 for(let v=r.world?7:1;v<=7;v++){
  const copy=Buffer.from(batteryInput),party=Buffer.from(state);
  if(v===5||v===6)party[32]=(party[32]&~65)|(v===5?1:64);
  const valid=i=>{const attr=r.collision[r.cells[i]*2];return (attr&192)===64&&(attr&r.travel[v][0])!==r.travel[v][0];};
  const cell=r.world?r.cells.findIndex(t=>{
   const a=r.collision[2*t];
   return (a&129)&&!(a&r.travel[7][0]);
  }):r.cells.findIndex((_,i)=>i>0&&valid(i)&&valid(i-1));
  check(cell>=0,'Vehicle probe terrain');
  const seeded=sourceSeal(data,party,[r.world,v,(cell-7)&255,((cell>>8)-7)&255]);
  seeded.copy(copy,slot*1024);
  const variant=await bindWorld(data,copy,slot,{write:false});
  const rom=out+'/vehicle-'+v+'.gbc',output=out+'/probe'+v+'.json',config=output+'.config',romSha256=hash(variant.bytes);
  await fs.writeFile(rom,variant.bytes);
  await fs.writeFile(config,JSON.stringify({worldBoot:0,vehicleProbe:v,journey:r.world?'amon':'hein',dll:local.mesenCore,home,rom,symbols,romSha256,auditPath,audit,output}));
  await run([runner+'/VerifyDungeon.dll',config]);
  const actual=JSON.parse(await fs.readFile(output)),[start,end]=actual.storyShots;
  check(actual.done&&actual.romSha256===romSha256&&start.state===seeded.toString('hex'),'Probe boot');
  if(r.world){
   const cabin=Buffer.from(end.state,'hex'),f=Buffer.from(end.field,'hex'),cpu=stateCpu(data);
   cpu.m.set(seeded,0x6000);cpu.a=r.collision[2*r.cells[cell]];cpu.call(0xc295);
   check(!end.world&&end.label==='locked'&&f[24]===180&&f[79]===7&&cabin[43]===cpu.m[0x602b]&&
    (cabin[43]&128)&&(cabin[40]&16)&&actual.commands.length===1,'C292 locks the ladder over forbidden ground');
   const sound=await auditJourneyAudio(data,dir,actual,await fs.readFile(output+'.audit.log','utf8'));
   check(sound.requests.some(q=>q.op===2&&q.arg===33)&&!sound.requests.some(q=>q.op===7&&q.arg===62),'No disembark sound');
   results.push({vehicle:v,cell,locked:true,frames:actual.frames,writes:sound.bus[6]});continue;
  }
  check(actual.commands.length===2,'Probe step count');
  const cpu=stateCpu(data);cpu.banks=[46,61,62,63];cpu.m.set(seeded,0x6000);cpu.m[0x42]=v;
  const initial=Buffer.from(start.field,'hex');
  cpu.m[0xf5]=initial[14];cpu.m[0xf6]=initial[15];cpu.m[0xf7]=initial[76];
  for(const [i,step] of actual.commands.entries()){
   const f=Buffer.from(step.after,'hex');
   cpu.m[0x27]=seeded[9]-i;cpu.m[0x28]=seeded[10];cpu.call(0xbc68);
   check(f[79]===v&&f[0]===initial[0]-1+i&&f[1]===initial[1]&&step.speed===Math.min(r.travel[v][1],4),'CD7E vehicle '+v);
   check(f[14]===cpu.m[0xf5]&&f[15]===cpu.m[0xf6]&&f[76]===cpu.m[0xf7],'BC68 vehicle '+v);
  }
  for(const s of [start,end]){
   const bytes=k=>Buffer.from(s[k],'hex');
   check([0,1,2].some(d=>fieldOam(data,{},bytes('field'),bytes('part1'),bytes('part2'),{...s,oamClock:s.oamClock-d}).oam.toString('hex')===s.screen.oam),'Vehicle OAM '+v);
  }
  const sound=await auditJourneyAudio(data,dir,actual,await fs.readFile(output+'.audit.log','utf8'));
  check(sound.requests.some(q=>q.op===2&&q.arg===r.travel[v][3]),'Vehicle track');
  results.push({vehicle:v,frames:actual.frames,speed:actual.commands[0].speed,writes:sound.bus[6]});
 }
 await fs.writeFile(out+'/verified.json',JSON.stringify(results,null,2));console.log(results);
 process.exit(0);
}
for(let worldBoot=0;worldBoot<(tower||(spells&&!r.world)||single||limits?1:jobs||northGate?2:passage||fireLoss?1:3)&&!reuse;worldBoot++){
 const config=out+'/boot'+worldBoot+'.json',output=out+'/result'+worldBoot+'.json';
 const path=home+'/Saves/'+rom.split('/').at(-1).replace('.gbc','.srm');
 // Only the replacement diagnostic supplies a north-exit save.
 // Ordinary routes must boot from the corresponding ROM page.
 if(paired&&worldBoot===0){
  await fs.mkdir(home+'/Saves',{recursive:true});
  const initial=Buffer.alloc(32768,255);
  neighbor.state.copy(initial,(neighbor.slot-1)*1024);
  if(replacementSlot)replacementSlot.copy(initial,(slot-1)*1024);
  await fs.writeFile(path,initial);
 }
 if(worldBoot===2){
  // Corrupt only this isolated test cartridge after two verified generations.
  const test=await fs.readFile(path);test[(slot-1)*1024+256]^=1;await fs.writeFile(path,test);
 }
 await fs.writeFile(config,JSON.stringify({worldBoot,paired,eureka,eurekaWalk,denied,replace,towerCalls,towerGuard,towerSummon,towerBattles:towerBattles||towerCalls,jobThird:climb?[...linked('live_menu_jobs',22*4)].filter((_,i)=>i%4===2):undefined,ascent,towerPath,towerReturn,jobs,spells,kit,injured,limits,single,northGate,northJobs,northKit,ride,longFlight,deep,run:flee,fire,fireLoss,maze,labyrinth,chests,passage,earth,titan,stairs,inside,outside,wait,reinforce,journey:r.world?'amon':'hein',dll:local.mesenCore,home,rom,symbols,romSha256,auditPath,audit,output}));
 await run([runner+'/VerifyDungeon.dll',config]);
 if(!tower&&!passage&&!fireLoss&&!limits&&(!spells||r.world))await fs.copyFile(path,output+'.srm');
}
if(jobs){
 const {auditFieldMenu}=await import('./field-menu-audit.mjs');
 const results=[];let restored;
 for(let boot=0;boot<((spells&&!r.world)||single||limits?1:2);boot++){
  const file=out+'/result'+boot+'.json',actual=JSON.parse(await fs.readFile(file));
  check(actual.done&&actual.boots===1&&actual.romSha256===romSha256,'Job test cartridge');
  const shot=label=>actual.storyShots.find(s=>s.label===label);
  const party=label=>Buffer.from(shot(label).state,'hex');
  const same=(a,label)=>{const b=party('job-'+label);check(a.equals(b),'Menu state '+label+' '+a.findIndex((v,i)=>v!==b[i]));};
  const s=party('start');check(s.equals(restored??state),'Job battery restore');
  if(spells){
   const sound=await auditJourneyAudio(data,dir,actual,await fs.readFile(file+'.audit.log','utf8'));
   const charts=[];
   if(boot){
    for(const label of ['loaded','restored'])same(restored,label);
   }else{
    const expected=Buffer.from(s);
    if(r.world){
     same(s,'scroll');expected[519]|=8;expected[224]--;
     for(const label of ['learn','duplicate','book','all','back'])same(expected,label);
     const rng=label=>Buffer.from(shot('job-'+label).field,'hex').subarray(14,16);
     const healed=sourceFieldCast(data,expected,0,252,4,...rng('all'));
     same(healed.state,'heal');same(healed.state,'undo');
     check(rng('back').equals(rng('all'))&&rng('heal').equals(Buffer.from(healed.rng)),'One group cure RNG');
     const swap=Buffer.from(healed.state);
     for(let i=519;i<527;i++)[swap[i],swap[i+64]]=[swap[i+64],swap[i]];
     same(swap,'swap');healed.state.copy(expected);
     expected[519]&=~8;expected[224]++;same(expected,'return');same(expected,'field');
    }
    const {auditFieldChart}=await import('./field-menu-audit.mjs');
    expected[304]--;same(expected,'sight');same(expected,'after-map');
    for(const label of r.world?['sight','flash','bread']:['sight']){
     charts.push(await auditFieldChart(data,r,actual,shot('job-'+label)));
    }
    if(r.world){
     same(expected,'flash');
     check(shot('job-sight').screen.objPalette!==shot('job-flash').screen.objPalette,'Marker blinks');
     expected[236]--;same(expected,'bread');same(expected,'after-bread');
     expected[20]=counter[0]===85&&counter[1]===170?counter[2]:1;
     restored=sourceSeal(data,expected,[s[8],s[15],s[9],s[10]]);
     for(const label of ['saved','forbidden','blocked','resume'])same(restored,label);
     check((await fs.readFile(file+'.srm')).subarray((slot-1)*1024,slot*1024).equals(restored),'Spell battery');
     same(restored,'crystal');same(restored,'depth');
     const warped=Buffer.from(restored);warped[314]--;same(warped,'parent');
     const parent=Buffer.from(shot('job-parent').field,'hex');
     check(Buffer.from(shot('job-crystal').field,'hex')[24]===219&&parent[24]===181&&parent[0]===8&&parent[1]===18,'Warp from 219 to 181 (15,25)');
    }else{
     for(const label of ['rooms','maximum','zero','cancel','again','one'])same(expected,label);
     expected[314]--;same(expected,'warp');same(expected,'teleport');
     expected[308]--;same(expected,'exit');same(expected,'mushroom');
     expected[224]--;same(expected,'out');
     for(const label of ['warp','exit','out']){
      const q=shot('job-'+label);
      check(q.world===1&&Buffer.from(q.field,'hex')[24]===255&&q.origin.join()===shot('start').origin.join(),'Escape to entrance '+label);
     }
    }
    check(sound.requests.filter(q=>q.op===7&&q.arg===93).length===(r.world?2:3),'958C confirmation count');
   }
   const screens=await auditFieldMenu(data,local,actual);
   results.push({boot,charts,...screens,frames:actual.frames,writes:sound.bus[6],timerSpreadMs:sound.timerSpreadMs});continue;
  }
  if(kit){
   const sound=await auditJourneyAudio(data,dir,actual,await fs.readFile(file+'.audit.log','utf8'));
   if(!boot){
    const off=sourceUnequip(data,s,0).state;
    same(off,'strip');same(off,'stock');same(off,'refused');
    check(sourceEquip(data,off,0,3,0).result===111,'Reject non-equipment');
    const scholar=sourceJobChange(data,off,0,9);
    check(scholar.check===112,'Scholar available');
    same(scholar.state,'scholar');
    const ready=sourceMenuClear(data,scholar.state);same(ready,'book');
    const equipped=sourceEquip(data,ready,0,3,16);
    check(equipped.result===1&&equipped.state[515]===66,'Scholar can equip dictionary');
    const worn=equipped.state;
    for(const k of ['wear','items','undo','potion','selected','patient','cancelled'])same(worn,k);
    const swap=Buffer.from(worn);
    for(const k of [192,224])[swap[k],swap[k+1]]=[swap[k+1],swap[k]];
    same(swap,'exchange');
    const rng=label=>Buffer.from(shot('job-'+label).field,'hex').subarray(14,16);
    const used=sourceMedicine(data,worn,0,11,...rng('potion'));
    check(worn[203]===167&&used.result===1&&rng('cancelled').equals(rng('potion'))&&rng('used').equals(Buffer.from(used.rng)),'One C711 draw');
    same(used.state,'used');
    let final=used.state;
    if(injured){
     same(final,'blocked');
     check(final.readUInt16LE(268)>173,'Hi-potion raised HP');
     const revived=sourceMedicine(data,final,1,9,...used.rng).state;
     same(revived,'revived');
     check(revived[322]===2&&revived.readUInt16LE(332)===1,'Revive at one HP, keep poison');
     final=sourceMedicine(data,revived,1,5,...used.rng).state;
     check(!final[322],'Antidote clears poison');
     for(const k of ['cured','absent','back'])same(final,k);
     check(rng('back').equals(rng('used')),'No draw on invalid target, revival or cure');
    }
    same(final,'resume');
    check(sound.requests.filter(q=>q.op===7&&q.arg===93).length===(injured?5:1),'958C on confirmation only');
    const save=Buffer.from(final);save[20]=counter[0]===85&&counter[1]===170?counter[2]:1;
    restored=sourceSeal(data,save,[s[8],s[15],s[9],s[10]]);
    same(restored,'saved');
   }else for(const k of ['worn','restored','resume'])same(restored,k);
   results.push({boot,...await auditFieldMenu(data,local,actual),frames:actual.frames,writes:sound.bus[6],timerSpreadMs:sound.timerSpreadMs});
   continue;
  }
  if(single){
   const opened=sourceJobChange(data,s,0,0,false);
   check(opened.count===1,'Single unlocked job');
   same(opened.state,'list');same(opened.state,'singleton');same(sourceJobChange(data,s,0).state,'field');
   const sound=await auditJourneyAudio(data,dir,actual,await fs.readFile(file+'.audit.log','utf8'));
   results.push({boot,...await auditFieldMenu(data,local,actual),frames:actual.frames,writes:sound.bus[6],timerSpreadMs:sound.timerSpreadMs});
   continue;
  }
  if(limits){
   same(s,'dead');same(s,'stone');
   const mini=sourceJobChange(data,s,3,21,false);
   check(mini.count===22&&mini.check===0x72,'Maximum choice and capacity check');
   for(const label of ['last','capacity','wrap'])same(mini.state,label);
   same(sourceJobChange(data,s,3).state,'field');
   const sound=await auditJourneyAudio(data,dir,actual,await fs.readFile(file+'.audit.log','utf8'));
   check(sound.requests.filter(q=>q.op===7&&q.arg===6).length>=2,'Dead and petrified selection sounds');
   results.push({boot,...await auditFieldMenu(data,local,actual),frames:actual.frames,writes:sound.bus[6],timerSpreadMs:sound.timerSpreadMs});
   continue;
  }
  const opened=sourceJobChange(data,s,0,1,false);
  same(opened.state,'list');
  if(!boot){
   const last=sourceJobChange(data,s,0,opened.count-1,false);
   check(last.check===0x71,'Equipped rejection');same(last.state,'equipped');
   const exit=sourceJobChange(data,s,0);same(exit.state,'exit');
   const empty=sourceUnequip(data,exit.state,0);check(empty.result===0x6e,'Remove all');
   same(empty.state,'empty');
   const ask=sourceJobChange(data,empty.state,0,1,false);check(ask.check===0x70,'Confirmed job');
   for(const label of ['warrior','ask','cancel'])same(ask.state,label);
   const changed=sourceJobChange(data,empty.state,0,1);same(changed.state,'changed');
   const save=sourceMenuClear(data,changed.state);same(save,'field');save[20]=counter[0]===85&&counter[1]===170?counter[2]:1;
   restored=sourceSeal(data,save,[s[8],s[15],s[9],s[10]]);
   same(restored,'saved');
   check((await fs.readFile(file+'.srm')).subarray((slot-1)*1024,slot*1024).equals(restored),'Battery after job');
  }else{
   check(opened.check===0,'Same job');same(opened.state,'same');same(sourceJobChange(data,s,0).state,'field');
  }
  const sound=await auditJourneyAudio(data,dir,actual,await fs.readFile(file+'.audit.log','utf8'));
  check(sound.requests.some(q=>q.op===7&&q.arg===5),'Menu sound');
  results.push({boot,...await auditFieldMenu(data,local,actual),job:s[256],capacity:s[27],choices:opened.count,frames:actual.frames,writes:sound.bus[6],timerSpreadMs:sound.timerSpreadMs});
 }
 await fs.writeFile(out+'/verified.json',JSON.stringify(results,null,2));console.log(results);process.exit(0);
}
const {groups:g}=makeObjectAssets(data,makeMapAssets(data,{verify:false}),{verify:false});
// Check the linked, relocated assets, including the rear formation for
// every size. A missing hand or clipped 4-digit anchor is a build failure.
const catalog=JSON.parse(await fs.readFile(dir+'/encounter-resources.json'));
function linked(name,n){
 const addr=all['_'+name],at=(addr>>>16)*16384+(addr&16383);
 check(addr&&(addr&16383)+n<=16384,'Bank-local '+name);
 return bytes.subarray(at,at+n);
};
// Check both sides of the regional indirection. The strike code reads
// the index directly from bank 55, with one banked copy per original call.
const layouts=Buffer.from((await fs.readFile(dir+'/generated/strike-layouts.h','utf8'))
 .match(/strike_layouts\[\]=\{([0-9,]+)\}/)[1].split(',').map(Number));
check(layouts.length===4+catalog.profiles.length&&bytes.subarray(55*16384,56*16384).includes(layouts),'Linked strike profile index');
const layoutCount=Math.max(...layouts)+1;
const generatedAngles=await fs.readFile(dir+'/generated/angles.c','utf8');
for(const key of ['angles','impact_centers','arrow_centers']){
 const table=linked('strike_'+key,layoutCount*32);
 const row=generatedAngles.split('strike_'+key+'[]={')[1].split('}')[0];
 check(all['_strike_'+key]>>>16===29&&table.length===layoutCount*32&&
  table.equals(Buffer.from(row.split(',').map(Number))),'Linked strike layout '+key);
}
const records=JSON.parse(await fs.readFile(dir+'/live-command-resources.json')).profiles;
check(records.length===catalog.profiles.length,'Live enemy profile count');
for(const [i,p] of records.entries()){
 check(p.profile===catalog.profiles[i].profile&&all['_'+p.name]>>>16===p.bank&&
  hash(linked(p.name,520))===p.sha256,'Enemy record owner '+p.profile);
}
const anchors=linked('effect_anchors',16*(4+catalog.profiles.length)),hands=linked('live_menu_anchors',paired?16*(catalog.profiles.length+1):24*catalog.profiles.length);
if(paired){
 check(all._strike_center_index>>>16===215&&all._strike_centers>>>16===215&&all._live_menu_anchors>>>16===7&&all._effect_anchors>>>16===45,'Paired coordinate owners');
 const centerIndex=linked('strike_center_index',catalog.profiles.length+4);
 for(const [file,name,bytes] of [['strike-centers','strike_center_index',centerIndex.length],['strike-centers','strike_centers',32*(1+Math.max(...centerIndex))],['number-anchors','effect_anchors',16*(catalog.profiles.length+4)],['live-menu-anchors','live_menu_anchors',16*(catalog.profiles.length+1)]]){
  const text=await fs.readFile(dir+'/generated/'+file+'.c','utf8');
  const expected=Buffer.from(text.split(name+'[]={')[1].split('}')[0].split(',').map(Number));
  check(expected.length===bytes&&linked(name,bytes).equals(expected),'Paired coordinate bytes '+name);
 }
}
let targets=0;
for(const p of catalog.profiles)for(const [i,t] of p.types.entries()){
 if(t===255&&!(p.reserve&&i<6))continue;
 const a=p.profile*16+2*i,h=(paired?(p.profile-3)*16:(p.profile-4)*24)+2*i;
 check(anchors[a]<=128&&anchors[a+1]<=136&&hands[h]<=144&&hands[h+1]<=128,'Visible number and hand');
 targets++;
}
const [formation,...sizes]=catalog.profiles[0].key;
const numerals=effectsAssets(data,[{formation,counts:sizes.slice(0,4),back:!!sizes[4],partyStatus:[0,0,0,0]}]).values.tiles;
let expectedTargets=r.world?486:302;
if(paired){
 // Independently replay A02A for every possible formation in either
 // region, including the four F7 bosses. Count anchors before packing.
 const cpu=battleCpu(data),expectedKeys=new Set();
 expectedTargets=0;
 check(catalog.events.map(e=>e.formation).join()==='82,364,0,77,78','Paired crystal, opening and Sealed Cave events');
 for(const formation of new Set([...sourceCatalog.formations,82,364,77,78])){
  cpu.m[0x7ced]=formation;cpu.m[0x7cee]=formation>>8;segment(cpu,0xa02a,0xa0b7);
  const ranges=cpu.m.slice(0x7d6f,0x7d73);
  function visit(counts){
   if(counts.length<4){
    const range=ranges[counts.length];
    for(let n=range>>4;n<=(range&15);n++)visit([...counts,n]);
    return;
   }
   const slots=formation===327||formation===340||formation>=314&&formation<=321?6:counts.reduce((a,b)=>a+b,0);
   for(const back of [0,1]){
    expectedKeys.add([formation,...counts,back].join());expectedTargets+=slots;
   }
  }
  visit([]);
 }
 for(const p of catalog.profiles)check(expectedKeys.delete(p.key.join()),'Unexpected or duplicate paired profile '+p.key);
 check(!expectedKeys.size,'Missing paired profiles');
}
check(targets===expectedTargets&&numerals.length===528&&linked('effect_tiles',528).equals(numerals),'All anchors and number graphics');
const report=[],buf=h=>Buffer.from(h,'hex');
const xy=s=>s.origin.map((v,j)=>(v+((buf(s.field)[j]+7)&63))&255);
const initial=Buffer.from(state);
let expected=initial,serial=counter[0]===85&&counter[1]===170?counter[2]:1,photo=0;
for(let pass=0;pass<(tower||passage||fireLoss?1:2);pass++){
 const output=out+'/result'+pass+'.json',actual=JSON.parse(await fs.readFile(output)),log=await fs.readFile(output+'.audit.log','utf8');
 check(actual.done&&actual.boots===1&&actual.romSha256===romSha256,'Cold cartridge boot');
 const get=label=>actual.storyShots.find(s=>s.label===label),start=get('start'),dungeon=get('dungeon'),returned=get(passage?'cave-back':'returned'),moved=get('moved');
 function verifyWalk(map,path){
  const cpu=stateCpu(data),m=cpu.m;
  const walk=actual.commands.filter(s=>buf(s.before)[24]===map);
  const index=map+(r.world?256:0);
  const tiles=g.layout[g.selection[index][0]],col=g.collision[g.properties[index][0]>>5];
  check(walk.length===path.length&&walk.length>0,'Walk length on '+map);
  for(const [i,s] of walk.entries()){
   const f=buf(s.before),a=buf(s.after),d=path[i];
   check(a[4]===({L:2,R:1,U:8,D:4})[d]&&((a[0]-f[0])&63)===(((d==='R')-(d==='L'))&63)&&
    ((a[1]-f[1])&63)===(((d==='D')-(d==='U'))&63),'Walk '+map+' step '+i);
   const prop=col[2*tiles[((a[1]+7)&63)*32+((a[0]+7)&63)]];
   if((prop&192)!==64)continue;
   m[0x78]=f[23];m[0x48]=map;m[0xf8]=data[0x73e10+index];m[0x6c]=m[0xab]=0;
   m[0xf5]=f[14];m[0xf6]=f[15];m[0xf7]=f[76];m[0x6a]=f[77];cpu.call(0xbdb9);
   check(m[0xf5]===a[14]&&m[0xf6]===a[15]&&m[0xf7]===a[76]&&m[0x6a]===a[77]&&m[0xab]===a[10],'BDB9 encounter '+map+' step '+i);
  }
  return walk.length;
 }
 async function auditPictures(){
  const directory=actual.home+'/Screenshots/';
  const files=(await fs.readdir(directory)).filter(n=>n.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  for(const s of actual.shots.filter(s=>(s.label==='random'&&[82,364].includes(s.formation))||/^(box-|fire-guard-|guardians-|crystal-|launch|projectile-|explosion-|salvo-damage-|salvo-menu-)/.test(s.label)))
   await fs.copyFile(directory+files[photo+s.shot],out+'/'+pass+'-'+s.label+'.png');
  let pixels=0;
  for(const s of actual.storyShots){
   const path=directory+files[photo+s.shot];
   await fs.copyFile(path,out+'/'+pass+'-'+s.label+'.png');
   if(['cancel-prompt','confirm','saved'].includes(s.label))continue;
   const tiles=Buffer.from(Array.from({length:1024},(_,i)=>r.cells[((s.origin[1]+(i>>5))&255)*256+((s.origin[0]+(i&31))&255)]));
   const groups=s.world?{...g,properties:[Buffer.alloc(16)],selection:[[0,0]],layout:[tiles],graphics:[r.graphics],metas:[r.meta],attributes:[r.attr],palette:[r.palette],npcPalette:[Buffer.alloc(16)]}:{...g};
   if(s.label==='open-rock'){
    const l=g.selection[109][0],t=Buffer.from(g.layout[l]),cpu=stateCpu(data);
    cpu.banks=[58,59,62,63];cpu.m.set(t,0x7400);
    for(const pc of [0xb5ad,0xb5b2,0xb5ad,0xb5b2]){
     if(!cpu.m.subarray(0x7400,0x7800).includes(pc===0xb5ad?91:92))continue;
     segment(cpu,pc,0xb8c9);
    }
    groups.layout=[...g.layout];groups.layout[l]=Buffer.from(cpu.m.subarray(0x7400,0x7800));
   }
   const party=buf(s.state),leader=256+party[14],status=party[leader+2],graphic=status&32?22:status&8?23:party[leader]&63;
   groups.npcGraphics=[...g.npcGraphics];groups.npcGraphics[0]=g.npcGraphics[graphic];
   // The LCD can still hold the previous OAM page when the next
   // alternating NPC order has already been composed. Require an exact
   // match to both the hardware OAM bytes and the rendered pixels.
   if(!s.world&&!s.flight&&[109,110,180].includes(buf(s.field)[24])){
    const owner=buf(s.field);
    for(const clock of [s.oamClock,s.oamClock-1,s.oamClock-2]){
     owner[73]=clock;
     if(fieldOam(data,{},owner,buf(s.part1),buf(s.part2)).oam.toString('hex')===s.screen.oam)break;
    }
    s.field=owner.toString('hex');
   }
   const render=frame=>fieldPixels(data,{groups,world:s.world?r:null},{exploration:{map:s.world?0:buf(s.field)[24]+(r.world?256:0),paletteBytes:Buffer.concat([r.player,r.vehiclePalette])}},{...s,...s.screen,...frame});
   const pixelsNow=screenshotRgb(await fs.readFile(path));
   // Step may stop between composition and DMA. Both measured vehicle or NPC
   // pages must be legal D8D3 frames within the two-tick catch-up bound.
   // The PNG must exactly match one of those two physical pages.
   const pages=s.flight?[s.flight,{oam:s.screen.oam,oamClock:s.oamClock}]:[];
   const candidates=pages.map(page=>{
    for(let delay=0;delay<=2;delay++){
     const frame={...page,oamClock:(page.oamClock-delay)&255};
     const owner=buf(s.field);
     if(!s.world){owner[73]=frame.oamClock;frame.field=owner.toString('hex');}
     const ref=fieldOam(data,{},owner,buf(s.part1),buf(s.part2),s.world?{...s,...frame}:null);
     if(ref.oam.toString('hex')===frame.oam)return render(frame);
    }
    throw Error('Unmatched animated OAM '+s.label);
   });
   if(!pages.length)candidates.push(render({}));
   check(candidates.some(ref=>ref.equals(pixelsNow)),'Every source pixel '+s.label);pixels+=160*144;
  }
  photo+=actual.shots.length+actual.storyShots.length;
  return pixels;
 }
 if(tower){
  if(replacementSlot){
   const spec=JSON.parse(await fs.readFile(out+'/boot0.json'));
   check(buf(start.state).equals(replacementSlot)&&spec.romSha256===romSha256&&spec.replace===replace&&spec.wait===wait,'Expected matching north-exit battery and input timing');
  }
  const shot=(label,map,x,y)=>{
   const q=get(label),f=buf(q.field);
   check(!q.world&&f[24]===map&&((f[0]+7)&63)===x&&((f[1]+7)&63)===y,'Tower '+label);
   return buf(q.state);
  };
  shot('north-door',185,16,5);
  check(xy(get('north-exit')).join()==='196,45'&&(climb||eureka||xy(get('tower-out')).join()==='196,44'),'E2CE surface exits');
  const entrance=shot('tower-entrance',187,15,27);
  if(eureka){
   const gate=shot('eureka-gate',74,14,18),after=Buffer.from(gate);
   check((gate[179]&1)&&gate[206]===157&&gate[238]===1&&buf(get('eureka-gate').part1)[16]===152,'Closed Eureka mirror');
   if(denied){
    check(!(gate[33]&8)&&gate.equals(shot('eureka-denied',74,14,13))&&buf(get('eureka-denied').part1)[16]===152,'Event 103 preserves gate and key');
    const steps=verifyWalk(187,'U'.repeat(10))+verifyWalk(74,'U'.repeat(5));
    const {bus,requests,timerSpreadMs}=await auditJourneyAudio(data,dir,actual,log);
    const pixels=await auditPictures();
    report.push({pass,steps,denied,pixels,frames:actual.frames,timerSpreadMs,apuWrites:bus[6],effects:requests.filter(q=>q.op===7).length,bus});
    continue;
   }
   check(gate[33]&8,'Eureka condition 0B');
   after[179]&=254;after[206]=after[238]=0;
   check(after.equals(shot('eureka-open',74,14,13))&&!buf(get('eureka-open').part1)[16],'19/F5/E7 remove only the gate and its key');
   after[47]|=64;
   const deepRun=eurekaWalk!==undefined;
   const inside=shot('eureka-in',231,15,5);
   check(after.equals(inside),'F2 7E on entry');
   let more=0,encounters=[],enemyDots=0;
   const eurekaSteps=actual.commands.filter(s=>eurekaMaps.includes(buf(s.before)[24]));
   if(deepRun){
    const {down,lower,back,up}=eurekaWalk;
    more=verifyWalk(231,down+up)+verifyWalk(232,lower+back);
    if(branch){
     more+=verifyWalk(branch,explore+eurekaWalk.leave);
     shot('branch-in',branch,spawnX,spawnY);
     shot('branch-turn',branch,turnX,turnY);
     shot('eureka-turn',232,doorX,doorY);
    }
    const rolls=eurekaSteps.filter(s=>buf(s.after)[10]===32);
    encounters=rolls.map(s=>[buf(s.before)[24],256+buf(s.after)[77]]);
    const wins=actual.shots.filter(q=>q.label==='return'),menus=actual.shots.filter(q=>q.label==='random');
    const directory=actual.home+'/Screenshots/';
    const files=(await fs.readdir(directory)).filter(n=>n.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
    if(trap){
     const before=get('eureka-turn'),won=get('eureka-trap-win');
     const ref=originalTreasure(data,buf(before.state),3,232,2,19,g);
     const index=eurekaSteps.slice(0,down.length+lower.length).filter(s=>buf(s.after)[10]===32).length;
     check(ref?.battle===238&&actual.entries[index]?.formation===494&&ref.state.equals(buf(actual.entries[index].party)),'F549 award and switch before trap');
     check(buf(before.field)[76]===buf(won.field)[76]&&!(shot('eureka-trap-win',232,3,19)[125]&64),'F5A1 keeps formation RNG');
     encounters.splice(index,0,[232,494]);
    }
    check(encounters.length===actual.entries.length&&encounters.length===wins.length&&encounters.length===menus.length&&
      [231,232].every(map=>encounters.some(r=>r[0]===map)),'Eureka battles on both main floors');
    if(branch)check(encounters.some(([m,id])=>m===branch&&id===required),'Branch encounter '+branch+'/'+required);
    else check([331,332].every(id=>encounters.some(r=>r[1]===id)),'Both Eureka formations');
    for(const [i,entry] of actual.entries.entries()){
     const source=encounterEntryOriginal(data,entry.formation,entry.seed,buf(entry.party));
     check(entry.formation===encounters[i][1]&&entry.terrain===85&&entry.type===source.type&&
      buf(entry.counts).equals(Buffer.from(source.counts))&&wins[i].formation===entry.formation&&wins[i].result===64,'Eureka battle '+i);
     const profile=catalog.profiles.find(p=>p.profile===entry.profile);
     const back=source.type===136;
     check(profile.key.join()===[entry.formation,...source.counts,+back].join(),'Eureka spatial profile '+i);
     const {owner,base}=deathOwnership(data,{formation:entry.formation,counts:source.counts,terrain:85,back});
     const png=await fs.readFile(directory+files[menus[i].shot]),rgb=screenshotRgb(png);
     await fs.writeFile(out+'/battle-'+i+'-'+entry.formation+'.png',png);
     for(let j=0;j<owner.length;j++)if(owner[j]){
      const color=residentColor(base.words[(j/160|0)*448+j%160]);
      check(color.every((v,k)=>rgb[(j+16*160)*3+k]===v),'Eureka enemy pixel '+i+'/'+j);
      enemyDots++;
     }
    }
    const lowerState=shot('eureka-lower',232,16,2);
    if(!branch)shot('eureka-turn',232,trap?3:9,trap?19:30);
    const parent=shot('eureka-parent',231,15,29);
    const last=shot('eureka-restored',231,15,5);
    // Victory can fill the slot freed by E7. Check the keys by ID.
    for(const s of [lowerState,parent,last]){
     const bag=s.subarray(192,224),towerKey=bag.indexOf(163);
     check(s[47]===after[47]&&s[179]===after[179]&&!bag.includes(157)&&towerKey>=0&&s[224+towerKey]===1,'Eureka switches and keys across stairs');
    }
    for(const s of [parent,last])check(s[125]===(trap?after[125]&~64:after[125]),'Eureka chest switch on return');
    last.copy(after);
   }
   // E55E applies poison even on the mirror's scripted footsteps.
   // Replay the original routine and compare all 1024 bytes on return.
   const walkCpu=stateCpu(data);walkCpu.banks=[58,59,62,63];walkCpu.m.set(after,0x6000);walkCpu.m[0x34]=0;
   let previous=deepRun?'eureka-restored':'eureka-in';
   for(const [label,id,x,y,n] of [['eureka-back',75,14,10,8],['eureka-tower',156,15,18,10],['eureka-again',74,14,18,1]]){
    check(((buf(get(label).field).readUInt16LE(28)-buf(get(previous).field).readUInt16LE(28))&65535)===n,'Mirror steps '+label);
    for(let i=0;i<n;i++)walkCpu.call(0xa0b1);
    after.set(walkCpu.m.subarray(0x6000,0x6400));
    check(after.equals(shot(label,id,x,y)),'F2 7E and A0B1 persist through '+label);
    previous=label;
   }
   check(!buf(get('eureka-again').part1)[16]&&after.subarray(192,224).includes(163),'No duplicate key or tower unlock');
   const steps=more+verifyWalk(187,'U'.repeat(10))+verifyWalk(74,'U'.repeat(8))+verifyWalk(75,'D'.repeat(10))+verifyWalk(156,'U');
   const {bus,requests,timerSpreadMs}=await auditJourneyAudio(data,dir,actual,log);
   check(requests.filter(q=>q.op===7&&q.arg===92).length===7,'Key plus three pulses per crossing');
   const songs=requests.filter(q=>q.op===2).map(q=>q.arg);
   const expectedSongs=[48,39];
   if(deepRun){
    for(const [i,step] of eurekaSteps.entries()){
     const trigger=buf(step.after)[10];
     if(trigger===64||trigger===128)expectedSongs.push(39);
     if(trigger===32||(trap&&i+1===eurekaWalk.down.length+eurekaWalk.lower.length))expectedSongs.push(32,7,39);
    }
    if(branch===233||branch===234)check(requests.some(q=>q.op===7&&q.arg===3),'E69B door opening');
   }
   expectedSongs.push(48);
   check(songs.filter(s=>s===48).length===2&&songs.slice(songs.indexOf(48),songs.lastIndexOf(48)+1).join()===expectedSongs.join(),'Mirror, stairs and battle music order');
   if(deepRun)for(const arg of [19,20])check(requests.some(q=>q.op===7&&q.arg===arg),'Eureka stair sound '+arg);
   const pixels=await auditPictures();
   report.push({pass,steps,pixels,encounters,enemyDots,frames:actual.frames,timerSpreadMs,apuWrites:bus[6],effects:requests.filter(q=>q.op===7).length,bus});
   continue;
  }
  async function towerActions(){
   const swapped=new Map();
   const casts=[],summons=[],files=(await fs.readdir(actual.home+'/Screenshots/')).filter(n=>n.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
   for(const [index,s] of actual.shots.entries()){
    if(!s.towerCast)continue;
    const {animation,types,remaining,records}=s.towerCast,a=buf(animation);
    if(s.label.startsWith('tower-spell-')){
     check((a[2]&192)===128&&[1,7,8,9].includes(a[3])&&a[4]===data[16+48*8192+0x18c0+a[3]*8+6],'Original party-directed spell');
     casts.push([s.formation,a[3],a[11],a[12]]);
    }
    if(!s.label.startsWith('reveal-'))continue;
    const first=actual.shots[index-1],published=actual.shots[index+1];
    check(first.label.startsWith('calling-')&&published.label.startsWith('resident-')&&s.frames-first.frames>=76,'B96F page publication');
    const kind=buf(first.towerCast.animation)[11],t=buf(types);
    check(s.formation===340&&remaining===t.filter(v=>v!==255).length&&kind>=1&&kind<=3,'B93A type and count');
    const {record}=reinforcementAssets(data,340),live=buf(records);
    const newSlot=[...t].findIndex((v,i)=>{
     record[44]=128+i;
     return v===kind&&live.subarray(i*64,(i+1)*64).equals(record);
    });
    check(newSlot>=0&&newSlot<6,'A4FE fresh reserve');
    const entry=actual.entries.filter(e=>e.frames<=s.frames).at(-1);
    const o={formation:340,counts:[...buf(entry.counts)],terrain:79,reserve:true,back:entry.type===136};
    if(newSlot<o.counts[0])swapped.set(entry,newSlot);
    const {owner,base}=deathOwnership(data,{...o,replaced:swapped.get(entry)});
    const raw=await fs.readFile(actual.home+'/Screenshots/'+files[published.shot]);
    await fs.writeFile(out+'/summon-'+summons.length+'.png',raw);
    const pixels=screenshotRgb(raw);
    let dots=0;
    for(let i=0;i<owner.length;i++)if(owner[i]===(128>>newSlot)){
     const color=residentColor(base.words[(i/160|0)*448+i%160]);
     check(color.every((v,j)=>pixels[(i+16*160)*3+j]===v),'B96F reserve pixel '+i);
     dots++;
    }
    check(dots>0,'Visible summoned actor');
    if(replace!==undefined){
     const previous=deathOwnership(data,o),bit=128>>replace;
     const view=catalog.profiles.find(p=>p.profile===entry.profile).replacement;
     const profile=replace===0?view.profile:view.lower;
     check(newSlot===replace&&remaining===2,'B936 first vacant starting slot');
     for(const [label,expected,visible] of [['vacant',entry.profile,false],[published.label,profile,true],['removed',profile,false]]){
      const q=actual.shots.find(v=>v.label===label);
      check(q?.plane.profile===expected&&(q.plane.dead&192)===(visible?0:bit),'340 plane and removal bits '+label);
      const image=screenshotRgb(await fs.readFile(actual.home+'/Screenshots/'+files[q.shot]));
      // Include newly empty pixels of the old silhouette and all survivor dots.
      for(let i=0;i<owner.length;i++)if((owner[i]|previous.owner[i])&192){
       const word=(owner[i]&(visible?192:192^bit))?base.words[(i/160|0)*448+i%160]:0;
       check(residentColor(word).every((v,j)=>image[(i+16*160)*3+j]===v),'340 '+label+' pixel '+i);
      }
     }
    }
    summons.push({slot:newSlot,remaining,dots});
   }
   const frames=[...log.matchAll(/world-reveals:([0-9,]+)/g)].at(-1)?.[1].split(',').map(Number)??[];
   check(frames.length===77*summons.length&&frames.every((v,i)=>v===i%77+1),'Every B96F publication');
   if(replace!==undefined){
    const wipes=[...log.matchAll(/world-wipes:([0-9,]+)/g)].at(-1)?.[1].split(',').map(Number)??[];
    // Two publications per BB0A picture plus the held final page.
    check(wipes.length===3*75&&wipes.every((v,i)=>v===Math.min(36,Math.floor(i%75/2))),'Three complete 37-picture BB0A wipes');
   }
   if(towerGuard){
    check(casts.some(([id,spell,,hit])=>id===342&&spell===8&&hit),'Natural Breakga hit from 342');
    const fought=actual.shots.filter(s=>s.label==='return'&&s.formation===342);
    check(fought.some(s=>[0,1,2,3].some(i=>buf(s.party)[258+64*i]&64)),'Petrification survives field return');
   }
   return {casts,summons};
  }
  if(towerCalls){
   const actions=await towerActions(),returns=actual.shots.filter(q=>q.label==='return');
   check(actions.summons.length&&returns.length===1&&returns[0].result===64&&actual.entries[0].formation===340,'340 summon and victory');
   const {requests,bus,timerSpreadMs}=await auditJourneyAudio(data,dir,actual,log);
   check(requests.some(q=>q.op===7&&q.arg===7),'Reinforcement sound');
   if(replace!==undefined)check(actions.summons.length===1&&requests.filter(q=>q.op===7&&q.arg===49).length===3,'340 two deaths in the same slot and survivor death');
   report.push({...actions,...(replacementSlot?{romSha256,replace,wait}:{}),frames:actual.frames,timerSpreadMs,apuWrites:bus[6],effects:requests.filter(q=>q.op===7).length,bus});
   continue;
  }
  const locked=shot('tower-lock',187,15,4),unlocked=shot('unlocked',187,15,4);
  check(entrance[196]===176&&locked[228]===entrance[228]&&locked[205]===163&&locked[237]===1&&(locked[160]&16),'No escape consumption, sealed key');
  const after=Buffer.from(locked);after[205]=after[237]=0;after[160]&=239;
  check(after.equals(unlocked)&&after.equals(shot('tower-second',188,15,5)),'E7/F5 and stair');
  let steps;
  if(climb){
   let party=entrance;
   if(!towerBattles)for(const actor of [0,1]){
    const off=sourceUnequip(data,party,actor),job=sourceJobChange(data,off.state,actor,8);
    check(off.result===0x6e&&job.check===0x70,'Thief job '+actor);
    party=sourceMenuClear(data,job.state);
   }
   check(party.equals(buf(get('expedition').state)),'Expedition loadouts and capacity');
   steps=verifyWalk(187,towerPath);
   if(towerGuard){
    const n=actual.commands.filter(s=>buf(s.before)[24]===188).length;
    steps+=verifyWalk(188,ascent[0].path.slice(0,n));
    const end=buf(get('guard-end').state),before=buf(actual.shots.filter(s=>s.label==='return').at(-1).party);
    check([0,1,2,3].every(i=>!(end[258+i*64]&64))&&end[232]===before[232]-1,'Field cure consumes one Soft');
    const actions=await towerActions();
    check(actual.shots.filter(s=>s.label==='return').every(s=>s.result===64),'Victory on the way to 342');
    const {requests,bus,timerSpreadMs}=await auditJourneyAudio(data,dir,actual,log);
    check(requests.some(q=>q.op===7&&q.arg===(154&127)),'Breakga sound');
    const pixels=await auditPictures();
    report.push({steps,...actions,pixels,frames:actual.frames,timerSpreadMs,apuWrites:bus[6],effects:requests.filter(q=>q.op===7).length,bus});
    continue;
   }
   for(const [i,f] of ascent.entries()){
    steps+=verifyWalk(f.map,f.path);
    const id=ascent[i+1]?.map??203,p=g.properties[id+256];
    shot('above-'+f.map,id,p[0]&31,p[1]&31);
   }
   steps+=verifyWalk(203,'UUUUUULLUUUURRUU');
   shot('mirror-front',203,9,8);shot('mirror-end',204,7,28);
   check(actual.shots.filter(q=>q.label.startsWith('mirror-text-')).map(q=>q.label.slice(12)).join()==='68,69,70,71,72,73,74,75,76,149,77,78','Mirror F1 order');
  }else{
   const parent=shot('tower-parent',187,15,3);
   check(!parent[205]&&!(parent[160]&16)&&!buf(get('tower-parent').part1)[0],'Retain seal removal on pop');
   steps=verifyWalk(187,towerPath+towerReturn)+verifyWalk(188,'UD');
  }
  const rolls=actual.commands.map(s=>buf(s.after)).filter(a=>a[10]===32).map(a=>256+a[77]);
  check(rolls.length>0&&rolls.join()===actual.entries.map(e=>e.formation).join()&&actual.entries.every(e=>e.terrain===79),'Tower random formations');
  const {bus,requests,timerSpreadMs}=await auditJourneyAudio(data,dir,actual,log);
  for(const [op,arg] of [[2,g.properties[443][10]],[7,92],[7,3],[7,19],[7,20]])check(requests.some(q=>q.op===op&&q.arg===arg),'Tower audio '+arg);
  const restored=actual.shots.filter(s=>s.label==='return');
  check(restored.length===rolls.length&&restored.every((s,i)=>s.formation===rolls[i]&&[2,64].includes(s.result)),'Return after each encounter');
  if(towerBattles){
   check(restored.every(s=>s.result===64),'Win every random battle during ascent');
   const spent=restored.some((s,i)=>s.formation===343&&buf(s.party)[382]<buf(actual.entries[i].party)[382]);
   check(spent,'Spend level-eight MP against formation 343');
  }
  const escapes=auditFlee(data,log);
  check(escapes.map(e=>e.formation).join()===restored.filter(s=>s.result===2).map(s=>s.formation).join(),'Escape picture order');
  if(climb){
   const songs=requests.filter(q=>q.op===2).map(q=>q.arg);
   check(songs.slice(-13).join()==='61,5,5,31,31,36,36,5,5,6,6,37,37','Mirror F8 and E8CE songs');
  }
  const pixels=await auditPictures();
  report.push({pass,targets,steps,...(towerBattles?await towerActions():{}),encounters:rolls,escapes:escapes.length,frames:actual.frames,pixels,timerSpreadMs,apuWrites:bus[6],effects:requests.filter(q=>q.op===7).length,bus});
  continue;
 }
 if(northGate){
  const s=buf(start.state),gate=get('northern-entry'),exit=get('labyrinth-exit');
  const tile=r.cells[(r.y+1)*256+r.x],index=g.properties[442][11]&63;
  check(s.equals(expected)&&s[15]===0&&xy(start).join()===xy(exit).join()&&
   xy(exit).join()===[r.exits[index],r.exits[index+64]].join()&&r.gates[r.collision[2*tile+1]]===185,'North landing and gate');
  const landing=(label,id)=>{
   const q=get(label),p=g.properties[id+256],f=buf(q.field);
   check(!q.world&&f[24]===id&&((f[0]+7)&63)===(p[0]&31)&&((f[1]+7)&63)===(p[1]&31),'Northern gate '+label);
  };
  landing('northern-entry',185);
  const {originalTreasure}=await import('./treasure-source.mjs');
  const {requests,bus,timerSpreadMs}=await auditJourneyAudio(data,dir,actual,log);
  if(!pass){
   const wins=actual.shots.filter(s=>s.label==='return'&&s.result===64);
   check(actual.entries.length>0&&wins.length===actual.entries.length,'Northern natural encounters won');
   if(northJobs){
    const job=northKit?9:1,party=buf(gate.state),actor=party[14]>>6;
    const empty=sourceUnequip(data,party,actor),change=sourceJobChange(data,empty.state,actor,job);
    const clean=sourceMenuClear(data,change.state);
    const ready=northKit?sourceEquip(data,clean,actor,3,16):{state:clean};
    check(actor===1&&empty.result===0x6e&&change.check===0x70&&ready.state.equals(buf(get('new-leader').state)),'Indoor equipment and job change');
    const {livePartyAssets,livePartyOriginal}=await import('./live-party-source.mjs');
    const {live_party_patterns:patterns}=livePartyAssets(data);
    for(const e of actual.entries){
     const active=buf(e.party);
     if(e.type===136)active[512+party[14]+15]^=1;
     const live=livePartyOriginal(data,active),status=live.normalized[actor*2];
     // AA00 selects the current job's second tile block after death.
     // The field job persists even when the leader has fallen.
     const variant=status&4?44:status&1?45:status&128?22+job:job;
     if(northKit)check(active[515+party[14]]===66&&active[516+party[14]]===1,'Scholar right hand through battle');
     check(active[256+party[14]]===job&&buf(e.leaderEntry.tiles).equals(patterns.subarray(variant*224,(variant+1)*224)),
      'AA00 leader tiles at command input '+variant);
     const record=live.records.subarray(party[14],party[14]+64);
     check(record.equals(buf(e.leaderEntry.record)),'AA16 live leader record '+e.formation);
    }
    check(buf(exit.state)[256+party[14]]===job,'Changed job after leaving the dungeon');
   }
   landing('labyrinth-reverse',151);landing('labyrinth-last',186);landing('labyrinth-north',185);
   const steps=verifyWalk(185,stairs[11])+verifyWalk(151,'U')+verifyWalk(186,stairs.slice(8,11).join(''));
   check(steps===75&&requests.filter(q=>q.op===7&&q.arg===63).length>=2,'North walk and both sounds');
   for(const [x,item] of [[11,29],[21,5]]){
    const label='box-'+x,before=get(label+'-before'),after=get(label+'-after');
    const ref=originalTreasure(data,buf(before.state),3,186,x,16);
    check(ref?.state.equals(buf(after.state))&&ref.item===item&&ref.text===345&&ref.tile===125&&
     actual.shots.some(s=>s.label===label+'-notice')&&!originalTreasure(data,buf(get('labyrinth-north').state),3,185,x,16),'Northern F549 '+x);
   }
   const shot=buf(exit.state);shot[20]=serial;
   expected=sourceSeal(data,shot,[3,0,r.x-7,r.y-7]);
   check(expected.equals(buf(get('saved').state))&&expected.equals((await fs.readFile(output+'.srm')).subarray((slot-1)*1024,slot*1024)),'Save on north shore');
  }else{
   for(const x of [11,21])check(!originalTreasure(data,buf(gate.state),3,185,x,16),'Chest persisted across power cycle');
  }
  const pixels=await auditPictures();
  report.push({pass,frames:actual.frames,opened:pass?[]:[29,5],maps:actual.storyShots.map(s=>buf(s.field)[24]),encounters:actual.entries.map(e=>e.formation),pixels,writes:bus[6],timerSpreadMs,bus});
  continue;
 }
 if(fireLoss){
  const last=actual.shots.at(-1),entry=actual.entries.at(-1),room=get('fire');
  check(start.world===1&&buf(start.state).equals(expected)&&buf(room.field)[24]===149&&!(buf(room.state)[35]&64),'Original unmodified cave save');
  check(entry.formation===82&&buf(entry.monsters)[8]===209&&last.label==='fire-defeat'&&!returned&&!get('jobs')&&!get('saved'),'Restart without rewards, job unlock or save');
  const {bus,requests,timerSpreadMs}=await auditJourneyAudio(data,dir,actual,log);
  const dirPng=actual.home+'/Screenshots/';
  const shots=(await fs.readdir(dirPng)).filter(v=>v.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  await fs.copyFile(dirPng+shots[last.shot],out+'/0-fire-defeat.png');
  report.push({pass,targets,defeat:true,encounters:actual.entries.map(e=>e.formation),frames:actual.frames,pixels:0,timerSpreadMs,apuWrites:bus[6],effects:requests.filter(q=>q.op===7).length,bus});
  continue;
 }
 const progress=ride?get(pass?'ashore':'sailed'):moved;
 const begin=xy(start),landing=passage?null:xy(ride?get('ashore'):returned),saved=passage?null:xy(progress);
 const gain=offset=>buf((ride?progress:returned).state).readUIntLE(offset,3)-expected.readUIntLE(offset,3);
 const rewards={gil:gain(28),xp:[259,323,387,451].map(gain)};
 let gate,id,properties,bossDeath,mazeReport,summonDots=0,warpFrames=0;
 check(start.world===1&&buf(start.state).equals(expected)&&begin.every((v,j)=>v===((expected[9+j]+7)&255)),'Slot and camera coordinates');
 const mounted=ride&&pass===0;
 if(ride){
  const v=r.world?7:3,ashore=get('ashore');
  check(buf(start.field)[79]===(pass?v:0)&&buf(ashore.field)[79]===0,'Mount and dismount');
  if(!pass){
   const a=get('aboard'),b=get('sailed');
   check(buf(a.field)[79]===v&&xy(a).join()===xy(b).join(),'Round trip aboard');
   const cpu=stateCpu(data);cpu.banks=[46,61,62,63];cpu.m.set(initial,0x6000);
   cpu.m[0x78]=r.world;cpu.m[0x42]=v;
   cpu.m[0xf5]=buf(a.field)[14];cpu.m[0xf6]=buf(a.field)[15];cpu.m[0xf7]=buf(a.field)[76];
   let battles=0;
   for(const [i,step] of actual.commands.slice(r.world?3:2,r.world?undefined:-1).entries()){
    const f=buf(step.after),prev=cpu.m[0xf7],x=xy(a)[0]-(i&1),y=xy(a)[1];
    cpu.m[0x27]=x-7;cpu.m[0x28]=y-7;
    const t=2*r.cells[256*y+xy(a)[0]-1+(i&1)];
    check(r.collision[t]&64,'Mounted encounter tile');cpu.call(0xbc68);
    check(step.speed===r.travel[v][1]&&f[79]===v&&f[14]===cpu.m[0xf5]&&f[15]===cpu.m[0xf6]&&f[76]===cpu.m[0xf7],'Mounted BC68 '+i);
    if(prev!==cpu.m[0xf7]){
     const entry=actual.entries[battles++];
     check(entry.formation===cpu.m[0x6a]+(r.world?256:0)&&entry.terrain===r.collision[t+1],'Vehicle formation and terrain');
    }
   }
   const wins=actual.shots.filter(s=>s.label==='return'&&s.result===64);
   check(battles===actual.entries.length&&battles>0&&wins.length===battles&&wins.at(-1).party===progress.state,'Natural mounted victory and party restoration');
  }
  if(r.world){
   const cabin=get('cabin-return');
   check(!cabin.world&&buf(cabin.field)[24]===r.gates[0]&&buf(cabin.field)[79]===7&&
    !(buf(cabin.state)[43]&128),'C292 flying entrance and safe landing');
   check(buf(ashore.state).subarray(4,8).join()===[1,...landing,3].join(),'CE parked at world location');
   if(!pass){
    const room=get('cabin'),helm=get('helm');
    check(!room.world&&buf(room.field)[24]===180&&buf(room.field)[79]===0&&
     actual.commands.slice(0,3).every(s=>buf(s.after)[24]===180)&&
     buf(helm.field)[0]-buf(room.field)[0]===3&&actual.shots.some(s=>s.label==='launch'),'C942 through helm dialogue');
   }
  }
  if(!r.world)check(buf(ashore.state)[1]===36&&buf(ashore.state)[2]===24,'Park ship');
 }else{
 if(!pass)check(get('cancelled').state===start.state,'Cancel leaves active state intact');
 id=buf(dungeon.field)[24];properties=g.properties[id+(r.world?256:0)];
 if(floor&&!pass){
  const next=get('next-floor'),back=get('backstairs'),position=s=>[...buf(s.field).subarray(0,2)].map(x=>(x+7)&63).join();
  check(buf(next.field)[24]===(r.world?182:108)&&position(next)===(r.world?'29,28':'26,8'),'Next floor arrival');
  if(deep){
   const lower=get('deeper');
   check(buf(lower.field)[24]===(r.world?183:109)&&position(lower)===(r.world?'1,3':'30,23'),'Third floor arrival');
   if(r.world){
    if(maze){
     const hall=get('maze-lower'),paired=get('maze-paired');
     check(buf(hall.field)[24]===184&&position(hall)==='1,3'&&
      buf(paired.field)[24]===150&&position(paired)==='30,3','184 and 150 paired landings');
     const lowerSteps=verifyWalk(184,stairs[7]);
     if(labyrinth){
      const top=get('labyrinth-exit'),north=get('labyrinth-north'),opened=[];
      for(const [label,map] of [['labyrinth-last',186],['labyrinth-north',185],['labyrinth-reverse',151]]){
       const s=get(label),p=g.properties[map+256];
       check(!s.world&&buf(s.field)[24]===map&&position(s)===[p[0]&31,p[1]&31].join(),'Map property landing '+map);
      }
      const exit=g.properties[442][11]&63,[x,y]=xy(top),tile=r.cells[(y+1)*256+x];
      check(top.world&&x===r.exits[exit]&&y===r.exits[64+exit]&&(r.collision[2*tile]&129)===128&&
       r.gates[r.collision[2*tile+1]]===185&&top.state===north.state,'Northern world exit and C1BB return gate');
      if(chests){
       const {originalTreasure}=await import('./treasure-source.mjs');
       for(const [x,item] of [[11,29],[21,5]]){
        const label='box-'+x,before=get(label+'-before'),after=get(label+'-after');
        const ref=originalTreasure(data,buf(before.state),3,186,x,16);
        check(ref?.state.equals(buf(after.state))&&ref.item===item&&ref.text===345&&ref.tile===125&&
         actual.shots.some(s=>s.label===label+'-notice')&&!originalTreasure(data,buf(north.state),3,185,x,16),'F549 chest and 185 persistence '+x);
        opened.push(item);
       }
      }
      mazeReport={steps:lowerSteps+verifyWalk(186,stairs.slice(8,11).join(''))+verifyWalk(185,stairs[11])+verifyWalk(151,stairs[12]),north:[x,y],opened};
     }
    }
    check(buf(get('maze-back').field)[24]===149&&position(get('maze-back'))==='29,3','183 returns through 149');
    check(buf(get('detour').field)[24]===219&&position(get('detour'))==='10,17'&&
     buf(get('detour-return').field)[24]===148&&position(get('detour-return'))==='15,25','Fifth door keeps the right parent');
   }else{
    check(position(get('closed-rock'))==='25,4'&&position(get('open-rock'))==='25,4','Switch access');
    check(buf(get('passage').field)[24]===110&&position(get('passage'))==='3,11','Opened passage');
    if(fire){
     for(const [label,xy] of [['fire','6,19'],['fire-return','6,14'],['crystal','6,9'],['warp-start','6,6']])
      check(buf(get(label).field)[24]===149&&position(get(label))===xy,'Fire room position '+label);
    }else{
     check(position(get('far-side'))==='22,4','Opened passage return');
     check(buf(get('cave-back').field)[24]===108&&position(get('cave-back'))==='1,15','109 returns through 108');
    }
   }
  }
  if(!passage&&!fire)check(buf(back.field)[24]===(r.world?148:107)&&position(back)===(r.world?'2,4':'0,30'),'Return landing');
 }
 if(!pass&&r.world&&(!fight||reinforce)){
  check(xy(get('east')).join()==='206,49'&&xy(get('west')).join()===begin.join()&&get('east').origin[0]!==start.origin[0],'Cross and restore BG origin');
 }
 if(!passage)check(moved.state===returned.state,'Party intact on the way to save');
 if(earth){
  const room=get('earth'),crystal=get('crystal'),exit=get('earth-exit'),fresh=titan&&!pass;
  const f=s=>buf(s.field),a=s=>buf(s.state);
  check(f(room)[24]===219&&f(room)[0]===3&&f(room)[1]===10&&f(exit)[24]===181&&f(exit)[0]===8&&f(exit)[1]===18,'Earth room door and E2CE return');
  check([1,2,3,4].every(i=>buf(room.part1)[16*i]===(fresh?153:0)),'Guardians follow the original NPC bit');
  check(f(crystal)[0]===3&&f(crystal)[1]===4&&a(crystal)[39]&4&&!(a(crystal)[179]&2),'Earth crystal contact and consumed trigger');
  check(actual.entries.filter(e=>e.formation===364).length===+fresh,'Exactly one Titan before progress, none on return');
  if(fresh){
   const entry=actual.entries.find(e=>e.formation===364);
   check(entry.terrain===15&&buf(entry.monsters)[8]===217&&buf(entry.party)[39]&4&&!(buf(entry.party)[179]&2),'F5 and F2 before F7');
   check(get('titan-return').state===actual.shots.find(s=>s.label==='return'&&s.formation===364&&s.result===64)?.party,'Successful battle and F8 resume');
   check(!(a(crystal)[33]&8)&&(a(get('jobs'))[33]&8)&&get('jobs').text===79,'F1 43, F1 4F and job flag');
  }
  const before=a(fresh?get('jobs'):crystal),after=a(get('restored')),cpu=stateCpu(data);
  cpu.banks=[58,59,62,63];cpu.m.set(before,0x6000);cpu.m[0x71]=0xe8;
  for(const pc of [0xb7b0,0xb881,0xb862])cpu.call(pc);
  check(after.subarray(256,512).equals(cpu.m.subarray(0x6100,0x6200))&&get('restored').text===775,'Repeated crystal HP MP and status masks');
  check(actual.entries.length===+fresh&&returned.state===get('restored').state,'Room exit retains results');
  if(fresh){
   const row=rewardTables(data).victory_rows.subarray(217*6,218*6);
   const eligible=rewards.xp.map((_,i)=>!(a(get('titan-return'))[258+64*i]&192));
   const perMember=Math.floor(row.readUInt16LE(0)/eligible.filter(Boolean).length);
   check(rewards.gil===row.readUInt16LE(2)&&rewards.xp.every((v,i)=>v===(eligible[i]?perMember:0)),'BC29 Titan rewards');
  }else check(rewards.gil===0&&rewards.xp.every(x=>x===0),'No duplicate rewards');
 }else if(!pass&&(fight||floor)){
  if(paired){
   if(flee){
    verifyWalk(id,stairs[0]+stairs[2]+'U');
    verifyWalk(108,stairs[1]);
   }else verifyWalk(id,inside+(r.world?'D':'U'));
   const rolls=actual.commands.filter(s=>buf(s.after)[10]===32);
   check(rolls.length===actual.entries.length,'One battle per successful BDB9 roll');
   for(const [i,entry] of actual.entries.entries()){
    const step=buf(rolls[i].after),original=encounterEntryOriginal(data,entry.formation,entry.seed,buf(entry.party));
    const profile=catalog.profiles.find(p=>p.profile===entry.profile);
    check(step[23]===r.world&&(step[24]===id||(flee&&step[24]===108))&&entry.formation===step[77]+(r.world?256:0)&&
     entry.terrain===sourceCatalog.terrainByFormation[entry.formation]&&entry.type===original.type&&
     buf(entry.counts).equals(Buffer.from(original.counts))&&profile?.key.join()===[entry.formation,...original.counts,+(original.type===136)].join(),
     'Paired region, roll and battle layout '+i);
   }
  }
  if(outside){
   const cpu=stateCpu(data);cpu.banks=[46,61,62,63];cpu.m[0x78]=r.world;
   let x=r.x,y=r.y,battles=0;
   for(const [i,key] of [...outside].entries()){
    cpu.m[0x27]=(x-7)&255;cpu.m[0x28]=(y-7)&255;
    x+=(key==='R')-(key==='L');y+=(key==='D')-(key==='U');
    const t=2*r.cells[y*256+x],f=buf(actual.commands[i].after),prev=cpu.m[0xf7];
    check((r.collision[t]&193)===64,'Walkable encounter cell');
    cpu.call(0xbc68);
    check(f[14]===cpu.m[0xf5]&&f[15]===cpu.m[0xf6]&&f[76]===cpu.m[0xf7],'BC68 step '+i);
    if(prev!==cpu.m[0xf7]){
     const entry=actual.entries[battles++];
     if(terrain7)check(entry.terrain===7,'Alternate outdoor terrain');
     check(entry.formation===cpu.m[0x6a]+(r.world?256:0)&&entry.terrain===r.collision[t+1],'BD4D and C19D');
    }
   }
   check(battles===actual.entries.length&&xy(get('post-battle')).join()===[x,y].join(),'Resume on encounter cell');
  }
  if(reinforce){
   const revealed=actual.shots.filter(s=>s.label.startsWith('reveal-'));
   check(actual.entries[0].formation===327&&revealed.length>0&&revealed.length===actual.journeyTurns.length,'Actual Great Demon reinforcement');
   const frames=[...log.matchAll(/world-reveals:([0-9,]+)/g)].at(-1)?.[1].split(',').map(Number);
   check(frames?.length===77*revealed.length&&frames.every((v,i)=>v===i%77+1),'Every B96F publication');
   for(const [i,s] of revealed.entries()){
    const first=actual.shots.find(a=>a.label==='calling-'+i),slots=buf(actual.journeyTurns[i]);
    check(s.frames-first.frames>=76&&slots[1]>0&&slots[1]<=3&&slots[14]===slots.subarray(0,8).filter(v=>v!==255).length,'B96F and live type table');
   }
  }
  const won=actual.shots.filter(s=>s.label==='return'&&s.result===64);
  if(flee||fire){
   const exits=actual.shots.filter(s=>s.label==='return');
   check(exits.length===actual.entries.length&&exits.length>0,'Every battle has a field return');
   for(const [i,exit] of exits.entries()){
    const entry=actual.entries[i];
    check(exit.formation===entry.formation&&[2,64].includes(exit.result),'Exit outcome and matching formation');
    if(exit.result===2){
     const before=buf(entry.party),after=buf(exit.party);
     check(before.subarray(27,31).equals(after.subarray(27,31)),'No CP or gil on escape');
     for(let p=256;p<512;p+=64){
      check(before.readUIntLE(p+3,3)===after.readUIntLE(p+3,3)&&before[p+1]===after[p+1],'No growth on escape');
      check(before.readUInt16LE(p+16)===after.readUInt16LE(p+16),'No job rank or points on escape');
     }
    }
   }
   if(flee)check(exits[0].formation===35&&exits[0].result===2&&exits.at(-1).party===returned.state,'Escape 35 and resume exploration');
   if(fire){
    const entry=actual.entries.at(-1),exit=exits.at(-1),before=buf(entry.party),win=buf(exit.party);
    const room=get('fire'),post=get('fire-return'),jobs=get('jobs'),heal=get('restored'),warp=get('warp-start');
    check(buf(room.part1)[16]===160&&!(buf(room.state)[35]&64)&&!(buf(room.state)[33]&2),'Fire room original pre-battle state');
    check(actual.shots.some(s=>s.label==='fire-guard-0')&&actual.entries.filter(e=>e.formation===82).length===1&&
     entry.formation===82&&entry.terrain===15&&buf(entry.monsters)[8]===209&&exit.result===64,'One Salamander victory');
    const {reveal:expectedRise,fallHashes}=catalog.profiles.find(q=>q.profile===entry.profile);
    const rise=[...log.matchAll(/world-rise:([0-9:,]+)/g)].slice(-8).flatMap(m=>m[1].split(','));
    check(rise.length===160&&expectedRise.length===160&&
     rise.every((s,i)=>s===(i+1)+':'+expectedRise[i]),'Every B909 tile and palette index '+rise.length+'/'+rise.findIndex((s,i)=>s!==(i+1)+':'+expectedRise[i]));
    // BB44 restores the party on a separate OAM publication. During
    // that handoff the last (fully erased) boss page is still visible.
    const lines=[...log.matchAll(/world-fall:(\d+):(\d+):([0-9:,]+)/g)];
    const seen=Number(lines.at(-1)?.[2]),batches=lines.slice(-Math.ceil(seen/20));
    check([160,161].includes(seen)&&batches.every(m=>m[1]==='1'&&Number(m[2])===seen),'One BB72 wait before BEA4');
    const fall=batches.flatMap(m=>m[3].split(','));
    check(fall.length===seen&&fallHashes?.length===160,'All BEA4 tile and palette hashes');
    const mismatch=fall.findIndex((s,i)=>{const step=Math.min(i,159);return s!==step+':'+fallHashes[step];});
    check(mismatch===-1,'BEA4 tile or palette mismatch at '+mismatch);
    bossDeath={initialWaits:1,pictures:fallHashes.length,restoredPages:seen-160};
    check((before[35]&64)&&(before[148]&1)&&!(before[151]&128)&&!(before[147]&128),'F2 sets progress before F7 without preempting F5');
    // The returned party already owns rewards, but not the visibility
    // changes. Replay both F4s and the preceding F5 from the exact F7 PC.
    const cpu=stateCpu(data),m=cpu.m,stateOf=s=>buf(s.state);
    cpu.banks=[58,59,62,63];m.set(win,0x6000);
    for(const [pc,arg] of [[0xb6ef,160],[0xb6ea,191],[0xb6ea,159]]){m[0x71]=arg;cpu.call(pc);}
    check(!buf(post.part1)[16]&&stateOf(post).equals(m.subarray(0x6000,0x6400)),'F5/F4 visibility after F7');
    const row=rewardTables(data).victory_rows.subarray(209*6,210*6);
    const eligible=[258,322,386,450].map(off=>!(win[off]&192)),xp=Math.floor(row.readUInt16LE(0)/eligible.filter(Boolean).length);
    const gain=off=>win.readUIntLE(off,3)-before.readUIntLE(off,3);
    check(gain(28)===row.readUInt16LE(2)&&eligible.every((alive,i)=>gain(259+64*i)===(alive?xp:0)),'BC29 fire rewards');
    check(!(stateOf(get('crystal'))[33]&2)&&jobs.text===31&&(stateOf(jobs)[33]&2)&&heal.text===0x249,'Fire job switch and subsequent dialogue');
    m.set(stateOf(jobs),0x6000);m[0x71]=0xe8;
    for(const pc of [0xb7b0,0xb881,0xb862])cpu.call(pc);
    check(stateOf(heal).equals(m.subarray(0x6000,0x6400)),'Fire crystal HP, MP and status masks');
    const direction=buf(warp.field)[4],ref=fireWarpAssets(data,8);
    check(direction===1&&buf(actual.warpTiles).equals(ref.tiles),'Turn upward into the original EF 0D pattern set');
    // FF46 owns the presentation boundary. Debugger frame stops
    // independently check physical OAM but can miss a DMA between stops.
    const records=[...log.matchAll(/world-stars:(\d+):([0-9:,]+)/g)];
    const count=Number(records.at(-1)?.[1]);
    const stars=records.slice(-Math.ceil(count/20)).flatMap(m=>m[2].split(','));
    check(count>=112&&stars.length===count,'Complete warp DMA trace '+count);
    const hashes=ref.oam.map(page=>page.reduce((h,b)=>(h*33+b)>>>0,0));
    for(const line of stars){
     const [clock,hash]=line.split(':').map(Number);
     if(warpFrames<112&&clock===warpFrames+1&&hash===hashes[warpFrames])warpFrames++;
     else check(warpFrames>0&&[warpFrames,warpFrames+1].includes(clock)&&hash===hashes[warpFrames-1],'Warp DMA '+line+' after '+warpFrames);
    }
    check(warpFrames===ref.oam.length&&warpFrames===112,'All EF 0D pages '+warpFrames);
    const observed=actual.warpPages;
    check(observed.length>=112&&observed.at(-1).clock===112&&buf(observed.at(-1).oam).equals(ref.oam[111]),'Physical OAM through final warp frame');
    for(const {clock,oam} of observed){
     const page=buf(oam);
     if(clock===1&&!page.equals(ref.oam[0]))continue;
     check([clock-1,clock-2].some(i=>i>=0&&page.equals(ref.oam[i])),'Warp LCD sample '+clock);
    }
    m.set(stateOf(warp),0x6000);m[0x71]=126;cpu.call(0xb6e0);
    check(stateOf(returned).equals(m.subarray(0x6000,0x6400)),'Fire warp preserves party and sets switch 126');
    m[0x71]=15;cpu.call(0xb750);segment(cpu,0xe2da,0xe2f5);
    check(landing.join()===[m[0x27]+7,m[0x28]+7].join(),'Explicit F9 world coordinates');
   }
  }else{
   check(actual.entries.length>0&&won.length===actual.entries.length&&won.at(-1).party===returned.state,'Natural victory through world return');
   check(rewards.gil>0&&rewards.xp.every(x=>x>0),'Party earned gil and experience');
  }
 }else check(!actual.entries.length&&returned.state===start.state,'No encounter or duplicate award on short return');

 if(!pass&&reinforce){
  const files=await fs.readdir(actual.home+'/Screenshots/');
  const pictures=files.filter(n=>n.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  const {owner,base}=deathOwnership(data,{formation:327,counts:[1,0,0,0],terrain:84,reserve:true,back:actual.entries[0].type===136});
  let before,lastScan;
  for(const s of actual.shots.filter(s=>/^(calling|reveal|resident)-/.test(s.label))){
   const path=out+'/'+s.label+'.png';
   await fs.copyFile(actual.home+'/Screenshots/'+pictures[s.shot],path);
   if(s.label==='calling-0')before=screenshotRgb(await fs.readFile(path));
   if(s.label==='reveal-0')lastScan=screenshotRgb(await fs.readFile(path));
   if(s.label!=='resident-0')continue;
   check(before&&lastScan,'B96F publication order');
   const pixels=screenshotRgb(await fs.readFile(path));
   // BAA2's two visible enemies. Empty rear columns may contain party OBJ.
   for(let i=0;i<owner.length;i++)if(owner[i]&192){
    const color=residentColor(base.words[(i/160|0)*448+i%160]);
    const at=(i+16*160)*3;
    // B9A7 changes only 84 lines. At the transition the extra four
    // projected rows may still show the previously published page.
    check(color.every((v,j)=>v===lastScan[at+j])||
     (i>=84*160&&color.every((_,j)=>before[at+j]===lastScan[at+j])),'B9A7 last scan '+i);
    check(color.every((v,j)=>v===pixels[at+j]),'B96F enemy dot '+i);
    summonDots++;
   }
  }
  check(summonDots===1435,'Great Demon and clone coverage');
 }
 const gateStep=actual.commands.find(s=>buf(s.after)[10]===128);
 gate=xy({...start,field:gateStep.after});const t=r.cells[gate[1]*256+gate[0]];
 check((r.collision[2*t]&129)===128&&r.gates[r.collision[2*t+1]]===id&&id===(r.world?181:107),'C6A1 → C1BB gate lookup');
 check(dungeon.world===0&&[0,1].every(i=>((buf(dungeon.field)[i]+7)&63)===(properties[i]&31)),'9329 entrance');
 const exit=properties[11]&63;
 if(!passage)check(landing.every((v,i)=>v===(r.world?r.exits[exit+i*64]:gate[i])),'E28B or E2CE exit');
 if(!passage)check(saved.join()!==landing.join()&&xy(get('unsaved')).join()!==saved.join(),'Walk before and after save');
 }
 if(!passage){
 const prior=expected;
 const snapshot=buf(progress.state);snapshot[20]=serial;
 expected=sourceSeal(data,snapshot,[r.world,mounted?(r.world?7:3):0,(saved[0]-7)&255,(saved[1]-7)&255]);
 const battery=await fs.readFile(output+'.srm'),at=(slot-1)*1024;
 if(paired){
  const pos=(neighbor.slot-1)*1024;
  check(battery.subarray(pos,pos+1024).equals(neighbor.state),'Other world save changed');
 }
 check(battery.length===32768&&battery.subarray(at,at+1024).equals(expected)&&sourceValid(data,expected,slot),'AE5C/AE97 and disk SRAM');
 check(buf(get('saved').state).equals(expected)&&(ride||get('closed').state===get('saved').state),'Verified acknowledgement');
 if(pass){
  check(battery.subarray(at+4096,at+5120).equals(prior),'Previous verified generation');
  const first=await fs.readFile(out+'/result0.json.srm');
  check(battery.every((v,i)=>v===first[i]||(i>=at&&i<at+1024)||(i>=at+4096&&i<at+5120)),'Other battery slots untouched');
  const recovery=JSON.parse(await fs.readFile(out+'/result2.json'));
  check(recovery.done&&recovery.boots===1&&recovery.romSha256===romSha256&&buf(recovery.storyShots[0].state).equals(prior),'Fresh boot with corrupt primary');
  await auditJourneyAudio(data,dir,recovery,await fs.readFile(out+'/result2.json.audit.log','utf8'));
 }
 serial=serial>=99?1:serial+1;
 }
 const {bus,requests,timerSpreadMs}=await auditJourneyAudio(data,dir,actual,log);
 const escapes=auditFlee(data,log),ran=actual.shots.filter(s=>s.label==='return'&&s.result===2);
 check(escapes.length===ran.length&&escapes.every((e,i)=>e.formation===ran[i].formation),'Escape publications and results');
 const salvos=[],observed=new Map([...log.matchAll(/world-salvo:(\d+):(\d+):(\d+):(\d+):(\d+)/g)].map(m=>[Number(m[1]),m.slice(2).map(Number)]));
 const mountedBattles=ride&&r.world?actual.entries:[];
 check(observed.size===mountedBattles.length,'One cannon script per Invincible encounter, none on foot or at sea');
 if(ride&&r.world){
  for(const [op,arg]of [[2,33],[7,62]])check(requests.some(q=>q.op===op&&q.arg===arg),'Cabin music and ladder sound');
  check(requests.filter(q=>q.op===7&&q.arg===0).length>=mountedBattles.length,'84C9 cannon sound');
 }
 const tiles=mountedBattles.length?cannonResources(data).tiles:null;
 for(const [i,a]of mountedBattles.entries()){
  const party=buf(a.party),entry=encounterEntryOriginal(data,a.formation,a.seed,party,7);
  const ref=cannonReference(data,entry,party),shot=label=>actual.shots.find(s=>s.label===label+'-'+i);
  const start=shot('projectile'),got=start.salvo,blast=shot('explosion'),damage=shot('salvo-damage');
  check(buf(a.counts).equals(Buffer.from(entry.counts))&&a.type===entry.type,'87BE mounted formation');
  check(buf(got.rng).equals(Buffer.from([entry.rng[0],...ref.counters]))&&buf(got.records).equals(ref.records),'A487 RNG and full enemy records');
  check(buf(got.state).subarray(48,80).equals(ref.numbers)&&buf(got.tiles).equals(tiles),'Every damage slot and projectile tile');
  check(observed.get(i+1)?.join()===[ref.frames,32,ref.hash,0].join(),'84C9 OAM, order and number duration '+observed.get(i+1)+' vs '+ref.hash);
  check(buf(damage.numerals.tiles).equals(numerals),'Restore all three numeral sets before damage');
  check(buf(damage.numerals.rng).equals(Buffer.from([entry.rng[0],...ref.after])),'8608 final random stream');
  check(start.frames<blast.frames&&blast.frames<damage.frames&&damage.frames<shot('salvo-menu').frames,'Projectile, explosion, numbers, input');
  salvos.push({formation:a.formation,frames:ref.frames,objects:ref.objects,hash:ref.hash,
   damage:Array.from({length:8},(_,n)=>ref.numbers.readUInt16LE(n*2)).filter(n=>n!==65535)});
 }
 if(earth){
  check(requests.some(q=>q.op===2&&q.arg===54),'Earth room BGM');
  if(titan&&!pass){
   let pos=-1;
   for(const [op,arg]of [[2,54],[7,92],[2,42],[2,7],[2,54],[5,127],[2,23],[4,126],[2,2]]){
    pos=requests.findIndex((q,i)=>i>pos&&q.op===op&&q.arg===arg);
    check(pos>=0,'Titan sound order '+op+'/'+arg);
   }
  }
 }
 let lavaSteps=0;
 if(deep&&!r.world&&!pass){
  const cpu=stateCpu(data);cpu.banks=[58,59,62,63];
  for(const [i,step] of actual.commands.entries()){
   const f=buf(step.after);
   if(f[24]===255)continue;
   const lava=(f[8]&8)&&!f[9];
   if(lava)lavaSteps++;
   // Sample immediately after the last pixel, before a possible battle.
   cpu.m.set(buf(step.partyBefore),0x6000);cpu.m[0x34]=f[5];
   cpu.call(0xa0b1);
   if(lava)cpu.call(0xa09b);
   check(buf(step.partyAfter).subarray(256).equals(cpu.m.subarray(0x6100,0x6200)),'Field damage at step '+i);
  }
  const sounds=arg=>requests.filter(q=>q.op===7&&q.arg===arg).length;
  check(lavaSteps>0&&sounds(64)>=lavaSteps,'A09B lava sounds');
  check(sounds(3)>=2&&sounds(88)>=(fire?1:2),'Cave switch and tremor sounds');
  if(fire){
   bossDeath.sounds=sounds(60);
   check(bossDeath.sounds===20,'BED8 sound for each of 20 death blocks');
   let pos=-1;
   for(const [op,arg]of [[2,54],[2,61],[2,42],[2,7],[2,54],[5,127],[2,23],[4,126],[7,92],[7,20],[2,r.song]]){
    pos=requests.findIndex((q,i)=>i>pos&&q.op===op&&q.arg===arg);
    check(pos>=0,'Fire sound order '+op+'/'+arg);
   }
  }
 }
 if(mazeReport?.opened.length)check(requests.filter(q=>q.op===7&&q.arg===63).length>=mazeReport.opened.length,'Treasure sounds');
 if(!pass&&reinforce)check(requests.some(q=>q.op===7&&q.arg===7),'B87E reinforcement sound');
 for(const [op,arg]of ride?[[2,r.travel[r.world?7:3][3]],[7,r.travel[r.world?7:3][4]&127],[2,r.song],[7,23]]:[[2,r.song],[7,19],[2,properties[10]],[7,20],[7,23]])check(requests.some(q=>q.op===op&&q.arg===arg),'Source music/effect '+arg);
 const pixels=await auditPictures();
 report.push({pass,...(paired?{romSha256,world:r.world,slot,profiles:catalog.profiles.length}:{}),targets,escapes,salvos,summonDots,warpFrames,bossDeath,mazeReport,growthProbe:growth||undefined,reinforcements:actual.journeyTurns.length,begin,gate,id,landing,saved,rewards,encounters:actual.entries.map(e=>e.formation),serial:passage?null:expected[20],frames:actual.frames,pixels,lavaSteps,timerSpreadMs,apuWrites:bus[6],effects:requests.filter(q=>q.op===7).length,bus});
}
await fs.writeFile(out+'/verified.json',JSON.stringify(report,null,2));console.log(report);

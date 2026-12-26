import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {auditFlee} from './battle-menu-motion.mjs';
import {input,ROOT,hash,check} from './source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {cannonReference,cannonResources} from './battle-opening-source.mjs';
import {bindWorld,fireWarpAssets} from './world-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {rewardTables,victoryReference} from './battle-victory-source.mjs';
import {sourceSeal,sourceValid,stateCpu,segment} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {effectsAssets} from './battle-effects-assets.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {makeObjectAssets} from './object-assets.mjs';
import {fieldOam,fieldPixels} from './exploration-pixels.mjs';
import {deathOwnership} from './battle-death-resources.mjs';
import {residentColor} from './battle-resident-bg.mjs';
import {screenshotRgb} from './map-pixels.mjs';
const {data,local}=await input();
const batteryInput=await fs.readFile(process.argv[2]),probes=process.argv.includes('--vehicles');
const growth=process.argv.includes('--fire-growth'),fireLoss=process.argv.includes('--fire-loss');
check([growth,fireLoss,process.argv.includes('--fire')].filter(Boolean).length<=1,'Choose one fire room route');
const flee=process.argv.includes('--flee'),fire=growth||fireLoss||process.argv.includes('--fire'),maze=process.argv.includes('--maze');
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
const {file:baseFile,bytes,state,counter,region:r,slot,symbols:all}=await bindWorld(data,batteryInput,Number(process.argv[3]),{write:false});
const symbols=Object.fromEntries(Object.entries(all).filter(([k])=>k.startsWith('_')).map(([k,v])=>[k.slice(1),v]));
const longFlight=process.argv.includes('--long-flight');
check(!longFlight||r.world===3,'Long flight requires the surface cartridge');
const ride=longFlight||process.argv.includes('--ride'),floor=flee||deep||process.argv.includes('--floor');
check(!passage||!r.world&&!ride,'Passage check requires the cave slot');
check(!flee||(!ride&&!r.world&&!deep),'Flee test uses the first four steps of 108');
check(!fire||(!r.world&&!ride&&!passage),'Fire room requires the cave slot');
check(!maze||(r.world===3&&!ride&&!passage),'Maze requires the surface slot');
const there=r.world?'UUUULLULLLLLUUUUUUUUUUUUUUUURRRRRRRUUUUULLLLLLLLLLLLLU':'DDDLDDDDDLLLLLULLLDDDDDDDDLLLLLLDLLDDDDDDLDDLLLLLLUUULLDD';
const stairs=floor?[there,r.world?'DD':'DU',r.world?'RRRRRRRRRRRRRDDDDDLLLLLLLDDDDDDDDDDDDDDDDRRRRRDRRDDDD':'UURRDDDRRRRRRRUUUUUUUURRURRRRRRUUUUUUUURRRDRRRRRRUUUUUUUU']:undefined;
const west=process.argv.includes('--west'),terrain7=process.argv.includes('--terrain7');
const trail='L'.repeat(23)+'U'+'L'.repeat(9)+'D'.repeat(7)+'LDLDLLL';
const opposite={L:'R',R:'L',U:'D',D:'U'};
const reverse=s=>[...s].reverse().map(d=>opposite[d]).join('');
if(deep){
 const down=r.world?'UUUULLLLLLLDDDLLLLUUUUUUUULLLLLLLLDDDDDDDDLLLLLLLLLUUUUUUUUUUUUUUUURRRRRRRRRRRRRUUURRRRUUUUURRRRRRRRRRRR':'DDRRUUUUUUULLLLLLLLDDDLDDDDDLLLLLLLUUUULLLLDDLLDDDDLLLLLDD';
 const walk=r.world?'LLLLLLLLLLLDDDDDLLLLDDDLLLLLLLLLLLLLDDDDDDDDDDDDDDDDRRRRRRRRRUUUUUUUURRRRRRRRDDDDDDDDRRRRUUURRRRRRRDDDDDD':'DDLDLDLLLULLLLUUUUUUURRUUUUUUUUUURUUURUU';
 stairs.push(down,walk,reverse(walk),reverse(down));
}
if(flee)stairs[1]='DDRRLLUU';
if(maze){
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
const dir=ROOT+'/build/'+(r.world?'scene-surface':'scene-world'),runner=ROOT+'/build/world-runner'+(probes?'-vehicles':growth?'-growth':fireLoss?'-loss':fire?'-crystal':flee?'-cave':''),out=dir+(flee?'/flee-'+wait+'-':fire?(growth?'/fire-growth-':fireLoss?'/fire-loss-':'/fire-')+wait+'-':maze?'/maze-'+wait+'-':passage?'/passage-'+wait+'-':deep?'/deep-'+wait+'-':titan?'/titan-':earth?'/earth-':probes?'/probes-':longFlight?'/flight-':ride?'/ride-':floor?(wait?'/stairs-'+wait+'-':'/floor-'):terrain7?'/terrain7-':west?'/west-':outside?'/outside-':reinforce?'/reinforce-'+wait+'-':fight?'/route-':'/walk-')+r.world;
await fs.mkdir(out,{recursive:true});
// Each process reboots the same cartridge three times. A concurrent route
// must never replace that file between the battery save and resume.
const rom=out+'/'+baseFile.split('/').at(-1);
if(!process.argv.includes('--reuse'))await fs.writeFile(rom,bytes);
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua',romSha256=hash(bytes);
const audit='local journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).filter(([,v])=>v>=0xc000&&v<=65535).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
const reuse=process.argv.includes('--reuse');
await fs.writeFile(out+'/verified.json',JSON.stringify({verified:false,romSha256}));
const home=reuse?null:await fs.mkdtemp(ROOT+'/.local/mesen-world-');
const inside=fight&&!outside?(r.world?'UD'.repeat(8):'DU'.repeat(31)):undefined;
const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
const run=async args=>{
 try{const x=await promisify(execFile)(local.dotnet,args,{cwd:ROOT,env,maxBuffer:8e6,timeout:2400000});console.log(x.stdout);}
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
for(let worldBoot=0;worldBoot<(passage||fireLoss?1:3)&&!reuse;worldBoot++){
 const config=out+'/boot'+worldBoot+'.json',output=out+'/result'+worldBoot+'.json';
 const path=home+'/Saves/'+rom.split('/').at(-1).replace('.gbc','.srm');
 if(worldBoot===2){
  // Corrupt only this isolated test cartridge after two verified generations.
  const test=await fs.readFile(path);test[(slot-1)*1024+256]^=1;await fs.writeFile(path,test);
 }
 await fs.writeFile(config,JSON.stringify({worldBoot,ride,longFlight,deep,run:flee,fire,fireLoss,maze,passage,earth,titan,stairs,inside,outside,wait,reinforce,journey:r.world?'amon':'hein',dll:local.mesenCore,home,rom,symbols,romSha256,auditPath,audit,output}));
 await run([runner+'/VerifyDungeon.dll',config]);
 if(!passage&&!fireLoss)await fs.copyFile(path,output+'.srm');
}
const {groups:g}=makeObjectAssets(data,makeMapAssets(data,{verify:false}),{verify:false});
// Check the linked, relocated assets, including the rear formation for
// every size. A missing hand or clipped 4-digit anchor is a build failure.
const catalog=JSON.parse(await fs.readFile(dir+'/encounter-resources.json'));
const linked=(name,n)=>{
 const addr=all['_'+name],at=(addr>>>16)*16384+(addr&16383);
 check(addr&&(addr&16383)+n<=16384,'Bank-local '+name);
 return bytes.subarray(at,at+n);
};
const anchors=linked('effect_anchors',16*(4+catalog.profiles.length)),hands=linked('live_menu_anchors',24*catalog.profiles.length);
let targets=0;
for(const p of catalog.profiles)for(const [i,t] of p.types.entries()){
 if(t===255&&!(p.reserve&&i<6))continue;
 const a=p.profile*16+2*i,h=(p.profile-4)*24+2*i;
 check(anchors[a]<=128&&anchors[a+1]<=136&&hands[h]<=144&&hands[h+1]<=128,'Visible number and hand');
 targets++;
}
const [formation,...sizes]=catalog.profiles[0].key;
const numerals=effectsAssets(data,[{formation,counts:sizes.slice(0,4),back:!!sizes[4],partyStatus:[0,0,0,0]}]).values.tiles;
check(targets===(r.world?306:302)&&numerals.length===528&&linked('effect_tiles',528).equals(numerals),'All anchors and number graphics');
const report=[],buf=h=>Buffer.from(h,'hex');
const xy=s=>s.origin.map((v,j)=>(v+((buf(s.field)[j]+7)&63))&255);
const initial=Buffer.from(state);
let expected=initial,serial=counter[0]===85&&counter[1]===170?counter[2]:1,photo=0;
for(let pass=0;pass<(passage||fireLoss?1:2);pass++){
 const output=out+'/result'+pass+'.json',actual=JSON.parse(await fs.readFile(output)),log=await fs.readFile(output+'.audit.log','utf8');
 check(actual.done&&actual.boots===1&&actual.romSha256===romSha256,'Cold cartridge boot');
 const get=label=>actual.storyShots.find(s=>s.label===label),start=get('start'),dungeon=get('dungeon'),returned=get(passage?'cave-back':'returned'),moved=get('moved');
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
 let gate,id,properties,bossDeath,summonDots=0,warpFrames=0;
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
     const walk=actual.commands.filter(s=>buf(s.before)[24]===184);
     check(walk.length===stairs[7].length&&walk.length>1&&walk.every((s,i)=>{
      const f=buf(s.before),a=buf(s.after),d=stairs[7][i];
      return a[4]===({L:2,R:1,U:8,D:4})[d]&&((a[0]-f[0])&63)===(((d==='R')-(d==='L'))&63)&&
       ((a[1]-f[1])&63)===(((d==='D')-(d==='U'))&63);
     }),'Walk the lower corridor and return by its source stair');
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
    if(exit.result===2)for(const off of [28,259,323,387,451])
     check(buf(entry.party).readUIntLE(off,3)===buf(exit.party).readUIntLE(off,3),'No escape reward');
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
 if(!pass&&reinforce)check(requests.some(q=>q.op===7&&q.arg===7),'B87E reinforcement sound');
 for(const [op,arg]of ride?[[2,r.travel[r.world?7:3][3]],[7,r.travel[r.world?7:3][4]&127],[2,r.song],[7,23]]:[[2,r.song],[7,19],[2,properties[10]],[7,20],[7,23]])check(requests.some(q=>q.op===op&&q.arg===arg),'Source music/effect '+arg);
 const directory=actual.home+'/Screenshots/';
 const files=(await fs.readdir(directory)).filter(n=>n.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 for(const s of actual.shots.filter(s=>(s.label==='random'&&[82,364].includes(s.formation))||/^(fire-guard-|guardians-|crystal-|launch|projectile-|explosion-|salvo-damage-|salvo-menu-)/.test(s.label)))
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
  const leader=256+initial[14],status=initial[leader+2],graphic=status&32?22:status&8?23:initial[leader]&63;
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
 report.push({pass,targets,escapes,salvos,summonDots,warpFrames,bossDeath,growthProbe:growth||undefined,reinforcements:actual.journeyTurns.length,begin,gate,id,landing,saved,rewards,encounters:actual.entries.map(e=>e.formation),serial:passage?null:expected[20],frames:actual.frames,pixels,lavaSteps,timerSpreadMs,apuWrites:bus[6],effects:requests.filter(q=>q.op===7).length,bus});
}
await fs.writeFile(out+'/verified.json',JSON.stringify(report,null,2));console.log(report);

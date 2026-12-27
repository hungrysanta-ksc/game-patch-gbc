// Continue a verified victory battery through two native job changes.
// No emulated memory writes. All error, cancel and confirm branches use the pad.
import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {bindPair} from './world-source.mjs';
import {sourceValid,sourceSeal,stateCpu} from './state-source.mjs';
import {sourceJobChange,sourceMenuClear,sourceUnequip,sourceEquip} from './field-jobs-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {auditFieldMenu} from './field-menu-audit.mjs';
import {cgbPalette} from './field-source.mjs';
import {verifyCrossingPixels} from './world-crossing-pixels.mjs';

const [a,one,b,three]=process.argv.slice(2),{local,data}=await input();
const {bytes,symbols:all}=await bindPair(data,await fs.readFile(a),+one,await fs.readFile(b),+three);
const dir=ROOT+'/build/scene-paired',runner=ROOT+'/build/job-change-runner';
const romSha256=hash(bytes),symbolEntries=Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535);
const symbols=Object.fromEntries(symbolEntries.map(([k,v])=>[k.slice(1),v]));
const reuse=process.argv.includes('--reuse'),read=async p=>JSON.parse(await fs.readFile(p,'utf8')),buf=h=>Buffer.from(h,'hex');
const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
const run=async args=>{
 try{const x=await promisify(execFile)(local.dotnet,args,{cwd:ROOT,env,maxBuffer:8e6,timeout:900000});console.log(x.stdout);}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
};
if(!reuse&&!process.argv.includes('--built'))await run(['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config']);
const dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
const dllSha256=hash(await fs.readFile(dll)),runnerSha256=hash(await fs.readFile(runner+'/VerifyDungeon.dll'));
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
const routeKeys=n=>'D'.repeat(n>>1)+(n&1?'R':'');
const rank=(s,p)=>[s[p+16]+1,s[p+17]];
function itinerary(start,actor,target,bag,pass){
 const steps=[],expected=new Map(),slot='D'.repeat(actor)+'A',to=routeKeys(target);
 const add=(label,keys,phase,pick,msg,state,page=label)=>{
  steps.push({label,keys,phase,pick,msg});
  expected.set('job-'+label,{state,page,pick});
 };
 if(pass===2)return {steps,expected,state:start};
 const base=sourceMenuClear(data,start),open=sourceJobChange(data,base,actor,target,false);
 let clean=base;
 if(!pass){
  check(open.check===0x71,'Must unequip first');
  add('list','SUUA'+slot,3,0,0,open.state);
  add('equipped',to+'A',3,target,0x71,open.state);
  add('dismiss','L',3,target,0,open.state,'list');
  const exit=sourceJobChange(data,open.state,actor).state;
  add('exit','B',1,0,0,exit);
  const gear=sourceMenuClear(data,exit),off=sourceUnequip(data,gear,actor);
  check(off.result===0x6e,'Return equipment to bag');
  add('equipment','UUUA'+slot,4,0,0,gear);
  add('remove','DDA',4,4,0x6e,off.state);
  add('empty','A',4,4,0,off.state);
  clean=sourceMenuClear(data,off.state);
 }else{
  const refused=sourceEquip(data,base,actor,3,bag);
  check(refused.result===0x6f&&refused.state.equals(base),'New job must refuse old weapon');
  add('refused','SDDA'+slot+'A'+routeKeys(bag)+'A',5,bag,0x6f,base);
  add('empty','BB',4,0,0,base);
 }
 const ask=sourceJobChange(data,clean,actor,target,false),yes=sourceJobChange(data,clean,actor,target);
 check(ask.check===0x70&&yes.check===0x70,'Eligible for selected job');
 add('target','BDDDA'+slot+to,3,target,0,ask.state,'list');
 add('ask','',3,target,0x70,ask.state);
 add('cancel','R',3,target,0,ask.state,'list');
 add('back','AB',3,target,0,ask.state,'list');
 add('changed','AA',1,0,0,yes.state);
 for(let i=0;i<3;i++)expected.set('job-pose-'+i,{state:yes.state,page:'changed',pick:0});
 let state=sourceMenuClear(data,yes.state);
 if(pass){
  const worn=sourceEquip(data,state,actor,3,bag);
  check(worn.result===1,'Original job must accept old weapon again');
  state=worn.state;
  add('wear','UUUA'+slot+'A'+routeKeys(bag)+'A',4,0,0,state);
 }
 add('field',pass?'BB':'B',0,0,0,state,null);
 check(state[27]===start[27]-ask.costs[target],'Only one confirmed change deducted');
 return {steps,expected,state,cost:ask.costs[target]};
}

function palette(s){
 const c=stateCpu(data);c.banks=[58,59,62,63];c.m.set(s,0x6000);c.m[0x78]=s[8];c.call(0x9091);
 return cgbPalette([...c.m.subarray(0x3d0,0x3d8)]);
}
async function journey(id,actor,target){
 const source=dir+'/job-growth-'+id,proof=await read(source+'/verified.json');
 const disk=await fs.readFile(source+'/result.json.srm'),original=disk.subarray(0,1024);
 const p=256+actor*64,old=original[p],weapon=original[p+259],out=dir+'/change-'+id+'-'+actor;
 const g=proof.growth;
 check(one==='1'&&three==='3'&&sourceValid(data,original)&&proof.verified&&proof.romSha256===romSha256&&
  g.id===id&&g.fullState&&g.resumed&&g.after[actor].join()===rank(original,p).join()&&
  buf((await read(source+'/resume.json')).storyShots[0].state).equals(original),'Stale growth battery');
 const bag=sourceUnequip(data,original,actor).state.subarray(192,224).indexOf(weapon);
 check(weapon&&bag>=0,'No weapon to test');
 const visits=[],cp=[original[27]],skills=[rank(original,p)];
 await fs.mkdir(out,{recursive:true});
 const rom=out+'/ff3-pair-'+romSha256.slice(0,12)+'.gbc';
 if(!reuse)await fs.writeFile(rom,bytes);
 check((await fs.readFile(rom)).equals(bytes),'Cartridge mismatch');
 for(let pass=0;pass<3;pass++){
  const prior=Buffer.from(disk.subarray(0,1024)),{steps,expected,state,cost}=itinerary(prior,actor,pass?old:target,bag,pass);
  const config=out+'/boot'+pass+'.json',output=out+'/result'+pass+'.json';
  const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/mesen-switch-');
  const save=home+'/Saves/'+rom.split('/').at(-1).replace('.gbc','.srm');
  // On the final boot, open and cancel Save to verify menu sound without changing SRAM.
  const spec={worldBoot:pass===2?2:1,paired:true,...(pass===2?{}:{jobSwitch:steps}),journey:'hein',dll,home,rom,symbols,romSha256,dllSha256,runnerSha256,auditPath,audit,output};
  if(!reuse){
   await fs.mkdir(home+'/Saves',{recursive:true});await fs.writeFile(save,disk);
   await fs.writeFile(config,JSON.stringify(spec));await run([runner+'/VerifyDungeon.dll',config]);
   await fs.copyFile(save,output+'.srm');
  }
  check(JSON.stringify(await read(config))===JSON.stringify(spec),'Stale menu run');
  const q=await read(output),shot=label=>q.storyShots.find(t=>t.label===label);
  check(q.done&&q.boots===1&&q.stack.untouched>0&&q.home===home&&q.romSha256===romSha256&&
   !q.entries.length&&buf(shot('start').state).equals(prior),'Booted the changed party');
  const sound=await auditJourneyAudio(data,dir,q,await fs.readFile(output+'.audit.log','utf8'));
  let visual={screens:0,pixels:0},periods=[];
  if(pass<2){
   for(const [label,r] of expected){
    const actual=buf(shot(label).state);
    check(actual.equals(r.state),label+' differs at '+r.state.findIndex((v,i)=>v!==actual[i]));
   }
   const poses=[0,1,2].map(i=>shot('job-pose-'+i));
   periods=poses.slice(1).map((v,i)=>v.frames-poses[i].frames);
   const bases=poses.map(q=>buf(q.screen.oam)[4*(4+6*actor)+2]);
   // 8156 samples clock bit 4. DMA can land one LCD refresh after
   // publication. Reject drift over the full two-pose cycle as well.
   check(periods.every(n=>Math.abs(n-16)<=1)&&Math.abs(periods[0]+periods[1]-32)<=1&&bases.includes(236)&&bases.includes(208+actor*6)&&bases[0]===bases[2],'8156 pose timing '+[periods,bases]);
   const lists=shot('job-target'),prompt=shot('job-ask'),cancel=shot('job-cancel');
   const ops=(from,to)=>sound.requests.slice(from.serial,to.serial).filter(t=>t.op===7).map(t=>t.arg);
   check(ops(lists,prompt).includes(5)&&ops(prompt,cancel).length===0&&sound.requests.some(t=>t.op===7&&t.arg===24),'D20D selection, D213 movement and silent dismissal');
   visual=await auditFieldMenu(data,local,q,{actor,expected});
   cp.push(state[27]);skills.push(rank(state,p));
   const s=Buffer.from(state);s[20]=s[20]>=99?1:s[20]+1;
   const sealed=sourceSeal(data,s,[s[8],s[15],s[9],s[10]]);
   check(buf(shot('saved').state).equals(sealed)&&sourceValid(data,sealed),'AE5C changed party save');
   prior.copy(disk,4096);sealed.copy(disk);
  }
  check(disk.equals(await fs.readFile(output+'.srm')),'Primary, backup or neighboring slot mismatch');
  const field=shot(pass===2?'start':'job-field'),live=buf(field.screen.objPalette).subarray(16,32);
  check(live.equals(palette(state)),'9050 leader palette');
  const images=out+'/world-'+pass;
  await fs.mkdir(images,{recursive:true});
  const fields=await verifyCrossingPixels(data,images,[q],new Set(['start','job-field']));
  check(fields===(pass===2?1:2),'Published field graphics');
  visits.push({pass,cost,fields,frames:q.frames,stack:q.stack.untouched,apuWrites:sound.bus[6],effects:sound.requests.filter(t=>t.op===7).length,
   spread:sound.timerSpreadMs,screens:visual.screens,pixels:visual.pixels,periods});
 }
 check(skills[0].join()===skills[2].join()&&disk[p+259]===weapon,'Returned to grown job and weapon');
 return {id,actor,old,target,weapon,cp,skills,visits};
}
const dest=dir+'/jobs-change.json';
await fs.writeFile(dest,JSON.stringify({verified:false,romSha256}));
const results=[];
for(const args of [['terrain',2,4],['row-charge',2,4],['row-charge',3,2]]){
 const result=await journey(...args);results.push(result);console.log(JSON.stringify(result));
}
await fs.writeFile(dest,JSON.stringify({verified:true,romSha256,results},null,2)+'\n');

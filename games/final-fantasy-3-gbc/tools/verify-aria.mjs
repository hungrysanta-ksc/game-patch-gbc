// Continue the post-Argus party in a private cartridge. The only
// transformation is the original AE5C save boundary, before boot.
import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {campaign,worldRegion} from './world-source.mjs';
import {scriptState} from './story-field-audit.mjs';
import {worldBoundary} from './world-boundary-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {sourceSeal,stateCpu} from './state-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {verifyResidentViews} from './verify-profile-pool.mjs';
import {restoredPatterns} from './story-field-source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {sourceJobChange,sourceMenuClear,sourceEquip,sourceUnequip} from './field-jobs-source.mjs';
import {originalTreasure} from './treasure-source.mjs';
import {auditLandings} from './division-route.mjs';

const {local,data}=await input(),dir=ROOT+'/build/scene-paired',runner=ROOT+'/build/water-support';
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const previous=await read(process.argv[2]),landing=previous.storyShots.find(t=>t.label==='edge');
check(previous.done&&landing?.world,'Pass the completed Argus result.json as the first argument');
const field=Buffer.from(landing.field,'hex'),party=Buffer.from(landing.state,'hex');
const x=(landing.origin[0]+field[0])&255,y=(landing.origin[1]+field[1])&255;
check(x===120&&y===59&&field[79]===4&&!party[11],'Enterprise checkpoint');
const resume={state:sourceSeal(data,party,[0,4,x,y]),counter:Buffer.from([field[14],field[15],field[76]])};
const {bytes,symbols:all,region,file}=await campaign(data,{write:true,resume});
const kraken=process.argv.includes('--kraken');
// Optional short run from the last completed Water Crystal result.
const amur=process.argv.includes('--amur');
const town=process.argv.find(v=>v.startsWith('--town='))?.slice(7);
check(!town||amur,'Town checkpoint requires --kraken --amur');
const goldor=process.argv.find(v=>v.startsWith('--goldor='))?.slice(9);
const vault=process.argv.includes('--vault');
check(!vault||goldor,'--vault requires --goldor');
check(!goldor||(!town&&!amur&&!kraken),'Choose one checkpoint');
const wreck=goldor||town||process.argv.find(v=>v.startsWith('--wreck='))?.slice(8);
const support=wreck?process.argv.find(v=>v.startsWith('--support='))?.slice(10):null;
const items=wreck&&process.argv.includes('--items');
check(!amur||kraken,"Amur follows the Water Crystal");
const tozus=goldor?{goldor:true,...(vault?{vault:true}:{}),mage:3,aria:true}:town?{townStart:true,mage:3,aria:true,kraken:true}:{...(amur?{amur:true}:{}),mage:3,aria:true,...(support?{support:Number(support)}:{}),...(items?{items:true}:{}),...(wreck?{wreck:true}:{}),...(kraken?{kraken:true}:{})};
const romSha256=hash(bytes),out=dir+'/aria-route-'+romSha256.slice(0,12)+(wreck?(items?'-items':'-party'):'')+(support?'-support'+support:'')+(goldor?vault?'-vault':'-goldor':town?'-town':kraken?amur?'-water-amur':'-water':'-escape')+(process.argv.includes('--poll')?'-fast':'');
const output=out+'/result.json',config=out+'/boot.json',reuse=process.argv.includes('--reuse');
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/mesen-aria-');
const symbols=Object.fromEntries(Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535).map(([k,v])=>[k.slice(1),v]));
const dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local bossFormation=83\nlocal journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
if(!reuse&&!process.argv.includes('--built'))await promisify(execFile)(local.dotnet,['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config'],{env});
const prior=goldor?await read(goldor):town?await read(town):null,returned=prior?.storyShots.find(s=>s.label===(goldor?'goldor':'returned'));
if(goldor)check(prior.done&&returned&&Buffer.from(returned.field,'hex').subarray(23,25).equals(Buffer.of(3,91)),'Finished sewer party');
if(town)check(prior.done&&returned&&Buffer.from(returned.field,'hex').subarray(23,25).equals(Buffer.of(3,80)),'Finished Water Crystal party');
// AE5C stores the top left, seven tiles northwest of the player.
// Resume one step south of the manor (184,207) or Amur (171,182).
const supplied=goldor?sourceSeal(data,Buffer.from(returned.state,'hex'),[3,0,177,201]):town?sourceSeal(data,Buffer.from(returned.state,'hex'),[3,0,164,176]):wreck?(await fs.readFile(wreck)).subarray(3072,4096):null;
const spec={tozus,paired:true,worldBoot:wreck?2:0,journey:wreck?'surface':'hein',towerBattles:true,wait:0,dll,home,rom:file,symbols,romSha256,
 dllSha256:hash(await fs.readFile(dll)),runnerSha256:hash(await fs.readFile(runner+'/VerifyDungeon.dll')),auditPath,audit,output};
if(!reuse){
 if(wreck){
  const {sourceValid}=await import('./state-source.mjs');
  check((kraken||goldor)&&sourceValid(data,supplied,2)&&((town||goldor)?supplied[8]===3:sourceValid(data,supplied,3)&&supplied[8]===2),'AE97 wreck slot');
  const ram=Buffer.alloc(32768,255);
  supplied.copy(ram,1024);
  await fs.mkdir(home+'/Saves',{recursive:true});
  await fs.writeFile(home+'/Saves/'+file.split('/').at(-1).replace('.gbc','.srm'),ram);
 }
 await fs.mkdir(out,{recursive:true});await fs.writeFile(config,JSON.stringify(spec));
 console.log(out,tozus);
 try{await promisify(execFile)(local.dotnet,[runner+'/VerifyDungeon.dll',config],{cwd:ROOT,env,timeout:1200000,maxBuffer:8e6});}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
}
const q=await read(output);
check(JSON.stringify(await read(config))===JSON.stringify(spec)&&q.done&&q.boots===1&&q.stack.untouched>0&&q.romSha256===romSha256&&q.home===home,'Aria boot');
const log=await fs.readFile(output+'.audit.log','utf8');
const sound=await auditJourneyAudio(data,dir,q,log);
const shot=label=>{
 const s=q.storyShots.find(t=>t.label===label);
 check(s,'Missing shot '+label);return s;
};
const state=l=>Buffer.from(shot(l).state,'hex'),f=l=>Buffer.from(shot(l).field,'hex');
const xy=l=>shot(l).origin.map((o,i)=>(o+f(l)[i]+7)&255);
const calls=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(r=>[r.op,r.arg].join('/')).join();
const commands=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
const event=(a,b,id)=>{
 const stream=commands(id),start=state(a);
 if(id===77){
  // The tile trigger refreshes temporary party and vehicle switches
  // before 9319. A player who saved in flight can still have bit 7B.
  const c=stateCpu(data);c.m.set(start,0x6000);c.m[0x42]=f(a)[79];
  c.call(0x9274);start.set(c.m.subarray(0x6000,0x6400));
 }
 const expect=scriptState(data,{fieldWorld:2},start,stream);
 for(const {op,operand} of stream)if(op===0xee)expect[11]=operand;
 check(expect.equals(state(b)),'Original state '+id);
};
const captures=q.storyShots.filter(s=>s.flight?.submitted||s.flight?.sewer);
let pixels=0;
const waterEnd=q.entries.findIndex(e=>e.formation===359);
if(!town&&!goldor){
if(wreck){
 check(f('flood')[23]===2&&state('flood').equals(supplied)&&xy('flood').join()==='167,65','Real NES wreck party');
}else{
check(state('edge').equals(resume.state)&&xy('edge').join()==='127,66','Resume full party');
const ref=worldBoundary(data,{state:state('edge'),world:0,vehicle:4,x:127,y:66,direction:1});
check(f('flood')[23]===ref.world&&xy('flood').join()==='32,222'&&ref.state.equals(state('flood'))&&
 calls('edge','flood')==='2/'+ref.song+',7/'+(ref.sound&127),'C556 flooded world');
check(['wreck-air','wreck-sea'].map(l=>f(l)[79]).join()==='4,3','Enterprise landing');
}
check(captures.slice(1).every(s=>f(s.label)[23]===(kraken&&s.frames>=shot('surface').frames?3:2)),'Keep flooded page across gates');
check(['deck','cabin','joined','outside','aboard','temple','blessed','island','cave','passage','bridge','water2','water3','water4','sanctum'].map(l=>f(l)[24]).join()==='63,65,65,255,255,66,163,255,67,81,82,69,70,71,218','Room sequence');
check(['deck','aboard','temple'].map(l=>f(l)[79]).join()==='0,3,0','Enterprise and walking');
check(['elder','sick','aria','shard','seal'].map(l=>shot(l+'-text-0').text).join()==='769,771,237,773,32','Source text selectors');
check(calls('offer','joined')==='7/5,7/9,2/44,4/126'&&calls('shard-text-0','blessed')==='2/23,4/126','F8 event sound order');
check(shot('revive-text-0').text===750&&shot('restore-text-0').text===751,'Temple spring selectors');
event('offer','joined',150);
check(state('joined')[11]===5&&state('joined').subarray(192,256).equals(state('offer').subarray(192,256)),'EE05 without E7');
check(state('thief')[256]===8&&state('thief')[27]<state('temple')[27],'Thief via field menu');
const rested=state('rested');
for(let at=256;at<512;at+=64){
 check(!(rested[at+2]&192)&&rested.readUInt16LE(at+12)===rested.readUInt16LE(at+14),'Spring HP');
 for(let i=48;i<64;i+=2)check(rested[at+i]===rested[at+i+1],'Spring MP');
}
event('shard-text-0','blessed',151);
check(state('blessed')[41]&128,'Shard');
event('door','open',77);
check(state('open')[41]&64&&state('sanctum')[11]===5,'Opened seal and retained guest');
check(((f('sanctum')[0]+7)&63)===6,'Sanctum x');
check(((f('sanctum')[1]+7)&63)===21,'Sanctum y');
check(!kraken||waterEnd>=0,'Kraken encounter');
check(q.entries.length&&(kraken?q.entries.slice(0,waterEnd):q.entries).every(e=>!e.boss&&
 ((e.formation>=259&&e.formation<=262)||(e.formation>=279&&e.formation<=283))),'Flood encounter groups');
const surface=state('flood');surface[8]=2;
pixels=(wreck?0:await auditLandings(data,region,{home,storyShots:[shot('edge')]}))+
 await auditLandings(data,worldRegion(data,surface),{home,storyShots:captures.slice(wreck?0:1).filter(s=>f(s.label)[23]===2)});
}
if(kraken||goldor){
 const restored=state(goldor?'manor-road':town?'town-start':'amur');restored[8]=3;
 pixels+=await auditLandings(data,worldRegion(data,restored),{home,storyShots:captures.filter(s=>f(s.label)[23]===3)
  .map(s=>({...s,hideLeader:s.label==='surface'}))},(g,map)=>{
  if(map!==336&&map!==261)return;
  // D6 and D7 change the first matching metatiles in the live room.
  g.layout=[...g.layout];
  const id=g.selection[map][0],t=g.layout[id]=Buffer.from(g.layout[id]);
  for(const tile of [91,92]){
   const i=t.indexOf(tile);check(i>=0,'Inn passage');t[i]+=2;
  }
 });
}
if(kraken&&!town){
 const writes=[...restoredPatterns(data)];
 // Polling can stop the CPU between two stores in the same VBlank.
 // Accept only a prefix of the next ascending write and an untouched
 // suffix of its predecessor. Require the first and last pages in full.
 const samples=q.waterFrames;
 let n=0,partial=0,complete=true,inferred=0;
 check(samples[0]===writes[0].toString('hex'),'Initial water page');
 for(const hex of samples.slice(1)){
  const v=Buffer.from(hex,'hex'),now=writes[n];
  if(now.equals(v)){complete=true;continue;}
  const next=writes[++n];
  check(next&&v.length===next.length,'Unexpected water page '+n);
  complete=next.equals(v);
  if(complete)continue;
  const prefix=(a,b)=>{
   if(!b||b.equals(v))return false;
   let cut=0;
   while(v[cut]===b[cut])cut++;
   return cut>0&&a.subarray(cut).equals(v.subarray(cut));
  };
  if(!prefix(now,next)){
   // Polls can straddle the end of one VBlank and part of the next.
   // The following partial write must retain every byte of the missed
   // update (successive 9406 destinations do not overlap).
   check(prefix(next,writes[n+1])&&
    next.every((b,i)=>now[i]===b||v[i]===b),'Torn water update '+n);
   inferred++;n++;
  }
  partial++;
 }
 check(complete&&n===512,'All 512 water pattern writes');
 console.log({waterWrites:n,waterFrames:samples.length,extraSamples:samples.length-writes.length,partial,inferred});
 const poisoned=label=>[258,322,386,450].some(i=>(state(label)[i]&194)===2);
 const step=poisoned('water-intro-0')?',7/22':'';
 const inn=poisoned('surface')?',7/22'.repeat(7):'';
 const stream=commands(79);
 check(calls('water-intro-0','mini-encounter-'+waterEnd)==='2/14,7/3'+step+step+',7/47,7/89,7/90'+step+',2/42','Kraken music and ambush effects');
 check(calls('water-end-text-0','surface').endsWith('5/127,7/14,7/20,2/4,7/8,7/14,5/127,7/14')&&
  calls('surface','amur')==='8/127,7/19,2/6,2/6'+inn,'F8, C0F3, 939B and inn requests');
 const pages=q.storyShots.filter(s=>/^water-(intro-|end-text-)/.test(s.label));
 check([...new Set(pages.map(t=>t.text))].join()===stream.filter(t=>t.op===241).map(t=>t.operand).join(),'Water event texts');
 check(state('water-intro-0')[11]===5&&pages.filter(t=>t.text===35).every(t=>state(t.label)[11]===0),'EE guest departure');
 const before=state('water-end-text-0'),cpu=stateCpu(data);
 cpu.banks=[58,59,62,63];cpu.m.set(before,0x6000);cpu.m[0x78]=2;
 cpu.call(0xb5ba);cpu.call(0xb5ef);
 // C0F3 calls 3C/939B, which consumes the one-shot flood bit.
 check(cpu.m[0x6011]&128,'Restoration pending');cpu.m[0x6011]&=127;
 const expected=scriptState(data,{fieldWorld:2},cpu.m.slice(0x6000,0x6400),stream.filter(t=>t.op===242&&t.operand===13));
 check(state('surface').equals(expected)&&f('surface')[23]===cpu.m[0x78]&&xy('surface').join()==='171,182','D9, DE and F9');
 const end=scriptState(data,{fieldWorld:3},expected,stream.slice(stream.findIndex(t=>t.op===251)));
 for(let i=256;i<512;i+=64){
  if(!(end[i+2]&192))end.writeUInt16LE(end.readUInt16LE(i+14),i+12);
  for(let j=48;j<64;j+=2)end[i+j]=end[i+j+1];
  end[i+2]&=232;
 }
 check(end.equals(state('amur'))&&(before[33]&31)===3&&(expected[33]&31)===3&&(end[33]&31)===7,'Amur healing and delayed jobs');
 check(q.entries[waterEnd].monsters.slice(16,18)==='d3'&&q.entries[waterEnd].formation===359&&f('amur')[24]===80&&state('amur')[11]===0,'Water Crystal return');
}
if(amur){
 const labels=['amur-town','amur-spring','amur-rested','amur-house','amur-open','sewer','sewer2','sewer3','rescue','rescued','sewer4','delilah','shod','amur-out','swamp','goldor'];
 check(labels.map(l=>f(l)[24]).join()==='79,7,5,4,79,84,85,86,86,86,89,90,0,255,255,91'&&labels.every(l=>f(l)[23]===3),'Surface sewer route');
 check(shot('amur-raise-text-0').text===750&&shot('amur-inn-text-0').text===227,'Amur facilities');
 const rested=state('amur-rested'),start=state('amur-spring');
 check(start.readUIntLE(28,3)-rested.readUIntLE(28,3)===200,'Four guests at the inn');
 const raised=state('amur-inn-text-0');
 for(let at=256;at<512;at+=64){
  if(start[at+2]&128)check(!(raised[at+2]&128)&&raised.readUInt16LE(at+12)>0,'Spring revival');
  if(!(rested[at+2]&192))check(rested.readUInt16LE(at+12)===rested.readUInt16LE(at+14),'Amur inn HP');
  for(let j=48;j<64;j+=2)check(rested[at+j]===rested[at+j+1],'Amur inn MP');
 }
 const flags=(label,id)=>scriptState(data,{fieldWorld:3},state(label),commands(id));
 for(const [a,b,id] of [['amur-house','amur-open',153],['rescue-end-text-0','rescued',81],['shoes-text-0','shod',82]]){
  const expected=flags(a,id),after=state(b);
  check(expected.equals(after),'NES event state '+id);
 }
 check(!(state('delilah')[37]&4)&&state('goldor')[37]&4&&
  state('delilah').subarray(192,256).equals(state('shod').subarray(192,256)),'Shoes switch without bag mutation');
 const battles=q.entries.slice(waterEnd+1);
 check(battles.filter(e=>e.formation===401).length===1&&battles.some(e=>e.formation>=284&&e.formation<=289),'Sewer F7 and ordinary encounters');
}
if(goldor){
 const labels=['manor-road','manor','locked','unlocked','side','corridor','maze','throne'];
 check(labels.map(l=>f(l)[24]).join()==='255,91,91,91,93,99,97,98'&&labels.every(l=>f(l)[23]===3),'Goldor room sequence');
 check(state('manor-road').equals(supplied)&&xy('manor-road').join()==='184,208','Manor checkpoint');
 check(q.entries.some(e=>e.formation>=287&&e.formation<=291),'Manor ordinary encounter');
 let gear=sourceMenuClear(data,sourceJobChange(data,state('manor'),0,2).state);
 for(const [member,slot,id] of [[0,0,103],[0,1,121],...(vault?[]:[[3,0,98]])]){
  const index=gear.subarray(192,224).indexOf(id);
  check(index>=0,'Held gear '+id);
  gear=sourceEquip(data,gear,member,slot,index).state;
 }
 check(gear.equals(state('manor-gear')),'Original Monk and Thief gear');
 const locked=state('locked');
 check(locked[256+locked[14]]===8&&!(locked[33]&64)&&shot('lock-text-0').text===378&&
  state('unlocked')[33]&64&&!(state('side')[33]&64),'Thief door and one-step permission');
 check(calls('unlocked','side')==='7/18,7/19,2/2','E6F2 unlock, doorway and room audio');
 if(vault){
  check(f('vault')[24]===96&&f('hall')[24]===91,'Vault stairs and return');
  const {groups}=makeMapAssets(data,{verify:false});
  for(let x=13;x<=24;x++){
   const box=originalTreasure(data,state('box-'+x),3,96,x,22,groups);
   check(box?.tile===125&&box.state.equals(state('opened-'+x))&&shot('loot-'+x+'-text-0').text===box.text&&
    calls('box-'+x,'opened-'+x).split(',').includes('7/'+box.sound),'EA3D chest '+x);
  }
 }else{
  const end=['approach','defeated','free','manor-exit','ship','air'];
  check(end.map(l=>f(l)[24]).join()==='98,98,98,255,255,255'&&end.every(l=>f(l)[23]===3)&&xy('manor-exit').join()==='184,207','Goldor exit');
  const removed=sourceUnequip(data,state('throne'),3).state;
  let hunter=sourceMenuClear(data,sourceJobChange(data,removed,3,6).state);
  for(const [slot,id] of [[3,77],[5,84],[0,98]]){
   const index=hunter.subarray(192,224).indexOf(id);
   check(index>=0,'Hunter gear '+id);
   hunter=sourceEquip(data,hunter,3,slot,index).state;
  }
  check(hunter.equals(state('approach')),'Hunter bow, arrows and helm');
  const boss=q.entries.filter(e=>e.formation===360);
  check(boss.length===1&&boss[0].monsters.slice(16,18)==='d4'&&q.entries.length>1,'F7 68 and ordinary encounters');
  const pages=prefix=>[...new Set(q.storyShots.filter(s=>s.label.startsWith(prefix)).map(s=>s.text))].join();
  check(pages('goldor-intro-')==='814'&&pages('goldor-end-text-')==='194,195'&&pages('key-text-')==='818,819','Goldor and key texts');
  // BEA4 emits one BC per block before victory. F8 then owns the
  // scene audio, including the silent break between the two speeches.
  const before=shot('goldor-end-text-0').serial;
  const tail=sound.requests.slice(before-17,before).map(r=>r.op+'/'+r.arg);
  check(tail.slice(0,14).every(t=>t==='7/60')&&tail.slice(14).join()==='2/7,2/2,2/61'&&
   calls('goldor-end-text-0','defeated').split(',').filter(t=>t!=='7/89').join()==='7/60,8/127'&&
   calls('before-key','free').split(',').filter(t=>t!=='7/89').join()==='2/23,5/127,2/2','BEA4 and F8 Goldor cue order');
  for(const [start,end,id] of [['goldor-end-text-0','defeated',155],['before-key','free',156]]){
   check(scriptState(data,{fieldWorld:3},state(start),commands(id)).equals(state(end)),'Original event state '+id);
  }
  check(state('defeated')[32]&32&&state('defeated')[40]&2&&!(state('free')[32]&32),'Chain removed only by the key');
  check(xy('ship').join()==='169,184'&&f('ship')[79]===3&&f('air')[79]===4,'Enterprise boarding and takeoff');
 }
}
check(pixels===captures.length*160*144,'Complete picture set');
const link=await readRegion(ROOT,'paired'),residentViews=verifyResidentViews(link);
check(!link.stats.staleSources.length&&link.stats.fixedRomFree>0&&link.stats.fixedWramFree>0,'Cartridge capacity');
console.log({residentViews,frames:q.frames,stack:q.stack.untouched,formations:q.entries.map(e=>e.formation),steps:q.commands.length,
 pixels,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs,requests:sound.requests.length,sfx:sound.requests.filter(t=>t.op===7).length});

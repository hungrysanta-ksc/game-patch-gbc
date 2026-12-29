// Re-enter the manor on the real Doga party checkpoint. Use the
// Argus page to bind a fresh pair, then boot slot two by checksum.
import fs from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ROOT,input,hash,check} from './source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {stateCpu,sourceSeal,sourceValid} from './state-source.mjs';
import {sourceUnequip,sourceJobChange,sourceMenuClear,sourceFieldCast} from './field-jobs-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {decodeEvent} from './registry-core.mjs';
import {scriptState} from './story-field-audit.mjs';
import {campaign,worldRegion} from './world-source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {auditLandings} from './division-route.mjs';

const {data,local}=await input(),dir=ROOT+'/build/scene-paired';
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const prior=await read(process.argv[2]),reuse=process.argv.includes('--reuse');
const storage=process.argv.includes('--storage');
const argus=process.argv.find(v=>v.startsWith('--argus='))?.slice(8);
const unpack=s=>Buffer.from(s,'hex');
const first=await read(argus),edge=first.storyShots.find(s=>s.label==='edge');
const a=unpack(edge.field),xy=edge.origin.map((o,i)=>(o+a[i])&255);
check(first.done&&edge.world&&xy.join()==='120,59'&&a[79]===4,'Argus checkpoint');
const resume={state:sourceSeal(data,unpack(edge.state),[0,4,...xy]),counter:Buffer.from([a[14],a[15],a[76]])};
const {bytes,file:rom,symbols:all}=await campaign(data,{resume,write:!reuse}),romSha256=hash(bytes),image=rom.split('/').at(-1);
// B765 has up to six cells per row. Reserve all six, even for a
// transparent frame. Bound a stationary all-Mini cast over the original
// residual cells in both normal and reversed views, before any kills.
// This bound is separate from the actual encounters below.
function checkCircleViews({keys,parts}){
 let views=0,peak=0;
 for(const [i,[formation]] of keys.entries()){
  if(formation<292||formation>295)continue;
  const cells=parts[i].objects,lines=new Uint8Array(144);
  function pair(y){
   for(let j=y;j<y+16;j++)if(j>=0&&j<144)lines[j]++;
  }
  // 295 uses the stationary BG for the first three feet. Each Mini
  // occupies one column. The fourth crosses the footer and remains OBJ.
  for(const y of [26,50,74,98])if(formation!==295||y===98)pair(y);
  for(let offset=0;offset+4<cells.length;offset+=5){
   const y=cells[offset+2];
   pair(formation===295&&y===24?y-8:y);
  }
  const demand=6+Math.max(...lines);
  check(demand<=10&&4+Math.floor(cells.length/5)+18<=40,'B765 Mini object capacity '+keys[i]);
  peak=Math.max(peak,demand);views++;
 }
 check(views===26,'Both directions of all circle formations');
 return {views,peak};
}
const region=await readRegion(ROOT,'paired');
if(!storage)console.log(checkCircleViews(region));
check(hash(await fs.readFile(rom))===romSha256&&!region.stats.staleSources.length,'Use the current paired route');
const before=n=>prior.storyShots.find(s=>s.label===n);
const joined=unpack(before('doga-ready').state),parked=before('doga-parked'),f0=unpack(parked.field);
const pos=parked.origin.map((v,i)=>(v+f0[i])&255);
check(prior.done&&prior.boots===1&&parked.world&&!f0[79]&&pos.join()==='119,185'&&joined[11]===7&&
 (joined[32]&192)===64&&(joined[41]&1)&&joined.subarray(1,4).equals(Buffer.of(126,192,3)),'Pass a completed Nautilus route');
const supplied=sourceSeal(data,joined,[3,0,...pos]);
check(sourceValid(data,supplied,2),'Surface save');
const ram=Buffer.alloc(32768,255);supplied.copy(ram,1024);
const out=dir+(storage?'/doga-storage-':'/doga-route-')+romSha256.slice(0,12),output=out+'/result.json',config=out+'/boot.json';
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/doga-');
if(!reuse){
 await fs.mkdir(home+'/Saves');
 await fs.writeFile(home+'/Saves/'+image.replace('.gbc','.srm'),ram);
}
const symbols=Object.fromEntries(Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535).map(([k,v])=>[k.slice(1),v]));
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit='local bossFormation=83\nlocal journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8');
const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
const runner=ROOT+'/build/doga-probe',dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
console.log(out);
await fs.mkdir(out,{recursive:true});
const run=promisify(execFile);
if(!reuse)await run(local.dotnet,['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config'],{env});
const spec={tozus:{doga:true,...(storage?{storage:true}:{}),mage:3,aria:true},paired:true,worldBoot:2,journey:'surface',towerBattles:true,wait:0,dll,home,rom,symbols,romSha256,
 dllSha256:hash(await fs.readFile(dll)),runnerSha256:hash(await fs.readFile(runner+'/VerifyDungeon.dll')),auditPath,audit,output};
if(!reuse){
 await fs.writeFile(config,JSON.stringify(spec));
 try{await run(local.dotnet,[runner+'/VerifyDungeon.dll',config],{cwd:ROOT,env,timeout:1200000,maxBuffer:8e6});}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
}
check(JSON.stringify(await read(config))===JSON.stringify(spec),'Verification configuration');
const q=await read(output),shot=label=>q.storyShots.find(s=>s.label===label);
check(q.done&&q.romSha256===romSha256&&q.boots===1&&q.stack.untouched&&q.home===home&&shot('parked').state===supplied.toString('hex'),'Probe boot');
const sound=await auditJourneyAudio(data,dir,q,await fs.readFile(output+'.audit.log','utf8'));
const summary={frames:q.frames,stack:q.stack.untouched,requests:sound.requests.length,
 sfx:sound.requests.filter(r=>r.op===7).length,bus:sound.bus,timerSpreadMs:sound.timerSpreadMs};
console.log({...summary,steps:q.commands.length,formations:q.entries.map(e=>e.formation)});
const field=name=>unpack(shot(name).field),party=name=>unpack(shot(name).state);
const pages=name=>[...new Set(q.storyShots.filter(s=>s.label.startsWith(name+'-text-')).map(s=>s.text))].join();
const ops=id=>decodeEvent(data,data.readUInt16LE(0x58610+id*2)).commands;
const at=(name,map,x,y)=>{
 const f=field(name),s=shot(name);
 const cell=[0,1].map(i=>s.world?(s.origin[i]+f[i]+7)&255:(f[i]+7)&63);
 check(f[23]===3&&f[24]===map&&cell.join()===[x,y].join(),'Route '+name+' '+[f[24],...cell]);
};
at('parked',255,126,192);at('manor',57,10,3);at('hall',58,8,31);
if(storage){
 at('called',58,21,24);at('counter-exit',58,20,21);
 const before=party('hall'),summoned=scriptState(data,{fieldWorld:3},before,ops(179));
 check(pages('summon')==='120'&&summoned.equals(party('called')),'E7 greens and summoned actors');
 const deposited=party('storage'),slot=deposited.subarray(192,224).indexOf(167);
 check(slot>=0&&!deposited.subarray(768).some(Boolean),'Initial storage and potion');
 deposited[768+167]=deposited[224+slot];deposited[192+slot]=deposited[224+slot]=0;
 check(deposited.equals(party('deposit'))&&deposited.equals(party('withdraw-list')),'Stored whole stack');
 const back=party('storage');
 check(back.equals(party('withdraw'))&&back.equals(party('counter-exit')),'Returned entire stack');
 const captures=q.storyShots.filter(s=>s.flight?.submitted);
 const pixels=await auditLandings(data,worldRegion(data,supplied),{home,storyShots:captures});
 check(pixels===5*160*144,'Storage landings');
 const {auditStorage}=await import('./field-menu-audit.mjs');
 const menuPixels=await auditStorage(data,q);
 console.log({pixels,menuPixels,potions:back[224+slot]});
}else{
 await auditCircle();
}
async function auditCircle(){
 at('library',59,8,6);
 at('passage',59,8,4);at('hole',59,25,3);at('refused',59,25,3);
 at('circle-1',100,29,2);at('circle-2',101,16,15);at('circle-3',103,25,4);
 at('ritual',61,15,21);at('ritual-door',61,15,9);at('surface',255,127,191);
 at('ship',255,126,192);at('nautilus',255,126,192);
 for(const name of ['items','spells']){
  check(shot(name+'-desk').screen.oam.startsWith('4708e80f4710e90f4f08ea0f4f10eb0f')&&
   field(name+'-list')[24]===58,'Counter and hand '+name);
 }
 const quote=party('items-list'),ptr=data.readUInt16LE(0x58410+227*2)+0x50010,item=data[ptr+1];
 const price=data.readUInt16LE(0x21e10+2*item),slot=quote.subarray(192,224).indexOf(item);
 check(slot>=0&&item===167&&data[ptr]===9&&data[0x50010+data.readUInt16LE(0x58410+247*2)]===10,'Vendor data');
 quote[224+slot]++;quote.writeUIntLE(quote.readUIntLE(28,3)-price,28,3);
 check(quote.equals(party('items-purchase'))&&quote.equals(party('spells-list')),'Single potion and spell shop');
 let expected=party('library');
 for(const member of [1,2,3]){
  const un=sourceUnequip(data,expected,member),job=sourceJobChange(data,un.state,member,member===3?3:8);
  check(job.check===112,'3C/96A5 approval '+member);
  expected=sourceMenuClear(data,job.state);
 }
 check(expected.equals(party('casters')),'9D9B and AB8F unequip and change jobs');
 const c=stateCpu(data),m=c.m;
 c.banks=[58,59,62,63];m.set(expected,0x6000);m[0x71]=63;c.call(0xb7b0);c.call(0xb5fc);c.call(0xb881);c.call(0xb862);
 check(pages('revive')==='994'&&pages('restore')==='995'&&party('rested').equals(m.subarray(0x6000,0x6400)),'Spring messages and D4/D5');
 // EF 0D temporarily replaces sprites 4..10. This room has four
 // active slots there, including the switch behind the wall. The other
 // actors can be offscreen, so check the entire live CHR range too.
 const actorsAfterWarp=name=>unpack(shot(name).screen.vram).subarray(0x2400,0x2800);
 for(const label of ['rested','passage'])check(actorsAfterWarp(label).equals(actorsAfterWarp('casters')),
  'Surface actor CHR restored after the spring '+label);
 const opened=scriptState(data,{fieldWorld:3},party('rested'),ops(196));
 check(opened.equals(party('passage'))&&(opened[40]&1),'D6/D7 and candle switch');
 check(pages('too-large')==='102'&&!(party('refused')[46]&128),'Ordinary party cannot enter the hole');
 const cast=sourceFieldCast(data,party('small-target'),3,247,4,0,0);
 const actors=[258,322,386,450],small=b=>actors.every(k=>b[k]&8);
 check(cast.state.equals(party('small-cast'))&&small(party('small')),'99EB Mini, all four targets and MP');
 check((party('circle-1')[46]&128)&&[1,2,3].every(n=>small(party('circle-'+n))),'C2 and FA into the cave');
 // Replay BDB9 on each walkable step, checking the exact random cursor,
 // selected formation, entrance terrain flags, counts and back attack.
 const {groups:g}=makeMapAssets(data,{verify:false});
 const cpu=stateCpu(data),ram0=cpu.m;
 cpu.banks=[46,61,62,63];
 let rolls=0,battles=0;
 for(const step of q.commands){
  const pre=unpack(step.before),post=unpack(step.after),map=pre[24];
  if(![100,101,103].includes(map))continue;
  const key=map+256,tile=g.layout[g.selection[key][0]][post[11]+32*post[12]],col=g.collision[g.properties[key][0]>>5];
  if((col[tile*2]&192)!==64)continue;
  rolls++;
  ram0[0x78]=3;ram0[0x48]=map;ram0[0xf8]=pre[25];ram0[0x6c]=ram0[0xab]=0;
  ram0[0xf5]=pre[14];ram0[0xf6]=pre[15];ram0[0xf7]=pre[76];ram0[0x6a]=pre[77];
  cpu.call(0xbdb9);
  check([14,15,76,77,10].every((k,i)=>post[k]===ram0[[0xf5,0xf6,0xf7,0x6a,0xab][i]]),'BDB9 decision '+rolls);
  if(post[10]===32){
   const e=q.entries[battles++],original=encounterEntryOriginal(data,e.formation,e.seed,unpack(e.party));
   check(e.formation===256+post[77]&&e.terrain===data[0x73c10+key]&&e.type===original.type&&
    e.counts===Buffer.from(original.counts).toString('hex'),'Cave encounter '+battles);
  }
 }
 check(rolls&&battles&&battles===q.entries.length,'One ordinary encounter per successful roll');
 const upgrade=ops(86),start=party('diving-text-0');
 const result=scriptState(data,{fieldWorld:3},start,upgrade);
 result[11]=upgrade.find(t=>t.op===238).operand;
 // A20C clears the temporary F2 7E spin switch on the final turn of EF 0D.
 check(result[47]&64&&upgrade.some(t=>t.op===239&&t.operand===13),'Spin set before warp');
 result[47]&=0xbf;
 check(pages('diving')===upgrade.filter(t=>t.op===241).map(t=>t.operand).join(),'Upgrade dialogue');
 check(!(start[32]&128)&&start[11]===7&&(result[32]&128)&&!result[11]&&result.equals(party('surface')),'EE, F2 and F5 after eight FD returns');
 check(party('surface').subarray(1,4).equals(joined.subarray(1,4))&&field('ship')[79]===0&&field('nautilus')[79]===6,'Nautilus retains its parking position');
 // Each FD returns through one parent and emits a return cue followed by
 // that parent's own song. The eighth FD already faces the world and is quiet.
 const calls=sound.requests.slice(shot('ritual-door').serial,shot('surface').serial).map(r=>r.op+'/'+r.arg);
 const route=[103,101,100,59,58,57].flatMap(id=>['7/20','2/'+g.properties[256+id][10]]);
 const music=[];
 let returns=0;
 for(const {op,operand}of upgrade){
  if(op===0xf8)music.push((operand===126?4:operand===127?5:2)+'/'+operand);
  if(op===0xd1)music.push('7/89');
  if(op===0xfd&&++returns===7)music.push(...route,'7/20','2/30','8/127');
 }
 check(returns===8,'Seven parents and final FD');
 check(calls.join()===music.join(),'F8 / D1, seven return cues, engine and restored music '+calls);
 const captures=q.storyShots.filter(s=>s.flight?.submitted);
 const pixels=await auditLandings(data,worldRegion(data,supplied),{home,storyShots:captures},(g,map,s)=>{
  if(map!==315||s.frames<shot('passage').frames)return;
  g.layout=[...g.layout];
  const id=g.selection[map][0],t=g.layout[id]=Buffer.from(g.layout[id]);
  for(const op of ops(196)){
   if(op.op!==214&&op.op!==215)continue;
   const index=t.indexOf(op.op-123);
   if(index>=0)t[index]+=2;
  }
 });
 check(captures.length>=17&&pixels===captures.length*160*144,'All field captures');
 console.log({rolls,battles,pixels});
}

import {auditLiveItems,auditItemPose} from './battle-live-items-audit.mjs';
import {sourceItemUse} from './battle-item-use-source.mjs';
import {targetEnvironment,sourceTarget} from './battle-select-source.mjs';
import {auditTurnCycle,auditPoisonNumbers} from './turn-cycle-source.mjs';
import {auditGuardConfused} from './guard-confused-source.mjs';
import {auditMenuMotion} from './battle-menu-motion.mjs';
import {auditLiveMenu} from './battle-live-menu-audit.mjs';
import {sourceTurn,turnSeed,TURN,OP} from './battle-turn-source.mjs';
import {Q,COMMAND_CAST_BYTES,sourceCommandCast} from './battle-command-cast-source.mjs';
import {C,statusCastTables} from './battle-status-cast-source.mjs';
import {freezeMembershipAudit,freezeMembershipResult,restoreDmaAudit,restoreDmaResult} from './battle-freeze-membership-audit.mjs';
import {auditMenuStoneHead} from './menu-stone-borrowed.mjs';
import {menuMotionCost,readMenuMotionCosts} from './menu-motion-cost.mjs';
import {itemRestoreAudit,readItemRestoreCosts,checkItemRestoreCache} from './item-restore-audit.mjs';
import {cellCallAudit} from './battle-cell-call-profile.mjs';
import {offset} from './render-budget-source.mjs';
import {nativePartyTiles} from './battle-party-oam-source.mjs';
import {numeralSeed,numeralReference} from './battle-numerals-source.mjs';
import {magicSource,magicSourcePixels} from './battle-magic-source.mjs';
import {animationSeed} from './battle-animation-source.mjs';
import {scriptSeed} from './battle-script-source.mjs';
import {deathOwnership,deathPictures,deathMachine,sourceCoordinate,deathSourceVisible} from './battle-death-resources.mjs';
import {commandLoadout,sourceCommand,sourceCommandStrike,sourceDeath} from './battle-command-source.mjs';
import {sourceCollection,COLLECTION} from './battle-collection-source.mjs';
import {contextReference} from './battle-context-source.mjs';
import {livePartyAssets} from './live-party-source.mjs';
import {sourceResult,R} from './battle-result-source.mjs';
import fs from 'node:fs/promises';import {execFile} from 'node:child_process';import {promisify} from 'node:util';
import {ROOT,input,hash,check} from './source.mjs';import {parseSymbols,checkSceneLayout} from './scene-link-layout.mjs';
import {dungeonEntry} from './dungeon-source.mjs';import {encounterOriginal} from './field-encounter-source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';import {livePartyOriginal} from './live-party-source.mjs';
import {playSeedOriginal} from './play-seed-source.mjs';import {nativeReference} from './native-reference.mjs';import {sourceAction} from './engine-fixtures.mjs';
import {memoryAudit,checkMemoryAudit} from './memory-audit.mjs';import {makeMapAssets} from './map-assets.mjs';import {makeObjectAssets} from './object-assets.mjs';
import {fieldPixels} from './exploration-pixels.mjs';import {screenshotRgb} from './map-pixels.mjs';import {screen} from './battle-screen.mjs';
import {partyEntryOracle} from './battle-party-oam-source.mjs';import {residentEnemy} from './battle-resident-bg.mjs';import {terrainAssets,terrainApply,terrainColor} from './battle-terrain.mjs';
import {stoneSurfaces} from './battle-stone-surface.mjs';import {stoneTop} from './battle-stone.mjs';
const sharedArgs=process.argv.filter(s=>s.startsWith('--shared-item='));
check(!sharedArgs.length||(sharedArgs.length===1&&/^--shared-item=(4|20|22|26|17[789]|18[012347]|193|194|195)$/.test(sharedArgs[0])),'Unknown shared item');
const sharedItem=Number(sharedArgs[0]?.split('=')[1]??0);
const spiral=sharedItem===187,killCase=process.argv.find(a=>a.startsWith('--kill='))?.slice(7)??'partial';
check(['partial','immune','all'].includes(killCase)&&(spiral||killCase==='partial'),'Kill verification mode');
const itemBodyProbe=process.argv.includes('--items-elixir-pixels')||!!(sharedItem&&process.argv.includes('--pixels')),itemElixir=process.argv.includes('--items-elixir-pixels')||process.argv.includes('--items-elixir'),itemStone=process.argv.includes('--items-stone'),items=!!sharedItem||itemElixir||itemStone||process.argv.includes('--items');
const stockMode=process.argv.includes('--stock');
const coverMode=process.argv.includes('--cover'),confusedMode=process.argv.includes('--confused');
// Source-valid visible families; equipment/form/HP/status changes below are diagnostic.
const confusedCases=[[1,1,0,0],[0,0,0,0],[2,0,1,0],[3,63,0,0],[0,64,0,0],[1,74,79,0],[2,79,74,0],[3,1,2,0],[0,30,0,32],[1,30,0,8],[2,30,0,40],[3,1,0,0]].map(([actor,right,left,form],i)=>({actor,right,left,form,confused:i!==11}));

const roundsRetarget=process.argv.includes('--rounds-retarget'),roundsDeath=process.argv.includes('--rounds-death'),rounds=stockMode||roundsRetarget||roundsDeath||process.argv.includes('--rounds');
const menuGuard=process.argv.includes('--menu-guard');
const menuStoneHead=process.argv.includes('--menu-stone-head'),menuStone=menuStoneHead||process.argv.includes('--menu-stone'),menuAuto=menuStone||process.argv.includes('--menu-auto'),menu=items||menuGuard||menuAuto||process.argv.includes('--menu');
const collection=process.argv.includes('--collection');
const statusActions=process.argv.includes('--status-actions');
const turns=menu||collection||statusActions||process.argv.includes('--turns');
const casts=process.argv.includes('--casts');
const ailments=process.argv.includes('--ailments');
const stone=process.argv.includes('--stone'),deathAutomatic=process.argv.includes('--death-auto'),death=stone||deathAutomatic||process.argv.includes('--death'),commands=confusedMode||coverMode||ailments||death||process.argv.includes('--commands');
import {png} from './render-budget-pixels.mjs';
import {episodeArgs,episodeItem} from './episode-item.mjs';
const project=episodeArgs(process.argv);
check(!sharedItem||(!project&&!itemStone&&!itemElixir),'One item verification mode');
const {data,local}=await input(),dir=ROOT+(project?'/build/scene-episode':'/build/scene-dungeon'),out=ROOT+(project?'/evidence/episode-':'/evidence/')+(sharedItem?'dungeon-shared-'+sharedItem+(spiral?'-'+killCase:'')+(itemBodyProbe?'-pixels':''):items?(itemBodyProbe?'dungeon-items-elixir-pixels':itemElixir?'dungeon-items-elixir':itemStone?'dungeon-items-stone':'dungeon-items'):stockMode?'dungeon-weapon-stock':confusedMode?'dungeon-confused':coverMode?'dungeon-cover':rounds?(roundsRetarget?'dungeon-rounds-retarget':roundsDeath?'dungeon-rounds-death':'dungeon-rounds'):menuGuard?'dungeon-menu-guard':menuStone?(menuStoneHead?'dungeon-menu-stone-head':'dungeon-menu-stone'):menuAuto?'dungeon-menu-auto':menu?'dungeon-menu':collection?'dungeon-collection':statusActions?'dungeon-status-actions':turns?'dungeon-turns':casts?'dungeon-casts':ailments?'dungeon-ailments':stone?'dungeon-stone':death?(deathAutomatic?'dungeon-death-auto':'dungeon-death'):commands?'dungeon-commands':'dungeon-roundtrip'),rom=dir+'/ff3-scene-layout.gbc';await fs.mkdir(out,{recursive:true});
const built=JSON.parse(await fs.readFile(dir+'/report.json')),entry=JSON.parse(await fs.readFile(dir+'/field-entry.json')),bytes=await fs.readFile(rom),romSha256=hash(bytes),coreSha256=hash(await fs.readFile(local.mesenCore));
const episode=project?await episodeItem(data,local.text,project):null;
check(!episode||(itemElixir&&episode.presetId===168&&JSON.stringify(episode)===JSON.stringify(built.episode)),'Pass matching Elixir draft and --items-elixir or --items-elixir-pixels');
function episodeReference(rom,b,counters,table){
 const at=b[R.actor]*64+46,input=Buffer.from(b);
 check(b[at]===episode.slot&&b[Q.bag]===episode.slot&&b[Q.bag+32]===episode.quantity,'Reserved episode identity returned before execution');
 // Only the NES oracle sees its native item number. Keep the original calculation and debit.
 input[at]=input[Q.bag]=episode.presetId;
 const q=sourceCommandCast(rom,input,counters,table);
 for(const key of [at,Q.bag,Q.command+6]){
  check(q.ok&&q.state[key]===episode.presetId,'Expected original item identity');
  q.state[key]=episode.slot;
 }
 return q;
}
check(romSha256===built.romSha256&&coreSha256==='1ba99d2c848e007c60cbd7fceca058440758eb44837a93a6724d29d72723c994','Exact dungeon/core artifacts');
for(const [k,v]of Object.entries(dungeonEntry(data)))check(JSON.stringify(entry[k])===JSON.stringify(v),'Source entry '+k);
const all=parseSymbols(await fs.readFile(rom.replace('.gbc','.noi'),'utf8')),layout=checkSceneLayout(all),symbols=Object.fromEntries(Object.entries(all).filter(([k])=>k.startsWith('_')).map(([k,v])=>[k.slice(1),v]));
const config=out+'/config.json',output=out+'/result.json',run=promisify(execFile);let home;
if(process.argv.includes('--reuse')){const old=JSON.parse(await fs.readFile(config));check(old.romSha256===romSha256,'Fresh dungeon evidence');home=old.home;}
else{
 home=await fs.mkdtemp(ROOT+'/.local/mesen-dungeon-');const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
 const audit='local sym={'+Object.entries(symbols).filter(([,v])=>v>=0xc000&&v<=0xffff).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8')+'\nlocal encounterPc='+(symbols.ff3_field_encounter&65535)+'\nlocal encounterBank='+(symbols.ff3_field_encounter>>>16)+'\n'+await fs.readFile(ROOT+'/tools/dungeon-audit.lua','utf8')+'\nlocal memoryDmaBegin='+symbols.ff3_text_wram_dma_begin+'\nlocal memoryDmaEnd='+symbols.ff3_text_wram_dma_end+'\n'+await memoryAudit()+(death?freezeMembershipAudit(symbols,stone?stoneSurfaces(data).map(s=>s.occupied):undefined)+restoreDmaAudit(symbols,stone?stoneSurfaces(data).map(s=>s.occupied):undefined):'');
 const motionAudit=(menu||rounds||coverMode||confusedMode)?(await fs.readFile(ROOT+'/tools/menu-motion-audit.lua','utf8'))+await menuMotionCost(dir,symbols,bytes)+'\nlocal gcAllHits='+(coverMode||confusedMode)+'\n'+await fs.readFile(ROOT+'/tools/guard-confused-audit.lua','utf8'):'';
 const cycleAudit=(rounds||coverMode||confusedMode)?'\nlocal tcCover='+(coverMode||confusedMode)+'\nlocal tcAllNumbers='+(stockMode||roundsRetarget||coverMode||confusedMode)+'\nlocal tcCommand='+symbols.ff3_live_command_update+'\nlocal tcTurn='+symbols.ff3_live_turn_update+'\nlocal tcScript='+symbols.ff3_script_video+'\nlocal tcNumberStart='+symbols.ff3_numerals_start+'\nlocal tcNumberAck='+symbols.ff3_animation_ack+'\n'+await fs.readFile(ROOT+'/tools/turn-cycle-audit.lua','utf8'):'';
 const costs=deathAutomatic?await cellCallAudit(dir+'/battle-death-video.lst',symbols,bytes):'';
 const retargetMasks=roundsRetarget?Array.from({length:5120},(_,i)=>{const mask=i%256,layout=Math.floor(i/256)%10,back=i>=2560;try{return sourceTarget(data,targetEnvironment(data,layout,mask,back),Buffer.alloc(11),0,{begin:true})[0];}catch(e){if(e.message==='No targetable monster')return 0;throw e;}}):[];
 await fs.writeFile(config,JSON.stringify({episodeSlot:episode?.slot,dll:local.mesenCore,home,rom,romSha256,coreSha256,symbols,fieldBytes:layout.fieldBytes,auditPath,audit:audit+'\n'+costs+'\n'+motionAudit+cycleAudit+(items?'\nlocal itemRasterLcd='+symbols.ff3_live_item_lcd+'\n'+await fs.readFile(ROOT+'/tools/item-pose-audit.lua','utf8')+await itemRestoreAudit(dir,symbols,bytes):''),output,sharedItem,killCase,items,itemStone,itemElixir,itemBodyProbe,stockMode,coverMode,confusedMode,confusedCases:confusedCases.map(v=>({...v,refresh:{animation:animationSeed(22,{flags:128,previous:Array(8).fill(255),status:Array.from({length:4},(_,i)=>[i===v.actor?v.form:0,i===v.actor&&v.confused?32:0]).flatMap(([a,b])=>[...contextReference(data)(2,Buffer.from([a,b,0,0,0,0,0,0])).state.subarray(2,4)])}).toString("hex"),script:scriptSeed(0,{speed:8,effect:22,result:2,messages:[]}).toString("hex")}})),rounds,roundsDeath,roundsRetarget,retargetMasks,commands,turns,menu,menuGuard,menuAuto,menuStone,menuStoneHead,collection,statusActions,menuAutoRefresh:{animation:animationSeed(22,{flags:128,previous:Array(8).fill(0),status:(menuStone?[menuStoneHead?64:0,0,0,menuStoneHead?0:32,64,32,0,0]:[0,0,0,32,0,80,0,0]).flatMap((v,i,a)=>i%2?[]:[...contextReference(data)(2,Buffer.from([v,a[i+1],0,0,0,0,0,0])).state.subarray(2,4)])}).toString("hex"),script:scriptSeed(0,{speed:8,effect:22,result:2,messages:[]}).toString("hex")},statusActionRefresh:{animation:animationSeed(22,{flags:128,previous:Array(8).fill(0),status:[0,136,0,80,0,136,64,0].flatMap((v,i,a)=>i%2?[]:[...contextReference(data)(2,Buffer.from([v,a[i+1],0,0,0,0,0,0])).state.subarray(2,4)])}).toString("hex"),script:scriptSeed(0,{speed:8,effect:22,result:2,messages:[]}).toString("hex")},casts,ailments,death,stone,deathAutomatic,stoneRefresh:[Array(8).fill(0),[64,0,64,0,68,0,65,0],[192,0,64,0,68,0,65,0]].map(status=>({status:Buffer.from(status).toString("hex"),animation:animationSeed(22,{flags:128,previous:Array(8).fill(255),status}).toString("hex"),script:scriptSeed(0,{speed:8,effect:22,result:2,messages:[]}).toString("hex")})),postDeathMagic:{animation:animationSeed(19,{flags:128,spell:29,magic:0,attacker:128,targets:128,hit:128,types:Array(8).fill(0)}).toString('hex'),script:scriptSeed(0,{speed:8,effect:19,result:2,messages:[]}).toString('hex')}}));
 const env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
 for(const [args,file]of [[['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','--output',out+'/verifier','--configfile',ROOT+'/tools/Capture/NuGet.Config'],'build.log'],[[out+'/verifier/VerifyDungeon.dll',config],'run.log']]){try{const r=await run(local.dotnet,args,{cwd:ROOT,env,timeout:1200000,maxBuffer:8e6});await fs.writeFile(out+'/'+file,r.stdout+r.stderr);}catch(e){await fs.writeFile(out+'/'+file,(e.stdout||'')+(e.stderr||''));throw e;}}
}
const actual=JSON.parse(await fs.readFile(output));check(actual.done&&actual.romSha256===romSha256&&actual.boots===1&&actual.entries.length===3,'Three natural encounters in one boot');
const log=await fs.readFile(output+'.audit.log','utf8'),captureCount=Number([...log.matchAll(/encounter-entropy-count:(\d+)/g)].at(-1)?.[1]),captures=[...log.matchAll(/encounter-entropy:(\d+):([a-f0-9]+):([a-f0-9]+)/g)].slice(-3);
check(captureCount===3&&captures.length===3,'Exactly one seed per natural encounter');
const rollsCount=Number([...log.matchAll(/dungeon-roll-count:(\d+)/g)].at(-1)?.[1]),rolls=[...log.matchAll(/dungeon-roll:(\d+):([a-f0-9]+)/g)].slice(-rollsCount);check(rollsCount>3&&rolls.length===rollsCount,'Read-only source probability observations');
let successes=0,previous;
for(const m of rolls){const f=Buffer.from(m[2],'hex');check(f[24]===181&&f[25]===6,'Unmodified source map/rate');if(previous)for(const i of [14,15,76])check(f[i]===previous[i],'Continuous field RNG '+i);f[17]=Number(m[1]);const next=encounterOriginal(data,14,f);previous=next;if(next[10]&32){const chosen=actual.entries[successes++];check(chosen&&chosen.formation===next[77],'Original probability and formation choice');}}
check(successes===3,'No missing natural encounters');
const catalog=JSON.parse(await fs.readFile(dir+'/encounter-resources.json'));
for(const [i,e]of actual.entries.entries()){
 const c=captures[i],f=Buffer.from(c[2],'hex');check(Number(c[1])===e.seed&&playSeedOriginal(data,f,Buffer.from(c[3],'hex'))===e.seed,'Original ADC over live GBC owners '+i);
 const expected=encounterEntryOriginal(data,e.formation,e.seed,Buffer.from(e.before,'hex')),derived=livePartyOriginal(data,Buffer.from(e.before,'hex'));
 check(e.counts===Buffer.from(expected.counts).toString('hex')&&e.type===expected.type&&e.first===expected.first&&e.rng===expected.rng.toString('hex'),'Original counts/entry/RNG '+i);
 check(Buffer.from(e.party,'hex').subarray(256,768).equals(derived.state.subarray(256,768)),'Current canonical party '+i);
 const profile=catalog.profiles.find(p=>p.key.join()===[e.formation,...expected.counts,+(e.type===136)].join());check(profile?.profile===e.profile&&e.background===8,'Selected original resources '+i);
}
if(turns){
 const v=actual.turnRun,e=actual.entries[0],original=encounterEntryOriginal(data,e.formation,e.seed,Buffer.from(e.before,'hex')),b=turnSeed();
 b.set(Buffer.from(v.recordsBefore,'hex'));b[OP]=3;b.set(sourceTurn(data,b).state);b[OP]=0;const cursor=Buffer.from(v.rngBefore,'hex'),ai=sourceTurn(data,b,[...cursor.subarray(1)],original.table);
 let enemyExpected=ai.state.subarray(0,828);
 if(menu){const c=Buffer.alloc(COLLECTION.bytes);c.set(enemyExpected);c.set(Buffer.from(v.fightBefore,'hex'),COLLECTION.fight);c[COLLECTION.ui+1]=255;c.set(Buffer.from(e.party,'hex').subarray(192,256),COLLECTION.bag);c[COLLECTION.op]=6;const restored=sourceCollection(data,c);check(restored.ok,'Original 81A0 before menu');enemyExpected=restored.state.subarray(0,828);}
 check(ai.ok&&enemyExpected.toString('hex')===v.enemies,'Actual original enemy action tuples and turn entry');
 check(Buffer.concat([cursor.subarray(0,1),ai.counters]).toString('hex')===v.rngEnemies,'Enemy RNG cadence');
 b.set(Buffer.from(v.selected,'hex'));b.fill(0,TURN,TURN+17);const canonical=Buffer.from(e.party,'hex');for(let i=0;i<4;i++)b[TURN+13+i]=canonical[280+i*64];b[OP]=1;
 const order=sourceTurn(data,b,menu?[...Buffer.from(actual.menuShots.at(-1).rng,'hex').subarray(1)]:[...ai.counters],original.table);check(Buffer.concat([order.state.subarray(TURN,TURN+17),Buffer.from([0])]).toString('hex')===v.order,'Actual original order and terminator');
 check(Buffer.concat([cursor.subarray(0,1),order.counters]).toString('hex')===v.rngOrdered,'Order RNG cadence');
 const ids=[...order.state.subarray(TURN,TURN+13)],count=ids.indexOf(255);check(count===v.count&&count>(menuStoneHead?2:4),'Every source-eligible actor in the order');
 check(actual.commands.length===(menuStone?0:spiral&&killCase==='all'?1:count)&&v.executed===actual.commands.length,'Explicit executed action scope');if(menuStone&&!menuStoneHead)check(v.rejectedConfused,'Confused weapon preflight');
 for(let i=0;i<actual.commands.length;i++){const action=actual.commands[i];check(action.actor===(ids[i]&128?(ids[i]&7)+4:ids[i]),'Original dispatch sequence');check(action.rngBefore===(i?actual.commands[i-1].rngAfter:v.rngOrdered),'Continuous preparation/action RNG');const expected=Buffer.from(i?actual.commands[i-1].after:v.selected,'hex');if(!i&&statusActions){expected[193]=64;expected[236]=19;expected[238]=218;expected[201]=5;}check(action.before===expected.toString('hex'),'No undeclared command record edits');}
}
const detailedLog=(menu||rounds||coverMode||confusedMode)?await fs.readFile(output+'.detail.log','utf8'):log;if(menu||rounds||coverMode||confusedMode)check(actual.detailAuditCaptured,'Detailed observations captured before ring eviction');
const cycleAudit=rounds?auditTurnCycle(data,detailedLog,actual,bytes,symbols,{retarget:roundsRetarget,stock:stockMode}):null;
if(stockMode){const shots=actual.roundShots.filter(v=>v.label.startsWith('attack-'));check(shots.length===8&&new Set(shots.map(v=>v.serial)).size===8&&shots.some(v=>v.owner===18),'Each party attack has a stable hardware capture; weapon and number owners remain automatic');check(actual.entries[1].before===cycleAudit.canonical,'Consumed equipment survives field return before the next natural encounter');}
const guardCalls=(menu||rounds||coverMode||confusedMode)?auditGuardConfused(data,detailedLog):null;
if(menuGuard)check(guardCalls.guard===4,'Actual guard execution observed');
if(menuAuto&&!menuStone)check(guardCalls.confused===1,'Actual confused attack observed');
const motion=menu?auditMenuMotion(data,detailedLog):null;
if(menu)motion.costs=readMenuMotionCosts(detailedLog);
if(menuStoneHead)motion.borrowed= auditMenuStoneHead(data,detailedLog,actual);
const itemPose=items?auditItemPose(data,detailedLog,sharedItem===183||spiral):null;
const menuAudit=items?await auditLiveItems(data,local,actual,episode,sharedItem):menu?await auditLiveMenu(data,local,actual):null;
if(items){menuAudit.restoreCosts=readItemRestoreCosts(detailedLog);menuAudit.restoreCache=checkItemRestoreCache(detailedLog,!!sourceItemUse(data,sharedItem||(itemElixir?168:166),sharedItem?21:0).showHp);}
if(collection){
 check(actual.collectionRuns.length===13,'Collector begin/pick/accept/previous/confirmation trace');
 for(const v of actual.collectionRuns){const b=Buffer.concat([Buffer.from(v.before,'hex'),Buffer.from(v.request,'hex')]);check(b.length===COLLECTION.bytes,'Actual collector ABI');const r=sourceCollection(data,b);check(r.ok&&r.state.subarray(0,COLLECTION.op).toString('hex')===v.after,'Original canonical collector state/bag/defense');check(v.rngBefore===v.rngAfter,'Selection does not draw RNG');}
 check(actual.turnRun.selected===actual.collectionRuns.at(-1).after.slice(0,828*2),'Confirmed collector feeds actual order and commands');
}
if(casts){
 check(actual.rejectedCast?.error===8&&actual.rejectedCast.preserved,'Unsupported before cost/RNG/presentation');
 check(actual.castRuns.length===14,'Real status cast commands');const e=actual.entries[0],original=encounterEntryOriginal(data,e.formation,e.seed,Buffer.from(e.before,'hex')),project=contextReference(data),icons=livePartyAssets(data).live_party_icons;
 for(const [index,v]of actual.castRuns.entries()){
  const input=Buffer.alloc(COMMAND_CAST_BYTES);Buffer.from(v.before,'hex').copy(input);input[R.actor]=v.actor;Buffer.from(e.party,'hex').subarray(192,256).copy(input,Q.bag);
  const cursor=Buffer.from(v.rngBefore,'hex'),r=sourceCommandCast(data,input,[...cursor.subarray(1)],original.table);check(r.ok,'Source cast accepted');
  check(r.state.subarray(0,828).toString('hex')===v.calculated&&r.state.subarray(Q.cast,Q.command).toString('hex')===v.castInput&&r.state.subarray(Q.command,Q.bag).toString('hex')===v.callInput,'Original cast records/numbers/messages '+index);
  const a=Buffer.from(v.submitted,'hex'),before=Buffer.from(v.before,'hex'),old=Buffer.alloc(8);
  for(let i=0;i<4;i++){const x=project(2,Buffer.from([before[i*64+1],before[i*64+2],0,0,0,0,0,0])).state;old[i*2]=x[2];old[i*2+1]=x[3];}
  check(a.subarray(16,24).equals(old),'Pre-cure display retained');check(a[3]===v.spell&&a[4]===0&&a[11]===r.state[Q.cast+C.mask]&&a[12]===r.state[Q.cast+C.hit],'Original cast animation inputs');
  const committed=sourceResult(data,r.state.subarray(0,828),0,r.counters,original.table),after=sourceResult(data,committed.state,4,committed.counters,original.table);
  check(after.state.toString('hex')===v.after,'Original cast commit/outcome '+index);check(Buffer.concat([cursor.subarray(0,1),r.counters]).toString('hex')===v.rngAfter,'Shared cast RNG');
  const actualIcons=Buffer.from(v.icons,'hex'),vram=Buffer.from(v.screen.vram,'hex');for(let i=0;i<4;i++){const icon=project(2,Buffer.from([after.state[i*64+1],after.state[i*64+2],0,0,0,0,0,0])).state[4];check(actualIcons[8+i]===icon,'Calculated status icon');if(icon<8)check(vram.subarray(0x490+i*64,0x4d0+i*64).equals(icons.subarray(icon*64,icon*64+64)),'Original status icon dots');}
  check(index!==0||[0,1,2,3].every(i=>after.state[i*64+1]&4),'Blind calculated on all four');check(index!==1||[0,1,2,3].every(i=>!(after.state[i*64+1]&4)),'Blind cured on all four');check(index!==3||(after.state[1]&16),'Silence calculated on selected actor');check(index!==4||(after.state[1]===16&&r.state[Q.cast+C.hit]===0),'Original BBF3 status priority rejects blind after silence');
  check(a.subarray(48,80).equals(r.state.subarray(Q.cast+C.numbers,Q.cast+C.numbers+32))&&a.subarray(80).equals(r.reflect.subarray(1)),'Both numeral pages and reflect masks '+index);
  if(index===5)check(after.state[66]&4,'Gradual stone on survivor');
  if(index===6)check(after.state[129]&2,'Poison on survivor');
  if(index===8){
   const slot=4+Math.clz32(v.mask)-24;
   check((before[slot*64+18]&128)&&r.state[Q.cast+C.messageKind]===1&&
    before.readUInt16LE(slot*64+3)-after.state.readUInt16LE(slot*64+3)===a.readUInt16LE(48+(slot-4)*2),'Undead reversal and damage numeral');
  }
  check(!!r.reflect[0]===[7,9,11,12,13].includes(index),'Actual rebound '+index);
  if(index===13)check(v.digits.length===64&&r.reflect[0]===128&&a[12]===240,'Both AD2B pages on a mixed cast');
  if(!v.gated&&index<5)continue;
  const ms=magicSource(data,{profile:e.type===136?2:0,spell:v.spell,mask:r.state[Q.cast+C.hit],enemy:!!v.weapon,itemActor:v.weapon?v.actor:null,reflect:r.reflect,formation:e.formation,counts:[...Buffer.from(e.counts,'hex')],offsets:catalog.profiles.find(p=>p.profile===e.profile).enemyYOffsets,rows:Array.from({length:4},(_,i)=>Buffer.from(e.party,'hex')[527+i*64]&1)});
  const requests=actual.requests.slice(v.soundStart,v.soundEnd);
  const sounds=ms.sounds.map(id=>[id===255?8:7,id&127]);
  if(v.weapon)sounds.unshift([8,127]);
  check(requests.length===sounds.length&&requests.every(({op,arg},i)=>op===sounds[i][0]&&arg===sounds[i][1]),'Original body sound order '+index);
  if(v.gated){
   check(v.pictures.length===ms.frames.length,'Every original magic picture '+index+' '+v.pictures.length+'/'+ms.frames.length);const base=screen(v.pictures[0].screen);for(const[i,f]of v.pictures.entries()){check(f.source===ms.frames[i].raw.toString('hex'),'Original live cast OAM '+index+'/'+i);check(screen(f.screen).equals(magicSourcePixels(ms.frames[i],base,e.type===136)),'Live cast complete pixels '+index+'/'+i);}
   const link=(name,off,size)=>{const a=symbols[name],p=(a>>>16)*16384+(a&16383)+off;return bytes.subarray(p,p+size);};
   const anchors=link('effect_anchors',e.profile*16,16);
   let frames=0;
   for(let page=0;page<2;page++){
    const seed=Buffer.from(link('effect_seeds',e.profile*96,96));
    a.copy(seed,0,48+16*page,64+16*page);before.copy(seed,16,R.types,R.types+8);
    seed[48]=(a[2]>>(6+page))&1;
    for(let slot=0;slot<4;slot++)seed[40+slot]=208+16*(Buffer.from(e.party,'hex')[527+slot*64]&1);
    const trace=numeralReference(data,seed);
    for(const [i,{state,oam}]of trace.slice(0,-1).entries()){
     const f=v.digits[frames++],n=state[91]*4,where=index+'/'+page+'/'+i;
     check(f&&Buffer.from(f.source,'hex').subarray(0,n).equals(oam.subarray(0,n)),'AD2B source digits '+where);
     check(Buffer.from(f.screen.vram,'hex').subarray(0xdf0,0x1000).equals(link('effect_tiles',0,528)),'AD2B glyphs '+where);
     const digits=[];
     for(let j=0,slot=0;j<n;j+=16,slot++){
      if(seed[48])while(slot<8&&seed[16+slot]===255)slot++;
      const dx=seed[48]?anchors[slot*2]-oam[j+3]:seed[49]?-16:-80;
      const dy=seed[48]?anchors[slot*2+1]-seed[32+slot]:-33-slot*4;
      for(let k=j;k<j+16;k+=4)if(oam[k+1]&&oam[k]<239)digits.push(16+Math.max(0,Math.min(136,oam[k]+dy)),8+oam[k+3]+dx,223+oam[k+1]-0x56,3);
     }
     check(digits.length&&Buffer.from(f.screen.oam,'hex').subarray(0,digits.length).equals(Buffer.from(digits)),'AD2B physical digits '+where);
    }
   }
   check(v.digits.length===frames&&(!r.reflect[0]||frames>=32),'All numeral waits '+index);
   if(r.reflect[0])await fs.writeFile(out+'/reflect-'+index+'.png',png(screen(v.pictures[3].screen)));
  }
 }
}
let coverNumbers=null;const coverInputs=[];
let earthquake;
if(commands||turns){
 check(actual.commands.length===(confusedMode?12:coverMode?6:menuStone?0:turns?actual.turnRun.executed:death||ailments?2:1),'Actual resolved commands');
 for(const v of actual.commands){const s=Buffer.from(v.before,'hex'),f=Buffer.from(v.fightBefore,'hex'),canonical=Buffer.from(v.canonical,'hex'),cursor=Buffer.from(v.rngBefore,'hex'),e=actual.entries[v.cycle??0];
 if(v.actor<4){f[128]=canonical[515+v.actor*64];f[129]=canonical[517+v.actor*64];}f[135]=s[819];s[R.actor]=v.actor;
 const original=encounterEntryOriginal(data,e.formation,e.seed,Buffer.from(e.before,'hex'));
 if(turns){const rows=turnSeed(5);rows.set(s);rows[TURN+13]=original.layout;const updated=sourceTurn(data,rows);check(updated.ok,'Original rows before ordered action');s.set(updated.state.subarray(0,828));}
 let r;if(items&&(s[v.actor*64+44]&8)){const b=Buffer.alloc(COMMAND_CAST_BYTES);b.set(s);b.set(canonical.subarray(192,256),Q.bag);b.set(canonical.subarray(256,512),Q.party);const q=(episode?episodeReference:sourceCommandCast)(data,b,[...cursor.subarray(1)],original.table);check(q.ok,'Original selected item execution');check(v.cast===q.state.subarray(Q.cast,Q.cast+69).toString('hex'),'Original complete item calculation/numerals');r={cast:true,ok:q.ok,s:q.state.subarray(0,828),call:q.state.subarray(Q.command,Q.command+11),f:Buffer.from(f),counters:q.counters};r.f.set(q.state.subarray(Q.cast+C.messages,Q.cast+C.messages+20),0);check(Buffer.from(v.canonicalAfter,'hex').subarray(192,256).equals(q.state.subarray(Q.bag,Q.bag+64)),'Original consumed item after execution');}else r=sourceCommand(data,{s,f,loadout:commandLoadout(canonical,s,v.actor),jobs:Array.from({length:4},(_,i)=>canonical[256+i*64]),counters:[...cursor.subarray(1)]},original.table);check(r.ok,'Source live command accepted');
 const committed=r.call[0]?sourceResult(data,r.s,0,r.counters,original.table):{state:r.s,counters:r.counters};
 if((death&&v.actor<4)||(spiral&&r.cast&&r.call[5])){let mask=0;for(let i=0;i<8;i++)if(committed.state[R.dead+i]&128)mask|=128>>i;const removed=sourceDeath(data,e.type===136,mask,1,[...committed.state.subarray(R.types,R.types+8)]);committed.state.set(removed.types,R.types);committed.state[R.remaining]=removed.remaining;check(removed.counts.toString('hex')===v.credit,'Original death credit');}
 const after=sourceResult(data,committed.state,4,committed.counters,original.table);
 if(spiral&&r.cast&&killCase==='all'){
  check(v.after===committed.state.toString('hex'),'Death and credit before result check');
  check(after.state[R.result]&&after.state.toString('hex')===actual.turnRun.terminal,'Original victory before the next actor');
 }else check(after.state.toString('hex')===v.after,'Original full command/status/outcome records');
 if(coverMode||confusedMode){check(r.cover.toString('hex')===v.cover,'Original cover masks and per-command reset');
 const values=Buffer.alloc(16,255),empty=Buffer.alloc(16,255);r.f.copy(values,r.f[138]*2,169,171);r.f.copy(empty,(v.actor&3)*2,171,173);const common={types:s.subarray(R.types,R.types+8),attacker:128>>(v.actor&3),targets:r.call[4],hit:r.call[5]};coverInputs.push({...common,enemy:0,values},{...common,enemy:+(v.actor>=4),values:empty});
 }
 check((r.cast||r.f.toString('hex')===v.fight)&&r.call.toString('hex')===v.call,'Original arithmetic/numerals/messages/visual inputs');
 if(sharedItem===183&&r.cast){
  earthquake=magicSource(data,{profile:e.type===136?2:0,spell:7,mask:r.call[5],enemy:true,itemActor:v.actor,formation:e.formation,counts:original.counts,rows:Array.from({length:4},(_,i)=>canonical[527+i*64]&1),quake:{table:original.table,counters:r.counters}});
  r.counters=earthquake.counters;
 }
 const rendered=v.actor<4&&r.call[0]===4?sourceCommandStrike(data,{formation:e.formation,counts:original.counts,back:e.type===136,actor:v.actor,target:r.call[2]&7,partyTarget:!(r.call[3]&64),confused:!!(s[v.actor*64+2]&32),form:s[v.actor*64+1]&40,weapons:r.call.subarray(8,10),hits:r.f.subarray(167,169),table:original.table,counters:r.counters}):r.counters;
 check(Buffer.concat([cursor.subarray(0,1),rendered]).toString('hex')===v.rngAfter,'Shared calculation/animation RNG cursor');
 }}
if(coverMode){check(actual.commands.map(v=>v.cover).join()==='0000,0000,4080,0000,0000,0000','Real resident Knight cover, next action reset and re-entry reset');check(guardCalls.hit===6,'All six real hit consumers observed');coverNumbers=auditPoisonNumbers(data,detailedLog,bytes,symbols,'turn-attack-number',coverInputs);check(coverNumbers.groups===12&&coverNumbers.renderedGroups===6&&coverNumbers.frames===192,'Six attacks retain both number calls and every original visible wait');}
if(confusedMode){for(const [i,v]of actual.commands.entries()){const d=confusedCases[i],p=Buffer.from(v.canonical,'hex'),b=Buffer.from(v.before,'hex');check(v.actor===d.actor&&p[515+d.actor*64]===d.right&&p[517+d.actor*64]===d.left&&b[d.actor*64+1]===d.form&&!!(b[d.actor*64+2]&32)===d.confused,'Requested weapon/form/status case '+i);}check(guardCalls.confused===12&&guardCalls.hit===12,'Every new party attack and hit owner observed');coverNumbers=auditPoisonNumbers(data,detailedLog,bytes,symbols,'turn-attack-number',coverInputs);check(coverNumbers.groups===24&&coverNumbers.renderedGroups===12&&coverNumbers.frames===384,'Every new party attack numeral wait');}
if(statusActions){
 check(actual.statusMessages.length===actual.turnRun.count-1,'Every recovery action message captured');const messages=new Set(actual.statusMessages.map(m=>m.message));for(const id of [84,85,94,95])check(messages.has(id),'Recovery/retention message '+id);
 const skipped=actual.commands.find(v=>v.actor===3);check(Buffer.from(skipped.call,'hex')[0]===0&&Buffer.from(skipped.after,'hex')[201]===5&&skipped.rngBefore===skipped.rngAfter,'Stone cancels spell without MP/RNG/script');
 for(const v of actual.commands){if(v.actor===3)continue;const before=Buffer.from(v.before,'hex'),after=Buffer.from(v.after,'hex'),call=Buffer.from(v.call,'hex');check(call[0]===1&&before.readUInt16LE(v.actor*64+3)===after.readUInt16LE(v.actor*64+3),'Status action causes no HP damage');}
}
if(ailments){const project=contextReference(data),assets=livePartyAssets(data);for(const [index,v]of actual.commands.entries()){const records=Buffer.from(v.after,'hex'),icons=Buffer.from(v.icons,'hex'),vram=Buffer.from(v.screen.vram,'hex');for(let i=0;i<4;i++){const status=project(2,Buffer.from([records[i*64+1],records[i*64+2],0,0,0,0,0,0])).state[4];check(icons[8+i]===status,'Current canonical icon after command '+index+'/'+i);if(status<8)check(vram.subarray(0x490+i*64,0x4d0+i*64).equals(assets.live_party_icons.subarray(status*64,status*64+64)),'Original icon patterns restored '+index+'/'+i);}check(icons[10]===(index===0?5:255),'Poison icon added then removed');}}
const last=Buffer.from(actual.audio.at(-1).consumed,'hex'),ref=nativeReference(data,await fs.readFile(dir+'/conversion.bin'),{plan:[],ticks:last.readUInt32LE(0)+32,beforeTick(c,t){for(const r of actual.requests)if(r.tick===t)sourceAction(c,r.op,r.arg);}});let end,base;
const baseEvents=Buffer.from(actual.audioBase,'hex').readUInt32LE(4);
for(const a of actual.audio){const b=Buffer.from(a.consumed,'hex'),n=b.readUInt32LE(4);if(n){end=ref.advanceToEvent(n);if(n===baseEvents)base={...end};check(end.ticks===b.readUInt32LE(0)&&end.sourceHash===b.readUInt16LE(8)&&end.gbHash===b.readUInt16LE(10),'Original live audio stream');}}
const bus=[...log.matchAll(/roundtrip-bus:([\d,]+)/g)].at(-1)?.[1].split(',').map(Number);check(bus&&bus[0]>0&&bus[2]>0&&[1,3,5,8].every(i=>bus[i]===0),'Safe video/audio bus');check(base&&bus[6]===end.gbWrites-base.gbWrites&&bus[7]===end.gbHash,'Every actual APU write since observer attachment');const memory=checkMemoryAudit(log);
const timerIfLost=Number([...log.matchAll(/roundtrip-timer-if:(\d+)/g)].at(-1)?.[1]);check(timerIfLost===0,'No pending hardware timer request erased by IF write');
const timed=actual.audio.filter(a=>Buffer.from(a.consumed,'hex').readUInt32LE(4)>0);let elapsed=0,previousTimer=timed[0].timer,min=0,max=0;for(const a of timed){elapsed+=(a.timer-previousTimer)&65535;previousTimer=a.timer;const drift=elapsed/4096-(a.master-timed[0].master)/a.rate;min=Math.min(min,drift);max=Math.max(max,drift);}check(max-min<0.0005,'Continuous hardware audio timer');
const files=(await fs.readdir(home+'/Screenshots')).filter(n=>n.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})),assets=makeObjectAssets(data,makeMapAssets(data,{verify:false}),{verify:false}),ordered=[actual.shots[0]];
for(let i=0;i<3;i++){ordered.push(actual.entries[i]);if(rounds&&i===0)ordered.push(...actual.roundShots.map(p=>({...p,command:true})));if(casts&&i===0)ordered.push(...actual.castRuns.map(p=>({...p,command:true})));if(coverMode||confusedMode)actual.commands.filter(p=>p.cycle===i).forEach((p,j)=>{ordered.push(...actual.specialShots.filter(q=>q.cycle===i&&q.index===j).map(q=>({...q,command:true})));ordered.push({...p,command:true});});if(!coverMode&&!confusedMode&&(commands||turns)&&i===0){if(death)ordered.push(...actual.deathFrames.filter(f=>f.shot).map(f=>({...f,command:true})));if(turns){if(menu)ordered.push(...actual.menuShots.flatMap((p,j)=>[...(actual.itemScrollShots??[]).filter(s=>s.before===j).map(s=>({...s,command:true})),{...p,command:true}]));if(statusActions)ordered.push({...actual.statusIntro,command:true});actual.commands.forEach((p,i)=>{ordered.push(...(actual.specialShots??[]).filter(m=>m.index===i).map(m=>({...m,command:true})));if(statusActions)ordered.push(...actual.statusMessages.filter(m=>m.index===i).map(m=>({...m,command:true})));ordered.push({...p,command:true});});}else ordered.push({...actual.commands[0],command:true});if(ailments)ordered.push({...actual.commands[1],command:true});if(death){ordered.push(...actual.postDeathFrames.filter(f=>f.shot).map(f=>({...f,command:true})));ordered.push({...actual.commands[1],command:true});ordered.push({...actual.magicAfter,command:true});if(stone)ordered.push(...actual.stoneUpdates.flatMap((p,i)=>i===1?[{...p,command:true},{...actual.stoneMagicAfter,command:true}]:[{...p,command:true}]));}}ordered.push(actual.shots[i+1]);}ordered.push(actual.shots[4]);check(ordered.length===files.length,'Every screenshot');
const rgb=v=>{const r=v&31,g=v>>5&31,b=v>>10;return Buffer.from([Math.min(240,(r*26+g*4+b*2)>>2),Math.min(240,(g*24+b*8)>>2),Math.min(240,(r*6+g*4+b*22)>>2)]);};
const stoneAssets=(stone||itemStone)?stoneSurfaces(data):null;
function stonePixels(e){const pixels=new Map();if(!stone&&!itemStone)return pixels;const state=Buffer.from(e.party,'hex'),back=e.type===136,a=stoneAssets[+back];
 for(let actor=0;actor<4;actor++){const status=state[258+actor*64];if((status&192)!==64)continue;const kind=status&32?1:status&8?2:0,row=(state[527+actor*64]&1)^+back,col=(back?0:16)+row*2;
  for(let cell=0;cell<10;cell++)for(let y=0;y<8;y++)for(let x=0;x<8;x++){const at=(actor*3+kind)*160+cell*16+y*2,v=(a.glyphs[at]>>(7-x)&1)|((a.glyphs[at+1]>>(7-x)&1)<<1);if(v)pixels.set((stoneTop[actor]*8+(cell>>1)*8+y)*160+col*8+(cell&1)*8+x,rgb(a.palette.readUInt16LE(v*2)));}
 }return pixels;
}
if(sharedItem){
 const e=actual.entries[0],uses=actual.commands.filter(c=>c.actor===1&&((Buffer.from(c.before,'hex')[108]&24)===8));
 check(uses.length===1,'One shared item execution');
 const v=uses[0],cast=Buffer.from(v.cast,'hex'),prior=Buffer.from(v.canonical,'hex'),after=Buffer.from(v.canonicalAfter,'hex');
 const enemy=sharedItem!==20,spell=menuAudit.selection.spell;
 check(cast[C.spell]===spell&&cast[C.itemId]===sharedItem&&cast[C.itemHits]===(sharedItem<87?1:statusCastTables(data).itemHits[sharedItem-166]),'Selected original spell identity and hits');
 check(cast[C.mask]===(enemy?192:240)&&(spiral||cast[C.hit]!==0),'Whole selected side reached the effect');
 check(prior[192]===sharedItem&&prior[224]===3&&after[224]===(sharedItem<87?3:2),'Weapon retained or consumable spent exactly once');
 const nums=[];
 if(!enemy)for(let i=0;i<4;i++){
  const start=Buffer.from(v.before,'hex').readUInt16LE(i*64+3),end=Buffer.from(v.after,'hex').readUInt16LE(i*64+3);
  const number=cast.readUInt16LE(C.numbers+i*2);
  check(number===(0x8000|(end-start)),'Per-target restored HP and original numeral');
  nums.push(end-start);
 }
 if(enemy&&!cast[4])for(let i=4;i<6;i++){
  const start=Buffer.from(v.before,'hex').readUInt16LE(i*64+3),end=Buffer.from(v.after,'hex').readUInt16LE(i*64+3);
  const number=cast.readUInt16LE(C.numbers+(i-4)*2);
  check(number>0&&number<10000&&end===Math.max(0,start-number),'Enemy damage numeral and HP '+i);
  nums.push(number);
 }
 if(spiral){
  const hit=killCase==='immune'?0:killCase==='all'?192:128;
  check(cast[C.hit]===hit&&cast.subarray(C.numbers,C.numbers+32).every(x=>x===255),'Kill filters and native no-number result');
  if(hit!==192)check(actual.commands.length>1&&actual.commands[1].actor===3,'Next action after Kill');
  if(hit===128){
   const dead=actual.commands.find(c=>c.actor===4);
   check(dead&&Buffer.from(dead.call,'hex')[0]===0&&dead.rngBefore===dead.rngAfter,'Removed enemy action skipped without RNG');
  }
 }
 const whole=earthquake||spiral?actual.menuShots.findLast(s=>s.mode===5):actual.menuShots.find(s=>s.mode===6&&Buffer.from(s.menu,'hex')[4]===(enemy?1:5));
 await fs.writeFile(out+'/targets.png',png(screen(whole.screen)));
 await fs.writeFile(out+'/action.png',png(screen(v.episodeWindows[menuAudit.actionFrame])));
 menuAudit.execution={mask:cast[C.mask],hit:cast[C.hit],hits:cast[C.itemHits],quantity:after[224],nums};
 const ms=earthquake??magicSource(data,{profile:e.type===136?2:0,spell,mask:cast[C.hit],spiral,enemy,itemActor:v.actor,formation:e.formation,counts:[...Buffer.from(e.counts,'hex')],offsets:catalog.profiles.find(p=>p.profile===e.profile).enemyYOffsets,rows:Array.from({length:4},(_,i)=>prior[527+i*64]&1)});
 // B954 owns its first stop. Ordinary B68D has an extra body stop.
 const sounds=ms.sounds.map(value=>[value===255?8:7,value&127]);
 const start=actual.requests.findLastIndex(r=>r.op===7&&r.arg===5)+1;
 const from=earthquake||spiral?start:start+1;
 const requests=actual.requests.slice(from,from+sounds.length);
 check((spiral||actual.requests[start]?.op===8)&&requests.length===sounds.length&&requests.every(({op,arg},i)=>op===sounds[i][0]&&arg===sounds[i][1]),'Original item pose stop and body sounds');
 menuAudit.execution.sounds=ms.sounds.filter(v=>v!==255).length;
 if(spiral){
  const next=actual.requests[from+sounds.length];
  check(!!cast[C.hit]===(next?.op===7&&next?.arg===49),'Death sound immediately after Kill stop only on hit');
  Object.assign(menuAudit.execution,{killCase,credit:[...Buffer.from(v.credit,'hex')],terminal:Buffer.from(actual.turnRun.terminal,'hex')[R.result]});
 }
 if(earthquake){
  const raster=[...detailedLog.matchAll(/quake-scroll:(\d+):(\d+):(\d+)/g)].at(-1);
  check(raster&&+raster[1]>=ms.scroll.filter(Boolean).length&&raster[1]===raster[2]&&+raster[3]===0,'Quake field and fixed footer SCX writes');
  menuAudit.execution.rasterPairs=+raster[1];
 }
 if(itemBodyProbe){
  const pics=v.itemPictures;
  if(spiral){
   const refs=ms.frames.slice(0,-2);
   check(refs.length===(cast[C.hit]?110:0)&&pics.length===refs.length,'Every B385 wait '+pics.length+'/'+refs.length);
   check(!v.itemNumbers.length,'No invented instant-death damage');
   const motion=v.itemMotion,end=8+32+refs.length;
   check(motion.length===end+11&&motion.slice(8,40).every(f=>f.actorTile===67)&&
    motion.slice(40,end).every(f=>f.firstTile===67)&&motion[end].oam===motion[end+1].oam&&
    motion[end+1].source==='f0'.repeat(56),'B0C7 cast and BB12 clear before retreat');
   let peakLine=0;
   for(const [i,f]of refs.entries()){
    const shot=pics[i],raw=Buffer.from(shot.source,'hex'),oam=Buffer.from(shot.screen.oam,'hex');
    check(raw.subarray(0,56).equals(f.raw.subarray(0,56)),'Original actor and orbit OAM '+i+' '+raw.subarray(0,56).toString('hex')+'/'+f.raw.subarray(0,56).toString('hex'));
    if(i<1)continue;
    const tiles=Buffer.from(shot.screen.vram,'hex'),pal=Buffer.from(shot.screen.objPalette,'hex');
    check(tiles.subarray(0x390,0x3b0).equals(nativePartyTiles(f.chr.subarray(0x490,0x4b0)))&&pal.subarray(24,32).equals(f.palette),'Original orbit pattern pair and palette '+i);
    for(let j=24;j<56&&raw[j]<240;j+=4){
     const back=e.type===136,x=back?(247-raw[j+3])&255:raw[j+3],y=raw[j];
     const gx=x<160?x>>1:Math.min(152,x-80),gy=y<44?y>>2:11+(((y-44)*7)>>3);
     check(oam.subarray(j,j+4).equals(Buffer.from([gy+16,8+(back?152-gx:gx),raw[j+1]-16,back?35:3])),'Full spiral OBJ '+i+'/'+j);
    }
    for(let line=16;line<160;line++){
     let n=0;for(let j=0;j<160;j+=4)if(oam[j]<=line&&oam[j]+8>line)n++;
     peakLine=Math.max(peakLine,n);check(n<=10,'Spiral scanline budget');
    }
   }
   menuAudit.execution.pictures=pics.length;menuAudit.execution.peakLine=peakLine;
   const mask=cast[C.hit];
   if(mask){
    await fs.writeFile(out+'/effect.png',png(screen(pics[51].screen)));
    const options={formation:e.formation,counts:[...Buffer.from(e.counts,'hex')],back:e.type===136},a=deathOwnership(data,options),source=deathPictures(data,options,mask);
    check(actual.deathFrames.length===74&&actual.deathFrames.every((f,i)=>f.picture===(i>>1)),'All source death waits '+actual.deathFrames.length);
    for(const f of [...actual.deathFrames,{picture:37,screen:v.screen}]){
     const visible=screen(f.screen);
     for(let y=0;y<88;y++)for(let x=0;x<160;x++){
      const at=y*160+x;if(!a.owner[at])continue;
      const [sx]=sourceCoordinate(a.p,x,0),sy=a.sourceY[at];
      const keep=f.picture<37?deathSourceVisible(source.frames[f.picture],sx,sy):!(a.owner[at]&mask);
      const pos=((y+16)*160+x)*3;
      check(visible.subarray(pos,pos+3).equals(rgb(keep?a.base.words[y*448+x]:0)),'Death stencil '+f.picture+'/'+x+','+y);
     }
    }
    await fs.writeFile(out+'/death.png',png(screen(actual.deathFrames[36].screen)));
    await fs.writeFile(out+'/after.png',png(screen(v.screen)));
   }else check(!actual.deathFrames.length,'No death on immunity');
   menuAudit.execution.deathWaits=actual.deathFrames.length;
  }else if(earthquake){
   const frame=ms.frames.find(f=>f.pc===0x8c8d);
   check(frame&&ms.scroll.length===81&&pics.length===81,'Every Quake wait '+pics.length);
   const tiles=nativePartyTiles(frame.chr.subarray(0x490,0x550));
   for(const [i,p] of pics.entries()){
    const oam=Buffer.from(p.screen.oam,'hex'),vram=Buffer.from(p.screen.vram,'hex');
    check(p.shake===ms.scroll[i],'Original Quake SCX '+i+' '+p.shake+'/'+ms.scroll[i]);
    check(p.source.slice(48,144)===frame.raw.subarray(24,72).toString('hex'),'Original 5C..5E OAM '+i);
    check(vram.subarray(0x390,0x450).equals(tiles)&&Buffer.from(p.screen.objPalette,'hex').subarray(24,32).equals(frame.palette),'All Quake tiles and palette');
    for(let j=24;j<72;j+=4){
     const [y,t,a,x]=frame.raw.subarray(j,j+4);
     check(oam.subarray(j,j+4).equals(Buffer.from([y-17-v.actor*4,x-(e.type===136?8:72),t-16,3|((a&192)>>1)])),'Physical Quake OAM '+i+'/'+j);
    }
   }
   await fs.writeFile(out+'/effect.png',png(screen(pics[0].screen)));
   menuAudit.execution.pictures=pics.length;
  }else{
  check(pics.length===ms.frames.length,'Every original magic wait '+pics.length+'/'+ms.frames.length);
  const base=screen(pics[0].screen);
  for(const [i,p]of pics.entries()){
   check(p.source===ms.frames[i].raw.toString('hex'),'Source magic OAM '+i);
   check(screen(p.screen).equals(magicSourcePixels(ms.frames[i],base,e.type===136)),'Whole magic picture and retained scene '+i);
  }
  await fs.writeFile(out+'/effect.png',png(screen(pics[5].screen)));
  menuAudit.execution.pictures=pics.length;
  }
  if(enemy&&!cast[4]){
   const linked=(name,index,n)=>{const a=symbols[name],pos=(a>>>16)*16384+(a&16383)+index;return bytes.subarray(pos,pos+n);};
   const seed=Buffer.from(linked('effect_seeds',e.profile*96,96));
   cast.copy(seed,0,C.numbers,C.numbers+16);
   Buffer.from(v.before,'hex').copy(seed,16,R.types,R.types+8);
   const trace=numeralReference(data,seed),anchors=linked('effect_anchors',e.profile*16,16);
   check(trace.length===33&&v.itemNumbers.length===32,'All enemy numeral waits');
   for(const [i,f]of v.itemNumbers.entries()){
    const n=trace[i].state[91]*4,raw=trace[i].oam.subarray(0,n);
    check(n>0&&raw.equals(Buffer.from(f.source,'hex').subarray(0,n)),'Enemy numeral OAM '+i);
    const digits=[];
    for(let slot=0,k=0;k<n;k+=16,slot++){
     while(slot<8&&seed[16+slot]===255)slot++;
     check(slot<8,'Numeral group maps to a real enemy');
     const x=anchors[slot*2]-raw[k+3]+8;
     const y=16+Math.max(0,Math.min(136,raw[k]+anchors[slot*2+1]-seed[32+slot]));
     for(let j=k;j<k+16;j+=4)if(raw[j+1]&&raw[j]<239)digits.push(y,x+raw[j+3],223+raw[j+1]-0x56,3);
    }
    check(digits.length&&Buffer.from(f.screen.oam,'hex').subarray(0,digits.length).equals(Buffer.from(digits)),'Physical enemy damage digits '+i);
    check(Buffer.from(f.screen.vram,'hex').subarray(0xdf0,0x1000).equals(linked('effect_tiles',0,528)),'Complete damage glyphs '+i);
   }
   menuAudit.execution.numberFrames=v.itemNumbers.length;
   await fs.writeFile(out+'/numbers.png',png(screen(v.itemNumbers[16].screen)));
  }
  if(!enemy){
   // The user has stepped back by AD2B. This diagnostic party is in the front row.
   const values=[...nums.map(n=>0x8000|n),65535,65535,65535,65535];
   const trace=numeralReference(data,numeralSeed({values,enemy:0,x:[208,208,208,208]}));
   const addr=symbols.effect_tiles,start=(addr>>>16)*16384+(addr&16383);
   // Compare against set 06 in the NES ROM as well as the linked block.
   // A blank extracted tile can match VRAM byte for byte and still draw nothing.
   const chr=offset(0x0d,0xb4c0),original=nativePartyTiles(data.subarray(chr,chr+12*16));
   check(bytes.subarray(start+14*16,start+26*16).equals(original),'Original MISS and recovery glyphs in linked ROM');
   check(Number.isInteger(addr)&&v.itemNumbers.length===32&&trace.length===33,'Every original recovery numeral wait');
   for(const [i,f] of v.itemNumbers.entries()){
    const raw=trace[i].oam,gb=Buffer.from(f.screen.oam,'hex'),tiles=Buffer.from(f.screen.vram,'hex');
    check(f.source===raw.toString('hex')&&tiles.subarray(0xdf0,0x1000).equals(bytes.subarray(start,start+528)),'Recovery source OAM and complete numeral tiles '+i);
    const digits=[];
    for(let j=0;j<64;j+=4)if(raw[j+1]&&raw[j]<239){
     const top=raw[j]-33-4*(j>>4);
     digits.push(Math.min(136,Math.max(0,top))+16,raw[j+3]-72,223+raw[j+1]-0x56,3);
    }
    check(digits.length===32&&gb.subarray(0,digits.length).equals(Buffer.from(digits)),'All four recovery amounts reach physical OAM '+i);
    const picture=screen(f.screen),pal=Buffer.from(f.screen.objPalette,'hex');
    for(let d=0;d<digits.length;d+=4){
     const tile=(digits[d+2]-223-14)*16;
     for(let y=0;y<8;y++)for(let x=0;x<8;x++){
      const bit=128>>x,p=tile+y*2,color=+!!(original[p]&bit)+2*!!(original[p+1]&bit);
      if(!color)continue;
      const at=((digits[d]-16+y)*160+digits[d+1]-8+x)*3;
      check(picture.subarray(at,at+3).equals(rgb(pal.readUInt16LE(24+color*2))),'Visible recovery dot '+i+'/'+d);
     }
    }
   }
   menuAudit.execution.numberFrames=v.itemNumbers.length;
   await fs.writeFile(out+'/numbers.png',png(screen(v.itemNumbers[16].screen)));
  }
 }
}
if(itemElixir){
 const uses=actual.commands.filter(v=>Buffer.from(v.before,'hex')[v.actor*64+46]===(episode?.slot??168));check(uses.length===1,'One button-selected Elixir actually executes');
 const v=uses[0],before=Buffer.from(v.before,'hex'),after=Buffer.from(v.after,'hex'),canonical=Buffer.from(v.canonical,'hex'),next=Buffer.from(v.canonicalAfter,'hex'),cast=Buffer.from(v.cast,'hex');
 check(cast[C.spell]===64&&cast[C.itemId]===168&&cast[C.mask]===128,'Actual Elixir and source single-target selection');
 check(after.readUInt16LE(3)===before.readUInt16LE(5),'Elixir HP restored to battle maximum');
 for(let i=0;i<8;i++)check(after[7+i]===canonical[305+i*2],'Original canonical maximum MP level '+i);
 check(after.subarray(1,3).equals(before.subarray(1,3))&&after.subarray(71,79).equals(before.subarray(71,79)),'Elixir does not cure ailments or restore another actor MP');
 check(next.subarray(256).equals(canonical.subarray(256)),'Battle restoration does not prematurely commit field HP/MP');
 check(cast.subarray(C.numbers,C.numbers+32).every(n=>n===255)&&v.rngBefore===v.rngAfter,'Original Elixir has no invented recovery numerals or RNG');
 check(next[224]===canonical[224]-1,'Exactly one execution debit after reservation return');
 if(episode){
  check(next[192]===episode.slot&&next[224]===episode.quantity-1,'Actual episode debit');
  for(const [i,entry] of actual.entries.entries()){
   const state=Buffer.from(entry.before,'hex');
   check(state[192]===episode.slot&&state[224]===episode.quantity-(i?1:0),'Episode inventory retained across encounters '+i);
  }
 }
 if(itemBodyProbe){const e=actual.entries[0],ms=magicSource(data,{profile:e.type===136?2:0,spell:64,mask:cast[C.hit],rows:Array.from({length:4},(_,i)=>canonical[527+i*64]&1)}),pics=v.itemPictures;
  check(pics.length===ms.frames.length,'Every original Elixir body publication');const base=screen(pics[0].screen);
  for(const [i,p]of pics.entries()){check(p.source===ms.frames[i].raw.toString('hex'),'Original Elixir source OAM '+i);check(screen(p.screen).equals(magicSourcePixels(ms.frames[i],base,e.type===136)),'Whole Elixir dots and retained scene '+i);}
  menuAudit.elixirBody={pictures:pics.length,source:'33/B91A,B937 -> B68D; every original wait, complete pixels',gated:true};
 }

}
if(itemStone){let checked=0;for(const p of [...actual.menuShots,...actual.itemScrollShots,...actual.commands]){const visible=screen(p.screen);for(const[at,color]of stonePixels(actual.entries[0])){check(visible.subarray(at*3,at*3+3).equals(color),'Original stone pixels through item scroll '+at);checked++;}}check(checked>1000,'Stone footer exercised with live items');}
if(stone){let checked=0;for(const e of actual.entries){const visible=screen(e.screen);for(const [at,color]of stonePixels(e)){check(visible.subarray(at*3,at*3+3).equals(color),'Live original stone pixel '+e.cycle+'/'+at);checked++;}}
 for(const p of [...actual.deathFrames,...actual.postDeathFrames,...actual.commands,actual.magicAfter]){const visible=screen(p.screen);for(const[at,color]of stonePixels(actual.entries[0])){check(visible.subarray(at*3,at*3+3).equals(color),'Stone retained through action '+at);checked++;}}
 check(checked>1000,'Observed stone coexistence');
 check(actual.stoneUpdates.length===3,'Clear, stone again, death overriding stone');
 check(actual.stoneMagicFrames.length===27,'All magic pictures with joined stone cells');
 const stoneMagic=magicSource(data,{profile:actual.entries[0].type===136?2:0,spell:29,mask:128}),stoneBase=screen(actual.stoneUpdates[1].screen);
 for(const[i,p]of actual.stoneMagicFrames.entries()){check(p.source===stoneMagic.frames[i].raw.toString('hex'),'Source magic after re-stone '+i);check(screen(p.screen).equals(magicSourcePixels(stoneMagic.frames[i],stoneBase,actual.entries[0].type===136)),'Exact joined stone/magic pixels '+i);}
 check(screen(actual.stoneMagicAfter.screen).equals(stoneBase),'Exact joined stone map restoration');
 for(const u of actual.stoneUpdates){const status=Buffer.from(u.status,'hex'),tail=Buffer.from(u.tail,'hex'),state=Buffer.from(actual.entries[0].party,'hex');
  for(let i=0;i<4;i++){check(tail[5+i]===status[i*2],'Source normalized status after B5B8');state[258+i*64]=(status[i*2]&192)|((status[i*2]&7)<<3);const kind=(status[i*2]&192)===64?(status[i*2]&4?1:status[i*2]&1?2:0):3;check((Buffer.from(u.stoneState,'hex')[i]&3)===kind,'Death/stone/map-kind priority');}
  const visible=screen(u.screen);for(const[at,color]of stonePixels({...actual.entries[0],party:state.toString('hex')}))check(visible.subarray(at*3,at*3+3).equals(color),'Refreshed original stone pixels '+at);
  // With no stone, every non-UI background byte must select bank 1 again.
  if(status.every(v=>!v)){const v=Buffer.from(u.screen.vram,'hex'),base=(u.screen.lcdc&8?0x1c00:0x1800)+8192;for(let y=2;y<13;y++)for(let x=0;x<20;x++)check(v[base+y*32+x]&8,'Cure restores current enemy map');}
 }
}
for(const [i,p]of ordered.entries()){
 let expected;if(p.command)expected=screen(p.screen);
 else if(p.label)expected=fieldPixels(data,assets,{exploration:entry},p);
 else{
  expected=screen(p.screen);const original=partyEntryOracle(data,{formation:p.formation,counts:[...Buffer.from(p.counts,'hex')],back:p.type===136,terrain:8}),ground=terrainAssets(original),tiles=Buffer.alloc(160);for(let row=0;row<4;row++)terrainApply(ground,tiles,row,ground.source.subarray(row*64,row*64+64));
  const bgOnly=screen({...p.screen,oam:'00'.repeat(160)});for(let y=0;y<11;y++)for(let x=0;x<160;x++)check(bgOnly.subarray((y*160+x)*3,(y*160+x+1)*3).equals(rgb(terrainColor(ground,tiles,original.bgPalette,x,y))),'Original cave terrain '+i+'/'+x+','+y);
  const enemy=residentEnemy({...original,enemyYOffsets:p.formation===0?[-4,-6]:undefined}),stoneInk=stonePixels(p);for(let y=16;y<104;y++)for(let x=0;x<112;x++)if(!stoneInk.has(y*160+x))check(expected.subarray((y*160+x)*3,(y*160+x+1)*3).equals(rgb(enemy.words[(y-16)*448+x])),'Selected original enemy dots '+i+'/'+x+','+y);
 }
 check(screenshotRgb(await fs.readFile(home+'/Screenshots/'+files[i])).equals(expected),'Actual hardware screenshot '+i);
}
if(death){
 for(const v of actual.commands)check(v.cellPool&&v.cellPool.error===0&&v.cellPool.peak<=54,'Shared current-cell pool owner');
 const e=actual.entries[0],v=actual.commands[0],s=Buffer.from(v.before,'hex'),slot=Array.from({length:8},(_,i)=>i).find(i=>s[R.types+i]!==255),mask=128>>slot,options={formation:e.formation,counts:[...Buffer.from(e.counts,'hex')],back:e.type===136},a=deathOwnership(data,options),source=deathPictures(data,options,mask);
 if(!deathAutomatic)check(actual.deathFrames.length>=37&&new Set(actual.deathFrames.filter(f=>f.picture<37).map(f=>f.picture)).size===37,'All 37 source death pictures');
 for(const f of [...actual.deathFrames,{picture:37,screen:v.screen}]){const visible=screen(f.screen);for(let y=0;y<88;y++)for(let x=0;x<160;x++){const at=y*160+x;if(!a.owner[at])continue;const [sx]=sourceCoordinate(a.p,x,0),sy=a.sourceY[at],keep=f.picture<37?deathSourceVisible(source.frames[f.picture],sx,sy):!(a.owner[at]&mask),color=keep?a.base.words[y*448+x]:0;check(visible.subarray(((y+16)*160+x)*3,((y+16)*160+x+1)*3).equals(rgb(color)),'Original death pixels '+f.picture+'/'+x+','+y);}}
 check(actual.requests.some(r=>r.op===7&&r.arg===49),'Original death SFX request');
 if(!deathAutomatic){check(actual.postDeathFrames.length===8,'Eight original post-death flash waits');check(actual.magicFrames.length===27,'All post-death magic pictures');const ms=magicSource(data,{profile:e.type===136?2:0,spell:29,mask:128}),base=screen(actual.commands[1].screen);for(const [i,f]of actual.magicFrames.entries()){check(f.source===ms.frames[i].raw.toString('hex'),'Original post-death magic frame '+i);check(screen(f.screen).equals(magicSourcePixels(ms.frames[i],base,e.type===136)),'All post-death magic/party/terrain/UI pixels '+i);}check(screen(actual.magicAfter.screen).equals(base),'Exact post-death magic restore');}
 const {m}=deathMachine(data,options);m.c.a=mask;m.call(0xbb0a);const survivor=actual.commands[1].actor-4;m.c.m[0x7e8f]=128>>survivor;m.c.m[0x7e90]=3;m.call(0xa738);m.call(0xaf34);const flashed=residentEnemy({...a.p,initialPpu:Buffer.from(m.ppu.bytes),frames:[]});
 for(const [i,f]of [...actual.postDeathFrames,{screen:actual.commands[1].screen},{screen:actual.magicAfter.screen}].entries()){const visible=screen(f.screen),words=i<actual.postDeathFrames.length&&!(i&1)?flashed.words:a.base.words;for(let y=0;y<88;y++)for(let x=0;x<160;x++){const at=y*160+x;if(!a.owner[at])continue;const color=a.owner[at]&mask?0:words[y*448+x];check(visible.subarray(((y+16)*160+x)*3,((y+16)*160+x+1)*3).equals(rgb(color)),'Survivor flash retains removed slot '+i+'/'+x+','+y);}}

}
check(actual.stack.guard==='a7'.repeat(16)&&actual.stack.untouched>32,'Stack bound');
const effectAudit=death?{membership:freezeMembershipResult(log),dma:restoreDmaResult(log)}:null;
const costLog=[...log.matchAll(/action-cost-retained:([^\r\n]+)/g)].at(-1)?.[1]??'';
const cellCosts=deathAutomatic?[...costLog.matchAll(/action-cost:(\w+),(\d+),(\d+),(\d+)/g)].map(m=>({kind:m[1],ticks:Number(m[2]),rate:Number(m[3]),calls:Number(m[4]),milliseconds:1000*Number(m[2])/Number(m[3])})):[];
if(deathAutomatic)check(cellCosts.some(c=>c.kind==='cell_mask'&&c.calls>0)&&cellCosts.some(c=>c.kind==='cell_tile'&&c.calls>0),'Observed actual cell call intervals');
const clockMatch=[...log.matchAll(/action-clock:(\d+),(\d+),(\d+)/g)].at(-1),clock=clockMatch?{maxCycles:Number(clockMatch[1]),returnMaxCycles:Number(clockMatch[2]),rate:Number(clockMatch[3])}:null;
if(deathAutomatic)check(clock&&clock.returnMaxCycles>0&&clock.returnMaxCycles<clock.rate/2048,'Return timer gap below two periods');
await fs.writeFile(out+'/cell-costs.json',JSON.stringify({romSha256,clock,scope:'Exclusive action intervals; IRQ/audio/transfer/publication take precedence over cell CALL intervals. Repeated kinds are separate actions, in completion order.',costs:cellCosts},null,2));
if(episode){
 const bag=actual.menuShots.find(s=>s.mode===5&&Buffer.from(s.item,'hex').subarray(0,2).equals(Buffer.of(0,1)));
 const action=actual.commands.flatMap(c=>c.episodeWindows)[menuAudit.actionFrame];
 check(bag&&action,'Episode bag and action preview');
 await fs.writeFile(out+'/episode-bag.png',png(screen(bag.screen)));
 await fs.writeFile(out+'/episode-action.png',png(screen(action)));
}
const report={sharedItem,episode:episode??undefined,items,itemStone,itemElixir,itemBodyProbe,stockMode,confusedMode,confusedCases:confusedMode?confusedCases:undefined,rounds,roundsDeath,roundsRetarget,cycleAudit,specialShots:actual.specialShots?.map(({cycle,index,owner})=>({cycle,index,owner})),guardCalls,coverNumbers,motion,menuAudit,itemPose,menu,menuGuard,menuAuto,menuStone,menuShots:actual.menuShots?.map(({label,inputMs,uiBytes,uiUpdates,mode,menu,ui})=>({label,inputMs,uiBytes,uiUpdates,mode,menu,ui})),collection,collectionRuns:actual.collectionRuns?.map(({request,milliseconds})=>({request,milliseconds})),statusActions,statusMessages:actual.statusMessages?.map(({index,message})=>({index,message})),turns,turnRun:actual.turnRun?{count:actual.turnRun.count,executed:actual.turnRun.executed,rejectedConfused:actual.turnRun.rejectedConfused,order:actual.turnRun.order,enemyMs:actual.turnRun.enemyMs,menuStartMs:actual.turnRun.menuStartMs,orderMs:actual.turnRun.orderMs}:null,casts,castRuns:actual.castRuns?.map(({actor,spell,mask,weapon,gated,frames,milliseconds,pictures,digits})=>({actor,spell,mask,weapon,gated,frames,milliseconds,pictures:pictures.length,numerals:digits?.length})),ailments,stone,stoneUpdates:actual.stoneUpdates?.length??0,stoneMagicPictures:actual.stoneMagicFrames?.length??0,effectAudit,deathAutomatic,magicPictures:actual.magicFrames?.length??0,deathPictures:actual.deathFrames?.length??0,commands:actual.commands.map(({actor,frames,milliseconds,preparations,prepareTicks,maxPrepareTicks,cellPool})=>({actor,frames,milliseconds,preparations,prepareTicks,maxPrepareTicks,cellPool})),stack:actual.stack,romSha256,coreSha256,entry,cycles:actual.entries.map(({before,party,field,screen,...e})=>e),probabilityCalls:rollsCount,screens:files.length,timerIfLost,audioTicks:end.ticks,bus,memory,timerDriftRangeUs:(max-min)*1e6,scope:sharedItem?'Original whole-side item or weapon, controlled inventory and job, three diagnostic returns.':itemElixir?'Actual button-selected item with Elixir effect, canonical per-level maximum MP, original HP/MP restoration and consumption, complete item pose and body, no invented numerals, continuous audio and three same-boot diagnostic returns. Controlled depleted HP/MP; normal outcome/field HP-MP commit remains pending.':items?'Actual item/equipment buttons, original job masks/swap/stat rebuild, target cancellation and reservation return, selected-item execution, complete 32-wait job pose and numerals, continuous audio and three same-boot diagnostic returns. Controlled inventory and HP; remaining item bodies, multi-target display and normal outcome/field HP commit remain pending.':stockMode?'Two button-confirmed attack turns with diagnostic job/equipment/HP/poison seeds, original last-ammunition consumption and equipment stats, retained final-shot weapon IDs, next attacks without depleted gear, continuous audio and three same-boot diagnostic returns. Normal equipment selection, command usage counters and result/reward commit remain pending.':confusedMode?'Twelve resolved party attacks across three same-boot encounters with diagnostic equipment/forms/confusion/HP and explicit requests; original frames, RNG, damage, numbers, continuous audio and diagnostic returns. Normal item/equipment menu and rewards remain pending; ammunition is validated by the separate stock route.':coverMode?'Three same-boot natural encounters; diagnostic near-fatal HP and enemy reservations, resident real Knight job on second entry. Original cover/no-cover arithmetic, movement, messages, numerals, next action, audio and field return; not a normal playthrough.':roundsRetarget?'Two button-confirmed attack turns, mid-turn lethal target removal and original execution-time retarget, source records/RNG, poison, next selection, continuous audio and three same-boot diagnostic returns. Controlled HP/hit inputs; normal victory/reward/field result commit remain pending.':rounds?'Two automatic button-confirmed guard turns with original enemy actions, poison numerals/deaths and next selection; diagnostic HP/poison inputs and explicit initial menu start, continuous audio and three same-boot diagnostic field returns. Normal victory/rewards and other commands remain pending.':menuStoneHead?'Two source stone actors, including terrain-boundary head objects borrowing hidden party slots; source target/cancel/confirm and diagnostic field returns. No actions executed.':menuStone?'Mixed confused/stone reservation and atomic rejection of invalid weapon ID execution; no actions executed.':menuGuard?'Four live guard reservations, source self-target/defense, all 132 guard frames and original ordered enemy attacks; explicit action requests and turn-end boundary.':menuAuto?'Live mixed-status reservation, confused sword and party-hit execution, recovery and all ordered actions; explicit action requests and turn-end boundary.':menu?'Live joypad command/target selection, cancel/reselect, canonical collector and original ordered attacks. Explicit menu-start probe; unsupported item/magic/row consumers and automatic next turn remain pending.':collection?'Canonical collector/reservation handoff before original ordered physical actions, three same-boot encounters/diagnostic returns and audio. API requests, not live menu buttons; prior item reservation injected. Normal menu drawing, automatic actions and turn-end remain pending.':statusActions?'Same-boot original ordered actions with diagnostic sleep/paralysis counters and post-order stone. Original execution-time override, recovery messages, source records/RNG, zero-script cancellation and preserved MP, sprites and continuous audio; not natural infliction or normal command collection.':turns?'Three same-boot natural encounters; ordinary enemy preparation before diagnostic four-command collection, original RNG/order, every ordered physical action through existing live renderer, explicit stop before poison/end-turn. Nonlethal HP/critical interventions; normal menu, special AI and turn-end remain pending.':casts?'Three same-boot natural encounters; explicit enemy and weapon commands, controlled HP, status, undead and reflect flags, full source calculation/commit, magic, shield and numeral pictures, original icons, continuous audio, rejected unsupported party cast and diagnostic field returns. Normal menu/turn and party casting remain pending.':ailments?'Three same-boot encounters with two resolved physical commands and diagnostic canonical poison add/remove on another actor. Source icon IDs/patterns refreshed from current records, continuous audio and diagnostic field returns; not a poison spell or turn-end integration.':stone?'Three natural encounters in one boot with explicit canonical stone states; two original resolved commands, 37 enemy death pictures, survivor flash, two 27-picture magic sequences, diagnostic original effect-22 cure/re-stone/death-priority refresh and field returns. Not a cure/stone spell calculation, normal turn scheduler, confused stone or dense eight-target numeral claim.':death?'Natural dungeon encounters, two explicitly submitted resolved commands with lethal/nonlethal HP and critical interventions; all 37 death pictures, survivor flash/hit, source result records, continuous audio and diagnostic field returns. Gate-held display captures are not automatic action timing. Normal turn collection, rewards, party death/gameover/title and victory return remain separate.':commands?'Natural dungeon encounter plus one explicitly submitted resolved attack: original command/result records, displayed attack/numerals, status commit and audio; diagnostic HP/critical intervention. Same-boot diagnostic returns, not normal turn collection, death/rewards/gameover or victory/escape return.':'Observed reachable post-opening dungeon anchor; unmodified map properties, original rate/RNG/formation/count/entry, live party, cave terrain, same-boot diagnostic return and movement. No title/opening event, combat decisions/results/rewards, or other encounter groups.'};await fs.writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));

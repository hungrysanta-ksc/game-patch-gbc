import {ariaSelection,auditAriaCampaign} from './aria-audit.mjs';
import {auditHeinCampaign,auditHeinRounds} from './hein-audit.mjs';
import {auditFireCampaign} from './fire-audit.mjs';
import {prepareKeysTest,prepareDarkTest,prepareUneTest,prepareTimeTest,prepareCircleTest,prepareGarudaTest,prepareBossTest,auditBossRest} from './boss-preparation.mjs';
import {campaignBossTiming} from './boss-timing.mjs';
import fs from 'node:fs/promises';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {input,ROOT,hash,check} from './source.mjs';
import {auditCidParty,auditMountainParty,auditCampaignBattles,auditCampaignSave,auditCampaignResume,auditCastleParty,auditSealedCave} from './campaign-resume.mjs';
import {campaign} from './world-source.mjs';
import {auditJourneyAudio} from './journey-audio.mjs';
import {auditShrine,auditCoast,auditSewerVolley,auditEnterprise,auditOwen,auditDwarf} from './shrine-audit.mjs';
import {auditVikings} from './vikings-audit.mjs';
import {auditGrove} from './tozus-audit.mjs';
import {auditFlights} from './dragon-flight.mjs';
import {auditDesch,auditDeschCampaign,passageLayout} from './desch-audit.mjs';
import {auditLandings} from './division-route.mjs';
import {stateCpu} from './state-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {auditUr,auditSprings,auditKazus,auditSasune} from './ur-town.mjs';
import {prologueData} from './wind-prologue.mjs';
import {scriptState,storyTrace} from './story-field-audit.mjs';
import {openingRoom,storySites} from './story-field-source.mjs';
import {newGameSource} from './battle-restart-source.mjs';
import {altarRoute,auditAltar,altarLayout,auditWind} from './altar-cave.mjs';
const {local,data}=await input();
const {bytes,symbols:all,region,file}=await campaign(data,{write:true});
const djinn=process.argv.includes('--djinn');
const training=process.argv.includes('--train')?5:0;
const sealed=process.argv.includes('--sealed'),confirmSave=process.argv.includes('--reload');
const campaignResume=process.argv.includes('--resume');
// Each route gets a distinct executable and capture directory so a
// second save or an isolated event cannot stand in for a full journey.
const strategies=['reserve','guarded'].filter(name=>process.argv.includes('--'+name));
check(strategies.length<=1,'Choose one cave strategy');
const tactic=strategies[0];
check(!tactic||campaignResume&&process.argv.includes('--canaan'),'Cave strategy requires --resume --canaan');
const desch=process.argv.includes('--desch');
const grove=process.argv.includes('--tozus');
check(!grove||campaignResume&&desch&&tactic==='guarded','--tozus continues the guarded Desch journey');
const vikings=process.argv.includes('--vikings');
check(!vikings||grove,'--vikings continues --tozus');
const passageArg=process.argv.find(a=>a.startsWith('--passage='));
check(!passageArg||vikings,'--passage needs --vikings');
const passage=passageArg?.slice(10)??'stock';
check(['supplies','reserve','careful','stock'].includes(passage),'Unknown passage spell plan');
const expedition=process.argv.includes('--nepto');
check(!expedition||vikings&&passage==='stock','--nepto needs the stock --vikings party');
const trainingLegs=['coast','drill','study'];
const phases=[...trainingLegs,'launch','temple','volley','enterprise','owen','medusa','dwarf','fire','hein','argus','aria','kraken','amur','goldor','saronia','garuda','nautilus','circle','time','une','dark','keys'];
const fleetAt=process.argv.indexOf('--fleet-from'),fleet=fleetAt<0?null:process.argv[fleetAt+1];
const plan=process.argv.find(a=>a.startsWith('--shrine='))?.slice(9);
check(plan===undefined||expedition&&phases.includes(plan),'Choose the Nepto journey');
// Keep the old CLI spelling without overwriting the original long-run evidence.
const shrine=plan==='owen'?'medusa':plan??'coast';
const reached=leg=>phases.indexOf(shrine)>=phases.indexOf(leg);
const keys=shrine==='keys',dark=shrine==='dark',une=shrine==='une',time=shrine==='time',circle=shrine==='circle',nautilus=shrine==='nautilus',garuda=shrine==='garuda',saronia=shrine==='saronia',goldor=shrine==='goldor',amur=shrine==='amur',kraken=shrine==='kraken',aria=shrine==='aria',hein=shrine==='hein',fire=shrine==='fire',dwarf=shrine==='dwarf',owen=shrine==='medusa',voyage=shrine==='enterprise',volley=shrine==='volley';
check(fleetAt<0||reached('volley')&&/^[a-f0-9]{12}$/.test(fleet),'Choose previous fleet build');
const lakeAt=process.argv.indexOf('--lake-from'),lakeId=lakeAt<0?null:process.argv[lakeAt+1];
check(lakeAt<0||reached('fire')&&lakeAt===process.argv.lastIndexOf('--lake-from')&&/^[a-f0-9]{12}$/.test(lakeId),
 '--lake-from requires one prior cartridge ID and --shrine=fire, hein, argus, aria, kraken, amur or goldor');
const fireAt=process.argv.indexOf('--fire-from'),fireId=fireAt<0?null:process.argv[fireAt+1];
check(fireAt<0||reached('hein')&&fireAt===process.argv.lastIndexOf('--fire-from')&&/^[a-f0-9]{12}$/.test(fireId),
 '--fire-from requires one prior cartridge ID and --shrine=hein, argus, aria, kraken, amur or goldor');
const heinAt=process.argv.indexOf('--hein-from'),heinId=heinAt<0?null:process.argv[heinAt+1];
check(reached('argus')?heinAt>=0&&heinAt===process.argv.lastIndexOf('--hein-from')&&/^[a-f0-9]{12}$/.test(heinId):heinAt<0,
 'Argus and later require --hein-from and the prior Hein cartridge ID');
const argusAt=process.argv.indexOf('--argus-from'),argusId=argusAt<0?null:process.argv[argusAt+1];
check(reached('aria')?argusAt>=0&&argusAt===process.argv.lastIndexOf('--argus-from')&&/^[a-f0-9]{12}$/.test(argusId):argusAt<0,
 'Aria and later require --argus-from and the prior Argus cartridge ID');
const ariaAt=process.argv.indexOf('--aria-from'),ariaId=ariaAt<0?null:process.argv[ariaAt+1];
check(reached('kraken')?ariaAt>=0&&ariaAt===process.argv.lastIndexOf('--aria-from')&&/^[a-f0-9]{12}$/.test(ariaId):ariaAt<0,
 'Kraken and later require --aria-from and the prior Aria cartridge ID');
const krakenAt=process.argv.indexOf('--kraken-from'),krakenId=krakenAt<0?null:process.argv[krakenAt+1];
check(reached('amur')?krakenAt>=0&&krakenAt===process.argv.lastIndexOf('--kraken-from')&&/^[a-f0-9]{12}$/.test(krakenId):krakenAt<0,
 'Amur and later require --kraken-from and the prior Kraken cartridge ID');
const amurAt=process.argv.indexOf('--amur-from'),amurId=amurAt<0?null:process.argv[amurAt+1];
check(reached('goldor')?amurAt>=0&&amurAt===process.argv.lastIndexOf('--amur-from')&&/^[a-f0-9]{12}$/.test(amurId):amurAt<0,
 '--shrine=goldor requires --amur-from and the prior Amur cartridge ID');
const goldorAt=process.argv.indexOf('--goldor-from'),goldorId=goldorAt<0?null:process.argv[goldorAt+1];
check(reached('saronia')?goldorAt>=0&&goldorAt===process.argv.lastIndexOf('--goldor-from')&&/^[a-f0-9]{12}$/.test(goldorId):goldorAt<0,
 '--shrine=saronia requires --goldor-from and the prior Goldor cartridge ID');
const saroniaAt=process.argv.indexOf('--saronia-from'),cityId=saroniaAt<0?null:process.argv[saroniaAt+1];
check(reached('garuda')?saroniaAt>=0&&saroniaAt===process.argv.lastIndexOf('--saronia-from')&&/^[a-f0-9]{12}$/.test(cityId):saroniaAt<0,
 '--shrine=garuda requires --saronia-from and the prior Saronia cartridge ID');
const garudaAt=process.argv.indexOf('--garuda-from'),garudaId=garudaAt<0?null:process.argv[garudaAt+1];
check(reached('nautilus')?garudaAt>=0&&garudaAt===process.argv.lastIndexOf('--garuda-from')&&/^[a-f0-9]{12}$/.test(garudaId):garudaAt<0,
 '--shrine=nautilus requires --garuda-from and the prior Garuda cartridge ID');
const boatAt=process.argv.indexOf('--nautilus-from'),boatId=boatAt<0?null:process.argv[boatAt+1];
check(reached('circle')?boatAt>=0&&boatAt===process.argv.lastIndexOf('--nautilus-from')&&/^[a-f0-9]{12}$/.test(boatId):boatAt<0,
 '--shrine=circle requires --nautilus-from and the prior cartridge ID');
const circleAt=process.argv.indexOf('--circle-from'),circleId=circleAt<0?null:process.argv[circleAt+1];
const grants=process.argv.filter(a=>a.startsWith('--time-supplies'));
check(reached('time')?circleAt>=0&&circleAt===process.argv.lastIndexOf('--circle-from')&&/^[a-f0-9]{12}$/.test(circleId)&&
 (time?grants.length===1&&grants[0]==='--time-supplies':!grants.length):circleAt<0&&!grants.length,
 'Use --circle-from for time and later, --time-supplies only for time');
const timeAt=process.argv.indexOf('--time-from'),timeId=timeAt<0?null:process.argv[timeAt+1];
const ruinsLevels=process.argv.filter(a=>a.startsWith('--ruins-level='));
const ruinsLevel=ruinsLevels.length?Number(ruinsLevels[0].slice('--ruins-level='.length)):undefined;
check(!ruinsLevels.length||une&&ruinsLevels.length===1&&Number.isInteger(ruinsLevel)&&
 ruinsLevel>26&&ruinsLevel<=99&&(ruinsLevel-26)%3===0,'Ruins retries in three-level increments');
const uneCP=process.argv.filter(a=>a.startsWith('--une-cp'));
check(reached('une')?timeAt>=0&&timeAt===process.argv.lastIndexOf('--time-from')&&/^[a-f0-9]{12}$/.test(timeId)&&
 (une?uneCP.length===1&&uneCP[0]==='--une-cp=88':!uneCP.length):timeAt<0&&!uneCP.length,
 'Use --time-from for Une and later, --une-cp=88 only for Une');
const uneAt=process.argv.indexOf('--une-from'),uneId=uneAt<0?null:process.argv[uneAt+1];
const darkAt=process.argv.indexOf('--dark-from'),darkId=darkAt<0?null:process.argv[darkAt+1];
const keyStock=process.argv.filter(a=>a.startsWith('--keys-supplies'));
const keyLevels=process.argv.filter(a=>a.startsWith('--keys-level='));
const keyLevel=keyLevels.length?Number(keyLevels[0].slice('--keys-level='.length)):undefined;
check(!keyLevels.length||keys&&keyLevels.length===1&&Number.isInteger(keyLevel)&&keyLevel>35&&keyLevel<=99&&(keyLevel-35)%3===0,'Key retries in three-level increments');
check(keys?darkAt>=0&&darkAt===process.argv.lastIndexOf('--dark-from')&&/^[a-f0-9]{12}$/.test(darkId)&&
 keyStock.length===1&&keyStock[0]==='--keys-supplies':darkAt<0&&!keyStock.length,
 'Use --dark-from and --keys-supplies for the Grotto test copy');
const darkStock=process.argv.filter(a=>a.startsWith('--dark-supplies'));
check(reached('dark')?uneAt>=0&&uneAt===process.argv.lastIndexOf('--une-from')&&/^[a-f0-9]{12}$/.test(uneId)&&
 (dark?darkStock.length===1&&darkStock[0]==='--dark-supplies':!darkStock.length):uneAt<0&&!darkStock.length,
 'Use --une-from and --dark-supplies for the Dark Cave test copy');
const circleGrant=process.argv.filter(a=>a.startsWith('--circle-cp'));
check(circle?circleGrant.length===1&&circleGrant[0]==='--circle-cp=18':!circleGrant.length,
 'Use --circle-cp=18 only with the test copy for --shrine=circle');
const valleySave=process.argv.includes('--valley-save'),via=process.argv.indexOf('--valley-from');
const valleyResume=via>=0?process.argv[via+1]:null;
check(!valleySave||vikings&&!expedition&&passage==='stock','Valley save follows the stock tunnel');
check(via<0||expedition&&/^[a-f0-9]{12}$/.test(valleyResume),'Valley resume needs --nepto and the prior build ID');
check(!expedition||valleyResume,'--nepto requires --valley-from');
const setup=process.argv.filter(a=>a.startsWith('--boss-level='));
const bossLevel=setup.length?Number(setup[0].slice('--boss-level='.length)):0;
check(!setup.length||setup.length===1&&valleyResume&&(owen||dwarf||fire||hein||kraken||goldor||garuda)&&
 Number.isInteger(bossLevel)&&bossLevel>=1&&bossLevel<=99,'Use one --boss-level=1..99 for a supported campaign boss');
const bossRest=process.argv.includes('--boss-rest');
const bossRaise=process.argv.includes('--boss-raise');
check(!bossRaise||bossRest&&kraken,'A test revival requires --shrine=kraken --boss-rest');
check(!bossRest||bossLevel&&!garuda,'A test rest requires a separate --boss-level fixture');
const melee=process.argv.includes('--amur-melee');
check(!melee||amur,'--amur-melee requires the Amur continuation');
const sewerPause=process.argv.includes('--amur-pause');
check(!sewerPause||amur&&!melee,'--amur-pause requires the full Amur continuation');
const grant=process.argv.filter(a=>a.startsWith('--garuda-cp'));
check(!grant.length||garuda&&grant.length===1&&grant[0]==='--garuda-cp=69','Use --garuda-cp=69 only for the Saronia test copy');
const extraCP=grant.length===1;
const route=keys?'valley-keys-stock'+(keyLevel?'-lv'+keyLevel:''):dark?'valley-dark-stock':une?'valley-une-cp88'+(ruinsLevel?'-lv'+ruinsLevel:''):time?'valley-time-stock':circle?'valley-circle-cp18':extraCP?'valley-garuda-cp69':goldor?'valley-goldor-vault':sewerPause?'valley-amur-pause':melee?'valley-amur-melee':valleySave?'valley-save':valleyResume?'valley-'+shrine:vikings?'vikings-'+passage:grove?'tozus-party':desch?'desch-'+tactic+'-flight':process.argv.includes('--canaan')?(tactic||'canaan-resume'):djinn?(training?'expedition':'sealed-return'):training?'train':
 confirmSave?'reload':sealed?'road':'castle';
const dir=ROOT+'/build/scene-paired';
const runner=ROOT+'/build/'+(campaignResume?(route==='castle'?'campaign-locked':route+(bossRaise?'-rest-raise':bossRest?'-rest':'')+(fire?'-ice':'')+'-runner'):
 process.argv.includes('--checkpoint')?'checkpoint-runner':process.argv.includes('--sasune')?'sasune-runner':
 process.argv.includes('--kazus')||process.argv.includes('--spring-probe')?'town-runner':'campaign-runner');
const romSha256=hash(bytes),symbolEntries=Object.entries(all).filter(([k,v])=>k.startsWith('_')&&v>=0xc000&&v<=65535);
// The read-only 401 profiler watches the private descriptor as well as
// exported WRAM symbols. Verify the linked LD A,(pending) before tracing.
if(amur){
 const pc=all._ff3_text_transfer_idle;
 check(pc<0x4000&&bytes[pc]===0xfa&&bytes.readUInt16LE(pc+1)===all._text_transfer_max_frames+2,'401 DMA observer address');
}
const symbols=Object.fromEntries(symbolEntries.map(([k,v])=>[k.slice(1),v]));
const reuse=process.argv.includes('--reuse'),read=async p=>JSON.parse(await fs.readFile(p,'utf8')),buf=h=>Buffer.from(h,'hex');
const env={...process.env,DOTNET_ADD_GLOBAL_TOOLS_TO_PATH:'false',APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
const run=async args=>{
 try{const x=await promisify(execFile)(local.dotnet,args,{cwd:ROOT,env,maxBuffer:8e6,timeout:(process.argv.includes('--sasune')||process.argv.includes('--kazus')||process.argv.includes('--spring-probe')||process.argv.includes('--altar')||process.argv.includes('--ur')||process.argv.includes('--wind'))?expedition?5400000:1800000:300000});console.log(x.stdout);}
 catch(e){console.error(e.stdout,e.stderr);throw e;}
};
if(!reuse&&!process.argv.includes('--built'))await run(['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','-o',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config']);
const dll=process.argv.includes('--poll')?ROOT+'/build/debug-poll/MesenCore.dll':local.mesenCore;
const dllSha256=hash(await fs.readFile(dll)),runnerSha256=hash(await fs.readFile(runner+'/VerifyDungeon.dll'));
const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
const audit=(garuda?'local bossFormation=361\n':saronia?'local enterpriseAudit=true\n':'')+(melee?'local meleeAudit=true\n':'')+(goldor?'local bossFormation=360\n':kraken?'local bossFormation=359\n':hein?'local bossFormation=83\n':fire?'local bossFormation=82\n':dwarf?'local bossFormation=81\n':owen?'local bossFormation=80\n':expedition&&!reached('argus')?'local bossFormation=79\n':'')+(desch&&campaignResume?'local dragonAudit=true\n':'')+'local journeyAudit=true\nlocal worldAudit=true\nlocal sym={'+Object.entries(symbols).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8')+(amur?'\n'+(await import('./battle-cadence.mjs')).selectionProbe(bytes,all)+await fs.readFile(ROOT+'/tools/battle-cadence.lua','utf8'):'');

const campaignSave=process.argv.includes("--checkpoint");
const opening=Number(process.argv.includes('--empty'));
const canaan=desch||process.argv.includes('--canaan');
check(!canaan||process.argv.includes('--sasune'),'Canaan continues --sasune');
const sealIsolation=process.argv.includes('--seal-isolation'),sasune=process.argv.includes('--sasune'),springProbe=process.argv.includes('--spring-probe'),kazus=sasune||process.argv.includes('--kazus'),ur=springProbe||kazus||process.argv.includes('--ur'),wind=ur||process.argv.includes('--wind');
const altar=wind?altarRoute(data).slice(0,12):process.argv.includes('--altar')?altarRoute(data):undefined;
check(!springProbe||!kazus,'Separate recovery diagnostic from campaign');
check(!sealIsolation||sasune,'Sealed Cave event diagnostic requires --sasune');
check(!campaignSave||sasune&&!sealIsolation&&!canaan&&!opening,'--checkpoint needs --sasune on a fresh cartridge');
check(!(training||djinn)||campaignResume&&!sealed&&!confirmSave,'--train and --djinn require --resume without --sealed or --reload');
check(!sealed||campaignResume,'--sealed needs --resume');
check(!confirmSave||campaignResume&&!sealed,'--reload needs --resume without --sealed');
check(!campaignResume||sasune&&!sealIsolation&&!opening&&!campaignSave&&(!canaan||djinn&&!training&&(!desch||tactic==='guarded')),'--resume needs --sasune and a normal checkpoint');
const migrated=process.argv.indexOf('--battery-from');
const legacy=migrated<0?null:process.argv[migrated+1];
check(migrated<0||campaignResume&&(training||djinn)&&/^[a-f0-9]{12}$/.test(legacy)&&
 !romSha256.startsWith(legacy),'--battery-from requires a previous campaign build ID and a training or Djinn route');
const trainedAt=process.argv.indexOf('--trained-from');
const sourceId=trainedAt<0?romSha256.slice(0,12):process.argv[trainedAt+1];
check(trainedAt<0||campaignResume&&djinn&&!training&&/^[a-f0-9]{12}$/.test(sourceId),
 '--trained-from requires a campaign cartridge ID and --resume --djinn');
const sourceFile=trainedAt<0?file:dir+'/ff3-campaign-'+sourceId+'.gbc';
const prefix=dir+'/campaign-start-'+sourceId+'-0';
const out=dir+(campaignResume?'/campaign-'+route+(bossLevel?'-lv'+bossLevel+(bossRaise?'-rest-raise':bossRest?'-rest':''):'')+'-':campaignSave?'/campaign-start-':desch?(sealIsolation?'/desch-event-':'/desch-'):canaan?(sealIsolation?'/canaan-event-':'/canaan-'):sealIsolation?'/seal-event-':sasune?'/sasune-cid-':springProbe?'/ur-springs-':kazus?'/kazus-flight-':ur?'/ur-':wind?'/wind-':altar?'/altar-':'/campaign-')+romSha256.slice(0,12)+'-'+opening,output=out+'/result.json',config=out+'/boot.json';
const home=reuse?(await read(config)).home:await fs.mkdtemp(ROOT+'/.local/mesen-campaign-');
// The third save is made with the controller in a separate copy of the
// old cartridge. Both the live record and its on-disk backup must agree.
async function valleyTransfer(boot,run,id,previous){
 const cart=dir+'/ff3-campaign-'+id+'.gbc';
 check(boot.valleySave&&boot.campaignResume&&boot.grove.vikings&&boot.grove.passage==='stock'&&
  !boot.sealIsolation&&run.inputOnly&&run.done&&run.boots===1&&run.stack.untouched>32&&
  boot.home===run.home&&boot.romSha256===run.romSha256&&run.romSha256.startsWith(id),'Valley save provenance');
 const valley=run.storyShots.find(s=>s.label==='valley'),at=run.storyShots.find(s=>s.label==='save-before');
 check(valley.world&&at.state===valley.state&&at.field.slice(0,4)===valley.field.slice(0,4),'Save directly at tunnel exit');
 const proof=await auditCampaignResume(data,cart,{...previous,romSha256:run.romSha256},run,{saveAgain:true});
 const image=await auditCampaignSave(data,cart,run,{previous:{...previous,romSha256:run.romSha256}});
 check(image.position.join()==='0,0,79,85'&&image.state[322]===136&&image.state.readUInt16LE(332)===0,'Valley and fallen Arc');
 const battles=auditCampaignBattles(data,run,false,true);
 const audio=await auditJourneyAudio(data,dir,run,await fs.readFile(dir+'/campaign-valley-save-'+id+'-0/result.json.audit.log','utf8'));
 return {image,report:{proof,rom:run.romSha256,battery:hash(image.battery),frames:run.frames,
  stack:run.stack.untouched,battles:battles.results,requests:audio.requests.length,writes:audio.bus[6],spread:audio.timerSpreadMs}};
}
let checkpoint,transfer;
if(campaignResume){
 const raw=await fs.readFile(prefix+'/result.json');
 const source=JSON.parse(raw),boot=await read(prefix+'/boot.json'),prior=await read(prefix+'/audit.json');
 check(prior.checkpoint?.resultSha256===hash(raw)&&source.stack.untouched>32&&prior.romSha256===source.romSha256&&
  (trainedAt>=0?source.romSha256.startsWith(sourceId):source.romSha256===romSha256),
  'Run --checkpoint and pass the first journey audit before --resume');
 check(source.inputOnly===true&&boot.campaignSave&&boot.opening===0&&!boot.sealIsolation&&boot.romSha256===source.romSha256&&
  source.home===boot.home&&source.storyShots.some(s=>s.label==='spawn')&&
  source.storyShots.some(s=>s.label==='zeus-done'&&s.text===374),'Fresh campaign with the Kazus pickup');
 checkpoint=await auditCampaignSave(data,sourceFile,source);
 // The checkpoint from the training cartridge is authoritative.
 // An explicitly selected older cartridge must independently prove that
 // it wrote the identical slot. Mount its whole battery, including all
 // untouched SRAM. Never synthesize, zero, or merge individual slots.
 if(legacy){
  const base=dir+'/campaign-start-'+legacy+'-0/';
  const saved=await fs.readFile(base+'result.json'),origin=JSON.parse(saved);
  const prior=await read(base+'audit.json'),previous=await read(base+'boot.json');
  check(origin.inputOnly===true&&previous.campaignSave&&!previous.opening&&!previous.sealIsolation&&
   previous.home===origin.home&&previous.romSha256===origin.romSha256&&previous.romSha256.startsWith(legacy)&&
   prior.romSha256===previous.romSha256&&prior.checkpoint?.resultSha256===hash(saved)&&
   origin.stack.untouched>32,'Verify the earlier input-only campaign');
  const source=await auditCampaignSave(data,dir+'/ff3-campaign-'+legacy+'.gbc',origin);
  check(source.state.equals(checkpoint.state)&&source.position.join()===checkpoint.position.join()&&
   source.slot===checkpoint.slot,'Entire valid slot and location across builds');
  checkpoint={...checkpoint,battery:source.battery,path:source.path};
 }
 if(djinn&&!training){
  const path=dir+'/campaign-train-'+sourceId+'-0';
  const raw=await fs.readFile(path+'/result.json'),trained=JSON.parse(raw);
  const config=await read(path+'/boot.json'),proof=await read(path+'/audit.json');
  check(proof.romSha256===source.romSha256&&proof.resultSha256===hash(raw)&&
   config.romSha256===source.romSha256&&!config.sealIsolation&&
   trained.inputOnly===true&&config.training===5&&config.campaignResume&&!config.djinn&&
   trained.home===config.home&&trained.stack.untouched>32,'Load the party trained at Ur');
  await auditCampaignResume(data,sourceFile,checkpoint,trained,{saveAgain:true});
  auditCastleParty(data,trained,config.training);
  auditCampaignBattles(data,trained,config.training,false);
  checkpoint=await auditCampaignSave(data,sourceFile,trained,{previous:checkpoint});
 }
 if(confirmSave){
  const castle=dir+'/campaign-castle-'+romSha256.slice(0,12)+'-0';
  const next=await read(castle+'/result.json'),boot2=await read(castle+'/boot.json');
  check(next.inputOnly===true&&boot2.campaignResume&&!boot2.sealed&&!boot2.confirmSave&&
   next.home===boot2.home&&next.stack.untouched>32,'Use the second campaign save');
  await auditCampaignResume(data,file,checkpoint,next,{saveAgain:true});
  auditCastleParty(data,next);
  checkpoint=await auditCampaignSave(data,file,next,{previous:checkpoint});
 }
 if(valleyResume){
  const prior=dir+'/campaign-valley-save-'+valleyResume+'-0';
  const boot=await read(prior+'/boot.json'),run=await read(prior+'/result.json');
  transfer={boot,run,previous:checkpoint};
  checkpoint=await auditCampaignSave(data,dir+'/ff3-campaign-'+valleyResume+'.gbc',run,
   {previous:{...checkpoint,romSha256:run.romSha256}});
  const source=fleet?dir+'/ff3-campaign-'+fleet+'.gbc':file;
  const sourceHash=fleet?hash(await fs.readFile(source)):romSha256;
  check(!fleet||sourceHash.startsWith(fleet),'Prior campaign build');
  checkpoint={...checkpoint,romSha256:sourceHash};
  // The spell regression branches off after coast. The voyage picks
  // up the same campaign after the temple and the captain's release.
  const legs=volley?['coast']:reached('enterprise')?[...trainingLegs,'launch']:
   trainingLegs.includes(shrine)?trainingLegs.slice(0,trainingLegs.indexOf(shrine)):trainingLegs;
  for(const phase of legs){
   const coast=dir+'/campaign-valley-'+phase+'-'+sourceHash.slice(0,12)+'-0';
   const leg=await read(coast+'/result.json'),config=await read(coast+'/boot.json');
   check(leg.inputOnly&&leg.romSha256===sourceHash&&leg.stack.untouched>32&&config.valleyResume===valleyResume&&
    config.grove.shrine===phase&&config.home===leg.home,'Coastal campaign provenance');
   await auditCampaignResume(data,source,checkpoint,leg,{saveAgain:true});
   transfer[phase]=hash(await fs.readFile(coast+'/result.json'));
   if(phase==='launch'){
    const sourceLog=await fs.readFile(coast+'/result.json.audit.log','utf8');
    const evidence=await auditJourneyAudio(data,dir,leg,sourceLog);
    const passage=auditShrine(data,leg,evidence,sourceLog,
     (await read(dir+'/encounter-resources.json')).profiles);
    const before=leg.storyShots.find(t=>t.label==='save-before');
    check(before.state===leg.storyShots.find(t=>t.label==='open-sea').state,'Save directly after boarding');
    transfer.launchReport={frames:leg.frames,stack:leg.stack.untouched,formation:auditCampaignBattles(data,leg,false,false).results,
     hp:passage.hp,writes:evidence.bus[6],spread:evidence.timerSpreadMs};
   }else if(fleet){
    const proof=await read(coast+'/audit.json');
    check(proof.romSha256===sourceHash&&proof.resultSha256===transfer[phase],'Prior coastal audit '+phase);
   }
   checkpoint=await auditCampaignSave(data,source,leg,{previous:checkpoint});
  }
  // Enterprise, Medusa and the level-15 lake run belong to one cartridge.
  // Validate each original SRAM generation on that same cartridge even
  // when the new Fire Cave diagnostic uses a different linker output.
  const origin=lakeId?dir+'/ff3-campaign-'+lakeId+'.gbc':file;
  const originHash=lakeId?hash(await fs.readFile(origin)):romSha256;
  check(!lakeId||originHash.startsWith(lakeId),'Prior lake cartridge ID');
  checkpoint={...checkpoint,romSha256:originHash};
  async function continueLeg(phase,key,previous,boss,cartridge=origin,buildHash=originHash){
   const id=buildHash.slice(0,12),folder=dir+'/campaign-valley-'+phase+'-'+id+'-0';
   const raw=await fs.readFile(folder+'/result.json'),leg=JSON.parse(raw);
   const proof=await read(folder+'/audit.json'),boot=await read(folder+'/boot.json');
   transfer[key]=hash(raw);
   const afterKraken=phase==='kraken-lv19-rest-raise',afterHein=phase==='hein-lv17-rest',afterGoldor=phase==='goldor-vault-lv23-rest',assisted=afterGoldor||afterKraken||afterHein||phase==='fire-lv17-rest';
   check((assisted?leg.inputOnly===false&&leg.bossRest===true&&boot.bossRest===true:leg.inputOnly&&!leg.bossRest&&!boot.bossRest)&&
    leg.done&&leg.boots===1&&leg.stack.untouched>32&&boot.campaignResume&&!boot.sealIsolation&&boot.home===leg.home&&boot.grove.shrine===phase.split('-')[0]&&boot.valleyResume===valleyResume&&
    boot.romSha256===buildHash&&leg.romSha256===buildHash&&proof.romSha256===buildHash&&
    proof.resultSha256===transfer[key]&&proof.prior[previous+'Result']===transfer[previous]&&
    proof.prior.battery===hash(checkpoint.battery)&&
    [proof,boot].every(p=>JSON.stringify(p.preparation)===JSON.stringify(checkpoint.preparation)),
    'Campaign source and battery provenance '+phase);
   if(boss)campaignBossTiming(leg,boss);
   if(assisted){
    if(afterKraken)check(boot.bossRaise===true&&proof.prior.ariaCartridge===transfer.ariaCartridge&&
     proof.prior.ariaBattery===transfer.ariaBattery,'Kraken revival and Aria source');
    if(afterGoldor)check(!boot.bossRaise&&proof.prior.amurCartridge===transfer.amurCartridge&&
     proof.prior.amurBattery===transfer.amurBattery,'Goldor preparation and Amur source');
    const rest=afterGoldor?auditBossRest(leg,'manor-jobs'):afterKraken?auditBossRest(leg,'altar',undefined,true):afterHein?auditBossRest(leg,'approach',beforeHein):auditBossRest(leg,'fire');
    check(JSON.stringify(rest)===JSON.stringify(proof.rest)&&proof.prior.lakeCartridge===originHash&&
     proof.prior.lakeBattery===transfer.lakeBattery&&(!afterHein||
     proof.prior.fireCartridge===transfer.fireCartridge&&proof.prior.fireBattery===transfer.fireBattery),phase+' recovery and source');
    transfer[key+'Preparation']={...checkpoint.preparation,rest};
   }
   await auditCampaignResume(data,cartridge,checkpoint,leg,{saveAgain:true});
   if(phase==='enterprise')auditEnterprise(data,leg);
   checkpoint=await auditCampaignSave(data,cartridge,leg,{previous:checkpoint});
  }
  if(reached('medusa')){
   await continueLeg('enterprise','sea','launch');
  }
  if(reached('dwarf')){
   await continueLeg('medusa','tower','sea',80);
  }
  if(reached('fire')){
   checkpoint=prepareBossTest(data,checkpoint,15);
   transfer.assisted=checkpoint.preparation;
   await continueLeg('dwarf-lv15','lake','tower',81);
   transfer.lakeCartridge=originHash;
   transfer.lakeBattery=hash(checkpoint.battery);
   checkpoint={...checkpoint,romSha256};
  }
  if(reached('hein')){
   const fireCart=fireId?dir+'/ff3-campaign-'+fireId+'.gbc':file;
   const fireHash=fireId?hash(await fs.readFile(fireCart)):romSha256;
   check(!fireId||fireHash.startsWith(fireId),'Prior Fire Crystal cartridge ID');
   checkpoint=prepareBossTest(data,{...checkpoint,romSha256:fireHash},17);
   await continueLeg('fire-lv17-rest','fire','lake',82,fireCart,fireHash);
   transfer.fireCartridge=fireHash;
   transfer.fireBattery=hash(checkpoint.battery);
   checkpoint={...checkpoint,romSha256};
  }
  if(reached('argus')){
   const cart=dir+'/ff3-campaign-'+heinId+'.gbc',digest=hash(await fs.readFile(cart));
   check(digest.startsWith(heinId),'Prior Hein cartridge ID');
   // Replay the *previous* run's test preparation only to verify its
   // provenance. Load the unmodified final .srm for this leg.
   checkpoint=prepareBossTest(data,{...checkpoint,romSha256:digest},17);
   await continueLeg('hein-lv17-rest','hein','fire',83,cart,digest);
   check(checkpoint.position.join()==='0,0,34,59'&&[0,1,2,3].every(i=>
    !(checkpoint.state[258+64*i]&192)&&checkpoint.state.readUInt16LE(268+64*i)>0),'Four survivors at forest exit');
   transfer.heinCartridge=digest;
   transfer.heinBattery=hash(checkpoint.battery);
   checkpoint={...checkpoint,romSha256};
  }
  if(reached('aria')){
   const cart=dir+'/ff3-campaign-'+argusId+'.gbc',digest=hash(await fs.readFile(cart));
   check(digest.startsWith(argusId),'Prior Argus cartridge ID');
   checkpoint={...checkpoint,romSha256:digest};
   await continueLeg('argus','argus','hein',null,cart,digest);
   check(checkpoint.position.join()==='2,4,25,215','Flooded world after the Argus flight');
   transfer.argusCartridge=digest;
   transfer.argusBattery=hash(checkpoint.battery);
   checkpoint={...checkpoint,romSha256};
  }
  if(reached('kraken')){
   const cart=dir+'/ff3-campaign-'+ariaId+'.gbc',digest=hash(await fs.readFile(cart));
   check(digest.startsWith(ariaId),'Prior Aria cartridge ID');
   checkpoint={...checkpoint,romSha256:digest};
   await continueLeg('aria','aria','argus',null,cart,digest);
   check(checkpoint.position.join()==='2,0,194,147'&&checkpoint.state[11]===5&&
    (checkpoint.state[41]&192)===128&&!(checkpoint.state[33]&32),'Aria and shard, before the sealed door');
   transfer.ariaCartridge=digest;
   transfer.ariaBattery=hash(checkpoint.battery);
   checkpoint={...checkpoint,romSha256};
  }
  if(reached('amur')){
   const cart=dir+'/ff3-campaign-'+krakenId+'.gbc',digest=hash(await fs.readFile(cart));
   check(digest.startsWith(krakenId),'Prior Kraken cartridge ID');
   checkpoint=prepareBossTest(data,{...checkpoint,romSha256:digest},19);
   await continueLeg('kraken-lv19-rest-raise','kraken','aria',359,cart,digest);
   check(checkpoint.position.join()==='3,0,164,176'&&!checkpoint.state[11]&&
    (checkpoint.state[33]&63)===39&&!(checkpoint.state[37]&4)&&!(checkpoint.state[40]&132),
    'Restored surface before Amur');
   transfer.krakenCartridge=digest;
   transfer.krakenBattery=hash(checkpoint.battery);
   checkpoint={...checkpoint,romSha256};
  }
  if(reached('goldor')){
   const cart=dir+'/ff3-campaign-'+amurId+'.gbc',digest=hash(await fs.readFile(cart));
   check(digest.startsWith(amurId),'Prior Amur cartridge ID');
   checkpoint={...checkpoint,romSha256:digest};
   await continueLeg('amur-pause','amur','kraken',401,cart,digest);
   check(checkpoint.position.join()==='3,0,164,176'&&checkpoint.state[37]&4&&
    checkpoint.state[32]&32&&(checkpoint.state[40]&132)===132,'Marsh shoes, rescue and chained Enterprise');
   transfer.amurCartridge=digest;
   transfer.amurBattery=hash(checkpoint.battery);
   checkpoint={...checkpoint,romSha256};
  }
  if(reached('saronia')){
   const cart=dir+'/ff3-campaign-'+goldorId+'.gbc',digest=hash(await fs.readFile(cart));
   check(digest.startsWith(goldorId),'Prior Goldor cartridge ID');
   checkpoint=prepareBossTest(data,{...checkpoint,romSha256:digest},23);
   await continueLeg('goldor-vault-lv23-rest','goldor','amur',360,cart,digest);
   check(checkpoint.position.join()==='3,4,162,177'&&checkpoint.state[40]&2&&
    !(checkpoint.state[32]&32)&&checkpoint.state[450]&128,'Released Enterprise with Ingus KO');
   transfer.goldorCartridge=digest;
   transfer.goldorBattery=hash(checkpoint.battery);
   checkpoint={...checkpoint,romSha256};
  }
  if(reached('garuda')){
   const cart=dir+'/ff3-campaign-'+cityId+'.gbc',digest=hash(await fs.readFile(cart));
   check(digest.startsWith(cityId),'Prior Saronia cartridge ID');
   checkpoint={...checkpoint,romSha256:digest};
   await continueLeg('saronia','saronia','goldor',null,cart,digest);
   check(checkpoint.position.join()==='3,0,75,67'&&!checkpoint.state[0]&&!checkpoint.state[11]&&
    !(checkpoint.state[38]&16)&&!(checkpoint.state[37]&8),'Saronia south gate before Alus');
   transfer.saroniaCartridge=digest;
   transfer.saroniaBattery=hash(checkpoint.battery);
   checkpoint={...checkpoint,romSha256};
  }
  if(reached('nautilus')){
   const cart=dir+'/ff3-campaign-'+garudaId+'.gbc',digest=hash(await fs.readFile(cart));
   check(digest.startsWith(garudaId),'Prior Garuda cartridge ID');
   // Recreate only the input of the previous run for its provenance check.
   checkpoint=prepareGarudaTest(data,{...checkpoint,romSha256:digest},26);
   transfer.garudaPreparation=checkpoint.preparation;
   await continueLeg('garuda-cp69-lv26','garuda','saronia',361,cart,digest);
   check(checkpoint.position.join()==='3,0,75,62'&&checkpoint.state[20]===24&&
    !checkpoint.state[11]&&checkpoint.state[37]&8&&checkpoint.state[46]&32&&!(checkpoint.state[32]&64)&&
    [0,1,2,3].every(i=>checkpoint.state[256+i*64]===11),'Garuda victory at the castle gate');
   transfer.garudaCartridge=digest;
   transfer.garudaBattery=hash(checkpoint.battery);
   checkpoint={...checkpoint,romSha256};
  }
  if(reached('circle')){
   const cart=dir+'/ff3-campaign-'+boatId+'.gbc',digest=hash(await fs.readFile(cart));
   check(digest.startsWith(boatId),'Prior Nautilus cartridge ID');
   checkpoint={...checkpoint,romSha256:digest};
   await continueLeg('nautilus','nautilus','garuda',null,cart,digest);
   transfer.nautilusCartridge=digest;
   transfer.nautilusBattery=hash(checkpoint.battery);
   checkpoint=prepareCircleTest(data,{...checkpoint,romSha256});
  }
  if(reached('time')){
   const cart=dir+'/ff3-campaign-'+circleId+'.gbc',digest=hash(await fs.readFile(cart));
   check(digest.startsWith(circleId),'Prior Circle cartridge ID');
   transfer.circlePreparation=checkpoint.preparation;
   checkpoint={...checkpoint,romSha256:digest};
   await continueLeg('circle-cp18','circle','nautilus',null,cart,digest);
   transfer.circleCartridge=digest;
   transfer.circleBattery=hash(checkpoint.battery);
   checkpoint=prepareTimeTest(data,{...checkpoint,romSha256});
  }
  if(reached('une')){
   const cart=dir+'/ff3-campaign-'+timeId+'.gbc',digest=hash(await fs.readFile(cart));
   check(digest.startsWith(timeId),'Prior Time cartridge ID');
   transfer.timePreparation=checkpoint.preparation;
   checkpoint={...checkpoint,romSha256:digest};
   await continueLeg('time-stock','time','circle',null,cart,digest);
   transfer.timeCartridge=digest;
   transfer.timeBattery=hash(checkpoint.battery);
   checkpoint=prepareUneTest(data,{...checkpoint,romSha256},reached('dark')?35:ruinsLevel);
  }
  if(reached('dark')){
   const cart=dir+'/ff3-campaign-'+uneId+'.gbc',digest=hash(await fs.readFile(cart));
   check(digest.startsWith(uneId),'Prior Une cartridge ID');
   transfer.unePreparation=checkpoint.preparation;
   checkpoint={...checkpoint,romSha256:digest};
   await continueLeg('une-cp88-lv35','une','time',null,cart,digest);
   transfer.uneCartridge=digest;
   transfer.uneBattery=hash(checkpoint.battery);
   checkpoint=prepareDarkTest(data,{...checkpoint,romSha256});
  }
  if(keys){
   const cart=dir+'/ff3-campaign-'+darkId+'.gbc',digest=hash(await fs.readFile(cart));
   check(digest.startsWith(darkId),'Prior Dark Cave cartridge ID');
   transfer.darkPreparation=checkpoint.preparation;
   checkpoint={...checkpoint,romSha256:digest};
   await continueLeg('dark-stock','dark','une',null,cart,digest);
   transfer.darkCartridge=digest;
   transfer.darkBattery=hash(checkpoint.battery);
   checkpoint=prepareKeysTest(data,{...checkpoint,romSha256},keyLevel);
  }
 }
 if(garuda&&bossLevel)check(extraCP&&bossLevel>=26&&(bossLevel-23)%3===0,'Retry Garuda in three-level increments');
 if(extraCP)checkpoint=prepareGarudaTest(data,checkpoint,bossLevel);
 else if(bossLevel)checkpoint=prepareBossTest(data,checkpoint,bossLevel);
 if(!reuse){
  await fs.mkdir(home+'/Saves');
  // Only the new private emulator home receives the derived battery.
  const dest=home+'/Saves/'+file.split('/').at(-1).replace(/\.gbc$/,'.srm');
  if(bossLevel||extraCP||circle||time||une||dark||keys)await fs.writeFile(dest,checkpoint.battery,{flag:'wx'});
  else await fs.copyFile(checkpoint.path,dest);
 }
}
// EB16 first matches the bedside object, then 9319 selects the event.
function bedsideRemedy(state){
 for(let i=0;i<32;i++){
  const id=state[192+i];
  if(state[224+i]&&ariaSelection(data,state,'offer',id)===150)return id;
 }
 throw Error('No stocked item for the wreck bedside event');
}
const keyPlan=keys?(await import('./key-route.mjs')).keyRoute(data,checkpoint.state,{journey:true}):null;
const darkPlan=dark?(await import('./dark-route.mjs')).darkRoute(data,checkpoint.state,{journey:true}):null;
const unePlan=une?(await import('./une-route.mjs')).uneRoute(data,checkpoint.state,true,true):null;
const seaPlan=time?(await import('./time-route.mjs')).timeRoute(data,checkpoint.state):null;
const spec={...(sewerPause?{sewerPause:true}:{}),...(melee?{amurMelee:true}:{}),...(valleySave?{valleySave}:{}),...(valleyResume?{valleyResume}:{}),...(grove?{grove:{mage:3,student:3,...(vikings?{vikings,passage,...(expedition?{expedition,shrine,...(keys?{aria:true,dark:keyPlan,manorKeys:true,fromCave:true,supplies:true}:dark?{aria:true,dark:darkPlan,supplies:true}:une?{aria:true,une:unePlan,supplies:true}:time?{aria:true,...seaPlan}:circle?{aria:true,doga:true}:nautilus?{aria:true,garuda:true,nautilus:true}:garuda?{aria:true,garuda:true}:saronia?{aria:true,saronia:true}:goldor?{aria:true,goldor:true}:amur?{aria:true,townStart:true}:kraken?{aria:true,kraken:true}:aria?{aria:bedsideRemedy(checkpoint.state)}:{})}:{})}:{})}}:{}),...(tactic?{tactic}:{}),...(djinn?{djinn}:{}),...(training?{training}:{}),...(confirmSave?{confirmSave}:{}),...(sealed?{sealed}:{}),...(campaignResume?{campaignResume}:{}),...(campaignSave?{campaignSave}:{}),...(desch?{desch}:{}),...(canaan?{canaan}:{}),...(sealIsolation?{sealIsolation}:{}),...(sasune?{sasune}:{}),...(springProbe?{springProbe}:{}),...(kazus?{kazus}:{}),...(ur?{ur}:{}),...(wind?{wind}:{}),...(altar?{altar}:{}),opening,paired:true,worldBoot:0,journey:'hein',towerBattles:true,wait:0,dll,home,rom:file,
 symbols,romSha256,dllSha256,runnerSha256,auditPath,audit,output,...(bossLevel||extraCP||circle||time||une||dark||keys?{preparation:checkpoint.preparation}:{}),...(bossRest?{bossRest}:{}),...(bossRaise?{bossRaise}:{})};
if(!reuse){
 await fs.mkdir(out,{recursive:true});
 await fs.writeFile(config,JSON.stringify(spec));
 await run([runner+'/VerifyDungeon.dll',config]);
}
const q=await read(output);
check(JSON.stringify(await read(config))===JSON.stringify(spec)&&q.home===home&&q.romSha256===romSha256&&
 q.done&&q.boots===1&&q.stack.untouched>32&&(!(campaignSave||campaignResume)||(bossRest?q.inputOnly===false&&q.bossRest===true:q.inputOnly===true&&!q.bossRest)),'Uninterrupted boot and stack reserve');
const log=await fs.readFile(output+'.audit.log','utf8');
if(valleySave){
 const {report}=await valleyTransfer(spec,q,romSha256.slice(0,12),checkpoint);
 await fs.writeFile(out+'/audit.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));process.exit(0);
}
function beforeHein(state){
 const site=storySites(data)[0],trace=storyTrace(data,site);
 check(site.event===142&&trace.before[0].op===0xf6&&trace.before[0].operand===158,'Hein reservation before text');
 return scriptState(data,site,state,trace.before);
}
const rest=bossRest?auditBossRest(q,goldor?'manor-jobs':kraken?'altar':hein?'approach':fire?'fire':dwarf?'boss':'summit',hein?beforeHein:undefined,bossRaise):null;
const sound=await auditJourneyAudio(data,dir,q,log);
if(melee){
 const {auditMelee,meleeWipes,producerCosts,sceneCosts}=await import('./battle-cadence.mjs');
 const timing=campaignBossTiming(q,401),combat=auditMelee(q,log,!reuse),producer=producerCosts(log);
 const costs=sceneCosts(log);
 if(!reuse)check(costs.palette&&costs.phases?.reward&&costs.fadeColors===256,'Melee reward and FA5B capture');
 if(!reuse)check(producer.wipe?.requests===8,"Eight melee wipe sound requests");
 const report={romSha256,frames:q.frames,stack:q.stack.untouched,timing,combat,producer,...costs,wipes:meleeWipes(data,log),
  requests:sound.requests.length,writes:sound.bus[6],spread:sound.timerSpreadMs,sfx:sound.requests.filter(r=>r.op===7).length};
 await fs.writeFile(out+'/audit.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));process.exit(0);
}
if(valleyResume){
 const firstLeg=shrine==='coast';
 const prior=firstLeg?(await valleyTransfer(transfer.boot,transfer.run,valleyResume,transfer.previous)).report:
  {coastResult:transfer.coast,drillResult:transfer.drill,studyResult:transfer.study,seaResult:transfer.sea,towerResult:transfer.tower,lakeResult:transfer.lake,
   lakeCartridge:transfer.lakeCartridge,lakeBattery:transfer.lakeBattery,inheritedPreparation:transfer.assisted,fireCartridge:transfer.fireCartridge,fireResult:transfer.fire,fireBattery:transfer.fireBattery,firePreparation:transfer.firePreparation,heinPreparation:transfer.heinPreparation,
   darkResult:transfer.dark,darkCartridge:transfer.darkCartridge,darkBattery:transfer.darkBattery,darkPreparation:transfer.darkPreparation,
   uneResult:transfer.une,uneCartridge:transfer.uneCartridge,uneBattery:transfer.uneBattery,unePreparation:transfer.unePreparation,
   timeResult:transfer.time,timeCartridge:transfer.timeCartridge,timeBattery:transfer.timeBattery,timePreparation:transfer.timePreparation,
   circleResult:transfer.circle,circleCartridge:transfer.circleCartridge,circleBattery:transfer.circleBattery,circlePreparation:transfer.circlePreparation,
   nautilusResult:transfer.nautilus,nautilusCartridge:transfer.nautilusCartridge,nautilusBattery:transfer.nautilusBattery,
   garudaResult:transfer.garuda,garudaCartridge:transfer.garudaCartridge,garudaBattery:transfer.garudaBattery,garudaPreparation:transfer.garudaPreparation,
   saroniaResult:transfer.saronia,saroniaCartridge:transfer.saroniaCartridge,saroniaBattery:transfer.saroniaBattery,
   goldorResult:transfer.goldor,goldorCartridge:transfer.goldorCartridge,goldorBattery:transfer.goldorBattery,goldorPreparation:transfer.goldorPreparation,
   amurResult:transfer.amur,amurCartridge:transfer.amurCartridge,amurBattery:transfer.amurBattery,
   krakenResult:transfer.kraken,krakenCartridge:transfer.krakenCartridge,krakenBattery:transfer.krakenBattery,krakenPreparation:transfer.krakenPreparation,
   ariaResult:transfer.aria,ariaCartridge:transfer.ariaCartridge,ariaBattery:transfer.ariaBattery,
   argusResult:transfer.argus,argusCartridge:transfer.argusCartridge,argusBattery:transfer.argusBattery,
   heinResult:transfer.hein,heinCartridge:transfer.heinCartridge,heinBattery:transfer.heinBattery,launchResult:transfer.launch,launch:transfer.launchReport,battery:hash(checkpoint.battery)};
 if(garuda&&q.storyShots.some(s=>s.label==='garuda-defeat'))throw Error('Garuda defeated the party. Retry from the south gate with three more levels.');
 const resumed=await auditCampaignResume(data,file,checkpoint,q,{saveAgain:shrine!=='temple'});
 const campaign=auditCampaignBattles(data,q,false,false);
 let trip;
 if(reached('argus')){
  if(keys){
   const {auditKeys}=await import('./key-route.mjs');
   trip=await auditKeys(data,q,sound,keyPlan,(await read(dir+'/encounter-resources.json')).profiles,{journey:true,local});
  }else if(dark){
   const {auditDark}=await import('./dark-route.mjs');
   trip=await auditDark(data,q,sound,darkPlan,(await read(dir+'/encounter-resources.json')).profiles,local,{journey:true});
  }else if(une){
   const {auditUne}=await import('./une-route.mjs');
   trip=await auditUne(data,q,sound,unePlan,(await read(dir+'/encounter-resources.json')).profiles,local,true);
  }else if(time){
   const {auditTime}=await import('./time-route.mjs');
   trip=await auditTime(data,q,sound,local,seaPlan,(await read(dir+'/encounter-resources.json')).profiles);
  }else if(circle){
   const {auditDogaCampaign}=await import('./doga-audit.mjs');
   trip=await auditDogaCampaign(data,q,sound,local);
  }else if(nautilus){
   const {auditNautilusCampaign}=await import('./saronia-audit.mjs');
   trip=await auditNautilusCampaign(data,q,sound,local);
  }else if(garuda){
   const {auditGarudaCampaign}=await import('./saronia-audit.mjs');
   trip=await auditGarudaCampaign(data,q,sound,local,log,(await read(dir+'/encounter-resources.json')).profiles,spec.preparation);
   trip.timing=[380,361].map(n=>campaignBossTiming(q,n));
  }else if(saronia){
   const {auditSaroniaCampaign}=await import('./saronia-audit.mjs');
   trip=await auditSaroniaCampaign(data,q,sound,local,log);
  }else if(goldor){
   const {auditGoldorCampaign}=await import('./goldor-audit.mjs');
   trip=await auditGoldorCampaign(data,q,sound,local,log,(await read(dir+'/encounter-resources.json')).profiles,spec.preparation);
   trip.timing=campaignBossTiming(q,360);
  }else if(amur){
   const {auditAmurCampaign}=await import('./amur-audit.mjs');
   trip=await auditAmurCampaign(data,q,sound,local);
   trip.timing=campaignBossTiming(q,401);
   trip.volley=auditSewerVolley(data,q);
   const {auditCadence,auditSewerConfusion}=await import('./battle-cadence.mjs');
   trip.confusion=auditSewerConfusion(data,q,log);
   trip.cadence=auditCadence(data,q,log);
   if(!reuse)check(trip.cadence.palette&&trip.cadence.phases?.reward&&trip.cadence.fadeColors===256,'401 reward and FA5B capture');
   if(!reuse)check(trip.cadence.costs?.numbers,'401 numeral clock coverage');
   if(!reuse)check(trip.cadence.producer.spell&&trip.cadence.producer.wipe,'401 audio producer coverage');
   if(!reuse)check(trip.cadence.transfers?.lookahead?.pending>0,'401 hidden wipe build during repeat');
   if(!reuse||trip.cadence.hardware)check(trip.cadence.costs&&trip.cadence.hardware?.length&&
    trip.cadence.consumed===trip.cadence.delayTickets,'401 effect clock, waits and published OAM');
  }else if(kraken){
   const {auditKrakenCampaign}=await import('./kraken-audit.mjs');
   trip=await auditKrakenCampaign(data,q,sound,local);
   const {auditKrakenBattle}=await import('./kraken-battle.mjs');
   trip.timing=campaignBossTiming(q,359);
   trip.battle=auditKrakenBattle(data,q,(await read(dir+'/encounter-resources.json')).profiles,log);
  }else if(aria){
   trip=await auditAriaCampaign(data,q,sound);
  }else{
   const {auditArgusCampaign}=await import('./argus-audit.mjs');
   trip=await auditArgusCampaign(data,q,sound,region);
  }
  const {readRegion}=await import('./cartridge-budget.mjs');
  const {verifyResidentViews}=await import('./verify-profile-pool.mjs');
  const link=await readRegion(ROOT,'paired'),{fixedRomFree,fixedWramFree,commonGap,suspensionFree}=link.stats;
  if(keys||dark||une||time||circle||nautilus||garuda||saronia)check(!link.stats.staleSources.length,'Saronia linked source identity');
  const bankFree=Object.fromEntries((keys||dark||une||time||circle||nautilus||garuda||saronia||goldor?[3,6,9,14,24,32,43,44,...(keys||dark?[49]:[]),51,52,59,65,73,77,119,120,124,151,195,204]:amur?[6,42,48,49,51,52,55,65,72,77,119,120,124,125,151,195,204]:kraken?[42,52,65,77,195,204]:aria?[42,77,195,204]:[52,250,251]).map(b=>[b,16384-link.linked.banks.get(b)]));
  check([fixedRomFree,fixedWramFree,commonGap,suspensionFree,...Object.values(bankFree)].every(n=>n>0),shrine+' cartridge budget');
  if(circle)trip.objects=(await import('./doga-audit.mjs')).checkCircleViews(link);
  trip.layout={views:verifyResidentViews(link),fixedRomFree,fixedWramFree,commonGap,suspensionFree,bankFree};
 }
 else if(voyage)trip=auditEnterprise(data,q);
 else if(volley||trainingLegs.includes(shrine))trip=auditCoast(data,q,sound,shrine);
 else{
  const {profiles}=await read(dir+'/encounter-resources.json');
  trip=hein?auditHeinCampaign(data,q,log,profiles,sound):fire?auditFireCampaign(data,q,log,profiles,sound,region.song):dwarf?auditDwarf(data,q,log,profiles,sound,3,true):owen?auditOwen(data,q,log,profiles,{campaign:true,sound}):auditShrine(data,q,sound,log,profiles);
 }
 if(hein)trip.rounds=auditHeinRounds(data,q);
 if(owen||dwarf||fire||hein)trip.timing=campaignBossTiming(q,hein?83:fire?82:dwarf?81:80);
 const labels=firstLeg?['hideout','vikings',...trip.labels]:trip.labels,storyShots=q.storyShots.filter(t=>labels.includes(t.label));
 check(storyShots.length===labels.length,'All valley route captures');
 const shrinePixels=reached('argus')?trip.pixels:await auditLandings(data,region,{home,storyShots},passageLayout(data));
 const report={romSha256,resultSha256:hash(await fs.readFile(output)),prior,resumed,campaign,preparation:spec.preparation,rest,shrine:trip,shrinePixels,frames:q.frames,stack:q.stack.untouched,
  requests:sound.requests.length,writes:sound.bus[6],spread:sound.timerSpreadMs,sfx:sound.requests.filter(r=>r.op===7).length};
 await fs.writeFile(out+'/audit.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));process.exit(0);
}
if(wind&&!campaignResume)check([...log.matchAll(/wind-lcd:([\d,]+)/g)].at(-1)?.[1]==='5,2','DB blank only on entry and restore');
const scene=label=>q.storyShots.find(s=>s.label===label);
const {events}=await read(dir+'/encounter-resources.json');
async function openingReport(){
 const initial=scene('start-menu').screen,selected=scene('speed').screen;
 check(buf(initial.oam)[0]===21&&buf(selected.oam)[0]===(opening?40:21)&&
  !buf(initial.vram).subarray(0xb90,0xba0).equals(buf(selected.vram).subarray(0xb90,0xba0)),'BB04 cursor and BB90 speed');
 const start=newGameSource(data,opening?0:3,6);
 check(buf(scene('spawn').state).equals(start),'8E76 plus selected message speed');
 const lines=q.storyShots.filter(s=>s.label.startsWith('line-'));
 check([...new Set(lines.map(s=>s.text))].join()==='6,7,8','F1 dialogue order');
 check((altar||q.entries.length===1)&&q.entries[0].formation===0&&q.entries[0].terrain===8&&
  q.shots.find(s=>s.label==='return').result===64,'B70F battle and victory');
 const entry=openingRoom(data);
 const battle=events.find(e=>e.event===entry.event);
 const songs=sound.requests.filter(r=>r.op===2).map(r=>r.arg),caveSong=data[0x401a+entry.map*16];
 check((altar?songs.slice(0,6):songs).join()===[1,data[0x401a],caveSong,battle.song,7,caveSong].join(),'Menu, fall, cave, encounter, victory and return');
 if(altar){
  // Each entry must restore the song of its own map after victory.
  // Interleave the four stair songs in the order of the actual walk.
  const arrivals=q.storyShots.filter(s=>s.label.endsWith('-landing'));
  const changes=[...q.shots.filter(s=>s.label==='random'&&(!ur||s.frames<=scene('wind-exit').frames)),...arrivals].sort((a,b)=>a.frames-b.frames);
  const score=changes.flatMap(s=>{
   const music=data[0x401a+buf(s.field)[24]*16];
   if(s.formation===77)return [events.find(e=>e.formation===77).song,7,music];
   return s.label==='random'?[battle.song,7,music]:[music];
  });
  check(songs.slice(3,wind?3+score.length:undefined).join()===score.join(),'Cave battle, victory, map and stair music');
 }
 const {commands}=decodeEvent(data,data.readUInt16LE(0x58610+entry.event*2));
 const c=stateCpu(data),m=c.m;c.banks[1]=59;m.set(start,0x6000);
 const pos=s=>[buf(s.field)[24],...Array.from(buf(s.field).subarray(0,2),v=>(v+7)&63)];
 let map=0,x=entry.x,y=entry.y,previous=0,won=false;
 const queue=[],path=[[map,x,y]];
 for(const {op,operand} of commands){
  if(op===242){c.y=operand;c.call(0xb983);}
  if(op===248){m[0x71]=operand;c.call(0xb71c);queue.push(m[0x7f49]&127);}
  if(op===250){
   map=operand;x=data[0x4010+16*map]&31;y=data[0x4011+16*map]&31;
   queue.push(19);
  }
  if(op===208)queue.push(data[0x76010+0x158f+1]&127);
  if(op===247){
   check(q.entries[0].formation===operand&&buf(q.entries[0].party).equals(m.subarray(0x6000,0x6400)),'F7 operand and active party');
   won=true;
  }
  if(op===241){
   const s=lines.find(t=>t.text===operand);
   check(s&&pos(s).join()===[map,x,y].join()&&s.after===won,'Player at F1 '+operand);
   check(buf(s.state)[47]===m[0x602f],'Pre-battle F2 switch');
  }
  const movement=op===254?previous:op;
  if(movement>=192&&movement<196){
   const d=data[0x761da+(movement&3)],n=op===254?operand-1:1;
   x+=n*((d===1)-(d===2));y+=n*((d===4)-(d===8));
  }
  if(op===250||movement>=192&&movement<196)path.push([map,x,y]);
  previous=op;
 }
 const steps=q.roundShots.map(s=>[s.map,s.x,s.y].join()).filter((v,i,a)=>!i||a[i-1]!==v);
 check(steps.join('|')===path.map(p=>p.join()).join('|'),'Script movement through FA and F7');
 const effects=sound.requests.filter(r=>r.op===7).map(r=>r.arg);
 check(effects.join(',').includes(queue.join(',')),'Fall, stair and B58F sounds '+effects.slice(0,12));
 const final=buf(scene('free').state);
 check([32,37,47].every(i=>final[i]===m[0x6000+i]),'B983 switches');
 check(pos(scene('free')).join()===[map,x,y].join()&&pos(scene('moved')).join()===[map,x,y-1].join(),'Released map and first step');
 const shots=q.storyShots.filter(s=>['spawn','free','moved'].includes(s.label)||/^altar-\d+-(before|after|landing)$/.test(s.label));
 const pixels=await auditLandings(data,region,{home,storyShots:shots},altar?altarLayout(data,q,altar):undefined);
 const cave=ur?{...q,entries:q.entries.slice(0,q.entries.findIndex(e=>e.formation===77)+1),shots:q.shots.filter(s=>s.frames<=scene('wind-exit').frames)}:q;
 const townPixels=ur?await auditLandings(data,region,{home,storyShots:q.storyShots.filter(s=>
  /^ur-(gate|magic|armor|weapon|inn|bed|house|elder|return|rested|heal-done|revive-done)$/.test(s.label))}):0;
 const kazusPixels=kazus?await auditLandings(data,region,{home,storyShots:q.storyShots.filter(s=>
  (s.label.startsWith('kazus-')&&s.label!=='kazus-free')||['desert-locked','launch-done','flying','flown','landed','reboarded'].includes(s.label))}):0;
 const saved=campaignSave?await auditCampaignSave(data,file,q):null;
 return {
  ...(saved?{checkpoint:{slot:saved.slot,position:saved.position,serial:saved.state[20],bytes:saved.state.length,resultSha256:hash(await fs.readFile(output))}}:{}),
  ...(springProbe?{springs:auditSprings(data,q),townPixels}:ur?{ur:auditUr(data,q,sound),townPixels}:{}),
  ...(kazus?{kazus:auditKazus(data,q,sound,log),kazusPixels}:{}),
  ...(altar?{cave:wind?auditWind(data,cave,sound,altar,events,await prologueData(data,local.text)):auditAltar(data,q,sound,altar)}:{}),
  pixels,lines:lines.map(s=>s.label),counts:q.entries[0].counts
 };
}
const bootReport=campaignResume?{}:await openingReport();
if(campaignResume){
 const resume=await auditCampaignResume(data,file,checkpoint,q,{destinationSha256:romSha256,saveAgain:!sealed&&!djinn&&!confirmSave});
 if(confirmSave)bootReport.reloaded=resume;
 else{
  bootReport.resumed=resume;
  if(training||!djinn)bootReport.fighters=auditCastleParty(data,q,training);
  if(legacy||trainedAt>=0)bootReport.batteryFrom={
   build:djinn&&!training?sourceId:legacy,first:legacy,sha256:hash(checkpoint.battery)
  };
  if(training||djinn)bootReport.campaign=auditCampaignBattles(data,q,training,djinn);
  if(canaan)bootReport.cidParty=auditCidParty(data,q);
  if(training)bootReport.resultSha256=hash(await fs.readFile(output));
 }
}
const sasunePixels=sasune&&!campaignSave&&!confirmSave?await auditLandings(data,region,{home,storyShots:q.storyShots.filter(s=>
 ['sasune-gate','sasune-hall','sasune-passage','ghost-king-done','bought-armor','bought-swords','bought-potion','sealed-gate','sealed-deep',
  ...(djinn?['book-before','cure-learned','sara-done']:[]),'djinn-gate','seal-return','canoe-done','kazus-free','cid-guest','cid-walk'].includes(s.label))}):0;
const canaanPixels=canaan?await auditLandings(data,region,{home,storyShots:q.storyShots.filter(s=>
 ['smith-gate','smith-done','smith-repeat-done','kazus-upgraded','boulder-near','boulder-gone','boulder-crossed',
 'canaan','cid-left','cid-absent'].includes(s.label))}):0;
// Both Dragon Peak and Nepto use a capture named nest. Keep each leg local.
const deschPixels=desch?await auditLandings(data,region,{home,storyShots:q.storyShots.filter(s=>
 ['canaan-armor-closed','canaan-magic-closed','canaan-weapon-closed','canaan-item-closed',
  'arrival','inn','rested','outside','water','elixir-done','home','wife','cured','cid-wall-done','candle-done',
  'vault','vault-box-done','return-cellar','inside-done','back-town','outside-town',
  'mountain','summit','nest','bush-done','desch'].includes(s.label))},passageLayout(data)):0;
const report={...bootReport,...(desch?{desch:auditDesch(data,q,sound),deschPixels}:{}),...(canaan?{canaan:(await import('./canaan-audit.mjs')).auditCanaan(data,q,sound),
 blast:(await import('./boulder.mjs')).auditBoulder(data,log),canaanPixels}:{}),...(campaignResume?{sasunePixels,...(djinn?{sasune:auditSasune(data,q,sound,events)}:sealed?{sealed:auditSealedCave(data,q,sound)}:{})}:sasune&&!campaignSave?{sealIsolation,sasune:auditSasune(data,q,sound,events),sasunePixels}:{}),
 romSha256,opening,frames:q.frames,stack:q.stack.untouched,requests:sound.requests.length,
 writes:sound.bus[6],spread:sound.timerSpreadMs,sfx:sound.requests.filter(r=>r.op===7).length};
if(desch&&campaignResume){
 report.mountainParty=auditMountainParty(data,q);
 report.journey=auditDeschCampaign(data,q,report.desch.fee,sound,log);
 report.flights=auditFlights(data,log);
}
if(grove){
 report.grove=auditGrove(data,q,spec.grove.mage,sound);
 const labels=['desch-start','grove','revive-done','restore-done','cleanse-done','clearing','closed',
  'mini','mini-return','tozus','advice','protected','village'];
 report.grovePixels=await auditLandings(data,region,{home,storyShots:labels.map(scene)},passageLayout(data));
}
if(vikings){
 report.vikings=auditVikings(data,q,true,sound,passage);
 report.vikingPixels=await auditLandings(data,region,{home,storyShots:report.vikings.labels.map(scene)},passageLayout(data));
}
console.log(JSON.stringify(report));await fs.writeFile(out+'/audit.json',JSON.stringify(report,null,2));

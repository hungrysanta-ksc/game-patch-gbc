import {sourceJobChange,sourceMenuClear,sourceEquip,sourceUnequip} from './field-jobs-source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {bossPages} from './shrine-audit.mjs';
import {check} from './source.mjs';
import {stateCpu} from './state-source.mjs';
import {makeMapAssets,convertTiles} from './map-assets.mjs';
import {worldRegion} from './world-source.mjs';
import {scriptState} from './story-field-audit.mjs';
import {decodeEvent} from './registry-core.mjs';
import {originalTreasure} from './treasure-source.mjs';
import {auditLandings} from './division-route.mjs';
import {npcOriginal} from './dialogue-source.mjs';
import {ariaEventState} from './aria-audit.mjs';
import {amurLodging} from './amur-audit.mjs';
import {dialogueWindows} from './kraken-audit.mjs';

function events(data,q,sound){
const shot=label=>{
 const s=q.storyShots.find(t=>t.label===label);
 check(s,'Missing shot '+label);return s;
};
const state=l=>Buffer.from(shot(l).state,'hex'),f=l=>Buffer.from(shot(l).field,'hex');
const xy=l=>shot(l).origin.map((o,i)=>(o+f(l)[i]+7)&255);
const calls=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(r=>[r.op,r.arg].join('/')).join();
const commands=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
 return {shot,state,f,xy,calls,commands};
}

// The standalone AE5C fixture and the campaign consume the same
// merchant, flight and cannon oracles. Only the campaign saves on exit.
export async function auditSaronia(data,q,sound,log,supplied,captures,campaign=false){
 const {shot,state,f,xy,calls,commands}=events(data,q,sound);
 const {urAssets,dusterShops,replitoShops}=await import('./ur-town.mjs');
 const shops=[...urAssets(data,dusterShops).shops,...urAssets(data,replitoShops).shops];
 const labels=['duster-weapons','duster-armor','duster-items','replito-items','replito-summons'];
 for(const [i,name]of labels.entries()){
  const before=state(name+'-list'),item=shops[i].list[0],ids=before.subarray(192,224);
  const slot=ids.includes(item)?ids.indexOf(item):ids.indexOf(0);
  check(slot>=0&&f(name+'-list')[24]===shops[i].map-224&&
   shot(name+'-desk').screen.oam.startsWith('4708e80f4710e90f4f08ea0f4f10eb0f'),'Counter and hand '+name);
  before[192+slot]=item;before[224+slot]++;
  before.writeUIntLE(before.readUIntLE(28,3)-data.readUInt16LE(0x21e10+2*item),28,3);
  check(before.equals(state(name+'-purchase')),'B281 one-unit purchase '+name);
 }
 const fees=[];
 for(const [name,id] of [['duster',225],['replito',224]]){
  const start=state(name+'-inn-desk'),c=stateCpu(data),m=c.m;
  m.set(start,0x6000);m[0x7b00]=data[0x50010+data.readUInt16LE(0x58410+2*id)];
  c.call(0x8e27);const fee=m[97]+256*m[98]+65536*m[99];fees.push(fee);
  start.writeUIntLE(start.readUIntLE(28,3)-fee,28,3);
  m.set(start,0x6000);c.banks=[58,59,62,63];
  c.call(0xb881);c.call(0xb862);m[0x71]=232;c.call(0xb7b0);
  check(state(name+'-rested').equals(m.subarray(0x6000,0x6400))&&shot(name+'-sleep-text-0').text===227,'8E27 and D4 D5 E8 '+name);
 }
 const pageIds=prefix=>[...new Set(q.storyShots.filter(s=>s.label.startsWith(prefix+'-text-')).map(s=>s.text))].join();
 check(pageIds('duster-bard')==='863,845'&&pageIds('replito-conjurer')==='848,849'&&pageIds('replito-elder')==='821','Surface conversations');
 const {groups}=makeMapAssets(data,{verify:false});
 const box=originalTreasure(data,state('replito-box'),3,25,16,4,groups);
 check(box?.tile===125&&box.state.equals(state('replito-open'))&&shot('replito-loot-text-0').text===box.text,'Hidden chest');
 const world={ 'saronia-air':[169,184,4],'duster-land':[115,120,4],'duster-denied':[115,120,4],'duster-coast':[115,121,4],'duster-ship':[115,121,3],
  'duster-out':[114,120,0],'duster-aboard':[115,121,3],'replito-coast':[37,28,4],'replito-ship':[37,28,3],
  'replito-out':[37,37,0],'replito-aboard':[37,28,3],'saronia-near':[80,71,4],'saronia-cannon':[81,71,4],'saronia-out':[82,74,0]};
 for(const [name,coords] of Object.entries(world))
  check(shot(name).world&&[...xy(name),f(name)[79]].join()===coords.join(),'Vehicle and position '+name);
 const rooms={duster:13,'duster-smith':14,'duster-armor-shop':15,'duster-lodge':16,replito:17,
  'replito-house':25,'replito-magic':21,'replito-lodge':20,'saronia-crash':73,'saronia-arrival':48,'saronia-back':48};
 for(const [name,id]of Object.entries(rooms)){
  const field=f(name),properties=groups.properties[256+id];
  check(!shot(name).world&&field[24]===id&&[0,1].every(i=>((field[i]+7)&63)===(properties[i]&31)),'Room and spawn '+name);
 }
 const surface=worldRegion(data,supplied);
 for(const [gate,name] of [[18,'duster'],[19,'replito'],[31,'saronia-crash'],[27,'saronia-back']])
  check(surface.gates[gate]===rooms[name],'Surface gate '+gate);
 const exit=groups.properties[256+rooms['saronia-arrival']][11]&63;
 check([surface.exits[exit],surface.exits[exit+64]].join()===xy('saronia-out').join(),'South exit');
 check(captures.every(s=>f(s.label)[23]===3)&&supplied.equals(state('saronia-air')),'Original surface party');
 // Older standalone recordings only have aggregate field clocks.
 const transforms=campaign?enterpriseFrames(log,['amur-air','amur-aboard','duster-land','duster-coast','duster-aboard','replito-coast','replito-aboard']
  .map(l=>f(l).readUInt16LE(28))):null;
 const delta=off=>(f('duster-denied').readUInt16LE(off)-f('duster-land').readUInt16LE(off))&65535;
 check(!delta(28)&&(campaign||[37,38].includes(delta(34)-delta(32)))&&state('duster-land').equals(state('duster-denied'))&&calls('duster-land','duster-denied')===''&&
  (surface.collision[2*surface.cells[120*256+115]]&surface.travel[4][2])!==0,'D710 landing rejected over land');
 const airSteps=q.commands.filter(t=>Buffer.from(t.before,'hex')[79]===4);
 check(airSteps.length===119+171+96+1&&airSteps.every(t=>t.speed===surface.travel[4][1]&&Buffer.from(t.after,'hex')[10]!==32),'Enterprise speed and encounter exclusion');
 const {boulderTiles,auditShoots}=await import('./boulder.mjs');
 const resident=Buffer.concat([boulderTiles(data).subarray(0,160),convertTiles(data.subarray(0x17f60,0x17f70))]);
 for(const name of ['saronia-air','duster-coast','replito-coast','saronia-near','saronia-cannon','saronia-barrage'])
  check(Buffer.from(shot(name).screen.vram,'hex').subarray(0x2100,0x21b0).equals(resident),'Resident explosion and shot '+name);
 const shoots=auditShoots(data,log);
 const stream=commands(37),trigger=stateCpu(data);
 trigger.m.set(state('saronia-near'),0x6000);trigger.m[0x42]=4;trigger.call(0x9274);
 // EF 04 clears the Enterprise after parking at the source event's
 // fixed coordinate. F2 7E rearms the 64-draw spin. D8F4 clears
 // that temporary bit before control returns to the player.
 trigger.m.set([0,83,71,3],0x6000);
 const expected=scriptState(data,{fieldWorld:3},trigger.m.slice(0x6000,0x6400),stream);
 const steps=stream.filter(t=>t.op===194).length;
 check(stream.find(t=>t.op===251).operand===31&&stream.find(t=>t.op===250).operand===48&&steps===7&&
  f('saronia-arrival').readUInt16LE(28)-f('saronia-crash').readUInt16LE(28)===steps,'FB 1F, seven C2 steps and FA 30');
 check(state('saronia-crash').equals(expected)&&(expected[47]&64),'Saronia spin');
 expected[47]&=~64;
 check(state('saronia-arrival').equals(expected)&&f('saronia-arrival')[79]===0&&
  shot('saronia-text-0').text===stream.find(t=>t.op===241).operand,'9274, EF 04, F2, FA and F1');
 check(calls('duster','duster-smith').startsWith('5/127,2/4,4/126')&&
  calls('replito-conjurer-text-0','replito-conjurer-text-1')==='7/89,2/8,4/126'&&
  calls('replito-house','replito-passage')==='7/88,7/88,7/3','Bard, conjurer and hidden passage audio');
 for(const name of ['duster','replito']){
  check(calls(name+'-inn-desk',name+'-rested')==='7/5,7/5,5/127,2/0,4/126,7/20,2/18','Inn sound '+name);
  check(calls(name+'-coast',name+'-ship')==='7/83,2/34,7/4','Enterprise landing sound '+name);
 }
 check(calls('duster-aboard','replito-coast')==='7/42,2/10,7/38'&&calls('replito-aboard','saronia-near')==='7/42,2/10,7/38','Enterprise liftoff sound');
 check(calls('saronia-near','saronia-arrival')==='7/80,7/19,2/48,7/62,7/62,7/62,7/19,2/46,7/88','EF 04 and F8 sound sequence');
 const reentry=stateCpu(data),out=campaign?'save-closed':'saronia-out';
 if(campaign)check(state('save-before').equals(expected),'Save after Saronia exit');
 reentry.m.set(state(out),0x6000);reentry.m[0x42]=0;reentry.call(0x9274);
 check(commands(38)[0].operand===27&&state('saronia-out').equals(expected)&&state('saronia-back').equals(reentry.m.subarray(0x6000,0x6400))&&
  f('saronia-back')[79]===0&&calls('saronia-arrival','saronia-out')==='7/20,2/30,8/127'&&calls(out,'saronia-back')==='7/19,2/46','Foot gate FB 1B without repeating the barrage');
 return {airSteps:airSteps.length,shops:shops.length,fees,shoots,transforms};
}

export function enterpriseFrames(log,steps){
 const records=new Map();
 for(const [,key,start,count,end]of log.matchAll(/enterprise-frames:(\d+):(\d+):(\d+):(\d+)/g)){
  const tuple=[+start,+count,+end];
  check(!records.has(+key)||records.get(+key).join()===tuple.join(),'Inconsistent flight trace '+key);
  records.set(+key,tuple);
 }
 // D710 toggles the draw phase every second frame. Successful
 // changes also run the 128-frame takeoff or landing sequence.
 check(steps.length===7&&new Set(steps).size===7,'Seven Enterprise transitions');
 return steps.map((key,i)=>{
  const [start,count,end]=records.get(key)??[];
  check(count===[146,148,38,146,148,146,148][i]-(start&1)&&end===((start+count)&255),'D710 frame sequence '+key);
  return count;
 });
}

export async function auditSaroniaCampaign(data,q,sound,local,log){
 const {shot,state,f,xy,calls}=events(data,q,sound);
 const spring=shot('amur-raise-text-0'),reviver=npcOriginal(data,3,192,state(spring.label).subarray(32,48));
 const bed=amurLodging(data,state('amur-inn-desk'));
 const hp=['resumed','amur-raised','amur-rested'].map(l=>state(l).readUInt16LE(460));
 check(xy('resumed').join()==='169,184'&&f('amur-air')[79]===4&&f('amur-ship')[79]===3&&
  state('resumed').equals(state(spring.label))&&reviver.event===148&&spring.text===750&&
  ariaEventState(data,state(spring.label),148).equals(state('amur-raised'))&&calls(spring.label,'amur-raised')==='7/80,7/81',
  'Amur spring on the Goldor save');
 check(hp.join()==='0,1,750'&&state('amur-raised').equals(state('amur-inn-desk'))&&shot('amur-inn-text-0').text===227&&
  bed.state.equals(state('amur-rested'))&&bed.state.equals(state('saronia-air'))&&
  calls('amur-air','amur-ship')==='7/83,2/34,7/4'&&calls('amur-aboard','saronia-air')==='7/42,2/10,7/38'&&
  calls('amur-inn-desk','amur-rested')==='7/23,7/5,7/5,5/127,2/0,4/126,7/3,7/19,2/6','Amur recovery and Enterprise');
 const captures=q.storyShots.filter(s=>s.flight?.submitted&&s.label!=='saved');
 const result=await auditSaronia(data,q,sound,log,bed.state,captures,true);
 // No unrecorded changes between transactions. Landing moves just
 // the parked ship in the persistent state, even on a different coast.
 for(const [from,to,park] of [
  ['saronia-air','duster-weapons-list','duster-ship'],
  ['duster-weapons-purchase','duster-armor-list'],
  ['duster-armor-purchase','duster-items-list'],
  ['duster-items-purchase','duster-inn-desk'],
  ['duster-rested','replito-box','replito-ship'],
  ['replito-open','replito-summons-list'],
  ['replito-summons-purchase','replito-items-list'],
  ['replito-items-purchase','replito-inn-desk'],
  ['replito-rested','saronia-near']
 ]){
  const expected=state(from);
  if(park)expected.set(xy(park),1);
  check(expected.equals(state(to)),'Persistent party before '+to);
 }
 const party=state('saronia-back'),health=[268,332,396,460].map(i=>party.readUInt16LE(i));
 check(health.every((value,i)=>value>0&&value===party.readUInt16LE(270+64*i)&&!(party[258+64*i]&192)),
  'Four survivors after the barrage');
 const pages=q.storyShots.filter(s=>s.label.includes('-text-')&&s.text!==345);
 const dialoguePixels=await dialogueWindows(data,q,local,pages);
 const pixels=await auditLandings(data,worldRegion(data,state('resumed')),{home:q.home,storyShots:captures});
 return {...result,hp,health,amurFee:bed.fee,gil:state('saronia-back').readUIntLE(28,3),labels:captures.map(s=>s.label),pixels,dialoguePixels};
}

export async function auditCity(data,q,sound,supplied,campaign,wind=false){
 const {shot,state,f,xy,calls,commands}=events(data,q,sound);
 check(supplied.equals(state('garuda-start'))&&xy('garuda-start').join()==='82,74','Original landing checkpoint');
 const {groups}=makeMapAssets(data,{verify:false});
 const rooms={'saronia-nw':41,'saronia-sw':32,tavern:76,'saronia-ne':44,'saronia-se':36,'tower-base':37,'tower-loot':207,castle:48};
 for(const [name,id]of Object.entries(rooms)){
  const field=f(name),properties=groups.properties[256+id];
  check(!shot(name).world&&field[23]===3&&field[24]===id&&[0,1].every(i=>((field[i]+7)&63)===(properties[i]&31)),'Room and spawn '+name);
 }
 const surface=worldRegion(data,supplied);
 check([3,4,5,6,27].map(id=>surface.gates[id]).join()==='32,36,41,44,48','Four districts and castle gates');
 const sold=state('bazaar-desk');
 const slots=campaign?[11,12,15,16]:Array.from({length:16},(_,i)=>13+i);
 for(const i of slots){
  const id=sold[192+i],n=sold[224+i];
  check(id&&n&&(id<154||id>=164),'Equipment sale '+i);
  sold.writeUIntLE(sold.readUIntLE(28,3)+(data.readUInt16LE(0x21e10+2*id)*n>>1),28,3);
  sold[192+i]=sold[224+i]=0;
 }
 check(sold.equals(state('bazaar-sold')),'B248 sale of spare equipment');
 const healed=state('revived');
 if(campaign)check(sold.equals(healed)&&shot('revive-text-0').text===750,'No revival needed');
 else check((sold[450]&128)&&!(healed[450]&128)&&healed.readUInt16LE(460)===1&&shot('revive-text-0').text===750,'Spring revives the fourth member at one HP');
 const {urAssets,saroniaShops,surfaceShopKey}=await import('./ur-town.mjs');
 const shops=urAssets(data,saroniaShops).shops;
 const vendor=shops.find(s=>s.map===surfaceShopKey(45));
 const bought=state('lance-list'),spear=vendor.list[wind?1:0],bag=bought.subarray(192,224);
 const slot=bag.includes(spear)?bag.indexOf(spear):bag.indexOf(0);
 const base=data.readUInt16LE(0x21e10+2*spear)*4;
 bought.writeUIntLE(bought.readUIntLE(28,3)-base+(base*26>>8),28,3);bought[192+slot]=spear;bought[224+slot]+=4;
 check(spear===(wind?27:26)&&slot>=0&&bought.equals(state('lance-stock')),'B281 four lances');
 for(const [name,id,after] of [['armor',45,'armor-received'],['spear',46,'spear-received']]){
  const start=name==='armor'?'alus-done':'armor-received';
  const given=scriptState(data,{fieldWorld:3},state(start),commands(id));
  check(given.equals(state(after))&&given.equals(state(name+'-repeat-text-0')),'F6 one-time gift '+name);
 }
 const equip=(s,actor,slot,id)=>{
  const index=s.subarray(192,224).indexOf(id);
  check(index>=0,'Acquired item '+id);
  return sourceEquip(data,s,actor,slot,index).state;
 };
 if(campaign){
  let knives=healed;
  for(const i of [0,1])for(const slot of [3,5])knives=equip(knives,i,slot,30);
  check(knives.equals(state('knives')),'Party daggers');
 }
 const exit=shops.find(s=>s.map===surfaceShopKey(46)).list[5],escape=state('escape-list');
 const empty=escape.subarray(192,224).indexOf(0);
 check(exit===176&&empty>=0,'Escape and available slot');
 escape[192+empty]=exit;escape[224+empty]=1;
 escape.writeUIntLE(escape.readUIntLE(28,3)-data.readUInt16LE(0x21e10+2*exit),28,3);
 check(escape.equals(state('escape-stock')),'B220 merchant and Escape item');
 const inn=state('saronia-inn-desk'),cpu=stateCpu(data),m=cpu.m;
 m.set(inn,0x6000);m[0x7b00]=data[0x50010+data.readUInt16LE(0x58410+2*225)];
 cpu.call(0x8e27);
 const fee=m[97]+256*m[98]+65536*m[99];
 inn.writeUIntLE(inn.readUIntLE(28,3)-fee,28,3);
 m.set(inn,0x6000);cpu.banks=[58,59,62,63];
 cpu.call(0xb881);cpu.call(0xb862);m[0x71]=232;cpu.call(0xb7b0);
 check(state('saronia-rested').equals(m.subarray(0x6000,0x6400))&&shot('saronia-sleep-text-0').text===227,'8E27 and D4 D5 E8 Saronia inn');
 if(!campaign){
  const gear=sourceUnequip(data,state('saronia-se'),3).state;
  const thief=sourceMenuClear(data,sourceJobChange(data,gear,3,8).state);
  check(equip(thief,3,0,98).equals(state('thieves')),'Fourth member equips helm after changing jobs');
 }else{
  let protection=state('saronia-se');
  for(const i of [0,1])protection=equip(equip(protection,i,0,98),i,1,115);
  check(protection.equals(state('tower-ready')),'Thieves equip existing armour');
 }
 let dragoons=state('before-jobs');
 check(!dragoons.subarray(192,224).includes(exit)&&xy('before-jobs').join()==='90,78','Tower exit and item consumption');
 const members=campaign&&dragoons[27]<104?1:4;
 for(let i=0;i<members;i++){
  const removed=sourceUnequip(data,dragoons,i).state;
  dragoons=sourceMenuClear(data,sourceJobChange(data,removed,i,11).state);
  dragoons=equip(dragoons,i,3,spear);
 }
 check(dragoons.equals(state('dragoons')),'NES change and equip all four Dragoons');
 // Encounters can occur between clusters, even on the treasure floor.
 // Compare each group without assuming identical HP and loot in between.
 for(let i=0;i<2;i++)for(const side of ['west','east']){
  let loot=state(side+'-'+i);
  const chests=side==='west'?[['nw',27,2],['w',26,3],['sw',27,4]]:[['ne',29,2],['e',30,3],['se',29,4]];
  for(const [name,x,y]of chests){
   const box=originalTreasure(data,loot,3,207,x,y+20*i,groups);
   check(box?.tile===125&&shot('box'+i+'-'+name+'-text-0').text===box.text,'EA3D chest '+i+' '+name);loot=box.state;
  }
  check(loot.equals(state(side+'-open-'+i)),'Tower inventory and chest bits '+side+' '+i);
 }
 let equipped=state('dragoons');
 for(let i=0;i<members;i++){
  equipped=equip(equipped,i,5,i?26:27);
  equipped=equip(equip(equipped,i,0,108),i,1,127);
 }
 check(equipped.equals(state('equipped')),'NES second spear, helm and armour');
 const pages=prefix=>[...new Set(q.storyShots.filter(s=>s.label.startsWith(prefix)).map(s=>s.text))].join();
 const lost=q.storyShots.some(s=>s.label==='garuda-defeat');
 for(const [name,id]of [['alus',83],['garuda',158]]){
  const stream=commands(id),battle=stream.find(c=>c.op===247);
  const formation=256+battle.operand,entries=q.entries.filter(e=>e.formation===formation);
  check(entries.length===1&&entries[0].monsters.slice(16,18)===(name==='alus'?'5d':'d5')&&
   Buffer.from(entries[0].counts,'hex')[0]===(name==='alus'?4:1),'F7 '+formation);
  const intro=pages(name+'-intro-'),outro=pages(name+'-end-text-');
  check(intro===(name==='alus'?'50,51,52':'892,893,150,151,152,153,154,155')&&outro===(name==='alus'?'53,54':lost?'':'156,157'),'F0/F1 order '+name);
  if(name==='garuda'&&lost){
   check(!q.storyShots.some(s=>s.label==='garuda-done'),'No victory continuation on defeat');
   console.log({name,formation,intro,result:'defeat'});continue;
  }
  const post=scriptState(data,{fieldWorld:3},state(name+'-end-text-0'),stream.slice(stream.indexOf(battle)+1));
  const guest=stream.find(c=>c.op===238);post[11]=guest.operand;
  if(name==='garuda')post[46]|=32;
  check(post.equals(state(name+'-done')),'EE, F2, F4 and F5 '+name);
  if(!campaign)console.log({name,formation,intro,outro});
 }
 check(state('alus-done')[11]===6&&state('guards')[11]===6,'Prince joins and accompanies the party');
 if(!lost){
  const done=state('garuda-done');
  check(!done[11]&&f('garuda-done')[24]===23&&(done[46]&32)&&(done[37]&8)&&(done[172]&48)===32&&!(done[165]&4)&&!(done[168]&64),'EE 00, EF 0E, castle switches and post-fight objects');
 }
 check(shot('garuda-takeoff').frames<shot('garuda-landing').frames,'Jump takeoff before landing');
 for(const [text,map,x,y]of [[892,22,15,29],[893,22,15,29],[150,23,5,7],[151,23,1,6],[155,23,5,6]]){
  const name=q.storyShots.find(s=>s.label.startsWith('garuda-intro-')&&s.text===text).label,field=f(name);
  check(field[24]===map&&((field[0]+7)&63)===x&&((field[1]+7)&63)===y,'D219 movement at F0/F1 '+text);
 }
 check(calls('tavern','alus-intro-0')==='2/45'&&calls('alus-end-text-0','alus-done')==='2/44,4/126','Tavern and guest themes');
 check(calls('guards','garuda-takeoff').startsWith('7/3,7/19,2/46,5/127,2/61,2/42,')&&
  (!lost||calls('garuda-takeoff','garuda-defeat').endsWith('2/19,2/1')),'Castle, Garuda and defeat themes');
 return {fee,spear,capacity:state('before-jobs')[27],capacityLeft:dragoons[27],members,chests:12,ordinary:q.entries.length-2};
}

export async function auditGarudaCampaign(data,q,sound,local,log,profiles,preparation){
 const {shot,state,f}=events(data,q,sound);
 const city=await auditCity(data,q,sound,state('resumed'),true,!!preparation?.gil);
 if(preparation)check(city.members===4&&city.capacity===104&&!city.capacityLeft,'All four job changes');
 check(!q.storyShots.some(s=>s.label==='garuda-defeat'),'Garuda victory required');
 const captures=q.storyShots.filter(t=>t.flight?.submitted&&!t.label.endsWith('saved'));
 const pixels=await auditLandings(data,worldRegion(data,state('resumed')),{home:q.home,storyShots:captures});
 const dialoguePixels=await dialogueWindows(data,q,local,q.storyShots.filter(t=>/^(alus|garuda)-(intro-|end-text-)/.test(t.label)));
 const {saroniaBattles}=await import('./encounter-catalog.mjs');
 const battles=saroniaBattles(data).map(site=>{
  const index=q.entries.findIndex(e=>e.formation===site.formation);
  const entry=q.entries[index],won=q.victories.find(t=>t.label==='campaign-'+index);
  const c=battleCpu(data,0x18);
  c.m[0x7d6b]=site.monster;c.m.set(physicalRng(data),0x7be3);
  c.a=c.y=0;c.call(0xa4f6);
  const ref=Buffer.from(c.m.subarray(0x7675,0x76b5));
  const shots=q.storyShots.filter(t=>t.label.startsWith('city-round-'+index+'-'));
  check(shots.length&&won&&won.resume+0x58010===site.resumeOffset&&entry.terrain===site.background,'Saronia F7 '+site.event);
  const rounds=shots.map(({label,frames,flight},i)=>{
   const plan=Buffer.from(flight.plan,'hex'),enemy=Buffer.from(flight.enemy,'hex'),hp=enemy.readUInt16LE(3);
   check(label==='city-round-'+index+'-'+i&&frames>=entry.frames&&frames<won.frames&&plan[2]===site.monster,
    'Saronia round '+label);
   check(enemy.readUInt16LE(5)===ref.readUInt16LE(5)&&enemy[18]===ref[18]&&enemy[32]===ref[32]&&
    enemy.subarray(55).equals(ref.subarray(55))&&(i||hp===ref.readUInt16LE(3)),'A4F6 monster '+label);
   const command=enemy[46];
   const party=Buffer.from(flight.party,'hex');
   const airborne=[0,1,2,3].filter(n=>party[n*64+2]&1);
   const targets=[0,1,2,3].filter(n=>!(party[n*64+1]&192)&&!airborne.includes(n));
   if(hp)check(targets.length?command===4||ref[55]&&command===ref[56]:command===0,'A732 command '+label);
   return {hp,command,frames,airborne};
  });
  if(site.formation===361&&city.members===4){
   const jumps=new Set(rounds.flatMap(r=>r.airborne));
   check(jumps.size===4,'Four Dragoon jumps');
  }
  return {formation:site.formation,rounds};
 });
 const entry=q.entries.find(e=>e.formation===361);
 const pages=bossPages(profiles,entry,log,160,'Garuda');
 const songs=sound.requests.slice(shot('guards').serial,shot('garuda-done').serial).filter(t=>t.op===2).map(t=>t.arg);
 check(songs.slice(-7).join()==='61,42,7,46,19,24,5','Castle victory music');
 check(f('saronia-rested')[24]===44&&f('saronia-rested').readUInt16LE(28)-f('saronia-inn-desk').readUInt16LE(28)===20,
  'D219 E2BC inn exit');
 check(state('garuda-done').equals(state('save-before')),'Victory state at the castle gate');
 return {...city,battles,pages,songs,labels:captures.map(s=>s.label),pixels,dialoguePixels};
}

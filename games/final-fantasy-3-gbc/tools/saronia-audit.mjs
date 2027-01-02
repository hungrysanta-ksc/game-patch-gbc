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

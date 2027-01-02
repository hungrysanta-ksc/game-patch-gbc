import {reinforcementAssets} from './reinforcement-source.mjs';
import {sourceEquipmentStats} from './battle-equipment-source.mjs';
// Audit from the declared boot checkpoint (original or labeled test copy).
// No live writes. Read the resulting .srm only after Core.Stop().
import fs from 'node:fs/promises';
import {basename,join} from 'node:path';
import {itemUseTables} from './battle-item-use-source.mjs';
import {animationAssets} from './battle-animation-source.mjs';
import {check,hash} from './source.mjs';
import {auditGuestAdvice,sasuneEventState,urAssets} from './ur-town.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {originalTreasure} from './treasure-source.mjs';
import {victoryReference} from './battle-victory-source.mjs';
import {jobLeaveReference} from './battle-job-leave-source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {sourceFieldScroll,sourceFieldCast,sourceMedicine,sourceJobChange,sourceMenuClear,sourceEquip,sourceUnequip} from './field-jobs-source.mjs';
import {stateCpu,sourceSeal,sourceValid,segment} from './state-source.mjs';
import {restartSource,resumeSource} from './battle-restart-source.mjs';
import {nativePartyTiles} from './battle-party-oam-source.mjs';
import {pairedPages,worldRegion} from './world-source.mjs';
import {fireRoom,storySites} from './story-field-source.mjs';
import {goldorRoom,krakenRoom,ratRoom,sewerRescue} from './encounter-catalog.mjs';
import {decodeEvent} from './registry-core.mjs';
import {auditLandings} from './division-route.mjs';

const unpack=s=>Buffer.from(s,'hex');
function scene(q,label){
 const shots=q.storyShots.filter(s=>s.label===label);
 check(shots.length===1,'Unique campaign capture '+label);
 return shots[0];
}
function fieldPosition(s){
 const f=unpack(s.field);
 check(s.world===1&&f.length===80&&f[24]===255&&!f[2]&&!f[3]&&!f[5],'World at rest '+s.label);
 return [f[23],f[79],(s.origin[0]+f[0])&255,(s.origin[1]+f[1])&255];
}
async function cartridge(rom,q){
 const bytes=await fs.readFile(rom);
 check(q.done&&q.boots===1&&q.romSha256===hash(bytes)&&
  bytes[(pairedPages[0]+4)*16384+0x1417]===1,'Same cold-menu campaign cartridge');
 const path=join(q.home,'Saves',basename(rom,'.gbc')+'.srm');
 const battery=await fs.readFile(path);
 check(battery.length===32768,'MBC5 32 KiB battery');
 return {path,battery,romSha256:q.romSha256};
}

export async function auditCampaignSave(data,rom,q,options){
 return auditSaveHistory(data,q,await cartridge(rom,q),options);
}
export function auditSaveHistory(data,q,image,{
 before='save-before',saved='saved',closed='save-closed',slot=1,previous
}={}){
 const at=1024*(slot-1);
 const prefixes=q.storyShots.map(s=>s.label.match(/^(rest-\d+-|armed-)save-before$/)?.[1]).filter(Boolean);
 // Only the two newest generations survive in SRAM. Replay every
 // intermediate save against its three captures before checking both.
 let position,state,last=-1;
 for(const key of [...prefixes,'']){
  const a=scene(q,key+before),b=scene(q,key+saved),c=scene(q,key+closed);
  const prior=unpack(a.state);
  position=fieldPosition(a);
  check(slot>=1&&slot<=3&&prior.length===1024&&last<a.frames&&a.frames<b.frames&&b.frames<c.frames&&
   [b,c].every(s=>fieldPosition(s).join()===position.join()),'Stationary campaign save and close');
  if(previous){
   check(previous.romSha256===image.romSha256&&previous.slot===slot&&
    prior[20]===previous.state[20],'Continued save counter');
   if(!key)check(image.battery.subarray(at+4096,at+5120).equals(previous.state)&&
    image.battery.every((v,i)=>v===previous.battery[i]||
     (i>=at&&i<at+1024)||(i>=at+4096&&i<at+5120)),'Backup generation and untouched adjacent slots');
  }else check(!key&&!prior[20],'First campaign save');
  // 3D/A897, A94C and AE5C use camera coordinates and wrap at 99.
  prior[20]=prior[20]>=99?1:prior[20]+1;
  state=sourceSeal(data,prior,position);
  check(sourceValid(data,state,slot)&&[b,c].every(s=>unpack(s.state).equals(state)),
   'AE5C / AE97 active, acknowledged save '+key);
  last=c.frames;
  if(key)previous={...previous,state};
 }
 check(image.battery.subarray(at,at+1024).equals(state),'Active on-disk save');
 return {...image,state,slot,position};
}

export async function auditCampaignResume(data,rom,checkpoint,q,{
 menu='resume-menu',choice='resume-slot',loaded='resumed',saveAgain=false,destinationSha256
}={}){
 const {state,battery,slot,position,romSha256}=checkpoint;
 let next;
 if(saveAgain){
  const saved=await auditCampaignSave(data,rom,q,{previous:checkpoint});
  next={serial:saved.state[20],position:saved.position,bytes:saved.state.length};
 }else{
  const image=await cartridge(rom,q);
  check(image.romSha256===(destinationSha256??romSha256)&&image.battery.equals(battery),
   'Expected cartridge and unchanged battery after load');
 }
 const start=scene(q,menu),pick=scene(q,choice),world=scene(q,loaded);
 const slots=battery.subarray(0,3072),{valid,poses,ppu}=restartSource(data,slots);
 const cursor=unpack(start.screen.oam),oam=unpack(pick.screen.oam),vram=unpack(pick.screen.vram);
 const actors=poses[slot-1];
 check(start.frames<pick.frames&&pick.frames<world.frames&&(valid&(4>>(slot-1)))&&
  cursor[0]===21&&cursor[1]===10&&cursor[2]===220&&cursor.subarray(16).every(v=>!v)&&
  oam[0]===40*slot&&oam[1]===10&&oam[2]===220&&actors.length===96&&
  oam.subarray(16+actors.length).every(v=>!v),'B9F6 / BB04 menu and slot cursor');
 for(let j=0;j<actors.length;j+=4){
  const tile=actors[j+1],a=8192+16*(tile-96),src=4096+tile*16;
  check(oam[16+j+2]===tile-96&&oam[16+j+3]===(8|actors[j+2])&&
   vram.subarray(a,a+16).equals(nativePartyTiles(ppu.subarray(src,src+16))),'8241 slot portrait '+j/4);
 }
 // BA96 rereads all 1,024 bytes. Do not press Left/Right while
 // selecting the slot, so BABF's speed store preserves the saved value.
 const expected=resumeSource(data,slots,slot,state[16]);
 check(expected&&expected.equals(state)&&unpack(world.state).equals(expected)&&
  fieldPosition(world).join()===position.join(),'BAC4 party, world, vehicle and camera');
 const pixels=await auditLandings(data,worldRegion(data,expected),{home:q.home,storyShots:[world]});
 return {slot,next,serial:state[20],position,bytes:expected.length,portraits:actors.length/24,portraitTiles:actors.length/4,pixels};
}

function auditSupplies(data,q){
 const {shops}=urAssets(data);
 const bills=[];
 for(const [name,map,row,qty] of [['armor',4,1,4],['swords',5,2,10],['potion',8,0,10]]){
  const desk=scene(q,'buy-'+name),item=shops.find(s=>s.map===map).list[row];
  const state=unpack(desk.state),bag=state.subarray(192,224);
  const price=data.readUInt16LE(0x21e10+2*item),c=stateCpu(data),m=c.m;
  c.banks=[60,61,62,63];
  m[0x7ba8]=price;m[0x7bb0]=price>>8;m[0x7bb8]=0;
  m[0x64]=qty===4?1:2;c.call(0xb281);
  const cost=m[0x7b90]+256*m[0x7b98]+65536*m[0x7ba0];
  const slot=bag.indexOf(bag.includes(item)?item:0);
  check(unpack(desk.field)[24]===map&&slot>=0&&state.readUIntLE(28,3)>=cost,'Ur stock '+name);
  bag[slot]=item;state[224+slot]+=qty;
  state.writeUIntLE(state.readUIntLE(28,3)-cost,28,3);
  check(state.equals(unpack(scene(q,'bought-'+name).state)),'B281 return to Ur '+name);
  bills.push({item,qty,cost});
 }
 return bills;
}

function auditMedicine(data,q){
 for(const shot of q.storyShots.filter(s=>/^(stone|herb)-/.test(s.label))){
  const stone=shot.label.startsWith('stone-');
  const before=unpack(shot.state),after=scene(q,shot.label.replace('stone-','clear-').replace('herb-','clean-'));
  const actor=Number(shot.label.split('-').at(-1)),slot=before.subarray(192,224).indexOf(stone?170:175);
  check(slot>=0&&(before[258+actor*64]&(stone?64:2)),'Ailment recipient '+shot.label);
  const use=sourceMedicine(data,before,actor,slot,...unpack(shot.field).subarray(14,16));
  check(use.result===1&&use.state.equals(unpack(after.state))&&unpack(after.field).subarray(14,16).equals(Buffer.from(use.rng)),
   'A033 status medicine and inventory '+shot.label);
 }
 const treatments=q.storyShots.filter(s=>s.label.startsWith('medicine-'));
 for(const shot of treatments){
  const before=unpack(shot.state),after=scene(q,shot.label.replace('medicine-','treated-'));
  const result=unpack(after.state),slot=before.subarray(192,224).indexOf(166);
  const raised=[0,1,2,3].filter(i=>result.readUInt16LE(268+i*64)>before.readUInt16LE(268+i*64));
  check(slot>=0&&raised.length===1,'One field potion recipient '+shot.label);
  const use=sourceMedicine(data,before,raised[0],slot,...unpack(shot.field).subarray(14,16));
  check(use.result===1&&use.state.equals(result)&&unpack(after.field).subarray(14,16).equals(Buffer.from(use.rng)),
   'A033 potion, HP, inventory and C711 '+shot.label);
 }
 return treatments.length;
}

// Replay the controller itinerary with the NES consumers. The result
// is an oracle only. It never supplies a party to the cartridge.
export function auditCastleParty(data,q,training=false){
 const rested=scene(q,'sasune-rested'),atUr=scene(q,'ur-parked');
 check(unpack(scene(q,'sasune-gate').field)[24]===18&&unpack(scene(q,'sasune-hall').field)[24]===25&&
  rested.text===227&&scene(q,'castle-gil-a-done').text===257&&scene(q,'castle-gil-b-done').text===257&&
  scene(q,'ghost-king-done').text===575&&unpack(atUr.state).readUIntLE(28,3)-unpack(rested.state).readUIntLE(28,3)===2000,
  'Sasune bed, both chests and the king');
 check(fieldPosition(scene(q,'resumed')).join()==='0,0,69,42'&&fieldPosition(atUr).join()==='0,0,88,33'&&
  fieldPosition(scene(q,'sealed-park')).join()==='0,0,77,30','Castle, Ur and Sealed Cave parking');
 const purchases=auditSupplies(data,q);
 let state=unpack(scene(q,'supply').state);
 const capacity=state[27];
 for(let i=0;i<4;i++){
  const removed=sourceUnequip(data,state,i).state;
  const mage=training&&i===3;
  state=sourceMenuClear(data,sourceJobChange(data,removed,i,mage?5:1).state);
  for(const [part,id] of [[3,mage?30:36],[5,mage?88:36],[0,98],[1,115]]){
   const slot=state.subarray(192,224).indexOf(id);
   check(slot>=0,'Carried equipment '+id);
   state=sourceEquip(data,state,i,part,slot).state;
  }
 }
 check(state.equals(unpack(scene(q,'castle-fighters').state)),'Party, equipment, job and capacity after the castle menu');
 return {purchases,potions:auditMedicine(data,q),capacity,remaining:state[27],jobs:[0,1,2,3].map(i=>state[256+i*64])};
}

export function auditSealedCave(data,q,sound){
 const state=label=>unpack(scene(q,label).state);
 const map=label=>unpack(scene(q,label).field)[24];
 const qty=(s,id)=>s.subarray(192,224).reduce((n,v,i)=>n+(v===id?s[224+i]:0),0);
 const battles=q.shots.filter(s=>s.label==='random'),ends=q.shots.filter(s=>s.label==='return');
 check(map('sealed-gate')===103&&map('skull-done')===104&&map('sara-done')===105&&map('sealed-deep')===106,
  'Sealed cavern and B8A6 skull stairs');
 const lines=q.storyShots.filter(x=>x.label.startsWith('sara-text-')).map(s=>s.text);
 check([...new Set(lines)].join()==='581,582,2'&&state('sara-done')[11]===1&&
  sasuneEventState(data,120,state('sara-text-0')).equals(state('sara-done')),'EE 01 and guest switches');
 const advice=auditGuestAdvice(data,q,[['sara',1]]);
 check(q.entries.length===battles.length&&battles.length===ends.length&&battles.length>0,
  'Ordinary encounter and return counts');
 const encounters=battles.map((s,i)=>{
  const e=ends[i],entry=q.entries[i];
  check(s.formation===entry.formation&&e.formation===entry.formation&&s.frames<e.frames&&
   e.cycles===s.cycles+1&&(e.result===2||e.result===64)&&
   unpack(s.field)[24]===unpack(e.field)[24],'Sealed cave battle return '+i);
  return {formation:s.formation,counts:entry.counts,result:e.result,
   lightningUsed:qty(unpack(s.party),179)-qty(unpack(e.party),179)};
 });
 // A reservation can be returned on escape. Count only an actual
 // B3 cast, requiring both the original cue and the committed item.
 const spell=itemUseTables(data).tables.itemSpells[179-152],cue=animationAssets(data).tables.sounds[spell]&127;
 const calls=sound.requests.slice(scene(q,'sara-done').serial,scene(q,'cave-wind-done').serial);
 check(encounters.some(e=>e.formation===10&&e.lightningUsed===1)&&
  calls.filter(r=>r.op===7&&r.arg===cue).length===1,'One committed Zeus cast before escape');
 const end=state('cave-wind-done');
 check(encounters.some(e=>e.formation===10&&e.counts==='01050000')&&
  scene(q,'cave-wind-done').text===345&&qty(state('sealed-gate'),178)===1&&qty(end,178)===2&&end[11]===1,
  'Six-enemy formation, second Antarctic Wind and Sara');
 return {encounters,advice,spell,cue,wind:qty(end,178),lightning:qty(end,179),
  hp:[0,1,2,3].map(i=>end.readUInt16LE(268+64*i))};
}

export function excludeEnemyEscapes(records,types,earned,i){
 // A completed enemy escape removes its slot without adding a kill.
 // Command 06 alone is insufficient: it may have been cancelled by
 // lethal damage. Require retained HP and the actor's own target.
 const escaped=[];
 for(const [slot,type] of types.entries()){
  if(type===255)continue;
  const at=256+64*slot;
  if(records[at+46]!==6||!(records[at+1]&128)||!records.readUInt16LE(at+3))continue;
  check(records[at+47]===(128>>slot)&&records[at+48]===128&&
   [0,64,128,192].every(k=>records[k]>records[at]+15)&&earned[type]>0,'Enemy flight '+i+'/'+slot);
  escaped.push(slot);earned[type]--;
 }
 return escaped;
}

// BB49 awards only survivors. Feed it the unmodified live records,
// command counters and random position at the first victory command.
// 811C then commits job progress, equipment and the reversed battle row.
export function auditRewards(data,q){
 const victories=q.shots.filter(s=>s.label==='return'&&s.result===64);
 const reports=[];
 for(const end of victories){
  const i=end.cycles-1,entry=q.entries[i],start=q.shots.find(s=>s.label==='random'&&s.cycles===i);
  const snap=q.victories.find(s=>s.label==='campaign-'+i);
  check(start&&snap&&entry.party===start.party&&entry.formation===end.formation&&start.frames<snap.frames&&snap.frames<end.frames,
   'Live reward boundary before returning '+i);
  const records=unpack(snap.records),counts=unpack(snap.counts),before=unpack(snap.state),initial=unpack(start.party);
  const source=encounterEntryOriginal(data,entry.formation,entry.seed,initial);
  const initialCounts=Buffer.from(source.counts),earned=Buffer.from(initialCounts);
  // A02A is the entry count. BB94 also sees the reserves actually
  // introduced by B93A, including repeated summons in the same slot.
  for(const [j,screen] of q.shots.entries()){
   if(screen.cycles!==i||!screen.label.startsWith('reveal-'))continue;
   const first=q.shots[j-1],{types,records:live,remaining}=screen.towerCast;
   const kind=unpack(first.towerCast.animation)[11],slots=unpack(types);
   check([327,340].includes(entry.formation)&&screen.formation===entry.formation&&first.cycles===i&&
    first.label.startsWith('calling-')&&screen.frames-first.frames>=76&&kind>=1&&kind<=3&&
    remaining===slots.filter(v=>v!==255).length,'B96F reinforcement '+i);
   const {record}=reinforcementAssets(data,entry.formation);
   check(slots.subarray(0,6).some((type,k)=>{
    record[44]=128+k;
    return type===kind&&unpack(live).subarray(k*64,k*64+64).equals(record);
   }),'A4FE reinforcement record '+i);
   earned[kind]++;
  }
  const escaped=excludeEnemyEscapes(records,source.types,earned,i);
  check(records[816]===64&&unpack(entry.counts).equals(initialCounts)&&counts.equals(earned)&&
   Buffer.from(source.ids).equals(unpack(entry.monsters).subarray(8)),'A02A formation and counts '+i);
  const rng=Buffer.concat([source.table,unpack(snap.rng).subarray(1)]);
  const reward=victoryReference(data,{state:before,records,ids:Buffer.from(source.ids),counts,uses:unpack(snap.uses),rng});
  const leave=jobLeaveReference(data,{state:reward.state,records,battle:entry.formation});
  const actual=unpack(end.party);
  let expected=leave.state;
  // The rat event resumes before the first returned field sample.
  if(entry.formation===79){
   const room=ratRoom(data),script=decodeEvent(data,data.readUInt16LE(0x58610+128*2)).commands;
   const next=script[room.index+1];
   check(next.offset===room.resumeOffset&&next.op===0xf4&&next.operand===106,'Rat F7 continuation');
   const core=stateCpu(data);
   core.banks=[58,59,62,63];core.m.set(leave.state,0x6000);core.m[0x71]=next.operand;
   core.call(0xb6ea);
   expected=Buffer.from(core.m.subarray(0x6000,0x6400));
  }
  if(entry.formation===82){
   // The first field stop can already include F5. Follow the saved F7
   // continuation and require the entire 1 KiB image at that boundary.
   const room=fireRoom(data),next=decodeEvent(data,data.readUInt16LE(0x58610+2*room.event)).commands[room.index+1];
   check(next.offset===room.resumeOffset&&snap.resume+0x58010===next.offset&&next.op===0xf5&&next.operand===160&&
    (leave.state[148]&1),'Salamander F7 continuation');
   if(!(actual[148]&1)){
    const core=stateCpu(data);
    core.banks=[58,59,62,63];core.m.set(leave.state,0x6000);core.m[0x71]=next.operand;
    core.call(0xb6ef);
    expected=Buffer.from(core.m.subarray(0x6000,0x6400));
   }
  }
  if(entry.formation===83){
   // Event 142 reserves the fang before F7. F8 7F requests a fade
   // without a state mutation, so the full BB49/811C image must match.
   const site=storySites(data)[0],script=decodeEvent(data,data.readUInt16LE(0x58610+2*site.event)).commands;
   check(site.formation===83&&site.reserve===158&&snap.resume+0x58010===site.resumeOffset&&
    script[site.index+1].op===0xf8&&script[site.index+1].operand===127&&
    initial.subarray(192,224).some((id,j)=>id===site.reserve&&initial[224+j]),'Hein F6 and F7 continuation');
  }
  if(entry.formation===359){
   // F7 67 uses the second page. The next F8 starts the fade before
   // D9/DE change the field page, so 811C still owns the full image.
   const room=krakenRoom(data),next=decodeEvent(data,data.readUInt16LE(0x58610+2*room.event)).commands[room.index+1];
   check(room.resumeOffset===snap.resume+0x58010&&room.resumeOffset===next.offset&&
    next.op===0xf8&&next.operand===127&&entry.type===source.type&&entry.terrain===room.background&&
    room.monster===source.ids[0]&&!initial[11]&&!actual[11],'Kraken F7 continuation before restoration');
  }
  if(entry.formation===360){
   const room=goldorRoom(data);
   check(room.resumeOffset===snap.resume+0x58010&&entry.type===source.type&&entry.terrain===room.background&&
    room.monster===source.ids[0]&&counts[0]===1&&actual[32]&32,'Goldor F7 continuation before key');
  }
  if(entry.formation===401){
   // F7 91 is followed by 49 (hide object 4). The rescue flag
   // is written only after the elders speak at F1 2C.
   const room=sewerRescue(data),next=decodeEvent(data,data.readUInt16LE(0x58610+2*room.event)).commands[room.index+1];
   check(room.resumeOffset===snap.resume+0x58010&&room.resumeOffset===next.offset&&
    next.op===0x49&&entry.type===source.type&&entry.terrain===room.background&&
    room.monster===source.ids[0]&&counts[0]===8&&!(actual[40]&128),'Sewer F7 continuation before F2 47');
  }
  check(leave.updated===4&&expected.equals(actual),'BB49 and 811C full state after encounter '+i+' '+
   [...actual].flatMap((x,j)=>x===expected[j]?[]:[j]));
  // 80A3/8271 counts selected command slots before turn order, even if an action is later cancelled.
  const uses=unpack(snap.uses);
  check(uses.length===16,'Four command slots per party member');
  const selectedSlots=[0,1,2,3].map(k=>[...uses.subarray(k*4,k*4+4)]);
  reports.push({formation:entry.formation,counts:entry.counts,escaped,selectedSlots,levels:levels(actual),
   experience:[0,1,2,3].map(k=>actual.readUIntLE(259+64*k,3)),gil:actual.readUIntLE(28,3)});
 }
 check(reports.length===q.victories.filter(s=>s.label.startsWith('campaign-')).length,'Every victory returns exactly once');
 return reports;
}
const levels=s=>[0,1,2,3].map(i=>s[257+i*64]+1);

function auditPractice(data,q,goal){
 const state=label=>unpack(scene(q,label).state);
 const naps=q.storyShots.filter(s=>s.label.startsWith('rest-before-'));
 const growth=q.storyShots.filter(s=>s.label.startsWith('growth-'));
 const revivals=q.storyShots.filter(s=>s.label.startsWith('spring-before-'));
 check(growth.length>0&&naps.length===growth.length,'Training days at Ur');
 // Ur's doorway on the world map is outside E55B. Only the
 // interior steps enter A0B1 and apply poison at speed zero.
 let poison=0,revived=0;
 for(let i=0;i<growth.length;i++){
  const n=i+1,a=scene(q,'growth-'+n),c=stateCpu(data);
  const lost=[0,1,2,3].filter(j=>unpack(a.state)[258+64*j]&128);
  const b=scene(q,(lost.length?'spring-before-':'rest-before-')+n);
  const end=q.shots.find(s=>s.label==='return'&&s.cycles===n);
  const prepared=state(i?'rested-'+i:'castle-fighters');
  check(end?.result===64&&end.party===a.state&&prepared.equals(unpack(q.entries[i].party))&&
   unpack(a.field)[24]===255&&a.frames<b.frames,'Unbroken training party '+n);
  const first=unpack(a.field).readUInt16LE(28),last=unpack(b.field).readUInt16LE(28);
  const steps=q.commands.filter(step=>{
   const k=unpack(step.after).readUInt16LE(28);
   return k>first&&k<=last;
  });
  check(steps.length===last-first&&steps.length>0,'Walk back to Ur '+n);
  c.banks=[58,59,62,63];c.m.set(unpack(a.state),0x6000);
  for(const step of steps){
   const f=unpack(step.after);
   if(f[24]===255)continue;
   c.m[0x34]=f[5];c.call(0xa0b1);
  }
  check(unpack(b.state).equals(c.m.subarray(0x6000,0x6400)),'A0B1 poison on the way to bed '+n);
  for(let j=268;j<512;j+=64)poison+=unpack(a.state).readUInt16LE(j)-unpack(b.state).readUInt16LE(j);
  revived+=lost.length;
 }
 for(const shot of revivals){
  const n=shot.label.slice('spring-before-'.length),c=stateCpu(data);
  c.banks=[58,59,62,63];c.m.set(unpack(shot.state),0x6000);
  c.m[0x71]=63;c.call(0xb7b0);c.call(0xb5fc);
  check(scene(q,'revival-'+n+'-done').text===750&&state('revival-'+n+'-done').equals(c.m.subarray(0x6000,0x6400)),
   'E8/DF at the revival spring');
  c.call(0xb881);c.call(0xb862);
  check(scene(q,'recovery-'+n+'-done').text===751&&state('recovery-'+n+'-done').equals(c.m.subarray(0x6000,0x6400)),
   'D4/D5 at the healing spring');
 }
 for(const shot of naps){
  const n=shot.label.slice('rest-before-'.length),c=stateCpu(data);
  c.banks=[58,59,62,63];c.m.set(unpack(shot.state),0x6000);
  c.call(0xb881);c.call(0xb862);c.m[0x71]=232;c.call(0xb7b0);
  check(scene(q,'night-'+n+'-text-0').text===227&&state('rested-'+n).equals(c.m.subarray(0x6000,0x6400)),
   'D4/D5/E8 at the inn '+n);
 }
 const start=levels(state('castle-fighters')),end=state('sealed-park');
 check(levels(end).every((v,i)=>v>=goal&&v>start[i]&&end[258+i*64]<64&&
  end.readUInt16LE(268+64*i)===end.readUInt16LE(270+64*i))&&end[496]&&end[496]===end[497],'Trained party and replenished MP');
 return {start,levels:levels(end),mp:end[496],nights:naps.length,revivals:revivals.length,revived,poison};
}

function auditCure(data,q){
 const before=scene(q,'book-before'),book=scene(q,'cure-book-done'),learned=scene(q,'cure-learned');
 const field=unpack(before.field),stock=unpack(book.state),slot=stock.subarray(192,224).indexOf(252);
 check(field[24]===103&&((field[0]+7)&63)===21&&((field[1]+7)&63)===11&&
  before.frames<book.frames&&book.frames<learned.frames,'Book position and order');
 const chest=originalTreasure(data,unpack(before.state),0,103,21,10);
 check(chest?.item===252&&chest.text===book.text&&chest.state.equals(stock)&&slot>=0,'EA3D Cure chest');
 const study=sourceFieldScroll(data,stock,3,slot);
 check(study.result===1&&study.state.equals(unpack(learned.state))&&(study.state[711]&8),'A170 Red Mage learns Cure');
 const casts=auditFieldCasts(data,q);
 check(casts.length>0,'Use the learned spell in the field');
 return casts;
}

function auditFieldCasts(data,q,job=5){
 return q.storyShots.filter(s=>s.label.startsWith('cure-before-')).map(s=>{
  const next=scene(q,s.label.replace('before','after')),m=unpack(s.state),after=unpack(next.state);
  const raised=[0,1,2,3].filter(k=>after.readUInt16LE(268+64*k)>m.readUInt16LE(268+64*k));
  check(raised.length===1&&m[448]===job&&after[496]===m[496]-1,'One actual Cure target and MP');
  const target=raised[0],cast=sourceFieldCast(data,m,3,252,target,...unpack(s.field).subarray(14,16));
  check(cast.result===1&&cast.state.equals(after)&&Buffer.from(cast.rng).equals(unpack(next.field).subarray(14,16)),
   '99EB and 9957 Cure, HP, MP and RNG '+s.label);
  return {target,before:m.readUInt16LE(268+64*target),after:after.readUInt16LE(268+64*target),mp:after[496]};
 });
}

export function auditCampaignBattles(data,q,training,djinn){
 const rewards=auditRewards(data,q);
 const results=q.shots.filter(s=>s.label==='return');
 check(results.length===q.entries.length&&results.every((end,i)=>end.cycles===i+1&&
  [2,64].includes(end.result)&&q.entries[i].formation===end.formation),'All campaign battles completed');
 const fire=q.storyShots.some(s=>s.label==='fire-ship');
 const castle=q.storyShots.some(s=>s.label==='capture-done');
 for(const [label,id] of [['titan-return',364],['guardian-return',368]]){
  if(!q.storyShots.some(s=>s.label===label))continue;
  check(rewards.length===results.length&&rewards.filter(r=>r.formation===id).length===1,'Earth road victories '+id);
  return {rewards,results:results.map(s=>[s.formation,s.result])};
 }
 if(q.storyShots.some(s=>s.label==='duel-approach')){
  check(rewards.length===results.length&&[363,384].every((id,i)=>rewards.at(i-2)?.formation===id&&
   rewards.filter(r=>r.formation===id).length===1),'Two consecutive Grotto victories');
  return {rewards,results:results.map(s=>[s.formation,s.result])};
 }
 if(q.storyShots.some(s=>s.label==='fang-arrival')){
  check(rewards.length===results.length&&[382,388].every(id=>rewards.filter(r=>r.formation===id).length===1),'Waterfall and Earth Fang victories');
  return {rewards,results:results.map(s=>[s.formation,s.result])};
 }
 if(q.storyShots.some(s=>s.label==='emergence-start')){
  check(rewards.length&&results.filter(s=>s.result===64).length===rewards.length&&
   rewards.every(r=>[316,317,318,320,321].includes(r.formation)),'Ancient Ruins lower-floor victories');
  return {rewards,results:results.map(s=>[s.formation,s.result])};
 }
 if(q.storyShots.some(s=>s.label==='lute-before')){
  check(results.length&&!rewards.length&&results.every(s=>s.result===2),'Retreat during the temple journey');
  return {rewards,results:results.map(s=>[s.formation,s.result])};
 }
 if(q.storyShots.some(s=>s.label==='circle-1')){
  check(results.length&&results.every(s=>s.result===2&&
   ((s.formation>=292&&s.formation<=295)||(s.formation>=267&&s.formation<=270)))&&!rewards.length,'Circle and wind retreats');
  return {cures:auditFieldCasts(data,q,3),rewards,results:results.map(s=>[s.formation,s.result])};
 }
 if(q.storyShots.some(s=>s.label==='nautilus-air')){
  check(q.entries.length>0&&rewards.length===q.entries.length&&
   results.every(s=>s.result===64&&s.formation>=267&&s.formation<=270),'All wind corridor encounters won');
  return {rewards,results:results.map(s=>[s.formation,s.result])};
 }
 if(q.storyShots.some(s=>s.label==='garuda-start')){
  check([380,361].every(id=>rewards.filter(r=>r.formation===id).length===1),'Alus and Garuda victories');
  return {rolls:cityRolls(data,q),rewards,results:results.map(s=>[s.formation,s.result])};
 }
 if(!djinn&&surfaceRoute(q)){
  if(goldorRoute(q))check(rewards.filter(r=>r.formation===360).length===1,'One Goldor victory');
  if(amurRoute(q))check(rewards.filter(r=>r.formation===401).length===1,'One sewer rescue victory');
  if(krakenRoute(q))check(rewards.filter(r=>r.formation===359).length===1,'One Kraken victory');
  return {rolls:auditCampaignRolls(data,q),rewards,results:results.map(s=>[s.formation,s.result]),
   cure:auditFieldCasts(data,q),potions:auditMedicine(data,q)};
 }
 if(!djinn&&(castle||fire||q.storyShots.some(s=>s.label==='viking-hall'||s.label==='ashore-0'||s.label==='training-return'||s.label==='offshore'||s.label==='lake'))){
  if(castle)check(rewards.filter(r=>r.formation===83).length===1&&results.at(-1).formation===83&&results.at(-1).result===64,'Hein victory');
  else if(fire)check(rewards.filter(r=>r.formation===82).length===1&&results.at(-1).formation===82&&results.at(-1).result===64,'Salamander victory');
  else if(q.storyShots.some(s=>s.label==='temple'))check(rewards.some(r=>r.formation===79),'Rat victory');
  else if(q.storyShots.some(s=>s.label==='lake'))check(rewards.some(r=>r.formation===81),'Gutsco victory');
  else if(!q.storyShots.some(s=>s.label==='offshore'))check(rewards.length&&results.every((s,i)=>s.result===64||
   unpack(q.entries[i].monsters)[4]!==255),'Coast victories or escape with fifth enemy slot occupied');
  return {rolls:auditCampaignRolls(data,q),rewards,results:results.map(s=>[s.formation,s.result]),
   cure:auditFieldCasts(data,q),potions:auditMedicine(data,q)};
 }
 if(djinn)check(rewards.some(r=>r.formation===78),'Djinn awards');
 return {rolls:auditCampaignRolls(data,q),rewards,results:results.map(s=>[s.formation,s.result]),
  ...(training?{practice:auditPractice(data,q,training)}:{}),
  ...(djinn?{cure:auditCure(data,q),potions:auditMedicine(data,q)}:{})};
}

// Each event is replayed separately in auditCanaan. Link those samples
// across walking, normal encounters and field recovery so a fresh party
// at the forge or after the explosion cannot satisfy the event checks.
export function auditCidParty(data,q){
 const labels=['cid-walk','smith-gate','smith-text-0','smith-done','smith-repeat-done',
  'kazus-upgraded','boulder-near','boulder-burst','boulder-gone','boulder-crossed',
  'canaan','cid-left','cid-absent'];
 const departure=scene(q,'cid-left').frames;
 return auditWalkingParty(data,q,labels,'Cid',frame=>frame<departure?2:0);
}

export function auditMountainParty(data,q){
 // Stop before event 122 moves the party under script control.
 return auditWalkingParty(data,q,['outside-town','mountain','summit','nest'],'Mountain',()=>0);
}

export function auditWalkingParty(data,q,labels,route,guest){
 const path=labels.map(label=>scene(q,label));
 const begin=path[0].frames,end=path.at(-1).frames;
 check(path.every((s,i)=>!i||s.frames>path[i-1].frames),route+' journey order');
 const between=s=>s.frames>begin&&s.frames<end;
 const battles=q.shots.filter(s=>between(s)&&['random','return'].includes(s.label));
 const recovery=q.storyShots.filter(s=>between(s)&&/^(stone-|clear-|herb-|clean-|medicine-|treated-|cure-before-|cure-after-)/.test(s.label));
 const points=[...path,...battles,...recovery].sort((a,b)=>a.frames-b.frames);
 const count=s=>unpack(s.field).readUInt16LE(28);
 const moves=new Map();
 for(const step of q.commands){
  const f=unpack(step.after),k=f.readUInt16LE(28);
  if(k<=count(path[0])||k>count(path.at(-1)))continue;
  check(!moves.has(k),'Duplicate '+route+' step '+k);
  moves.set(k,f);
 }
 const c=stateCpu(data);c.banks=[58,59,62,63];
 let encounters=0;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],from=count(a),to=count(b);
  const before=unpack(a.state??a.party),after=unpack(b.state??b.party);
  check(before.length===1024&&after.length===1024&&from<=to,route+' save records');
  check(after[11]===guest(b.frames),route+' guest continuity '+b.label);
  // BB49/811C and the field item/spell audits own these mutations.
  if(a.label==='random'){
   check(b.label==='return'&&from===to&&b.cycles===a.cycles+1,route+' route encounter return');
   encounters++;continue;
  }
  if(a.label.startsWith('stone-')||a.label.startsWith('herb-')||a.label.startsWith('medicine-')||a.label.startsWith('cure-before-')){
   check(from===to&&b.label===a.label.replace('stone-','clear-').replace('herb-','clean-').replace('medicine-','treated-').replace('before-','after-'),route+' recovery order');
   continue;
  }
  c.m.set(before,0x6000);
  for(let k=from+1;k<=to;k++){
   const f=moves.get(k);check(f,'Missing '+route+' step '+k);
   if(f[24]!==255){
    // E55B runs poison first, then A09B on a lava tile. Both debit
    // HP on the final pixel, even if BDB9 also requested a battle.
    c.m[0x34]=f[5];c.call(0xa0b1);
    if(f[24]>=107&&f[24]<=110&&(f[8]&8)&&!f[9])c.call(0xa09b);
   }
  }
  // A random battle snapshot is taken after AA16 rebuilds the derived
  // values. In particular the first battle after growth can change them.
  if(b.label==='random')for(let j=0;j<256;j+=64){
   const member=c.m.subarray(0x6100+j,0x6140+j),gear=c.m.subarray(0x6200+j,0x6240+j);
   const current=sourceEquipmentStats(data,Buffer.concat([member,gear,Buffer.alloc(64)]));
   member.set(current.subarray(0,64));
   gear.set(current.subarray(64,128));
  }
  check(after.subarray(27,31).equals(before.subarray(27,31))&&after.subarray(192).equals(c.m.subarray(0x60c0,0x6400)),
   route+' party, inventory, capacity and gil '+a.label+' to '+b.label+' at '+to+' offsets '+[...after].flatMap((x,j)=>j>=192&&x!==c.m[0x6000+j]?[j]:[]));
 }
 const final=unpack(path.at(-1).state);
 return {steps:count(path.at(-1))-count(path[0]),encounters,levels:levels(final),gil:final.readUIntLE(28,3)};
}

// Walk's command log skips the scripted capture (55 -> 135) and the
// Mini passage (135 -> 136). Each starts a fresh room at the ROM spawn.
// For ordinary doors, replay 918A/E2AF at the exact cell and retain
// E2A1's parent coordinates for E2BC, even on a shared layout.
function heinPassages(data,g,q){
 const visits=[],stack=[];
 for(const step of q.commands){
  const before=unpack(step.before),map=before[24];
  if(map!==visits.at(-1)?.map)visits.push({map,before});
  visits.at(-1).after=unpack(step.after);
 }
 const path=visits.map(v=>v.map);
 check(path.join()==='255,85,86,91,86,87,86,85,255,135,136,137,141,138,140,142,143,139','Vault and castle floor order');
 const xy=f=>[(f[0]+7)&63,(f[1]+7)&63];
 let arrival;
 for(const [i,{map,before,after}]of visits.entries()){
  if(map===255){check(!stack.length,'Dwarf return stack');continue;}
  const props=g.properties[map],spawn=arrival??[props[0]&31,props[1]&31];
  check(xy(before).join()===spawn.join(),'Room landing '+map);
  arrival=null;
  if(map===135||map===139)continue;
  const [x,y]=xy(after),cell=x+32*y,tiles=g.layout[g.selection[map][0]],col=g.collision[props[0]>>5];
  const tile=tiles[cell],code=col[tile*2+1],next=path[i+1];
  check((col[tile*2]&128)&&after[9]===code,'Stair cell '+map);
  if(!code){
   const parent=stack.pop();
   check(after[10]===64&&next===(parent?.map??255),'E2BC return '+map);
   arrival=parent?.xy;
  }else{
   const cpu=stateCpu(data),m=cpu.m;
   cpu.banks=[58,59,62,63];m.set(tiles,0x7400);m.set(props,0x780);
   m.fill(255,0x6040,0x6080);m[0x78]=0;cpu.call(0x918a);
   m[0x45]=m[0x500+m[0x7400+cell]];segment(cpu,0xe2af,0xe2b9);
   check(after[10]===128&&m[0x48]===next,'E2AF destination '+map);
   stack.push({map,xy:[x,y]});
  }
 }
 return path;
}

// D219 holds $20 during FE and then repeats the previous instruction.
// Replay the ROM's player runs through E39E. Scripted steps never use
// the ordinary encounter stream, and a blocked step still consumes FE.
export function amurScriptWalk(data,g,event,map,x,y,snap){
 const ops=decodeEvent(data,data.readUInt16LE(0x58610+2*event)).commands;
 const house=event===153&&map===4;
 const begin=event===153&&!house?ops.findIndex(t=>t.op===0xfd)+1:0;
 const end=house?0xfd:event===81?0xf7:event===82?0xfa:0xff;
 const stop=ops.findIndex(t=>t.op===end);
 check(stop>begin&&(event!==153||house||begin>0),'Amur movement boundaries '+event);
 const c=stateCpu(data),m=c.m,run=stateCpu(data),r=run.m;
 r[0x6c]=event;r[0x78]=3;
 c.banks=[58,59,62,63];m[0x78]=3;m[0x48]=map;m[0x6c]=event;
 m.set(g.layout[g.selection[256+map][0]],0x7400);m.set(g.properties[256+map],0x780);c.call(0x918a);
 if(snap){
  const a=unpack(snap.part1),b=unpack(snap.part2),field=unpack(snap.field);
  check(a.length===192&&b.length===192&&field[24]===map,'E3F1 NPC reservations '+event);
  m.set(a,0x7000);m.set(b,0x7100);m[0xa5]=field[6];
 }
 let steps=0,blocked=0;
 for(let i=begin;i<stop;i++){
  // B8A6 opens the two inn partitions before the first walk.
  if(event===175&&[214,215].includes(ops[i].op)){
   const tile=91+ops[i].op-214,k=m.subarray(0x7400,0x7800).indexOf(tile);
   check(k>=0,'Amur inn passage '+tile);
   m[0x7400+k]=tile+2;
  }
  if(ops[i].op<192||ops[i].op>195)continue;
  const next=ops[i+(ops[i+1].op===254?2:1)].offset-0x50010;
  const pc=ops[i].offset-0x50010;
  r[0x72]=pc;r[0x73]=pc>>8;
  for(let j=0;j<256;j++){
   run.banks=[60,61,62,63];r[0x76]=0;run.call(0xd219);
   const d=r[0x20];
   check([1,2,4,8].includes(d),'D219 player direction '+event);
   m[0x84]=x+(d===1)-(d===2);m[0x85]=y+(d===4)-(d===8);m[0x33]=m[0x20]=d;
   c.banks=[58,59,62,63];c.call(0xe3f1);
   if(!(c.p&1))c.call(0xe39e);
   if(c.p&1)blocked++;
   else{x=m[0x84];y=m[0x85];steps++;}
   if(r[0x72]+256*r[0x73]===next&&!r[0x17])break;
   check(j<255,'D219 FE completion '+event);
  }
 }
 if(event===175&&(map===16||map===20||map===46))check(m[0xab]===64&&steps===20&&x===7&&y===11,'E2BC inn return '+map);
 if(event===175&&map===5){
  check(m[0xab]===128,'D219 inn threshold');
  segment(c,0xe2af,0xe2b9);
  check(m[0x48]===79,'E2AF inn return to Amur');
 }
 return {x,y,steps,blocked,command:ops[stop]};
}

function saroniaRoute(q){
 return q.storyShots.some(s=>s.label==='saronia-air');
}
function goldorRoute(q){
 return q.storyShots.some(s=>s.label==='manor-road');
}
function amurRoute(q){
 return q.storyShots.some(s=>s.label==='town-start');
}
function krakenRoute(q){
 return q.storyShots.some(s=>s.label==='water-intro-0');
}
function surfaceRoute(q){
 return saroniaRoute(q)||goldorRoute(q)||amurRoute(q)||krakenRoute(q)||q.storyShots.some(s=>s.label==='flood')&&q.storyShots.some(s=>s.label==='wreck-air');
}
// The flooded surface shares the high map/formation page with world 3.
// BCD1 selects a single group ($9D42) on flooded land and uses
// sectors on the restored map. Boarding transitions cost a step.
function surfaceRolls(data,q,g){
 const field=label=>unpack(scene(q,label).field);
 const saronia=saroniaRoute(q),kraken=krakenRoute(q),amur=amurRoute(q),goldor=goldorRoute(q),start=scene(q,kraken||amur||goldor||saronia?'resumed':'flood');
 let state=unpack(start.state);
 const [worldPage,ride,cx,cy]=fieldPosition(start);
 let page=worldPage;
 if(saronia)check(page===3&&ride===4&&cx===162&&cy===177&&state[40]&2&&!(state[32]&32),
  'Resume aboard the free Enterprise');
 else if(goldor)check(page===3&&!ride&&cx===164&&cy===176&&state[37]&4&&state[32]&32&&!(state[40]&2),
  'Goldor road with the shoes and chained Enterprise');
 else if(amur)check(page===3&&!ride&&cx===164&&cy===176&&!state[11]&&!(state[40]&132)&&!(state[37]&4),
  'Amur before the sewer rescue and floating shoes');
 else if(kraken)check(page===2&&!ride&&cx===194&&cy===147&&state[11]===5&&(state[41]&192)===128,
  'Resume beside the Water Temple with Aria, shard and closed seal');
 else check(page===2&&ride===4&&cx===25&&cy===215,'Flooded world at 32,222');
 state[8]=page;
 let w=worldRegion(data,state);
 const cpu=stateCpu(data),m=cpu.m;
 cpu.banks=[46,61,62,63];m.set(state,0x6000);m[0x78]=page;
 const rooms=[],parents=[],encounters=[],indoor={},gates=[],landings=[];
 const cures=q.storyShots.filter(s=>s.label.startsWith('cure-before-'));
 const sameRoll=(a,b)=>[14,15,76,77].every(k=>a[k]===b[k]);
 const count=f=>f.readUInt16LE(28),xy=f=>[(f[0]+7)&63,(f[1]+7)&63];
 let healed=0;
 let x=cx+7,y=cy+7,vehicle=ride,flight=0,foot=0,sea=0,board=0,seal=0;
 let expected=255,arrival,previous=unpack(start.field);
 let rescue=false,repeat=0,marsh=0,canoe=0,passage;
 function sanctum(){
  const final=field('sanctum');
  check(expected===218&&final[23]===2&&final[24]===expected&&arrival&&
   ((final[0]+7)&63)===arrival[0]&&((final[1]+7)&63)===arrival[1],'E2AF sanctum arrival');
 }
 for(const [i,step] of q.commands.entries()){
  const a=unpack(step.before),b=unpack(step.after),map=a[24],world=map===255;
  const id=256+map,d=b[4],dx=(d===1)-(d===2),dy=(d===4)-(d===8);
  const where=[i+1,map].join('/');
  if(saronia){
   if(world&&vehicle===3&&a[79]===4){
    check(state[32]&16&&!(state[32]&32),'C2D0 flight permission');
    vehicle=4;
   }
   if(expected===255&&map===48){
    const crash=field('saronia-crash'),arrivalField=field('saronia-arrival');
    check(vehicle===4&&previous[9]===145&&sameRoll(previous,crash)&&sameRoll(crash,arrivalField)&&
     count(previous)===count(crash)&&count(arrivalField)===count(crash)+7,'C911 artillery event without rolls');
    rooms.push(73);expected=48;vehicle=0;arrival=xy(arrivalField);previous=arrivalField;
   }
   if((expected===16&&map===13)||(expected===20&&map===17)){
    const town=expected===16?'duster':'replito',desk=scene(q,town+'-inn-desk'),rest=field(town+'-rested');
    const walk=amurScriptWalk(data,g,175,expected,...xy(previous),desk),door=parents.pop();
    check(door?.map===map&&count(previous)===count(unpack(desk.field))&&sameRoll(previous,rest)&&
     count(rest)===count(previous)+walk.steps&&rest[24]===map&&xy(rest).join()===door.xy.join(),'Inn movement '+town);
    arrival=door.xy;expected=map;previous=rest;
   }
  }
  if(amur||saronia){
   if(expected===5&&map===79){
    const counter=rescue?'rescue-desk':'amur-inn-desk',desk=field(counter);
    const rest=field(rescue?'rescue-rested':'amur-rested');
    const walk=amurScriptWalk(data,g,175,5,...xy(desk),scene(q,counter));
    check(sameRoll(previous,desk)&&sameRoll(desk,rest)&&count(previous)===count(desk)&&
     count(rest)===count(desk)+walk.steps&&rest[24]===map,'D219 inn walk before resuming');
    const spawn=g.properties[256+map];
    parents.push({map:5,xy:[walk.x,walk.y]});
    arrival=[spawn[0]&31,spawn[1]&31];expected=map;previous=rest;
   }
   if(expected===4&&map===79){
    // FD pops the house door before the second part of event 153.
    const door=parents.pop(),open=field('amur-open');
    check(door?.map===map&&sameRoll(previous,field('amur-gate-text-0')),'Jill house return');
    const exit=amurScriptWalk(data,g,153,4,...xy(previous),scene(q,'amur-gate-text-0'));
    const walk=amurScriptWalk(data,g,153,map,...door.xy);
    check(sameRoll(previous,open)&&count(open)===count(previous)+exit.steps+walk.steps&&
     xy(open).join()===[walk.x,walk.y].join()&&(unpack(scene(q,'amur-open').state)[40]&4),
     'FD and D219 open the sewer');
    expected=map;arrival=xy(open);previous=open;
   }
   if(map===86&&!rescue&&count(previous)===count(field('rescue'))){
    const room=sewerRescue(data),e=q.entries[encounters.length];
    const battle=field('mini-encounter-'+encounters.length),end=field('rescued');
    const intro=field('rescue-intro-0'),walk=amurScriptWalk(data,g,room.event,map,...xy(previous),scene(q,'rescue'));
    check(sameRoll(previous,field('rescue'))&&sameRoll(previous,intro)&&intro[9]===240&&
     walk.command.offset===room.offset&&e?.formation===room.formation&&battle[77]===room.operand&&
     battle[10]===32&&[14,15,76].every(k=>battle[k]===previous[k])&&
     count(battle)===count(previous)+walk.steps&&xy(battle).join()===[walk.x,walk.y].join(),
     'Sewer rescue F7 without a BD4D roll');
    check(sameRoll(battle,field('rescue-end-text-0'))&&sameRoll(battle,end)&&count(battle)===count(end)&&
     (unpack(scene(q,'rescued').state)[40]&128),'Sewer rescue return and switch');
    encounters.push([map,room.formation]);rescue=true;previous=battle;arrival=xy(end);
   }
   if(expected===90&&map===0){
    // The first input in this room starts a script, so there is no ordinary walk on map 90.
    rooms.push(expected);
    const before=field('delilah'),after=field('shod'),site=g.properties[256+90];
    const walk=amurScriptWalk(data,g,82,90,site[0]&31,site[1]&31,scene(q,'delilah'));
    check(walk.command.operand===map&&before[24]===90&&sameRoll(previous,before)&&count(previous)===count(before)&&
     arrival&&arrival.join()===xy(before).join()&&
     sameRoll(before,field('shoes-text-0'))&&sameRoll(before,after)&&
     count(after)===count(before)+walk.steps&&(unpack(scene(q,'shod').state)[37]&4),
     'FA 00 returns to Amur without a roll');
    const spawn=g.properties[256+map];
    parents.push({map:90,xy:[walk.x,walk.y]});
    arrival=[spawn[0]&31,spawn[1]&31];expected=map;previous=after;
   }
  }
  if(goldor&&map===98&&count(previous)===count(field('approach'))){
   // F7 takes the high-page battle directly. The escape item then
   // discards the parent stack and returns to the manor gate.
   const room=goldorRoom(data),e=q.entries[encounters.length];
   const battle=field('mini-encounter-'+encounters.length);
   check(previous[24]===room.map&&sameRoll(previous,field('approach'))&&sameRoll(previous,field('goldor-intro-0'))&&
    e?.formation===room.formation&&battle[10]===32&&battle[77]===room.operand&&
    [14,15,76].every(k=>battle[k]===previous[k])&&count(battle)===count(previous),'Goldor event without a BD4D roll');
   check(['goldor-end-text-0','defeated'].every(l=>sameRoll(battle,field(l))&&count(battle)===count(field(l))),
    'C7 before walking to the key');
   encounters.push([room.map,e.formation]);previous=battle;
  }
  if(goldor&&world&&expected===98){
   const exit=field('manor-exit');
   check(['before-key','free','manor-exit'].every(l=>sameRoll(previous,field(l))&&count(previous)===count(field(l)))&&
    fieldPosition(scene(q,'manor-exit')).join()===[page,0,x-7,y-7].join(),'Return to Goldor gate');
   state=unpack(scene(q,'manor-exit').state);m.set(state,0x6000);
   expected=255;parents.length=0;previous=exit;
  }
  if(kraken&&map===218&&rooms.at(-1)!==map)sanctum();
  if(kraken&&page===2&&map===79){
   // 3B/B70F supplies F7's operand directly. Three scripted steps
   // before the fight and eleven at the inn consume no encounter rolls.
   const room=krakenRoom(data),e=q.entries[encounters.length];
   const battle=field('mini-encounter-'+encounters.length),inn=field('inn'),town=field('returned');
   check(expected===room.map&&previous[24]===room.map&&sameRoll(previous,field('altar'))&&
    sameRoll(previous,field('water-intro-0'))&&e?.formation===room.formation&&
    battle[77]===room.operand&&battle[10]===32&&[14,15,76].every(k=>battle[k]===previous[k])&&
    battle.readUInt16LE(28)===previous.readUInt16LE(28)+3,'Kraken encounter without a BD4D roll');
   check(['water-end-text-0','surface','inn','amur','returned'].every(l=>sameRoll(battle,field(l)))&&
    inn.readUInt16LE(28)===battle.readUInt16LE(28)&&town.readUInt16LE(28)===battle.readUInt16LE(28)+11,
    'Encounter cursors across restoration');
   encounters.push([room.map,room.formation]);
   // B750 (F9 18) discards the dungeon stack. FB 1D lands in
   // the inn, not the normal town entrance, on the restored page.
   const after=scene(q,'surface'),position=fieldPosition(after);
   state=unpack(after.state);page=position[0];state[8]=page;
   w=worldRegion(data,state);m.set(state,0x6000);m[0x78]=page;
   x=w.exits[24];y=w.exits[64+24];expected=w.gates[29];
   check(page===3&&!position[1]&&position[2]+7===x&&position[3]+7===y&&expected===80&&inn[24]===expected,
    'F9/FB restoration and inn gate');
   rooms.push(expected);
   // FE holds $20 for one additional step. The final C2 reaches the
   // inn door before D4 and D5, while event 79 still owns the pad.
   parents.length=0;previous=town;expected=79;
   const spawn=g.properties[256+expected];
   arrival=[spawn[0]&31,spawn[1]&31];
   check(town[24]===expected&&((town[0]+7)&63)===arrival[0]&&((town[1]+7)&63)===arrival[1],
    'E2AF Amur arrival before field controls resume');
  }
  if(rooms.at(-1)!==map)rooms.push(map);
  if(world&&vehicle===4&&a[79]===3){
   if(saronia){
    const town=flight===0?'amur':board===1?'duster':'replito';
    const ship=unpack(scene(q,town+'-ship').state);
    check(ship[0]===1&&ship[1]===x&&ship[2]===y&&ship[3]===page&&
     !(w.collision[2*w.cells[y*256+x]]&w.travel[4][2]),'C7A5 landing '+town);
   }else{
   const ship=unpack(scene(q,'wreck-sea').state);
   check(x===171&&y===64&&ship[0]===1&&ship[1]===x&&ship[2]===y&&ship[3]===2&&
    field('wreck-air')[79]===4&&field('wreck-sea')[79]===3,'C2B7 Enterprise landing');
   }
   vehicle=3;
  }
  check(map===expected&&a[23]===page&&a[79]===vehicle&&(dx||dy)&&
   a[25]===(world?w.travel[vehicle][5]:data[0x73e10+id])&&
   ((b.readUInt16LE(28)-a.readUInt16LE(28))&65535)===1,'Movement and encounter rate '+where);
  // auditFieldCasts replays each Cure. Chain its $F5/$F6 endpoints
  // to both walks so a battle cannot silently reset the next roll.
  // Amur also allows healing on a later floor without another fight.
  // Match the stationary cast to the exact walk boundary, even after F7.
  if(amur||goldor||previous[10]===32){
   while(cures[healed]?.label.startsWith('cure-before-'+encounters.length+'-')){
    if((amur||goldor)&&count(unpack(cures[healed].field))!==count(a))break;
    const cast=cures[healed++],after=field(cast.label.replace('before','after'));
    check((!(amur||goldor)||count(after)===count(a))&&sameRoll(previous,unpack(cast.field))&&after[76]===previous[76]&&after[77]===previous[77],
     'Cure and encounter cursors '+cast.label);
    previous=after;
   }
  }
  check(sameRoll(previous,a)&&(!(amur||goldor||saronia)||count(previous)===count(a)),'Encounter cursor between steps '+where);
  if(amur&&world&&rooms.length>1&&x===171&&y===183){
   check(['save-before','saved','save-closed'].every(l=>sameRoll(a,field(l))&&count(a)===count(field(l))),
    'Saving does not advance BC68');
  }
  previous=b;
  const px=(a[0]+7)&63,py=(a[1]+7)&63;
  if(arrival){
   check(px===arrival[0]&&py===arrival[1],'Room arrival '+where);
   arrival=null;
  }
  m[0x27]=x-7;m[0x28]=y-7;
  if(world){x=(x+dx)&255;y=(y+dy)&255;}
  else check(b[11]===px+dx&&b[12]===py+dy,'Dungeon target '+where);
  const props=world?null:g.properties[id],layout=world?w.cells:g.layout[g.selection[id][0]];
  if(saronia&&map===25&&count(a)===count(field('replito-passage'))){
   const wall=stateCpu(data),tiles=wall.m.subarray(0x7400,0x7800);
   wall.banks=[58,59,62,63];tiles.set(layout);
   for(const {op} of decodeEvent(data,data.readUInt16LE(0x58610+2*113)).commands){
    if(op!==214&&op!==215)continue;
    wall.a=91+op-214;segment(wall,0xb8a6,tiles.includes(wall.a)?0xb8c9:0xb8c3);
   }
   check(tiles[4*32+6]===94,'B8A6 hidden room passage');
   passage=tiles;
  }
  if(map!==25)passage=null;
  const tile=(passage??layout)[world?y*256+x:b[12]*32+b[11]];
  const col=world?w.collision:g.collision[props[0]>>5],flags=col[tile*2],code=col[tile*2+1];
  let trigger=0,roll=false,property=code;
  if(saronia&&world&&(code===145||code===146)){
   // C4FC reads the 16-row world cache before C911 selects the
   // event. FB at the foot gate publishes its operand as the exit.
   const gate=code===146,c=stateCpu(data),ram=c.m,ev=gate?38:37;
   ram.set(unpack(scene(q,gate?'save-closed':'saronia-near').state),0x6000);
   ram[0x78]=page;ram[0x27]=m[0x27];ram[0x28]=m[0x28];
   ram[0x42]=ram[0x46]=vehicle;ram[0x33]=c.a=d;ram.set(w.collision,0x400);
   ram.set(w.cells.subarray(256*m[0x28],256*(m[0x28]+16)),0x7000);
   c.call(0xc4fc);
   const pc=ram[0x72]+256*ram[0x73];
   check(ram[0x45]===code&&ram[0x6c]===1&&pc===data.readUInt16LE(0x58610+2*ev),'C911 event '+ev);
   if(gate){
    const first=decodeEvent(data,pc).commands[0];
    check(first.op===251,'Saronia foot gate FB');
    property=first.operand;
   }
  }
  if(world&&(flags&w.travel[vehicle][0])){
   if((amur||goldor&&x===171)&&!vehicle){
    check((state[46]&1)&&!(flags&w.travel[2][0])&&x===171&&y===(goldor&&rooms.length>1?188:186),'Canoe access '+where);
    board++;vehicle=2;
   }else if(vehicle===3||vehicle===2){
    check(!(flags&w.travel[0][0]),'Walkable landing '+where);
    landings.push([x,y]);vehicle=0;
   }else{
    const ship=unpack(scene(q,saronia?['amur-out','duster-out','replito-out'][board]:goldor?'manor-exit':'outside').state);
    check(!vehicle&&!(flags&w.travel[3][0])&&ship[0]===1&&ship[1]===x&&ship[2]===y&&ship[3]===page,
     'Board at the parked Enterprise '+where);
    board++;vehicle=3;
   }
  }else if(vehicle===4)flight++;
  else if(flags&128){
   if(world&&(amur||goldor)&&code===143){
    check((unpack(scene(q,goldor?'resumed':'save-closed').state)[37]&4)&&x===185&&y===212&&
     fieldPosition(scene(q,'swamp')).join()===[page,0,x-7,y-7].join(),'Switch 42 marsh crossing');
    marsh++;
   }else if(world){
    trigger=128;expected=w.gates[property];gates.push([x,y,property]);
   }else if(!code){
    const parent=parents.pop();
    trigger=64;expected=parent?.map??255;arrival=parent?.xy;
   }else if((code>>4)===1){
    const exit=props[11]&63;
    check(page===3&&(map===79&&exit===24||saronia&&map===48),'Surface exit '+where);
    x=w.exits[exit];y=w.exits[64+exit];trigger=192;expected=255;parents.length=0;
    check(fieldPosition(scene(q,map===48?'saronia-out':'amur-out')).join()===[page,0,x-7,y-7].join(),'Surface gate position');
   }else if(amur&&code===240){
    check(rescue&&map===86&&b[11]===10&&b[12]===3,'Spent sewer trigger '+where);
    repeat++;
   }else if(code===240){
    check(map===67&&b[11]===22&&b[12]===28&&(unpack(scene(q,'open').state)[41]&64),
     'Opened Water Cave seal '+where);
    seal++;
   }else{
    const door=stateCpu(data),dm=door.m;
    door.banks=[58,59,62,63];dm[0x78]=page;dm.set(state,0x6000);
    dm.set(layout,0x7400);dm.set(props,0x780);door.call(0x918a);
    // 918A expands the metatile to the actual stair selector.
    dm[0x45]=dm[0x500+dm[0x7400+b[12]*32+b[11]]];segment(door,0xe2af,0xe2b9);
    trigger=128;expected=dm[0x48];parents.push({map,xy:[b[11],b[12]]});
   }
   if(trigger===128){
    const spawn=g.properties[256+expected];
    check(spawn,'Surface destination '+expected+' for '+code+' at '+where);
    arrival=[spawn[0]&31,spawn[1]&31];
   }
  }else{
   if(!world){
    m[0xa5]=a[6];cpu.a=m[0x44]=flags;cpu.call(0xe3b4);
    check(!(cpu.p&1)&&m[0xa5]===b[6],'E3B4 '+where);
   }
   roll=!!(flags&64);
  }
  check(b[9]===property&&b[79]===vehicle&&step.speed===(world&&a[79]===vehicle?w.travel[vehicle][1]:1),
   'Tile property, vehicle and speed '+where);
  m[0x6c]=m[0xab]=0;m[0x42]=vehicle;m[0x48]=map;m[0x44]=flags;m[0xf8]=a[25];
  m[0xf5]=a[14];m[0xf6]=a[15];m[0xf7]=a[76];m[0x6a]=a[77];
  if(roll){
   if(!world)indoor[map]=(indoor[map]??0)+1;
   else if(vehicle===3)sea++;
   else if(vehicle===2)canoe++;
   else foot++;
   // BC68 bypasses $F5/$F6 on the flooded sea. BDB9 still consumes
   // the roll inside the wreck and temple despite their zero rates.
   cpu.call(world?0xbc68:0xbdb9);
   trigger=world?(m[0xf7]===a[76]?0:32):m[0xab];
  }
  check(b[10]===trigger&&b[14]===m[0xf5]&&b[15]===m[0xf6]&&b[76]===m[0xf7],
   'Surface BC68/BDB9 trigger and cursors '+where);
  check(b[77]===m[0x6a],'Surface BD4D '+where+' expected '+m[0x6a]+' got '+b[77]);
  if(trigger===32){
   const e=q.entries[encounters.length],formation=256+m[0x6a];
   check(e?.formation===formation&&e.terrain===(world?code:data[0x73c10+id]),'Surface formation '+where);
   const source=encounterEntryOriginal(data,formation,e.seed,unpack(e.party),vehicle);
   check(e.type===source.type&&unpack(e.counts).equals(Buffer.from(source.counts))&&
    unpack(e.monsters).subarray(8).equals(Buffer.from(source.ids)),'Surface A02A '+where);
   encounters.push([map,formation]);
  }
 }
 if(saronia){
  check(rooms.join()==='255,0,5,79,7,79,5,79,255,13,14,13,15,13,16,13,255,17,25,17,21,17,20,17,255,73,48,255'&&
   // The southern approach (82,75) lacks bit 6 and consumes no roll.
   flight===387&&board===3&&foot===21&&!sea&&!vehicle&&expected===48&&
   gates.join()==='171,182,17,114,120,18,37,37,19,82,74,27'&&
   landings.join()==='170,184,115,120,37,29'&&sameRoll(previous,field('saronia-back')),
   'Saronia flight, gates and reentry '+JSON.stringify({rooms,flight,board,foot,sea,vehicle,expected,gates,landings}));
 }else if(goldor){
  check(rooms.join()==='255,91,96,91,93,99,97,98,255'&&gates.join()==='184,207,8'&&
   x===169&&y===184&&vehicle===3&&foot&&!flight&&!sea&&marsh===2&&board===3&&canoe===4&&landings.join()==='171,189,171,185'&&
   fieldPosition(scene(q,'save-before')).join()==='3,4,162,177'&&
   ['ship','air','save-before','saved','save-closed'].every(l=>sameRoll(previous,field(l))),
   'Goldor, marsh return and Enterprise takeoff');
 }else if(amur){
  const final=field('goldor');
  check(expected===91&&arrival&&final[24]===expected&&((final[0]+7)&63)===arrival[0]&&
   ((final[1]+7)&63)===arrival[1]&&sameRoll(previous,final),'Mansion gate and encounter cursors');
  rooms.push(expected);
  check(rooms.join()==='255,0,5,79,7,79,5,79,3,79,2,79,4,79,84,85,86,89,90,0,5,79,7,79,5,79,255,91'&&
   gates.join()==='171,182,17,184,207,8'&&rescue&&repeat===2&&marsh===1&&
   board===1&&landings.join()==='171,189'&&foot&&canoe===2&&!flight&&!sea,'Sewers, canoe and marsh');
 }else if(kraken){
  check(rooms.join()==='255,67,81,82,69,70,71,218,80,79,255'&&gates.join()==='205,148,10'&&
   !landings.length&&!board&&!flight&&!sea&&seal===1&&indoor[218]===5&&
   x===171&&y===183&&fieldPosition(scene(q,'save-before')).join()==='3,0,164,176'&&
   sameRoll(previous,field('save-before')),'Kraken, Amur and the restored world');
 }else{
  sanctum();rooms.push(expected);
  check(rooms.join()==='255,63,64,65,64,63,255,66,163,66,255,67,81,82,69,70,71,218'&&
   gates.join()==='170,65,16,201,153,23,205,148,10'&&landings.join()==='170,64,201,160'&&
   board===1&&flight&&foot&&sea&&seal===1,'Wreck, temple and Water Cave route');
 }
 check(healed===cures.length&&encounters.length===q.entries.length&&
  (saronia?Object.keys(indoor).length===0:(goldor?[91,96,97]:amur?[84,85,86,89]:[67,81,82,69,70,71]).every(k=>indoor[k])),'All surface encounters and indoor tables');
 return {steps:q.commands.length,flight,foot,sea,board,landings,gates,rooms,indoor,encounters,...(amur||goldor?{canoe,marsh,repeat}:{})};
}

// Replay ordinary steps at Ur, in the cave and from Sasune through Kazus to Canaan.
// The world stream re-centres its grid while walking. Track the global
// coordinates from each landing, not from the local tile indices.
export function auditCampaignRolls(data,q){
 const {groups:g}=makeMapAssets(data,{verify:false});
 if(surfaceRoute(q))return surfaceRolls(data,q,g);
 const c=stateCpu(data),m=c.m;
 const start=q.storyShots.find(s=>s.label==='castle-fighters');
 const back=q.storyShots.find(s=>s.label==='sasune-free');
 const owen=q.storyShots.some(s=>s.label==='tower-sea');
 const dwarf=q.storyShots.some(s=>s.label==='lake');
 const fire=q.storyShots.some(s=>s.label==='fire-ship');
 const castle=q.storyShots.some(s=>s.label==='capture-done');
 const argus=q.storyShots.some(s=>s.label==='argus');
 const voyage=argus||castle||fire||dwarf||q.storyShots.some(s=>s.label==='offshore');
 const coastal=q.storyShots.some(s=>s.label==='training-return');
 const drill=q.storyShots.some(s=>s.label==='ashore-0');
 const training=drill||q.storyShots.some(s=>s.label==='train-grass');
 const rests=q.storyShots.filter(s=>s.label.startsWith('sail-'));
 const valley=!back&&!start&&(coastal||training||voyage)?scene(q,'resumed'):null;
 // A second visit to the north gate (12) enters 161. Its south
 // staircase and the inn lead back to 52, without a world warp.
 const sequence=valley?[
  ...(training?[...(drill?[]:[[11,82,85,'north']]),...rests.map(s=>[12,83,80,s.label])]:[]),
  ...(coastal?[[12,83,80,'north'],[8,73,72,'coast'],[12,83,80,'port'],[134,79,76]]:[]),
  ...(argus?[[10,53,53,'coast',78],[20,86,66,'port',31]]:castle?[[13,38,30,'embark',85],[21,61,82]]:fire?[[13,38,30,'embark',85],[16,37,23]]:dwarf?[[13,38,30,'outside',85]]:owen?[[134,79,76],[12,83,80,'supply-exit'],[134,79,76],[25,31,48,'exit',67],[9,63,32]]:voyage?[[21,61,82,'tokkul-exit',55],[23,15,94,'village-exit',60]]:[])
 ]:[];
 const land=start||back||valley;
 const w=land&&worldRegion(data,unpack(land.state));
 const smith=q.storyShots.find(s=>s.label==='kazus-upgraded');
 const west=smith?{walkRolls:0,flight:0,contacts:0,entries:0}:null;
 let beyond=false,kazus=false;
 const mountain=q.storyShots.some(s=>s.label==='desch')?
  {approach:0,climb:0,events:[]}:null;
 const shrine=coastal||voyage?{97:0,99:0,100:0,board:0,sea:0}:null;
 const encounters=[],entries=q.entries.filter(e=>castle?e.formation!==83:fire?e.formation!==82:
  e.formation!==78&&(!mountain||e.formation!==85)&&(!shrine||e.formation!==79)&&(!owen||e.formation!==80)&&(!dwarf||e.formation!==81));
 const south=valley||q.storyShots.some(s=>s.label==='desch-start')?{rolls:0,gates:[]}:null;
 const passage=south&&q.storyShots.some(s=>s.label==='arc-exit')?{123:0,183:0}:null;
 let outside=false,grove=false;
 let ur=false,grass=0,cave=0,steps=0,foot=0,canoe=0,flight=0,changes=0;
 let previous=0,cleared=!start&&!!back,home=false,x,y;
 if(valley){
  const f=unpack(valley.field);
  x=valley.origin[0]+f[0]+7;y=valley.origin[1]+f[1]+7;
  if(argus)check(x===41&&y===66&&f[24]===255&&!f[79],'Resume after Hein');
  else if(castle)check(x===37&&y===23&&f[24]===255&&!f[79],'Resume after the Fire Crystal');
  else if(fire)check(x===38&&y===30&&f[24]===255&&!f[79],'Resume after the horn theft');
  else if(dwarf)check(x===63&&y===32&&f[24]===255&&!f[79],'Resume after Owen');
  else if(voyage)check((owen?x===63&&y===35:x===79&&y===75)&&f[24]===255&&f[79]===3,'Resume Enterprise');
  else check(x===(coastal||drill?81:86)&&y===(coastal||drill?80:92)&&f[24]===255&&!f[79],'Resume on foot');
  beyond=grove=true;
 }
 c.banks=[46,61,62,63];
 for(const step of q.commands){
  const a=unpack(step.before),b=unpack(step.after),map=a[24],world=map===255;
  if(!world){
   previous=map;ur=map===114;home=false;
   if(map===106)cleared=true;
  }
  if(world&&a[79])ur=false;
  if(world&&previous){
   home=cleared&&previous===186;
   // E28B puts the party on the same world gate when leaving
   // Canaan. The two extra steps re-enter it after Cid's departure.
   if(west&&previous===10){
    check(kazus&&!beyond&&scene(q,'smith-repeat-done').frames<smith.frames,'Leave Kazus after the upgrade');
    beyond=true;
    x=smith.origin[0]+a[0]+7;y=smith.origin[1]+a[1]+7;
    check(x===93&&y===59,'Kazus world exit');
   }else if(valley){
    const [,gx,gy,label,exit]=sequence[south.gates.length-1],landing=scene(q,label);
    check(previous===(exit??(label==='coast'?184:52)),'Return from '+label);
    x=(landing.origin[0]+a[0]+7)&255;y=(landing.origin[1]+a[1]+7)&255;
    check(exit?x===gx&&y===gy:label==='coast'?x===73&&y===72:x===83&&y===80,label+' landing');
   }else if(passage&&grove&&south.gates.length>=3){
    const stop={
     3:[43,'arc-exit',95,96],4:[185,'arc-clearing',92,81],5:[183,'valley',86,92],
     6:[52,'north',83,80],7:[184,'coast',73,72],8:[161,'port',83,80]
    }[south.gates.length];
    check(stop&&stop[0]===previous,'Unexpected return south of the mountain');
    const landing=scene(q,stop[1]);
    x=landing.origin[0]+a[0]+7;y=landing.origin[1]+a[1]+7;
    check(x===stop[2]&&y===stop[3],stop[1]+' world position');
   }else if(south&&(previous===94||previous===185)){
    const landing=scene(q,previous===94?'desch-start':'clearing');
    check(previous===(grove?185:94),'Desch landing then copse exit');
    grove=true;
    x=landing.origin[0]+a[0]+7;y=landing.origin[1]+a[1]+7;
    check(x===(previous===94?90:92)&&y===81,'South shore position');
   }else if(mountain&&beyond&&west.entries===2){
    const landing=scene(q,previous===31?'outside-town':'summit');
    check(previous===(outside?92:31),'World return from Canaan or Dragon Peak');
    outside=true;
    x=landing.origin[0]+a[0]+7;y=landing.origin[1]+a[1]+7;
    check(previous===31?x===86&&y===66:x===88&&y===67,'Mountain world position');
   }else if(beyond){
    check(previous===31&&west.entries===1&&x===86&&y===66,'E28B Canaan exit');
   }
   if(ur||home){
    const site=home?back:start;
    x=site.origin[0]+a[0]+7;y=site.origin[1]+a[1]+7;
   }
   previous=0;
  }
  const tunnel=passage&&(map===123||map===183);
  // BDB9 consumes the probability roll even in the zero-rate crystal room.
  const tower=castle&&map>=135&&map<=143||owen&&map>=124&&map<=134||dwarf&&map>=116&&map<=119||fire&&(map>=107&&map<=110||map===149);
  const temple=shrine&&[97,99,100].includes(map);
  if(world?!ur&&!home&&!beyond:!tower&&!temple&&!tunnel&&!(mountain&&map===92)&&(map<103||map>106)){
   check(b[10]!==32,'Unexpected encounter outside the route');continue;
  }
  const vehicle=world?a[79]:0;
  steps++;
  if(world){
   m[0x27]=x-7;m[0x28]=y-7;
   x+=b[4]===1?1:b[4]===2?-1:0;
   y+=b[4]===4?1:b[4]===8?-1:0;
  }else{x=(b[0]+7)&63;y=(b[1]+7)&63;}
  const tile=world?w.cells[y*256+x]:g.layout[g.selection[map][0]][y*32+x];
  const col=world?w.collision:g.collision[g.properties[map][0]>>5],flags=col[2*tile];
  const where=[steps,map,x,y].join('/');
  if(fire&&map>=107&&map<=110){
   // Independently validate the input to A09B. The replay of the
   // party above observes the live floor flags, not the ROM collision table.
   const lava=!!(flags&8)&&col[2*tile+1]===0;
   check(lava===(!!(b[8]&8)&&b[9]===0),'Lava collision '+where);
  }
  check(a[23]===0&&a[25]===(world?w.travel[vehicle][5]:data[0x73e10+map])&&
   ((b.readUInt16LE(28)-a.readUInt16LE(28))&65535)===1,'Campaign rate and step '+where);
  // Boarding and leaving the canoe consume a move, not a BC68 roll.
  const change=world&&(flags&w.travel[vehicle][0]);
  if(change&&grove&&shrine){
   if(vehicle===3){
    const [lx,ly]=argus?[[59,53],[84,66]][shrine.land??0]:castle?[[38,31],[61,81]][shrine.land??0]:fire?[37,24]:dwarf?[38,31]:owen?[[81,80],[55,35],[63,34]][shrine.land??0]:[61,81];
    check(voyage&&b[79]===0&&!(flags&w.travel[0][0])&&x===lx&&y===ly,'Disembark '+where);
    shrine.land=(shrine.land??0)+1;
   }else{
    const ship=unpack(scene(q,argus?['released','coast','port'][shrine.board]:castle?['fire-exit','embark'][shrine.board]:fire?'embark':dwarf?'released':owen?['supply-exit','exit'][shrine.board]:voyage?'shore':'port').state);
    check(!vehicle&&b[79]===3&&ship[0]===1&&ship[1]===x&&ship[2]===y&&!(flags&w.travel[3][0]),'Enterprise boarding '+where);
    shrine.board++;
   }
  }else if(change){
   check(home&&(vehicle===0||vehicle===2)&&b[79]===(vehicle^2)&&
    !(flags&w.travel[b[79]][0])&&(unpack(back.state)[46]&1),'Canoe transition '+where);
   changes++;
  }
  if(vehicle===5)flight++;
  if(argus&&vehicle===4){
   // C2B7 lifts the ship without taking a step. C6B9 skips pedestrian
   // gates in flight. C556 arms the boundary only at metatile 100.
   const edge=tile===100;
   check(!change&&b[79]===4&&b[10]===(edge?192:0)&&!a[25]&&
    (!edge||step===q.commands.at(-1)&&x===128&&y===66),'Enterprise flight '+where);
   flight++;
  }
  if(world&&b[10]===128){
   // FB may replace an event selector with a destination gate.
   // Validate that rewrite against 9319 below.
   const gate=grove?b[9]:col[2*tile+1];
   check((flags&128)&&gate<64&&!vehicle,'World gate '+where);
   if(grove){
    check(w.gates[gate]==={29:185,5:43,11:51,8:96,12:161,21:55,23:60,25:67,9:124,13:85,16:107,10:78,20:31}[gate],'South destination '+where);
   }else if(home){
    check(w.gates[gate]===10&&!kazus,'Return to Kazus');
    kazus=true;
   }else if(beyond){
    check(gate===20&&w.gates[gate]===31&&x===86&&y===66,'Canaan gate '+where);
    west.entries++;
   }
  }
  if(beyond&&world){
   if(grove&&vehicle<4&&(flags&128)){
    const gate=col[2*tile+1],n=south.gates.length;
    const expected=valley?sequence[n]:[[29,92,81],[132,95,96],[132,95,96],[29,92,81],[132,95,96],[11,82,85],[8,73,72],[12,83,80],[134,79,76]][n];
    check(expected&&vehicle===(gate===134?3:0)&&gate===expected[0]&&x===expected[1]&&y===expected[2],'South gate '+where);
    if(gate===134){
     const cpu=stateCpu(data),at=0x50010+data.readUInt16LE(0x58890+6*2);
     cpu.m.set(unpack(scene(q,owen?'resumed':'port').state),0x6000);
     cpu.m.set(data.subarray(at,at+64),0x7b00);
     cpu.call(0x9274);cpu.call(0x9319);
     check(!cpu.m[0x6c]&&b[9]===134&&!b[10],'C911 Nepto clear');
    }else if(gate!==132)check(b[10]===128&&b[9]===gate,'Direct world entry '+where);
    else{
     // 9274 publishes the common condition before 9319 selects event
     // 20. The denied step retains 84h. FB 05 replaces it on success.
     const cpu=stateCpu(data),at=0x50010+data.readUInt16LE(0x58890+(gate-128)*2);
     const before={1:'learned',2:'mini-return',4:'arc-clearing'}[n];
     cpu.m.set(unpack(scene(q,before).state),0x6000);
     cpu.m.set(data.subarray(at,at+64),0x7b00);
     cpu.call(0x9274);cpu.call(0x9319);
     const event=cpu.m[0x6c];
     check(event===(n===1?0:20)&&b[10]===(event?128:0)&&b[9]===(event?5:gate),'9319 Tozus '+where);
    }
    south.gates.push(b[9]);
   }else if(outside&&(flags&128)){
    const id=col[2*tile+1]-128;
    check(id===2+mountain.events.length&&x===88&&y===(id===2?69:66)&&!vehicle,'C911 Dragon gate '+where);
    const site=scene(q,id===2?'outside-town':'summit'),at=0x50010+data.readUInt16LE(0x58890+id*2);
    const cpu=stateCpu(data);
    cpu.m.set(unpack(site.state),0x6000);cpu.m.set(data.subarray(at,at+64),0x7b00);
    cpu.call(0x9274);cpu.call(0x9319);
    check(cpu.m[0x6c]===16+id,'Original flight selector '+where);
    mountain.events.push(cpu.m[0x6c]);
   }
   if(vehicle===5)west.flight++;
   if(x===82&&(y===54||y===55)){
    check(vehicle===(west.contacts?0:5)&&(flags&128)&&b[10]===0,'C911 boulder approach '+where);
    west.contacts++;
   }
  }
  if(change||vehicle===5||argus&&vehicle===4||(flags&192)!==64){
   check(a[14]===b[14]&&a[15]===b[15]&&a[76]===b[76]&&b[10]!==32,'No encounter roll '+where);continue;
  }
  m[0x78]=m[0x6c]=m[0xab]=0;m[0x42]=vehicle;m[0x48]=map;m[0x44]=flags;m[0xf8]=a[25];
  if(map===92)mountain.climb++;
  else if(tower)shrine[map]=(shrine[map]??0)+1;
  else if(temple)shrine[map]++;
  else if(tunnel)passage[map]++;
  else if(!world)cave++;
  else if(grove&&vehicle===3)shrine.sea++;
  else if(grove)south.rolls++;
  else if(outside)mountain.approach++;
  else if(ur)grass++;
  else if(vehicle===2)canoe++;
  else if(beyond)west.walkRolls++;
  else foot++;
  m[0xf5]=a[14];m[0xf6]=a[15];m[0xf7]=a[76];m[0x6a]=a[77];
  c.call(world?0xbc68:0xbdb9);
  const trigger=world?(m[0xf7]===a[76]?0:32):m[0xab];
  check(trigger===b[10]&&m[0xf5]===b[14]&&m[0xf6]===b[15]&&
   m[0xf7]===b[76]&&m[0x6a]===b[77],'BC68/BDB9 '+where);
  if(trigger===32){
   const e=entries[encounters.length];
   check(e,'Missing battle '+where);
   const source=encounterEntryOriginal(data,m[0x6a],e.seed,unpack(e.party),vehicle);
   check(e.formation===m[0x6a]&&e.terrain===(world?col[2*tile+1]:data[0x73c10+map])&&
    e.type===source.type&&unpack(e.counts).equals(Buffer.from(source.counts))&&
    unpack(e.monsters).subarray(8).equals(Buffer.from(source.ids)),'BD4D/A02A '+where);
   encounters.push([map,e.formation]);
  }
 }
 check(encounters.length===entries.length,'All regular formations');
 if(back)check(foot&&canoe&&changes===2&&flight&&kazus,'Canoe, airship and Kazus');
 if(west)check(west.flight&&west.contacts===2&&west.walkRolls&&west.entries===2,'Flight, blast and Canaan revisit');
 if(mountain)check(mountain.events.join()==='18,19'&&mountain.climb>0,'Enter mountain and nest in order');
 if(south)check(south.gates.join()===(valley?sequence.map(v=>v[0]).join():shrine?'29,132,5,29,5,11,8,12,134':passage?(q.storyShots.some(t=>t.label==='save-before')?'29,132,5,29,5':'29,132,5,29,5,11'):'29,132,5')&&south.rolls>0,'South gate sequence');
 if(passage){
  check(passage[123]&&passage[183],'Both tunnel encounter tables');
  south.passage=passage;
 }
 if(shrine){
   if(argus){
    check(shrine.board===3&&shrine.land===2&&shrine.sea>0&&flight>0&&unpack(q.commands.at(-1).after)[10]===192,
     'Three boardings, two landings and outbound flight');
   }else if(castle){
    check(shrine.board===2&&shrine.land===2&&shrine.sea>0&&[135,136,137,141,138,140,142,143,139].every(i=>shrine[i]>0),
     'Two voyages, prison and all castle roll tables');
    south.passages=heinPassages(data,g,q);
   }else if(fire)check(shrine.board===1&&shrine.land===1&&shrine.sea>0&&[107,108,109,110,149].every(m=>shrine[m]>0),'Fire Cave approach and all five roll tables');
   else if(dwarf)check(shrine.board===1&&shrine.land===1&&shrine.sea>0,'Dwarf landing');
   else if(owen)check(shrine.board===2&&shrine.land===3&&shrine.sea>0,'Gulgan voyage');
   else if(voyage)check(shrine.board===1&&shrine.land===1&&shrine.sea>0,'Enterprise voyage');
   else check(shrine.board===1&&shrine.sea===5&&shrine[97]&&shrine[99]&&shrine[100],'Shrine encounters and sailing');
   south.shrine=shrine;
 }
 return {...(south?{south}:{}),...(mountain?{mountain}:{}),...(west?{west}:{}),steps,grass,cave,foot,canoe,changes,flight,encounters};
}

// Side streets have no random rolls. The tower still uses BDB9 on
// the chest floor. Replay each roll before checking the A02A entry.
export function cityRolls(data,q){
 const {groups:g}=makeMapAssets(data,{verify:false}),start=scene(q,'resumed');
 const state=unpack(start.state),world=worldRegion(data,state);
 const c=stateCpu(data),m=c.m;
 c.banks=[46,61,62,63];m[0x78]=3;m.set(state,0x6000);
 const ordinary=q.entries.filter(e=>e.formation!==380&&e.formation!==361);
 const gates=[],rooms=[],encounters=[],rolls={};
 let x=82,y=74,previous=unpack(start.field);
 const count=f=>f.readUInt16LE(28);
 for(const [i,step]of q.commands.entries()){
  const a=unpack(step.before),b=unpack(step.after),map=a[24],out=map===255,id=256+map;
  const d=b[4],dx=(d===1)-(d===2),dy=(d===4)-(d===8),where=i+'/'+map;
  check(a[23]===3&&!a[79]&&!b[79]&&step.speed===1&&count(b)===count(a)+1&&
   (dx||dy)&&a[25]===(out?world.travel[0][5]:data[0x73e10+id]),'City step '+where);
  if(rooms.at(-1)!==map)rooms.push(map);
  m[0x27]=x-7;m[0x28]=y-7;
  if(out){x+=dx;y+=dy;}
  else check(b[11]===((a[0]+7)&63)+dx&&b[12]===((a[1]+7)&63)+dy,'Tower target '+where);
  const tile=out?world.cells[256*y+x]:g.layout[g.selection[id][0]][32*b[12]+b[11]];
  const col=out?world.collision:g.collision[g.properties[id][0]>>5];
  const flags=col[tile*2],code=col[2*tile+1];
  if(out&&(flags&128)){
   const gate=code===146?27:code;
   check(b[9]===gate&&b[10]===128&&world.gates[gate]===unpack(q.commands[i+1].before)[24],'City gate '+where);
   gates.push([x,y,gate]);
  }
  if(!(flags&128)&&(flags&64)){
   m[0x6c]=m[0xab]=m[0x42]=0;m[0x48]=map;m[0x44]=flags;m[0xf8]=a[25];
   m[0xf5]=a[14];m[0xf6]=a[15];m[0xf7]=a[76];m[0x6a]=a[77];
   c.call(out?0xbc68:0xbdb9);
   rolls[map]=(rolls[map]??0)+1;
   const trigger=out?(m[0xf7]===a[76]?0:32):m[0xab];
   check(b[9]===code&&b[10]===trigger&&b[14]===m[0xf5]&&b[15]===m[0xf6]&&b[76]===m[0xf7]&&b[77]===m[0x6a],
    'BC68/BDB9 cursor '+where);
   if(trigger===32){
    const entry=ordinary[encounters.length],formation=256+m[0x6a];
    check(entry?.formation===formation&&entry.terrain===(out?code:data[0x73c10+id]),'BD4D city formation '+where);
    const r=encounterEntryOriginal(data,formation,entry.seed,unpack(entry.party));
    check(entry.type===r.type&&unpack(entry.counts).equals(Buffer.from(r.counts))&&
     unpack(entry.monsters).subarray(8).equals(Buffer.from(r.ids)),'A02A tower formation '+where);
    encounters.push([map,formation]);
   }
  }else check(b[10]!==32&&[14,15,76,77].every(k=>a[k]===b[k]),'No roll on city tile '+where);
  // F7 installs a formation without consuming a random encounter roll.
  const event=map===76&&previous[77]!==a[77]?380:map===23&&previous[77]!==a[77]?361:0;
  check(previous[76]===a[76]&&(event?event===256+a[77]:previous[77]===a[77]),'Continuous encounter sequence '+where);
  previous=b;
 }
 const inn=scene(q,'saronia-inn-desk'),a=unpack(inn.field);
 amurScriptWalk(data,g,175,46,(a[0]+7)&63,(a[1]+7)&63,inn);
 check(gates.map(v=>v[2]).join()==='5,3,6,4,27'&&encounters.length===ordinary.length&&rolls[207]&&
  [37,38,157,158,159,207].every(k=>rooms.includes(k)),'City and tower coverage');
 return {steps:q.commands.length,gates,rooms,rolls,encounters};
}

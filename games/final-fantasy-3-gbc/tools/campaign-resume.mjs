// Audit the battery produced by an input-only campaign. No slot injection,
// image repacking or debugger writes. Read .srm only after Core.Stop().
import fs from 'node:fs/promises';
import {basename,join} from 'node:path';
import {itemUseTables} from './battle-item-use-source.mjs';
import {animationAssets} from './battle-animation-source.mjs';
import {check,hash} from './source.mjs';
import {auditGuestAdvice,sasuneEventState,urAssets} from './ur-town.mjs';
import {sourceMedicine,sourceJobChange,sourceMenuClear,sourceEquip,sourceUnequip} from './field-jobs-source.mjs';
import {stateCpu,sourceSeal,sourceValid} from './state-source.mjs';
import {restartSource,resumeSource} from './battle-restart-source.mjs';
import {nativePartyTiles} from './battle-party-oam-source.mjs';
import {pairedPages,worldRegion} from './world-source.mjs';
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

export async function auditCampaignSave(data,rom,q,{
 before='save-before',saved='saved',closed='save-closed',slot=1,previous
}={}){
 const image=await cartridge(rom,q);
 const a=scene(q,before),b=scene(q,saved),c=scene(q,closed);
 const position=fieldPosition(a),prior=unpack(a.state),at=1024*(slot-1);
 check(slot>=1&&slot<=3&&prior.length===1024&&a.frames<b.frames&&b.frames<c.frames&&
  [b,c].every(s=>fieldPosition(s).join()===position.join()),'Stationary campaign save and close');
 // 3D/A897 starts the first save at 1. A94C commits the count only
 // after writing the slot. AE5C receives camera coordinates, not tiles
 // under the leader seven cells to the right and below.
 if(previous){
  check(previous.romSha256===image.romSha256&&previous.slot===slot&&
   prior[20]===previous.state[20],'Continued save counter');
  check(image.battery.subarray(at+4096,at+5120).equals(previous.state)&&
   image.battery.every((v,i)=>v===previous.battery[i]||
    (i>=at&&i<at+1024)||(i>=at+4096&&i<at+5120)),'Backup generation and untouched adjacent slots');
 }else check(!prior[20],'First campaign save');
 prior[20]=prior[20]>=99?1:prior[20]+1;
 const state=sourceSeal(data,prior,position);
 check(sourceValid(data,state,slot)&&[b,c].every(s=>unpack(s.state).equals(state))&&
  image.battery.subarray(at,at+1024).equals(state),'AE5C / AE97 active, acknowledged and on-disk save');
 return {...image,state,slot,position};
}

export async function auditCampaignResume(data,rom,checkpoint,q,{
 menu='resume-menu',choice='resume-slot',loaded='resumed',saveAgain=false
}={}){
 const {state,battery,slot,position,romSha256}=checkpoint;
 let next;
 if(saveAgain){
  const saved=await auditCampaignSave(data,rom,q,{previous:checkpoint});
  next={serial:saved.state[20],position:saved.position,bytes:saved.state.length};
 }else{
  const image=await cartridge(rom,q);
  check(image.romSha256===romSha256&&image.battery.equals(battery),'Unchanged cartridge and battery after load');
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
export function auditCastleParty(data,q){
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
  state=sourceMenuClear(data,sourceJobChange(data,removed,i,1).state);
  for(const [part,id] of [[3,36],[5,36],[0,98],[1,115]]){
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

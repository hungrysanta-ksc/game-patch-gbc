import {stateCpu} from './state-source.mjs';
import {treasureCatalog} from './treasure-source.mjs';
import {check} from './source.mjs';
import {eventBattleRecords} from './battle-resource-contracts.mjs';
// F7 supplies the operand. The caller's world selects the page at 2E/9E8E.
// Keep the script address and continuation for the future event interpreter.
export function eventEncounterCatalog(rom){
 const {calls}=eventBattleRecords(rom);
 return [[142,3,0,0xd2],[167,2,1,0xb4]].map(([event,index,world,monster])=>{
  const call=calls.find(c=>c.event===event&&c.index===index);
  check(call,'Registered F7 command');
  const {operand,offset,resumeOffset,candidates}=call;
  return {event,index,world,operand,offset,resumeOffset,formation:candidates[world],monster};
 });
}
// The prison guard calls an ordinary formation with a variable count.
export function prisonGuard(rom){
 const call=eventBattleRecords(rom).calls.find(c=>c.event===141&&c.index===2);
 check(call?.candidates[0]===43&&call.after[0].op===245&&call.after[0].operand===176,'Prison F7 return');
 const {event,index,operand,offset,resumeOffset}=call;
 return {event,index,operand,offset,resumeOffset,formation:call.candidates[0],world:0,map:135,npc:176,background:rom[at(57,0xbc00)+135]};
}
const at=(b,c)=>16+b*8192+(c&8191);
// Keep full property indices. Both worlds have map 149, but only one
// 149 has random encounters. Crystal rooms use F7 separately.
// 186/185 enter opposite ends of one plane. Its south door restores
// plane 184 via property 151, which has a distinct encounter group.
// Distinct spawns on shared layouts (189/192 and 190/193) retain
// separate group lookups and parent frames. 194 is not a tower stair.
export const towerMaps=[187,188,189,190,191,192,193,195,196];
// E2AF takes the southern stair on 231 to 232. The type-zero
// return at the landing pops the parent position through E2BC.
export const eurekaMaps=[231,232,233,234,235,236];
// Only the 236 branch reaches 237. Keep the lower groups after the
// previous paired entries so existing A02A profile numbers stay stable.
export const lowerEureka=[237,238,239,240];
// NPC visibility selects the challenge. Keep its actual F7 continuation
// independent of the later F5, switch and inventory commands.
export function weaponRooms(rom){
 const calls=eventBattleRecords(rom).calls;
 return [[237,154,167,180],[238,155,168,219],[239,156,169,220],[240,158,109,222]].map(([map,npc,event,monster])=>{
  const start=0x50010+rom.readUInt16LE(0x58410+npc*2);
  const call=calls.find(c=>c.event===event);
  check(rom[start]===255&&rom[start+1]===event&&call?.index===2,'Eureka challenge '+npc);
  const {index,operand,offset,resumeOffset,candidates}=call;
  return {event,index,operand,offset,resumeOffset,formation:candidates[1],world:1,map,npc,monster,
   background:rom[at(57,0xbc00)+256+map]};
 });
}
// 3E/C911 selects the tile event, 3B/B70F suspends at F7. These
// are switch-guarded floor triggers, independent of the prisoner NPCs.
export const darkFloors=[205,206,210,211,212];
export const centralFloors=[216];
// Trigger 71 falls through to 102 at the first dark warrior still bound.
// Keep its three separate F7 return addresses even though they share CHR.
export function finalBattles(rom){
 const {calls}=eventBattleRecords(rom),map=217,trigger=71;
 const start=0x50010+rom.readUInt16LE(0x58890+2*trigger);
 check(rom.subarray(start,start+10).join()==='187,188,189,190,255,101,255,102,255,0','Cloud trigger');
 return [[101,71,376,229],[102,3,400,230],[102,5,400,230],[102,7,400,230]].map(([event,index,formation,monster])=>{
  const call=calls.find(c=>c.event===event&&c.index===index);
  check(call?.candidates[1]===formation,'Cloud F7 '+event+'/'+index);
  const {operand,offset,resumeOffset}=call;
  return {event,index,operand,offset,resumeOffset,formation,world:1,map,trigger,npc:trigger,monster,
   background:rom[at(57,0xbc00)+256+map]};
 });
}
export function darkGuardians(rom){
 const {calls}=eventBattleRecords(rom);
 return [220,221,222,223].map((map,i)=>{
  const trigger=67+i,start=0x50010+rom.readUInt16LE(0x58890+2*trigger);
  const event=rom[start+2],call=calls.find(c=>c.event===event);
  check(rom.subarray(start,start+5).join()===[59+i,255,97+i,255,0].join()&&
   call?.index===[41,28,31,41][i]&&call.candidates[1]===372+i,'Dark crystal F7 '+trigger);
  const {index,operand,offset,resumeOffset,candidates}=call;
  return {event,index,operand,offset,resumeOffset,formation:candidates[1],world:1,map,trigger,npc:trigger,
   monster:225+i,background:rom[at(57,0xbc00)+256+map]};
 });
}
export function summitBattles(rom){
 const npc=175,map=204,start=0x50010+rom.readUInt16LE(0x58410+npc*2);
 const calls=eventBattleRecords(rom).calls.filter(c=>c.event===172);
 check(rom[start]===255&&rom[start+1]===172&&calls.length===2,'Tower summit NPC');
 return calls.map(({event,index,operand,offset,resumeOffset,candidates},i)=>{
  check(index===[1,48][i]&&candidates[1]===[371,377][i],'Summit F7 continuation');
  return {event,index,operand,offset,resumeOffset,formation:candidates[1],world:1,map,npc,
   monster:[224,230][i],background:rom[at(57,0xbc00)+256+map]};
 });
}
export function elderRoom(rom){
 const call=eventBattleRecords(rom).calls.find(c=>c.event===107);
 check(call?.index===2&&call.operand===112&&call.candidates[1]===368,'Staff guardian F7');
 const {event,index,operand,offset,resumeOffset}=call;
 return {event,index,operand,offset,resumeOffset,formation:368,world:1,map:240,npc:157,
  monster:221,background:rom[at(57,0xbc00)+256+240]};
}
export const dungeonMaps=[107,108,109,110,...[181,182,148,183,149,184,150,186,185,151,...towerMaps,156,...eurekaMaps].map(id=>256+id)];
export const crystalRooms=[149,256+219];
// Nonzero world pages use the high byte in both map and formation tables.
export const divisionMaps=[...Array.from({length:11},(_,i)=>137+i),...Array.from({length:12},(_,i)=>164+i)];
// 173 and the split layout behind it both lead to the ship. Rooms
// 177/178 use the Dark Cave's BD4D row but the ruins' 3A/8538 terrain.
export const ruinsFloors=[177,178];
export const sewerFloors=[84,85,86,87,88,89,90];
// FA 64, then E2AF follows the two ordinary stairs to the circle.
// The gate keeps $78=4. Rooms still use the high property and BD4D pages.
export const seabedFloors=[122,224,133,123,124,130,134,225,227,
 125,126,127,128,129,131,132,135,228];
// B2FD in the submerged approach to Saronia resolves object CD.
// The boss owns its background via the room, independent of the
// high-page encounter group. Room 34 has no movement encounters.
// 3B/B70F resumes after the operand. Neither event's F7 marks a
// rising plane. Their A02A placements are the ordinary layouts 0 and 6.
export function darkBattles(rom){
 const {calls}=eventBattleRecords(rom);
 return [[164,2,51,147,186,382],[165,3,147,150,195,388]].map(([event,index,map,npc,monster,formation])=>{
  const call=calls.find(c=>c.event===event&&c.index===index);
  check(call?.operand===formation-256&&call.candidates[1]===formation,'Dark blade F7 site '+event);
  const {operand,offset,resumeOffset}=call;
  return {event,index,operand,offset,resumeOffset,formation,world:1,map,npc,monster,background:rom[at(57,0xbc00)+256+map]};
 });
}
export function odinRoom(rom){
 const call=eventBattleRecords(rom).calls.find(c=>c.event===87&&c.index===8);
 check(call?.operand===125&&call.candidates[1]===381,'Odin F7 site');
 const {operand,offset,resumeOffset}=call;
 return {event:87,index:8,operand,offset,resumeOffset,formation:381,world:1,map:34,npc:205,
  monster:202,background:rom[at(57,0xbc00)+256+34]};
}
export const circleFloors=[100,101,103];
// FA 69 leads to 105. E2AF selects three property records for the
// split floor. 116..118 share a layout and the same four chest bits.
export const grottoFloors=[105,106,115,116,117,118,120,121];
// Two B70F calls in the same event. Retain both script continuations
// independently even though the room, trigger and terrain are identical.
export function grottoBattles(rom){
 const {calls}=eventBattleRecords(rom);
 return [[23,215,363],[31,216,384]].map(([index,monster,formation])=>{
  const call=calls.find(c=>c.event===106&&c.index===index);
  check(call?.candidates[1]===formation&&call.operand===formation-256,'Grotto F7 site '+index);
  const {event,operand,offset,resumeOffset}=call;
  return {event,index,operand,offset,resumeOffset,formation,world:1,map:121,npc:75,monster,background:rom[at(57,0xbc00)+256+121]};
 });
}
export const dragoonFloors=[37,38,157,158,159,207];
export function saroniaBattles(rom){
 const {calls}=eventBattleRecords(rom);
 return [[83,28,380,76,54,93,76],[158,104,361,22,100,213,23]].map(([event,index,formation,map,npc,monster,room])=>{
  const call=calls.find(c=>c.event===event);
  check(call?.index===index&&call.candidates[1]===formation,'Saronia event battle');
  const {operand,offset,resumeOffset}=call;
  return {event,index,operand,offset,resumeOffset,formation,world:1,map,npc,monster,background:rom[at(57,0xbc00)+256+room]};
 });
}
export const goldorFloors=Array.from({length:9},(_,i)=>91+i);
export function goldorRoom(rom){
 const call=eventBattleRecords(rom).calls.find(c=>c.event===155);
 check(call?.index===1&&call.candidates[1]===360&&call.after[0].op===199,'Goldor F7 continuation');
 const {event,index,operand,offset,resumeOffset}=call;
 return {event,index,operand,offset,resumeOffset,formation:call.candidates[1],world:1,map:98,npc:37,monster:212,background:rom[at(57,0xbc00)+256+98]};
}
export function sewerRescue(rom){
 const call=eventBattleRecords(rom).calls.find(c=>c.event===81);
 check(call?.candidates[1]===401&&call.after[0].op===73,'Sewer rescue F7');
 const {event,index,operand,offset,resumeOffset}=call;
 return {event,index,operand,offset,resumeOffset,formation:401,world:1,map:86,npc:52,monster:0,background:rom[at(57,0xbc00)+256+86]};
}
export const waterFloors=[67,69,70,71,81,82];
export const sealedEncounters=[19,20,21,22,23,103,104,105,106];
// C911 selects trigger 6 before stepping onto the sea gate. Event
// 22 moves south (C2) before F7, so C19D sees the adjacent ocean tile.
export function neptoSea(rom){
 const call=eventBattleRecords(rom).calls.find(c=>c.event===22);
 const trigger=0x50010+rom.readUInt16LE(0x58890+12);
 check(rom.subarray(trigger,trigger+5).join()==='24,255,22,255,0'&&call?.index===1&&
  rom[call.offset-1]===194&&call.candidates[0]===87,'Nepto sea trigger');
 return {world:0,map:255,npc:6,event:22,index:call.index,operand:call.operand,
  resumeOffset:call.resumeOffset,formation:87,monster:114,background:5};
}
export const owenMaps=Array.from({length:11},(_,i)=>124+i);
export function krakenRoom(rom){
 const call=eventBattleRecords(rom).calls.find(c=>c.event===79);
 check(call?.index===53&&call.candidates[1]===359&&call.after[0].op===248,'Water Crystal F7');
 return {world:1,map:218,npc:49,event:79,index:call.index,operand:call.operand,
  resumeOffset:call.resumeOffset,formation:call.candidates[1],monster:211,background:rom[at(57,0xbc00)+256+218]};
}
export function gutscoRoom(rom){
 const call=eventBattleRecords(rom).calls.find(c=>c.event===136);
 check(call?.index===3&&call.operand===81&&call.candidates[0]===81,'F7 Gutsco');
 return {world:0,map:119,npc:155,event:136,index:call.index,operand:call.operand,
  resumeOffset:call.resumeOffset,formation:81,monster:208,background:rom[0x73c10+119]};
}
export function medusaRoom(rom){
 const call=eventBattleRecords(rom).calls.find(c=>c.event===134);
 check(call?.index===1&&call.operand===80&&call.candidates[0]===80,'F7 Medusa');
 return {world:0,map:134,npc:144,event:134,index:call.index,operand:call.operand,
  resumeOffset:call.resumeOffset,formation:80,monster:207,background:rom[0x73c10+134]};
}
export function ratRoom(rom){
 const call=eventBattleRecords(rom).calls.find(c=>c.event===128);
 check(call?.index===3&&call.operand===79&&call.candidates[0]===79,'F7 Giant Rat');
 return {world:0,map:100,npc:105,event:128,index:call.index,operand:call.operand,
  resumeOffset:call.resumeOffset,formation:79,monster:206,background:rom[0x73c10+100]};
}
export function bahamutRoom(rom){
 const call=eventBattleRecords(rom).calls.find(c=>c.event===124);
 check(call?.index===34&&call.operand===85&&call.candidates[0]===85,'F7 Bahamut');
 return {world:0,map:94,npc:79,event:124,index:call.index,operand:call.operand,
  resumeOffset:call.resumeOffset,formation:85,monster:201,background:rom[0x73c10+94]};
}
export function djinnRoom(rom){
 const call=eventBattleRecords(rom).calls.find(c=>c.event===50),map=106,npc=25;
 const selector=0x50010+rom.readUInt16LE(0x58890+npc*2);
 check(rom.subarray(selector,selector+5).join()==='18,255,50,255,0'&&
  call?.index===30&&call.operand===78&&call.candidates[0]===78,'9319 and F7 Djinn');
 return {world:0,map,npc,event:call.event,index:call.index,operand:call.operand,resumeOffset:call.resumeOffset,
  formation:call.candidates[0],monster:205,background:rom[0x73c10+map]};
}
export function journeyCatalog(rom,worldRoute=false,region,division=false){
 const maps=(worldRoute?(dungeonMaps.concat(division?[181,115,114,...sealedEncounters,92,123,183,97,98,99,100,...owenMaps,116,117,118,119,136,137,138,140,141,142,143,144,145,146,...divisionMaps.map(id=>256+id),...waterFloors.map(id=>256+id),...sewerFloors.map(id=>256+id),...goldorFloors.map(id=>256+id),...dragoonFloors.map(id=>256+id),...circleFloors.map(id=>256+id),...ruinsFloors.map(id=>256+id),256+136,...grottoFloors.map(id=>256+id)]:[]).filter(index=>region===undefined||(index>=256)===!!region)):[142,143,256+236,256+237]).map(index=>({
  map:index&255,world:index>255?3:0,group:rom[at(0x2e,0x92f0)+index],background:rom[at(0x39,0xbc00)+index]
 }));
 // C6F7 uses the camera before the step. C19D reads terrain after it.
 // Bind the sectors reachable on foot from the two supported landings.
 if(worldRoute&&region!==undefined)for(const [x,y] of region?[[196,49],[159,57],...(division?[[170,65],[201,153],[171,182],[171,205],[171,227],[35,108],[212,94]]:[])]:[[37,24],...(division?[[95,34],[96,41],[86,66],[61,82],[15,94],[62,97],[63,32],[31,48]]:[])]){
  const sector=(x>>5)+(y>>5)*(region?8:4);
  maps.push({map:255,world:region,group:rom[at(46,region?0x9d00:0x9cf0)+sector],background:0,sector});
 }
 if(worldRoute&&region!==undefined){
  for(const vehicle of (region?[2,3,4]:[2,3])){
   const group=rom[at(46,(region?0x9d43:0x9d40)+vehicle-2)];
   maps.push({map:255,world:region,vehicle,group,background:0});
  }
 }
 const groups=[],terrain=new Map();
 // BC68 selects 9D46 on page 4 regardless of the wind switch.
 // C19D uses the second property of the sea floor ($40).
 if(worldRoute&&region===3&&division){
  const c=stateCpu(rom);
  c.banks=[58,59,62,63];c.m[0x78]=4;c.call(0x8f43);
  const terrain=new Set();
  for(let i=0x400;i<0x500;i+=2)if(c.m[i]&64)terrain.add(c.m[i+1]);
  check(terrain.size===1,'Ambiguous underwater encounter terrain');
  maps.push({map:255,world:4,vehicle:6,group:rom[at(46,0x9d46)],background:[...terrain][0]});
 }
 // Enumerate original terrain owners first so additional callers do not
 // renumber existing battle profiles, position tables or mask references.
 if(worldRoute&&region===3&&division)for(const map of seabedFloors){
  const index=map+256;
  maps.push({map,world:4,group:rom[at(46,0x92f0)+index],background:rom[at(57,0xbc00)+index]});
 }
 if(worldRoute&&region===3&&division)for(const map of [...lowerEureka,...darkFloors,...centralFloors]){
  const index=map+256;
  maps.push({map,world:3,group:rom[at(46,0x92f0)+index],background:rom[at(57,0xbc00)+index]});
 }
 const shared=m=>m.world===4||m.world===3&&(dragoonFloors.includes(m.map)||circleFloors.includes(m.map)||ruinsFloors.includes(m.map)||m.map===136||grottoFloors.includes(m.map)||lowerEureka.includes(m.map)||darkFloors.includes(m.map)||centralFloors.includes(m.map));
 for(const {world,group:id,background:room,map} of [...maps.filter(m=>!shared(m)),...maps.filter(shared)]){
  // Tower and surface share group 91. The circle has its own three
  // groups with raw terrain $28 (including the escape restriction).
  const background=world===3&&id===91&&room===16&&dragoonFloors.includes(map)?0:
   world===3&&id===143&&((room===11&&ruinsFloors.includes(map))||(room===8&&map===136))?12:room;
  const page=world?256:0;
  const previous=groups.find(g=>g.id===id&&g.page===page);
  if(previous){
   // A different backdrop needs a registered binding in the loader.
   check(previous.slots.every(f=>terrain.get(f)===background),'Ambiguous shared group terrain '+id);
   continue;
  }
  const offset=at(0x2e,0x94f0)+id*8,slots=Array.from(rom.subarray(offset,offset+8),v=>page|v);
  for(const formation of slots){
   check(!terrain.has(formation)||terrain.get(formation)===background,'Ambiguous encounter terrain');
   terrain.set(formation,background);
  }
  groups.push({id,page,slots});
 }
 // F5A1 queues the chest ID directly, without using BD4D or advancing
 // the formation RNG. Only its graphics/command resources are shared.
 const chests=[];
 if(worldRoute)for(const {index,cell,id} of treasureCatalog(rom).battles){
  const room=maps.find(q=>q.map!==255&&q.map+(q.world?256:0)===index);
  if(!room)continue;
  const formation=(index&256)|id;
  check(!terrain.has(formation)||terrain.get(formation)===room.background,'Ambiguous chest terrain');
  terrain.set(formation,room.background);
  chests.push({index,cell,id,formation});
 }
 return {maps,groups,chests,formations:[...terrain.keys()],terrainByFormation:Object.fromEntries(terrain)};
}
// Import whole 3D/BD4D groups, F5A1 traps, and vehicle tables on both
// property pages. Keep high bytes even when two group IDs coincide.
export function pairedCatalog(rom){
 const [floating,surface]=[0,3].map(world=>journeyCatalog(rom,true,world,true));
 const union={terrainByFormation:{...floating.terrainByFormation,...surface.terrainByFormation}};
 for(const key of ['maps','groups','formations','chests'])union[key]=floating[key].concat(surface[key]);
 check(new Set(union.formations).size===union.formations.length,'World formation pages overlap');
 return union;
}

// A02A has already selected the formation. A0B7 rolls its four counts.
// Index just that formation's tuple range, with direction as the low bit.
// No repeated profile IDs or NES battle IDs. The end sentinel belongs
// to the last tuple, not the two extra resident views for replacement.
function encounterIndex(keys,bounds){
 const starts=[],tuples=[],seen=new Set();
 check(bounds.length>0&&bounds.length<=255&&keys.length<=65532,'Paired formation index size');
 for(const b of bounds){
  const id=b[0]+256*b[14];
  check(b.length===16&&b.every(n=>Number.isInteger(n)&&n>=0&&n<256)&&id<512&&!seen.has(id),'Paired formation identity');
  seen.add(id);starts.push(tuples.length);
  const local=new Set();
  while(keys[2*tuples.length]?.[0]===id){
   const i=2*tuples.length,k=keys[i],counts=k.slice(1,5);
   check(k.length===6&&k[5]===0&&keys[i+1]?.join()===([...k.slice(0,5),1].join()),'Paired direction order');
   check(counts.every((n,j)=>Number.isInteger(n)&&n>=(b[j+1]>>4)&&n<=(b[j+1]&15)),'Paired A02A count range');
   const tuple=counts.reduce((v,n)=>v*16+n,0);
   check(!local.has(tuple),'Duplicate paired count tuple');
   local.add(tuple);tuples.push(tuple);
  }
  check(local.size>0,'Missing paired formation '+id);
 }
 starts.push(tuples.length);
 check(tuples.length*2===keys.length,'Trailing paired keys');
 return {starts,tuples};
}
export function buildEncounterIndex(keys,bounds){
 const {starts,tuples}=encounterIndex(keys,bounds);
 return 'static const uint16_t encounter_starts[]={'+starts+'};\nstatic const uint16_t encounter_tuples[]={'+tuples+'};\n';
}
export function checkEncounterIndex(header,profiles,bounds,switchedBankBytes){
 const keys=profiles.map(({key,profile},i)=>{
  check(profile===4+i,'Paired profile order');
  return key;
 });
 check(header.includes(buildEncounterIndex(keys,bounds)),'Paired encounter index header');
 const {starts,tuples}=encounterIndex(keys,bounds);
 check(switchedBankBytes.includes(Buffer.from(bounds.flat())),'Linked paired formation bounds');
 for(const words of [starts,tuples]){
  const raw=Buffer.alloc(words.length*2);
  words.forEach((v,i)=>raw.writeUInt16LE(v,i*2));
  check(switchedBankBytes.includes(raw),'Linked paired encounter index');
 }
}
// 3D/BDB9/BD4D and 3A/8533: maps reference groups, groups reference
// formations. Compile a formation once even when several groups select it.
export function encounterCatalog(rom,maps){
 check(maps.length&&new Set(maps).size===maps.length&&maps.every(m=>Number.isInteger(m)&&m>=0&&m<256),'Explicit normal-map catalog');
 const entries=maps.map(map=>({map,group:rom[at(0x2e,0x92f0)+map],background:rom[at(0x39,0xbc00)+map]}));
 check(entries.every(e=>e.background===entries[0].background),'One terrain owner per catalog');
 const groups=[...new Set(entries.map(e=>e.group))].map(id=>({id,slots:[...rom.subarray(at(0x2e,0x94f0)+id*8,at(0x2e,0x94f0)+id*8+8)]}));
 return {maps:entries,groups,formations:[...new Set(groups.flatMap(g=>g.slots))]};
}

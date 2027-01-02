import {argusMaps,canaanMaps,miniMaps,tozusFacilities} from './ur-town.mjs';
import {check} from './source.mjs';
import {eventBattleRecords} from './battle-resource-contracts.mjs';
import {decodeEvent} from './registry-core.mjs';
import {segment,stateCpu} from './state-source.mjs';
import {convertTiles,makeMapAssets} from './map-assets.mjs';
import {cgbPalette} from './field-source.mjs';
import {eventEncounterCatalog,darkFloors,darkGuardians,centralFloors,finalBattles,lowerEureka,dungeonMaps,crystalRooms,divisionMaps,goldorFloors,circleFloors,grottoFloors,ruinsFloors,seabedFloors} from './encounter-catalog.mjs';

const commands=(rom,id)=>decodeEvent(rom,rom.readUInt16LE(0x58610+id*2)).commands;
export function storySites(rom){
 // World 3 uses the second property, layout and NPC pages. The battle
 // operand page is a boolean, not the actual field world's numeric value.
 return eventEncounterCatalog(rom).map(e=>{
  const world=e.world?3:0,map=e.world?237:139,id=map+e.world*256;
  const props=rom.subarray(0x4010+id*16,0x4020+id*16);
  const npc=e.world?154:177,at=0x50010+rom.readUInt16LE(0x58210+e.world*512+npc*2);
  check(rom[at]===255&&rom[at+1]===e.event,'Unconditional event behind NPC visibility');
  const script=commands(rom,e.event);
  check(script[0].op===246&&script[e.index].offset===e.offset,'Reserve before F7');
  return {...e,fieldWorld:world,map,npc,song:props[10],start:[props[0]&31,props[1]&31],
   text:512+e.world*256+rom[at+2],reserve:script[0].operand,rate:rom[0x73e10+id],background:rom[0x73c10+id]};
 });
}
// C859 loads CC47's 256-wide rows. Retain only the 32x32 field-workspace
// region around this exit, never a rendered screen or a precomputed path.
export function worldExit(rom){
 const index=commands(rom,142).find(q=>q.op===249).operand&63;
 const x=rom[0x890+index],y=rom[0x8d0+index],c=stateCpu(rom),m=c.m;
 c.banks=[58,59,62,63];c.call(0x8f43);
 const metas=Buffer.alloc(512),attributes=Buffer.from(m.subarray(0x700,0x780));
 for(let i=0;i<128;i++){
  attributes[i]&=3;
  for(let j=0;j<4;j++)metas[4*i+j]=m[0x500+j*128+i];
 }
 const collision=Buffer.from(m.subarray(0x400,0x500));
 c.banks[0]=58;c.call(0x9091);const palette=cgbPalette([...m.subarray(0x3c0,0x3d0)]);
 const tiles=Buffer.alloc(1024);
 for(let j=0;j<32;j++){
  m[0x2c]=y-16+j;m[0x30]=0;c.call(0xcc47);
  tiles.set(m.subarray(0x7000+x-16,0x7000+x+16),32*j);
 }
 return {index,x,y,tiles,metas,attributes,collision,palette,graphics:convertTiles(rom.subarray(0x14c10,0x15c10)),song:rom[0x76037]};
}

// Verification only. Follow the actual entrance cell and E3B4 at each
// height, never a shortcut across the two disconnected stair landings.
export function towerPaths(rom,dark=false,finale=false){
 const {groups:g}=makeMapAssets(rom,{verify:false}),cpu=stateCpu(rom);
 const gates=worldDoors(rom,dark||finale).filter(([w])=>w===3);
 function walk(map,to,from){
  const id=256+map,p=g.properties[id],tiles=g.layout[g.selection[id][0]],col=g.collision[p[0]>>5];
  const [sx,sy]=from??[p[0]&31,p[1]&31];
  const seen=new Set(),q=[[sx,sy,col[2*tiles[sy*32+sx]]&3,'']];
  for(const [x,y,z,path] of q){
   const key=z*1024+y*32+x;if(seen.has(key))continue;seen.add(key);
   for(const [dx,dy,step] of [[0,-1,'U'],[1,0,'R'],[0,1,'D'],[-1,0,'L']]){
    const i=x+dx,j=y+dy;if(i<0||j<0||i>=32||j>=32)continue;
    const at=tiles[j*32+i]*2,k=col[at],code=col[at+1];
    if(k&128){
     if(to===255?code===16:to===null?code===240:gates.some(([,m,a,b,d])=>m===map&&a===i&&b===j&&d===to))return path+step;
     continue;
    }
    cpu.m[0xa5]=z;cpu.a=cpu.m[0x44]=k;cpu.call(0xe3b4);
    if(!(cpu.p&1))q.push([i,j,cpu.m[0xa5],path+step]);
   }
  }
  throw Error('Tower stair unreachable '+map+' -> '+to);
 }
 const chain=[187,188,189,193,192,190,191,195,196,203];
 const guardians=dark?darkFloors.slice(1).map((map,index)=>({
  index,map,hub:walk(205,map),path:walk(map,220+index)
 })):[];
 const routes={up:chain.slice(1).map((to,i)=>walk(chain[i],to)),out:walk(187,255,[15,3]),guardians};
 // The return mirror lands on a different copy of the first floor.
 // Re-run 918A/E2AF and E3B4 from that map's spawn rather than slicing
 // the path from the locked entrance.
 routes.fromEureka=[156,...chain.slice(1,-1)].map((map,i)=>({map,path:i?routes.up[i]:walk(map,chain[1])}));
 if(finale)routes.finale={hub:walk(205,216),bridge:walk(216,217),approach:walk(217,null)};
 return routes;
}
// 918D scans the actual decompressed layout, not a tile-type dictionary.
// Two identical doors can address different 0700 entries (E2AF).
import {ancientShops,urMaps,urAssets,kazusMaps,kazusAssets} from './ur-town.mjs';
// 3A/918A scans in screen order. Keep the tile selector separate from
// the event it can resolve to (9319 may return zero after the cure).
export const sasuneMaps=[18,19,20,21,23,25,26,27,28,29,30,103,104,105,106,174,175,177,178,182,186,187,188,189,190,191];
// Resolve floor IDs in layout order once with 3A/918A. The live
// trigger runs 9319 again on every visit, including after Cid leaves.
function townSteps(rom,map,select){
 const {groups:g}=makeMapAssets(rom,{verify:false});
 const p=g.properties[map],t=g.layout[g.selection[map][0]],k=g.collision[p[0]>>5];
 const c=stateCpu(rom),m=c.m,rows=[];
 c.banks=[58,59,62,63];m.set(t,0x7400);m.set(p,0x780);c.call(0x918a);
 for(let i=0;i<t.length;i++)if((k[t[i]*2]&128)&&k[t[i]*2+1]===240){
  const id=m[0x720+(m[0x500+m[0x7400+i]]&15)];
  const ptr=0x50010+rom.readUInt16LE(0x58890+id*2);
  rows.push([map,i&31,i>>5,id,select(c,ptr)]);
 }
 return rows;
}
export function dwarfSteps(rom){
 const hall=townSteps(rom,86,(_,ptr)=>{
  if(rom[ptr]!==28)return 0;
  check(rom.subarray(ptr,ptr+10).join()==='28,29,255,56,156,29,255,57,255,0','Horn barrier');
  return rom[ptr+3];
 }).filter(row=>row[4]);
 const lake=townSteps(rom,90,(_,ptr)=>{
  check(rom.subarray(ptr,ptr+8).join()==='156,255,0,246,255,67,255,68','Subterranean lake');
  return rom[ptr+7];
 });
 check(hall.length===1&&lake.length===1,'Dwarf triggers');
 // The bridge also carries the later messenger. Its fallback is
 // event zero, which must allow walking through the entrance.
 const bridge=townSteps(rom,85,(_,ptr)=>rom[ptr]===25?rom[ptr+4]:0).filter(row=>row[4]);
 check(bridge.length===1&&bridge[0][4]===206,'Dwarf bridge');
 return [...hall,...lake,...bridge,...urAssets(rom,[87,88,89]).beds];
}
export function owenSteps(rom){
 return [125,128,129].flatMap(map=>townSteps(rom,map,(_,ptr)=>{
  check(rom.subarray(ptr,ptr+2).join()==='47,255'&&rom[ptr+3]===255&&!rom[ptr+4],'Owen taunt condition');
  return rom[ptr+2];
 }));
}
export function enterpriseSteps(rom){
 const village=townSteps(rom,55,(_,ptr)=>{
  check(rom.subarray(ptr,ptr+6).join()==='158,25,255,58,255,0','Tokkul capture condition');
  return rom[ptr+5];
 });
 const dive=townSteps(rom,124,(_,ptr)=>{
  check(rom.subarray(ptr,ptr+5).join()==='246,255,69,255,70','Owen party condition');
  return rom[ptr+4];
 });
 const hole=townSteps(rom,135,(_,ptr)=>{
  check(rom.subarray(ptr,ptr+5).join()==='247,255,72,255,73','Castle party condition');
  return rom[ptr+4];
 });
 check(village.length===2&&dive.length===1&&hole.length===1&&hole[0][3]===44,'Tokkul, Owen and castle triggers');
 return [...village,...dive,...hole,...urAssets(rom,ancientShops).beds];
}
export function neptoSteps(rom,map=96){
 const rows=townSteps(rom,map,(_,ptr)=>{
  check(rom.subarray(ptr,ptr+10).join()==='247,82,255,63,210,24,255,203,255,0','Nepto statue condition');
  return rom[ptr+3];
 });
 check(rows.length===1&&rows[0][3]===37,'Nepto entrance');
 return rows;
}
export function miniSteps(rom){
 const rows=townSteps(rom,rom[0x810+5],(cpu,ptr)=>{
  cpu.m.set(rom.subarray(ptr,ptr+64),0x7b00);cpu.banks=[60,61,62,63];cpu.call(0x9319);
  return cpu.m[0x6c];
 });
 const first=commands(rom,204)[0];
 check(rows.length===1&&rows[0][4]===204&&first.op===242&&first.operand===86,'Tozus advice switch');
 return rows;
}
export function canaanSteps(rom){
 const map=rom[0x810+20];
 check(map===31&&rom[0x73e10+map]===0,'Canaan town gate and rate');
 const rows=townSteps(rom,map,(_,ptr)=>{
  check(rom.subarray(ptr,ptr+5).join()==='46,255,52,255,0','Canaan guest condition');
  return rom[ptr+2];
 });
 check(rows.length===1&&rows[0][3]===27,'Canaan step');
 return rows;
}
export function sasuneSteps(rom){
 const {groups:g}=makeMapAssets(rom,{verify:false}),rows=[];
 check(rom[0x810+18]===18&&rom[0x810+15]===103,'C1CE castle/cave gates');
 for(const map of sasuneMaps){
  const p=g.properties[map],cells=g.layout[g.selection[map][0]],col=g.collision[p[0]>>5];
  const c=stateCpu(rom),m=c.m;
  c.banks=[58,59,62,63];m.set(cells,0x7400);m.set(p,0x780);c.call(0x918a);
  for(let at=0;at<1024;at++){
   if(!(col[2*cells[at]]&128)||col[2*cells[at]+1]!==240)continue;
   const id=m[0x720+(m[0x500+m[0x7400+at]]&15)];
   const pc=0x50010+rom.readUInt16LE(0x58890+id*2);
   check(id===25||id===36||id===78,'Castle floor selector '+id);
   const event=rom[pc+(id===25?2:1)];
   check(event===(id===25?50:id===78?194:62),'Castle event');
   rows.push([map,at&31,at>>5,id,event]);
  }
 }
 check(rows.some(r=>r.join()==='106,7,23,25,50'),'Djinn floor');
 return rows;
}
// Surface room 0 is the town return from FA 00. Room 79 is the inn exit.
export const amurRooms=[0,2,3,4,5,6,7,73,79,80,84,85,86,87,88,89,90].map(n=>256+n);
// 91–99 have four locked doors and a shared layout selected by entrance.
export const goldorRooms=goldorFloors.map(id=>256+id);
// FB 1F uses the shared landing room 73 already registered above. FA 30 then enters Saronia.
export const flightRooms=[13,14,15,16,17,20,21,25,48].map(id=>256+id);
// Tower floors reuse encounter group 91. The gate and tavern keep separate event owners.
export const saroniaRooms=[18,22,23,24,26,27,28,29,30,31,32,33,35,36,37,38,39,41,42,43,44,45,46,47,57,58,59,61,...circleFloors,...grottoFloors,76,78,157,158,159,207,208,209].map(id=>256+id);
// C1CE gate 11, three E2AF shops and the stairs between 173 and the
// cabin. 180 itself is registered once by cabinRoute in both worlds.
export const falgabardRooms=[49,51,52,53,54,55,56,136].map(id=>256+id);
export const uneRooms=[62,9,11,12,...ruinsFloors,179].map(id=>256+id);
const seabedMaps=[...seabedFloors,34].map(id=>256+id);
const waterMaps=[63,64,65,66,163,67,69,70,71,81,82,218].map(id=>256+id);
export function worldDoors(rom,paired=false){
 const {groups:g}=makeMapAssets(rom,{verify:false}),doors=[];
 for(const index of [...dungeonMaps,330,331,...(paired?[181,115,...urMaps,...kazusMaps,...sasuneMaps,...canaanMaps,...miniMaps,...argusMaps,...waterMaps,...amurRooms,...goldorRooms,...flightRooms,...saroniaRooms,...uneRooms,...falgabardRooms,...seabedMaps,...[...darkFloors,...centralFloors].map(n=>256+n),...lowerEureka.map(n=>256+n),256+241,...divisionMaps.map(i=>256+i)]:[])]){
  const c=stateCpu(rom),m=c.m,p=g.properties[index],t=g.layout[g.selection[index][0]];
  c.banks=[58,59,62,63];m.set(t,0x7400);m.set(p,0x780);m.fill(255,0x6040,0x6080);m[0x78]=seabedMaps.includes(index)?4:waterMaps.includes(index)?2:index>=256?3:0;
  c.call(0x918a);
  // E2BC can only restore the parent through a type-zero exit.
  if(!seabedMaps.includes(index)&&!waterMaps.includes(index)&&!amurRooms.includes(index)&&!goldorRooms.includes(index)&&!flightRooms.includes(index)&&!saroniaRooms.includes(index)&&!uneRooms.includes(index)&&!falgabardRooms.includes(index)&&index>=256&&index<256+188&&!divisionMaps.includes(index-256)){
   const collision=g.collision[p[0]>>5];
   check(!t.some(n=>(collision[2*n]&128)&&!collision[2*n+1]),'Maze requires retained parent frames');
  }
  for(let i=0;i<t.length;i++)if(t[i]>=112&&t[i]<=119){
   m[0x45]=m[0x500+m[0x7400+i]];segment(c,0xe2af,0xe2b9);
   doors.push([m[0x78],index&255,i&31,i>>5,m[0x48]]);
  }
 }
 return doors;
}
// Event-only submaps are not random encounter sources. Follow FA, including
// the legitimate map zero operand, through the original D219 stream.
export function mirrorRooms(rom,paired=false){
 const {groups:g}=makeMapAssets(rom,{verify:false}),steps=[],maps=new Set([74,75,156,203]);
 for(const [map,event] of [[74,94],[75,94],[203,95],[231,108],...(paired?[[164,90],[204,96]]:[])]){
  const id=map+256,p=g.properties[id],c=stateCpu(rom),m=c.m;
  c.banks=[58,59,62,63];m[0x78]=3;m.set(p,0x780);
  m.set(g.layout[g.selection[id][0]],0x7400);c.call(0x918a);
  const cell=m.subarray(0x7400,0x7800).findIndex(t=>m[0x500+t]===240);
  const trigger=m[0x720],ptr=rom.readUInt16LE(0x58890+2*trigger);
  m.set(rom.subarray(0x50010+ptr,0x50010+ptr+64),0x7b00);
  if(map===164)m[0x6027]=2;
  if(map===204)m[0x6028]=64; // F2 46 between the two F7 calls in event 172
  c.banks=[60,61,62,63];c.call(0x9319);
  check(cell>=0&&m[0x6c]===event,'Mirror trigger '+map);
  if(map===204){
   m[0x6028]=0;c.call(0x9319);
   check(trigger===66&&m[0x6c]===0,'Dark World gate before F2 46');
  }
  // 164 has a conditional floor event. With both switches set
  // the original returns event zero. A first visit selects script 90.
  if(map===164){
   m[0x6027]=3;c.call(0x9319);
   check(trigger===60&&m[0x6c]===0,'Completed passage on 164');
  }
  steps.push([map,cell&31,cell>>5,trigger,event]);
  for(const {op,operand} of commands(rom,event))if(op===250)maps.add(operand);
 }
 const songs=[];
 for(let i=0;i<8;i++){
  const p=0x50010+rom.readUInt16LE(0x58880+i*2);
  check(rom[p]===255||rom[p+1]===255&&rom[p+3]===255,'E8DB single flag or default');
  songs.push(rom[p]===255?[0,rom[p+1],rom[p+1]]:[rom[p],rom[p+2],rom[p+4]]);
 }
 return {steps,maps:[...maps],songs};
}
// Verification inputs only. Room 151 starts one step below the south
// stair. 185 and 186 share the plane, but have different spawn points.
export function labyrinthPaths(rom,chests=false){
 const {groups:g}=makeMapAssets(rom,{verify:false}),c=stateCpu(rom),reverse={U:'D',D:'U',L:'R',R:'L'};
 const south='RRRRDDDDDDDDLLLLDDDDRRRRRRRRDDDD'+'R'.repeat(14)+'UUUUUURRRRRRR'+'D'.repeat(15)+'L'.repeat(28)+'UUUUU';
 const north=[...south.slice(0,-1)].reverse().map(d=>reverse[d]).join('')+'L';
 const steps=[
  [184,south,2,23],[186,chests?'UUUUUUUULLLULU':'UUUUUUUURRRURU',chests?12:20,16],
  [186,chests?'DRDRRRRRRURU':'',20,16],[186,'ULULLLUUUUUUUUUU',16,4],
  [185,'DDDDDDDDDRRRDRDDLDLLLDDDDDDDDDDD',16,29],[151,north,0,3]
 ];
 let last,x,y;
 for(const [map,path,tx,ty] of steps){
  const i=map+256,p=g.properties[i],tiles=g.layout[g.selection[i][0]],col=g.collision[p[0]>>5];
  if(last!==map){last=map;x=p[0]&31;y=p[1]&31;c.m[0xa5]=col[2*tiles[y*32+x]]&3;}
  for(const [j,d] of [...path].entries()){
   x+=(d==='R')-(d==='L');y+=(d==='D')-(d==='U');
   const k=col[2*tiles[32*y+x]];
   if(k&128)check(j===path.length-1,'Only the destination can be a door');
   else{c.a=c.m[0x44]=k;c.call(0xe3b4);check(!(c.p&1),'E3B4 blocked '+[map,x,y]);}
  }
  check(x===tx&&y===ty,'Labyrinth endpoint '+[map,x,y]);
 }
 return steps.map(s=>s[1]);
}
// 3A/918D numbers all event cells in scan order. 93BA then maps
// that index to a 2C/8880 switch list, distinct from a staircase.
export function cabinRoute(rom){
 const {groups:g}=makeMapAssets(rom,{verify:false}),id=rom[0x850],p=g.properties[256+id];
 check(id===rom[0x810]&&id===180&&p.equals(g.properties[id]),'Shared gate zero');
 const t=g.layout[g.selection[id+256][0]],c=stateCpu(rom),m=c.m,col=g.collision[p[0]>>5];
 const triggers=0x18010+rom.readUInt16LE(0x20210+p[15]*2),cells=[];
 c.banks[0]=58;m.set(t,0x7400);m[0x78]=3;
 for(let k=128;k<256;k++)m[0x500+k]=col[2*rom[0x753d1+k-128]+1];
 c.call(0x918d);
 for(let i=0;i<t.length;i++)if(col[t[i]*2+1]===240)cells.push([i&31,i>>5,rom[triggers+(m[0x500+m[0x7400+i]]&15)]]);
 const stairs=cells.find(r=>r[2]===61);
 check(stairs&&commands(rom,91).map(c=>c.op).join()==='193,193,199,252,201,248,194,252,206,253,200,255'&&
  commands(rom,163).map(c=>c.op).join()==='240,203,253,255','Ladder and helm event programs');
 return {id,stairs};
}
// Resolve every numbered trigger in $0720 after 918A. In the fire room
// the first cell in scan order is the exit, not the F7 trigger.
function crystalRoom(rom,world,monster){
 const index=monster===204?148:crystalRooms[world],map=index&255,fieldWorld=world?3:0;
 const props=rom.subarray(0x4010+16*index,0x4020+16*index);
 const {groups:g}=makeMapAssets(rom,{verify:false}),c=stateCpu(rom);
 c.banks=[58,59,62,63];c.m.set(props,0x780);c.m.set(g.layout[g.selection[index][0]],0x7400);c.m[0x78]=fieldWorld;
 c.call(0x918a);
 const steps=[],{calls}=eventBattleRecords(rom);
 for(let cell=0;cell<1024;cell++){
  const id=c.m[0x500+c.m[0x7400+cell]];
  if((id&240)!==240)continue;
  const trigger=c.m[0x720+(id&15)],pointer=rom.readUInt16LE(0x58890+2*trigger);
  c.m.set(rom.subarray(0x50010+pointer,0x50010+pointer+64),0x7b00);
  c.banks=[60,61,62,63];c.m.fill(0,0x6020,0x6030);c.call(0x9319);
  steps.push([cell&31,cell>>5,trigger,c.m[0x6c]]);
 }
 const encounters=steps.filter(s=>calls.some(a=>a.event===s[3]));
 check(encounters.length===1&&!rom[0x73e10+index],'Crystal room event battle only');
 const [x,y,trigger,event]=encounters[0],call=calls.find(a=>a.event===event),script=commands(rom,event);
 check(script[call.index].offset===call.offset&&script[call.index-1].op===242,'Progress before crystal F7');
 return {world,fieldWorld,map,npc:trigger,trigger,x,y,event,steps,index:call.index,operand:call.operand,
  resumeOffset:call.resumeOffset,offset:call.offset,formation:call.candidates[world],monster,background:rom[0x73c10+index],fieldSong:props[10]};
}
export function earthRoom(rom){
 const r=crystalRoom(rom,1,217);
 check(r.event===92&&r.trigger===62&&r.index===28&&r.formation===364&&commands(rom,r.event)[r.index+1].op===248,'Earth room F7 path and sound after resume');
 return r;
}
export function windRoom(rom){
 const r=crystalRoom(rom,0,204);
 check(r.event===49&&r.formation===77&&r.index===29&&r.trigger===24&&r.steps.some(s=>s[2]===46&&s[3]===186),'Wind altar selectors');
 return r;
}
export function fireRoom(rom){
 const r=crystalRoom(rom,0,209),script=commands(rom,r.event);
 check(r.event===71&&r.trigger===43&&r.index===10&&r.formation===82&&script[r.index-1].operand===30&&
  script.slice(r.index+1).map(c=>c.op).join()==='245,244,244,255','Fire room F7 and visibility changes');
 check(r.steps.length===2&&r.steps.some(s=>s[2]===47&&s[3]===188)&&
  commands(rom,188).map(c=>c.op).join()==='242,248,239,249,255','Fire room warp');
 return r;
}
// C0E6 enters map zero. E890/E6BE resolve its spawn tile before
// accepting input. The advanced F7 PC belongs to the room after FA.
export function openingRoom(rom){
 const {groups:g}=makeMapAssets(rom,{verify:false}),c=stateCpu(rom),m=c.m;
 const props=g.properties[0],x=props[0]&31,y=props[1]&31;
 c.banks=[58,59,62,63];m.set(props,0x780);m.set(g.layout[g.selection[0][0]],0x7400);
 c.call(0x918a);
 const code=m[0x500+m[0x7400+y*32+x]],npc=m[0x720+(code&15)];
 const at=0x50010+rom.readUInt16LE(0x58890+2*npc);
 m.set(rom.subarray(at,at+64),0x7b00);c.banks=[60,61,62,63];c.call(0x9319);
 const event=m[0x6c],script=commands(rom,event),map=script.find(q=>q.op===250)?.operand;
 const call=eventBattleRecords(rom).calls.find(q=>q.event===event);
 check(code===243&&event===48&&map===181&&call?.operand===0&&script[call.index].offset===call.offset,'C0E6 opening trigger and F7');
 return {world:0,map,npc,x,y,event,index:call.index,operand:call.operand,resumeOffset:call.resumeOffset,
  formation:call.candidates[0],monster:0,background:rom[0x73c10+map]};
}
// 918A assigns the step selectors in layout scan order. Use the selected
// event only to recognize re-entry during a script. Live 9319 owns flags.
export function altarSteps(rom){
 const {groups:g}=makeMapAssets(rom,{verify:false}),rows=[];
 for(const map of [181,115]){
  const c=stateCpu(rom),m=c.m,p=g.properties[map],tiles=g.layout[g.selection[map][0]];
  c.banks=[58,59,62,63];m.set(p,0x780);m.set(tiles,0x7400);c.call(0x918a);
  for(let i=0;i<1024;i++){
   if(g.collision[p[0]>>5][tiles[i]*2+1]!==240)continue;
   const id=m[0x720+(m[0x500+m[0x7400+i]]&15)];
   const at=0x50010+rom.readUInt16LE(0x58890+2*id);
   m.set(rom.subarray(at,at+64),0x7b00);c.banks=[60,61,62,63];c.call(0x9319);
   check(commands(rom,m[0x6c]).map(q=>q.op).join()==='241,242,255','Altar hint script');
   rows.push([map,i&31,i>>5,id,m[0x6c]]);
  }
 }
 return rows;
}
// 3C/94FF initially fills the pattern page with AE40 then AE20.
// Interleave NES bitplanes in the same order as worldRegion.
export function waterReveal(rom){
 const masks=rom.subarray(0x7953f,0x7957f),tiles=Buffer.alloc(64);
 for(let i=0;i<64;i++){
  const offset=(i^32)&48;
  tiles[i]=rom[0x14e30+offset+(i>>1&7)+(i&1)*8];
 }
 check(masks.subarray(56).every(m=>m===255),'Final water mask');
 return {masks,tiles};
}
// 93EE invokes 9406 four times per counter step. Each call builds
// 64 planar bytes for 943E. Replay the original producer independently
// and convert only its PPU write stride and bitplane order.
export function* restoredPatterns(rom){
 const cpu=stateCpu(rom),m=cpu.m,tiles=Buffer.alloc(4096);
 for(let i=0;i<4096;i++)tiles[i]=rom[0x14e30+((i^32)&48)+(i>>1&7)+(i&1)*8];
 yield Buffer.from(tiles);
 for(let pass=0;pass<8;pass++)for(let step=0;step<16;step++)for(let q=0;q<4;q++){
  m[0x65]=pass;m[0x63]=64*q+step+(step>=8?8:0);
  segment(cpu,0x9406,0x942b);
  const base=m[0x8f]*256+m[0x8e];
  for(let j=0;j<32;j++){
   const p=base+j*32,at=(p&~15)+2*(p&7);
   tiles[at]=m[0x780+j];tiles[at+1]=m[0x7a0+j];
  }
  yield Buffer.from(tiles);
 }
}
export function storyHeader(rom,worldRoute=false,paired=false){
 const a=storySites(rom),exit=worldExit(rom),hide=commands(rom,72).filter(q=>q.op===245).map(q=>q.operand);
 const gate=commands(rom,183);
 check(gate[0].op===231&&gate[0].operand===157&&gate.some(q=>q.op===245&&q.operand===152),'B7 Eureka key and NPC switch');
 const castle=commands(rom,124).find(q=>q.op===242&&q.operand===3);
 check(castle&&hide.length===4,'Source castle approach switches');
 const mirrors=worldRoute?mirrorRooms(rom,paired):null;
 // FA 205 already registers the hub. The other four branches use ordinary
 // entrances and store the landing cells on the same E2A1 parent stack.
 const guardians=worldRoute&&paired?darkGuardians(rom):[];
 // Three different F7 sites in event 102 still belong to one step.
 const finale=guardians.length?finalBattles(rom):[];
 const reunion=finale.length?commands(rom,finale[0].event).find(q=>q.op===250):null;
 if(finale.length)check(reunion?.operand===254&&reunion.offset===0x50010+0xaf4e,'First FA after the epilogue');
 const darkRooms=guardians.length?[...darkFloors,...guardians.map(q=>q.map),...centralFloors,finale[0].map,reunion.operand]
  .filter(id=>!mirrors.maps.includes(id)).map(id=>id+256):[];
 const rows=(worldRoute?[...(paired?[0,181,115,148,...urMaps,...kazusMaps,...sasuneMaps,...canaanMaps,...miniMaps,...argusMaps,...waterMaps,...amurRooms,...goldorRooms,...flightRooms,...saroniaRooms,...uneRooms,...falgabardRooms,...seabedMaps,...darkRooms,...lowerEureka.map(n=>256+n),256+241]:[]),...dungeonMaps,...(paired?divisionMaps.map(i=>256+i):[]),...crystalRooms,...mirrors.maps.map(id=>id+256).filter(id=>!dungeonMaps.includes(id))]:[139,173,256+235,256+236,256+237,142,143]).map(id=>{
  const base=0x4010+16*id;
  return [seabedMaps.includes(id)?4:waterMaps.includes(id)?2:id>=256?3:0,id&255,rom[0x73e10+id],rom[0x18010+rom.readUInt16LE(base+12)]];
 });
 // F9 21 returns by the flight across C966 before the second FB.
 // The two pages reuse all three room numbers with different entrances,
 // actors and CHR. FB uses gates while FA supplies a direct room number.
 if(reunion){
  const script=commands(rom,finale[0].event);
  let world=3;
  for(const q of script){
   if(q.offset<=reunion.offset)continue;
   if(q.op===0xfb&&q.operand===30)world=0;
   if(q.op!==0xfb&&q.op!==0xfa)continue;
   const map=q.op===0xfb?rom[(world?0x850:0x810)+q.operand]:q.operand;
   if(rows.some(r=>r[0]===world&&r[1]===map))continue;
   const id=map+(world?256:0);
   rows.push([world,map,rom[0x73e10+id],rom[0x18010+rom.readUInt16LE(0x401c+id*16)]]);
  }
 }
 const order=([w,m],[v,n])=>w-v||m-n;
 if(worldRoute){
  const {id,stairs}=cabinRoute(rom),earth=earthRoom(rom),fire=fireRoom(rom);
  for(const world of [0,3])rows.push([world,id,rom[0x73e10+id+(world?256:0)],0]);
  const intro=paired?openingRoom(rom):null,wind=paired?windRoom(rom):null;
  const water=paired?waterReveal(rom):null;
  if(paired){
   // 918A reads the trigger table on the surface page. Only include
   // cells actually present in the clipped room after loading.
   const {groups:g}=makeMapAssets(rom,{verify:false});
   for(const [map,trigger,event] of [[5,36,62],[11,36,62],[56,36,62],[80,36,62],[16,36,62],[20,36,62],[42,36,62],[46,36,62],[57,55,84],[57,55,85],[58,50,80],[59,50,80],[61,56,86],[76,54,83],[86,52,81],[90,53,82],[121,75,106],[240,21,12],
    ...guardians.map(({map,trigger,event})=>[map,trigger,event]),
    ...[...new Set(finale.map(q=>q.event))].map(event=>[finale[0].map,finale[0].trigger,event])]){
    const n=map+256,c=stateCpu(rom),m=c.m;
    c.banks=[58,59,62,63];m[120]=3;m.set(g.properties[n],0x780);
    m.set(g.layout[g.selection[n][0]],0x7400);c.call(0x918a);
    let count=0;
    for(let j=0;j<1024;j++){
     const prop=m[0x500+m[0x7400+j]];
     if((prop&240)!==240||m[0x720+(prop&15)]!==trigger)continue;
     mirrors.steps.push([map,j&31,j>>5,trigger,event]);count++;
    }
    check(count===(trigger===36?4:1),'Surface floor trigger '+map);
   }
  }
  return (water?'static const uint8_t water_tiles[]={'+[...water.tiles]+'},water_masks[]={'+[...water.masks]+'};\n':'')+(intro?'static const uint8_t opening_steps[][5]={'+[[0,intro.x,intro.y,intro.npc,intro.event],...altarSteps(rom),...urAssets(rom).beds,...urAssets(rom,[36,38,39,41]).beds,...urAssets(rom,tozusFacilities).beds,...urAssets(rom,[54]).beds.flatMap(b=>[b,[163,...b.slice(1)]]),...enterpriseSteps(rom),...owenSteps(rom),...dwarfSteps(rom),...neptoSteps(rom),...neptoSteps(rom,184),...kazusAssets(rom).steps,...sasuneSteps(rom),...canaanSteps(rom),...miniSteps(rom),...wind.steps.map(step=>[wind.map,...step])].map(v=>'{'+v+'}').join(',')+'};\n':'')+'static const uint8_t mirror_steps[][5]={'+mirrors.steps.map(r=>'{'+r+'}')+'};\n'+
   'static const uint8_t map_songs[][3]={'+mirrors.songs.map(r=>'{'+r+'}')+'};\n'+
   '#define FIRE_MAP '+fire.map+'\nstatic const uint8_t fire_steps[][4]={'+fire.steps.map(r=>'{'+r+'}').join(',')+'};\n'+
  'static const uint8_t earth_step[]={'+[earth.map,earth.x,earth.y,earth.trigger,earth.event]+'};\n#define CABIN_MAP '+id+'\nstatic const uint8_t cabin_ladder[]={'+stairs+',91};\nstatic const uint8_t story_doors[][5]={'+worldDoors(rom,paired).sort(order).map(r=>'{'+r+'}').join(',')+'};\n#define STORY_MAPS '+rows.length+'\nstatic const uint8_t story_maps[][4]={'+rows.sort(order).map(r=>'{'+r+'}')+'};\n'+
  'static const uint8_t story_move[]={'+[...rom.subarray(0x761da,0x761de)]+'};\n';
 }
 check(rows[2][3]===a[1].map&&rows[3][3]===a[1].map,'Both Eureka entrances lead to the same room');
 const named=(name,b)=>'static const uint8_t '+name+'[]={'+[...b]+'};\n';
 rows.sort(order);
 return '#define STORY_KEY '+gate[0].operand+'\n#define STORY_MAPS '+rows.length+'\nstatic const uint8_t story_maps[][4]={'+rows.map(r=>'{'+r+'}')+'};\n'+
 named('story_hide',hide)+named('story_move',rom.subarray(0x761da,0x761de))+
 '#define STORY_EXIT '+exit.index+'\n#define STORY_WORLD_SONG '+exit.song+'\n'+
 '#define STORY_ORIGIN_X '+(exit.x-16)+'\n#define STORY_ORIGIN_Y '+(exit.y-16)+'\n'+
 Object.entries(exit).filter(([,v])=>Buffer.isBuffer(v)).map(([k,b])=>named('world_'+k,b)).join('');
}

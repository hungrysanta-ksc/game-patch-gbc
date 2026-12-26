import {check} from './source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {stateCpu} from './state-source.mjs';
import {convertTiles,makeMapAssets} from './map-assets.mjs';
import {cgbPalette} from './field-source.mjs';
import {eventEncounterCatalog} from './encounter-catalog.mjs';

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

// 918D scans the actual decompressed layout, not a tile-type dictionary.
// Two identical doors can address different 0700 entries (E2AF).
export function worldDoors(rom){
 const {groups:g}=makeMapAssets(rom,{verify:false}),doors=[];
 for(const index of [107,108,437,438,404]){
  const c=stateCpu(rom),m=c.m,p=g.properties[index],t=g.layout[g.selection[index][0]];
  c.banks[0]=58;m.set(t,0x7400);m.fill(255,0x6040,0x6080);m[0x78]=index>>8?3:0;
  for(let k=128;k<256;k++)m[0x500+k]=g.collision[p[0]>>5][2*rom[0x753d1+k-128]+1];
  c.call(0x918d);
  for(let i=0;i<t.length;i++)if(t[i]>=112&&t[i]<=119){
   const id=m[0x500+m[0x7400+i]]&15;
   doors.push([index&255,i&31,i>>5,rom[0x18010+p.readUInt16LE(12)+id]]);
  }
 }
 return doors;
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
export function storyHeader(rom,worldRoute=false){
 const a=storySites(rom),exit=worldExit(rom),hide=commands(rom,72).filter(q=>q.op===245).map(q=>q.operand);
 const gate=commands(rom,183);
 check(gate[0].op===231&&gate[0].operand===157&&gate.some(q=>q.op===245&&q.operand===152),'B7 Eureka key and NPC switch');
 const castle=commands(rom,124).find(q=>q.op===242&&q.operand===3);
 check(castle&&hide.length===4,'Source castle approach switches');
 const rows=(worldRoute?[107,108,181,182,148]:[139,173,235,236,237,142,143]).map(map=>{
  const id=map+(map>=181||map===148?256:0),base=0x4010+16*id;
  return [map>=181||map===148?3:0,map,rom[0x73e10+id],rom[0x18010+rom.readUInt16LE(base+12)]];
 });
 if(worldRoute){
  const {id,stairs}=cabinRoute(rom);
  for(const world of [0,3])rows.push([world,id,rom[0x73e10+id+(world?256:0)],0]);
  return '#define CABIN_MAP '+id+'\nstatic const uint8_t cabin_ladder[]={'+stairs+'};\nstatic const uint8_t story_doors[][4]={'+worldDoors(rom).map(r=>'{'+r+'}').join(',')+'};\n#define STORY_MAPS '+rows.length+'\nstatic const uint8_t story_maps[][4]={'+rows.map(r=>'{'+r+'}')+'};\n'+
  'static const uint8_t story_move[]={'+[...rom.subarray(0x761da,0x761de)]+'};\n';
 }
 check(rows[2][3]===a[1].map&&rows[3][3]===a[1].map,'Both Eureka entrances lead to the same room');
 const named=(name,b)=>'static const uint8_t '+name+'[]={'+[...b]+'};\n';
 return '#define STORY_KEY '+gate[0].operand+'\n#define STORY_MAPS '+rows.length+'\nstatic const uint8_t story_maps[][4]={'+rows.map(r=>'{'+r+'}')+'};\n'+
 named('story_hide',hide)+named('story_move',rom.subarray(0x761da,0x761de))+
 '#define STORY_EXIT '+exit.index+'\n#define STORY_WORLD_SONG '+exit.song+'\n'+
 '#define STORY_ORIGIN_X '+(exit.x-16)+'\n#define STORY_ORIGIN_Y '+(exit.y-16)+'\n'+
 Object.entries(exit).filter(([,v])=>Buffer.isBuffer(v)).map(([k,b])=>named('world_'+k,b)).join('');
}

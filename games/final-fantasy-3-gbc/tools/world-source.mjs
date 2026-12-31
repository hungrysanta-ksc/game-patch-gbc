// CC47 reads one wrapped 256-cell row. Preserve the source metatiles and
// collision bytes separately, including 8FD1's progression-dependent swaps.
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {ROOT,input,check,checkGbc,hash} from './source.mjs';
import {sourceValid,sourceInitialState,stateCpu,segment} from './state-source.mjs';
import {boundaryFade} from './world-boundary-source.mjs';
import {convertTiles} from './map-assets.mjs';
import {cgbPalette} from './field-source.mjs';
import {parseSymbols} from './scene-link-layout.mjs';

// D8D3/DA07 and 8857 select the original OBJ parts. Retain their offsets,
// order and flips, not a frame stream. The world owns VBK1 $8200..8BFF,
// leaving the field leader at $8C00. C0..FF move to 80..BF.
export function vehiclePose(rom,v,d,phase,ride=0){
 const c=stateCpu(rom),m=c.m;
 m[0x33]=d;m[0x35]=v<=3?phase*8:0;m[0xf0]=phase*4;
 if(v<=7){m[0x42]=c.y=v;c.call(0xd8d3);}
 else if(v===16){m[0x27]=67-7;m[0x28]=32-7;m[0x6020]=4;m[0xf0]=phase*8;c.call(0xd54c);}
 else if(v===15){m[0x27]=81-7;m[0x28]=54-7;m[0x6020]=1;c.call(0xd537);}
 else if(v===14){m[0x27]=25;m[0x28]=215;m[0x42]=7;m[0xf0]=phase;c.call(0x8887);}
 else if(v===8){m[0xf0]=1;c.call(0xd9da);}
 else if(v===12){m[0x40]=112;m[0x41]=119;m[0xf0]=1;c.call(0x8876);}
 else if(v===13){m[0x40]=112;m[0x41]=95;c.call(0x87a1);}
 else{
  m[0x6000]=m[0x6004]=1;m[0x6001]=m[0x6002]=m[0x6005]=m[0x6006]=7;
  m[0x6020]=v===10?64:0;m[0xf0]=phase*16;m[0x42]=ride;
  c.call(v===9?0xdad4:v===10?0xdb2f:0xd666);
 }
 const parts=[];
 for(let i=512;i<512+m[38];i+=4){
  const [y,t,a,x]=m.subarray(i,i+4);
  if(y>=240)continue;
  check((t>=32&&t<128||t>=192||v===14&&t>=160&&t<176||v===16&&t>=176&&t<192||v===15&&t>=144&&t<148)&&(a&3)===3,'Vehicle OBJ range');
  parts.push([x-112,y-111,t>=192?t-64:v===14?t-160:v===16?t-176:v===15?t-132:t,12|((a&192)>>1)|((a&32)<<2)]);
 }
 return parts;
}
// EF 0D. A1F7 clears terrain priority and A230 rotates slot zero eight
// times. Only the last nine steps exceed ten OBJ per GBC scanline. Keep
// the player and the two front stars live; partition the remaining six
// into opaque-priority tiles in the room's unused NPC slots (4..11).
function linePeak(parts){
 const counts=new Uint8Array(144);
 for(const [y] of parts)for(let row=Math.max(0,y-16);row<Math.min(144,y-8);row++)counts[row]++;
 return Math.max(...counts);
}
function mergedStars(parts,graphic,patterns,live){
 const kept=parts.slice(0,live),pixels=new Map();
 let left=160,right=0,top=144,bottom=0;
 for(const [y,x,t,a] of parts.slice(live)){
  check(a===(live===4?9:8)&&t<16,'EF 0D palette and pose');
  for(let j=0;j<8;j++)for(let i=0;i<8;i++){
   const at=t*16+j*2,bit=7-i,color=((graphic[at]>>bit)&1)|(((graphic[at+1]>>bit)&1)<<1);
   if(!color)continue;
   const px=x+i,py=y+j,key=py*256+px;
   if(!pixels.has(key))pixels.set(key,color); // first opaque OBJ wins
   left=Math.min(left,px);right=Math.max(right,px);top=Math.min(top,py);bottom=Math.max(bottom,py);
  }
 }
 // A different 8-pixel origin changes line occupancy, never a pixel.
 let best;
 for(let x0=left-7;x0<=left;x0++)for(let y0=top-7;y0<=top;y0++){
  const cells=[];
  for(let y=y0;y<=bottom;y+=8)for(let x=x0;x<=right;x+=8){
   const bytes=Buffer.alloc(16);
   for(let j=0;j<8;j++)for(let i=0;i<8;i++){
    const v=pixels.get((y+j)*256+x+i)||0;
    bytes[j*2]|=(v&1)<<(7-i);bytes[j*2+1]|=(v>>1)<<(7-i);
   }
   if(bytes.some(v=>v))cells.push([y,x,bytes,parts[live][3]]);
  }
  if((!best||cells.length<=best.length)&&linePeak(kept.concat(cells))<=10)best=cells;
 }
 check(best,'Full star overlap must fit');
 // Read back only through the indices the GBC will see, including any
 // reused tile. No opaque sample may be lost or appear in a clear cell.
 const remaining=new Map(pixels);
 for(const [y,x,t,a] of best){
  let id=patterns.findIndex(b=>b.equals(t));
  if(id<0)id=patterns.push(t)-1;
  kept.push([y,x,(live===4?16:64)+id,a]);
  const b=patterns[id];
  for(let j=0;j<8;j++)for(let i=0;i<8;i++){
   const key=(y+j)*256+x+i,mask=128>>i;
   const color=(b[2*j]&mask?1:0)|(b[2*j+1]&mask?2:0);
   check((remaining.get(key)||0)===color,'Merged star pixel');
   remaining.delete(key);
  }
 }
 check(!remaining.size,'Merged star extent');
 return kept;
}
export function fireWarpAssets(rom,direction=8,cloud=false){
 const c=stateCpu(rom),m=c.m,oam=[],patterns=[],tail=[],index=[];
 const properties=0x4010+16*(cloud?256+217:149),live=cloud?4:12;
 c.banks=[58,59,62,63];m.set(rom.subarray(properties,properties+16),0x780);m[0x33]=direction;m[0x78]=cloud?3:0;
 c.call(0xb2fd);
 const id=rom[0x1410+m[0x700a]+(cloud?256:0)],start=0x14010+(id-64)*128;
 check(m[0x700a]===(cloud?181:202)&&m[0x7001]===224&&id===(cloud?83:79),'EF 0D slot zero');
 const half=rom.subarray(start,start+128),graphic=convertTiles(Buffer.concat([half,half])); // 3E/DF50 repeats this 8-tile asset.
 const sine=rom.subarray(0x75e4e,0x75f4e); // 3A/9E3E
 segment(c,0xa1f7,0xa209);
 do{
  m[0xf0]++; // A85A advances once per VBlank, independent of field time.
  segment(c,0xa20c,0xa22d);
  check(m[0x26]===144,'A230 player and eight stars');
  let parts=[];
  for(let k=0;k<144;k+=4){
   const [y,t,a,x]=m.subarray(512+k,516+k),actor=k<16;
   if(x<=32||x>=200||y<=39||y>=191)continue;
   parts.push([y-31,x-32,actor?t+192:t-32,8+(actor?2:0)+(a&1)+((a&192)>>1)+((a&32)<<2)]);
  }
  if(linePeak(parts)>10){
   check(oam.length>=103&&parts.length===36,'Dense star interval');
   // 217 rotates the Cloud's actual slot 0. Its larger opaque area
   // needs all eight copies merged behind the player in the final nine
   // frames. Slots 1..11 are free once all four warriors have vanished.
   parts=mergedStars(parts,graphic,patterns,live);
   index.push(tail.length);tail.push(parts.length-live,...parts.slice(live).flat());
  }
  check(parts.length<=40&&linePeak(parts)<=10,'Star OBJ budget');
  const page=Buffer.alloc(160);page.set(parts.flat());oam.push(page);
 }while(m[0x65]>=12);
 check(oam.length===112&&index.length===9&&(cloud?patterns.length<=176:patterns.length===112&&m[0x704a]===0),'EF 0D trajectory and VBK1 space');
 if(cloud)while(patterns.length<176)patterns.push(Buffer.alloc(16));
 return {oam,tiles:Buffer.concat(patterns),sine,index,tail};
}
// A3EA loads angle low/high, radius and signed speed for each call
// to A433. Only the radius uses the magnitude; angle advances by 2.
export function saroniaShots(rom){
 const rows=[];
 for(const at of [0xa3ea,0xa3fd,0xa410,0xa423]){
  const a=16+59*8192+at-0xa000,row=[];
  for(const [i,zp] of [0x66,0x67,0x65,0x62].entries()){
   const j=a+4*i;
   check(rom[j]===0xa9&&rom[j+2]===0x85&&rom[j+3]===zp,'A3EA cannon parameters');
   row.push(rom[j+1]);
  }
  check(row[1]<=3&&(row[3]&15)>0&&row[2]>=32,'A433 arc range');
  rows.push(...row);
 }
 return rows;
}
export function vehicleHeader(rom,paired=false){
 const pieces=[],poses=[];let boulder='';
 for(let v=1;v<=13;v++)for(const d of v<=7||v===13?[1,2,4,8]:[1])for(let phase=0;phase<(v<=7||v===11||v===13?2:1);phase++){
  // D666 hides the parked Invincible's first four objects on land.
  // Keep the full airborne pose once, then address its suffix on foot.
  const a=vehiclePose(rom,v,d,phase,v===11?6:0);
  if(v===11)check(a.length===16&&a.slice(4).flat().join()===vehiclePose(rom,v,d,phase).flat().join(),'D666 parked Invincible');
  poses.push(pieces.length);pieces.push(a.length,...a.flat().map(x=>x&255));
 }
 if(paired){
  const even=vehiclePose(rom,14,1,0),odd=vehiclePose(rom,14,1,1);
  check(poses.length===70&&even.length===16&&odd.length===20,'8887 island parts');
  for(const a of [even,odd,even.slice(2),even.slice(0,2),vehiclePose(rom,15,1,0),...Array.from({length:4},(_,i)=>vehiclePose(rom,16,1,i))]){
   poses.push(pieces.length);pieces.push(a.length,...a.flat().map(x=>x&255));
  }
  // E0/B64F sets 7C to suppress the guest override in 9091. E1
  // restores the resident guest palette. D90C selects DD02 by F0.
  const c=stateCpu(rom);c.banks=[58,59,62,63];
  c.m[0x7c]=1;c.m[0x600b]=2;c.call(0x9091);
  const palette=cgbPalette([...c.m.subarray(0x3d8,0x3dc)]);
  boulder='static const uint8_t blast_colors[]={'+[...palette]+'},spin_dirs[]={'+[...rom.subarray(0x7dd12,0x7dd16)]+'};\n';
  boulder+='static const uint8_t cannon_arcs[]={'+saroniaShots(rom)+'};\n';
 }
 const {tiles,index,sine,tail}=fireWarpAssets(rom);
 return boulder+'static const uint16_t vehicle_index[]={'+poses+'};\nstatic const uint8_t vehicle_parts[]={'+pieces+'};\n'+
  'static const uint8_t warp_tiles[]={'+[...tiles]+'};\nstatic const uint8_t warp_sine[]={'+[...sine]+'};\n'+
  'static const uint16_t warp_index[]={'+index+'};\nstatic const uint8_t warp_tail[]={'+tail+'};\n';
}
export function travelTables(rom,world){
 const offset=world?(world-1)*8:0;
 const get=(addr,n)=>rom.subarray(addr+16,addr+16+n);
 const masks=get(0x7c6cd,8),speeds=get(0x7cd76,8),land=get(0x7c851,8);
 const songs=get(0x76027+offset,8),sounds=get(0x76047+offset,8);
 const groups=get(0x5dd40,7),rates=get(0x5dd47,9);
 return Array.from({length:8},(_,v)=>{
  // CD7E and BC68 override the airship on the fourth world page.
  if(world===4&&v===6)return [masks[v],get(0x7cd85,1)[0],land[v],songs[v],sounds[v]|128,rates[8],groups[6]];
  const k=world===2?(v?-1:0):v===0?0:v===1?-1:v<=3?v-1:world?3:-1;
  return [masks[v],speeds[v],land[v],songs[v],sounds[v]|128,k<0?0:rates[(world===2?3:world?4:0)+k],
   // BCD1: flooded land owns 2E/9D42 independently of the restored sector grid.
   world===2&&v===0?groups[2]:k<=0?255:groups[(world?3:0)+k-1]];
 });
}

// Let BDE0/BE7C apply the active airship replacement in PPU address
// space. The Invincible is at PPU $1C00, not in a consecutive PRG page.
export function vehicleGraphics(rom,state){
 const c=stateCpu(rom),chr=Buffer.alloc(8192),write=c.write.bind(c);
 c.banks=[58,61,62,63];c.m.set(state,0x6000);c.m[0x78]=state[8];
 let address=0;
 c.write=function(k,v){
  if(k===0x2006)address=(address*256+v)&65535;
  else if(k===0x2007){check(address<chr.length,'BDE0 CHR destination');chr[address++]=v;}
  else write(k,v);
 };
 c.call(0xbde0);
 return {whirlpool:convertTiles(chr.subarray(0x1b00,0x1c00)),boulder:convertTiles(chr.subarray(0x1900,0x1940)),sand:convertTiles(chr.subarray(0x1940,0x1980)),vehicles:convertTiles(Buffer.concat([chr.subarray(0x1200,0x1800),chr.subarray(0x1c00,0x2000)])),
  continent:convertTiles(chr.subarray(0x1a00,0x1b00))};
}
export function worldRegion(rom,state){
 const world=state[8],x=(state[9]+7)&255,y=(state[10]+7)&255;
 check([0,2,3,4].includes(world)&&(world!==4||state[15]===6)&&state[15]<8&&!(state[17]&128),'Vehicle 0..7, world 0, 2, 3 or 4 required');
 const c=stateCpu(rom),m=c.m;
 c.banks=[58,59,62,63];m.set(state,0x6000);m[0x78]=world;c.call(0x8f43);
 const cells=Buffer.alloc(65536),meta=Buffer.alloc(512),attr=Buffer.alloc(128);
 for(let i=0;i<128;i++){
  attr[i]=m[0x700+i]&3;
  for(let q=0;q<4;q++)meta[4*i+q]=m[0x500+128*q+i];
 }
 const collision=Buffer.from(m.subarray(0x400,0x500));
 c.banks[0]=58;c.call(0x9091);
 const palette=cgbPalette([...m.subarray(0x3c0,0x3d0)]);
 const player=cgbPalette([...m.subarray(0x3d0,0x3d8)]),vehiclePalette=cgbPalette([...m.subarray(0x3dc,0x3e0)]);
 const {vehicles,continent,boulder}=vehicleGraphics(rom,state);
 const travel=travelTables(rom,world);
 for(let j=0;j<256;j++){
  m[0x2c]=j;m[0x30]=0;c.call(0xcc47);
  cells.set(m.subarray(0x7000,0x7100),j*256);
 }
 check(cells.every(v=>v<128),'World cell id');
 // DDC6 and DDF6 share the first 128 tiles. World 3 replaces the second half.
 const second=0x15410+((world&6)<<10);
 const graphics=convertTiles(Buffer.concat([rom.subarray(0x14c10,0x15410),rom.subarray(second,second+2048)]));
 const gate=world?0x850:0x810,songIndex=world?(world-1)*8:0;
 const gates=rom.subarray(gate,gate+64),exits=rom.subarray(0x890,0x910);
 const song=rom[0x76037+songIndex],sound=rom[0x76057+songIndex]|128;
 const sectors=rom.subarray(world?0x5dd10:0x5dd00,world?0x5dd50:0x5dd10);
 const rate=travel[0][5];
 return {travel,vehicles,continent,boulder,vehiclePalette,sectors,rate,world,x,y,cells,meta,attr,collision,palette,graphics,player,gates,exits,song,sound};
}
export function worldSlot(rom,battery,slot){
 check(battery.length===8192&&Number.isInteger(slot)&&slot>=1&&slot<=3,'NES battery slot 1..3');
 const state=battery.subarray(slot*1024,(slot+1)*1024);
 check(sourceValid(rom,state,slot),'AE97 rejected save');
 check(!(state[14]&63),'Invalid party leader');
 // Page 4 is a transient ride using the paired surface resources.
 // A standalone imported world must own a base page for packing.
 check(state[8]!==4,'Vehicle page 4 cannot replace a surface base');
 const region=worldRegion(rom,state),counter=battery.subarray(0x1f38,0x1f3b);
 return {state,counter,region,slot};
}
// Four CC47 row banks and one 8F43 region/slot bank. The two bank
// sets belong to one diagnostic executable, not embedded cartridges.
export const pairedPages=Object.freeze({0:190,3:37});
export const pairHeader=()=>`#define PAIR_FLOATING ${pairedPages[0]}\n#define PAIR_SURFACE ${pairedPages[3]}\n`;

// CC47 expands 256 rows. Store the inclusive run ends of each distinct
// row once. A 16-bit directory can seek directly to any of the 256 rows.
export function seaRows(cells){
 check(cells.length===65536,'Sea extent');
 const index=Buffer.alloc(512),data=[],known=new Map();
 for(let y=0;y<256;y++){
  const row=cells.subarray(y*256,y*256+256),key=row.toString('hex');
  if(!known.has(key)){
   known.set(key,data.length);
   for(let x=0;x<256;x++)if(row[x]!==row[x+1])data.push(x,row[x]);
  }
  index.writeUInt16LE(known.get(key),y*2);
 }
 return {index,runs:Buffer.from(data)};
}
export function seaHeader(rom){
 const s=sourceInitialState(rom);
 s[8]=4;s[15]=6;s[32]|=192;
 const water=worldRegion(rom,s),{index,runs}=seaRows(water.cells);
 const sprite=vehicleGraphics(rom,s),surface=Buffer.from(s);
 surface[8]=3;
 check(sprite.vehicles.equals(vehicleGraphics(rom,surface).vehicles),'BDE0 shared airship');
 const fade=Buffer.concat([false,true].flatMap(enter=>boundaryFade(rom,s,4,enter)
  .filter((_,i)=>!i||i%4===3).map(a=>cgbPalette([...a]))));
 const terrain=Buffer.concat([water.meta,water.attr,water.collision,water.palette]);
 check(terrain.length===928&&fade.length===288&&sprite.whirlpool.length===256,'Underwater resources');
 const arrays={terrain,fish:sprite.whirlpool,
  ride:Buffer.concat([Buffer.from(water.travel.flat()),water.vehiclePalette]),fade,index,runs};
 return Object.entries(arrays).map(([name,b])=>'static const uint8_t sea_'+name+'[]={'+b.join(',')+'};\n').join('');
}

// 2 and 3 select the same immutable 8F43 base. Only 3 applies 8FD1
// switches. Keep the resource pages independent of either slot's history.
export function floodRows(cells){
 check(cells.length===65536,'Flooded row extent');
 const index=Buffer.alloc(256),rows=[],known=new Map();
 for(let i=0;i<256;i++){
  const row=cells.subarray(i*256,i*256+256),key=row.toString('hex');
  if(!known.has(key)){
   // CC47 run boundaries in cumulative form, for direct window reads.
   const record=Buffer.alloc(40);
   let k=0;
   for(let j=0;j<256;j++)if(row[j]!==row[j+1]){
    check(k<40,'Flooded row capacity');
    record[k++]=j;record[k++]=row[j];
   }
   check(rows.length<96,'Flooded dictionary capacity');
   known.set(key,rows.length);rows.push(record);
  }
  index[i]=known.get(key);
 }
 return Buffer.concat([index,...rows]);
}
function additions(rom,info){
 const {state,region:r}=info,world=r.world;
 const s=Buffer.from(state);s[46]=0;
 const extra=[];
 if(world){
  s[8]=2;
  const flood=worldRegion(rom,s);
  check(flood.graphics.equals(r.graphics)&&flood.palette.equals(r.palette),'Shared surface art');
  // Pack clean terrain into the regular slots. Select flags at runtime.
  for(const k of ['meta','attr','collision'])info.region[k]=flood[k];
  extra.push([0x2600,r.continent],[0x2f40,Buffer.from(flood.travel.flat())],[0x3000,floodRows(flood.cells)]);
 }
 else{
  // BE64 loads the second half of the shared object CHR group when
  // $6020.2 is set. Reuse the other region's floating-island slot.
  s[32]=4;
  extra.push([0x2600,vehicleGraphics(rom,s).whirlpool]);
  // DDC6/DDF6 retain the first 128 tiles. Keep the underwater second
  // half in the otherwise empty tail opposite the flooded row dictionary.
  const sea=Buffer.from(s);sea[8]=4;sea[15]=6;sea[32]=192;
  const art=worldRegion(rom,sea).graphics;
  check(art.subarray(0,2048).equals(r.graphics.subarray(0,2048)),'Shared sea CHR');
  extra.push([0x3000,art.subarray(2048)]);
 }
 // Both region banks have the same idle tail. Put the selection tables
 // at fixed offsets so no writable pointers survive a map change.
 const c=stateCpu(rom),leaders=[];
 for(let i=0;i<26;i++){
  c.banks=[58,59,62,63];c.m[0x78]=world;
  const leader=i>=23?(i-22)*64:0;
  c.m[0x600e]=leader;c.m[0x6100+leader]=i>=22?0:i;
  c.m[0x6102+leader]=i===22?32:0;c.call(0x9091);
  leaders.push(cgbPalette([...c.m.subarray(0x3d0,0x3d8)]));
 }
 const combine=frames=>Buffer.concat(frames.filter((_,i)=>!i||i%4===3).map(a=>cgbPalette([...a])));
 const fade=Buffer.concat([combine(boundaryFade(rom,state,world)),combine(boundaryFade(rom,state,world,true))]);
 check(fade.length===288,'D469 palette steps');
 extra.push([0x2c00,Buffer.concat(leaders)],[0x2e00,fade]);
 for(const [index,flags]of [0,64,1].entries()){
  s[32]=flags;
  s[8]=world;
  const {vehicles}=vehicleGraphics(rom,s);
  for(const target of [0,2,3]){
   s[8]=target;
   check(vehicles.equals(vehicleGraphics(rom,s).vehicles),'Shared vehicle CHR');
  }
  extra.push([0x2700+384*index,vehicles.subarray(0x480,0x600)]);
 }
 return extra.sort(([a],[b])=>a-b);
}
function packRegion(bytes,symbols,first,{state,counter,region:r,slot},extra=[]){
 const at=first*16384,resources=at+65536;
 check(symbols._ff3_world_step&&resources+16384<=bytes.length&&
  bytes.subarray(at,resources+16384).every(v=>v===255),'Reserved world page at '+first);
 for(let i=first;i<=first+4;i++)check(!symbols['l__CODE_'+i],'Linked world bank collision '+i);
 r.cells.copy(bytes,at);
 let end=0;
 for(const [offset,part] of [[0,r.meta],[512,r.attr],[640,r.collision],[896,r.palette],[1024,r.graphics],
   [5120,r.player],[5136,Buffer.from([slot,r.song,r.sound,...counter,r.rate])],[5184,r.gates],[5248,r.exits],[5376,r.sectors],[5440,Buffer.from(r.travel.flat())],[5496,r.vehiclePalette],[6144,state],[7168,r.vehicles],...extra]){
  check(offset>=end&&offset+part.length<=16384,'Overlapping or oversized world data at '+offset+' after '+end);
  end=offset+part.length;
  part.copy(bytes,resources+offset);
 }
}
function finishWorld(bytes){
 bytes.fill(0,334,336);bytes.writeUInt16BE(bytes.reduce((sum,v)=>sum+v,0)&65535,334);
 checkGbc(bytes,256,0x1b,3);
}
export async function bindPair(rom,battery,slot,otherBattery,otherSlot,{write=false}={}){
 return packPair(rom,worldSlot(rom,battery,slot),worldSlot(rom,otherBattery,otherSlot),write,false);
}
// No imported battery. The two placeholder pages supply world tables
// only. C0E6 starts from BAC6, never by loading either placeholder.
export async function campaign(rom,{write=false,resume}={}){
 function page(world,slot){
  const state=sourceInitialState(rom);state[8]=world;
  return {slot,state,counter:Buffer.alloc(3),region:worldRegion(rom,state)};
 }
 if(resume){
  const {state,counter}=resume;
  check(state.length===1024&&state[8]===0&&counter.length===3&&sourceValid(rom,state,1),'AE97 floating continent checkpoint');
  return packPair(rom,{state,counter,slot:1,region:worldRegion(rom,state)},page(3,2),write,false);
 }
 return packPair(rom,page(0,1),page(3,2),write,true);
}
async function packPair(rom,a,b,write,menu){
 check([a.region.world,b.region.world].sort().join()==='0,3'&&a.slot!==b.slot,'Two different worlds and independent SRAM slots required');
 check(a.region.graphics.subarray(0,2048).equals(b.region.graphics.subarray(0,2048)),'Shared world CHR');
 const dir=ROOT+'/build/scene-paired',base=dir+'/ff3-scene-layout';
 const symbols=parseSymbols(await fs.readFile(base+'.noi','utf8')),bytes=await fs.readFile(base+'.gbc');
 const report=JSON.parse(await fs.readFile(dir+'/report.json'));
 check(symbols._world_first_bank&&hash(bytes)===report.romSha256&&
  await fs.readFile(dir+'/generated/paired-world.h','utf8')===pairHeader(),'Rebuild the paired cartridge');
 for(const original of [a,b]){
  const info={...original,region:{...original.region}};
  packRegion(bytes,symbols,pairedPages[info.region.world],info,additions(rom,info));
 }
 if(menu)bytes[(pairedPages[0]+4)*16384+5143]=1;
 finishWorld(bytes);
 const file=dir+(menu?'/ff3-campaign-':'/ff3-pair-')+hash(bytes).slice(0,12)+'.gbc';
 if(write)await fs.writeFile(file,bytes);
 return {...a,bytes,file,symbols};
}
export async function bindWorld(rom,battery,slot,{write=true}={}){
 const info=worldSlot(rom,battery,slot),{state,region:r}=info;
 check(r.world!==2,'Flooded world requires the paired engine');
 const base=ROOT+'/build/'+(r.world?'scene-surface':'scene-world')+'/ff3-scene-layout';
 const symbols=parseSymbols(await fs.readFile(base+'.noi','utf8')),bytes=await fs.readFile(base+'.gbc');
 packRegion(bytes,symbols,190,info);
 finishWorld(bytes);
 const file=base.slice(0,base.lastIndexOf('/'))+'/ff3-world-'+r.world+'-'+slot+'-'+hash(state).slice(0,12)+'.gbc';
 if(write)await fs.writeFile(file,bytes);
 return {...info,bytes,file,symbols};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {data}=await input();
 if(process.argv[2]==='--campaign')console.log((await campaign(data,{write:true})).file);
 else if(process.argv[2]==='--paired'){
  const [, , ,first,slot,second,other]=process.argv;
  console.log((await bindPair(data,await fs.readFile(first),Number(slot),await fs.readFile(second),Number(other),{write:true})).file);
 }else console.log((await bindWorld(data,await fs.readFile(process.argv[2]),Number(process.argv[3]))).file);
}

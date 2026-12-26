// CC47 reads one wrapped 256-cell row. Preserve the source metatiles and
// collision bytes separately, including 8FD1's progression-dependent swaps.
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {ROOT,input,check,checkGbc,hash} from './source.mjs';
import {sourceValid,stateCpu} from './state-source.mjs';
import {convertTiles} from './map-assets.mjs';
import {cgbPalette} from './field-source.mjs';
import {parseSymbols} from './scene-link-layout.mjs';

export function worldRegion(rom,state){
 const world=state[8],x=(state[9]+7)&255,y=(state[10]+7)&255;
 check([0,3].includes(world)&&!state[15]&&!(state[17]&128),'On-foot, unflooded world 0 or 3 required');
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
 const player=cgbPalette([...m.subarray(0x3d0,0x3d8)]);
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
 const rate=rom[world?0x5dd5b:0x5dd57];
 return {sectors,rate,world,x,y,cells,meta,attr,collision,palette,graphics,player,gates,exits,song,sound};
}
export function worldSlot(rom,battery,slot){
 check(battery.length===8192&&Number.isInteger(slot)&&slot>=1&&slot<=3,'NES battery slot 1..3');
 const state=battery.subarray(slot*1024,(slot+1)*1024);
 check(sourceValid(rom,state,slot),'AE97 rejected save');
 check(!(state[14]&63),'Invalid party leader');
 const region=worldRegion(rom,state),counter=battery.subarray(0x1f38,0x1f3b);
 return {state,counter,region,slot};
}
export async function bindWorld(rom,battery,slot){
 const info=worldSlot(rom,battery,slot),{state,counter,region:r}=info;
 const base=ROOT+'/build/'+(r.world?'scene-surface':'scene-world')+'/ff3-scene-layout';
 const symbols=parseSymbols(await fs.readFile(base+'.noi','utf8')),bytes=await fs.readFile(base+'.gbc');
 const at=190*16384,resources=194*16384;
 check(symbols._ff3_world_step&&bytes.subarray(at,195*16384).every(v=>v===255),'Reserved world banks 190..194');
 r.cells.copy(bytes,at);
 // The layout is consumed by story-world.inc. No pre-rendered screens.
 for(const [offset,part]of [[0,r.meta],[512,r.attr],[640,r.collision],[896,r.palette],[1024,r.graphics],
   [5120,r.player],[5136,Buffer.from([slot,r.song,r.sound,...counter,r.rate])],[5376,r.sectors],[5184,r.gates],[5248,r.exits],[6144,state]]){
  part.copy(bytes,resources+offset);
 }
 bytes.fill(0,334,336);bytes.writeUInt16BE(bytes.reduce((sum,v)=>sum+v,0)&65535,334);
 checkGbc(bytes,256,0x1b,3);
 const file=base.slice(0,base.lastIndexOf('/'))+'/ff3-world-'+r.world+'-'+slot+'-'+hash(state).slice(0,12)+'.gbc';
 await fs.writeFile(file,bytes);return {...info,bytes,file,symbols};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {data}=await input();
 console.log((await bindWorld(data,await fs.readFile(process.argv[2]),Number(process.argv[3]))).file);
}

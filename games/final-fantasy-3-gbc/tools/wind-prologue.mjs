// B5DA sets $50 to $80. A326 owns the display until the field is
// reinstated. Import selectors, tile dictionaries and the 13 text calls.
import fs from 'node:fs/promises';
import {stateCpu} from './state-source.mjs';
import {check} from './source.mjs';
import {cgbPalette} from './field-source.mjs';
import {fontMap,glyphFor,parseTsv} from './korean-text.mjs';
import {convertTiles} from './map-assets.mjs';
import {eventLines} from './battle-victory-source.mjs';

export async function prologueData(rom,config){
 const c=stateCpu(rom),m=c.m,bank=16+31*8192-0xa000;
 c.banks=[30,31,62,63];
 const font=await fs.readFile(config.font),map=fontMap(font);
 const text=parseTsv(await fs.readFile(config.translationDir+'/story_mes_ko.txt','utf8'));
 const records=[],palettes=[];
 function obj(raw){
  const [y,t,a,x]=raw;
  check(t===255||t<80||y>=240,'A458 crystal tile range');
  return y>=240||t===255?[0,0,0,0]:[y+17-44,x+8-44,t,8+(a&3)+((a&192)>>1)];
 }
 for(let n=0;n<3;n++){
  m.fill(240,512,768);c.a=n;c.call(0xa458);
  for(let i=0;i<30;i++)records.push(...obj(m.subarray(512+4*i,516+4*i)));
 }
 const sparkle=[];
 for(let i=0;i<8;i++)sparkle.push(...obj(rom.subarray(bank+0xa3db+i*4,bank+0xa3df+i*4)));
 // The last 48 NES lines of motion are projected onto 28 CGB lines.
 // Keep the 28 original OBJ tiles and the 48 source waits.
 for(let n=0;n<3;n++)for(let line=0;line<144;line++){
  let count=0;
  for(let i=0;i<120;i+=4)if(line+16>=records[120*n+i]&&line+8<records[120*n+i])count++;
  check(count+1<=10,'A458 scanline budget');
 }
 c.call(0xa3ca);
 for(let n=0;n<5;n++){
  palettes.push(cgbPalette([...m.subarray(0x7cf7,0x7cfb),...m.subarray(0x7d07,0x7d17)]));
  c.a=0;c.call(0xa0c7);
 }
 const chr=Buffer.alloc(8192);
 for(let i=0;i<5;i++){
  const d=bank+0xa01b+i*6,src=16+rom[d+5]*16384+(rom.readUInt16LE(d)&16383);
  convertTiles(rom.subarray(src,src+16*rom[d+4])).copy(chr,rom.readUInt16LE(d+2));
 }
 const glyphs=[Buffer.alloc(16)],pages=[];
 function tile(g){
  if(g===255)return 0;
  const b=Buffer.alloc(16);
  if(g<256)chr.copy(b,0,g*16,g*16+16);
  else for(let y=0;y<8;y++)b[y*2]=b[y*2+1]=font[(g-256)*8+y];
  check(b.some(Boolean),'Empty prologue tile '+g);
  let index=glyphs.findIndex(t=>t.equals(b));
  if(index<0){index=glyphs.length;glyphs.push(b);}
  return index;
 }
 const title=Buffer.alloc(6*32);
 for(let n=0;n<13;n++){
  const id=rom[bank+0xa5a8+3*n],lines=[[]];
  if(n>=2&&n<4){check(id===2,'A52D title erase');continue;}
  if(id>=9){
   const value=text.get('E0008_00_155_a_'+String(id-1).padStart(2,'0'));
   check(value&&id<=11,'Translated prologue binding '+id);
   lines.splice(0,1,...eventLines(value).split('\n').map(row=>[...row].map(ch=>glyphFor(ch,map))));
  }else{
   let off=bank+rom.readUInt16LE(bank+0xa5df+id*2);
   for(let k=0;k<256;k++){
    const cmd=rom[off++];if(cmd===0)break;
    if(cmd===1)lines.push([]);else if(cmd===2)off++;else lines.at(-1).push(cmd);
   }
  }
  const page=n<2?title:Buffer.alloc(6*32);
  check(lines.length<=6,'A52D page height');
  lines.forEach((row,j)=>{
   const y=n<2?5*n:Math.floor((6-lines.length)/2)+j;
   check(row.length<=20,'A52D line width');
   row.forEach((g,i)=>page[y*32+Math.floor((20-row.length)/2)+i]=tile(g));
  });
  if(n===1||n>=4)pages.push(page);
 }
 check(pages.length===10&&glyphs.length<=256,'Prologue page and glyph budget');
 return {rocks:rockPairs(rom),crystal:chr.subarray(4096,4096+1280),poses:Buffer.from(records),sparkle:Buffer.from(sparkle),
  colors:Buffer.concat(palettes),letters:Buffer.concat(glyphs),pages:Buffer.concat(pages)};
}
export async function prologueHeader(rom,config){
 const data=await prologueData(rom,config);
 return Object.entries(data).map(([name,b])=>'static const uint8_t intro_'+name+'[]={'+[...b]+'};\n').join('');
}

// Event 49 moves the top two rocks onto one column one tick apart.
// Precompose only those consecutive OAM entries, first opaque dot wins.
export function rockPairs(rom){
 const id=rom[0x1410+3],p=16+59*8192+0x141a+192+16;
 check(id<64&&rom[0x3e10+3]===0,'DF50 stone dictionary and speed');
 const src=convertTiles(rom.subarray(0x1c010+256*id,0x1c110+256*id));
 const out=Buffer.alloc(8*96);
 for(let variant=0;variant<4;variant++){
  const tiles=[0,2,1,3].map(i=>{
   const a=p+(variant&1)*8+i*2;
   check(rom[a+1]===3,'Stone pose palette');
   return rom[a]-(variant&2?0:8);
  });
  check(tiles.every((v,i)=>v===variant*4+i),'Stone pose CHR');
  for(let front=0;front<2;front++)for(let y=0;y<17;y++)for(let col=0;col<2;col++){
   const dest=(variant*2+front)*96+(y>>3)*32+col*16+(y&7)*2;
   for(const line of [y-front,y-1+front]){
    if(line<0||line>=16)continue;
    const at=tiles[(line>>3)*2+col]*16+(line&7)*2,mask=~(out[dest]|out[dest+1]);
    out[dest]|=src[at]&mask;out[dest+1]|=src[at+1]&mask;
   }
  }
 }
 return out;
}

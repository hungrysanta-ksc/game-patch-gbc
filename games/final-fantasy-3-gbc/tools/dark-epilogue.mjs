// 3B/B5DF -> 1F/B146. Import the scroll calls, CHR and particle tables,
// never a recording of the starfield or of the translated pages.
import fs from 'node:fs/promises';
import {check} from './source.mjs';
import {stateCpu} from './state-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {convertTiles} from './map-assets.mjs';
import {cgbPalette} from './field-source.mjs';
import {fontMap,glyphFor,parseTsv} from './korean-text.mjs';
import {eventLines} from './battle-victory-source.mjs';

export async function epilogueData(rom,config){
 const bank=16+31*8192-0xa000,at=(pc,n)=>rom.subarray(bank+pc,bank+pc+n);
 const c=stateCpu(rom),m=c.m;
 c.banks=[30,31,62,63];
 c.a=1;c.call(0xa27d);
 const stars=convertTiles(Buffer.from(m.subarray(0x7575,0x75b5)));
 const dot=[...stars.subarray(48)];
 check(dot[10]===16&&dot.filter(Boolean).length===1,'B27A single dot');
 c.a=6;c.call(0xb340);m[0x7cfa]=48;
 const colors=[];
 for(let i=0;i<5;i++){
  // The two OBJ colors for tile #4 live beside the foreground ink.
  colors.push(cgbPalette([m[0x7cf7],m[0x7d08],m[0x7d10],m[0x7cfa],
   ...m.slice(0x7d07,0x7d0b),...m.slice(0x7d0f,0x7d13)]));
  c.a=0;c.call(0xa0c7);
 }
 const font=await fs.readFile(config.font),map=fontMap(font);
 const text=parseTsv(await fs.readFile(config.translationDir+'/story_mes_ko.txt','utf8'));
 const ink=[Buffer.alloc(16),...Array.from({length:4},(_,i)=>stars.subarray(i*16,i*16+16))];
 function tile(ch){
  const g=glyphFor(ch,map),b=Buffer.alloc(16);
  if(g===255)return 0;
  if(g>=256){
   for(let y=0;y<8;y++)b[2*y]=b[2*y+1]=font[(g-256)*8+y];
  }else{
   for(let n=0;n<5;n++){
    const d=at(0xa01b+n*6,6),pos=g*16-d.readUInt16LE(2);
    if(pos<0||pos>=16*d[4])continue;
    const a=16+d[5]*16384+(d.readUInt16LE(0)&16383)+pos;
    const chr=convertTiles(rom.subarray(a,a+16));
    // Font palette entries 2 and 3 share the high plane. Only #3
    // is ink. Copying the union would turn punctuation into squares.
    for(let y=0;y<16;y+=2)b[y]=b[y+1]=chr[y];
   }
  }
  check(b.some(Boolean),'Epilogue glyph '+g);
  const id=ink.findIndex(t=>t.equals(b));
  return id>=0?id:ink.push(b)-1;
 }
 // A773 and A837 each span two translation records.
 const groups={12:[1,2],13:[3],14:[4,5],15:[6],16:[7],2:[]};
 const pages=[Buffer.alloc(576)],selectors=[];
 for(let n=13;n<=18;n++){
  const [x,y,id]=at(0xa5a6+n*3,3),pointer=at(0xa5df+id*2,2).readUInt16LE();
  check(x===10&&y===8&&groups[id]&&pointer===[0xa773,0xa7e3,0xa837,0xa8ad,0xa901,0xa625][n-13],'B212 selector');
  selectors.push(id);
  const rows=groups[id].flatMap(v=>eventLines(text.get('E0101_01_335_a_0'+v)).split('\n'));
  check(rows.length<=12,'B239 row budget');
  const page=Buffer.alloc(576),stride=rows.length<=7?2:1;
  const top=Math.floor((17-(rows.length-1)*stride)/2);
  rows.forEach((row,j)=>{
   check(row.length<=20,'B212 line extent');
   page.set(Array.from(row,tile),32*(top+j*stride)+Math.floor((20-row.length)/2));
  });
  pages.push(page);
 }
 check(ink.length<=128,'Epilogue tile budget '+ink.length);
 const data={pages:Buffer.concat([...pages,Buffer.alloc(32)]),letters:Buffer.concat(ink),
  colors:Buffer.concat(colors),life:at(0xb4fa,16),speed:at(0xb50a,16),rng:physicalRng(rom),
  radius:Buffer.from(at(0xb51a,128).map(v=>v>>1)),sine:rom.subarray(0x21a90,0x21b90)};
 // B4C3 uses one's complement before B4E1, then negates the
 // product. Index the distinct operands once instead of multiplying
 // twice per particle on every tick. Only positions scale to 144 lines.
 const mag=[...new Set([...data.sine].map(n=>n<128?n:255-n))];
 const radii=[...new Set(data.radius)],offset=Buffer.alloc(256);
 data.radius.forEach((r,i)=>offset.writeUInt16LE(radii.indexOf(r)*mag.length,i*2));
 const angle=data.sine.map(n=>n<128?mag.indexOf(n):128+mag.indexOf(255-n));
 const polar=Buffer.from(radii.flatMap(r=>mag.map(v=>Math.round((v*r>>7)*3/5))));
 check(mag.length<=128&&polar.length<=5400,'B4E1 projection extent');
 return {data,selectors,projection:{angle,offset,polar}};
}
export async function epilogueHeader(rom,config){
 const {data:{sine,radius,...assets},projection}=await epilogueData(rom,config);
 const data={...assets,...projection};
 return Object.entries(data).map(([name,b])=>'static const uint8_t sky_'+name+'[]={'+[...b]+'};\n').join('');
}

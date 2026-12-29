// B5E4 -> 1F/BFFD -> A012. Build a dictionary of the original CHR
// and event records. No rendered frames or raw input text are shipped.
import fs from 'node:fs/promises';
import {check} from './source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {stateCpu} from './state-source.mjs';
import {cgbPalette} from './field-source.mjs';
import {convertTiles} from './map-assets.mjs';
import {fontMap,parseTsv,glyphFor} from './korean-text.mjs';

export async function staffRollData(rom,config){
 const c=stateCpu(rom),m=c.m;
 c.banks=[30,31,62,63];m[0x7cf6]=15;
 const source=(bank,addr,n)=>rom.subarray(16+bank*16384+(addr&16383),16+bank*16384+(addr&16383)+n);
 const read=(pc,n)=>source(15,pc,n);
 check(read(0xbffd,3).equals(Buffer.from([76,6,160]))&&read(0xa016,2).readUInt16LE()===0xb5b6,'B5E4 entry');
 const sub=(addr,a)=>{c.a=a;c.call(addr);};
 const chr=(pc,n)=>convertTiles(Buffer.from(m.slice(pc,pc+n)));
 const palette=(n,d=0)=>{
  sub(0xb340,n);for(let i=0;i<d;i++)sub(0xfa87,0);
  return cgbPalette(m.slice(0x7cf7,0x7d17));
 };
 const upload=n=>{
  const a=read(0xa01b+6*n,6);
  return convertTiles(source(a[5],a.readUInt16LE(),a[4]*16));
 };
 const assets={},core={};
 sub(0xa27d,2);
 assets.landscape=chr(0x7575,94*16);
 const cloudChr=upload(7),pairs=[],packets=[],offset=[];
 // The NES issues up to 58 OBJ at once in B616. Pair each column
 // inside a metasprite, baking NES flips only into the paired CHR.
 for(let id=0;id<11;id++){
  offset.push(packets.length);
  const parts=[];
  for(let p=read(0xb805+id*2,2).readUInt16LE();c.read(p)!==255;p+=4){
   const [y,t,a,x]=read(p,4);
   const tile=Buffer.alloc(16);
   for(let j=0;j<16;j++){
    let v=cloudChr[t*16+((a&128)?j^14:j)];
    if(a&64)v=parseInt(v.toString(2).padStart(8,'0').split('').reverse().join(''),2);
    tile[j]=v;
   }
   parts.push({x,y,pal:a&3,tile});
  }
  packets.push(0);const start=packets.length-1;
  while(parts.length){
   const t=parts.shift(),j=parts.findIndex(k=>k.y===t.y+8&&k.x===t.x&&k.pal===t.pal);
   const bottom=j<0?Buffer.alloc(16):parts.splice(j,1)[0].tile;
   const pair=Buffer.concat([t.tile,bottom]);
   let n=pairs.findIndex(v=>v.equals(pair));
   if(n<0)n=pairs.push(pair)-1;
   packets.push(t.y,n*2,t.pal,t.x);packets[start]++;
  }
 }
 assets.clouds=Buffer.concat(pairs);
 check(offset.at(-1)<256,'B805 paired objects');
 sub(0xa27d,4);
 const map=m.slice(0x7575,0x7975),terrain=Buffer.alloc(576),attrs=Buffer.alloc(576);
 // B7B0's 32x30 map. Choose cell centres for the 20x18 display,
 // preserving complete CHR and the actual attribute quadrant.
 for(let y=0;y<18;y++)for(let x=0;x<20;x++){
  const u=Math.floor((2*x+1)*4/5),v=Math.floor((2*y+1)*5/6);
  const tile=map[v*32+u],attr=map[960+(v>>2)*8+(u>>2)]>>((v&2)*2+(u&2))&3;
  check(tile<94,'B7B0 cell');terrain[32*y+x]=tile+1;attrs[32*y+x]=attr;
 }
 core.terrain=terrain;core.attrs=attrs;
 // B9E6 reuses 7675..76B3 that still contains map indices from
 // the B7B0 decode. B3EA consumes these fractions on its first
 // B413. A0BD resets B6 but leaves the respawn index B7 intact.
 m.set(physicalRng(rom),0x7be3);m[0xb6]=112;m[0xb7]=0;
 sub(0xb3ea,0);sub(0xa0bd,0);
 check(m[0xb7]===63&&m[0xb6]===0,'B9EF first particle phase');
 core.birth=Buffer.from(Array.from({length:63},(_,i)=>[m[0x75f5+i],m[0x7635+i],m[0x7675+i],m[0x7575+i],m[0x76b5+i]]).flat());
 core.metas=Buffer.from(packets);core.offset=Buffer.from(offset);
 core.cloud=read(0xb7a0,16);
 core.intro=Buffer.concat([palette(3),palette(1,1),palette(1),palette(2),...Array.from({length:4},(_,i)=>palette(2,i+1))]);
 core.gray=Buffer.concat([[3,0],[1,1],[1,0],[2,0]].map(([a,b])=>{palette(a,b);return cgbPalette(m.slice(0x7cf7,0x7d17).map(v=>v&48));}));
 core.remain=cgbPalette(read(0xb6ae,8));
 core.spark=cgbPalette(read(0xb69e,16));
 const font=await fs.readFile(config.font),lookup=fontMap(font);
 const names=parseTsv(await fs.readFile(config.translationDir+'/story_cha_ko.txt','utf8'));
 const name=id=>{check(names.has(id),'Missing cast binding '+id);return names.get(id);};
 const guest=[
  name('E0014_00_026_a_02')+' 공주',name('E0012_00_014_a_01')+' 할아버지',
  name('E0307_00_085_a_02'),'물의 무녀 '+name('E0064_00_094_a_04'),
  '4명의 '+name('E0069_00_097_a_02'),name('E0076_00_104_a_03')+' 왕자',
  '마도사 '+name('E0078_00_131_a_01'),name('E0081_00_142_a_01')+'와 '+name('E0081_00_142_a_04')
 ];
 const glyphs=[Buffer.alloc(16)],ids=new Map([[255,0]]),latin=upload(10),digits=upload(0);
 const tile=g=>{
  if(ids.has(g))return ids.get(g);
  let t;
  if(g>=256){
   t=Buffer.alloc(16);
   for(let i=0;i<8;i++)t[i*2]=t[i*2+1]=font[(g-256)*8+i];
  }else{
   const bytes=g>=128?digits:latin,offset=16*(g>=128?g-112:g-13);
   t=bytes.subarray(offset,offset+16);
  }
  check(t.length===16&&t.some(Boolean),'BA41 glyph '+g);
  ids.set(g,glyphs.length);glyphs.push(t);return glyphs.length-1;
 };
 core.numeral=Buffer.from([24,34,...Array.from({length:10},(_,i)=>128+i)].map(tile));
 const hangul=s=>[...s].map(ch=>tile(glyphFor(ch,lookup)));
 core.names=Buffer.from(['루네스','아르크','레피아','잉구스'].flatMap(hangul));
 const spans=[],pos=[];
 m[0x7ee2]=0;
 for(let p=0;p<30;p++){
  // BA41 imports each descriptor and executes the original $966A
  // name buffer expansion. Keep the 18-column stride of BA95.
  c.call(0xba41);
  pos.push(spans.length);
  for(let y=0;y<14;y++){
   let line=Array.from(m.slice(0x7900+32*y,0x7912+32*y)),x=line.findIndex(v=>v!==255);
   if(p>=1&&p<=8){
    if(y!==9)continue;
    check(x>=0,'Original guest row');
    line=hangul(guest[p-1]);x=(18-line.length)>>1;
   }else{
    if(x<0)continue;
    line=line.slice(x,line.findLastIndex(v=>v!==255)+1).map(tile);
   }
   check(x>=0&&x+line.length<=18,'BA95 row');
   spans.push(y,x,line.length,...line);
  }
  spans.push(255);
 }
 check(m[0x7ee2]===30&&glyphs.length<128,'BBA6 page count');
 core.page=Buffer.from(pos.flatMap(n=>[n&255,n>>8]));
 core.runs=Buffer.from(spans);assets.font=Buffer.concat(glyphs);
 // Only CHR that the seven poses in BF35 can address.
 const slots=[...new Set(read(0xbf35,36))];
 core.bodies=read(0xbf35,36).map(t=>slots.indexOf(t));
 core.staff=read(0xbfad,20);
 core.actors=read(0xbf5f,22);
 core.guests=read(0xbf75,8);
 core.weapon=read(0xbf8d,32);
 core.coord=Buffer.concat([read(0xbf7d,6),read(0xbf83,6)]);
 const jobs=[],paints=[];
 for(let i=0;i<22;i++){
  const item=source(23,0x9098+3*read(0xbfc2+i,1)[0],3);
  const raw=source(20,0x8000+672*i,672);
  const weapon=source(21,0xb000+16*item[1],64);
  jobs.push(convertTiles(Buffer.concat([...slots.map(t=>raw.subarray(t*16,t*16+16)),weapon])));
  paints.push(cgbPalette([15,...[0x9100,0x9200,0x9300].map(a=>source(0,a+item[2],1)[0])]));
 }
 assets.jobs=Buffer.concat(jobs);core.paints=Buffer.concat(paints);
 assets.guest=Buffer.concat([...read(0xbdd0,8),1].map(id=>convertTiles(source(20,0xba20+96*id,96))));
 core.credit=Buffer.concat([...Array.from({length:5},(_,d)=>palette(5,d)),...Array.from({length:5},(_,d)=>palette(7,d))]);
 assets.logo=upload(11);
 sub(0xa27d,1);assets.stars=chr(0x7575,64);
 sub(0xb340,7);m[0x7cfa]=48;core.night=cgbPalette(m.slice(0x7cf7,0x7cfb));
 core.emblem=read(0xba23,30).map(v=>v?v-224+5:0);
 check(slots.length===16&&assets.jobs.length===22*320,'BE3A pose range');
 return {core,assets};
}

export async function staffRollHeaders(rom,config){
 const {core,assets}=await staffRollData(rom,config);
 const block=(input,scope)=>Object.entries(input).map(([k,v])=>scope+'const uint8_t roll_'+k+'[]={'+[...v]+'};\n').join('');
 check(Object.values(assets).reduce((n,b)=>n+b.length,0)<16384,'DD graphics extent');
 return {assets:block(assets,''),code:block(core,'static ')+
  Object.entries(assets).map(([k,v])=>'extern const uint8_t roll_'+k+'['+v.length+'];\n').join('')};
}

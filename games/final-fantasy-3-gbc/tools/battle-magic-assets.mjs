import {motionRngTable} from './battle-motion-sprites.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
import {nativePartyTiles} from './battle-party-oam-source.mjs';
import {cgbPalette} from './field-source.mjs';
import {magicFrameAssets,magicFrameReference} from './battle-magic-frames.mjs';
import {check} from './source.mjs';
import {offset} from './render-budget-source.mjs';
// Run the original loaders. Keep the tile dictionaries, per-row jitter
// and vertical displacement only. Placement and timing belong to the GBC.
export function enemyWaveAssets(rom){
 const read=(bank,a,n)=>rom.subarray(offset(bank,a),offset(bank,a)+n);
 const flash=Buffer.concat([...read(0x32,0x804b,24)].map(v=>cgbPalette([15,v&63,15,15]).subarray(2,4)));
 const cycle=Buffer.concat([0,4,8].map(i=>cgbPalette(read(16,0x8bc9+i,4))));
 const shape=read(16,0x8d30,80),beam_y=[];
 function load(spell,body,pc,first,size){
  const {m}=initializedBattle(rom,{formation:377,rows:[0,0,0,0],terrain:0}),{c}=m;
  m.call(0xb469);m.call(0xb304);m.call(0xafd8);
  let tiles,ink,wait=0;
  const step=c.step.bind(c);
  c.step=function(){
   if(c.pc===pc){
    if(!wait){
     tiles=nativePartyTiles(m.ppu.bytes.subarray(first,first+size));
     ink=cgbPalette(m.ppu.bytes.subarray(0x3f1c,0x3f20));
    }else if(body===9){
     check(c.m[513]===76&&c.m[515]===120+wait*8,'8CE6 beam origin');
     beam_y.push(c.m[512]);
    }
    wait++;
   }
   step();
  };
  c.m[0x7e88]=spell;c.m[0x7e9d]=body;c.m[0x7e9a]=128;
  c.m[0x7e99]=c.m[0x7e9b]=240;c.m[0xcc]=1;c.m[0x52]=0;
  m.call(0xb15e);
  check(wait===(body===9?13:88)&&tiles.some(Boolean),'B15E wave waits');
  return {tiles,ink};
 }
 const sea=load(65,10,0xaef9,0x1490,48),beam=load(66,9,0x8be6,0x14c0,112);
 // 8D30 describes ten rows per stage. Pair adjacent rows exactly,
 // including the absent fourth cell of the two outer edges.
 const patterns=[],beam_index=[];
 for(let stage=0;stage<8;stage++){
  const rows=[...shape.subarray(stage*10,stage*10+10)].filter(v=>v!==255);
  check(rows.length%2===0,'Unpaired 8D30');
  for(let j=0;j<10;j+=2)for(let x=0;x<4;x++){
   const pair=Buffer.alloc(32);
   for(let h=0;h<2;h++){
    const kind=rows[j+h];if(kind===undefined)continue;
    const edge=kind===0||kind===3;if(edge&&x===3)continue;
    for(let y=0;y<8;y++)for(let p=0;p<2;p++)
     pair[h*16+y*2+p]=beam.tiles[((edge?0:3)+x)*16+(kind>=2?7-y:y)*2+p];
   }
   if(!pair.some(Boolean)){beam_index.push(255);continue;}
   let id=patterns.findIndex(t=>t.equals(pair));if(id<0)id=patterns.push(pair)-1;
   beam_index.push(id*2);
  }
 }
 const sea_x=[],sea_tiles=[];
 for(const seed of [0,2]){
  const jitter=[...motionRngTable(rom,seed).subarray(0,13)].map(v=>v&7);
  for(let r=0;r<13;r+=2){
   const min=Math.min(jitter[r],jitter[r+1]??7),pair=Buffer.alloc((r===12?3:4)*32);
   sea_x.push(min);
   for(let h=0;h<2&&r+h<13;h++)for(let x=0;x<24;x++){
    const dx=x+jitter[r+h]-min;
    for(let p=0;p<16;p++){
     const bit=(sea.tiles[(2-(x>>3))*16+p]>>(x&7))&1;
     pair[(dx>>3)*32+h*16+p]|=bit<<(7-(dx&7));
    }
   }
   sea_tiles.push(pair);
  }
 }
 check(patterns.length<=32&&Buffer.concat(sea_tiles).length===1728,'Wave VRAM lease');
 return {flash,cycle,beam_y,beam_index,beam_tiles:Buffer.concat(patterns),beam_ink:beam.ink,
  sea_x,sea_tiles:Buffer.concat(sea_tiles),sea_ink:sea.ink};
}
// 2F/AFE7 selects a separate sprite request after removing the monster.
// BE01 consumes just tiles 49/4A, two eight-byte tables and palette BB.
export function ordinaryVideoHeader(rom){
 const {m}=initializedBattle(rom,{formation:3,rows:[0,1,0,1],terrain:0}),c=m.c;
 const tiles=id=>{
  c.a=id;m.call(0xa1b3);
  return nativePartyTiles(m.ppu.bytes.subarray(0x1490,0x14b0));
 };
 const toad=tiles(11),mini=tiles(12);
 c.banks=[0x32,0x33,0x3e,0x3f];c.m[0x7cf6]=0x19;c.a=0xbb;m.call(0xa440);
 const palette=cgbPalette(m.ppu.bytes.subarray(0x3f1c,0x3f20));
 const at=offset(0x33,0xbde9),dy=rom.subarray(at,at+8),steps=rom.subarray(at+16,at+24);
 check(toad.some(Boolean)&&mini.some(Boolean)&&!toad.equals(mini)&&palette.length===8&&
       steps.every(n=>n===73||n===74)&&dy.reduce((a,b)=>a+b,0)%256===0,'BE01 form sprite requests and displacement');
 // 33/B954 branches by target side. A confused monster can reach
 // B994 with attack 61, which has its own B589 tiles and A440 palette.
 c.m[0x7e88]=61;m.call(0xaf6f);m.call(0xb589);c.a=c.m[0x7e8d];m.call(0xa440);
 const quake_tiles=nativePartyTiles(m.ppu.bytes.subarray(0x1490,0x1550));
 const quake_palette=cgbPalette(m.ppu.bytes.subarray(0x3f1c,0x3f20));
 return Object.entries({toad,mini,palette,dy,steps,quake_tiles,quake_palette,...enemyWaveAssets(rom)}).map(([k,v])=>'static const uint8_t form_'+k+'[]={'+[...v]+'};\n').join('');
}
// Immutable graphics requests 07/08 and palette, not composed animation frames.
export function magicAssets(rom){
 const a=magicFrameAssets(rom),{m}=initializedBattle(rom,{formation:3,rows:[0,1,0,1],terrain:0}),c=m.c,records=[];
 c.banks=[0x32,0x33,0x3e,0x3f];c.m[0x7cf6]=0x19;
 for(let spell=0;spell<88;spell++){
  c.m[0x7e88]=spell;m.call(0xaf6f);m.call(0xb589);c.a=c.m[0x7e8d];m.call(0xa440);
  records.push(Buffer.concat([nativePartyTiles(m.ppu.bytes.subarray(0x1490,0x1690)),cgbPalette(m.ppu.bytes.subarray(0x3f1c,0x3f20)),a.properties.subarray(spell*3,spell*3+3)]));
 }
 return {records,header:a.header,source:{...a.source,graphics:'33/B589 requests 07/08; PPU 1490..1690 after both loads',palette:'33/A440 using 7E8D; PPU 3F1C..3F20',recordBytes:523}};
}
// Geometry-free tile dictionary. Original RLE/sequence execution still chooses
// cells, coordinates, target order and holds at runtime; no scene/OAM movies.
export function magicResidentAssets(rom,original=magicAssets(rom)){
 const source=magicFrameAssets(rom),templates=new Map(),records=[],banks=[];let chunks=[],used=0;
 for(let spell=0;spell<88;spell++){
  const program=source.sequences[spell],reachable=[];for(let i=1;i<program.length;){let code=program[i++];if(code===255)code=program[i++];reachable.push(code&127);}
  const codes=[...new Set(reachable)],patterns=[],lookup=new Map(),frames=[];
  for(const code of codes){
   if(!templates.has(code))templates.set(code,magicFrameReference(rom,{code,vertical:0,enemy:0,back:0,x:80,y:80,properties:0,magic:0}).template);
   const o=templates.get(code),row=[code];
   for(let pair=0;pair<18;pair++){
    const bytes=Buffer.alloc(32),cell=Math.floor(pair/6)*12+pair%6;
    for(let half=0;half<2;half++){const at=(cell+half*6)*4,t=o[at+1],flags=o[at+2];if(!t)continue;
     const tile=original.records[spell].subarray((t-73)*16,(t-72)*16);
     for(let y=0;y<8;y++)for(let x=0;x<8;x++){const sy=flags&128?7-y:y,bit=flags&64?x:7-x;for(let plane=0;plane<2;plane++)bytes[half*16+y*2+plane]|=((tile[sy*2+plane]>>bit)&1)<<(7-x);}
    }
    if(!bytes.some(v=>v)){row.push(255);continue;}
    const key=bytes.toString('hex');if(!lookup.has(key)){lookup.set(key,patterns.length);patterns.push(bytes);}row.push(lookup.get(key));
   }frames.push(Buffer.from(row));
  }
  check(patterns.length<=32,'Resident magic pool capacity');
  const prefix=Buffer.concat([original.records[spell].subarray(512,521),Buffer.from([frames.length]),...frames]),offset=(prefix.length+15)&~15;
  const bytes=Buffer.concat([prefix,Buffer.alloc(offset-prefix.length),...patterns]);check(!(bytes.length&15),'Resident record alignment');
  if(used+bytes.length>16384){banks.push(Buffer.concat(chunks));chunks=[];used=0;}
  records.push({spell,bank:66+banks.length,offset:used,patterns:used+offset,bytes:patterns.length*32,frames:codes.length});chunks.push(bytes);used+=bytes.length;
 }
 banks.push(Buffer.concat(chunks));check(banks.length<=4,'Resident magic bank reservation');
 const header='#include <stdint.h>\ntypedef struct {const uint8_t *data,*patterns;uint16_t bytes;uint8_t bank;} MagicAsset;\n'+banks.map((_,i)=>'extern const uint8_t magic_resources'+i+'[];').join('\n')+'\nstatic const MagicAsset magic_assets[]={'+records.map(r=>'{magic_resources'+(r.bank-66)+'+'+r.offset+',magic_resources'+(r.bank-66)+'+'+r.patterns+','+r.bytes+','+r.bank+'}').join(',')+'};\n';
 return {banks,records,header,source:'33/B589 loads 07/08 once; B711 selects resident cells. Lossless 8x16 dictionary, shared whole-pair flips, no runtime frame pixels.'};
}

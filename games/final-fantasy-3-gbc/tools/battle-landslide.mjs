import {check} from './source.mjs';
import {offset} from './render-budget-source.mjs';
import {magicAssets} from './battle-magic-assets.mjs';
import {battleCpu} from './battle-placement-source.mjs';

// B589 and A440 give CHR and palette. B9CE contains two shapes which
// BA95 lays over the same 2x3 frame. Store vertical pairs, including
// transparent halves. The two small columns start one row apart.
export function landslideAssets(rom){
 const tile=offset(0x33,0xb9ce),table=rom.subarray(tile,tile+24);
 const frame=rom.readUInt16LE(offset(0x32,0x91cb)),at=offset(0x32,frame);
 for(let i=0;i<6;i++){
  const q=at+i*4;
  check(rom[q]===((8*(i>>1)-1)&255)&&!rom[q+2]&&rom[q+3]===8*(i&1),'BA95 2x3 cell geometry');
 }
 const {records}=magicAssets(rom);
 check(!table[6]&&!table[11],'BAE9 small projectile corners');
 const cells=[0,2,1,3,4,6,5,11,7,9,8,10];
 const patterns=r=>Buffer.concat(cells.map(k=>{
  const id=table[k];
  if(!id)return Buffer.alloc(16);
  check(id>=73&&id<=82,'BAE9 tile bound');
  return r.subarray(16*(id-73),16*(id-72));
 }));
 // B9E6 shares motion and cell ordering, but B589 selects CHR by spell.
 return {slide_tiles:patterns(records[87]),slide_palette:records[87].subarray(512,520),
  meteor_tiles:patterns(records[2]),meteor_palette:records[2].subarray(512,520),slide_cells:table.subarray(0,12),
  slide_origin:table.subarray(12,18),slide_start:table.subarray(18)};
}
export function landslideHeader(rom){
 return Object.entries(landslideAssets(rom)).map(([n,b])=>'static const uint8_t '+n+'[]={'+[...b]+'};\n').join('');
}

export function landslideReference(rom,table,seed,back){
 const c=battleCpu(rom,0x19),m=c.m,frames=[];
 m[0x90]=seed;m[0x7e9a]=64;m[0x78c3]=back?0x88:0;m.set(table,0x7be3);
 const step=c.step.bind(c);
 c.step=function(){
  if(this.pc===0xf8c5){this.pc=((this.pop()|this.pop()<<8)+1)&65535;return;}
  if(this.pc===0xba8d)frames.push(Buffer.from(m.subarray(0x200,0x2a0)));
  step();
 };
 c.call(0xb9ef);
 check(frames.length===64&&m[0xc9]===1,'BA01 sound and BA07 cadence');
 return {frames,finalCursor:m[0x90]};
}

import {initializedBattle} from './battle-transition-source.mjs';
import {nativePartyTiles} from './battle-party-oam-source.mjs';
import {offset} from './render-budget-source.mjs';
import {cgbPalette} from './field-source.mjs';
import {check} from './source.mjs';

// 2F/B1C1 -> 33/AA15. $91D7 is in the low half of the animation bank pair.
export function jumpAssets(rom){
 const {m}=initializedBattle(rom,{formation:3,rows:[0,1,0,1],terrain:0}),c=m.c;
 c.a=10;m.call(0xa1b3);
 const tiles=nativePartyTiles(m.ppu.bytes.subarray(0x1490,0x14f0));
 c.banks=[0x32,0x33,0x3e,0x3f];c.m[0x7cf6]=0x19;c.a=0xfd;m.call(0xa440);
 const palette=cgbPalette(m.ppu.bytes.subarray(0x3f1c,0x3f20));
 const shape=rom.subarray(offset(0x32,0x91d7),offset(0x32,0x91d7)+24);
 const y=rom.subarray(offset(0x33,0xaaa6),offset(0x33,0xaaa6)+4);
 check(tiles.length===96&&tiles.some(Boolean)&&palette.length===8&&y.every((v,i)=>v===44+i*28),'Jump CHR/palette and landing rows');
 return Object.entries({tiles,palette,shape,y}).map(([k,v])=>'static const uint8_t jump_'+k+'[]={'+[...v]+'};\n').join('');
}

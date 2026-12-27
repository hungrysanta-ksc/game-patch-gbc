import {initializedBattle} from './battle-transition-source.mjs';
import {nativePartyTiles} from './battle-party-oam-source.mjs';
import {cgbPalette} from './field-source.mjs';
import {check} from './source.mjs';

// 33/A92B, A988 and AB27 each select a BF1E graphics bank and A440 palette.
// Retain every tile in the animation tables (4, 4 and 16 tiles respectively).
export function jobVideoHeader(rom){
 const tiles=[],palettes=[];
 const {m}=initializedBattle(rom,{formation:3,rows:[0,1,0,1],terrain:0}),c=m.c;
 c.banks=[0x32,0x33,0x3e,0x3f];c.m[0x7cf6]=0x19;
 for(let id=0;id<3;id++){
  c.a=[0xe5,0xf1,0xbb][id];m.call(0xa440);
  palettes.push(cgbPalette(m.ppu.bytes.subarray(0x3f1c,0x3f20)));
  c.a=id;m.call(0xbf1e);
  tiles.push(nativePartyTiles(m.ppu.bytes.subarray(0x1490,id===2?0x1590:0x14d0)));
 }
 check(tiles.every(t=>t.some(Boolean))&&palettes.every(p=>p.length===8),'Job graphics and palettes');
 return 'static const uint8_t job_fx_tiles[]={'+[...Buffer.concat(tiles)]+'};\nstatic const uint8_t job_fx_palettes[]={'+[...Buffer.concat(palettes)]+'};\n';
}

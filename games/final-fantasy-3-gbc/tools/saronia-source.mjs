import {check} from './source.mjs';
import {sleepPalette} from './ur-town.mjs';
import {fireWarpAssets} from './world-source.mjs';

// D2/D3 on the bedroom's actual 3A/9091 palette. Generic inn rows
// have a different colour progression, even for equal fade lengths.
export function saroniaHeader(rom){
 const {cuts,bytes}=sleepPalette(rom,256+23);
 check(cuts[1]===2*cuts[0]&&bytes.length===32*cuts[1],'D3AF castle palette');
 const doga=sleepPalette(rom,256+57);
 check(doga.cuts[1]===2*doga.cuts[0]&&doga.bytes.length===32*doga.cuts[1],'D3AF mansion palette');
 // C9 hides the party in 217. D2 fades the room before DC takes over.
 // There is no D3 to consume the second half of this palette.
 const cloud=sleepPalette(rom,256+217),home=sleepPalette(rom,253);
 const {tiles,index,tail}=fireWarpAssets(rom,8,true);
 return '#define CASTLE_STEPS '+cuts[0]+'u\nstatic const uint8_t castle_palette[]={'+bytes.join()+'};\n'+
  '#define HOME_STEPS '+home.cuts[0]+'u\nstatic const uint8_t home_palette[]={'+home.bytes.subarray(0,32*home.cuts[0]).join()+'};\n'+
  '#define CLOUD_STEPS '+cloud.cuts[0]+'u\nstatic const uint8_t cloud_palette[]={'+cloud.bytes.subarray(0,32*cloud.cuts[0]).join()+'};\n'+
  'static const uint8_t cloud_tiles[]={'+[...tiles]+'},cloud_tail[]={'+tail+'};\nstatic const uint16_t cloud_index[]={'+index+'};\n'+
  '#define MANSION_STEPS '+doga.cuts[0]+'u\nstatic const uint8_t mansion_palette[]={'+doga.bytes.join()+'};\n';
}

import {check} from './source.mjs';
import {sleepPalette} from './ur-town.mjs';

// D2/D3 on the bedroom's actual 3A/9091 palette. Generic inn rows
// have a different colour progression, even for equal fade lengths.
export function saroniaHeader(rom){
 const {cuts,bytes}=sleepPalette(rom,256+23);
 check(cuts[1]===2*cuts[0]&&bytes.length===32*cuts[1],'D3AF castle palette');
 return '#define CASTLE_STEPS '+cuts[0]+'u\nstatic const uint8_t castle_palette[]={'+bytes.join()+'};\n';
}

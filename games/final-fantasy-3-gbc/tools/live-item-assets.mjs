import fs from 'node:fs/promises';
import {itemAssets} from './battle-item-assets.mjs';
import {addTextAssets} from './korean-text.mjs';
import {originalActionFlow} from './battle-action-source.mjs';
export async function liveItemAssets(rom,config,dir,episode){
 const {text}=await addTextAssets(rom,{groups:{},provenance:[]},config,{verify:false});
 const a=await itemAssets(rom,text,originalActionFlow(rom).menuTiles,config,{live:true,episode}),files=[];
 if(episode){
  a.flags[episode.slot]=a.flags[episode.presetId];
  for(let j=0;j<22;j++)a.usable[j*256+episode.slot]=a.usable[j*256+episode.presetId];
 }
 for(let bank=200;bank<=202;bank++){
  const arrays={['live_item_names'+bank]:a.names.subarray((bank-200)*16384,(bank-199)*16384)};
  if(bank===202)Object.assign(arrays,{live_item_widths:a.widths,live_item_base:a.base,live_item_digits:a.digits,live_item_properties:a.flags,live_item_usable:a.usable});
  const f=dir+'/live-items'+bank+'.c';await fs.writeFile(f,'#pragma bank '+bank+'\n#include <stdint.h>\n'+Object.entries(arrays).map(([n,b])=>'const uint8_t '+n+'[]={'+[...b]+'};').join('\n'));files.push(f);
 }
 await fs.writeFile(dir+'/live-item-assets.h','extern const uint8_t live_item_names200[],live_item_names201[],live_item_names202[],live_item_widths[],live_item_base[],live_item_digits[],live_item_properties[],live_item_usable[];\n');
 return files;
}

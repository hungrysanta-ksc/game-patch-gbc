import fs from 'node:fs/promises';
import {check} from './source.mjs';

// B909 loads one 64-byte source block per eight shifts. Keep the shared
// raw art with the map reader, and each direction's selectors in the same
// bank as its inner loop. No per-frame bitmap or retained WRAM plane.
export async function summitPlanes(dir,groups){
 const files=[],header=[],shared=[];
 const data=(name,v)=>'const uint8_t '+name+'[]={'+v.join()+'};';
 const emit=async(i,body)=>{
  const file=dir+'/summit-entry'+i+'.c';
  await fs.writeFile(file,['#pragma bank '+(250+i),'#include <stdint.h>',...body,
   '#include "dragon-rows.inc"',''].join('\n'));
  files.push(file);
 };
 for(const [g,pair] of groups.entries()){
  const chunks=g?36:28;
  check(pair.length===2&&pair[0].raw.equals(pair[1].raw)&&pair[0].palette.equals(pair[1].palette),'Summit shared CHR and colors');
  shared.push(data('summit_raw'+g,pair[0].raw));
  header.push('extern const uint8_t summit_raw'+g+'[];','static '+data('summit'+g+'_pal',pair[0].palette));
  for(const [side,b] of pair.entries()){
   const i=2*g+side,key='summit'+i;
   check(b.index.length===chunks+1&&b.index.at(-1)===b.code.length&&b.fall.readUInt16LE(2*chunks)===b.fall.length,'Summit shift bounds');
   check(b.luts.length+b.code.length+b.fall.length<=16128,'Summit selector bank');
   header.push('static const uint16_t '+key+'_index[]={'+b.index+'};',
    'extern const uint8_t '+key+'_rise[], '+key+'_fall[];',
    'void ff3_'+key+'_rows(uint8_t,uint8_t,const uint8_t*) BANKED;');
   shared.push(data('summit_updates'+i,b.updates));
   await emit(i,[data(key+'_rise',b.code),data(key+'_fall',b.fall),data(key+'_luts',b.luts),
    '#define SUMMIT_ROWS','#define ff3_dragon_rows ff3_'+key+'_rows',
    '#define dragon_luts0 '+key+'_luts','#define dragon_luts1 '+key+'_luts']);
  }
 }
 await emit(4,[...shared,'#define SUMMIT_MAP','#define ff3_dragon_map ff3_summit_map']);
 header.push('void ff3_summit_map(uint8_t,uint8_t,uint8_t,uint8_t) BANKED;','');
 await fs.writeFile(dir+'/summit-planes.h',header.join('\n'));
 return files;
}

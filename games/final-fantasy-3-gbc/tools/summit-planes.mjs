import fs from 'node:fs/promises';
import {check} from './source.mjs';

// B909 loads one 64-byte source block per eight shifts. Keep the shared
// raw art with the map reader, and each direction's selectors in the same
// bank as its inner loop. No per-frame bitmap or retained WRAM plane.
export async function summitPlanes(dir,groups,finalPalette){
 const files=[],header=[],shared=[];
 const data=(name,v)=>'const uint8_t '+name+'[]={'+v.join()+'};';
 const emit=async(i,body)=>{
  const file=dir+'/summit-entry'+i+'.c';
  await fs.writeFile(file,['#pragma bank '+(250+i),'#include <stdint.h>',...body,
   '#include "dragon-rows.inc"',''].join('\n'));
  files.push(file);
 };
 if(finalPalette)header.push('static '+data('final_cloud_pal',finalPalette));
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

// Of the four crystals only two callers pass B469's layout 9 and
// bit 6 together. They share B909's table of 8-bit spatial selectors.
// Each compiler pass extends the dictionary; previous indices stay live.
export async function guardianPlanes(dir,groups){
 const file=dir+'/guardian-entry.c',header=[],stream=[];
 const luts=groups[1][1].luts;
 let bytes=0;
 const put=(name,v)=>{
  stream.push('const uint8_t '+name+'[]={'+v.join()+'};');
  bytes+=v.length;
 };
 put('guardian_luts',luts);
 for(const [g,pair] of groups.entries()){
  const chunks=g?13:9;
  check(pair.length===2&&pair[0].raw.equals(pair[1].raw)&&pair[0].palette.equals(pair[1].palette),'Guardian shared CHR and palette');
  put('guardian_raw'+g,pair[0].raw);
  header.push('extern const uint8_t guardian_raw'+g+'[];',
   'static const uint8_t guardian'+g+'_pal[]={'+pair[0].palette.join()+'};');
  for(const [side,b] of pair.entries()){
   const i=2*g+side,key='guardian'+i;
   check(luts.subarray(0,b.luts.length).equals(b.luts),'Guardian LUT prefix');
   check(b.index.length===chunks+1&&b.index.at(-1)===b.code.length&&b.fall.readUInt16LE(2*chunks)===b.fall.length,'Guardian shift bounds');
   header.push('static const uint16_t '+key+'_index[]={'+b.index+'};',
    'extern const uint8_t '+key+'_rise[], '+key+'_fall[];');
   put(key+'_rise',b.code);put(key+'_fall',b.fall);put('guardian_updates'+i,b.updates);
  }
 }
 check(bytes<=15872,'Guardian selector bank');
 await fs.writeFile(file,['#pragma bank 149','#include <stdint.h>',...stream,
  '#define GUARDIAN_MAP','#define ff3_dragon_rows ff3_guardian_rows','#define ff3_dragon_map ff3_guardian_map',
  '#define dragon_luts0 guardian_luts','#define dragon_luts1 guardian_luts','#include "dragon-rows.inc"',''].join('\n'));
 header.push('void ff3_guardian_rows(uint8_t,uint8_t,const uint8_t*) BANKED;',
  'void ff3_guardian_map(uint8_t,uint8_t,uint8_t,uint8_t) BANKED;','');
 await fs.writeFile(dir+'/guardian-planes.h',header.join('\n'));
 return file;
}

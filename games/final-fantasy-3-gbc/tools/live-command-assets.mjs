import fs from 'node:fs/promises';
import {check,hash} from './source.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
import {sourceInitialState} from './state-source.mjs';
import {statusCastTables} from './battle-status-cast-source.mjs';
import {itemUseTables,sourceSpellEligibility} from './battle-item-use-source.mjs';
// B953 reads the same class mask as B8FD. Only expose ordinary casts
// with both an action renderer and a resident four-cell selection label.
export function learnedSpellAssets(rom){
 const {tables:{spells,equipment}}=itemUseTables(rom),rows=[];
 for(const id of [37,43]){
  const p=spells.subarray(id*8,id*8+8),at=3*(p[7]&127);
  check(liveStatusMagic(rom)[id]&&(p[5]&24)&&!(p[5]&64)&&at+3<=equipment.length,'Ordinary manual spell '+id);
  for(let job=0;job<22;job++){
   const usable=!!(equipment[at+2-(job>>3)]&(1<<(job&7)));
   check(usable===!!sourceSpellEligibility(rom,id,job),'B8FD spell class '+id+'/'+job);
  }
  rows.push(id,p[5],...equipment.subarray(at,at+3));
 }
 return 'static const uint8_t live_learned_spells[]={'+rows+'};\n';
}
import {liveItemMacro} from './rpg-catalog.mjs';
// Integration capability, not source spell eligibility: these paths
// have complete ordinary-body rendering and privately bound Korean messages.
// Keep other callers explicit errors until their presentation is implemented.
export function liveStatusMagic(rom){const {properties}=statusCastTables(rom);return Buffer.from(Array.from({length:88},(_,i)=>+((([33,40,44].includes(i)&&properties[i*8+4]>=4&&properties[i*8+4]<=7)||([28,37,43].includes(i)&&properties[i*8+4]===0))&&properties[i*8+6]===0)));}
// A400's enemy records are immutable initial properties (no chosen actions,
// RNG outcomes or presentation frames). The native battle owns every later
// HP/status/action write. Canonical party data is never taken from this probe.
import {cgbPalette} from './field-source.mjs';
import {offset} from './render-budget-source.mjs';
import {magicAssets} from './battle-magic-assets.mjs';
export async function liveCommandAssets(rom,gen,profiles){
 const state=sourceInitialState(rom),groups=new Map(),descriptors=[],proof=[];
 for(const p of profiles){const [formation,...rest]=p.key,counts=rest.slice(0,4),back=!!rest[4];
  const {m}=initializedBattle(rom,{formation,counts,back,rows:[0,0,0,0],terrain:0,partyState:state}),c=m.c;
  const records=Buffer.concat([Buffer.from(c.m.subarray(0x7675,0x7875)),Buffer.from(c.m.subarray(0x7ec4,0x7ecc))]),flags=(c.m[0x7d68]>>7)|((c.m[0x7d68]&64)<<1);
  // Source indices must match the spatial catalog; do not attach a record to
  // a different image simply because its monster ID occurs elsewhere.
  check(Buffer.from(c.m.subarray(0x7da7,0x7daf)).equals(Buffer.from(p.types)),'Enemy property/spatial slot identity');
  for(let i=0;i<8;i++)if(p.types[i]!==255)check((records[i*64+44]&135)===(128|i),'Enemy property slot flags');
  const bank=121+Math.floor((p.profile-4)/24),name='live_enemy_records'+p.profile;
  if(!groups.has(bank))groups.set(bank,[]);groups.get(bank).push({name,records});descriptors.push({name,bank,flags});proof.push({profile:p.profile,bank,source:'31/A400,A4F6..A65D',sha256:hash(records)});
 }
 const files=[];for(const [bank,rows]of groups){const file=gen+'/live-command'+bank+'.c';await fs.writeFile(file,'#pragma bank '+bank+'\n#include <stdint.h>\n'+rows.map(({name,records})=>'const uint8_t '+name+'[]={'+[...records]+'};').join('\n'));files.push(file);}
 await fs.writeFile(gen+'/live-command-assets.h','#include <stdint.h>\ntypedef struct {const uint8_t *records;uint8_t bank,flags;} LiveCommandAsset;\n#define LIVE_COMMAND_PROFILES '+profiles.length+'\n'+descriptors.map(d=>'extern const uint8_t '+d.name+'[];').join('\n')+'\nstatic const LiveCommandAsset live_command_assets[]={'+descriptors.map(d=>'{'+[d.name,d.bank,d.flags]+'}').join(',')+'};\n');
 // 33/B589, A440. Only patterns 49..54 and OBJ palette 3, no recorded frames.
 const {records}=magicAssets(rom),quake=records[7],spiral=records[22];
 // B385 uses the sine routine through the original RAM bank switch and
 // B413's actor-specific launch angles. No recorded trajectories or frames.
 const {m}=initializedBattle(rom,{formation:3,terrain:0,rows:[0,0,0,0]});
 m.call(0xb469);m.call(0xb304);m.call(0xafd8);
 const sine=Array.from({length:256},(_,i)=>{m.c.x=i;m.call(0x7ee3);return m.c.a;});
 const at=offset(0x33,0xb413),angles=rom.subarray(at,at+4);
 check(sine[64]===127&&sine[192]===129&&angles[0]===115,'Original sine and vector tables');
 // 33/B5BB and A440. Two original 8x8 columns become two native
 // 8x16 tiles. The inverted bottom reuses them with vertical flip.
 m.c.banks=[0x32,0x33,0x3e,0x3f];m.c.m[0x7cf6]=0x19;m.c.a=0xb1;m.call(0xa440);
 const shield=records[37].subarray(384,448);
 check(records.every(b=>shield.equals(b.subarray(384,448))),'B589 shared reflect patterns');
 const start=offset(0x32,0x9453);
 const reflect={reflect_oam:rom.subarray(start,start+64),reflect_palette:cgbPalette(m.ppu.bytes.subarray(0x3f1c,0x3f20)),
  reflect_tiles:Buffer.concat([0,2,1,3].map(i=>shield.subarray(i*16,i*16+16)))};
 await fs.writeFile(gen+'/reflect-assets.h',Object.entries(reflect).map(([name,b])=>'static const uint8_t '+name+'[]={'+[...b]+'};\n').join(''));
 const arrays={spiral_sine:sine,spiral_angles:angles,spiral_tiles:spiral.subarray(0,32),spiral_palette:spiral.subarray(512,520)};
 await fs.writeFile(gen+'/spiral-assets.h',Object.entries(arrays).map(([name,b])=>'static const uint8_t '+name+'[]={'+[...b]+'};\n').join(''));
 await fs.writeFile(gen+'/quake-assets.h','static const uint8_t quake_tiles[]={'+[...quake.subarray(0,192)]+'};\nstatic const uint8_t quake_palette[]={'+[...quake.subarray(512,520)]+'};\n');
 await fs.appendFile(gen+'/live-command-assets.h',liveItemMacro(rom)+'static const uint8_t live_status_magic[]={'+[...liveStatusMagic(rom)]+'};\n');
 await fs.writeFile(gen+'/../live-command-resources.json',JSON.stringify({scope:'Original initial enemy properties; live party and all action results are runtime state',profiles:proof,statusMagic:{source:'30/98C0+id*8 effect/animation; renderer enemy-to-party ordinary body',ids:[...liveStatusMagic(rom)].flatMap((v,i)=>v?[i]:[])}},null,2));return files;
}

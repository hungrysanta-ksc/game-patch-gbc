import fs from 'node:fs/promises';
import {check} from './source.mjs';
import {deathOwnership,deathCells,deathBounds,deathStamps,deathCapacity} from './battle-death-resources.mjs';
import {DeathPool,maskBanks} from './death-pool.mjs';
import {sourceDeath} from './battle-command-source.mjs';
// The hardware reader selects the physical bank separately. Its pointer
// index is the logical mask page, including the overflow banks.
export function maskDirectory(names){
 const pages=[];
 for(const name of names){
  const match=/^death_mask_(\d+)$/.exec(name);
  check(match&&+match[1]<maskBanks.length&&!pages[+match[1]],'Invalid death mask page '+name);
  pages[+match[1]]=name;
 }
 check(pages.length&&pages.length===names.length,'Missing death mask page');
 return 'static const uint8_t*const death_masks[]={'+pages.join(',')+'};';
}
// BB94 advances a row through 26 positions. The end stamp can
// still expose a gap, so preserve the last excursion beyond its ink.
// Intern each column independently of the formation and the victim.
export function deathBandTable(sets){
 const ids=[],bands=[],lookup=new Map();
 for(const {source} of sets){
  check(source.length===10240,'Death stamp pair length');
  for(const back of [0,1])for(let x=0;x<20;x++){
   let first=26,after=0,tail=0;
   for(let i=25;i>=0;i--){
    const offset=back*5120+(back?6+i:25-i)*160+x;
    let all=255,any=0;
    for(let y=0;y<8;y++){
     const mask=source[offset+20*y];
     all&=mask;any|=mask;
    }
    if(all!==255)first=i;
    if(i===25)tail=any;
    else if(!after&&(any&~tail))after=i+1;
   }
   const key=first<<16|after<<8|tail;
   if(!lookup.has(key)){
    check(lookup.size<256,'BB94 column dictionary full');
    lookup.set(key,lookup.size);bands.push(first,after,tail);
   }
   ids.push(lookup.get(key));
  }
 }
 return 'static const uint8_t wipe_indices[]={'+ids.join(',')+'};\n'+
  'static const uint8_t wipe_bands[]={'+bands.join(',')+'};\n';
}

export async function deathAssets(rom,gen,profiles,journey=false,worldRoute=false,paired=false){
 const shared=paired?new DeathPool():null;
 const generated=[],rows=[],decl=[],proof=[],banks=[],traces=[false,true].map(back=>sourceDeath(rom,back).trace.filter((_,i)=>!(i&1)).slice(0,37)),stampSets=new Map();
 // Append byte-addressed stencils after aligned encounter DMA sources.
 // Each bank remains independently addressable, with no extra ROM0 code.
 if(worldRoute&&!paired)for(const {bank,bytes} of profiles){
  let page=banks.find(b=>b.bank===bank);
  if(!page){page={bank,bytes:0,lines:[]};banks.push(page);}
  page.bytes+=bytes;
 }
 // Stamps use bank + pointer, with no DMA alignment requirement. Place
 // each 10 KiB pair after a small immutable party/plane/terrain asset.
 // This frees 32..41 for aligned encounter pages. Byte-addressed
 // cells can also follow code in the small animation banks. Leave
 // 4 KiB for code in each and let the linker check actual occupancy.
 if(worldRoute&&!paired)for(const bank of [44,45,46,47,48,52,56,57,58])
  banks.push({bank,bytes:4096,lines:[]});
 const stampBanks=worldRoute?[17,18,19,20,21,22,23,24,25,26,27,28,196,197,198]:[32,33,34,35,36,37,38,39,40,41,196,197,198];
 let dedicated=0;
 // Alternate views share the encounter CHR bank. Their independent
 // stencils follow the ordinary profiles in resident-profile order.
 const divisionViews=new Map();
 const views=profiles.concat(profiles.flatMap(p=>p.replacement?[p.replacement]:[]));
 for(const p of views){
  const [formation,...key]=p.key,back=!!key[4];
  check(p.profile===4+rows.length,'Death descriptor order');
  // Same source normal patterns as the combined loader (flash appends only).
  const id=p.source??p.profile;
  const pattern=paired?await fs.readFile(gen+'/raw/encounter'+id+'.chr'):
   Buffer.from((await fs.readFile(gen+'/encounter'+id+'.c','utf8')).match(/encounter_patterns\d+\[\]=\{([0-9,]+)\}/)[1].split(',').map(Number));
  const division=formation>=314&&formation<=321;
  const patternSeed=p.prefixBytes?pattern.subarray(0,p.prefixBytes):undefined;
  // Once A247 has proved ownership, the complete 6 x 25 cells are
  // independent of the chosen species and initial live count.
  if(division&&divisionViews.has(back)){
   const v=divisionViews.get(back);
   check(pattern.length===2048,'Shared split CHR extent');
   rows.push(v.row);
   proof.push({...v.proof,profile:p.profile,key:p.key,shared:v.proof.profile});
   continue;
  }
  const a=deathOwnership(rom,{formation,counts:key.slice(0,4),back,reserve:p.reserve,replaced:p.replaced,patternSeed:division?undefined:patternSeed}),cells=deathCells(a);
  if(division)check(pattern.length===2048&&cells.length===150&&cells.every(c=>c.parts.length===1),'Split death domain');
  else check(pattern.subarray(0,a.base.patterns.length).equals(a.base.patterns),'Death/entry pattern identity');
  const pool=pattern.length/16+(worldRoute?32:20),half=Math.floor((256-pool)/2),capacity=deathCapacity(a,traces[+back]);
  // Shared native cell directory: bank 6 [192,1056), 54 exact 16B glyphs.
  // Reject a future resource profile before linking an unsupported allocator.
  check(pool>=128&&half>0&&half<=54&&pool+half*2<=256,'Shared current-cell pool extent '+p.profile);
  check(Math.max(capacity.peak,capacity.flashBound)<=half,'Double-buffered death pool capacity '+p.profile);
  const bytes=paired?null:Buffer.concat(cells.map(c=>{const b=Buffer.alloc(40);b.set([c.x,c.y,c.tile,c.attr,c.object?.tile??0,c.object?.attr??12]);c.parts.forEach((p,i)=>{b[6+i*17]=p.owner;b.set(p.sy,7+i*17);b.set(p.bits,15+i*17);});return b;}));
  const bounds=deathBounds(a);
  const present=cells.reduce((bits,c)=>c.parts.reduce((v,p)=>v|p.owner,bits),0);
  const split=formation===348,dx=Math.abs(a.p.enemyXOffset),gap=a.p.gap,stampKey=division?'division':split?'rows_'+Number(back):a.p.columns?[dx,...a.p.columns].join('_'):dx*8+gap;
  const stamps=split?Buffer.concat([deathStamps(back,a.glyphs,back?-8:8),deathStamps(back,a.glyphs,back?-12:12)]):Buffer.concat([deathStamps(false,a.glyphs,dx,gap,a.p.columns),deathStamps(true,a.glyphs,-dx,gap,a.p.columns)]);
  if(paired){
   const stamp=shared.stamp(stampKey,stamps),view=shared.view(p.profile,cells,bounds);
   rows.push('{'+['death_cells'+p.profile,stamp.index,view.bank,view.count,present]+'}');
   proof.push({profile:p.profile,replaced:p.replaced,key:p.key,...view,pool,half,present,stampBank:stamp.bank,stampName:stamp.name,ownershipSha256:a.sha256,...capacity});
   if(division)divisionViews.set(back,{row:rows.at(-1),proof:proof.at(-1)});
   continue;
  }
  if(!stampSets.has(stampKey))stampSets.set(stampKey,journey?{stamps,bank:stampBanks[stampSets.size],name:'death_stamps_'+stampKey}:{stamps,bank:dx?233:123,name:dx?'death_stamps_shifted':'death_stamps'});
  const stamp=stampSets.get(stampKey);check(Number.isInteger(stamp.bank),'Death stamp bank capacity');check(stamp.stamps.equals(stamps),'Shared source death mask glyphs');
  const name='death_cells'+p.profile,size=bytes.length+bounds.length;check(size<=16384,'Death ROM bank capacity');
  // Death cells and bounds are addressed as one bank-local pair. Fill
  // remaining space in earlier banks before reserving another 16 KiB.
  const available=worldRoute?banks.find(b=>b.bytes+size<=16384):banks.at(-1);
  if(!available||available.bytes+size>16384){banks.push({bank:dedicated<17?172+dedicated+(dedicated>=10?1:0):[217,229,231,232,233,...(worldRoute?[]:[7,199])][dedicated-17],bytes:0,lines:[]});dedicated++;}
  const packed=worldRoute&&available?available:banks.at(-1),bank=packed.bank;check(bank<256,'Death bank range');packed.bytes+=size;
  packed.lines.push('const uint8_t '+name+'[]={'+[...bytes]+'};\nconst uint8_t death_bounds'+p.profile+'[]={'+[...bounds]+'};');
  decl.push('extern const uint8_t '+name+'[],death_bounds'+p.profile+'[];');rows.push('{'+[name,'death_bounds'+p.profile,stamp.name,bank,cells.length,pool,half,+back,present,stamp.bank,split?64:back?255:0]+'}');

  proof.push({profile:p.profile,replaced:p.replaced,key:p.key,bank,bytes:size,pool,half,present,ownershipSha256:a.sha256,...capacity});
 }
 const pooledPages=[];
 if(paired){
  const pages=shared.finish(),masks=[];
  for(const {bank,bytes,arrays} of pages){
   const lines=[];
   for(const [name,data] of Object.entries(arrays)){
    decl.push('extern const uint8_t '+name+'[];');
    lines.push('const uint8_t '+name+'[]={'+[...data]+'};');
    if(name.startsWith('death_mask_'))masks.push(name);
   }
   banks.push({bank,lines});pooledPages.push({bank,bytes});
  }
  const edges=pages.flatMap(({arrays})=>Object.keys(arrays).filter(name=>name.startsWith('death_edges_')));
  decl.push('static const uint8_t*const death_edge_pages[]={'+edges.join(',')+'};');
  // A slot's edge motion depends on the projection, not the monster.
  // Keep each ROM pointer and bank once, indexed by an 8-bit handle.
  const sets=[...shared.stampSets.values()].map(({name,bank})=>'{'+name+','+bank+'}');
  decl.push('typedef struct {const uint8_t*stamps;uint8_t bank;} DeathStamp;');
  decl.push('static const DeathStamp death_stamp_pages[]={'+sets.join(',')+'};');
  decl.push(maskDirectory(masks));
  decl.push('static const uint8_t death_mask_banks[]={'+maskBanks.slice(0,masks.length).join(',')+'};');
  if(shared.dual.entries.length<=960)decl.push('#define death_duals_tail ((const uint8_t*)0)');
  if(shared.dual.entries.length<=480)decl.push('#define death_duals_extra ((const uint8_t*)0)');
  if(!shared.dual.entries.length)decl.push('#define death_duals ((const uint8_t*)0)');
 }
 for(const b of banks){if(!b.lines.length)continue;const path=gen+'/death-bank'+b.bank+'.c';await fs.writeFile(path,'#pragma bank '+b.bank+'\n#include <stdint.h>\n'+b.lines.join('\n')+'\n');generated.push(path);}
 for(const {stamps,bank,name} of stampSets.values()){
  const path=gen+'/'+name.replaceAll('_','-')+'.c';await fs.writeFile(path,'#pragma bank '+bank+'\n#include <stdint.h>\nconst uint8_t '+name+'[]={'+[...stamps]+'};\n');generated.push(path);
  decl.push('extern const uint8_t '+name+'[];');
 }
 const fields=paired?'const uint8_t*cells;uint8_t stamp,bank,count,present;':
  'const uint8_t*cells,*bounds,*stamps;uint8_t bank,count,pool,half,back,present,stamp_bank,second_mask;';
 const assets='#define DEATH_PROFILES '+views.length+'\n'+decl.join('\n')+'\ntypedef struct {'+fields+'} DeathAsset;\nstatic const DeathAsset death_assets[]={'+rows.join(',')+'};\n';
 await fs.writeFile(gen+'/death-assets.h','#include <stdint.h>\n'+(paired?
  '#ifdef FF3_DEATH_BANDS\n'+deathBandTable(shared.stampSets.values())+'#else\n'+assets+'#endif\n':assets));
 await fs.writeFile(gen+'/../death-resources.json',JSON.stringify({source:'2F/B33E,BB0A..BDB9; 33/BF1E resource 13; no timed frame assets',profiles:proof,pooledPages:paired?pooledPages:undefined},null,2));return generated;
}

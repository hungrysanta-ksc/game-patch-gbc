// Read-only comparison of already linked regional cartridges.  The source
// counts cover placement, not all possible terrains, scripts or save states.
import fs from 'node:fs/promises';
import path from 'node:path';
import {hash,check,checkGbc} from './source.mjs';
import {parseSymbols,checkSceneLayout,checkRegionalReference} from './scene-link-layout.mjs';
import {checkEncounterIndex} from './encounter-catalog.mjs';
import {expandProfile} from './verify-profile-pool.mjs';

const PAGE=16384, PAGES=256, FIRST=4;
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const distinct=xs=>new Set(xs).size;

function areas(text,symbols){
 const banks=new Map();
 for(const [,id,addr,size] of text.matchAll(/^_CODE_(\d+)\s+([\da-f]+)\s+([\da-f]+)/gmi)){
  const n=Number(id),bytes=parseInt(size,16);
  // ASlink repeats an area's header when its symbol list continues
  // on another printed page. Every header must agree with the NOI.
  check(n>0&&n<PAGES&&(!banks.has(n)||banks.get(n)===bytes)&&parseInt(addr,16)===n*65536+0x4000&&
    symbols['l__CODE_'+id]===bytes&&bytes<=PAGE,'Regional linker map bank '+n);
  banks.set(n,bytes);
 }
 for(const k of Object.keys(symbols))if(/^l__CODE_\d+$/.test(k)&&symbols[k])
  check(banks.get(Number(k.slice(8)))===symbols[k],'Missing regional linker area '+k);
 return banks;
}

// Validate the generated C, the actual linker address and the bytes there.
// Keep names, private bytes and translations out of the returned summary.
function arrays(source,bytes,s,banks){
 const out=new Map();
 for(const [,name,body] of source.matchAll(/const uint8_t (\w+)\[\]=\{([\d,]+)\}/g)){
  const data=Buffer.from(body.split(',').map(Number)),address=s['_'+name],bank=address>>>16;
  const local=(address&65535)-0x4000,offset=bank*PAGE+local;
  check(!out.has(name)&&local>=0&&local+data.length<=banks.get(bank)&&
    bytes.subarray(offset,offset+data.length).equals(data),'Regional linked array '+name);
  out.set(name,{bank,local,data:bytes.subarray(offset,offset+data.length)});
 }
 return out;
}

// The last packed page is a generated C unit that includes the same
// header as the two field readers. A correct bank number can mask an
// old object file when the header changes. Verify the actual bytes.
export function checkEventPages(header,bytes,s,deathTailBytes=0){
 // The third mixed-mask page has its own bank. A stale link to
 // the tail of the event page must fail even if text bytes match.
 if(deathTailBytes)check(s._death_duals_tail===0x9c4000&&deathTailBytes<=PAGE,'Mixed death page');
 const local=bytes.subarray(14*PAGE,15*PAGE);
 for(const [name,bank] of [['event_return_text',14],['event_return_tail',32],['event_return_final',30],['event_book',14],['event_return_index',14]]){
  const words=name==='event_book'||name==='event_return_index';
  const prefix=name+(name==='event_return_index'?'[][3]={':'[]={');
  const body=header.split(prefix)[1]?.split('};')[0];
  check(body&&/^[0-9{},]+$/.test(body),'Missing packed '+name);
  const row=body.replace(/[{}]/g,'').split(',').map(Number);
  const data=Buffer.from(words?row.flatMap(v=>[v&255,v>>8]):row);
  if(bank===14)check(local.includes(data),'Stale local '+name);
  else{
   const address=s['_'+name],offset=(address&65535)-0x4000;
   check(address>>>16===bank&&offset>=0&&offset+data.length<=PAGE&&
    bytes.subarray(bank*PAGE+offset,bank*PAGE+offset+data.length).equals(data),'Stale linked '+name);
  }
 }
}

export function checkProfileKeys(header,profiles){
 const rows=header.match(/encounter_keys\[\]\[8\]=\{(.+)\};/)?.[1];
 const expected=profiles.map(({profile,key},i)=>{
  check(profile===FIRST+i&&key.length===6,'Regional profile order');
  return '{'+[key[0]&255,...key.slice(1),profile,key[0]>>8]+'}';
 });
 check(rows===expected.join(',')&&distinct(profiles.map(p=>p.key.join()))===profiles.length,'Regional encounter key list');
}

export async function readRegion(root,area){
 check(['world','surface','paired'].includes(area),'Known cartridge area');
 const base='build/scene-'+area+'/',file=n=>fs.readFile(path.join(root,base+n)),
  json=async name=>JSON.parse(await file(name+'.json'));
 const [r,manifest,bytes,noi,map]=await Promise.all([
  json('report'),json('encounter-resources'),...['gbc','noi','map'].map(ext=>file('ff3-scene-layout.'+ext))
 ]);
 check(hash(bytes)===r.romSha256,'Stale cartridge '+area);
 checkGbc(bytes,PAGES,0x1b,3);
 const symbols=parseSymbols(noi.toString()),banks=areas(map.toString(),symbols);
 const layout=area!=='paired'&&r.layout.overlayBase===0xca80?checkRegionalReference(symbols):checkSceneLayout(symbols);
 check(Object.keys(layout).every(k=>layout[k]===r.layout[k]),'Stale memory report '+area);
 const inputs=new Map(r.inputs.map(i=>[i.path,i.sha256])),sources=new Map(),staleSources=[];
 for(const [p,sha] of inputs){
  check(/^(src|build)\/[a-zA-Z0-9_.\/-]+$/.test(p)&&!p.includes('..'),'Unexpected regional input path');
  const b=await fs.readFile(path.join(root,p));
  if(hash(b)!==sha){
   if(p.startsWith('src/'))staleSources.push(p);
   else throw Error('Stale regional asset '+p);
  }
  if(p.endsWith('/magic1.c'))sources.set('magic1.c',b.toString());
  if(/^build\/battle-effects\/generated\/hit[123]\.c$/.test(p))sources.set(path.basename(p),b.toString());
  if(p.startsWith(base+'generated/'))sources.set(path.basename(p),b.toString());
 }
 const profiles=manifest.profiles,pooled=area==='paired',headerText=sources.get('encounter-screen-assets.h');
 if(pooled){
  const {profiles:proof}=await json('live-command-resources');
  check(proof.length===profiles.length,'Command directory size');
  for(const [i,row] of proof.entries()){
   const offset=204*PAGE+(symbols._live_command_assets&16383)+4*i;
   const addr=bytes.readUInt16LE(offset),bank=bytes[offset+2],base=bank*PAGE+(addr&16383);
   check(row.profile===profiles[i].profile&&bank===row.bank&&symbols['_'+row.name]===bank*65536+addr&&
    addr>=0x4000&&addr+24<=0x4000+banks.get(bank),'Command tuple '+row.profile);
   const parts=[];
   for(let j=0;j<16;j+=2){
    const slot=bytes[base+j],page=bytes[base+j+1],at=page*PAGE+slot*64;
    check(symbols['_live_enemy_page'+page]===page*65536+0x4000&&(slot+1)*64<=banks.get(page),'Enemy prototype page '+page);
    parts.push(bytes.subarray(at,at+64));
   }
   parts.push(bytes.subarray(base+16,base+24));
   check(hash(Buffer.concat(parts))===row.sha256,'Linked enemy initialization '+row.profile);
  }
  const indexBank=symbols._ff3_encounter_prepare>>>16;
  check(indexBank===42&&symbols._ff3_encounter_map>>>16===indexBank,'Paired encounter index code bank');
  checkEncounterIndex(headerText,profiles,manifest.bounds,bytes.subarray(indexBank*PAGE,(indexBank+1)*PAGE));
 }else checkProfileKeys(headerText,profiles);
 if(pooled){
  // The party hand prefix occupies row 0. The first four number
  // records are the standalone profiles. Validate the private slots too.
  for(const [file,name,count]of [['live-menu-anchors','live_menu_anchors',1],['number-anchors','effect_anchors',4]]){
   const page=arrays(sources.get(file+'.c'),bytes,symbols,banks);
   const rows=page.get(name),index=page.get(name+'_offsets');
   check(rows?.bank===7&&index?.bank===7&&rows.data.length%16===0&&
    index.data.length===2*(profiles.length+count),'Linked target coordinates '+name);
   const seen=new Set();
   for(let i=0;i<index.data.length;i+=2){
    const pos=index.data.readUInt16LE(i);
    check(!(pos&15)&&pos<rows.data.length&&(!i?pos===0:true),'Target row offset '+name);
    seen.add(pos);
   }
   check(seen.size*16===rows.data.length,'Unreferenced coordinate rows '+name);
  }
  for(const name of ['_ff3_hand_xy','_ff3_number_xy'])
   check(symbols[name]>>>16===7,'Coordinate reader bank '+name);
 }
 if(pooled){
  const guardian=arrays(sources.get('guardian-entry.c'),bytes,symbols,banks);
  check(symbols._ff3_guardian_map>>>16===149&&symbols._ff3_guardian_rows>>>16===149&&
   [...guardian.values()].every(a=>a.bank===149)&&guardian.has('guardian_luts'),'Guardian map and row bank');
  for(const [g,formation] of [372,375].entries()){
   const chunks=g?13:9,planes=profiles.filter(p=>p.key[0]===formation);
   check(planes.length===2&&planes.every(p=>p.reveal.length===chunks*8&&p.fallHashes.length===chunks*8&&!p.residualObjects)&&
    guardian.get('guardian_raw'+g)?.data.length===chunks*64,'Guardian CHR and shifts '+formation);
   for(const i of [2*g,2*g+1]){
    const key='guardian'+i,tail=guardian.get(key+'_fall')?.data;
    check(guardian.has(key+'_rise')&&tail&&tail.readUInt16LE(chunks*2)===tail.length&&
     guardian.has('guardian_updates'+i),'Guardian selector '+i);
   }
  }
  const shared=arrays(sources.get('summit-entry4.c'),bytes,symbols,banks);
  check(symbols._ff3_summit_map>>>16===254&&[...shared.values()].every(a=>a.bank===254),'Summit map bank');
  for(const [g,formation] of [371,377].entries()){
   const chunks=g?36:28,planes=profiles.filter(p=>p.key[0]===formation);
   check(planes.length===2&&planes.every(p=>p.reveal.length===chunks*8&&p.fallHashes.length===chunks*8&&!p.residualObjects)&&
    shared.get('summit_raw'+g)?.data.length===chunks*64,'Summit CHR and shifts '+formation);
   for(const i of [2*g,2*g+1]){
    const page=arrays(sources.get('summit-entry'+i+'.c'),bytes,symbols,banks),key='summit'+i;
    const tail=page.get(key+'_fall')?.data;
    check(symbols['_ff3_'+key+'_rows']>>>16===250+i&&[...page.values()].every(a=>a.bank===250+i)&&
     page.has(key+'_luts')&&page.has(key+'_rise')&&tail&&tail.readUInt16LE(chunks*2)===tail.length&&shared.has('summit_updates'+i),'Summit selector bank '+i);
   }
  }
 }
 // The weapon guardians use existing column selectors. Check their own
 // map readers and streams against the linked bytes in both directions.
 if(pooled)for(const [formation,name,bank,chunks,g] of [
  [381,'odin',45,14],[368,'scylla',231,18],[366,'weapon0',5,6,0],[367,'weapon1',54,9,1]
 ]){
  if(!manifest.events.some(e=>e.formation===formation))continue;
  const page=arrays(sources.get(g===undefined?name+'-entry.c':'weapon-entry'+g+'.c'),bytes,symbols,banks);
  check(page.get(name+'_rise_raw')?.data.length===chunks*64&&[...page.values()].every(v=>v.bank===bank)&&
   (g!==undefined||symbols['_ff3_'+name+'_rows']>>>16===bank)&&symbols['_ff3_'+name+'_map']>>>16===bank,name+' CHR and row bank');
  for(const side of [0,1]){
   const fall=page.get(name+'_fall_code'+side);
   check(page.has(name+'_rise_code'+side)&&fall?.data.readUInt16LE(chunks*2)===fall?.data.length&&
    (g!==undefined||page.has(name+'_luts'+side))&&page.has(name+'_updates'+side),name+' shift stream '+side);
  }
  const planes=profiles.filter(p=>p.key[0]===formation);
  check(planes.length===2&&planes.every(p=>p.reveal.length===chunks*8&&p.fallHashes.length===chunks*8&&!p.residualObjects),name+' shift count');
 }
 if(pooled&&manifest.events.some(e=>e.formation===361)){
  for(const i of [1,2,3,4,5])check(symbols['_text_audio_bank'+i]===i*65536+0x4000,'Native audio page '+i);
  for(const side of [0,1]){
   const page=arrays(sources.get('garuda-entry'+side+'.c'),bytes,symbols,banks);
   const fall=page.get('garuda_fall_code'+side);
   check([...page.values()].every(v=>v.bank===1+side&&v.local>=8192)&&page.has('garuda_rise_code'+side)&&
    fall?.data.readUInt16LE(40)===fall?.data.length&&page.has(side?'garuda_luts1':'garuda_updates0'),'Garuda shift stream '+side);
   if(!side)check(page.get('garuda_rise_raw')?.data.length===20*64,'Garuda CHR page');
  }
  const planes=profiles.filter(p=>p.key[0]===361);
  check(planes.length===2&&planes.every(p=>p.reveal.length===160&&p.fallHashes.length===160&&!p.residualObjects),'Garuda shift count');
 }
 if(pooled&&manifest.events.some(e=>e.formation===360)){
  // B909 and BEA4 read both directions from different code banks,
  // but they always use the one CHR source beside the front view.
  for(const side of [0,1]){
   const page=arrays(sources.get('goldor-entry'+side+'.c'),bytes,symbols,banks);
   const rise=page.get('goldor_rise_code'+side),fall=page.get('goldor_fall_code'+side),bank=side?203:226;
   check(rise?.bank===bank&&fall?.bank===bank&&fall.data.readUInt16LE(28)===fall.data.length,'Goldor shift stream '+side);
   if(!side&&sources.has('underwater-data.h')){
    const base=bank*65536+0x4000;
    check(symbols._ff3_sea_copy===base+fall.local+fall.data.length&&symbols._ff3_sea_row>symbols._ff3_sea_copy&&
     symbols._ff3_sea_row<base+banks.get(bank),'Underwater row decoder placement');
   }
   if(!side)check(page.get('goldor_rise_raw')?.data.length===14*64&&page.get('goldor_rise_raw').bank===bank,'Goldor CHR page');
  }
  const planes=profiles.filter(p=>p.key[0]===360);
  check(planes.length===2&&planes.every(p=>p.reveal.length===112&&p.fallHashes.length===112&&!p.residualObjects),'Goldor shift count');
 }
 const keys=profiles.map(p=>p.key),ids=new Set(keys.map(k=>k[0]));
 const listed=new Set([...manifest.formations,...manifest.events.map(e=>e.formation)]);
 check(ids.size===listed.size&&[...ids].every(id=>listed.has(id)&&(area==='paired'||(area==='world'?id<256:id>=256))),'Regional formation pages');
 const parts=[],pages=new Map(),pools=new Map(),death=new Map();
 let rowCount=0,chrBytes=0,rowBytes=0,kernelBytes=0;
 if(pooled)for(const [name,src] of sources)if(/^pool\d+\.c$/.test(name)){
  for(const [key,{bank,local,data}] of arrays(src,bytes,symbols,banks)){
   const chr=key.startsWith('chr_pool');
   check(!pools.has(bank)&&(local===0||chr&&[203,204,208,197,202,215,155,44,75].includes(bank)&&data.length<=(bank===202?6144:8192))&&key===(chr?'chr_pool':'row_pool')+bank&&
    data.length%(chr?16:4)===0,'Packed VRAM page '+key);
   pools.set(bank,data);pages.set(bank,local+data.length);kernelBytes+=local;
   if(chr)chrBytes+=data.length;else {
    check(bank>=137&&bank<=145,'Ring dictionary bank');
    rowBytes+=data.length;
    for(let at=0;at<data.length;){
     const l=data[at],n=data[at+1],end=at+2+3*n/2;
     at=(end+3)&~3;
     check(!(l&1)&&!(n&1)&&l+n<=56&&at<=data.length&&data.subarray(end,at).every(v=>!v),'Ring dictionary record');
     rowCount++;
    }
   }
  }
 }
 if(pooled)check(chrBytes&&rowBytes,'Missing shared CHR or map rows');
 for(const p of profiles){
  const {bank,profile}=p,fields={};
  let n=0;
  // Animation, numerals, bows, hits and the fixed-address summon
  // programs precede contiguous profile tails on the paired cartridge.
  // Bank 58 starts with the thrown-weapon code and ends with death cells.
  const overlap=pooled&&[47,48,57,58,163,118,42,9,79,63,206,209,212,221,223,213,227,228,222,126,127,64,60,61,62,207,226,220,29,157,56,73,199,76,78,210,125,119,11,196,182,155,21,22,23,205,8,16,230,214,51,50,49,15,67].includes(bank);
  for(const [name,entry] of arrays(sources.get('encounter'+profile+'.c'),bytes,symbols,banks)){
   const m=name.match(/^encounter_([a-z_]+)(\d+)$/);
   check(m&&Number(m[2])===profile&&entry.bank===bank,'Regional profile symbol '+name);
   if(overlap){
    if(!pages.has(bank)){pages.set(bank,entry.local);kernelBytes+=entry.local;}
    check(entry.local===pages.get(bank)+n,'Noncontiguous shared encounter tail '+profile);
   }
   fields[m[1]]=entry.data;
   if(!pooled&&m[1]==='patterns')check(entry.local%16===0,'Regional DMA alignment');
   n+=entry.data.length;
  }
  // A shared immutable input still has to match this formation's own
  // 6502 initialization, including every status byte.
  if(pooled)for(const [key,owner]of [['seed',p.motion],['input',p.motion],['status',p.state]]){
   const source=owner===profile?fields:parts[owner-4];
   check(owner<=profile&&source?.[key]?.toString('hex')===p[key],'Shared '+key+' '+profile);
   fields[key]=source[key];
  }
  const decoded=pooled?expandProfile(fields,pools,true):fields;
  check(n===p.bytes&&(pooled||n%16===0)&&hash(decoded.patterns)===p.patternsSha256&&
   hash(decoded.maps)===p.mapsSha256,'Regional profile payload '+profile);
  pages.set(bank,(pages.get(bank)??0)+n);
  parts.push(decoded);
 }
 if(pooled){
  const declared=manifest.poolStats;
  check(declared&&declared.tiles*16===chrBytes&&declared.rows===rowCount&&declared.rowBytes===rowBytes&&
   declared.bytes===sum([...pages.values()])-kernelBytes&&declared.after===sum(profiles.map(p=>p.bytes)),'Linked profile pool byte counts');
 }
 // The HitFlashAsset directory follows the last byte-addressed
 // encounter on the summon page. Strike DMA stays aligned in 54.
 if(pooled&&pages.has(214)){
  check(symbols._hit_flash_assets===214*65536+0x4000+pages.get(214),'Flash directory placement');
  const size=9*(4+profiles.length+profiles.filter(p=>p.replacement).length);
  pages.set(214,pages.get(214)+size);kernelBytes+=size;
 }
 // The shared strike center index follows the last CHR page in bank 215.
 if(pooled&&pages.has(215)){
  for(const row of arrays(sources.get('strike-centers.c'),bytes,symbols,banks).values()){
   check(row.bank===215&&row.local===pages.get(215),'Shared strike centers');
   pages.set(215,row.local+row.data.length);kernelBytes+=row.data.length;
  }
 }
 // Legacy deathAssets() reuses holes after the DMA-aligned encounter bundles.
 // Compare actual link occupancy, not the intermediate packer estimate.
 let deathBytes=0,sharedPageDeathBytes=0,stampBytes=0;
 for(const [name,text] of sources)if(/^death-(bank\d+|stamps-[\w-]+)\.c$/.test(name)){
  for(const [key,{bank,data}] of arrays(text,bytes,symbols,banks)){
   check(!death.has(key),'Duplicate linked death asset '+key);death.set(key,data);
   if(/^death_(stamps|edges)_/.test(key))stampBytes+=data.length;
   else deathBytes+=data.length;
   if(pages.has(bank)){
    pages.set(bank,pages.get(bank)+data.length);
    sharedPageDeathBytes+=data.length;
   }
  }
 }
 if(pooled){
  // B909's 28-chunk normal and mirrored selectors share their pages
  // with late A247 entries. Keep the entire fixed table reservation on
  // each page, even if a particular build has few or no late entries.
  const selectorTails=[0,0];
  for(const [name,value] of death)if(/^death_(cells|bounds)\d+$/.test(name)){
   const bank=symbols['_'+name]>>>16;
   check(bank!==52,'Death index in field script bank '+name);
   if(bank===250||bank===251)selectorTails[bank-250]+=value.length;
  }
  for(const [i,n] of selectorTails.entries())if(banks.has(250+i)){
   check(n<=4096&&banks.get(250+i)-n<=PAGE-4096,'Summit selector and death index budget '+i);
  }
  checkEventPages(sources.get('event-return-text.h'),bytes,symbols,death.get('death_duals_tail')?.length);
  // Tails of the underwater profiles share their banks with the
  // resident terrain, Dragon Peak animation and the audio driver page.
  for(let i=0;i<3;i++){
   const bank=21+i,base=bank*65536+0x4000;
   if(!pages.has(bank))continue;
   check(symbols['_resident_patterns'+i]===base+pages.get(bank)&&
    symbols['_resident_palette'+i]+32===base+banks.get(bank),'Resident terrain tail '+i);
   kernelBytes+=banks.get(bank)-pages.get(bank);pages.set(bank,banks.get(bank));
  }
  if(pages.has(205))for(const row of arrays(sources.get('dragon-entry.c'),bytes,symbols,banks).values()){
   check(row.bank===205&&row.local===pages.get(205),'Dragon Peak tail');
   pages.set(205,row.local+row.data.length);kernelBytes+=row.data.length;
  }
  if(pages.has(8)){
   check(symbols._ff3_audio_bank36===8*65536+0x4000+pages.get(8),'Audio page tail');
   pages.set(8,pages.get(8)+8192);kernelBytes+=8192;
  }
 }
 if(pooled&&pages.has(29)){
  for(const row of arrays(sources.get('angles.c'),bytes,symbols,banks).values()){
   check(row.bank===29&&row.local===pages.get(29),'Strike arrays follow the encounter records');
   pages.set(29,row.local+row.data.length);
  }
 }
 // The standalone hit planes link after the final paired profiles.
 if(pooled)for(let n=1;n<=3;n++){
  const bank=59+n;
  if(!pages.has(bank))continue;
  for(const row of arrays(sources.get('hit'+n+'.c'),bytes,symbols,banks).values()){
   check(row.bank===bank&&row.local===pages.get(bank),'Shared hit plane '+n);
   pages.set(bank,row.local+row.data.length);
  }
 }
 // Bank 220 starts with a fixed summon program. The paired encounter
 // records follow it, then the B909 / BEA4 Gutsco payload.
 if(pooled&&pages.has(220)&&sources.has('gutsco-entry.c')){
  for(const row of arrays(sources.get('gutsco-entry.c'),bytes,symbols,banks).values()){
   check(row.bank===220&&row.local===pages.get(220),'Shared Gutsco payload');
   pages.set(220,row.local+row.data.length);kernelBytes+=row.data.length;
  }
 }
 // Static and banked programs after the encounter data share the
 // same page. Verify each boundary against the linked symbols.
 if(pooled)for(const [bank,file]of [[50,'effects.c'],[67,'magic1.c'],[15,'dragon-flight.c']]){
  if(!pages.has(bank))continue;
  for(const row of arrays(sources.get(file),bytes,symbols,banks).values()){
   // SDCC puts the local part() helper before path_xy in the same unit.
   if(bank===15){
    const helper=row.local-pages.get(bank);
    check(helper>=0&&helper<=64,'Dragon flight sprite helper');
    pages.set(bank,row.local);kernelBytes+=helper;
   }
   check(row.bank===bank&&row.local===pages.get(bank),'Shared encounter tail '+file);
   pages.set(bank,row.local+row.data.length);kernelBytes+=row.data.length;
  }
  if(bank===15){
   const base=bank*65536+0x4000;
   check(symbols._wings===symbols._path_xy+1056&&symbols._carried+16===base+pages.get(bank)&&symbols._ff3_dragon_flight===base+pages.get(bank)&&symbols._ff3_dragon_flight<base+banks.get(bank),'Flight code tail');
   kernelBytes+=banks.get(bank)-pages.get(bank);pages.set(bank,banks.get(bank));
  }
 }
 // The 8A4E chart follows the last CHR byte on 151. It has no
 // lookup data in front of its first function, so the boundary must
 // be exact. Attribute the remaining two routines to resident code.
 if(pooled&&pages.has(151)&&(symbols._ff3_world_chart>>>16)===151){
  const base=151*65536+0x4000,used=pages.get(151),size=banks.get(151);
  check(symbols._ff3_world_chart===base+used&&symbols._ff3_world_blink>base+used&&
   symbols._ff3_world_blink<base+size,'World chart tail after encounter CHR');
  kernelBytes+=size-used;pages.set(151,size);
 }
 const holes=[];
 // The linked command directory follows the shared tile tail.
 if(pooled&&pages.has(204)){
  const status=Buffer.from(sources.get('live-command-assets.h').match(/live_status_magic\[\]=\{([^}]+)\}/)[1].split(',').map(Number));
  const length=profiles.length*4+status.length;
  const at=204*PAGE+pages.get(204)+profiles.length*4;
  check(status.equals(bytes.subarray(at,at+status.length)),'Linked command status table');
  check(symbols._live_command_assets===204*65536+0x4000+pages.get(204),'Command directory placement');
  pages.set(204,pages.get(204)+length);kernelBytes+=length;
 }
 for(const [bank,used] of pages){
  check(banks.get(bank)===used,'Unattributed encounter page bytes '+bank);
  holes.push(PAGE-used);
 }
 const ui=arrays(sources.get('live-ui.c'),bytes,symbols,banks),glyphs=ui.get('live_ui_advances').data.length;
 const msg=ui.get('live_ui_message_index').data,messages=msg.length/5;
 const header=sources.get('live-ui-assets.h');
 const maxMessages=pooled?Math.floor(PAGE/5):255;
 check(Number.isInteger(messages)&&messages<=maxMessages&&glyphs<256&&Number(header.match(/#define LIVE_UI_GLYPHS (\d+)/)[1])===glyphs&&
  Number(header.match(/#define LIVE_MESSAGE_COUNT (\d+)/)[1])===messages,'Regional UI header mismatch');
 const regional={};
 if(pooled){
  const count=key=>Number(header.match(new RegExp('#define LIVE_'+key+'_GLYPHS ([0-9]+)'))[1]);
  const names=count('NAME'),surface=count('SURFACE'),items=count('ITEM'),words=ui.get('live_ui_message_words').data;
  check(Math.max(names,surface,items)<=127&&ui.get('live_ui_glyphs').data.length===16*glyphs&&
   arrays(sources.get('live-names.c'),bytes,symbols,banks).get('live_name_tiles').data.length===16*(names+surface+items),'Resident UI page extent');
  const enemy=new Set(manifest.bounds.flatMap(b=>b.slice(6,10)).filter(id=>id!==255));
  // Monster zero and Amon (0520 + B4) already have common labels.
  // Amon must resolve entirely below the regional page boundary.
  const ground=new Set(manifest.bounds.filter(b=>b[14]).flatMap(b=>b.slice(6,10)));
  for(let i=0;i<msg.length;i+=5){
   const id=msg.readUInt16LE(i)-0x520,off=msg.readUInt16LE(i+2),n=msg[i+4]&63,upper=!!(msg[i+4]&128);
   if(id===180)check(words.subarray(off,off+n).every(v=>v<128),'Shared Amon glyphs');
   check(off+n<=words.length&&upper===(id!==0&&id!==180&&enemy.has(id)&&ground.has(id)),'Window page selector '+id);
   if(msg[i+4]&64)check(!upper&&n<14&&(id+0x520===0x649||id+0x520>=0x400&&id+0x520<0x500)&&
    words.subarray(off,off+n).every(v=>v<128+items),'Item page extent '+id);
   if(enemy.delete(id))check(n&&words.subarray(off,off+n).every(v=>v<128+(upper?surface:names)),'Window name extent '+id);
  }
  check(!enemy.size,'Unresolved enemy window');
  Object.assign(regional,{nameGlyphsFree:127-names,surfaceGlyphsFree:127-surface,itemGlyphsFree:127-items});
 }
 const stats={...regional,romSha256:r.romSha256,romBytes:bytes.length,staleSources,
  switchedCodeAndData:sum([...banks.values()]),fixedRomFree:layout.fixedRomFree,
  fixedWramFree:layout.fixedFree,commonGap:layout.overlayBase-layout.commonEnd,
  suspensionFree:4096-layout.suspensionBytes,glyphs,messages,glyphSlotsFree:255-glyphs,messageSlotsFree:maxMessages-messages,
  uiBankFree:PAGE-banks.get(ui.get('live_ui_message_index').bank),
  formations:ids.size,profiles:parts.length,replacements:parts.filter(p=>p.upper_maps).length,
  profileBanks:pages.size,profileBytes:sum(profiles.map(p=>p.bytes))+chrBytes+rowBytes,stampBytes,
  ...(pooled?{chrBytes,rowBytes}:{}),
  deathBytes,sharedPageDeathBytes,profilePageSlack:sum(holes),largestHole:Math.max(...holes),
  minProfileBytes:Math.min(...profiles.map(p=>p.bytes)),maxProfileBytes:Math.max(...profiles.map(p=>p.bytes))};
 return {stats,parts,keys,linked:{profiles,bytes,symbols,banks,sources,death,pooled}};
}

// 2F/A738 changes only the selected enemy's attribute cells. Take the
// same 32 of 56 columns as battle-hit-assets, in both GB map planes.
export function flashTrial(maps,hits){
 check(maps.length===1232&&hits.length>0&&hits.length%704===0&&hits.length<=8*704,'A738 dimensions');
 const normal=Buffer.alloc(704);
 for(let row=0;row<22;row++)maps.copy(normal,row*32,row*56,row*56+32);
 const slots=hits.length/704;
 const dir=Buffer.alloc((slots+1)*2),chunks=[dir];
 let sparseBytes=dir.length,fullSlots=0,maxChanged=0;
 for(let slot=0;slot<slots;slot++){
  dir.writeUInt16LE(sparseBytes,slot*2);
  const target=hits.subarray(slot*704,(slot+1)*704),patch=[];
  for(let i=0;i<704;i++)if(normal[i]!==target[i])patch.push(i&255,i>>8,target[i]);
  maxChanged=Math.max(maxChanged,patch.length/3);
  if(patch.length>=704)fullSlots++;
  const block=patch.length>=704?target:Buffer.from(patch);
  chunks.push(block);sparseBytes+=block.length;
 }
 dir.writeUInt16LE(sparseBytes,slots*2);
 const encoded=Buffer.concat(chunks);
 for(let slot=0;slot<slots;slot++){
  const delta=encoded.subarray(encoded.readUInt16LE(slot*2),encoded.readUInt16LE(slot*2+2));
  const restored=Buffer.from(normal);
  // Directory offsets delimit records. A 704-byte record means raw
  // because no sequence of three-byte edits can have that length.
  if(delta.length===704){
   delta.copy(restored);
  }else{
   for(let j=0;j<delta.length;j+=3)restored[delta.readUInt16LE(j)]=delta[j+2];
  }
  check(restored.equals(hits.subarray(slot*704,(slot+1)*704)),'A738 byte reconstruction');
 }
 return {slots,sparseBytes,fullSlots,maxChanged};
}

// Two alternatives. Do not add whole-array and component savings together.
export function sharingTrial(parts){
 const tiles=[],tileIds=new Map(),arraysSeen=new Set();
 let wholeRepeatBytes=0,tileIndexBytes=0,tileRawBytes=0,flashRawBytes=0,
  sparseBytes=0,slots=0,fullSlots=0,maxChanged=0,alignedProfileBytes=0;
 for(const fields of parts){
  for(const [kind,data] of Object.entries(fields))if(kind!=='align'){
   const key=kind+':'+hash(data);
   if(arraysSeen.has(key))wholeRepeatBytes+=data.length;
   else arraysSeen.add(key);
  }
  const chr=fields.patterns;
  check(chr.length>0&&chr.length%16===0,'CHR extent');
  const refs=Buffer.alloc(chr.length/8);
  for(let i=0;i<chr.length;i+=16){
   const tile=chr.subarray(i,i+16),key=tile.toString('hex');
   if(!tileIds.has(key)){
    check(tiles.length<65536,'CHR trial index overflow');
    tileIds.set(key,tiles.length);tiles.push(tile);
   }
   refs.writeUInt16LE(tileIds.get(key),i/8);
   check(tiles[refs.readUInt16LE(i/8)].equals(tile),'CHR tile reconstruction');
  }
  tileRawBytes+=chr.length;
  tileIndexBytes+=refs.length;
  let bytes=sum(Object.entries(fields).filter(([k])=>k!=='align').map(([,v])=>v.length))-chr.length+refs.length;
  for(const prefix of fields.upper_maps?['','upper_']:['']){
   const hits=fields[prefix+'hit_maps'],trial=flashTrial(fields[prefix+'maps'],hits);
   flashRawBytes+=hits.length;sparseBytes+=trial.sparseBytes;
   slots+=trial.slots;fullSlots+=trial.fullSlots;maxChanged=Math.max(maxChanged,trial.maxChanged);
   bytes+=trial.sparseBytes-hits.length;
  }
  alignedProfileBytes+=Math.ceil(bytes/16)*16;
 }
 const tilePoolBytes=tiles.length*16;
 return {wholeRepeatBytes,tileRawBytes,tileIndexBytes,tilePoolBytes,flashRawBytes,sparseBytes,
  slots,fullSlots,maxChanged,alignedProfileBytes,trialBytes:alignedProfileBytes+tilePoolBytes};
}

export async function cartridgeBudget(root,inventory){
 const regions={},parts=[],keys=[],warnings=[],blockers=[];
 for(const name of ['world','surface']){
  const r=await readRegion(root,name);
  regions[name]=r.stats;parts.push(...r.parts);keys.push(...r.keys);
  if(r.stats.staleSources.length)warnings.push(name+'-linked-source-drift');
  if(r.stats.largestHole<r.stats.minProfileBytes)warnings.push(name+'-fragmented-profile-pages');
  if(!r.stats.fixedWramFree)warnings.push(name+'-fixed-wram-end');
 }
 const {summary,formations}=inventory;
 const legal=new Set(formations.flatMap(f=>f.combinations.filter(c=>!c.issue).map(c=>[f.id,...c.counts].join())));
 check(distinct(keys.map(k=>k.join()))===keys.length&&keys.every(k=>legal.has(k.slice(0,5).join())),'Regional profiles must resolve to unique source layouts');
 check(legal.size*2===summary.profiles&&summary.candidateProfiles>0&&summary.candidateProfiles<=summary.profiles,'NES placement counts');
 const profileSlots=FIRST+keys.length,profileBytes=regions.world.profileBytes+regions.surface.profileBytes;
 const residentSlots=profileSlots+regions.world.replacements+regions.surface.replacements;
 const combined={profiles:keys.length,formations:distinct(keys.map(k=>k[0])),profileSlots,profileLimit:256,residentSlots,
  profileBytes,deathBytes:regions.world.deathBytes+regions.surface.deathBytes,sharing:sharingTrial(parts)};
 // Mean-rate scenarios include neither death cells nor non-encounter assets.
 // They are NOT bounds or a whole-cartridge production size prediction.
 const projection={basis:'Observed aligned profile bundles only. Excludes death pages, engine, text, terrain multiplicity and unplaced records. No reachability or fit claim.',
  sampleProfiles:keys.length,sampleBytes:profileBytes,romBytes:PAGE*PAGES};
 for(const [name,count] of [['candidate',summary.candidateProfiles],['allPlaced',summary.profiles]]){
  projection[name]={profiles:count,meanRateBytes:Math.ceil(profileBytes*count/keys.length)};
 }
 // Stress scenario. Freeze the larger existing non-profile footprint
 // (not the sum of two engines), one fixed bank and ten world banks.
 // Keep the observed tile pool constant even for unseen monsters.
 const fixedScenario=11*PAGE+Math.max(...Object.values(regions).map(
  r=>r.switchedCodeAndData-r.profileBytes-r.deathBytes));
 const scale=n=>Math.ceil(n*summary.candidateProfiles/keys.length);
 const bodies=scale(combined.sharing.alignedProfileBytes)+combined.sharing.tilePoolBytes;
 const deaths=scale(combined.deathBytes);
 projection.stress={fixedScenario,bodies,deaths,total:fixedScenario+bodies+deaths,
  budgetPerView:Math.floor((projection.romBytes-fixedScenario-combined.sharing.tilePoolBytes)/summary.candidateProfiles)};
 if(profileSlots>256)blockers.push({code:'flat-profile-index',used:profileSlots,limit:256});
 if(residentSlots>256)blockers.push({code:'flat-resident-index',used:residentSlots,limit:256});
 if(summary.multiTerrainIds)warnings.push('formation-terrain-not-unique');
 if(summary.unresolvedTuples)warnings.push('unresolved-original-layouts');
 return {regions,combined,projection,blockers,warnings};
}

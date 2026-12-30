import fs from 'node:fs/promises';
import {check,hash} from './source.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
import {sourceInitialState} from './state-source.mjs';
import {ordinaryDamageIds,statusCastTables} from './battle-status-cast-source.mjs';
import {itemUseTables,sourceSpellEligibility} from './battle-item-use-source.mjs';
const liveStatusIds=[33,40,44];
// Learned, enemy and summon calls have separate dispatchers. An enabled
// player command must never silently expand a monster's action repertoire.
export const liveSpellIds=Object.freeze(Array.from({length:56},(_,i)=>i).filter(i=>i%7!==6));
// B953 reads the same class mask as B8FD. Only expose casts
// with both an action renderer and a resident Korean selection label.
export function learnedSpellAssets(rom,paired=true){
 const {tables:{spells,equipment}}=itemUseTables(rom),rows=[];
 const ready=liveStatusMagic(rom);
 for(let id=0;id<56;id++){
  const p=spells.subarray(id*8,id*8+8),at=3*(p[7]&127);
  check((id%7===6?!(p[5]&24):ready[id]&&(p[5]&24))&&
   !!(p[5]&64)===[2,7,22].includes(id)&&at+3<=equipment.length,'B953 spell target '+id);
  for(let job=0;job<22;job++){
   const usable=!!(equipment[at+2-(job>>3)]&(1<<(job&7)));
   check(usable===!!sourceSpellEligibility(rom,id,job),'B8FD spell class '+id+'/'+job);
  }
  // Diagnostic builds without bank 197 retain their previous subset.
  const mask=!paired&&ready[id]===2?[0,0,0]:equipment.subarray(at,at+3);
  rows.push(p[4]===1?id|64:id,p[5],...mask);
 }
 return 'static const uint8_t live_learned_spells[]={'+rows+'};\n';
}
import {liveItemMacro} from './rpg-catalog.mjs';
// 1 is also available in the legacy diagnostic builds. 2 requires the paired engine.
// The caller still checks the current job, learned set and MP separately.
export function liveStatusMagic(rom,paired=true){
 const {properties}=statusCastTables(rom),rows=Buffer.alloc(88);
 for(const i of liveSpellIds){
  const effect=properties[i*8+4],body=properties[i*8+6];
  check(effect<=13&&[0,1,2,3,4,5,7,8,13].includes(body),'Unsupported learned action '+i);
  const shared=ordinaryDamageIds.includes(i)||liveStatusIds.includes(i);
  rows[i]=shared?1:paired?2:0;
 }
 return rows;
}
// A400's enemy records are immutable initial properties (no chosen actions,
// RNG outcomes or presentation frames). The native battle owns every later
// HP/status/action write. Canonical party data is never taken from this probe.
import {cgbPalette} from './field-source.mjs';
import {offset} from './render-budget-source.mjs';
import {magicAssets} from './battle-magic-assets.mjs';
import {nativePartyTiles} from './battle-party-oam-source.mjs';
import {magicSource} from './battle-magic-source.mjs';
// B129's last four radii put eight stars on the same lines as the
// caster and monster fragments. Flatten ONLY the overlapping stars in
// NES priority order. A4xx has already released the wand by this time.
function starEnd(rom,wide=false){
 const tiles=Buffer.alloc(wide?576:208),frames=[];
 magicSource(rom,{profile:0,spell:40,mask:128,itemActor:1,rows:[0,0,0,0],
  traceCast:f=>{if(f.pc===0xb129)frames.push(f);}});
 check(frames.length===16,'White convergence waits');
 for(const [i,{raw,chr}] of (wide?frames.slice(-8,-4):frames.slice(-4)).entries()){
  const x0=raw[3]+(wide?-4:i===3?4:0),y0=raw[0]+(wide?0:i===3?7:3),extent=wide?16:8;
  for(let j=13;j>=6;j--){
   const [y,tile,a,x]=raw.subarray(j*4,j*4+4);
   check(tile===73&&(a&127)===3&&x>=x0&&x<=x0+extent&&y>=y0&&y<=y0+extent,'B129 star bounds');
   for(let r=0;r<8;r++)for(let col=0;col<8;col++){
    const b=128>>col,row=a&128?7-r:r;
    if(!((chr[row]|chr[row+8])&b))continue;
    const u=x-x0+col,v=y-y0+r,bit=128>>(u&7);
    check(wide||i!==3||u<8&&v<8,'Coincident last star');
    const at=i*(wide?144:64)+(v>>3)*(wide?48:32)+(u>>3)*16+(v&7)*2;
    for(let p=0;p<2;p++)tiles[at+p]=(tiles[at+p]&~bit)|(chr[row+p*8]&b?bit:0);
   }
  }
 }
 return tiles;
}
// 33/B0E6 places two wand cells exactly on bubbles 4 and 8.
// Resolve their common palette in OAM priority order. The other objects,
// raw coordinates and the original 44 waits stay independent.
export function miniWandPage(rom){
 const frames=[],page=Buffer.alloc(448),known=new Set();
 magicSource(rom,{profile:0,spell:1,mask:128,itemActor:1,rows:[0,0,0,0],
  traceCast:t=>{if(t.pc===0xb0e6)frames.push(t);}});
 check(frames.length===44,'Black school waits');
 for(const [i,{raw,chr}] of frames.entries()){
  const wand=rom[offset(0x33,0xb1d7)+(i>>2)];
  for(const top of [0,1]){
   const slot=(wand===73?8:9)-2*top,bubble=18-4*top;
   const at=4*(wand-72)+2*top+((i>>1)&1),tile=Buffer.alloc(16);
   check(at>=0&&at<page.length/16&&raw[slot*4]===raw[4*bubble]&&raw[slot*4+3]===raw[4*bubble+3],'Wand and bubble origins');
   for(const j of [bubble,slot]){
    const id=raw[j*4+1]-73,a=raw[j*4+2];
    check(id>=0&&id<16&&(a&63)===3,'Same school palette');
    for(let y=0;y<8;y++)for(let x=0;x<8;x++){
     const k=id*16+(a&128?7-y:y),bit=a&64?1<<x:128>>x,dst=128>>x;
     if(!((chr[k]|chr[k+8])&bit))continue;
     for(let p=0;p<2;p++)tile[2*y+p]=(tile[2*y+p]&~dst)|(chr[k+8*p]&bit?dst:0);
    }
   }
   check(!known.has(at)||page.subarray(16*at,16*at+16).equals(tile),'Repeated wand phase');
   known.add(at);tile.copy(page,16*at);
  }
 }
 check(known.size===28,'Seven wands and both bubble phases');
 return page;
}
export async function appendWandPage(rom,gen){
 const path=gen+'/strike54.c',s=await fs.readFile(path,'utf8');
 check(s.includes('const uint8_t strike_restore[]')&&!s.includes('strike_mini_wand'),'Generate strike54 before appending the Mini wand');
 const page='const uint8_t strike_mini_wand[]={'+[...miniWandPage(rom)]+'};\n';
 await fs.writeFile(path,s.replace('const uint8_t strike_restore[]',page+'const uint8_t strike_restore[]'));
}
// B09B borrows one 16-tile school page. A7A5 indexes the original
// direction table by layout, attacker and target, before any mirroring.
export function precastAssets(rom){
 const {m}=initializedBattle(rom,{formation:3,rows:[0,0,0,0],terrain:0}),c=m.c;
 c.banks=[0x32,0x33,0x3e,0x3f];c.m[0x7cf6]=0x19;
 const slice=(addr,len)=>rom.subarray(offset(0x33,addr),offset(0x33,addr)+len);
 const tiles=[],colors=[],school=[];
 for(const req of [5,6]){
  c.a=req;m.call(0xbf1e);tiles.push(nativePartyTiles(m.ppu.bytes.subarray(0x1490,0x1590)));
 }
 for(let id=0;id<56;id++){
  c.m[0x7e88]=id;m.call(0xaf6f);school.push(c.m[0x7e8b]>>7);
  c.a=c.m[0x7e8d];m.call(0xa440);colors.push(cgbPalette(m.ppu.bytes.subarray(0x3f1c,0x3f20)));
 }
 const tables={pre_stars:Buffer.concat([tiles[1].subarray(0,16),starEnd(rom),tiles[1].subarray(224)]),pre_school:school,pre_tiles:Buffer.concat(tiles),pre_colors:Buffer.concat(colors),pre_wands:slice(0xb1d7,23),pre_bubbles:slice(0xaeb2,32)};
 const emit=([name,b])=>'static const uint8_t '+name+'[]={'+[...b]+'};\n';
 return '#ifdef FF3_PRECAST_GRID\n'+emit(['star_grid',starEnd(rom,true)])+emit(['star_last',tables.pre_stars])+
  '#else\n'+Object.entries(tables).map(emit).join('')+'#endif\n';
}
// 33/BB66 selects BB68's lightning layout. Preserve all 40 source
// cells as 24 pairs. The other four-frame phase is completely blank.
export function lightningAssets(rom,tiles){
 const source=magicSource(rom,{spell:59,enemySpecial:18,mask:240,profile:0});
 const poses=source.frames.filter(f=>f.pc===0xbb94),raw=poses[0].raw;
 check(poses.length===32&&source.sounds.length===2&&poses.every((f,i)=>
  i&4?f.raw.every(x=>x===240):f.raw.equals(raw)),'BB66 thunder cadence');
 const cells=new Map(),reverse=x=>parseInt(x.toString(2).padStart(8,'0').split('').reverse().join(''),2);
 for(let i=0;i<160;i+=4){
  const [y,t,a,x]=raw.subarray(i,i+4),row=(y-24)>>4,key=row*256+x,half=(y-24)&8;
  check(x>=200&&x<=240&&y>=24&&y<=144&&!((x|y)&7)&&(a&63)===3&&t>=73&&t<105,'Thunder source geometry');
  if(!cells.has(key))cells.set(key,[null,null]);
  const pair=cells.get(key);
  check(!pair[half>>3],'Distinct thunder cells');
  const tile=tiles.subarray((t-73)*16,(t-72)*16);
  pair[half>>3]=Buffer.from(Array.from({length:16},(_,j)=>{
   const v=tile[a&128?j^14:j];return a&64?reverse(v):v;
  }));
 }
 const patterns=[],oam=[],lines=Buffer.alloc(128);
 for(const [key,pair] of cells){
  const row=key>>8,x=(key&255)-80;
  const bytes=Buffer.concat(pair.map(p=>p??Buffer.alloc(16)));
  let tile=patterns.findIndex(p=>p.equals(bytes));
  if(tile<0)tile=patterns.push(bytes)-1;
  oam.push(16+row*16,x,tile*2,11);
  lines.fill(lines[row*16]+1,row*16,row*16+16);
 }
 check(cells.size===24&&Math.max(...lines)<=6,'BB66 object budget');
 return {bolt_tiles:Buffer.concat(patterns),bolt_oam:oam,bolt_lines:lines,bolt_palette:poses[0].palette};
}
// BB68 flame uses the two centre columns of BBA8's grid.
// Phase B mirrors A, including opposing source flips in row four.
export function enemySpellAssets(rom,tiles){
 const run=(spell,enemySpecial,mask)=>magicSource(rom,{spell,enemySpecial,mask,profile:0});
 const explode=run(67,12,128),red=rom[offset(0x33,0xbb3e)];
 const pulse=explode.frames.filter(f=>f.pc===0x8785);
 check(pulse.length===32&&pulse.every((f,i)=>f.ink===(i%4===1?red:15))&&explode.sounds.length===1&&!run(67,12,0).sounds.length,'BB38 explode cadence');
 const gaze=run(69,11,128),gazeColor=rom[offset(0x32,0x804b+69-56)];
 const blink=gaze.frames.filter(f=>f.pc===0x8785);
 check(blink.length===32&&blink.every((f,i)=>f.ink===(i%4===1?gazeColor:15))&&gaze.sounds.length===1,'BB23 gaze cadence and sound');
 const shift=run(77,11,128),flame=run(57,16,240);
 const stripes=shift.frames.filter(f=>f.pc===0x8785),poses=flame.frames.filter(f=>f.pc===0xbb94);
 const color=rom[offset(0x32,0x804b+77-56)];
 check(stripes.length===32&&stripes.every((f,i)=>f.ink===(i%4===1?color:15))&&shift.frames.at(-2).ink===15,'877F flash cadence');
 check(poses.length===32&&flame.sounds.length===2&&shift.sounds.length===1,'BB68/BB23 waits and sounds');
 const cells=[],indices=[],reverse=x=>parseInt(x.toString(2).padStart(8,'0').split('').reverse().join(''),2);
 for(let i=0;i<32;i++){
  const raw=poses[i].raw,mirror=!!(i&4);
  for(let j=0;j<32;j++){
   const at=j*4,k=(j^Number(mirror))*4;
   check(raw[at]===24+(j>>1)*8&&raw[at+3]===216+(j&1)*8&&raw[at+1]===poses[0].raw[k+1]&&raw[at+2]===(poses[0].raw[k+2]^(mirror?64:0)),'BBA8 flame geometry');
  }
  check(raw.subarray(128).every(x=>x===240),'All visible flame cells accounted for');
 }
 for(let row=0;row<8;row++)for(let col=0;col<2;col++){
  const pair=Buffer.concat([0,1].map(d=>{
   const raw=poses[0].raw,i=(row*4+d*2+col)*4,start=(raw[i+1]-73)*16;
   check(start>=0&&start<512&&!(raw[i+2]&128),'Flame tile index');
   const t=tiles.subarray(start,start+16);return raw[i+2]&64?t.map(reverse):t;
  }));
  const index=cells.findIndex(t=>t.equals(pair));indices.push((index<0?cells.push(pair)-1:index)*2);
 }
 check(cells.length*32<=256,'BB68 aligned staging capacity');
 return {boss_flame:Buffer.concat(cells),boss_pair:indices,boss_palette:poses[0].palette,
  boss_ink:cgbPalette(Buffer.from([color,gazeColor,rom[offset(0x32,0x804b+68-56)],rom[offset(0x32,0x97c4)],red]))};
}
// BB61/BBA8 scatters forty 8x8 cells. Pack their actual ink, including
// partially occupied rows, into transparent 8x16 pairs on VRAM bank 1.
export function blizzardAssets(rom,tiles){
 const source=magicSource(rom,{spell:58,enemySpecial:17,mask:240,profile:0});
 const poses=source.frames.filter(f=>f.pc===0xbb94),patterns=[],lines=Buffer.alloc(144),objects=[];
 check(poses.length===32&&source.sounds.length===2,'BB61 cadence');
 for(let i=0;i<32;i++)check(poses[i].raw.equals(poses[i&4].raw),'BB61 two states');
 for(const f of [poses[0],poses[4]]){
  const raw=f.raw,oam=[],used=Buffer.alloc(144),dots=[];
  for(let j=0;j<160;j+=4){
   const [y,t,a,x]=raw.subarray(j,j+4);
   check(x>=200&&x<=240&&y>=24&&y<=144&&!((x|y)&7)&&a===3&&t>=73&&t<=76,'Blizzard cell');
   for(let h=0;h<8;h++)for(let w=0;w<8;w++){
    const at=(t-73)*16+2*h,v=((tiles[at]>>(7-w))&1)|(((tiles[at+1]>>(7-w))&1)<<1);
    if(v)dots.push([x-80+w,y-24+h,v]);
   }
  }
  dots.sort(([x,y],[u,v])=>y-v||x-u);
  const memo=new Map();
  function pack(ids){
   if(!ids.length)return [];
   const key=ids.join();
   if(memo.has(key))return memo.get(key);
   const [left,y]=dots[ids[0]],plans=[];
   for(let x=Math.max(120,left-7);x<=Math.min(160,left);x++){
    const inside=[],rest=[];
    for(const id of ids){
     const [u,v]=dots[id];(u>=x&&u<x+8&&v<y+16?inside:rest).push(id);
    }
    if(plans.some(p=>inside.every(id=>p.inside.includes(id))))continue;
    plans.push({x,y,inside,rest});
   }
   const best=plans.filter(p=>!plans.some(q=>q!==p&&p.inside.every(id=>q.inside.includes(id))))
    .map(p=>[p,...pack(p.rest)]).sort((a,b)=>a.length-b.length)[0];
   memo.set(key,best);return best;
  }
  for(const {x,y,inside} of pack(dots.map((_,i)=>i))){
   const tile=Buffer.alloc(32);
   for(const i of inside){
    const [u,v,c]=dots[i];
    for(let b=0;b<2;b++)if(c&(1<<b))tile[2*(v-y)+b]|=128>>(u-x);
   }
   let id=patterns.findIndex(p=>p.equals(tile));
   if(id<0)id=patterns.push(tile)-1;
   oam.push(16+y,x,id*2,11);
   for(let k=y;k<y+16;k++){used[k]++;lines[k]=Math.max(lines[k],used[k]);}
  }
  objects.push(Buffer.from(oam));
 }
 check(patterns.length<=64&&objects.every(o=>o.length<=120)&&Math.max(...lines)<=6,'Blizzard OAM budget');
 return {ice_tiles:Buffer.concat(patterns),ice_a:objects[0],ice_b:objects[1],ice_lines:lines,ice_palette:poses[0].palette};
}
// A400/A4F6 prepare eight independent 64-byte records, including the
// original empty-slot and slot flag bytes. Share only identical immutable
// records. Store a separate tuple per unique formation/count arrangement.
export function enemyDictionary(){
 const rows=[],ids=new Map(),pages=[121,122,196];
 function pack(records){
  check(records.length===520,'Enemy record tuple');
  const tuple=Buffer.alloc(24);
  for(let i=0;i<8;i++){
   const row=records.subarray(i*64,i*64+64),key=row.toString('hex');
   if(!ids.has(key)){ids.set(key,rows.length);rows.push(Buffer.from(row));}
   const index=ids.get(key),bank=pages[index>>8];
   check(bank&&rows[index].equals(row),'Enemy prototype page');
   tuple[2*i]=index&255;tuple[2*i+1]=bank;
  }
  records.copy(tuple,16,512);
  return tuple;
 }
 function emit(groups){
  for(let i=0;i<rows.length;i+=256){
   const bank=pages[i>>8];
   check(!groups.has(bank),'Conflicting prototype page');
   groups.set(bank,[{name:'live_enemy_page'+bank,records:Buffer.concat(rows.slice(i,i+256))}]);
  }
 }
 return {pack,emit};
}
export async function liveCommandAssets(rom,gen,profiles,paired=false){
 if(paired)await appendWandPage(rom,gen);
 await fs.writeFile(gen+'/precast-assets.h',precastAssets(rom));
 const state=sourceInitialState(rom),groups=new Map(),descriptors=[],proof=[],owners=new Map(),dictionary=enemyDictionary();
 for(const p of profiles){const [formation,...rest]=p.key,counts=rest.slice(0,4),back=!!rest[4];
  const {m}=initializedBattle(rom,{formation,counts,back,rows:[0,0,0,0],terrain:0,partyState:state}),c=m.c;
  const records=Buffer.concat([Buffer.from(c.m.subarray(0x7675,0x7875)),Buffer.from(c.m.subarray(0x7ec4,0x7ecc))]),flags=(c.m[0x7d68]>>7)|((c.m[0x7d68]&64)<<1)|((formation>>8)<<3);
  // Source indices must match the spatial catalog; do not attach a record to
  // a different image simply because its monster ID occurs elsewhere.
  check(Buffer.from(c.m.subarray(0x7da7,0x7daf)).equals(Buffer.from(p.types)),'Enemy property/spatial slot identity');
  for(let i=0;i<8;i++)if(p.types[i]!==255)check((records[i*64+44]&135)===(128|i),'Enemy property slot flags');
  const key=records.toString('hex');
  if(!owners.has(key)){
   const bank=paired?219:profiles.length>72?[121,122,123,30,218,219,33,58][Math.floor(owners.size/30)]:121+Math.floor(owners.size/24);
   check(Number.isInteger(bank)&&(!paired||owners.size<682),'Enemy record page capacity');
   const name='live_enemy_records'+p.profile;
   if(!groups.has(bank))groups.set(bank,[]);
   groups.get(bank).push({name,records:paired?dictionary.pack(records):records});owners.set(key,{name,bank});
  }
  const {name,bank}=owners.get(key);
  descriptors.push({name,bank,flags});proof.push({profile:p.profile,bank,name,source:'31/A400,A4F6..A65D',sha256:hash(records)});
 }
 if(paired)dictionary.emit(groups);
 const files=[];for(const [bank,rows]of groups){const file=gen+'/live-command'+bank+'.c';await fs.writeFile(file,'#pragma bank '+bank+'\n#include <stdint.h>\n'+rows.map(({name,records})=>'const uint8_t '+name+'[]={'+[...records]+'};').join('\n'));files.push(file);}
 await fs.writeFile(gen+'/live-command-assets.h','#include <stdint.h>\ntypedef struct {const uint8_t *records;uint8_t bank,flags;} LiveCommandAsset;\n#define LIVE_COMMAND_PROFILES '+profiles.length+'\n'+[...owners.values()].map(d=>'extern const uint8_t '+d.name+'[];').join('\n')+'\n#if !defined(FF3_PAIRED) || defined(FF3_COMMAND_DIRECTORY)\n'+(paired?'':'static ')+'const LiveCommandAsset live_command_assets[]={'+descriptors.map(d=>'{'+[d.name,d.bank,d.flags]+'}').join(',')+'};\n#else\nextern const LiveCommandAsset live_command_assets[];\n#endif\n');
 if(paired){
  const file=gen+'/live-command204.c';
  await fs.writeFile(file,'#pragma bank 204\n#define FF3_COMMAND_DIRECTORY\n#include "live-command-assets.h"\n');
  files.push(file);
 }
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
 const reflect={...(profiles.some(p=>p.reserve)?{...blizzardAssets(rom,records[58]),drain_tiles:records[9].subarray(0,32),drain_palette:records[9].subarray(512,520),drain_sine:sine}:{}),...lightningAssets(rom,records[59]),...enemySpellAssets(rom,records[57]),reflect_oam:rom.subarray(start,start+64),reflect_palette:cgbPalette(m.ppu.bytes.subarray(0x3f1c,0x3f20)),
  reflect_tiles:Buffer.concat([0,2,1,3].map(i=>shield.subarray(i*16,i*16+16)))};
 await fs.writeFile(gen+'/reflect-assets.h',(reflect.ice_a?'#define FF3_BLIZZARD 1\n':'')+Object.entries(reflect).map(([name,b])=>'static const uint8_t '+name+'[]={'+[...b]+'};\n').join(''));
 const arrays={spiral_sine:sine,spiral_angles:angles,spiral_tiles:spiral.subarray(0,32),spiral_palette:spiral.subarray(512,520)};
 await fs.writeFile(gen+'/spiral-assets.h',Object.entries(arrays).map(([name,b])=>'static const uint8_t '+name+'[]={'+[...b]+'};\n').join(''));
 await fs.writeFile(gen+'/quake-assets.h','static const uint8_t quake_tiles[]={'+[...quake.subarray(0,192)]+'};\nstatic const uint8_t quake_palette[]={'+[...quake.subarray(512,520)]+'};\n');
 await fs.appendFile(gen+'/live-command-assets.h',liveItemMacro(rom)+'static const uint8_t live_status_magic[]={'+[...liveStatusMagic(rom,paired)]+'};\n');
 await fs.writeFile(gen+'/../live-command-resources.json',JSON.stringify({scope:'Original initial enemy properties; live party and all action results are runtime state',profiles:proof,statusMagic:{source:'30/98C0+id*8 effect/animation; B953 learned actions, separate monster gate',ids:[...liveStatusMagic(rom,paired)].flatMap((v,i)=>v?[i]:[])}},null,2));return files;
}

// 3D/BD4D chooses a formation; 2F/A02A,A0C8,9FAA then derive the
// counts/layout. Compile spatial resources for every count in the current
// field's complete group, never an entry/action movie or a fallback picture.
import {reinforcementPlane,reinforcementAssets,shareEntry} from './reinforcement-source.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
import fs from 'node:fs/promises';
import {profilePool,chrTails} from './profile-pool.mjs';
import {grottoBattles,finalBattles,darkGuardians,summitBattles,weaponRooms,elderRoom,darkBattles,odinRoom,saroniaBattles,goldorRoom,sewerRescue,krakenRoom,prisonGuard,gutscoRoom,medusaRoom,neptoSea,ratRoom,bahamutRoom,djinnRoom,encounterCatalog,journeyCatalog,pairedCatalog,buildEncounterIndex} from './encounter-catalog.mjs';
import {cloudProjection,finalHeader} from './battle-final-assets.mjs';
import {risingBoss} from './battle-boss-cells.mjs';
import {earthRoom,fireRoom,windRoom,openingRoom,storySites} from './story-field-source.mjs';
import {check,hash} from './source.mjs';
import {battleCpu,originalFormation} from './battle-placement-source.mjs';
import {segment} from './state-source.mjs';
import {statusVideoOracle} from './battle-status-video.mjs';
import {divisionAssets} from './division-assets.mjs';
import {divides,divisionAxis,cloudPlane,residentEnemy,enemyOffset,storyPlacement,columnShift} from './battle-resident-bg.mjs';
import {slashPlan,summonProgram} from './summon-program.mjs';
import {hitFlashAssets} from './battle-hit-assets.mjs';
import {terrainAssets} from './battle-terrain.mjs';
import {strikeAssets} from './battle-strike-assets.mjs';
import {effectsAssets} from './battle-effects-assets.mjs';
import {nativePartyTiles} from './battle-party-oam-source.mjs';
const at=(b,c)=>16+b*8192+(c&8191);
// B68D temporarily aliases BG5 to BG7 on two Sealed Cave layouts.
// Prove every sampled index, including zero written by the death wipe.
// The palette rows can differ at an unused index.
export function checkSeamAlias({maps,patterns,palette}){
 check(maps.length===1232&&palette.length>=64,'Seam plane extent');
 for(let i=0;i<616;i++)if((maps[i+616]&7)===5){
  const at=maps[i]*16;
  check(at+16<=patterns.length,'Seam tile reference');
  let used=1;
  for(let y=at;y<at+16;y+=2)for(let x=0;x<8;x++)
   used|=1<<(((patterns[y]>>x)&1)|(((patterns[y+1]>>x)&1)<<1));
  for(let k=0;k<4;k++)if(used&(1<<k))
   check(palette.readUInt16LE(40+k*2)===palette.readUInt16LE(56+k*2),'B68D seam palette mismatch');
 }
}
// Only bank 204 needs the profile-to-terrain lookup. ROM0 keeps a
// compact set of unique rows, still directly indexed by the raster code.
// Stone and death compositors are both in 124 and can share one directory.
export function shareWorldDescriptors(s,type){
 if(type==='TerrainAsset'){
  const re=/static const TerrainAsset terrain_assets\[\]=\{(.*)\};/;
  const rows=s.match(re)[1].match(/\{[^{}]+\}/g);
  const unique=[...new Set(rows)],index=rows.map(r=>unique.indexOf(r));
  check(rows.length===Number(s.match(/TERRAIN_PROFILES (\d+)/)[1])&&unique.length<=256,'Terrain directory');
  return s.replace(re,'static const TerrainAsset terrain_assets[]={'+unique.join(',')+'};\n#ifdef FF3_TERRAIN_LOOKUP\nstatic const uint8_t terrain_index[]={'+index+'};\n#endif');
 }
 if(type==='ResidentBgAsset')return s.replace(/static const ResidentBgAsset resident_bg_assets\[\]=.*?;/,def=>
  '#ifdef FF3_RESIDENT_IMPORT\nextern const ResidentBgAsset resident_bg_assets[];\n#else\n#ifndef FF3_RESIDENT_EXPORT\nstatic\n#endif\n'+def.slice(7)+'\n#endif');
 return s;
}
// AD2B uses live damage, type and actor coordinates. The remaining
// placement state often repeats across unrelated encounters. Intern
// complete records so the runtime still copies a single unmodified seed.
export async function sharedNumberSeeds(gen,source){
 const table=/const uint8_t effect_seeds\[\]=\{([0-9,]+)\};/;
 const bytes=Buffer.from(source.match(table)[1].split(',').map(Number));
 check(bytes.length%96===0,'Whole numeral seeds');
 const unique=[],indices=[];
 for(let i=0;i<bytes.length;i+=96){
  const row=bytes.subarray(i,i+96);
  let index=unique.findIndex(v=>v.equals(row));
  if(index<0)index=unique.push(row)-1;
  indices.push(index);
 }
 check(unique.length*96+528+8<=16384,'Numeral bank capacity');
 const packed=Buffer.concat(unique);
 check(Buffer.concat(indices.map(i=>packed.subarray(96*i,96*i+96))).equals(bytes),'Exact AD2B seeds');
 await fs.writeFile(gen+'/number-seeds.h','static const uint8_t number_seeds[]={'+indices+'};\n');
 return source.replace(table,'const uint8_t effect_seeds[]={'+packed.join()+'};');
}
// 33/A7A5 selects by spatial layout, then actor and physical target.
// Use the full projected rows as the key so mirrored or shifted views
// only share a block when every angle and both contact points agree.
// Gameplay views are consecutive front/back pairs. The four diagnostic
// slots have identical angles within each pair. Verify before dropping
// any index; this does not mirror or synthesize the contact data.
export function pairedStrikeIndex(index){
 check(index.length>=4&&!(index.length&1)&&index.every((v,i)=>v>=0&&v<=255&&v===index[i&~1]+(i<4?0:i&1)),'Strike direction pair');
 return index.filter((_,i)=>!(i&1));
}
async function strikeLayouts(gen,parts,count,paired){
 const tables=parts.map(s=>Buffer.from(s.split('{')[1].split('}')[0].split(',').map(Number)));
 check(tables.every(t=>t.length===count*32),'Strike layout extents');
 const unique=[],index=[];
 for(let i=0;i<count;i++){
  const row=Buffer.concat(tables.map(t=>t.subarray(i*32,i*32+32)));
  let n=unique.findIndex(u=>u.equals(row));
  if(n<0)n=unique.push(row)-1;
  index.push(n);
 }
 check(unique.length*96<=16384,'Strike layout bank 29');
 await fs.writeFile(gen+'/strike-layouts.h','static const uint8_t strike_layouts[]={'+(paired?pairedStrikeIndex(index):index)+'};\n');
 return parts.map((s,k)=>{
  const packed=Buffer.concat(unique.map(row=>row.subarray(k*32,k*32+32)));
  check(Buffer.concat(index.map(i=>packed.subarray(i*32,i*32+32))).equals(tables[k]),'Exact strike layout '+k);
  return s.slice(0,s.indexOf('{')+1)+packed.join()+'};';
 }).join('\n');
}
// 33/A7A5 uses a spatial layout. Share only identical eight-slot
// projections, including back attacks, offsets and unused targets.
export function centerPage(bytes){
 check(bytes.length%32===0,'Incomplete center row');
 const rows=[],ids=new Map(),index=[];
 for(let at=0;at<bytes.length;at+=32){
  const row=bytes.subarray(at,at+32),key=row.toString('hex');
  if(!ids.has(key)){ids.set(key,rows.length);rows.push(row);}
  index.push(ids.get(key));
 }
 check(rows.length<=256&&rows.length*32+index.length<=16384,'Strike center page capacity');
 check(Buffer.concat(index.map(i=>rows[i])).equals(bytes),'Exact center rows');
 return 'const uint8_t strike_center_index[]={'+index+'};\nconst uint8_t strike_centers[]={'+Buffer.concat(rows).join()+'};';
}
// 9F11 assigns the same four party hands to every formation of
// the same facing. Preserve all eight monster slots, including holes.
// A738 points at eight physical slots. Equal complete rows can share
// an index, including empty slots and the two B93A replacement views.
export function slashHeader(ids,patterns,paired){
 let rows='',values=ids;
 if(paired){
  const unique=new Map(),keys=[];
  check(ids.length%8===0,'Odin flash rows');
  for(let i=0;i<ids.length;i+=8){
   const row=ids.slice(i,i+8).join(',');
   if(!unique.has(row))unique.set(row,unique.size);
   keys.push(unique.get(row));
  }
  // Keep one byte per view plus a packed ninth bit. Slash is read
  // once per A738 target, outside the scanline interrupt.
  check(unique.size<=512&&ids.every(v=>v>=0&&v<=255),'Odin row directory');
  const high=Buffer.alloc(Math.ceil(keys.length/8));
  keys.forEach((key,i)=>high[i>>3]|=(key>>8)<<(i&7));
  rows='slash_rows[]={'+keys.map(k=>k&255).join()+'}, slash_high[]={'+high.join(',')+'}, ';
  values=[...unique.keys()];
 }
 return 'static const uint8_t '+rows+'slash_ids[]={'+values.join()+'}, slash_slots[]={'+patterns.join()+'};\n';
}
// 32/9A69 addresses enemy cursors by physical slot. 33/AD2B uses the
// same slot order but its anchors differ. Keep independent 16-byte
// records, including holes and both facings. A little-endian byte
// offset lets the banked reader fetch a pair without expanding a row.
export function anchorSource(name,bytes){
 const data=Buffer.from(bytes),rows=[],ids=new Map(),offsets=Buffer.alloc(data.length/8);
 check(data.length>0&&data.length%16===0,'Incomplete target coordinates');
 for(let i=0;i<data.length;i+=16){
  const row=data.subarray(i,i+16),key=row.toString('hex');
  if(!ids.has(key)){ids.set(key,rows.length*16);rows.push(row);}
  check(rows.length*16+offsets.length<=16384,'Target coordinate page capacity');
  offsets.writeUInt16LE(ids.get(key),i/8);
 }
 return 'const uint8_t '+name+'[]={'+Buffer.concat(rows).join()+'};\n'+
  'const uint8_t '+name+'_offsets[]={'+offsets.join()+'};\n';
}
export function pairedHands(profiles,hands){
 check(hands.length===24*profiles.length&&profiles.length>=2,'Cursor rows');
 const packed=Buffer.alloc(16*(1+profiles.length)),source=Buffer.from(hands);
 for(const [i,p] of profiles.entries()){
  const side=i&1,row=source.subarray(i*24,i*24+24);
  check(p.profile===i+4&&+p.key[5]===side,'Paired cursor orientation');
  if(i<2)row.copy(packed,side*8,16);
  check(row.subarray(16).equals(packed.subarray(side*8,side*8+8)),'Shared party cursor positions');
  row.copy(packed,16*(i+1),0,16);
 }
 return packed;
}
// FF3_RISING_BATTLE must capture B909 waits and use the same final
// PPU for the command screen, flash masks and BEA4.
const risingPlane=n=>cloudPlane(n)||[77,78,79,80,81,82,85,359,360,361,366,367,368,371,372,375,381].includes(n);
export async function encounterScreenAssets(rom,gen,battle,{map=29,maps=[map],journey=false,worldRoute=false,region,paired=false}={}){
 const world=0,group=rom[at(0x2e,0x92f0)+map],background=rom[at(0x39,0xbc00)+map];
 check([0,8].includes(background),'Registered terrain consumer');
 check(maps.includes(map),'Primary map belongs to catalog');
 const catalog=paired?pairedCatalog(rom):journey?journeyCatalog(rom,worldRoute,region):encounterCatalog(rom,maps),formations=catalog.formations,profiles=[],keys=[],bounds=[];
 // World 4 shares ROM property page 1, not the surface room whitelist.
 if(journey)maps=catalog.maps.map(m=>m.map+(m.world===4?512:m.world?256:0));
 const events=paired?[fireRoom(rom),earthRoom(rom),openingRoom(rom),windRoom(rom),djinnRoom(rom),bahamutRoom(rom),ratRoom(rom),neptoSea(rom),medusaRoom(rom),gutscoRoom(rom),krakenRoom(rom),storySites(rom)[0],sewerRescue(rom),goldorRoom(rom),...saroniaBattles(rom),odinRoom(rom),...darkBattles(rom),...grottoBattles(rom),elderRoom(rom),...weaponRooms(rom),...summitBattles(rom),...darkGuardians(rom),...finalBattles(rom)]:worldRoute?[region?earthRoom(rom):fireRoom(rom)]:map===181?storySites(rom):[];
 if(worldRoute)for(const event of events)if(!maps.includes(event.map+event.world*256))maps.push(event.map+event.world*256);
 // Keep stable indexes for the existing paired catalog, including event owners.
 const order=[...new Set([...formations,...events.map(e=>e.formation)])];
 if(paired){
  const phase=n=>[357,376,400].includes(n)?29:[345,346,347,350,354,355,356,495,496,497,498,372,373,374,375].includes(n)?28:n===371||n===377?27:n>=365&&n<=369&&n!==368?26:n===336||n===337||n===368?25:(n>=322&&n<=325)||n===363||n===384?24:n===382||n===388?23:n===381?22:n>=499&&n<=510?21:n===299?20:n>=296&&n<=311?19:[271,272,274].includes(n)?18:n>=292&&n<=295?17:n===361||n===380?16:n===360||n===290||n===291?15:n===401||(n>=284&&n<=289)?14:n===359?13:n>=259&&n<=262||n>=279&&n<=283?12:n===83||n>=40&&n<=44?11:n===81||n>=30&&n<=34?10:n===80||n>=25&&n<=29||n>=63&&n<=66?9:n===59?8:n>=22&&n<=24||n>=57&&n<=59?7:n===87?6:n===79||n>=16&&n<=21?5:[88,89,90].includes(n)?4:[13,14,15,85].includes(n)?3:n>=45&&n<=48?1:n>=3&&n<=12||n===254||n===78?2:0;
  order.sort((a,b)=>phase(a)-phase(b));
 }
 for(const formation of order){const c=battleCpu(rom);c.m[0x7ced]=formation;c.m[0x7cee]=formation>>8;segment(c,0xa02a,0xa0b7);const ranges=[...c.m.subarray(0x7d6f,0x7d73)],ids=[...c.m.subarray(0x7d6b,0x7d6f)];const event=events.find(e=>e.formation===formation);
  if(event){
   check(ids[0]===event.monster&&ranges.join()===(event.event===83?'68,0,0,0':event.event===81?'136,0,0,0':event.event===48?'36,0,0,0':'17,0,0,0'),'F7 monster and counts');
   segment(c,0x9d6b,0x9d84);
   for(const site of events.filter(e=>e.formation===formation)){
    check(site.monster===event.monster&&site.background===event.background,'Shared F7 battle');
    site.song=c.a;site.graphic=c.m[0x7d73];
   }
  }
  const terrain=event?.background??catalog.terrainByFormation?.[formation]??background;
  bounds.push([formation&255,...ranges,c.m[0x7d68]>>6,...ids,...ids.map(id=>id===255?0:rom[at(0x30,0x8000)+id*16]),formation>>8,terrain]);
  const visit=counts=>{if(counts.length<4){const r=ranges[counts.length];for(let n=r>>4;n<=(r&15);n++)visit([...counts,n]);return;}
   const f=originalFormation(rom,formation,{counts});check(!f.unresolved&&(f.layout!==9||formation===337||risingPlane(formation)||formation===44||formation===328||formation===268||[260,296,302,312,339,342,385,386,387,494,354,495,496,497,498].includes(formation)),'Registered source placement');
   for(const back of [false,true]){keys.push([formation,...counts,+back]);profiles.push(statusVideoOracle(rom,{formation,counts,back,terrain,bossVideo:risingPlane(formation),partyStatus:[0,0,0,0]}));}
  };visit([]);
 }
 if(paired){
  const guard=prisonGuard(rom);
  check(catalog.terrainByFormation[guard.formation]===guard.background,'Guard shares castle terrain');
  events.push(guard);
 }
 const singles=[],swaps=[],pool=paired?profilePool(true):null;
 if(paired)await fs.mkdir(gen+'/raw',{recursive:true});
 const cloudProjections=[];
 let finalPalette;
 const guardians=[[],[]],summit=[[],[]],guards=[[],[]],guardData=[[],[]],scyllaEntry=[],staff=[],odinEntry=[],vault=[],garuda=[],wings=[[],[]],goldor=[],manor=[[],[]],kraken=[],thief=[],gutsco=[],snake=[],medusa=[],rat=[],dragon=[],peak=[],djinn=[],sand=[],wind=[],rising=[],packed=[],extra=[],entryPage=paired?[]:extra,entries=[],terrainOwners=new Map();
 const coastOdin=paired?summonProgram(rom,16,'tokkul').body:null;
 const urOdin=paired?summonProgram(rom,16,'ur').body:null;
 const plans=[],slash=[],odin=summonProgram(rom,16,worldRoute?region:undefined).body;
 const generated=[],descriptors=new Map(),decl=[],proof=[];
 // A31F builds party motion once per facing. PartyVideoAsset already
 // has a separate bank byte. Share both fields only on full equality.
 const motions=new Map(),states=new Map();
 let savedStatus=0;
 const add=(file,type,row)=>{if(!descriptors.has(file))descriptors.set(file,{type,rows:[]});descriptors.get(file).rows.push(row);};
 for(const [j,p]of profiles.entries()){
  // Ordinary planes end at 171. The summon player occupies 230 and
  // the shifted death stamps occupy 233. Keep each DMA source bank-local.
  const i=4+j,base=p.back?2:0,ground=terrainAssets(p,worldRoute);
  const shared=await fs.readFile(battle+'/generated/party'+base+'.c','utf8');
  for(const [name,bytes]of [['tiles',nativePartyTiles(p.chr)],['palette',p.pal],['blocks',p.commandBlocks],['command_palette',p.commandPalette]]){
   const match=shared.match(new RegExp('const uint8_t party_'+name+base+'\\[\\]=\\{([0-9,]*)\\}'));
   check(match&&Buffer.from(match[1].split(',').map(Number)).equals(bytes),'Exact shared party resource '+i+'/'+name);
  }
  p.enemyXOffset=enemyOffset(p.tailSeed[64],p.counts,p.back,p.formation);
  const {dy,bottom=dy}=storyPlacement(p.formation,p.counts,p.back);
  if(dy||bottom||p.formation===46||p.formation===48)p.enemyYOffsets=[dy,bottom];
  if(p.formation===0)p.enemyYOffsets=[-4,-6];
  let entry;
  if(worldRoute&&(p.formation===327||p.formation===340)){
   entry=residentEnemy(p);
   const {m}=initializedBattle(rom,{...p,terrain:84,rows:[0,1,0,1]});
   m.call(0xb469);m.call(0xb304);reinforcementPlane(m);
   p.initialPpu=Buffer.from(m.ppu.bytes);p.frames=[];p.reserve=true;
  }
  // The first CHR page for B909 is deliberately empty. Only after the
  // last shift can hit, spell and death readers own the immutable plane.
  if(risingPlane(p.formation)){p.initialPpu=p.extra.at(-1).ppu;p.frames=[];}
  // B93A may refill a dead caller while the other still lives. The
  // lower replacement is already the one-caller plane. Give both an
  // identical CHR prefix so even a mid-scan page switch needs no upload.
  const pair=p.reserve&&p.formation===340&&p.counts[0]===2;
  const prefix=pair?singles[+p.back].patterns:undefined;
  const bg=residentEnemy(p,prefix),hit=hitFlashAssets(rom,p,bg);
  if(paired&&(p.formation===8||p.formation===10))checkSeamAlias(bg);
  if(paired&&divides(p.formation)){
   p.reserve=true;
   divisionAssets(rom,p,bg,hit);
  }
  if(risingPlane(p.formation)){
   check(bg.patterns.length<=(cloudPlane(p.formation)?2208:2048)&&!bg.objects.length,'Rising plane has a disjoint resident prefix');
   if(p.formation===372||p.formation===375){
    // A single row selector directory serves both graphics and directions.
    const b=risingBoss(rom,p,bg,guardians.flat().at(-1)?.luts);
    guardians[+(p.formation===375)].push(b);
    p.reveal=b.hashes;p.fallHashes=b.fallHashes;
   }else if(p.formation===371||cloudPlane(p.formation)){
    const b=risingBoss(rom,p,bg);
    if(p.formation===376||p.formation===400){
     // Same $C8 source graphic and shift program as the tower. Only
     // the freed-warriors route selects a different pair of palettes.
     const ref=summit[1][+p.back];
     check(['raw','luts','code','updates','fall'].every(k=>ref[k].equals(b[k]))&&
      ref.index.join()===b.index.join(),'Shared Cloud selectors');
     if(p.formation===376){finalPalette??=b.palette;cloudProjections.push(cloudProjection(p,bg));}
     check(b.palette.equals(p.formation===376?finalPalette:ref.palette),'Shared Cloud palette');
    }else summit[+(p.formation===377)].push(b);
    p.reveal=b.hashes;p.fallHashes=b.fallHashes;
   }else{
    const guard=p.formation-366,weapon=guard===0||guard===1;
    const turtle=p.formation===77,side=Number(p.back),prefix=weapon?'weapon'+guard+'_':p.formation===368?'scylla_':p.formation===381?'odin_':p.formation===361?'garuda_':p.formation===360?'goldor_':p.formation===359?'kraken_':p.formation===81?'gutsco_':p.formation===80?'medusa_':p.formation===85?'dragon_':turtle?'wind_':p.formation===79?'rat_':p.formation===78?'djinn_':'',page=weapon?guardData[guard]:p.formation===368?staff:p.formation===381?vault:p.formation===361?wings[side]:p.formation===360?manor[side]:p.formation===359||p.formation===81?thief:p.formation===80?snake:p.formation===85?peak:turtle?entryPage:(p.formation===78||p.formation===79)?sand:extra;
    const shared=guard===1?scyllaEntry[side].luts:p.formation!==368&&p.formation!==381&&p.formation!==361&&p.formation!==359&&p.formation!==85&&p.formation!==82?rising[side].luts:undefined,b=risingBoss(rom,p,bg,shared);
    check(!shared||b.luts.equals(shared),'Shared boss shift tables');
    (weapon?guards[guard]:p.formation===368?scyllaEntry:p.formation===381?odinEntry:p.formation===361?garuda:p.formation===360?goldor:p.formation===359?kraken:p.formation===81?gutsco:p.formation===80?medusa:p.formation===85?dragon:turtle?wind:p.formation===79?rat:p.formation===78?djinn:rising).push(b);p.reveal=b.hashes;p.fallHashes=b.fallHashes;
    if(!p.back)page.push([prefix+'rise_raw',b.raw]);
    page.push([prefix+'rise_code'+side,b.code],[prefix+'fall_code'+side,b.fall]);
   }
  }
  if(p.formation===37||p.formation===329)check(bg.palette.length===32&&bg.objects.length<=(p.formation===37?1:8),'Keep BG 4..7 free for spell casts');
  if(entry){
   const key='reserve_entry'+entries.length;
   entryPage.push([key,shareEntry(entry,bg)]);
   if(p.formation===340&&!pair)singles[+p.back]={profile:i,patterns:bg.patterns,palette:bg.palette};
   entries.push('{0,'+key+','+key+'+1232,0,0,'+entry.objects.length+','+(paired?218:195)+'}');
  }
  let upper;
  if(pair){
   const {m}=initializedBattle(rom,{...p,terrain:79,rows:[0,1,0,1]});
   m.call(0xb469);m.call(0xb304);reinforcementPlane(m,0);
   const variant={...p,replaced:0,initialPpu:Buffer.from(m.ppu.bytes)};
   const view=residentEnemy(variant,bg.patterns),flash=hitFlashAssets(rom,variant,view);
   check(view.patterns.equals(bg.patterns)&&view.palette.equals(bg.palette)&&
    singles[+p.back].palette.equals(bg.palette)&&bg.patterns.length<=2048,'340 shared VRAM and palettes');
   upper={view,flash,bytes:bg.patterns.length};
  }
  function slotPlans(flash){
   const slots=[];
   for(let slot=0;slot<8;slot++){
    let plan;try{plan=p.tailSeed[51+slot]===255&&journey&&!(p.reserve&&slot<6)?Buffer.alloc(10):slashPlan(flash.objects.subarray(slot*64,slot*64+64),paired&&[59,279,280,281,283,289,306,308,323,324,325].includes(p.formation)?coastOdin:paired&&[28,41,42,47].includes(p.formation)?urOdin:odin);}catch(e){throw Error([p.formation,p.counts,+p.back,slot,e.message].join('/'));}
    let k=plans.findIndex(q=>q.equals(plan));
    if(k<0){k=plans.length;plans.push(plan);}
    slots.push(k);
   }
   return slots;
  }
  slash.push(...slotPlans(hit));
  check(bg.patterns.length<=(worldRoute?3584:3776)&&bg.objects.length<=8,'Joint enemy/party/status capacity '+i+' '+JSON.stringify(bg.stats));
  bg.patterns=Buffer.concat([bg.patterns,Buffer.alloc(Math.max(0,2048-bg.patterns.length))]);bg.stats.tiles=bg.patterns.length/16;
  // ROM DMA requires a 16-byte source boundary. Patterns lead their bank;
  // variable-length seeds and byte-copy resources follow, never precede them.
  const values={patterns:bg.patterns,seed:p.seed,input:p.initial,tail:p.tailSeed,status:p.statusSeed,maps:bg.maps,objects:bg.residual,palette:bg.palette,...Object.fromEntries(Object.entries(ground).filter(([k])=>['map','attributes','bindings','luts','spans','source'].includes(k)).map(([k,v])=>['terrain_'+k,v])),...Object.fromEntries(Object.entries(hit).map(([k,v])=>['hit_'+k,v]))};
  const fields=['map','attributes','bindings','luts','spans','source'];
  const code=hash(Buffer.concat(fields.map(k=>values['terrain_'+k])));
  // A738 indexes by physical slot. Keep holes and future summons, trim
  // only *trailing* unreachable slots. Pad each unit to the next DMA boundary.
  if(worldRoute){
   const last=p.reserve?6:p.tailSeed.subarray(51,59).findLastIndex(t=>t!==255)+1;
   check(last>0,'Live flash extent');
   for(const [k,n] of [['maps',704],['objects',64],['attributes',64]])values['hit_'+k]=values['hit_'+k].subarray(0,last*n);
  }
  if(upper){
   values.upper_maps=upper.view.maps;values.upper_objects=upper.view.residual;
   for(const [k,n] of [['maps',704],['objects',64],['attributes',64],['normal',64]])
    values['upper_hit_'+k]=upper.flash[k].subarray(0,6*n);
  }
  if(terrainOwners.has(code))for(const k of fields)delete values['terrain_'+k];
  if(paired){
   await fs.writeFile(gen+'/raw/encounter'+i+'.chr',values.patterns);
   const key=values.seed.toString('hex')+'/'+values.input.toString('hex');
   if(!motions.has(key))motions.set(key,i);
   if(motions.get(key)!==i){delete values.seed;delete values.input;}
   pool.pack(values);
  }
  let bytes=Object.values(values).reduce((n,b)=>n+Math.max(1,b.length),0);
  const pad=worldRoute&&!paired?(-bytes)&15:0;
  if(pad)values.align=Buffer.alloc(pad);
  // Preserve prior bank assignments. New views can use measured free
  // tails of the same byte-addressed pages, never DMA or map slots.
  // 230 also owns the summon code and the high bits of the Odin index.
  // Reserve growing index space here and flash descriptors in 214.
  // Reserve the status directory and game state code in 11. Keep
  // prototype pages in 196 addressable by their 64-byte indices.
  // The last 1 KiB of that page is reserved for death cell indices.
  // Bank 58 has room for 3 KiB beside the throw code and death cells.
  const tails=[12800,13200,13800,13000,15000,15000,14500,14500,14200,13700,14000,12400,12400,10240,10240,7168,8704,8704,9000,8192,2304,2304,2304,2400,2304,2304,1024,5300,7400,5000,3200,4100,6000,5200,5100,5000,5200,4700,3328,7680,4480,8192,3072,2368,2048,1344,16384,16384,16384,16384];
  const capacity=j=>!paired||j<29?16384:(tails[j-29]??0);
  let page=worldRoute?packed.findIndex((n,j)=>n+bytes+pad<=capacity(j)):-1;
  if(page<0){page=packed.length;packed.push(0);}
  packed[page]+=bytes+pad;
  // Ring pages stop at 145. Slots 146..148 and 150 hold new views. Both world bindings
  // (37..41 and 190..194) must stay blank. Only bank-addressed records
  // may share a code bank. Leave 4 KiB for the kernels in 47 and 48.
  const bank=paired?(page<2?35+page:page<8?164+page:page<23?234+page-8:[69,70,71,198,217,233,47,48,57,63,206,209,212,221,223,213,227,228,222,126,127,64,60,61,62,155,21,22,23,205,8,16,230,214,51,50,49,15,67,210,78,76,56,119,11,73,125,196,58,163,118,79,146,147,148,150][page-23]):page<44?128+page:page<66?234+page-44:[71,70,69,68,31,...(worldRoute?[32,33,34,35,36,37,38,39,40,41,7,199]:[])][page-66];
  const motion=paired?motions.get(p.seed.toString('hex')+'/'+p.initial.toString('hex')):i;
  const partyBank=motion===i?bank:proof[motion-4].bank;
  // Keep tail and status in one bank. No additional read at runtime.
  const stateKey=bank+'/'+values.status.toString('hex');
  if(!states.has(stateKey))states.set(stateKey,i);
  const state=paired?states.get(stateKey):i;
  if(state!==i){
   packed[page]-=values.status.length;bytes-=values.status.length;
   savedStatus+=values.status.length;delete values.status;
  }
  if(!terrainOwners.has(code))terrainOwners.set(code,{bank,i});
  const owner=terrainOwners.get(code);
  check(packed[page]<=capacity(page),'Bank-local encounter page '+bank+' profile '+i+' bytes '+bytes);
  const size=Object.values(values).reduce((n,b)=>n+Math.max(1,b.length),0);check(size<=16384&&bank<256,'Encounter ROM bank capacity '+i+' '+size);
  const name=k=>'encounter_'+k+i;for(const k of Object.keys(values))decl.push('extern const uint8_t '+name(k)+'[];');
  const file=gen+'/encounter'+i+'.c';await fs.writeFile(file,'#pragma bank '+bank+'\n#include <stdint.h>\n'+Object.entries(values).map(([k,b])=>'const uint8_t '+name(k)+'[]={'+[...(b.length?b:Buffer.from([0]))]+'};').join('\n'));generated.push(file);
  add('party-video-assets.h','PartyVideoAsset','{'+['encounter_seed'+motion,'encounter_input'+motion,'party_tiles'+base,'party_palette'+base,partyBank]+'}');
  // Tiles and palettes retain their own shared bank (17/19), handled by the
  // live loader. These descriptor pointers are never read using the seed bank.
  add('status-video-assets.h','StatusVideoAsset','{'+[name('tail'),'encounter_status'+state,'party_blocks'+base,'party_command_palette'+base,p.commandBlocks.length,bank,0]+'}');
  add('resident-bg-assets.h','ResidentBgAsset','{'+['patterns','maps','objects','palette'].map(name)+','+[bg.patterns.length,bg.objects.length,bank]+'}');
  add('terrain-assets.h','TerrainAsset','{'+fields.map(k=>'encounter_terrain_'+k+owner.i)+','+[bg.stats.tiles,owner.bank]+'}');
  add('hit-assets.h','HitFlashAsset','{'+['maps','objects','attributes','normal'].map(k=>name('hit_'+k))+','+bank+'}');
  let replacement;
  if(upper){
   replacement={profile:4+profiles.length+swaps.length,source:i,replaced:0,lower:singles[+p.back].profile,
    key:keys[j],reserve:true,prefixBytes:upper.bytes};
   swaps.push({replacement,plans:slotPlans(upper.flash),
    bg:'{'+[name('patterns'),name('upper_maps'),name('upper_objects'),name('palette'),bg.patterns.length,upper.view.objects.length,bank]+'}',
    hit:'{'+['maps','objects','attributes','normal'].map(k=>name('upper_hit_'+k))+','+bank+'}'});
  }
  proof.push({profile:i,motion,state,replacement,prefixBytes:prefix?.length,reveal:p.reveal,fallHashes:p.fallHashes,reserve:p.reserve,key:keys[j],bank,bytes:size,types:[...p.tailSeed.subarray(51,59)],layout:p.tailSeed[64],enemyXOffset:p.enemyXOffset,enemyYOffsets:p.enemyYOffsets??[0,0],residualObjects:bg.objects.length,seed:p.seed.toString('hex'),input:p.initial.toString('hex'),tail:p.tailSeed.toString('hex'),status:p.statusSeed.toString('hex'),patternsSha256:hash(bg.patterns),mapsSha256:hash(bg.maps)});
 }
 if(worldRoute){
  const {record,fade}=reinforcementAssets(rom),tower=reinforcementAssets(rom,340);
  if(entries.length)check(entries.length===6&&[327,340].every((id,i)=>proof.filter(p=>p.reserve&&p.key[0]===id).every((p,j)=>p.key[1]===1+(j>>1)&&p.key[5]===(j&1))),'Reserve entry order');
  if(swaps.length){
   check(swaps.length===2&&swaps.every(({replacement:r},i)=>r.key[5]===i&&r.source===swaps[0].replacement.source+i&&r.lower===singles[0].profile+i),'340 view ordering');
   for(const v of swaps){
    add('resident-bg-assets.h','ResidentBgAsset',v.bg);
    add('hit-assets.h','HitFlashAsset',v.hit);
    slash.push(...v.plans);
   }
   const r=swaps[0].replacement;
   await fs.writeFile(gen+'/tower-planes.h','#define TOWER_PAIR '+r.source+'\n#define TOWER_LOWER '+r.lower+'\n#define TOWER_UPPER '+r.profile+'\n');
  }else await fs.writeFile(gen+'/tower-planes.h','');
  let baseline;
  for(const terrain of [0,1,2,3,4,5,7,...(paired?[16,11,8]:[])]){
   const p=statusVideoOracle(rom,{formation:60,counts:[2,0,0,0],terrain,back:false,partyStatus:[0,0,0,0]}),t=terrainAssets(p,true);
   baseline??=t;
   check(['map','attributes','bindings','luts','spans'].every(k=>t[k].equals(baseline[k])),'Shared outdoor bindings');
   extra.push(['outdoor'+terrain,Buffer.concat([t.source,p.bgPalette.subarray(16,24)])]);
  }
  const lines=[];
  if(rising.length){
   check(rising.length===2,'Both reveal directions');
   lines.push('#define RISING_PLANE 1','#ifdef RISING_DATA');
   for(const [i,b]of rising.entries()){
    lines.push('static const uint16_t rise_index'+i+'[]={'+b.index+'};');
    // Keep the large selector LUTs in 116, move both map deltas to
    // the shared bank 5 map reader after the pinned audio region.
    if(paired)guardData[0].push(['rise_updates'+i,b.updates]);
    for(const k of paired?['luts']:['updates','luts'])lines.push('static const uint8_t rise_'+k+i+'[]={'+[...b[k]]+'};');
   }
   if(paired){
    check(dragon.length===2,'Both Bahamut directions');
    const tables=[];
    for(const [i,b]of dragon.entries()){
     lines.push('static const uint16_t dragon_index'+i+'[]={'+b.index+'};');
     for(const k of ['updates','luts'])tables.push('const uint8_t dragon_'+k+i+'[]={'+[...b[k]]+'};');
    }
    lines.push('static const uint8_t dragon_pal[]={'+[...dragon[0].palette]+'};');
    // The two payloads follow the fixed-address summon programs.
    const data=gen+'/dragon-entry.c',rows=gen+'/dragon-rows.c';
    check(peak.reduce((n,[,v])=>n+v.length,0)<=15000,'Bahamut entry bank');
    await fs.writeFile(data,'#pragma bank 205\n#include <stdint.h>\n'+peak.map(([k,v])=>'const uint8_t '+k+'[]={'+[...v]+'};').join('\n')+'\n');
    check(medusa.length===2,'Both Medusa directions');
    for(const [i,b]of medusa.entries()){
     lines.push('static const uint16_t medusa_index'+i+'[]={'+b.index+'};');
     tables.push('const uint8_t medusa_updates'+i+'[]={'+[...b.updates]+'};');
    }
    lines.push('static const uint8_t medusa_pal[]={'+[...medusa[0].palette]+'};');
    // Goldor reuses the Salamander row selectors. Split the static
    // byte streams by direction, retaining a single raw CHR source.
    check(garuda.length===2,'Both Garuda directions');
    for(const [i,b] of garuda.entries()){
     lines.push('static const uint16_t garuda_index'+i+'[]={'+b.index+'};');
     const path=gen+'/garuda-entry'+i+'.c';
     const maps=i?garuda.map((g,j)=>'const uint8_t garuda_luts'+j+'[]={'+[...g.luts]+'};').join('\n')+'\n#define GARUDA_LUTS\n#include "dragon-rows.inc"\n':garuda.map((g,j)=>'const uint8_t garuda_updates'+j+'[]={'+[...g.updates]+'};').join('\n')+'\n#define GARUDA_ROWS\n#include "dragon-rows.inc"\n';
     await fs.writeFile(path,'#pragma bank '+(1+i)+'\n#include <stdint.h>\n'+wings[i].map(([k,v])=>'const uint8_t '+k+'[]={'+[...v]+'};').join('\n')+'\n'+maps);
     generated.push(path);
    }
    lines.push('static const uint8_t garuda_pal[]={'+[...garuda[0].palette]+'};');
    // 366 shares Salamander's column selectors and 367 uses Scylla's.
    // Their raw CHR, shift programs and map deltas remain independent.
    for(const [g,views]of guards.entries()){
     check(views.length===2,'Both weapon guardian directions');
     const key='weapon'+g+'_';
     for(const [i,b]of views.entries()){
      lines.push('static const uint16_t '+key+'index'+i+'[]={'+b.index+'};');
      guardData[g].push([key+'updates'+i,b.updates]);
     }
     lines.push('static const uint8_t '+key+'pal[]={'+[...views[0].palette]+'};');
    }
    // B909 and BEA4 read the raw CHR once for each forward/reverse
    // shift sequence. Keep both facings beside their bank-local reader.
    for(const [name,bank,chunks,views,objects] of [
     ['odin',45,14,odinEntry,vault],['scylla',231,18,scyllaEntry,staff]
    ]){
     check(views.length===2,'Both directions for '+name);
     for(const [i,b]of views.entries()){
      check(b.index.length===chunks+1&&b.raw.length===64*chunks,name+' shift chunks');
      lines.push('static const uint16_t '+name+'_index'+i+'[]={'+b.index+'};');
      objects.push([name+'_luts'+i,b.luts],[name+'_updates'+i,b.updates]);
     }
     lines.push('static const uint8_t '+name+'_pal[]={'+[...views[0].palette]+'};');
     const file=gen+'/'+name+'-entry.c';
     check(objects.reduce((sum,[,bytes])=>sum+bytes.length,0)<16384,name+' reveal page');
     await fs.writeFile(file,'#pragma bank '+bank+'\n#include <stdint.h>\n'+objects.map(([k,v])=>'const uint8_t '+k+'[]={'+[...v]+'};').join('\n')+'\n#define '+name.toUpperCase()+'_ROWS\n#include "dragon-rows.inc"\n');
     generated.push(file);
    }
    check(goldor.length===2,'Both Goldor directions');
    for(const [i,b]of goldor.entries()){
     lines.push('static const uint16_t goldor_index'+i+'[]={'+b.index+'};');
     tables.push('const uint8_t goldor_updates'+i+'[]={'+[...b.updates]+'};');
     const path=gen+'/goldor-entry'+i+'.c';
     await fs.writeFile(path,'#pragma bank '+(i?203:226)+'\n#include <stdint.h>\n'+manor[i].map(([k,v])=>'const uint8_t '+k+'[]={'+[...v]+'};').join('\n')+'\n');
     generated.push(path);
    }
    lines.push('static const uint8_t goldor_pal[]={'+[...goldor[0].palette]+'};');
    check(kraken.length===2,'Both Kraken directions');
    for(const [i,b]of kraken.entries()){
     thief.push(['kraken_luts'+i,b.luts]);
     lines.push('static const uint16_t kraken_index'+i+'[]={'+b.index+'};');
     tables.push('const uint8_t kraken_updates'+i+'[]={'+[...b.updates]+'};');
    }
    lines.push('static const uint8_t kraken_pal[]={'+[...kraken[0].palette]+'};');
    check(gutsco.length===2,'Both Gutsco directions');
    for(const [i,b]of gutsco.entries()){
     lines.push('static const uint16_t gutsco_index'+i+'[]={'+b.index+'};');
     tables.push('const uint8_t gutsco_updates'+i+'[]={'+[...b.updates]+'};');
    }
    lines.push('static const uint8_t gutsco_pal[]={'+[...gutsco[0].palette]+'};');
    check(rat.length===2,'Both Giant Rat directions');
    for(const [i,b]of rat.entries()){
     lines.push('static const uint16_t rat_index'+i+'[]={'+b.index+'};');
     tables.push('const uint8_t rat_updates'+i+'[]={'+[...b.updates]+'};');
    }
    lines.push('static const uint8_t rat_pal[]={'+[...rat[0].palette]+'};');
    check(djinn.length===2,'Both Djinn directions');
    for(const [i,b]of djinn.entries()){
     lines.push('static const uint16_t djinn_index'+i+'[]={'+b.index+'};');
     tables.push('const uint8_t djinn_updates'+i+'[]={'+[...b.updates]+'};');
    }
    lines.push('static const uint8_t djinn_pal[]={'+[...djinn[0].palette]+'};');
    check(wind.length===2,'Both Land Turtle directions');
    for(const [i,b]of wind.entries()){
     lines.push('static const uint16_t wind_index'+i+'[]={'+b.index+'};');
     tables.push('const uint8_t wind_updates'+i+'[]={'+[...b.updates]+'};');
    }
    await fs.writeFile(rows,'#pragma bank 211\n#include <stdint.h>\n'+tables.join('\n')+'\n#include "dragon-rows.inc"\n');
    generated.push(data,rows);
    lines.push('static const uint8_t wind_pal[]={'+[...wind[0].palette]+'};');
   }
   lines.push('static const uint8_t rise_pal[]={'+[...rising[0].palette]+'};','#endif');
  }
  await fs.writeFile(gen+'/rising-plane.h',lines.join('\n')+'\n');
  check(extra.reduce((n,[,v])=>n+v.length,0)<=16384,'Shared CHR bank 195');
  // Keep the 82 reveal/fall beside outdoor CHR. Reinforcement entry
  // descriptors already carry a bank, so no runtime special case is needed.
  if(paired){
   const thiefFile=gen+'/gutsco-entry.c',flashDirectory=gen+'/flash-directory.c';
   await fs.writeFile(thiefFile,'#pragma bank 220\n#include <stdint.h>\n'+thief.map(([k,v])=>'const uint8_t '+k+'[]={'+[...v]+'};').join('\n')+'\n#define KRAKEN_ROWS\n#include "dragon-rows.inc"\n'+'\n');
   // Keep all four pointers and the bank together. Leave strike DMA at the start of bank 54.
   await fs.writeFile(flashDirectory,'#pragma bank 214\n#define FF3_POOL_DATA\n#include "hit-assets.h"\n');
   generated.push(thiefFile,flashDirectory);
   const serpent=gen+'/medusa-entry.c';
   await fs.writeFile(serpent,'#pragma bank 28\n#include <stdint.h>\n'+snake.map(([k,v])=>'const uint8_t '+k+'[]={'+[...v]+'};').join('\n')+'\n');
   generated.push(serpent);
   const jinn=gen+'/djinn-entry.c';
   await fs.writeFile(jinn,'#pragma bank 34\n#include <stdint.h>\n'+sand.map(([k,v])=>'const uint8_t '+k+'[]={'+[...v]+'};').join('\n')+'\n');
   generated.push(jinn);
   const file=gen+'/reserve-entry.c';
   check(entryPage.length===11&&entryPage.reduce((n,[,v])=>n+v.length,0)<=16384,'Complete reinforcement entry bank');
   await fs.writeFile(file,'#pragma bank 218\n#include <stdint.h>\n'+entryPage.map(([k,v])=>'const uint8_t '+k+'[]={'+[...v]+'};').join('\n'));
   generated.push(file);
  }
  const path=gen+'/world-extra.c';
  await fs.writeFile(path,'#pragma bank 195\n#include <stdint.h>\n'+extra.map(([k,v])=>'const uint8_t '+k+'[]={'+[...v]+'};').join('\n'));generated.push(path);
  await fs.writeFile(gen+'/world-extra.h',(paired?extra.concat(entryPage,sand,peak,snake,thief,...manor,...wings,vault,staff,...guardData):extra).map(([k])=>'extern const uint8_t '+k+'[];').join('\n')+'\n#ifdef RESERVE_ENTRY\n'+(entries.length?'static const ResidentBgAsset reserve_entry[]={'+entries.join(',')+'};\n#define RESERVE_PLANES 1\n':'')+'#endif\n#ifdef RESERVE_COMMAND\nstatic const uint8_t reserve_record[]={'+[...record,...tower.record]+'};\n#endif\n#ifdef RESERVE_FADE\nstatic const uint8_t reserve_rows[]={'+Array.from({length:84},(_,i)=>(8+i+Math.floor((i+3)/7))%55).join(',')+'};\nstatic const uint8_t division_rows[]={'+Array.from({length:80},(_,i)=>(8+divisionAxis(i))%55).join(',')+'};\nstatic const uint8_t reserve_fade[]={'+[...fade]+'};\n#endif\n');
 }
 let poolStats;
 if(paired){
  const {files,stats}=await pool.emit(gen);
  check(!scyllaEntry.length||!files.includes(gen+'/pool231.c'),'CHR spill overlaps Scylla row bank');
  const tail=files.findIndex(f=>f.endsWith('/pool155.c'));
  if(tail>=0)generated.unshift(...files.splice(tail,1));
  stats.after-=savedStatus;stats.bytes-=savedStatus;
  // Variable-length CHR indices must never move the next DMA source
  // off a 16-byte boundary. Align once per bank, not per profile.
  for(const bank of [8,21,22,23,50,67]){
   const views=proof.filter(p=>p.bank===bank);
   const pad=(-views.reduce((n,p)=>n+p.bytes,0))&15;
   if(!pad)continue;
   const p=views.at(-1);
   await fs.appendFile(gen+'/encounter'+p.profile+'.c','\nconst uint8_t encounter_align'+p.profile+'[]={'+Buffer.alloc(pad).join()+'};');
   p.bytes+=pad;stats.after+=pad;stats.bytes+=pad;
  }
  generated.push(...files);poolStats=stats;
  const tails=chrTails.filter(b=>generated.includes(gen+'/pool'+b+'.c'));
  await fs.writeFile(gen+'/chr-pages.h',tails.map(b=>'extern const uint8_t chr_pool'+b+'[];').join('\n')+
   '\n#define FF3_TILE_BANK(p) ('+tails.map((b,i)=>'(p)=='+(38+i)+'?'+b+':').join('')+'128+(p))\n'+
   '#define FF3_TILE_BASE(p) ('+tails.map((b,i)=>'(p)=='+(38+i)+'?chr_pool'+b+':').join('')+'(const uint8_t*)0x4000u)\n');

 }
 for(const [file,{type,rows}]of descriptors){let s=await fs.readFile(gen+'/'+file,'utf8');s=s.replace(/(#define \w+_PROFILES )4\b/,'$1'+(4+rows.length));s=s.replace('static const '+type,decl.join('\n')+'\nstatic const '+type);s=s.replace(/(static const [^=]+\[\]=\{)(.*)(\};)/,(_,a,b,c)=>a+b+','+rows.join(',')+c);if(paired&&type==='PartyVideoAsset'){
   // The four diagnostics have independent records. All gameplay motion
   // and OBJ input bytes must be identical within each facing.
   check(rows.every((row,i)=>row===rows[i&1]),'New party motion class');
   s=s.replace(','+rows.join(',')+'};',','+rows.slice(0,2).join(',')+'};');
  }else if(paired&&type==='StatusVideoAsset'){
   // Only reset reads the encounter's tail, status and bank. B304 then
   // uses the original four shared graphics descriptors by facing.
   const entries=rows.map(row=>{const r=row.slice(1,-1).split(',');return '{'+[r[0],r[1],r[5]]+'}';});
   s=s.replace(','+rows.join(',')+'};','};')+
    '\ntypedef struct {const uint8_t *tail,*status;uint8_t bank;} EncounterStatus;\n'+
    'static const EncounterStatus encounter_status_rows[]={'+entries+'};\n';
  }else if(paired&&['ResidentBgAsset','HitFlashAsset'].includes(type)){
   // BG and hit directories are in banks 199 and 214. The active records live in common
   // DATA, so all renderers see the same view, even after a B93A swap.
   const bg=type==='ResidentBgAsset',name=bg?'bg':'hit';
   s=s.replace(/static const (?:ResidentBgAsset|HitFlashAsset) [^;]*;/,v=>
    '#ifdef FF3_POOL_DATA\n'+v.slice(7)+'\n#endif\nextern '+type+' ff3_current_'+name+';\n#define FF3_CURRENT_'+name.toUpperCase()+' (&ff3_current_'+name+')');
  }else if(worldRoute)s=shareWorldDescriptors(s,type);
  await fs.writeFile(gen+'/'+file,s);}
 const strikes=strikeAssets(rom,profiles),effects=effectsAssets(rom,profiles);
 for(const [j,p]of profiles.entries())if(p.enemyYOffsets)for(let slot=0;slot<8;slot++){
  const dy=p.formation===340&&p.counts[0]===2&&slot===1?3:p.enemyYOffsets[slot&1],dx=columnShift(p.formation,p.counts,p.back,slot);
  for(const [name,min,max]of [['centers',15,111],['impact_centers',15,116],['arrow_centers',14,117]]){const at=j*32+slot*4+3;strikes[name][at-1]+=dx;strikes[name][at]=Math.max(min,Math.min(max,strikes[name][at]+dy));}
  effects.values.anchors[j*16+slot*2]=Math.max(0,Math.min(128,effects.values.anchors[j*16+slot*2]+dx));
  effects.values.anchors[j*16+slot*2+1]=Math.min(136,effects.values.anchors[j*16+slot*2+1]+dy);
 }
 for(const [file,prefix,values,names]of [['strike54','strike',strikes,['centers','impact_centers','arrow_centers','angles']],['effects','effect',effects.values,['seeds','anchors']]]){
  let s=await fs.readFile(battle+'/generated/'+file+'.c','utf8');
  // Keep the fixed CHR block in sync with the ROM loader even when the
  // diagnostic used for the initial four profiles predates a loader fix.
  if(file==='effects'){
   const tileArray=/const uint8_t effect_tiles\[\]=\{([0-9,]+)\};/;
   check(s.match(tileArray)?.[1].split(',').length===values.tiles.length,'Numeral CHR layout');
   s=s.replace(tileArray,'const uint8_t effect_tiles[]={'+[...values.tiles]+'};');
  }
  for(const n of names)s=s.replace(new RegExp('(const uint8_t '+prefix+'_'+n+'\\[\\]=\\{)([0-9,]*)(\\};)'),(_,a,b,c)=>a+b+','+[...values[n]]+c);
  if(worldRoute&&file==='effects'){
   s=await sharedNumberSeeds(gen,s);
   // Keep the 96-byte records, DMA tiles and palette at 50. The
   // regional bank has room for the separately fetched number anchors.
   const line=s.match(/const uint8_t effect_anchors\[\]=\{[0-9,]+\};/)?.[0];
   if(paired){
    const anchors=line?.split('[]={')[1].split('}')[0].split(',').map(Number);
    check(anchors?.length===16*(profiles.length+4),'Paired number rows');
    const name=gen+'/live-menu-anchors.c';
    await fs.writeFile(name,'#pragma bank 7\n#include <stdint.h>\n');generated.push(name);
    const numbers=gen+'/number-anchors.c';
    await fs.writeFile(numbers,'#pragma bank 7\n#include <stdint.h>\n'+anchorSource('effect_anchors',anchors)+'#include "battle-coordinates.inc"\n');generated.push(numbers);
   }else{
    check(line&&extra.reduce((n,[,b])=>n+b.length,0)+16*(profiles.length+4)<=16384,'World number anchor page');
    await fs.appendFile(gen+'/world-extra.c',line+'\n');
   }
   s=s.replace(line,'');
  }
  if(journey&&file==='strike54'){
   if(paired){
    const centers=s.match(/const uint8_t strike_centers\[\]=\{[0-9,]+\};/)?.[0],file=gen+'/strike-centers.c';
    check(centers,'Paired strike center page');
    const positions=Buffer.from(centers.split('{')[1].split('}')[0].split(',').map(Number));
    check(positions.length===32*(profiles.length+4),'Paired center count');
    await fs.writeFile(file,'#pragma bank 215\n#include <stdint.h>\n'+centerPage(positions)+'\n');generated.push(file);s=s.replace(centers,'');
   }
   const parts=s.match(worldRoute?/const uint8_t strike_(angles|arrow_centers|impact_centers)\[\]=\{[0-9,]*\};/g:/const uint8_t strike_angles\[\]=\{[0-9,]*\};/g);
   check(parts.length===(worldRoute?3:1),'Banked strike lookup tables');
   const angles=worldRoute?await strikeLayouts(gen,parts,4+profiles.length,paired):parts.join('\n'),dest=gen+'/angles.c';
   for(const part of parts)s=s.replace(part,'');
   await fs.writeFile(dest,'#pragma bank 29\n#include <stdint.h>\n'+angles);generated.push(dest);
  }
  const path=gen+'/'+file+'.c';await fs.writeFile(path,s);generated.push(path);
 }
 // Append these after the pinned bank 54 strike DMA source. Bank 5's
 // native audio prefix is pinned by the final link.
 if(paired)for(const [g,rows] of guardData.entries()){
  const file=gen+'/weapon-entry'+g+'.c';
  const data=rows.map(([key,v])=>'const uint8_t '+key+'[]={'+[...v]+'};').join('\n');
  await fs.writeFile(file,'#pragma bank '+[5,54][g]+'\n#include <stdint.h>\n'+data+
   '\n#define WEAPON_MAP '+(g+1)+'\n#define ff3_dragon_map ff3_weapon'+g+'_map\n#define weapon_updates0 weapon'+g+'_updates0\n#define weapon_updates1 weapon'+g+'_updates1\n#include "dragon-rows.inc"\n');
  generated.push(file);
 }
 if(paired){
  await fs.writeFile(gen+'/final-cloud.h',finalHeader(rom,cloudProjections));
  const {guardianPlanes,summitPlanes}=await import('./summit-planes.mjs');
  generated.push(...await summitPlanes(gen,summit,finalPalette),await guardianPlanes(gen,guardians));
 }
 check(plans.length<=256,'Flash plan ids');
 await fs.writeFile(gen+'/summon-flash.h',slashHeader(slash,Buffer.concat(plans),paired));
 const keyRows=keys.map((k,j)=>'{'+[k[0]&255,...k.slice(1),4+j,k[0]>>8]+'}').join(',');
 await fs.writeFile(gen+'/encounter-screen-assets.h','#include <stdint.h>\n#define EVENT_BATTLES '+events.length+'\nstatic const uint8_t event_battles[][9]={'+(events.map(e=>'{'+[e.event,e.index,e.world,e.operand,(e.resumeOffset-0x58010)&255,(e.resumeOffset-0x58010)>>8,e.map,e.npc,e.background]+'}').join(',')||'{0}')+'};\n#define ENCOUNTER_MAPS '+maps.length+'\nstatic const uint16_t encounter_maps[]={'+maps+'};\n#define ENCOUNTER_BACKGROUND '+background+'\n#define ENCOUNTER_KEYS '+keys.length+'\n#define ENCOUNTER_GROUP '+group+'\n'+(paired?buildEncounterIndex(keys,bounds):'static const uint8_t encounter_keys[][8]={'+keyRows+'};\n')+'static const uint8_t encounter_bounds[][16]={'+bounds.map(b=>'{'+b+'}').join(',')+'};\n#define ENCOUNTER_FORMATIONS '+bounds.length+'\n');
 await fs.writeFile(gen+'/../encounter-resources.json',JSON.stringify({...(journey?{}:{world,map,group,background}),...catalog,events,bounds,poolStats,profiles:proof,scope:journey?'Regional groups keyed by world page, terrain and formation.':'Complete registered same-terrain encounter groups, shared spatial resources only; source count/entry decision and actions execute at runtime.'},null,2));
 return generated;
}

import {volumeHeader,checkVolumeLink} from './audio-volume.mjs';
import {cannonHeader} from './battle-opening-source.mjs';
import {animationAssets} from './battle-animation-source.mjs';
import {selectionTables} from './battle-select-source.mjs';
import {originalSelectionView} from './battle-select-view-source.mjs';
import {commandCastAssets} from './battle-command-cast-source.mjs';
import {deathAssets} from './death-assets.mjs';
import {restartAssets} from './battle-restart-source.mjs';
import {vehicleHeader,pairHeader,pairedPages} from './world-source.mjs';
import {journeyOffsets} from './battle-resident-bg.mjs';
import {fieldMenuHeader,worldNames} from './field-menu-source.mjs';
import {fieldJobAssets} from './field-jobs-source.mjs';
import {treasureHeader} from './treasure-source.mjs';
import {storyHeader} from './story-field-source.mjs';
import {towerMaps,eurekaMaps} from './encounter-catalog.mjs';
import {encounterScreenAssets,pairedHands,anchorSource} from './encounter-screen-assets.mjs';
import {checkEncounterAssets} from './field-encounter-source.mjs';
import {livePartyAssets} from './live-party-source.mjs';
import {familyAssets} from './summon-program.mjs';
import {summonAssets} from './battle-summon-source.mjs';
import {liveCommandAssets,learnedSpellAssets} from './live-command-assets.mjs';
import {victoryHeader,victoryDropIds,eventTextHeader} from './battle-victory-source.mjs';
import {liveUiAssets} from './battle-live-ui.mjs';
import {liveItemAssets} from './live-item-assets.mjs';
import {stoneSurfaces,stoneSurfaceContract} from './battle-stone-surface.mjs';
import {liveStoneAssets} from './live-stone-assets.mjs';
import {dungeonEntry} from './dungeon-source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {explorationAssets} from './exploration-assets.mjs';
import {makeObjectAssets} from './object-assets.mjs';
import fs from 'node:fs/promises';import {execFile} from 'node:child_process';import {promisify} from 'node:util';
import {ROOT,input,hash,check,checkGbc} from './source.mjs';
import {commonModules,fieldModules,worldModules,battleModules,overlayBase,relocateField,parseSymbols,checkSceneLayout} from './scene-link-layout.mjs';
import {checkEventPages} from './cartridge-budget.mjs';
import {episodeArgs,episodeItem} from './episode-item.mjs';
const project=episodeArgs(process.argv);
const paired=process.argv.includes('--paired');
check(!paired||!process.argv.some(x=>['--world','--surface','--journey','--dungeon'].includes(x)),'Choose a single cartridge target');
const surface=paired||process.argv.includes('--surface'),world=surface||process.argv.includes('--world');
const journey=world||process.argv.includes('--journey');
const dungeon=journey||process.argv.includes('--dungeon');
check(!project||dungeon&&!journey,'Episode requires its own integrated dungeon build');
const {data,local}=await input(),episode=project?await episodeItem(data,local.text,project):null,out=ROOT+'/build/'+(paired?'scene-paired':surface?'scene-surface':world?'scene-world':journey?'scene-journey':episode?'scene-episode':dungeon?'scene-dungeon':'scene-layout'),gen=out+'/generated',field=ROOT+'/build/exploration',battle=ROOT+'/build/battle-effects';await fs.mkdir(gen,{recursive:true});
const run=promisify(execFile),compiler=local.gbdk+'/bin/lcc.exe',lock=JSON.parse(await fs.readFile(ROOT+'/spec/toolchain.json'));check(hash(await fs.readFile(compiler))===lock.gbdk.lccSha256,'Pinned compiler');
const evidence=[];for(const [dir,name,key]of [[field,'ff3-exploration','romSha256'],[battle,'ff3-battle-effects-video','videoRomSha256']]){const r=JSON.parse(await fs.readFile(dir+'/report.json')),rom=await fs.readFile(dir+'/'+name+'.gbc');check(hash(rom)===r[key],'Input diagnostic identity');evidence.push({name,sha256:r[key]});}
// Common generated headers must agree except the original audio diagnostic
// request schedule: use the battle schedule and keep FIELD_SONG separately.
for(const dir of [field,battle])for(const name of (await fs.readdir(dir+'/generated')).filter(n=>n.endsWith('.h'))){const bytes=await fs.readFile(dir+'/generated/'+name);try{const prior=await fs.readFile(gen+'/'+name);if(dir===battle&&await fs.stat(field+'/generated/'+name).catch(()=>null))check(name==='native-assets.h'||prior.equals(bytes),'Conflicting shared header '+name);}catch(e){if(e.code!=='ENOENT')throw e;}await fs.writeFile(gen+'/'+name,bytes);}
await fs.writeFile(gen+'/battle-animation-assets.h',animationAssets(data).header);
await fs.writeFile(gen+'/summon-assets.h',summonAssets(data));
await fs.writeFile(gen+'/command-cast-assets.h',commandCastAssets(data).header);
const directory=await fs.readFile(field+'/generated/asset-directory.h','utf8'),array=name=>directory.match(new RegExp(name+'\\[\\]=\\{([0-9,]+)\\}'))?.[1].split(',').map(Number);
let dungeonReport;
if(dungeon){
 const entry=dungeonEntry(data),assets=makeObjectAssets(data,makeMapAssets(data,{verify:false}),{verify:false});
 assets.dialogue={diagnostic:{world:entry.world,map:entry.map}};
 const scene=explorationAssets(data,assets,entry.song,{dungeon:true});dungeonReport=paired?{slotSource:'AE97',entrances:[[0,107],[3,181],[3,187]],towerMaps,eurekaMaps,eventRooms:[149,219,148]}:world?{slotSource:'AE97',entrances:surface?[[3,181],[3,187]]:[[0,107]],nextFloor:surface?182:108,deeperFloor:surface?183:109,lowerFloor:surface?184:110,...(surface?{finalFloor:186,northGate:185,reverseFloor:151,towerMaps,eurekaMaps}:{}),eventRoom:surface?219:149}:journey?{slotSource:'AE97',entrances:[[0,142],[3,236]]}:{...scene.report,...entry};
 await fs.writeFile(gen+'/exploration-config.h',scene.config+'#define FIELD_NATIVE_ENCOUNTERS 1\n');await fs.writeFile(gen+'/exploration-art.h',scene.art);
 let header=await fs.readFile(gen+'/dialogue-config.h','utf8');for(const [name,value]of Object.entries({MAP:entry.map,X:entry.start[0],Y:entry.start[1]}))header=header.replace(new RegExp('(#define DIALOGUE_'+name+' )\\d+u'),'$1'+value+'u');await fs.writeFile(gen+'/dialogue-config.h',world?await worldNames(header,local.text):header);
 await fs.writeFile(out+'/field-entry.json',JSON.stringify(dungeonReport,null,2));
}
const counts=array('asset_counts'),offsets=array('asset_offsets'),present=array('asset_present');check(counts&&offsets&&present,'Field catalog syntax');
const original=await fs.readFile(field+'/ff3-exploration.gbc'),banks=new Map();present.forEach((v,i)=>{if(v)banks.set(i,original.subarray(i*16384,(i+1)*16384));});
const relocated=relocateField(banks,counts,offsets),generated=await familyAssets(data,gen,paired?'paired':world?(surface?3:0):undefined);
generated.push(...await liveItemAssets(data,local.text,gen,episode));
generated.push(await restartAssets(data,local.text,gen));
generated.push(await liveStoneAssets(data,gen));
for(const [bank,bytes]of relocated.banks){const file=gen+'/field-bank'+bank+'.c';await fs.writeFile(file,'#pragma bank '+bank+'\n#include <stdint.h>\nconst uint8_t field_bank'+bank+'[]={'+[...bytes]+'};\n');generated.push(file);}
const presentBits=Array.from({length:16},(_,i)=>Array.from({length:8},(_,b)=>+relocated.banks.has(i*8+b)<<b).reduce((a,b)=>a|b,0));
await fs.writeFile(gen+'/asset-directory.h',directory.replace(/#define ASSET_BANKS \d+u/,'#define ASSET_BANKS 128u').replace(/asset_present\[\]=\{[0-9,]+\}/,'asset_present_bits[]={'+presentBits+'}'));
const mr=JSON.parse(await fs.readFile(battle+'/magic-residency.json'));
const partyResources=livePartyAssets(data);
await fs.writeFile(gen+'/live-party-assets.h','#include <stdint.h>\n'+Object.keys(partyResources).map(n=>'extern const uint8_t '+n+'[];').join('\n')+'\n');
for(const bank of [15,78]){const file=gen+'/live-party'+bank+'.c';await fs.writeFile(file,'#pragma bank '+bank+'\n#include <stdint.h>\n'+Object.entries(partyResources).filter(([n])=>(n==='equipment_properties')===(bank===15)).map(([n,b])=>'const uint8_t '+n+'[]={'+[...b]+'};').join('\n'));generated.push(file);}
generated.push(...await encounterScreenAssets(data,gen,battle,{journey,worldRoute:world,paired,region:paired?'paired':surface?3:0,map:dungeon?181:29,maps:dungeon?[181,111,115,112,22,113]:[29]}));
generated.push(...await deathAssets(data,gen,JSON.parse(await fs.readFile(out+'/encounter-resources.json')).profiles,journey,world,paired));
generated.push(...await liveCommandAssets(data,gen,JSON.parse(await fs.readFile(out+'/encounter-resources.json')).profiles,paired));
// Bind current reviewed strings, rather than inheriting the older standalone
// diagnostic's small message dictionary. Source IDs remain runtime inputs.
if(paired){
 await fs.writeFile(gen+'/paired-world.h',pairHeader());
 await fs.writeFile(gen+'/nautilus-data.h',(await import('./nautilus.mjs')).nautilusHeader(data));
 await fs.writeFile(gen+'/underwater-data.h',(await import('./world-source.mjs')).seaHeader(data));
}
if(paired){
 await fs.writeFile(gen+'/battle-job-video-assets.h',(await import('./battle-job-video-assets.mjs')).jobVideoHeader(data));
 await fs.writeFile(gen+'/battle-landslide.h',(await import('./battle-landslide.mjs')).landslideHeader(data));
 await fs.writeFile(gen+'/ordinary-video-assets.h',(await import('./battle-magic-assets.mjs')).ordinaryVideoHeader(data));
 await fs.writeFile(gen+'/jump-assets.h',(await import('./battle-jump-assets.mjs')).jumpAssets(data));
 await fs.writeFile(gen+'/battle-job-assets.h',(await import('./battle-job-source.mjs')).jobHeader(data));
 await fs.writeFile(gen+'/battle-terrain-job-assets.h',(await import('./battle-terrain-job-source.mjs')).terrainJobHeader(data));
 await fs.writeFile(gen+'/battle-job-text.h',await (await import('./battle-job-assets.mjs')).jobText(data,local.text));
}
if(paired)await fs.writeFile(gen+'/boulder-data.h',(await import('./boulder.mjs')).boulderHeader(data));
if(paired){
 const flight=gen+'/dragon-flight.c';
 await fs.writeFile(flight,(await import('./dragon-flight.mjs')).flightHeader(data));
 generated.push(flight);
}
if(paired)await fs.writeFile(gen+'/saronia.h',(await import('./saronia-source.mjs')).saroniaHeader(data));
if(paired)await fs.writeFile(gen+'/town.h',(await import('./ur-town.mjs')).townHeader(data));
if(paired){
 const {code,assets}=await (await import('./staff-roll.mjs')).staffRollHeaders(data,local.text);
 await fs.writeFile(gen+'/staff-roll.h',code);
 await fs.writeFile(gen+'/staff-roll-data.h',assets);
}
if(paired)await fs.writeFile(gen+'/epilogue.h',await (await import('./dark-epilogue.mjs')).epilogueHeader(data,local.text));
if(paired)await fs.writeFile(gen+'/prologue.h',await (await import('./wind-prologue.mjs')).prologueHeader(data,local.text));
if(world)await fs.writeFile(gen+'/vehicle-poses.h',vehicleHeader(data,paired));
await fs.writeFile(gen+'/story-field-data.h',storyHeader(data,world,paired));
if(world)await fs.writeFile(gen+'/cannon-assets.h',cannonHeader(data));
if(world){
 await fs.writeFile(gen+'/field-menu-art.h',await fieldMenuHeader(data,local.text));
 await fs.writeFile(gen+'/field-job-assets.h',fieldJobAssets(data).header);
 await fs.writeFile(gen+'/field-treasure.h',await treasureHeader(data));
}
await fs.writeFile(gen+'/event-return-text.h',await eventTextHeader(local.text,world,data,paired));
await fs.writeFile(gen+'/battle-victory-assets.h',victoryHeader(data));
const encounters=JSON.parse(await fs.readFile(out+'/encounter-resources.json'));
const pairedMonsters=paired?new Set(encounters.bounds.flatMap(b=>b.slice(6,10)).filter(id=>id!==255)):undefined;
const surfaceMonsters=paired?new Set(encounters.bounds.filter(b=>b[14]).flatMap(b=>b.slice(6,10)).filter(id=>id!==255)):undefined;
const drops=victoryDropIds(data,encounters.formations);
const ui=await liveUiAssets(data,local.text,{items:true,episode,drops,journey,pairedMonsters,surfaceMonsters,region:surface?3:0,worldRoute:world}),uiArrays={menu_labels:ui.menuLabels,menu_box:ui.menuBox,boxes:ui.boxes,glyphs:ui.glyphs,hp_glyphs:ui.hpGlyphs,advances:ui.advances,seed:ui.seed,rect:ui.rect,palette:ui.palette,message_index:ui.message_index,message_words:ui.message_words,message_types:ui.message_types,book:ui.book};
check(ui.rect.length===42,'Integrated action window variants');
if(world){
 const commands=selectionTables(data).tables.ff3_job_commands;
 check(commands.length>=88,'Missing party command rows');
 for(const cmd of commands.subarray(0,88))
  check(cmd<32&&ui.menuLabels[cmd*5]>0&&ui.menuLabels[cmd*5]<=4,'Unrenderable field job command '+cmd);
}
const messageIds=new Set(Array.from({length:ui.messageCount},(_,i)=>ui.message_index.readUInt16LE(i*5)));
if(world)check(messageIds.has(0x648)&&messageIds.has(0x65c),'Partial and complete petrification text');
if(paired)for(const id of pairedMonsters)check(messageIds.has(0x520+id),'Missing paired enemy '+id);
for(const id of [...(paired?[0x50b,0x664,0x4f6]:world?(surface?[0x111,0x5d1,0x5d2,0x503,0x11b,0x4f6,0x5cf,0x5d0,0x5fa,0x4c9,0x4cf,0x4d0,0x4d1,0x5cd,0x664,0x65d,0x5cc,0x5f9]:[0x50b,0x664,0x5f1]):[0x5d4,0x5f2,0x515,0x521,0x522,0x523]),0x501,0x520,0x654,0x4e4,0x4ed,0x4f3,0x11f,0x4e9,0x4f0,0x4f4,0x636,0x11e,0x11c,0x114,0x670,0x672,0x673,0x10e,0x10f,0x117,0x118,0x119,0x11a,0x110])check(messageIds.has(id),'Live action needs reviewed private text binding '+id.toString(16));
// This gate verifies the actual generated UI, not a historical palette ID.
const stoneSurface=stoneSurfaceContract(stoneSurfaces(data),ui);
for(const p of JSON.parse(await fs.readFile(out+'/encounter-resources.json')).profiles){
 const source=await fs.readFile(gen+'/encounter'+p.profile+'.c','utf8');
 const palette=Buffer.from(source.match(new RegExp('encounter_palette'+p.profile+'\\[\\]=\\{([0-9,]+)\\}'))[1].split(',').map(Number));
 check(palette.subarray(24,32).equals(ui.palette),'Actual encounter stone/UI palette '+p.profile);
}
await fs.writeFile(out+'/stone-surface.json',JSON.stringify({...stoneSurface,nativeStoneColumns:'front/rear; confused mixed enemy cells remain unsupported',signedBank0:[64,104],headObjBank0:[212,214],frozenLimitWithStone:64},null,2));
// Keep the 8-bit text ABI. Regional high codes use a separate ROM
// page so the menus, digits and common spell book stay resident together.
if(paired){
 const names=gen+'/live-names.c',tail=ui.glyphs.subarray(16*ui.glyphCount);
 check(tail.length===16*(ui.nameCount+ui.surfaceCount+ui.itemCount),'Regional glyph split');
 uiArrays.glyphs=ui.glyphs.subarray(0,16*ui.glyphCount);
 await fs.writeFile(names,'#pragma bank 59\n#include <stdint.h>\nconst uint8_t live_name_tiles[]={'+[...tail]+'};\n');
 generated.push(names);
}
await fs.writeFile(gen+'/live-ui.c','#pragma bank 43\n#include <stdint.h>\n'+Object.entries(uiArrays).map(([k,b])=>'const uint8_t live_ui_'+k+'[]={'+[...b]+'};').join('\n'));generated.push(gen+'/live-ui.c');
await fs.writeFile(gen+'/live-ui-assets.h','#define LIVE_UI_GLYPHS '+ui.glyphCount+'\n#define LIVE_NAME_GLYPHS '+ui.nameCount+'\n#define LIVE_SURFACE_GLYPHS '+ui.surfaceCount+'\n#define LIVE_ITEM_GLYPHS '+ui.itemCount+'\n#define LIVE_MESSAGE_DIGIT 1\n#define LIVE_MESSAGE_SLASH 11\n#define LIVE_MESSAGE_COUNT '+ui.messageCount+'\n'+Object.keys(uiArrays).map(k=>'extern const uint8_t live_ui_'+k+'[];').join('\n'));
for(const name of [...[1,2,3,4,5,6,8].map(i=>'audio-bank'+i),'strike53',...Array.from({length:4},(_,i)=>['party','resident','terrain','hit'].map(k=>k+i)).flat(),...mr.banks.map((_,i)=>'magic'+i)])generated.push(battle+'/generated/'+name+'.c');
await fs.writeFile(gen+'/battle-select-tables.h',selectionTables(data).header);
const menuProfile=JSON.parse(await fs.readFile(out+'/encounter-resources.json')).profiles;
if(journey)await fs.writeFile(gen+'/journey-offsets.h',journeyOffsets(menuProfile));
const hands=[];let menuHand;
for(const p of menuProfile){const v=originalSelectionView(data,{reserve:p.reserve,formation:p.key[0],counts:p.key.slice(1,5),back:!!p.key[5]});menuHand??=Buffer.concat([89,90,91,92,93].map(id=>v.menuTiles.subarray(id*16,id*16+16)));hands.push(...v.cursors.flatMap(parts=>parts.length?[Math.min(...parts.map(x=>x.x)),Math.min(...parts.map(x=>x.y))]:[255,255]));}
const {rowPositions}=await import('./battle-row-source.mjs');
await fs.writeFile(gen+'/live-menu-assets.h','extern const uint8_t live_menu_hand[],live_menu_anchors[],live_menu_jobs[],live_menu_layouts[];\nstatic const uint8_t row_positions[]={'+[...rowPositions(data).bytes]+'};\n'+learnedSpellAssets(data,paired));
if(paired)await fs.appendFile(gen+'/live-menu-anchors.c',anchorSource('live_menu_anchors',pairedHands(menuProfile,hands)));
const mf=gen+'/live-menu-assets.c';await fs.writeFile(mf,'#pragma bank 43\n#include <stdint.h>\n'+Object.entries({hand:menuHand,...(paired?{}:{anchors:Buffer.from(hands)}),jobs:selectionTables(data).tables.ff3_job_commands,layouts:selectionTables(data).tables.ff3_target_layouts}).map(([k,b])=>'const uint8_t live_menu_'+k+'[]={'+[...b]+'};').join('\n'));generated.push(mf);
if(paired){
 const page=gen+'/event-final.c';
 await fs.writeFile(page,'#pragma bank 30\n#include <stdint.h>\n#define FF3_RETURN_FINAL\n#include "event-return-text.h"\n');
 generated.push(page);
}
const flags=['-msm83:gb','-DFF3_SCENE_LAYOUT','-DFF3_SINGLE_ENGINE','-DFF3_BANKED_RUNTIME','-DFF3_TEXT_AUDIO','-DFF3_EXPLORATION','-DFF3_EFFECTS','-DFF3_AUDIO_FAST','-DFF3_LIVE_UI','-DFF3_STATUS_VIDEO','-DFF3_TERRAIN','-DFF3_RESIDENT_BG','-DFF3_COMPOSITION_CACHE','-Dcache_request=party_work','-I'+gen,'-I'+ROOT+'/src'];
if(journey)flags.push('-DFF3_ROUTE');
if(world)flags.push('-DFF3_WORLD');
if(paired)flags.push('-DFF3_PAIRED');
if(episode)flags.push('-DFF3_EPISODE_SLOT='+episode.slot,'-DFF3_EPISODE_PRESET='+episode.presetId,'-DFF3_EPISODE_QTY='+episode.quantity);
async function compile(args,name){try{const r=await run(compiler,args,{cwd:out,maxBuffer:8e6,timeout:600000});await fs.writeFile(out+'/'+name+'.log',r.stdout+r.stderr);}catch(e){await fs.writeFile(out+'/'+name+'.log',(e.stdout||'')+(e.stderr||''));throw e;}}
async function config(f,b){await fs.writeFile(gen+'/scene-layout-config.h','#define FF3_SCENE_ARENA '+overlayBase+'u\n#define FF3_FIELD_DATA_BYTES '+f+'u\n#define FF3_BATTLE_DATA_BYTES '+b+'u\n');}
await config(1,1);
const entries=[...(paired?[['field-text-bank',null],['field-storage','FF3_FIELD'],['nautilus','FF3_FIELD'],['underwater','FF3_FIELD'],['battle-white-grid',null],['boulder','FF3_FIELD'],['saronia','FF3_FIELD'],['town','FF3_FIELD'],['wind-prologue',null],['dark-epilogue',null],['staff-roll',null],['staff-roll-data',null],['battle-final-video',null],['battle-profile',null],['battle-directory',null],['battle-job-video','FF3_BATTLE'],['battle-landslide','FF3_BATTLE'],['battle-ordinary-video','FF3_BATTLE'],['battle-job','FF3_BATTLE'],['battle-terrain-job','FF3_BATTLE']]:[]),...commonModules.map(n=>[n,null]),...fieldModules.concat(world?worldModules:[]).map(n=>[n,'FF3_FIELD']),...battleModules.map(n=>[n,'FF3_BATTLE']),['scene-layout-probe',null]],objects=[];
if(paired)await fs.writeFile(gen+'/volume-pointers.h',volumeHeader(data));
const inputPaths=[...entries.map(([name])=>'src/'+name+'.c'),...(await fs.readdir(ROOT+'/src')).filter(n=>/\.(h|inc)$/.test(n)).map(n=>'src/'+n),...(await fs.readdir(gen)).filter(n=>n.endsWith('.h')&&n!=='scene-layout-config.h').map(n=>gen.slice(ROOT.length+1)+'/'+n),...generated.map(p=>p.slice(ROOT.length+1))];
const inputs=[];for(const path of inputPaths)inputs.push({path,sha256:hash(await fs.readFile(ROOT+'/'+path))});
async function object([name,segment]){const obj=out+'/'+name+'.o',extra=segment?['-Wf--dataseg','-Wf'+segment]:[];
 if(name==='exploration-viewer')extra.push('-Dmain=field_legacy_main','-Wf-bo72');if(name==='battle-party-video')extra.push('-Dmain=battle_legacy_main','-Wf-bo73');
 await compile([...flags,...extra,'-c','-o',obj,ROOT+'/src/'+name+'.c'],name);return obj;
}
for(let i=0;i<entries.length;i+=4){const r=await Promise.allSettled(entries.slice(i,i+4).map(object));for(const v of r){if(v.status!=='fulfilled')throw v.reason;objects.push(v.value);}}
// Asset translation units do not depend on the DATA sizing pass. Compile
// once, then link the same checked objects in both layout passes.
const assetObjects=[];
for(let i=0;i<generated.length;i+=4){const r=await Promise.allSettled(generated.slice(i,i+4).map(async(file,j)=>{const name='asset-'+(i+j),obj=out+'/'+name+'.o';await compile([...flags,'-c','-o',obj,file],name);return obj;}));for(const v of r){if(v.status!=='fulfilled')throw v.reason;assetObjects.push(v.value);}}
const rom=out+'/ff3-scene-layout.gbc';
// The native pitch, noise and wave readers all address bank 6 at $4000.
// Put its 4128 bytes before the relocatable death-cell descriptors.
const audioPage=generated.indexOf(battle+'/generated/audio-bank6.c');
check(audioPage>=0,'Audio conversion table');
// Weapon CHR goes straight to VRAM. Pack the variable-length death
// masks after it so adding a formation cannot misalign every weapon.
const strikePage=generated.indexOf(battle+'/generated/strike53.c');
check(strikePage>audioPage,'Strike transfer source');
// Native audio reads from 4000..5fff. Pin those objects ahead of
// other data so the upper half of each bank can be used independently.
const audioHeads=paired?[1,2,3,4,5].map(i=>assetObjects[generated.indexOf(battle+'/generated/audio-bank'+i+'.c')]):[];
assetObjects.unshift(...assetObjects.splice(strikePage,1));
assetObjects.unshift(...assetObjects.splice(audioPage+1,1));
for(const obj of audioHeads){
 check(obj&&assetObjects.includes(obj),'Native audio page');
 assetObjects.unshift(...assetObjects.splice(assetObjects.indexOf(obj),1));
}
// The battle reader indexes enemy prototypes from 4000 by slot.
// Place the last dictionary first so variable-size profiles can use its tail.
if(paired){
 const page=out+'/asset-'+generated.indexOf(gen+'/live-command196.c')+'.o';
 const index=assetObjects.indexOf(page);
 check(index>=0,'Missing enemy prototype page');
 assetObjects.unshift(...assetObjects.splice(index,1));
}
// Keep storage after the native audio page in 4. The B129 star grid
// and field display restore share bank 59 after its aligned job CHR.
// Move the object by name so the entries array keeps its compile order.
if(paired)for(const module of ['world-chart','battle-death','staff-roll','staff-roll-data','dark-epilogue','battle-final-video','field-storage','battle-white-grid','field-restore','nautilus','underwater']){
 const index=objects.indexOf(out+'/'+module+'.o');
 check(index>=0,'Missing tail module '+module);
 assetObjects.push(...objects.splice(index,1));
}
// The paired converter also executes in bank 6. Link the read-only
// pitch page before code while keeping all WRAM owners in the same order.
if(paired){
 const pitch=out+'/asset-'+audioPage+'.o',index=assetObjects.indexOf(pitch);
 check(index>=0,'Missing pitch page');
 objects.unshift(...assetObjects.splice(index,1));
}
async function link(){await compile([...flags,'-Wm-yC','-Wm-yt0x1b','-Wm-ya4','-Wm-yo256','-Wl-m','-Wl-j','-Wl-b_FF3_FIELD='+overlayBase,'-Wl-b_FF3_BATTLE='+overlayBase,'-o',rom,...[...objects,...assetObjects].map(file=>file.slice(out.length+1))],'link');return parseSymbols(await fs.readFile(rom.replace('.gbc','.noi'),'utf8'));}
let s=await link();
if(paired)for(const i of [1,2,3,4,5])check(s['_text_audio_bank'+i]===i*65536+0x4000,'Native audio base '+i);
const layout=checkSceneLayout(s);
check(s._text_audio_bank6===6*65536+0x4000,'Native pitch table address');await config(layout.fieldBytes,layout.battleBytes);
// Recompile every layout consumer using the measured sizes and its
// original data segment. AAC3 reads the map behind the saved field image.
for(const entry of entries){
 const source=await fs.readFile(ROOT+'/src/'+entry[0]+'.c','utf8');
 if(/^\s*#\s*include\s*["<]scene-layout-config\.h[">]/m.test(source))await object(entry);
}
s=await link();check(JSON.stringify(checkSceneLayout(s))===JSON.stringify(layout),'Stable final layout');
check(s._strike_patterns===0x354000,'Bank 53 weapon DMA alignment');
// These symbols follow a variable-length directory in the paired cartridge.
// Test the actual linked addresses, including the two reinforcement views.
if(paired)for(const name of ['_strike_mini_wand','_strike_jobs','_strike_restore','_strike_guard_tiles']){
 const at=s[name];
 check((at>>>16)===54&&!(at&15),'Bank 54 ROM DMA alignment '+name);
}
check(!/overflow|Multiple write|undefined global/i.test(await fs.readFile(out+'/link.log','utf8')),'Clean final linker output');const bytes=await fs.readFile(rom);checkGbc(bytes,256,0x1b,3);
if(paired)for(const [name,address] of Object.entries(s))if(/^_magic_resources\d+$/.test(name))
 check(!(address&15),'Magic CHR DMA alignment '+name);
if(paired)checkEventPages(await fs.readFile(gen+'/event-return-text.h','utf8'),bytes,s);
if(paired)for(const first of Object.values(pairedPages)){
 for(let i=first;i<first+5;i++)check(!s['l__CODE_'+i]&&bytes.subarray(i*16384,(i+1)*16384).every(v=>v===255),'Reserve pair bank '+i);
}
check(bytes[0x48]===0xc3&&bytes.readUInt16LE(0x49)===s._ff3_battle_lcd,'One exact shared STAT vector');
for(const [bank,data]of relocated.banks)check(bytes.subarray(bank*16384,(bank+1)*16384).equals(data),'Linked relocated field bytes '+bank);
checkEncounterAssets(bytes,s,data);
// Direct cell calls are safe only while their display owner and kernels
// share the selected code bank. Never silently relocate just one side.
for(const name of ['ff3_enemy_build','ff3_cell_mask_local','ff3_cell_paint_local','ff3_cell_pool_tile_local'])check((s['_'+name]>>>16)===124,'Same-bank cell kernel '+name);
if(paired)check((s._ff3_reserve_lines>>>16)===151&&(s._ff3_cell_source_local>>>16)===124&&
 s._ff3_wipe_rows>0&&s._ff3_wipe_rows<0x4000&&s._ff3_effect_wait>0&&s._ff3_effect_wait<0x4000,
 'B93A projection in 151, local BB13 source in 124, fixed transfer and audio waits');
check((s._ff3_live_stone_footer>>>16)===124,'Stone footer shares the paint kernel bank');
for(const name of ['patterns','ids','glyphs'])check((s['_live_stone_'+name]>>>16)===127,'Immutable stone bank '+name);
if(paired){
 for(let i=0;i<4;i++){
  const address=s['_party_tiles'+i];
  check(address>>>16===17+i&&!(address&15)&&(address&65535)<=0x7000,'Party CHR DMA alignment '+i);
 }
 for(const [name,address]of Object.entries(s))if(/^_(?:chr|row)_pool\d+$/.test(name))
  check(name==='_chr_pool202'?address>>>16===202&&(address&65535)>=0x4000&&(address&65535)<=0x6800:
   /^_chr_pool(203|204|208|197|215|44|75)$/.test(name)?
   address>>>16===Number(name.slice(9))&&(address&65535)>=0x4000&&(address&65535)<=0x6000:
   address===Number(name.match(/\d+$/)[0])*65536+0x4000,'Pool bank base '+name);
}else for(const [name,address]of Object.entries(s))if(/^_encounter_patterns\d+$/.test(name))check((address&15)===0,'DMA-aligned encounter patterns '+name);
// The timed reader switches banks and uses a 16-bit offset from $4000.
for(let n=0;n<24;n++)if(n<12||n>=15)check(s['_summon_program_'+n]===(205+n)*65536+0x4000,'Summon program address '+n);
if(paired)check(s._summon_ur===34*65536+0x4000,'Ur Odin packed address');
if(paired){
 checkVolumeLink(data,bytes,s._ff3_volume_pointers);
 check(s._audio_pad===0xff93&&s.s__HRAM===0xff80&&s.l__HRAM===20,'Timing pad follows the 19-byte GBDK HRAM reservation');
}
// Every generated battle/audio array remains intact at its linked symbol.
let arrays=0;for(const file of generated.filter(p=>!p.startsWith(gen+'/field-'))){const source=await fs.readFile(file,'utf8');for(const m of source.matchAll(/const uint8_t (\w+)\[\]=\{([0-9,]*)\}/g)){const data=Buffer.from(m[2].split(',').filter(Boolean).map(Number)),at=s['_'+m[1]],offset=(at>>>16)*16384+(at&0x3fff);check(Number.isInteger(at)&&bytes.subarray(offset,offset+data.length).equals(data),'Linked original asset '+m[1]);arrays++;}}
for(const i of inputs)check(hash(await fs.readFile(ROOT+'/'+i.path))===i.sha256,'Source changed during build '+i.path);
const report={episode:episode??undefined,dungeonEntry:dungeonReport,scope:paired?'Single engine, both regional encounter catalogs with shared tiles, rows, flashes and masks. Campaign boot opens the load menu. Bound diagnostics select a saved route.':world?'Regional vehicle travel, Fire and Earth crystal rooms, labyrinth and Crystal Tower floors by region, locally bound NES slot and GBC battery resume.':journey?'Regional save import, live encounters, previous maps and story battles. Bind an accepted local NES slot before play.':'Combined real field/effects modules with cold diagnostics and mode 4 controlled display / mode 5 canonical-party / mode 6 selected-encounter resource roundtrips. Mode 6 defaults to approved live field/audio seed; natural map/action/result bridge remains pending.',romSha256:hash(bytes),evidence,layout,relocation:{entries:relocated.entries,changedBytes:relocated.changedBytes,payloads:relocated.payloads},linkedBattleArrays:arrays,inputs,roundtripReady:false,...(journey?{}:{controlledRoundtripMode:4,controlledLivePartyMode:5,controlledEncounterMode:6})};
await fs.writeFile(out+'/report.json',JSON.stringify(report,null,2));await fs.copyFile(battle+'/conversion.bin',out+'/conversion.bin');await fs.writeFile(out+'/audio.json',JSON.stringify(JSON.parse(await fs.readFile(battle+'/report.json')).audio));console.log(JSON.stringify({...report,inputs:inputs.length,relocation:{entries:relocated.entries,payloadBanks:relocated.payloads.length}},null,2));

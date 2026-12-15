import fs from 'node:fs/promises';
import {check,hash} from './source.mjs';
import {itemCatalog} from './rpg-catalog.mjs';
import {makerProject} from './maker-project.mjs';
import {extractText} from './text-source.mjs';
import {fontMap,glyphFor} from './korean-text.mjs';
import {battleTextAdvance} from './battle-action-ui.mjs';
import {sourceInitialState} from './state-source.mjs';
import {sourceItemUse,itemUseTables} from './battle-item-use-source.mjs';

// This slot belongs only to the isolated map-181 test campaign. No base
// catalog mutation, save import or inference from an empty translated name.
export const episodeSlot=87;
export function validateEpisodeSlot(rom,entries,bindings,state){
  const slot=episodeSlot,raw=entries[0x400+slot],binding=bindings.entries[slot];
  check(raw.raw.equals(Buffer.of(0)) && binding.id===slot && binding.reviewed &&
    binding.sourceSha256===raw.sha256 && binding.ko==='','Episode slot name collision');
  const row=itemUseTables(rom).tables.weapons.subarray(slot*8,slot*8+8);
  check(row.subarray(0,7).every(v=>!v) && row[7]===128,'Episode slot equipment collision');
  for(let job=0;job<22;job++)check(!sourceItemUse(rom,slot,job).valid,'Episode slot use collision');
  check(state[192]===0 && state[224]===0 && !state.subarray(192,224).includes(slot),'Episode bag collision');
  for(let i=0;i<4;i++)check(!state.subarray(512+i*64,519+i*64).includes(slot),'Episode equipment collision');
}
export function compileDraft(db,project,font) {
  const api=makerProject(db),rows=api.restore(project);
  check(project.romSha256===db.romSha256,'Episode ROM revision mismatch');
  check(rows.length===1,'One episode slot available. Export exactly one draft.');
  const row=rows[0],action=db.items.find(i=>i.key===row.preset);
  check(!db.items.some(i=>i.id===episodeSlot||i.name===row.name),'Episode item ID or name collision');
  const words=[...row.name].map(ch=>glyphFor(ch,font));
  const width=words.reduce((n,v)=>n+battleTextAdvance(v),0);
  check(words.length<=14 && width<=49,'Item action window overflows (49px)');
  return {...api.preview(row),slot:episodeSlot,presetId:action.id,words,width,quantity:3,
    normalPlay:'isolated-dungeon',sourceHash:db.romSha256,editHash:hash(JSON.stringify(row))};
}
export async function episodeItem(rom,config,file){
  check(file && config?.itemNames && config.font,'Pass --project FILE with reviewed name and font inputs');
  const entries=extractText(rom,{verify:false}).entries;
  const bindings=JSON.parse(await fs.readFile(config.itemNames,'utf8'));
  validateEpisodeSlot(rom,entries,bindings,sourceInitialState(rom));
  const db=itemCatalog(rom,bindings,entries);
  const linked=compileDraft(db,JSON.parse(await fs.readFile(file,'utf8')),fontMap(await fs.readFile(config.font)));
  check(!bindings.entries.some(e=>e.ko===linked.name),'Episode name already in translation bindings');
  return linked;
}
export function episodeArgs(argv){
  const at=argv.indexOf('--project');
  if(at===-1)return null;
  check(at===argv.lastIndexOf('--project') && argv[at+1] && !argv[at+1].startsWith('-'),'Pass --project FILE');
  return argv[at+1];
}

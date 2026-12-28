import fs from 'node:fs/promises';
import {check} from './source.mjs';
import {addTextAssets,fontMap,glyphFor,parseTsv} from './korean-text.mjs';
import {originalActionFlow} from './battle-action-source.mjs';
import {offset} from './render-budget-source.mjs';

// $0518..051f and $0668..066e are *not* in the translation's order.
// Keep the sparse job page separate from region/actor names (bank 43).
export async function jobText(rom,config){
 const {text}=await addTextAssets(rom,{groups:{},provenance:[]},config,{verify:false});
 const font=fontMap(await fs.readFile(config.font));
 const labels=parseTsv(await fs.readFile(config.translationDir+'/system_ko.txt','utf8'));
 const label=n=>labels.get('MSG_SYSTEM_'+String(n).padStart(3,'0'));
 const ids=[255,128,129,130,131,132,133,134,135,136,137,199];
 const rows=[],keys=Array(89).fill(255),items=Array(256).fill(255);
 function add(table,id,s,icon){
  const chars=[...s].map(ch=>glyphFor(ch,font));
  if(icon)chars.unshift(icon);
  check(chars.length<=13&&chars.reduce((w,c)=>w+(c===255?3:8),0)<=97,'Job label width '+id);
  table[id]=rows.length;
  rows.push([chars.length,...chars.map(c=>{if(!ids.includes(c))ids.push(c);return ids.indexOf(c);})]);
 }
 for(const [id,s] of Object.entries({
  47:'힘을 과하게 모아 자폭!',49:'모두 기합이 들었다!',50:'적이 겁을 먹었다!',53:label(30),
  66:'하프가 없어 못 부른다!',67:label(45),
  72:label(39),73:'지진에 약함',74:label(40),75:label(36),76:label(35),77:label(34),78:'암흑검에 약함',
  80:label(71),81:label(78),82:label(72),83:label(75),84:label(73),85:label(74),86:label(76),87:'눈사태'
 }))add(keys,id,s);
 // 34/91xx op 8 indexes $010C + status, independently of the spell
 // and its school. These six outcomes are absent from the shared page.
 const status=Array(20).fill(255);
 for(const [i,line] of [[0,'부활'],[1,label(237)+' '+label(284)],[6,label(239)+' '+label(284)],
                         [7,'원상 복귀'],[9,'해독'],[17,label(240)]]){
  check(text.analysis.entries[0x10c+i].raw.length>1&&line.length<=6,'Status subwindow '+i);
  add(status,i,line);
 }
 const special=Array(24).fill(255);
 add(keys,88,'분열했다!');
 check(text.analysis.entries[0x505].sha256==='4f26c3bac92c3810c07bf6662a11a33a024b3574c817f04fc94d0c57c523462f','Enemy quake 30/98C0 + 61*8');
 for(const [id,key] of [[56,10],[61,7],[62,14],[65,11],[66,13],[70,2],[71,0],[74,12],[77,1],[78,6]]){
  check(text.analysis.entries[0x4c8+id].raw.length>1,'Enemy special '+id);
  add(special,id-56,key?labels.get('MSG_MON_ATK_'+String(key).padStart(2,'0')):label(153));
 }
 const bindings=JSON.parse(await fs.readFile(config.itemNames));
 for(let row=0;row<32;row++)for(let slot=0;slot<4;slot++){
  const id=rom[offset(0x10,0x9b80)+8*row+slot];
  if(!id||items[id]!==255)continue;
  const e=bindings.entries[id],entry=text.analysis.entries[0x400+id];
  check(e?.id===id&&e.reviewed&&e.sourceSha256===entry.sha256,'Steal item '+id);
  const icon=entry.raw[0];
  add(items,id,e.ko+' 획득!',icon>=0x60&&icon<0x80?icon:0);
 }
 check(ids.length<=248,'Job glyph page overflow '+ids.length);
 const menu=originalActionFlow(rom,{enemy:false}).menuTiles;
 const tiles=Buffer.concat(ids.slice(12).map(id=>(id>=256?text.glyphs:menu).subarray(id*16,id*16+16)));
 check(tiles.length===(ids.length-12)*16,'Missing job glyph');
 return 'static const uint8_t job_special[]={'+special+'};'+'\n'+
  'const uint8_t job_glyphs[]={'+[...tiles]+'};\n'+
  'static const uint8_t job_status[]={'+status+'};\n'+
  'static const uint8_t job_keys[]={'+keys+'},job_items[]={'+items+'};\n'+
  'static const uint8_t job_text[][14]={'+rows.map(r=>'{'+r+'}').join(',')+'};\n';
}

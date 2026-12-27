import fs from 'node:fs/promises';
import {check} from './source.mjs';
import {extractText} from './text-source.mjs';
import {glyphFor} from './korean-text.mjs';
import {stateCpu} from './state-source.mjs';
import {makeMapAssets} from './map-assets.mjs';

// 3A/918A loads the $0710 list, then numbers visible and hidden treasure
// cells together, in decompressed map order. 91F7 tests the actual $6040
// switch *after* numbering, so opening one never renumbers a later cell.
function room(rom,properties,layout,world,state){
 const c=stateCpu(rom),m=c.m;
 c.banks=[58,59,62,63];m[0x78]=world;
 if(state)m.set(state,0x6000);else m.fill(255,0x6040,0x6080);
 m.set(properties,0x780);m.set(layout,0x7400);c.call(0x918a);
 return c;
}

// Oracle for the field pixel verifier. Keep any door/rock changes made
// by earlier events. Only 91F7's closed-to-open transition is projected.
export function originalTreasureTiles(rom,properties,layout,world,state){
 if(!layout.includes(0x7c))return layout;
 const {m}=room(rom,properties,layout,world,state),out=Buffer.from(layout);
 for(let i=0;i<1024;i++)if(layout[i]===0x7c&&m[0x7400+i]===0x7d)out[i]=0x7d;
 return out;
}

// EA3D is reached after EA35 rules out an NPC at the facing coordinates.
// Execute E917, E6F0, F549 and the original switch/inventory consumers
// together. Leave the caller's input save intact.
export function originalTreasure(rom,state,world,map,x,y,g=makeMapAssets(rom,{verify:false}).groups){
 const properties=g.properties[map+(world?256:0)],layout=g.layout[g.selection[map+(world>=2?256:0)][0]];
 const c=room(rom,properties,layout,world,state),m=c.m;
 m[0x84]=x;m[0x85]=y;c.call(0xea3d);
 if(!m[0x7f49])return null;
 return {state:Buffer.from(m.subarray(0x6000,0x6400)),text:256+m[0x76],item:m[0xbb],
  sound:m[0x7f49]&127,tile:m[0x7400+32*y+x],battle:m[0xab]&32?m[0x6a]:null};
}

// The GBC workspace retains the original 128 metatiles. Instead of
// duplicating $80..FF tiles, emit only resolved (cell, treasure ID)
// records, grouped by map. Switches live exclusively in GameState.
export function treasureCatalog(rom){
 const {groups:g}=makeMapAssets(rom,{verify:false}),offsets=[0],cells=[],ids=[],battles=[];
 for(let index=0;index<512;index++){
  const p=g.properties[index],t=g.layout[g.selection[index][0]];
  const {m}=room(rom,p,t,index>=256?3:0);
  for(let i=0;i<1024;i++)if(t[i]>=0x78&&t[i]<=0x7c){
   const tile=m[0x7400+i];
   check(tile>=0xd0&&tile<=0xef&&(tile<0xe0)===(t[i]===0x7c),'Invalid treasure cell '+index+'/'+i);
   const id=m[0x710+(m[0x500+tile]&15)];
   cells.push(i);ids.push(id);
   // F594..F5AC selects a direct battle only for item chests.
   if(t[i]===0x7c&&!(p[1]&32)&&id>=224)battles.push({index,cell:i,id});
  }
  check(ids.length-offsets.at(-1)<=16,'Map treasure list overflow '+index);
  offsets.push(ids.length);
 }
 const items=rom.subarray(0x3c10,0x3e10); // F5C4, 01/9C00 and 01/9D00
 const prices=Array.from({length:256},(_,i)=>rom.readUInt16LE(0x21e10+2*i)); // F5D4
 return {offsets,cells,ids,items,prices,battles};
}
export function treasureHeader(rom){
 const {offsets,cells,ids,items,prices}=treasureCatalog(rom);
 const table=(bits,name,values)=>'static const uint'+bits+'_t treasure_'+name+'[]={'+values.join(',')+'};\n';
 return table(16,'offsets',offsets)+table(16,'cells',cells)+table(8,'ids',ids)+
  table(8,'items',items)+table(16,'prices',prices);
}

// EF5B and EF6A substitute the live $BB item or its price. Keep the
// dynamic controls in the message, including the Korean particle pair.
export async function treasureText(rom,config,story,system,font){
 const source=extractText(rom,{verify:false}).entries;
 const names=JSON.parse(await fs.readFile(config.itemNames)).entries;
 const found=story.get('t0001_01'),rows=[];
 for(const [id,line] of [[0x101,story.get('t0001_02')],[0x102,found+'\\n'+story.get('t0001_03')],
    [0x150,system.get('MSG_SYSTEM_274')],[0x159,found],[0x176,story.get('t0003_01')]]){
  check(line&&!line.includes('undefined'),'Missing treasure message '+id);
  const words=[],controls=[];
  for(const token of line.split(/(\\n|\(ITEM_N\)|\(NUM\)|<josa\(.,.\)>)/u)){
   const op=token==='\\n'?1:token==='(ITEM_N)'?2:token==='(NUM)'?3:0;
   if(op){words.push(op);controls.push(op);continue;}
   const particle=/^<josa\((.),(.)\)>$/u.exec(token);
   if(particle)words.push(64,glyphFor(particle[1],font),glyphFor(particle[2],font));
   else for(const ch of token)words.push(0x8000+glyphFor(ch,font));
  }
  check(source[id].tokens.filter(t=>t.kind==='control').flatMap(t=>[...t.raw]).join()===[...controls,0].join(),'Treasure controls '+id);
  rows.push([id,words]);
 }
 for(const item of new Set(rom.subarray(0x3c10,0x3e10))){
  const id=0x400+item,name=names[item],entry=source[id];
  check(name?.reviewed&&name.id===item&&name.sourceSha256===entry.sha256,'Treasure label '+id);
  const glyphs=[...name.ko].map(ch=>0x8000+glyphFor(ch,font));
  // EF12..EF18 masks $5C..6F in a field window. Preserve visible
  // symbols (notably $74/$75 spell schools), unlike a menu preview.
  const first=entry.raw[0];
  if(first>=0x70&&first<0x80)glyphs.unshift(0x8000+first);
  rows.push([id,glyphs]);
 }
 return rows;
}

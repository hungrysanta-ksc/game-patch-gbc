import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {input} from '../tools/source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {dungeonMaps} from '../tools/encounter-catalog.mjs';
import {sourceInitialState,sourceSeal,sourceValid} from '../tools/state-source.mjs';
import {fontMap,parseTsv,glyphFor} from '../tools/korean-text.mjs';
import {originalTreasure,originalTreasureTiles,treasureCatalog,treasureText} from '../tools/treasure-source.mjs';

const {data,local}=await input(),{groups:g}=makeMapAssets(data,{verify:false});
const open=(s,w,map,x,y)=>originalTreasure(data,s,w,map,x,y,g);
const fresh=()=>sourceInitialState(data);
const layout=map=>g.layout[g.selection[map][0]];

test('E917 consumes every cell in the registered dungeon routes using the correct world switch',()=>{
 const {offsets,cells,ids,items}=treasureCatalog(data);
 assert.equal(offsets.length,513);
 assert.equal(cells.length,ids.length);
 assert.equal(offsets.at(-1),ids.length);
 const traps=[];
 let n=0;
 for(const page of dungeonMaps){
  const w=page>255?3:0,map=page&255;
  let s=fresh();
  for(let i=offsets[page];i<offsets[page+1];i++){
   const cell=cells[i],id=ids[i],item=items[(w?256:0)+id];
   const ref=open(s,w,map,cell&31,cell>>5);
   assert.equal(layout(page)[cell],0x7c);
   const trapped=page===488&&cell===19*32+2;
   if(trapped)traps.push([id,item]);
   assert.deepEqual([ref.item,ref.tile,ref.sound,ref.text,ref.battle],
    [item,125,63,trapped?0x102:0x159,trapped?238:null]);
   const next=Buffer.from(s);
   next[(w?96:64)+(id>>3)]^=1<<(id&7);
   const slot=next.subarray(192,224).indexOf(item);
   const use=slot<0?next.subarray(192,224).indexOf(0):slot;
   next[192+use]=item;next[224+use]++;
   assert.deepEqual(ref.state,next);
   assert.equal(open(next,w,map,cell&31,cell>>5),null);
   s=ref.state;n++;
  }
 }
 assert.equal(n,81);
 assert.deepEqual(traps,[[238,113]]);
});

test('Eureka return and tower entrance share all eight opened chest flags',()=>{
 const {offsets,cells,ids}=treasureCatalog(data);
 const row=(values,map)=>values.slice(offsets[256+map],offsets[257+map]);
 for(const a of [cells,ids])assert.deepEqual(row(a,156),row(a,187));
 assert.equal(row(ids,156).length,8);
 for(const cell of row(cells,156))for(const map of [156,187]){
  const x=cell&31,y=cell>>5,opened=open(fresh(),3,map,x,y);
  assert.equal(open(opened.state,3,map===156?187:156,x,y),null);
 }
});

test('185 and 186 share two independent switches across save/load and opposite entrances',()=>{
 const s=fresh(),left=open(s,3,186,11,16);
 assert.equal(left.item,29);assert.equal(left.state[109],253);
 const saved=sourceSeal(data,left.state,[3,0,190,40]);
 assert.ok(sourceValid(data,saved,3));
 const cells=originalTreasureTiles(data,g.properties[441],layout(441),3,saved);
 assert.equal(cells[523],125);assert.equal(cells[533],124);
 assert.equal(open(saved,3,185,11,16),null);
 const right=open(saved,3,185,21,16);
 assert.equal(right.item,5);assert.equal(right.state[109],249);
 assert.equal(open(right.state,3,186,21,16),null);
 assert.equal(layout(442)[523],124);
});

test('937E searches stacks before empty slots and full inventory preserves the chest',()=>{
 const s=fresh();s.fill(1,192,256);
 const full=open(s,3,186,11,16);
 assert.equal(full.text,0x150);assert.equal(full.sound,63);
 assert.equal(full.tile,0xd0);assert.deepEqual(full.state,s);
 s[192+31]=29;s[224+31]=99;
 const capped=open(s,3,186,11,16);
 assert.equal(capped.text,0x159);assert.equal(capped.state[255],99);assert.equal(capped.state[109],253);
 s[192]=s[224]=0;s[224+31]=17;
 const stack=open(s,3,186,11,16);
 assert.equal(stack.state[192],0);assert.equal(stack.state[255],18);
});

test('F549 original quantities, hidden pickups, trapped triggers and high-byte gil saturation',()=>{
 const s=fresh(),arrows=open(s,0,20,24,5);
 assert.equal(arrows.item,80);assert.equal(arrows.state[224],20);
 const hidden=open(s,0,10,5,11);
 assert.equal(hidden.text,0x176);assert.equal(hidden.tile,0xe0);
 assert.equal(open(hidden.state,0,10,5,11),null);
 const trap=open(s,0,20,4,24);
 assert.deepEqual([trap.text,trap.item,trap.battle],[0x102,37,254]);
 s.writeUIntLE(0,28,3);
 const gil=open(s,0,25,18,23);
 assert.equal(gil.text,0x101);
 assert.equal(gil.state.readUIntLE(28,3),data.readUInt16LE(0x21e10+gil.item*2));
 assert.deepEqual(gil.state.subarray(192),s.subarray(192));
 s.writeUIntLE(0x97ffff,28,3);
 assert.equal(open(s,0,25,18,23).state.readUIntLE(28,3),9999999);
});

test('Korean treasure messages preserve live item, particle and price substitutions',async()=>{
 const config=local.text;
 const read=async name=>parseTsv(await fs.readFile(config.translationDir+'/'+name+'_ko.txt','utf8'));
 const font=fontMap(await fs.readFile(config.font)),names=JSON.parse(await fs.readFile(config.itemNames)).entries;
 const rows=new Map(await treasureText(data,config,await read('story_mes'),await read('system'),font));
 for(const id of [0x102,0x159,0x176])assert.ok(rows.get(id).includes(2)&&rows.get(id).includes(64));
 assert.ok(rows.get(0x101).includes(3));
 assert.ok(rows.get(0x150).every(v=>v>=0x8000));
 for(const item of [29,5])assert.deepEqual(rows.get(1024+item),[...names[item].ko].map(c=>0x8000+glyphFor(c,font)));
});

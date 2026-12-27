import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {input,ROOT} from '../tools/source.mjs';
import {cartridgeInventory} from '../tools/cartridge-inventory.mjs';
import {cartridgeDirectory,localProfile} from '../tools/cartridge-directory.mjs';
import {pairedCatalog} from '../tools/encounter-catalog.mjs';
import {pairedPages,bindPair} from '../tools/world-source.mjs';
import {summonProgram,slashPlan} from '../tools/summon-program.mjs';

const {data}=await input();
test('Lossless A02A page mapping, rejected tuples and separate 340 replacements',()=>{
 const inv=cartridgeInventory(data),dir=cartridgeDirectory(inv),seen=new Set();
 for(const f of inv.formations)for(const c of f.combinations)for(const back of [0,1]){
  const read=swap=>localProfile(dir.packed,f.id,c.counts,back,swap);
  if(c.issue||!(f.group||f.event||f.chest)){assert.equal(read(false),null);continue;}
  for(const swap of [false,true]){
   const pair=read(swap);
   if(swap&&!(f.id===340&&c.counts[0]===2)){assert.equal(pair,null);continue;}
   const [page,slot]=pair;
   assert.ok(dir.pages[page].ids.includes(f.id)&&slot>=4&&slot<256);
   assert.equal(slot%2,back);assert.ok(!seen.has(pair.join()));seen.add(pair.join());
  }
 }
 assert.equal(dir.profiles,1238);assert.equal(dir.swaps,2);
 assert.equal(dir.bytes,3535);assert.equal(dir.pages.length,5);
 assert.equal(seen.size,1240);assert.equal(localProfile(dir.packed,340,[18,0,0,0],0),null);
 assert.equal(localProfile(dir.packed,512,[1,0,0,0],0),null);
 const crowded={id:4,group:true,combinations:Array(127).fill({counts:[1,0,0,0]})};
 assert.throws(()=>cartridgeDirectory({formations:[crowded]}),/Invalid local/);
});
test('Disjoint world regions and complete groups including BD4D high page',()=>{
 const c=pairedCatalog(data),pages=new Set();
 assert.equal(c.formations.length,23);
 for(const [world,first]of Object.entries(pairedPages)){
  for(let i=first;i<first+5;i++){assert.ok(i>0&&i<256&&!pages.has(i));pages.add(i);}
  for(const m of c.maps.filter(m=>m.world===Number(world))){
   const g=c.groups.find(g=>g.id===m.group&&g.page===(m.world?256:0));
   assert.equal(g.slots.length,8);
   for(const id of g.slots)assert.ok(c.formations.includes(id)&&c.terrainByFormation[id]===m.background);
  }
 }
});
test('Odin keeps all visible cells and supports A738 spill on both linked baselines',async t=>{
 const p=summonProgram(data,16,'paired'),q=summonProgram(data,16,0);
 function ink(program){
  const cells=[];
  for(const [y,x,t,a]of program.body)for(let k=0;k<2;k++){
   const b=program.patterns[(t-16)/2].subarray(k*16,k*16+16);
   if(b.some(Boolean))cells.push([x,y+8*k,a,b.toString('hex')].join());
  }
  return cells.sort();
 }
 assert.equal(p.body.length,34);assert.deepEqual(ink(p),ink(q));
 let checked=0;
 for(const region of ['world','surface']){
  const root=ROOT+'/build/scene-'+region;
  if(!await fs.stat(root+'/encounter-resources.json').catch(()=>null))return t.skip('Build both regions for full flash test');
  const {profiles}=JSON.parse(await fs.readFile(root+'/encounter-resources.json'));
  for(const {profile}of profiles){
   const source=await fs.readFile(root+'/generated/encounter'+profile+'.c','utf8');
   for(const [,values]of source.matchAll(/hit_objects\d+\[\]=\{([\d,]+)\}/g)){
    const b=Buffer.from(values.split(',').map(Number));
    for(let i=0;i<b.length;i+=64){slashPlan(b.subarray(i,i+64),p.body);checked++;}
   }
  }
 }
 assert.equal(checked,812);
});
test('Reject invalid slots and corrupt saves before touching a linked image',async()=>{
 const bad=Buffer.alloc(8192);
 await assert.rejects(bindPair(data,bad,0,bad,2),/battery slot/);
 await assert.rejects(bindPair(data,bad,1,bad,2),/AE97/);
});

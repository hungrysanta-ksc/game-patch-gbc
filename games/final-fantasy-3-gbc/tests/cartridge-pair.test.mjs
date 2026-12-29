import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {input,ROOT} from '../tools/source.mjs';
import {checkEventPages} from '../tools/cartridge-budget.mjs';
import {cartridgeInventory} from '../tools/cartridge-inventory.mjs';
import {cartridgeDirectory,localProfile} from '../tools/cartridge-directory.mjs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {battleCpu} from '../tools/battle-placement-source.mjs';
import {earthRoom,fireRoom,windRoom,openingRoom,storySites} from '../tools/story-field-source.mjs';
import {segment} from '../tools/state-source.mjs';
import {finalBattles,darkGuardians,summitBattles,weaponRooms,elderRoom,darkBattles,grottoBattles,ruinsFloors,odinRoom,saroniaBattles,dragoonFloors,goldorRoom,sewerRescue,krakenRoom,gutscoRoom,medusaRoom,neptoSea,ratRoom,bahamutRoom,djinnRoom,pairedCatalog,journeyCatalog,buildEncounterIndex,checkEncounterIndex} from '../tools/encounter-catalog.mjs';
import {pairedPages,bindPair} from '../tools/world-source.mjs';
import {summonProgram,slashPlan} from '../tools/summon-program.mjs';

import {pairedStrikeIndex} from '../tools/encounter-screen-assets.mjs';

test('A7A5 strike angle pairs share only their lookup, preserving the four diagnostic views',()=>{
 const ids=[0,0,1,1,0,1,34,35,254,255];
 assert.deepEqual(pairedStrikeIndex(ids),[0,1,0,34,254]);
 for(const invalid of [ids.slice(1),[0,1,1,1],[0,0,1,1,4,4],[0,0,1,1,255,256]]){
  assert.throws(()=>pairedStrikeIndex(invalid),/Strike direction/);
 }
});

const {data}=await input();
test('Reject stale event objects even if the linker retained their bank addresses',()=>{
 const page=16384,rom=Buffer.alloc(33*page,255);
 const header=['event_return_text[]={12,13};','event_return_tail[]={22,23};',
  'event_return_final[]={32,33};','event_book[]={256,515};','event_return_index[][3]={{213,0,2},{214,2,2}};'].join('\n');
 const symbols={_event_return_final:0x1e5000,_event_return_tail:0x204000};
 rom.set([12,13,0,1,3,2,213,0,0,0,2,0,214,0,2,0,2,0],14*page);
 rom.set([22,23],32*page);rom.set([32,33],30*page+4096);
 checkEventPages(header,rom,symbols);
 for(const offset of [14*page,14*page+2,14*page+6,32*page,30*page+4096]){
  rom[offset]^=1;
  assert.throws(()=>checkEventPages(header,rom,symbols),/Stale/);
  rom[offset]^=1;
 }
 const shared={...symbols,_death_duals_tail:0x9c4000};
 checkEventPages(header,rom,shared,4096);
 assert.throws(()=>checkEventPages(header,rom,shared,page+1),/Mixed death/);
 assert.throws(()=>checkEventPages(header,rom,{...shared,_death_duals_tail:0x1e4000},4096),/Mixed death/);
 rom.set([32,33],3*page+8192);
 assert.throws(()=>checkEventPages(header,rom,{...symbols,_event_return_final:0x036000}),/Stale/);
 assert.throws(()=>checkEventPages(header,rom,{...symbols,_event_return_final:0x1e4000}),/Stale/);
});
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
 assert.equal(c.formations.length,183);
 assert.equal(c.maps.length,191);
 for(const [sector,group] of [[25,91],[22,87]])assert.ok(c.maps.some(m=>m.world===3&&m.sector===sector&&m.group===group));
 assert.ok(c.maps.some(m=>m.world===3&&m.map===136&&m.group===143&&m.background===8));
 assert.equal(c.groups.length,106);
 assert.ok(c.maps.some(m=>m.world===3&&m.map===216&&m.group===182&&m.background===86));
 assert.deepEqual(c.groups.find(g=>g.id===182&&g.page===256).slots,[356,356,357,357,356,355,355,354]);
 const tower=c.maps.filter(m=>m.world===3&&dragoonFloors.includes(m.map));
 assert.deepEqual(tower.map(({map,group,background})=>[map,group,background]),[37,38,157,158,159,207].map(m=>[m,91,16]));
 assert.deepEqual(c.groups.find(g=>g.id===91&&g.page===256).slots,[263,264,265,266,263,264,265,266]);
 // The new backdrop cannot promote the shared group ahead of the old land route.
 assert.deepEqual(c.formations.slice(112,119),[275,276,277,263,264,265,266]);
 // Landing and walking use the sector before the step. The three
 // approaches need no new copy of a group or any of its profiles.
 for(const [x,y,id] of [[115,121,91],[37,28,87],[37,35,87],[82,74,91]]){
  const sector=(x>>5)+(y>>5)*8;
  assert.equal(data[0x5dd10+sector],id);
  const reference=c.maps.find(m=>m.world===3&&m.vehicle===undefined&&m.map===255&&m.group===id);
  assert.ok(reference);
  assert.ok(c.groups.some(g=>g.id===id&&g.page===256&&g.slots.every(f=>c.formations.includes(f))));
 }
 assert.deepEqual(c.chests.map(b=>b.formation),[254,254,254,507,508,509,510,496,497,498,495,499,500,501,502,503,504,505,506,494]);
 const regional=[0,3].map(world=>journeyCatalog(data,true,world,true));
 for(const key of ['formations','groups','chests','maps'])assert.deepEqual(c[key],regional.flatMap(p=>p[key]));
 for(const [world,first]of Object.entries(pairedPages)){
  for(let i=first;i<first+5;i++){assert.ok(i>0&&i<256&&!pages.has(i));pages.add(i);}
  for(const m of c.maps.filter(m=>m.world===Number(world))){
   const g=c.groups.find(g=>g.id===m.group&&g.page===(m.world?256:0));
   assert.equal(g.slots.length,8);
   for(const id of g.slots)assert.ok(c.formations.includes(id)&&c.terrainByFormation[id]===(m.world===3&&dragoonFloors.includes(m.map)&&m.group===91&&m.background===16?0:
    m.world===3&&(ruinsFloors.includes(m.map)||m.map===136)?12:m.background));
  }
 }
});
test('A02A tuple directory preserves both directions beyond profile 255',async t=>{
 const c=pairedCatalog(data),keys=[],bounds=[],rows=[],cpu=battleCpu(data);
 const events=[fireRoom,earthRoom,openingRoom,windRoom,djinnRoom,bahamutRoom,ratRoom,neptoSea,medusaRoom,
  gutscoRoom,krakenRoom,r=>storySites(r)[0],sewerRescue,goldorRoom,odinRoom,elderRoom];
 const formations=new Set([...c.formations,...events.map(f=>f(data).formation),...weaponRooms(data).map(e=>e.formation),...[saroniaBattles,darkBattles,grottoBattles,summitBattles,darkGuardians,finalBattles].flatMap(list=>list(data).map(e=>e.formation))]);
 assert.equal(formations.size,216);
 for(const id of formations){
  cpu.m[0x7ced]=id;cpu.m[0x7cee]=id>>8;segment(cpu,0xa02a,0xa0b7);
  const ranges=[...cpu.m.subarray(0x7d6f,0x7d73)],row=bounds.length;
  // Every possible party size, including the all-target cursor, fits
  // the reserved six 9F71 numerals for the sealed cavern.
  if(id>=7&&id<=12)assert.ok(ranges.reduce((n,r)=>n+(r&15),0)<=6);
  bounds.push([id&255,...ranges,...Array(9).fill(0),id>>8,0]);
  function visit(counts){
   if(counts.length===4){
    for(const back of [0,1]){
     rows.push([row,...counts,back]);keys.push([id,...counts,back]);
    }
    return;
   }
   const range=ranges[counts.length];
   for(let n=range>>4;n<=(range&15);n++)visit([...counts,n]);
  }
  visit([]);
 }
 assert.equal(keys.length,1130);
 const header=buildEncounterIndex(keys,bounds);
 const words=[...header.matchAll(/\[\]=\{([0-9,]+)\}/g)].flatMap(([,body])=>body.split(',').map(Number));
 const index=Buffer.alloc(words.length*2);words.forEach((v,i)=>index.writeUInt16LE(v,i*2));
 assert.equal(index.length,1564);
 const profiles=keys.map((key,i)=>({profile:i+4,key})),bank=Buffer.concat([index,Buffer.from(bounds.flat())]);
 checkEncounterIndex(header,profiles,bounds,bank);
 bank[0]^=1;
 assert.throws(()=>checkEncounterIndex(header,profiles,bounds,bank),/Linked paired encounter index/);
 assert.throws(()=>buildEncounterIndex(keys.slice(0,-1),bounds),/direction order/);
 assert.throws(()=>buildEncounterIndex([...keys.slice(0,2),...keys],bounds),/Duplicate paired/);
 assert.throws(()=>buildEncounterIndex(keys,[bounds[1],...bounds.slice(1)]),/Missing paired/);
 if(!process.env.FF3_HOST_CC)return;
 await t.test('Native paired dispatch reads all 1124 IDs and rejects unknown tuples',async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-index-'));
  try{
   await fs.writeFile(path.join(dir,'test.c'),`
#include <stdint.h>
#define ENCOUNTER_FORMATIONS ${bounds.length}
${header}
#include "encounter-index.h"
static const uint8_t cases[][6]={${rows.map(row=>'{'+row+'}')}};
int main(void){
 uint16_t i;
 const uint8_t missing[]={15,15,15,15},invalid[]={16,0,0,0};
 for(i=0;i<${keys.length};i++){
  const uint8_t *p=cases[i];
  if(ff3_encounter_index(p[0],p+1,p[5])!=4+i)return 1;
  if(ff3_encounter_index(p[0],missing,p[5])||ff3_encounter_index(p[0],invalid,p[5]))return 2;
  if(ff3_encounter_index(p[0],p+1,2)||ff3_encounter_index(ENCOUNTER_FORMATIONS,p+1,p[5]))return 3;
 }
 return 0;
}`);
   const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'index.exe':'index';
   const args=/^cl(\.exe)?$/i.test(path.basename(cc))?
    ['/nologo','/std:c11','/I'+ROOT+'/src','test.c','/Fe:'+exe]:['-std=c11','-I'+ROOT+'/src','test.c','-o',exe];
   for(const [cmd,argv]of [[cc,args],[path.join(dir,exe),[]]]){
    const r=spawnSync(cmd,argv,{cwd:dir,encoding:'utf8'});if(r.error)throw r.error;
    assert.equal(r.status,0,r.stdout+r.stderr);
   }
  }finally{await fs.rm(dir,{recursive:true});}
 });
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
 const coast=summonProgram(data,16,'tokkul');
 assert.deepEqual(ink(coast),ink(q));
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

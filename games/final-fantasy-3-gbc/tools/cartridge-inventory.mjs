// Local sizing evidence. Nothing here assigns a cartridge bank or changes
// the set of playable encounters. Execute the NES consumers at their boundaries.
import {readFileSync} from 'node:fs';
import {ROOT,check,hash} from './source.mjs';
import {validateCoverage} from './registry-core.mjs';
import {stateCpu,segment} from './state-source.mjs';
import {battleCpu,originalFormation} from './battle-placement-source.mjs';
import {formationRecords,eventBattleRecords} from './battle-resource-contracts.mjs';
import {treasureCatalog} from './treasure-source.mjs';
import {offset} from './render-budget-source.mjs';

function prgInventory(rom){
 const spec=JSON.parse(readFileSync(ROOT+'/spec/data-registry.json','utf8'));
 const rows=validateCoverage(spec,rom.length),byKind={},byDomain={};
 for(const {kind='unclassified',domain='unclassified',begin,end} of rows){
  byKind[kind]=(byKind[kind]??0)+end-begin;
  byDomain[domain]=(byDomain[domain]??0)+end-begin;
 }
 return {totalBytes:rom.length-16,byKind,byDomain,unclassifiedBytes:byKind.unclassified??0};
}

function encounterSources(rom){
 const field=stateCpu(rom),bg=stateCpu(rom),battle=battleCpu(rom);
 field.banks[0]=0x2e;bg.banks=[0x3a,0x39,0x3e,0x3f];
 const groupBase=offset(0x2e,0x94f0),groups=new Map(),terrain=new Map();
 const page=world=>{
  battle.m[0x7ed8]=world;segment(battle,0x9e8e,0x9e98);
  return battle.m[0x7cee]<<8;
 };
 // BD4D consumes one field formation roll. Probe every possible roll on
 // every physical group, including groups with no known selector.
 const rows=[];
 const rowCount=(offset(0x2e,0x9cf0)-groupBase)/8;
 for(let group=0;group<rowCount;group++){
  const slots=Array.from(rom.subarray(groupBase+group*8,groupBase+group*8+8));
  const visited=new Set();
  for(let index=0;index<256;index++){
   field.m[0xf7]=index;field.a=group;field.call(0xbd4d);
   const next=(index+1)&255,roll=rom[offset(0x3f,0xfe00)+next]&63;
   const slot=rom[offset(0x3d,0xbd78)+roll];
   check(field.m[0xf7]===next&&field.m[0x6a]===slots[slot],'BD4D group '+group);
   visited.add(slot);
  }
  check(visited.size===8,'BD78 did not visit every group slot');
  rows.push(slots);
 }
 const bind=(world,group,ref)=>{
  check(field.a===group&&group<rows.length,'Battle selector '+JSON.stringify(ref));
  const high=page(world),key=high|group;
  if(!groups.has(key))groups.set(key,{page:high,group,ids:rows[group].map(id=>id|high),refs:[]});
  const g=groups.get(key);g.refs.push(ref);
  if(ref.rate)for(const id of g.ids){
   if(!terrain.has(id))terrain.set(id,new Set());
   terrain.get(id).add(ref.background);
  }
 };
 for(let index=0;index<512;index++){
  const world=index>>8?3:0;
  field.m[0x48]=bg.m[0x48]=index&255;field.m[0x78]=bg.m[0x78]=world;
  segment(field,0xbdc9,0xbdd2);bg.call(0x8538);
  const background=rom[offset(0x39,0xbc00)+index];
  check(bg.m[0x6b]===background,'8533 raw terrain '+index);
  segment(bg,0xe8aa,0xe8bb);
  const rate=rom[offset(0x39,0xbe00)+index];
  check(bg.m[0xf8]===rate,'E8AA encounter threshold '+index);
  bind(world,rom[offset(0x2e,0x92f0)+index],{mapIndex:index,rate,background});
 }
 // BCD1 is the successful world encounter branch, before BD4D.
 // World 2 and the underwater table each use one group. The four airship
 // vehicle IDs follow the same BCB2..BCBD gate and BD25 group selector.
 function worldSource(world,vehicle,x,y,address){
  field.m[0x78]=world;field.m[0x42]=vehicle;
  field.m[0x27]=(x*32-7)&255;field.m[0x28]=(y*32-7)&255;
  segment(field,0xbcd1,0xbd4d);
  bind(world,rom[offset(0x2e,address)],{world,vehicle,x,y,address});
 }
 for(const [world,n,base] of [[0,4,0x9cf0],[3,8,0x9d00]])
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)worldSource(world,0,x,y,base+y*n+x);
 for(const [i,[world,vehicle]] of [[0,2],[0,3],[2,0],[3,2],[3,3],[3,4],[4,0]].entries())
  worldSource(world,vehicle,0,0,0x9d40+i);
 const multiTerrain=[...terrain].filter(([,v])=>v.size>1).map(([id,set])=>({id,backgrounds:[...set]}));
 return {physicalGroups:rows.length,groups:[...groups.values()],multiTerrain};
}

// FC27 depends only on the summed seed byte. A0B7 draws the four counts
// from one row. Do not count combinations as independently selectable.
function countFrequencies(rom,records){
 const cpu=battleCpu(rom),rows=new Map();
 for(const r of records)rows.set(r.flags&63,{ranges:r.countRanges,counts:new Map()});
 // FC34 masks with 02 after copying the three counters. Generate the
 // two possible tables once, then replay A0B7 at every counter value.
 const tables=[0,2].map(seed=>{
  cpu.m.fill(0,0,256);cpu.a=seed;cpu.p&=254;cpu.call(0xfc27);
  check(cpu.m[0x15]===seed,'FC27 seed');
  return cpu.m.slice(0x7be3,0x7ce3);
 });
 for(let seed=0;seed<256;seed++){
  cpu.m.set(tables[(seed&2)>>1],0x7be3);
  for(const {ranges,counts} of rows.values()){
   cpu.m.fill(seed,0x15,0x18);cpu.m.set(ranges,0x7d6f);cpu.call(0xa0b7);
   const key=cpu.m.subarray(0x7d6f,0x7d73).join();
   counts.set(key,(counts.get(key)??0)+1);
  }
 }
 return rows;
}

export function cartridgeInventory(rom){
 const source=JSON.parse(readFileSync(ROOT+'/spec/source.json','utf8'));
 check(rom.length===source.size&&hash(rom)===source.sha256,'Unsupported inventory ROM');
 const prg=prgInventory(rom),{physicalGroups,groups,multiTerrain}=encounterSources(rom);
 const chests=treasureCatalog(rom).battles.map(({index,cell,id})=>({index,cell,formation:(index&256)|id}));
 const events=eventBattleRecords(rom).calls.map(({event,index,offset,candidates})=>({event,index,offset,candidates}));
 const groupIds=new Set(groups.flatMap(g=>g.ids)),eventIds=new Set(events.flatMap(e=>e.candidates));
 const chestIds=new Set(chests.map(c=>c.formation)),candidates=new Set([...groupIds,...chestIds,...eventIds]);
 const records=formationRecords(rom),frequencies=countFrequencies(rom,records),issues={};
 const summary={formationSlots:records.length,physicalGroups,groupPages:groups.length,
  groupFormationIds:groupIds.size,eventCandidateIds:eventIds.size,chestFormationIds:chestIds.size,
  candidateIds:candidates.size,multiTerrainIds:multiTerrain.length,countTuples:0,validTuples:0,
  unresolvedTuples:0,profiles:0,candidateProfiles:0,candidateUnresolvedTuples:0,zeroSeedTuples:0};
 const formations=records.map(({id,flags,countRanges,monsters})=>{
  const property=offset(0x2e,0x8000)+id*2,set=rom[property],row=flags&63;
  check(flags===rom[property+1]&&monsters.every((m,i)=>m===rom[offset(0x2e,0x8400)+6*set+2+i])&&
   countRanges.every((n,i)=>n===rom[offset(0x2e,0x8a00)+4*row+i]&&(n>>4)<=(n&15)),'NES A02A formation '+id);
  const combinations=[],draws=frequencies.get(row).counts;
  function visit(counts){
   if(counts.length<4){
    const n=countRanges[counts.length];
    for(let i=n>>4;i<=(n&15);i++)visit([...counts,i]);
    return;
   }
   const result=originalFormation(rom,id,{counts}),issue=result.unresolved?.kind??null;
   const seeds=draws.get(counts.join())??0;
   combinations.push({counts,layout:result.layout??null,issue,seeds});
   summary.countTuples++;
   if(!seeds)summary.zeroSeedTuples++;
   if(issue){
    summary.unresolvedTuples++;issues[issue]=(issues[issue]??0)+1;
    if(candidates.has(id))summary.candidateUnresolvedTuples++;
   }else{
    summary.validTuples++;summary.profiles+=2;
    if(candidates.has(id))summary.candidateProfiles+=2;
   }
  }
  visit([]);
  check(combinations.reduce((n,c)=>n+c.seeds,0)===256,'Count tuples lose NES seeds '+id);
  return {id,property,set,row,group:groupIds.has(id),event:eventIds.has(id),chest:chestIds.has(id),combinations};
 });
 return {romSha256:source.sha256,scope:'All NES formation slots. Front/back sizes use the GBC builder convention. References include zero-rate maps and both F7 pages. No proof of story reachability, gameplay direction, GBC placement or total ROM fit.',
  prg,summary,issues,multiTerrain,groups,events,chests,formations};
}

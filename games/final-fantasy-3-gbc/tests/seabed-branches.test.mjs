import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,segment} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {treasureCatalog,originalTreasure} from '../tools/treasure-source.mjs';
import {pairedCatalog,odinRoom} from '../tools/encounter-catalog.mjs';
import {battleCpu,originalFormation} from '../tools/battle-placement-source.mjs';
import {deathOwnership} from '../tools/battle-death-resources.mjs';
import {hitFlashAssets} from '../tools/battle-hit-assets.mjs';
import {slashPlan,summonProgram} from '../tools/summon-program.mjs';
import {statusVideoOracle} from '../tools/battle-status-video.mjs';
import {residentEnemy,storyPlacement} from '../tools/battle-resident-bg.mjs';
import {risingBoss} from '../tools/battle-boss-cells.mjs';

const {data}=await input(),catalog=pairedCatalog(data);
const traps=catalog.chests.filter(r=>[256+135,256+228].includes(r.index));

test('EA3D opens all 24 branch treasures once and F5A1 bypasses both encounter cursors',()=>{
 const {groups:g}=makeMapAssets(data,{verify:false}),t=treasureCatalog(data);
 const b=battleCpu(data);
 b.m[0x7ed8]=4;segment(b,0x9e8e,0x9e98);
 const page=b.m[0x7cee]<<8;
 assert.equal(page,256);
 let state=Buffer.alloc(1024);state.fill(255,96,128);
 const direct=[];
 for(const [map,ids] of [
  [135,[76,77,78,79,184,185,251,252,253,254,186,187,188,189,190,191]],
  [228,[243,244,245,246,247,248,249,250]]
 ]){
  const index=page+map,from=t.offsets[index];
  assert.deepEqual(t.ids.slice(from,t.offsets[index+1]),ids);
  for(const [n,id] of ids.entries()){
   const cell=t.cells[from+n],item=t.items[page+id],x=cell&31,y=cell>>5;
   const open=s=>originalTreasure(data,s,4,map,x,y,g);
   const full=Buffer.from(state);full.fill(1,192,256);
   const refused=open(full);
   assert.deepEqual([refused.text,refused.battle],[0x150,null]);
   assert.ok(refused.state.equals(full));
   // Start 918A with already opened cells. F5A1 must use the stable
   // treasure number, even after clearing its neighbours' switches.
   const c=stateCpu(data),m=c.m;c.banks=[58,59,62,63];
   m[0x78]=4;m[0x42]=m[0x46]=6;m[0x48]=map;
   m.set(state,0x6000);m.set(g.properties[index],0x780);
   m.set(g.layout[g.selection[index][0]],0x7400);c.call(0x918a);
   m.set([173,65,29],0xf5);m[0x84]=x;m[0x85]=y;c.call(0xea3d);
   assert.deepEqual([...m.subarray(0xf5,0xf8)],[173,65,29]);
   assert.deepEqual([m[0xbb],m[0x7400+cell],m[0x7f49]],[item,125,191]);
   assert.equal(m[0x6060+(id>>3)]&(1<<(id&7)),0);
   if(id>=224){
    assert.deepEqual([m[0x76],m[0xab]&32,m[0x6a]],[2,32,id]);
    const formation=page|m[0x6a];
    assert.equal(catalog.terrainByFormation[formation],map===135?10:16);
    direct.push({index,cell,id,formation});
   }else assert.deepEqual([m[0x76],m[0xab]&32],[89,0]);
   state=Buffer.from(m.subarray(0x6000,0x6400));
   assert.equal(open(state),null);
  }
 }
 assert.deepEqual(direct,traps);
 assert.equal(direct.length,12);
});

test('Undersea traps and Odin preserve every A247 slot and both A738 flash directions',()=>{
 const odin=odinRoom(data),slash=summonProgram(data,16,'paired').body;
 const enemies=[159,159,159,159,157,157,157,157,149,142,143,140];
 for(const {formation} of [...traps,odin]){
  const bossVideo=formation===odin.formation;
  const terrain=bossVideo?odin.background:catalog.terrainByFormation[formation];
  const {slots,ranges,counts}=originalFormation(data,formation);
  assert.deepEqual(ranges.map(r=>[r.min,r.max]),[[1,1],[0,0],[0,0],[0,0]]);
  assert.deepEqual(slots.map(s=>s.monster).filter(id=>id!==null),[bossVideo?202:enemies[formation-499]]);
  for(const back of [false,true]){
   const ctx=formation+'/'+Number(back);
   const {p,owner,types,base}=deathOwnership(data,{formation,counts,back,terrain,bossVideo});
   assert.ok(base.objects.length<=8&&base.patterns.length<=3584,ctx);
   for(let i=0;i<base.words.length;i++)if(base.words[i]){
    const x=i%448;
    assert.ok(back?x>=28&&x<160:x<132,ctx+' outside the enemy side');
   }
   assert.ok(types[0]!==255&&owner.includes(128),ctx);
   const flash=hitFlashAssets(data,p,base);
   assert.equal(slashPlan(flash.objects.subarray(0,64),slash).length,10,ctx);
  }
 }
});

test('B909 and BEA4 move all fourteen Odin CHR blocks in either direction',()=>{
 const {formation,background:terrain,map}=odinRoom(data),counts=[1,0,0,0];
 // The F7 room owns its terrain but has no per-step encounters.
 const c=stateCpu(data);c.banks=[58,57,62,63];c.m[0x78]=4;c.m[0x48]=map;
 c.call(0x8538);segment(c,0xe8aa,0xe8bb);
 assert.deepEqual([c.m[0x6b],c.m[0xf8]],[terrain,0]);
 for(const back of [false,true]){
  const p=statusVideoOracle(data,{formation,counts,back,terrain,bossVideo:true,partyStatus:[0,0,0,0]});
  const {dx,dy,bottom}=storyPlacement(formation,counts,back);
  assert.equal(p.tailSeed[66]&31,22);
  assert.ok(p.initialPpu.subarray(0x700,0x1000).every(v=>!v));
  p.enemyXOffset=dx;p.enemyYOffsets=[dy,bottom];p.initialPpu=p.extra.at(-1).ppu;p.frames=[];
  const base=residentEnemy(p),rise=risingBoss(data,p,base);
  assert.ok(!base.objects.length&&base.patterns.length<=128*16);
  assert.deepEqual([rise.raw.length,rise.index.length,rise.hashes.length,rise.fallHashes.length],[14*64,15,112,112]);
  assert.notEqual(rise.hashes[0],rise.hashes.at(-1));
  assert.notEqual(rise.fallHashes[0],rise.fallHashes.at(-1));
 }
});

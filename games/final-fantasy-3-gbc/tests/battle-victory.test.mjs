import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {victoryReference,rewardTables,victoryDropIds} from '../tools/battle-victory-source.mjs';
import {eventEncounterCatalog} from '../tools/encounter-catalog.mjs';
import {battleCpu} from '../tools/battle-placement-source.mjs';

function fixture(){
 return {state:Buffer.alloc(1024),records:Buffer.alloc(256),ids:[0,1,2,3],counts:[1,1,0,0],uses:Buffer.alloc(16),rng:Buffer.alloc(259,255)};
}
test('BB49 splits before addition and skips both incapacitated states',async()=>{
 const {data}=await input();
 for(const status of [64,128,192]){
  const v=fixture();v.records[65]=status;v.records[193]=4;
  const r=victoryReference(data,v);
  assert.equal(r.messages[2][2],10);
  assert.deepEqual([0,1,2,3].map(i=>r.state[259+i*64]),[10,0,10,10]);
 }
});
test('ROM grants at most one skill and one level, leaves current HP and MP intact',async()=>{
 const {data}=await input(),v=fixture();
 v.ids[0]=210;v.counts[1]=0;v.records[53]=0xc0;v.uses[0]=1;v.state[273]=99;
 v.state[27]=250;v.state[268]=6;v.state.writeUInt16LE(9999,270);
 const r=victoryReference(data,v);
 assert.deepEqual(r.messages.slice(0,5),[[45,255,2100],[46,255,9],[64,255,260],[34,0,0],[32,0,0]]);
 assert.equal(r.state[27],255);assert.equal(r.state[273],0);assert.equal(r.state[272],1);
 assert.equal(r.state[257],1);assert.equal(r.state.readUInt16LE(270),9999);assert.equal(r.state[268],6);
 assert.equal(r.state[304],0);
});
test('drop roll and second RNG draw depend on credit and bag capacity',async()=>{
 const {data}=await input(),v=fixture();
 v.rng.fill(0);v.counts=[2,0,0,0];
 assert.deepEqual(victoryDropIds(data,[0,1,2,3,83,365]).sort(),[166,167,168,169]);
 const r=victoryReference(data,v);
 assert.equal(r.state[192],166);assert.equal(r.state[224],2);assert.equal(r.counter[1],4);
 assert.equal(r.messages.filter(m=>m[0]===41).length,2);
 v.state.fill(12,192,224);assert.equal(victoryReference(data,v).messages.length,3);
});
test('all job growth masks and both F7 return addresses are source owned',async()=>{
 const {data}=await input(),tables=rewardTables(data);
 for(let job=0;job<22;job++){
  const v=fixture();v.state[256]=job;v.state[257]=11;v.state[20+256]=10;
  v.state.writeUIntLE(tables.victory_levels.readUIntLE(33,3),259,3);
  const result=victoryReference(data,v),at=job*196+22;
  for(let i=0;i<8;i++)assert.equal(result.state[305+2*i],tables.victory_growth[at+1]>>i&1);
 }
 for(const site of eventEncounterCatalog(data)){
  const c=battleCpu(data,0x1d);
  c.m[0x71]=site.operand;c.m[0x78]=site.world;c.call(0xb70f);
  assert.equal(c.m[0x6a],site.operand);assert.equal(c.m[0x44],64);
  assert.equal(site.resumeOffset,site.offset+2);assert.equal(data[site.resumeOffset],site.world?0xe2:0xf8);
 }
});

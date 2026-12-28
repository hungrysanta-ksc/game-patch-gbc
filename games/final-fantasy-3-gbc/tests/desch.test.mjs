import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {sourceInitialState,stateCpu,segment} from '../tools/state-source.mjs';
import {worldRegion} from '../tools/world-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {bahamutRoom} from '../tools/encounter-catalog.mjs';
import {flightHeader} from '../tools/dragon-flight.mjs';
import {sleepPalette,urAssets} from '../tools/ur-town.mjs';
const {data:r}=await input();
const record=(table,id)=>0x50010+r.readUInt16LE(table+id*2);
const commands=id=>decodeEvent(r,r.readUInt16LE(0x58610+2*id)).commands;

test('Canaan B220 counters, 8E27 inn pricing and 8ED0 continuation',()=>{
 const {shops,beds}=urAssets(r,[36,38,39,41]);
 assert.deepEqual(shops.map(s=>[s.map,s.id,s.type]),[[36,239,8],[38,245,10],[39,232,7],[41,227,9]]);
 assert.deepEqual(beds.map(b=>b[4]),[62,62,62,62]);
 assert.deepEqual(sleepPalette(r,41),sleepPalette(r,8));
 const at=record(0x58210,224);
 assert.equal(r[at+1],175);
 for(let mask=0;mask<16;mask++){
  const c=stateCpu(r);
  c.m[0x7b00]=r[at];
  let fee=0;
  for(let i=0;i<4;i++){
   c.m[0x6102+64*i]=mask&(1<<i)?i&1?64:128:1;
   if(!(mask&(1<<i)))fee+=10;
  }
  c.call(0x8e27);
  assert.equal(c.m[97]+256*c.m[98]+65536*c.m[99],fee);
 }
});

test('92F3 wife, Cid, both switches and EB16 once-only Elixir',()=>{
 const c=stateCpu(r),m=c.m;
 for(const flag of [0,32]){
  m[0x6022]=flag;
  for(const id of [67,68,66,2]){
   const a=record(0x58210,id);
   m.set(r.subarray(a,a+64),0x7b00);c.call(0x92f3);
   assert.equal(m[108],id===67?flag?193:1:id===68?flag?3:1:113);
  }
  const a=record(0x58810,168-152);
  assert.equal(r[a],68);
  m.set(r.subarray(a+1,a+65),0x7b00);c.call(0x9319);
  assert.equal(m[108],flag?14:181);
 }
 assert.deepEqual(commands(181).filter(t=>[231,242].includes(t.op)).map(t=>t.operand),[168,21]);
});

test('C911 mountain gates, EF flight, F7 and guest before F9',()=>{
 const s=sourceInitialState(r),w=worldRegion(r,s);
 for(const id of [2,3]){
  const prop=w.collision[w.cells[256*(id===2?69:66)+88]*2+1];
  assert.equal(prop,128+id);
  for(const cid of [0,64])for(const nest of [0,1])for(const cure of [0,32]){
   const c=stateCpu(r),m=c.m,at=record(0x58890,id);
   m.set(s,0x6000);m[0x6025]=cid;m[0x6024]=nest;m[0x6022]=cure;
   m.set(r.subarray(at,at+64),0x7b00);c.call(0x9274);c.call(0x9319);
   assert.equal(m[108],nest?0:id===3?19:cid?18:0);
  }
  const gate=commands(16+id).find(t=>t.op===251);
  assert.equal(w.gates[gate.operand],id===2?92:94);
 }
 assert.match(flightHeader(r),/#define END_FLIGHT 528/);
 const event=commands(124),site=bahamutRoom(r);
 assert.equal(event[site.index].operand,85);
 assert.deepEqual(event.filter(t=>[246,247,238,250,249].includes(t.op)).map(t=>t.operand),[247,85,3,193,21]);
 assert.deepEqual([w.exits[21],w.exits[85]],[90,81]);
});

test('EA56 after EE 03 distinguishes the introduction and current advice',()=>{
 const c=stateCpu(r),m=c.m;
 m.set(sourceInitialState(r),0x6000);m[0x600b]=3;m[0x6020]|=14;m[0x6024]|=1;
 for(const expected of [180,181,181]){
  c.banks=[60,61,62,63];m[0x7e]=m[0xe1]=0;
  segment(c,0xea56,0xe9dd);
  const [line,...tail]=commands(m[0x6c]);
  assert.deepEqual([line.op,line.operand],[241,expected]);
  c.banks[1]=59;
  for(const {op,operand} of tail){
   if(op===255)break;
   assert.deepEqual([op,operand],[242,102]);m[0x71]=operand;c.call(0xb6e0);
  }
 }
});

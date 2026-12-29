import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {segment,sourceInitialState,stateCpu} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {originalTreasure,treasureCatalog} from '../tools/treasure-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {eurekaShops,falgabardShops,shopMasks,surfaceShopKey,urAssets} from '../tools/ur-town.mjs';

const {data}=await input(),{groups:g}=makeMapAssets(data,{verify:false});
const record=id=>0x50010+data.readUInt16LE(0x58410+2*id);
const commands=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
function load(c,room){
 const k=256+room,m=c.m;
 m[0x78]=3;m[0x48]=room;
 m.set(g.properties[k],0x780);m.set(g.layout[g.selection[k][0]],0x7400);
 c.banks=[58,59,62,63];c.call(0x918a);
 c.banks=[58,59,62,63];c.call(0xb2fd);
}
function select(c,address){
 c.m.set(data.subarray(address,address+64),0x7b00);
 c.banks=[60,61,62,63];c.call(0x9319);
 return c.m[0x6c];
}

test('Eureka floor 21 needs all three switches before D219 replaces the speaker with the vendor',()=>{
 for(let mask=0;mask<8;mask++){
  const c=stateCpu(data),m=c.m;
  m.set(sourceInitialState(data,0),0x6000);
  m[0x6026]=(m[0x6026]&248)|mask;
  load(c,240);
  const id=m[0x720+(m[0x500+m[0x7400+5*32+14]]&15)];
  assert.equal(id,21);
  const at=0x50010+data.readUInt16LE(0x58890+2*id);
  // Re-entering does not reverse the two persistent bits.
  for(let visit=0;visit<2;visit++){
   const event=select(c,at);
   assert.equal(event,mask===7?12:0);
   if(event){
    c.call(0xc72c);
    for(let n=0;m[0x6c];n++){
     assert.ok(n<3);
     m[0x76]=m[0xab]=0;c.call(0xd219);
    }
   }
   assert.equal(m[0x60a6]&2,mask===7?0:2);
   assert.equal(m[0x60bf]&4,mask===7?4:0);
   load(c,241);
   assert.deepEqual(Array.from({length:8},(_,i)=>m[0x7010+16*i]),
    [248,249,mask===7?250:0,mask===7?0:49,183,183,193,192]);
   const slot=mask===7?0x7030:0x7040;
   assert.deepEqual([m[slot+2],m[slot+3]],[10,5]);
   load(c,240);
  }
 }
});

test('Eureka has paired recovery pots, a hint and a reversible map-local secret passage',()=>{
 const c=stateCpu(data),m=c.m;
 m.set(sourceInitialState(data,0),0x6000);load(c,241);
 assert.deepEqual([192,193,49,183].map(id=>select(c,record(id))),[148,149,1,113]);
 assert.equal(768+data[record(49)+2],829);
 const tiles=m.subarray(0x7400,0x7800),wall=4*32+13;
 const sample=()=>[tiles[wall],tiles[wall+32]];
 assert.deepEqual(sample(),[91,92]);
 c.banks=[58,59,62,63];
 for(const {op} of commands(113))if(op===214||op===215){
  c.a=op===214?91:92;segment(c,0xb8a6,tiles.includes(c.a)?0xb8c9:0xb8c3);
 }
 assert.deepEqual(sample(),[93,94]);
 load(c,241);assert.deepEqual(sample(),[91,92]);
});

test('Eureka four chests share inventory stacks without sharing 91F7 switches',()=>{
 const {offsets,cells,ids,items}=treasureCatalog(data);
 const positions=cells.slice(offsets[497],offsets[498]);
 assert.deepEqual(positions,[3*32+6,3*32+12,7*32+6,7*32+12]);
 let state=sourceInitialState(data,0);
 for(const [i,at] of positions.entries()){
  const x=at&31,y=at>>5,id=ids[offsets[497]+i];
  const chest=originalTreasure(data,state,3,241,x,y,g);
  assert.deepEqual([chest.text,chest.item,chest.tile,chest.battle],[345,items[256+id],125,null]);
  assert.equal(state[96+(id>>3)]^chest.state[96+(id>>3)],1<<(id&7));
  state=chest.state;
  assert.equal(originalTreasure(data,state,3,241,x,y,g),null);
 }
});

test('Eureka packed merchant keys preserve B220 terminators, full prices and all 22 job masks',()=>{
 const {shops,beds}=urAssets(data,eurekaShops);
 assert.deepEqual(beds,[]);
 assert.deepEqual(shops.map(s=>[s.map,s.id,s.type,s.list.length]),[[219,248,9,5],[219,249,10,6],[219,250,10,3]]);
 assert.deepEqual([...eurekaShops,...falgabardShops].map(map=>surfaceShopKey(map-256)),[219,220,221,222,223]);
 const masks=shopMasks(data,shops);
 for(const [i,s] of shops.entries()){
  const c=stateCpu(data),m=c.m,p=record(s.id);
  m.set(data.subarray(p,p+9),0x7b00);c.call(0xb220);
  // Other merchants' bytes follow the terminator in this compact table.
  assert.deepEqual([...m.subarray(0x7b80,0x7b81+s.list.length)],[...s.list,0]);
  c.banks=[52,53,62,63];
  for(const [j,item] of s.list.entries()){
   assert.equal(m[0x7ba8+j]+256*m[0x7bb0+j]+65536*m[0x7bb8+j],data.readUInt16LE(0x21e10+2*item));
   for(let job=0;job<22;job++){
    m[0x6100]=job;c.a=item;c.x=0;c.call(0x8009);
    assert.equal(!!(masks[i*24+j*3+(job>>3)]&(1<<(job&7))),!c.a);
   }
  }
 }
});

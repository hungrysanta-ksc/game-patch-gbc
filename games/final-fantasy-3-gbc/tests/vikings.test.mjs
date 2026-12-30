import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {urAssets,tozusFacilities} from '../tools/ur-town.mjs';
import {clinic,lodge,purchaseItems,sellBook} from '../tools/vikings-audit.mjs';
import {springParty} from '../tools/tozus-audit.mjs';
import {worldDoors} from '../tools/story-field-source.mjs';
import {centerPage} from '../tools/encounter-screen-assets.mjs';

const {data:r}=await input();
function script(table,id){
 const start=0x50010+r.readUInt16LE(table+2*id);
 return r.subarray(start,start+64);
}

test('Tozus merchants and source inn cost, including KO and Stone',()=>{
 const {shops,beds}=urAssets(r,tozusFacilities);
 assert.deepEqual(shops.map(s=>[s.map,s.type,...s.list]),[
  [46,9,166,174,175],[47,10,249,250,251,242,243,244,245],[50,9,164]]);
 assert.equal(beds.length,4);
 const c=stateCpu(r),m=c.m;
 m.set(script(0x58210,225),0x7b00);
 assert.equal(m[0x7b01],175);
 for(let i=0;i<256;i++){
  let cost=0;
  for(let j=0;j<4;j++){
   const status=8|(((i>>(j*2))&3)<<6);
   m[0x6102+j*64]=status;
   if(status===8)cost+=20;
  }
  c.call(0x8e27);
  assert.equal(m[97]+256*m[98]+65536*m[99],cost);
 }
});

test('Switch 22 selects distinct conversation and item scripts at the clinic',()=>{
 const c=stateCpu(r),m=c.m;
 for(const healed of [0,1]){
  m[0x6022]=64*healed;
  m.set(script(0x58210,86),0x7b00);c.call(0x92f3);
  assert.equal(m[0x6c],healed?126:1);
  m.set(script(0x58810,23),0x7b00);assert.equal(m[0x7b00],86);
  c.call(0x92ee);assert.equal(m[0x6c],healed?14:182);
 }
});

test('Source stairs to the clinic, vault and both tunnel rooms',()=>{
 const doors=worldDoors(r,true);
 for(const row of [[43,8,8,44],[44,26,30,45],[45,29,4,123],[123,1,4,183]])
  assert.ok(doors.some(d=>d.join()===[0,...row].join()));
});

test('Strike centers retain all bytes and profile indices across 512',()=>{
 const bytes=Buffer.from(Array.from({length:524*32},(_,i)=>((i>>5)%107+i%32)&255));
 const [idx,rows]=[...centerPage(bytes).matchAll(/\{([\d,]+)\}/g)].map(m=>Buffer.from(m[1].split(',').map(Number)));
 assert.equal(rows.length,107*32);
 assert.deepEqual(Buffer.concat(Array.from(idx,k=>rows.subarray(k*32,k*32+32))),bytes);
});

test('88h Arc needs the copse, not just event 175, and remains in Mini',()=>{
 const s=Buffer.alloc(1024);s.writeUIntLE(1549,28,3);
 for(let i=0;i<4;i++){
  s[258+i*64]=8;
  s.writeUInt16LE(95,270+i*64);
  s.writeUInt16LE(i===1?0:95,268+i*64);
 }
 s[322]|=128;
 const first=lodge(r,s);
 assert.equal(first.fee,60);
 assert.equal(first.state[322],0x88);
 assert.equal(first.state.readUInt16LE(332),0);
 const alive=springParty(r,s,148);
 assert.equal(alive[322],8);
 assert.equal(alive.readUInt16LE(332),1);
 const restored=springParty(r,alive,149);
 assert.equal(restored.readUInt16LE(332),95);
 const second=lodge(r,restored);
 assert.equal(second.fee,80);
 assert.equal(second.state[322],8);
 assert.equal(s[322],0x88);
});

test('E7 consumes one antidote and F2 prevents a second treatment',()=>{
 for(const n of [1,2,99]){
  const p=Buffer.alloc(1024);p[197]=175;p[229]=n;
  const first=clinic(r,p),next=clinic(r,first.state);
  const want=Buffer.from(p);
  want[229]--;if(n===1)want[197]=0;
  want[34]|=64;
  assert.deepEqual(first.state,want);
  assert.deepEqual(first.lines,[137,138]);
  assert.deepEqual(first.walls,[214,215,214,215]);
  assert.deepEqual([next.dialogue,next.use],[126,14]);
  assert.deepEqual(next.state,want);
  assert.deepEqual(next.walls,[]);
 }
});

test('B248 sale frees the slot and only a B281 bundle receives the ten-unit discount',()=>{
 const s=Buffer.alloc(1024);s.writeUIntLE(1469,28,3);s[192]=244;s[224]=1;
 const sale=sellBook(r,s);
 assert.equal(sale.credit,350);
 const pack=purchaseItems(r,sale.state,166,10);
 assert.equal(pack.bill,1202);
 assert.equal(pack.state.readUIntLE(28,3),617);
 assert.equal(pack.state[192],166);
 assert.equal(pack.state[224],10);
 assert.equal(purchaseItems(r,s,166,4).bill,600);
 assert.equal(s[192],244);
 assert.throws(()=>sellBook(r,sale.state),/Blind/);
 assert.throws(()=>purchaseItems(r,pack.state,166,10),/funds/);
});

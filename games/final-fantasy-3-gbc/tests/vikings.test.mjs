import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {urAssets,tozusFacilities} from '../tools/ur-town.mjs';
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

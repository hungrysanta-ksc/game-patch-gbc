import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {stateCpu,segment,sourceInitialState,sourceSeal,sourceValid} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {placement} from '../tools/object-assets.mjs';
import {worldDoors} from '../tools/story-field-source.mjs';
import {journeyCatalog} from '../tools/encounter-catalog.mjs';

import {prepareCircleTest} from '../tools/boss-preparation.mjs';

const {data:r}=await input(),{groups:g}=makeMapAssets(r,{verify:false});
const commands=id=>decodeEvent(r,r.readUInt16LE(0x58610+2*id)).commands.map(t=>[t.op,...(t.operand==null?[]:[t.operand])]);
function select(table,id,mini=0,won=false){
 const c=stateCpu(r),m=c.m;
 const ptr=0x50010+r.readUInt16LE(0x58010+table+2*id);
 c.banks=[60,61,62,63];m.set(r.subarray(ptr,ptr+64),0x7b00);
 for(let i=0;i<4;i++)m[0x6102+i*64]=mini&(1<<i)?8:0;
 m[0x6020]=won?192:64;
 m[0x602e]=mini===15?0:128; // stale switch, rebuilt by the step handler
 segment(c,0x9274,0x929b);
 assert.equal(m[0x602e]&128,mini===15?128:0);
 c.call(0x9319);
 return m[0x6c];
}

test('Original candle and reverse passage both toggle the two wall cells in room 59',()=>{
 const room=315,tiles=g.layout[g.selection[room][0]],npcs=placement(r,g.properties[room][4]).data;
 assert.deepEqual([...npcs.slice(16,19)],[126,8,3]);
 assert.deepEqual([...npcs.slice(20,23)],[183,13,2]);
 assert.deepEqual([tiles[2*32+12],tiles[3*32+12]],[91,92]);
 const wall=[[214],[215],[214],[215]];
 assert.equal(select(0x400,126),196);
 assert.deepEqual(commands(196),[[208],[208],[226],[226],...wall,[242,64],[255]]);
 assert.equal(select(0x400,183),113);
 assert.deepEqual(commands(113),[[208],[208],[248,131],...wall,[255]]);
});

test('9274 and 9319 require four Mini actors and disable both triggers after F2 07',()=>{
 for(let mask=0;mask<16;mask++){
  assert.equal(select(0x880,50,mask),mask===15?80:73);
  assert.equal(select(0x880,50,mask,true),0);
  assert.equal(select(0x880,56,mask),86);
  assert.equal(select(0x880,56,mask,true),0);
 }
 assert.deepEqual(commands(73),[[241,102],[255]]);
 assert.deepEqual(commands(80),[[194],[250,100],[255]]);
});

test('E2AF parents and circle encounters keep original terrain and weighted monster slots',()=>{
 const rooms=[57,58,100,101,103];
 assert.deepEqual(worldDoors(r,true).filter(([w,m])=>w===3&&rooms.includes(m)),[
  [3,57,14,14,58],[3,58,8,19,59],[3,100,0,5,101],[3,101,1,5,103],[3,103,6,23,61]]);
 const c=journeyCatalog(r,true,3,true);
 const floors=[100,101,103];
 assert.deepEqual(c.maps.filter(m=>m.world===3&&floors.includes(m.map)).map(m=>[m.map,m.group,m.background]),
  [[100,119,40],[101,120,40],[103,121,40]]);
 assert.deepEqual([119,120,121].map(id=>c.groups.find(row=>row.page===256&&row.id===id).slots),[
  [295,295,295,295,294,294,294,294],[294,294,295,295,292,292,292,292],[292,294,295,295,294,294,293,293]]);
});

test('Doga test copy funds just three job changes, leaving all other slots intact',()=>{
 const raw=sourceInitialState(r),position=[3,0,120,184];
 raw[11]=7;raw[20]=25;raw[27]=70;raw[32]=64;
 for(let i=0;i<4;i++)raw[256+64*i]=11;
 const state=sourceSeal(r,raw,position),battery=Buffer.alloc(32768,0xad);
 state.copy(battery);
 const original=Buffer.from(battery),next=prepareCircleTest(r,{state,battery,position,slot:1});
 assert.deepEqual(original,battery);
 assert.deepEqual(original.subarray(0,1024),state);
 assert.equal(next.state[27],88);
 assert.ok(sourceValid(r,next.state,1));
 assert.ok(next.battery.every((v,k)=>k===26||k===27||v===original[k]));
 assert.throws(()=>prepareCircleTest(r,next),/Expected Doga/);
});

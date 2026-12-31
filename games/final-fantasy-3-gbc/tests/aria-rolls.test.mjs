import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {segment,stateCpu} from '../tools/state-source.mjs';
import {travelTables} from '../tools/world-source.mjs';
import {journeyCatalog} from '../tools/encounter-catalog.mjs';

const {data}=await input();
const travel=travelTables(data,2);
function surfaceCpu(){
 const c=stateCpu(data);
 c.banks=[46,61,62,63];c.m[0x78]=2;
 return c;
}

test('BC68 skips the flooded Enterprise and advances the probability cursor on foot',()=>{
 const cpu=surfaceCpu(),m=cpu.m;
 for(const vehicle of [0,3,4]){
  m[0x42]=vehicle;
  let encounters=0;
  for(let i=0;i<256;i++){
   m[0xf5]=i;m[0xf6]=m[0xf7]=0;
   cpu.call(0xbc68);
   assert.equal(m[0xf5],vehicle?i:(i+1)&255);
   encounters+=m[0xf7];
  }
  assert.equal(encounters,travel[vehicle][5]);
 }
});

test('BCD1 binds flooded land to the Water Cave group for all 256 formation cursors',()=>{
 const cpu=surfaceCpu(),m=cpu.m;
 const {maps,groups}=journeyCatalog(data,true,3,true);
 const group=travel[0][6];
 assert.equal(group,data[0x5dd52]); // 2E/9D42, not 9D00 + surface sector
 for(const id of [67,82])assert.equal(maps.find(r=>r.map===id&&r.world===3).group,group);
 const {slots}=groups.find(g=>g.page===256&&g.id===group);
 // Use the camera immediately before stepping away from each island gate.
 for(const [x,y] of [[170,65],[201,153],[205,148]]){
  m[0x27]=x-7;m[0x28]=y-7;
  for(let i=0;i<256;i++){
   // BCD1 starts immediately after a successful check. Inspect the
   // original selector before BD4D consumes the formation cursor.
   m[0xf7]=i;m[0x6a]=255;
   segment(cpu,0xbcd1,0xbd4d);
   assert.equal(cpu.a,group);
   cpu.call(0xbd4d);
   const next=(i+1)&255,slot=data[0x7bd88+(data[0x7fe10+next]&63)];
   assert.equal(m[0xf7],next);
   assert.equal(m[0x6a]+256,slots[slot]);
  }
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {medusaRoom,pairedCatalog} from '../tools/encounter-catalog.mjs';
import {owenSteps,worldDoors} from '../tools/story-field-source.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {vehiclePose} from '../tools/world-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';

const {data:r}=await input();
const script=id=>decodeEvent(r,r.readUInt16LE(0x58610+2*id)).commands;
test('9319 checks the scroll grant, Medusa and Desch independently',()=>{
 const cpu=stateCpu(r);cpu.banks=[60,61,62,63];
 function select(n){
  const at=0x50010+r.readUInt16LE(0x58210+n*2);
  cpu.m.set(r.subarray(at,at+64),0x7b00);cpu.call(0x9319);
  return cpu.m[0x6c];
 }
 for(let mask=0;mask<4;mask++){
  cpu.m[0x6023]=mask<<2;
  assert.equal(select(133),mask&1?2:133);
  assert.equal(select(145),mask&2?7:135);
  assert.equal(select(144),134);
 }
 const has=(id,op,v)=>script(id).some(q=>q.op===op&&q.operand===v);
 assert.ok(has(133,246,246)&&has(133,242,26));
 assert.ok(has(134,247,80)&&has(134,245,144)&&has(134,242,47));
 assert.ok(has(135,238,0)&&has(135,249,29)&&has(135,242,27)&&has(135,243,2));
 assert.equal(medusaRoom(r).monster,207);
});
test('Owen doors, floor triggers and random encounters use source indices',()=>{
 const rows=worldDoors(r,true).filter(([w,m])=>!w&&(m===67||m>=125&&m<134));
 assert.deepEqual(rows.map(([,m,,,d])=>[m,d]),[67,125,126,127,128,129,130,131,132,133].map(i=>[i,i+1]));
 assert.deepEqual(owenSteps(r),[[125,17,17,28,53],[128,6,4,30,55],[129,13,4,29,54]]);
 const {maps,groups}=pairedCatalog(r);
 assert.deepEqual(maps.filter(m=>!m.world&&m.map>=124&&m.map<=134).map(m=>m.group),[22,22,23,23,24,25,26,27,28,29,29]);
 assert.deepEqual(groups.find(g=>!g.page&&g.id===63).slots,[63,64,65,66,63,64,65,66]);
});

test('C4BC ship collision and D54C whirlpool share switch 2',()=>{
 for(const [x,y,f,blocked] of [[67,32,4,1],[68,32,4,0],[67,31,4,0],[67,32,0,0]]){
  const c=stateCpu(r),m=c.m;c.banks=[60,61,62,63];
  m[0x6020]=f;m[0x42]=3;m[0x43]=1;m[0x82]=x;m[0x83]=y;
  c.call(0xc4bc);
  assert.equal(m[0x44],blocked);
  m[38]=0;m[0x27]=60;m[0x28]=25;c.call(0xd54c);
  assert.equal(m[38],f?16:0);
 }
 for(let i=0;i<4;i++){
  const parts=vehiclePose(r,16,1,i);
  assert.deepEqual(parts.map(p=>p[2]),[0,1,2,3].map(n=>4*i+n));
 }
});

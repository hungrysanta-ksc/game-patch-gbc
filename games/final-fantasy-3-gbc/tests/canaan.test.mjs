import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {sourceInitialState,stateCpu} from '../tools/state-source.mjs';
import {worldRegion} from '../tools/world-source.mjs';
import {canaanSteps} from '../tools/story-field-source.mjs';
import {canaanEvent} from '../tools/canaan-audit.mjs';

const {data}=await input();
function atForge(){
 const s=sourceInitialState(data);
 s[0]=1;s[1]=92;s[2]=59;s[3]=0;s[11]=2;
 s[32]|=1;s[34]=(s[34]&~16)|12;s[37]&=~64;
 return s;
}

test('92F3 reads the smith dialogue suffix and changes only switch 14 once',()=>{
 const state=atForge(),out=canaanEvent(data,state,'smith');
 assert.equal(out.event,119);
 assert.deepEqual(out.lines,[565,566]);
 assert.deepEqual(out.calls,['2-50','4-126','2-23','4-126']);
 state[34]|=16;
 assert.deepEqual(out.state,state);
 const again=canaanEvent(data,out.state,'smith');
 assert.equal(again.event,3);assert.deepEqual(again.lines,[567]);
 assert.deepEqual(again.calls,[]);assert.deepEqual(again.state,out.state);
});

test('C603 blocks one coordinate, separate from the two C911 trigger tiles',()=>{
 const s=atForge(),region=worldRegion(data,s);
 const property=(x,y)=>region.collision[region.cells[y*256+x]*2+1];
 assert.equal(property(82,54),129);assert.equal(property(82,55),129);
 assert.equal(property(86,66),20);
 const c=stateCpu(data),m=c.m;
 for(const world of [0,3])for(const present of [0,1])
  for(const [x,y] of [[81,54],[82,54],[82,55],[81,55]]){
   m[0x78]=world;m[0x6020]=present;m[0x82]=x;m[0x83]=y;c.call(0xc603);
   assert.equal(!!(c.p&1),!world&&!!present&&x===81&&y===54);
  }
});

test('9274 replaces stale switches before 9319 tests the upgrade and aircraft',()=>{
 for(const upgraded of [false,true])for(let v=0;v<8;v++){
  const s=atForge();if(upgraded)s[34]|=16;
  s[47]=0x3c; // all four aircraft bits left over from a previous contact
  const out=canaanEvent(data,s,'rock',v),hit=upgraded&&v===5;
  assert.equal(out.event,hit?17:0);
  assert.equal(out.vehicle,hit?0:v);
  assert.equal(out.state[47]&60,[0,0,0,0,8,4,16,32][v]);
  assert.deepEqual(out.calls,hit?['7-16','2-30']:[]);
  assert.equal(out.state[32]&1,hit?0:1);
  assert.deepEqual([...out.state.subarray(0,4)],hit?[1,80,80,0]:[1,92,59,0]);
  if(hit){
   assert.equal(out.state[47]&64,0);
   const foot=canaanEvent(data,out.state,'rock',out.vehicle);
   assert.equal(foot.event,0);assert.deepEqual(foot.calls,[]);
   assert.equal(foot.state[47]&60,0);
   // 9319 alone never checks the boulder bit. 9ACC removed the actual
   // vehicle and 9274 clears FA at the second contact.
   assert.equal(canaanEvent(data,out.state,'rock',5).event,17);
  }
 }
});

test('918A resolves Canaan at the north step and 2E suppresses repeat departure',()=>{
 assert.deepEqual(canaanSteps(data),[[31,16,28,27,52]]);
 const s=atForge(),out=canaanEvent(data,s,'leave');
 assert.equal(out.event,52);assert.deepEqual(out.lines,[16]);
 assert.deepEqual(out.calls,['2-43','4-126']);
 s[11]=0;s[37]|=64;
 assert.deepEqual(out.state,s);
 const again=canaanEvent(data,out.state,'leave');
 assert.equal(again.event,0);assert.deepEqual(again.lines,[]);
 assert.deepEqual(again.calls,[]);assert.deepEqual(again.state,out.state);
});

test('Djinn victory keeps an unused lightning item exactly when its cast did not play',async()=>{
 const {auditDjinnItems}=await import('../tools/ur-town.mjs');
 const bag=(wind,lightning)=>{
  const b=Buffer.alloc(1024);b.set([178,179],192);b.set([wind,lightning],224);return b;
 };
 const used=bag(0,0),kept=bag(0,1),initial=bag(2,1);
 const wind={op:7,arg:28},bolt={op:7,arg:67};
 const early=[wind,{op:7,arg:65},wind],all=[wind,bolt,wind];
 assert.deepEqual(auditDjinnItems(data,initial,used,used,all),[2,1]);
 assert.deepEqual(auditDjinnItems(data,initial,kept,kept,early),[2,0]);
 assert.throws(()=>auditDjinnItems(data,initial,used,used,early),/balance/);
 assert.throws(()=>auditDjinnItems(data,initial,used,kept,all),/balance/);
 assert.throws(()=>auditDjinnItems(data,initial,kept,kept,all),/balance/);
 assert.throws(()=>auditDjinnItems(data,initial,kept,kept,[wind]),/cast count/);
});

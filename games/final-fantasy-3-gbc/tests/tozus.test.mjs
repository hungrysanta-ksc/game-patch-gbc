import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {miniEntry,springParty} from '../tools/tozus-audit.mjs';
import {miniSteps} from '../tools/story-field-source.mjs';
import {sourceFieldCast,fieldJobAssets} from '../tools/field-jobs-source.mjs';
import {fightSeed,sourceFight} from '../tools/battle-fight-source.mjs';

import {Q,commandCastCases,sourceCommandCast} from '../tools/battle-command-cast-source.mjs';
import {C} from '../tools/battle-status-cast-source.mjs';

const {data:r}=await input();

test('9274 + 9319: Tozus tests the whole party and the vehicle switches',()=>{
 const c=stateCpu(r),m=c.m,ptr=0x50010+r.readUInt16LE(0x58890+4*2);
 m.set(r.subarray(ptr,ptr+64),0x7b00);
 for(let bits=15;bits>=0;bits--)for(let extra of [0,32,64,128])for(let v=0;v<8;v++){
  m[0x42]=v;
  for(let j=0;j<4;j++)m[0x6102+j*64]=(bits&(1<<j)?8:0)|extra;
  c.call(0x9274);c.call(0x9319);
  assert.equal(m[0x602e]&128,bits===15?128:0);
  assert.equal(m[0x6c],bits===15&&[0,2,3,5].includes(v)?20:0);
 }
 const event=decodeEvent(r,r.readUInt16LE(0x58610+20*2));
 assert.deepEqual(event.commands.map(t=>t.op),[0xfb,255]);
 assert.equal(event.commands[0].operand,5);
 assert.equal(r[0x810+29],185);
 assert.deepEqual(miniSteps(r),[[43,29,4,82,204]]);
});

test('99EB Mini toggles a single target or every slot, without deleting other ailments',()=>{
 const party=Buffer.alloc(1024),statuses=[128,64,32,8];
 party[306]=4;
 statuses.forEach((v,i)=>party[258+i*64]=v);
 for(let target=0;target<=4;target++){
  const out=sourceFieldCast(r,party,0,247,target,0,0).state;
  const want=Buffer.from(party);want[306]--;
  for(let i=0;i<4;i++)if(target===4||i===target)want[258+64*i]^=8;
  assert.deepEqual(out,want);
 }
 const {masks}=fieldJobAssets(r);
 assert.equal(masks[(247-48)*3]&24,8);
});

test('A05D/A06F: attacker and defender Mini effects stack per hit',()=>{
 const hit=(a,b)=>{
  const s=fightSeed();
  s[1]=a;s[65]=b;s[23]=1;s[24]=100;s[25]=60;s[40]=100;
  s[97]=s[98]=0;s[99]=20;
  const out=sourceFight(r,s).state;
  return [out.readUInt16LE(169),out[136]];
 };
 assert.deepEqual([hit(0,0),hit(0,8),hit(8,0),hit(8,8)],[[81,2],[222,2],[2,0],[5,0]]);
});

test('B1D9 / B90D: Mini does not weaken a caster, but bypasses the recipient defense',()=>{
 const rows=commandCastCases(r);
 const numbers=kind=>rows.filter(x=>x.tag==='elemental-237-'+kind).map(({state,counters})=>{
  const result=sourceCommandCast(r,state,counters);
  assert.equal(result.ok,1);
  return result.state.readUInt16LE(Q.cast+C.numbers);
 });
 assert.deepEqual(numbers('normal'),[396,198]);
 assert.deepEqual(numbers('mini-caster'),numbers('normal'));
 assert.deepEqual(numbers('mini-party'),[860,430]);
});

test('Copse E8/DF revives before D4/D5. E8 E8 preserves Mini',()=>{
 const p=Buffer.alloc(1024);
 p[450]=128;p[258]=12;
 p.writeUInt16LE(96,462);p[497]=7;p[499]=2;
 const revived=springParty(r,p,148);
 assert.equal(revived[450],0);
 assert.equal(revived.readUInt16LE(460),1);
 const rested=springParty(r,revived,149);
 assert.equal(rested.readUInt16LE(460),96);
 assert.equal(rested[496],7);assert.equal(rested[498],2);
 const cleansed=springParty(r,rested,173);
 assert.equal(cleansed[258],8);
 assert.equal(p[450],128);
});

test('All four compact sprites still require the original HP and equipped stats',()=>{
 const p=Buffer.alloc(1024),b=Buffer.alloc(768);
 for(let i=0;i<4;i++){
  const k=64*i;
  p[k+258]=b[k+1]=8;
  p.writeUInt16LE(325+i,k+268);b.writeUInt16LE(325+i,k+3);
  p[k+291]=b[k+25]=13;
 }
 miniEntry(p,b);
 for(const offset of [1,67,153,227]){
  const bad=Buffer.from(b);bad[offset]^=8;
  assert.throws(()=>miniEntry(p,bad),/Mini entry/);
 }
});

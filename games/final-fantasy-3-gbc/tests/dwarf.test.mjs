import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {gutscoRoom,pairedCatalog} from '../tools/encounter-catalog.mjs';
import {dwarfSteps,worldDoors} from '../tools/story-field-source.mjs';
import {pairedHands} from '../tools/encounter-screen-assets.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {bossDeath82} from '../tools/battle-boss-cells.mjs';
const {data:r}=await input();
const ops=id=>decodeEvent(r,r.readUInt16LE(0x58610+2*id)).commands.map(c=>[c.op,c.operand]);
test('9319 resolves both the lake gate and the barrier in switch order',()=>{
 const c=stateCpu(r);c.banks=[60,61,62,63];
 function select(id){
  const at=0x50010+r.readUInt16LE(0x58890+id*2);
  c.m.set(r.subarray(at,at+64),0x7b00);c.call(0x9319);
  return c.m[0x6c];
 }
 for(let mask=0;mask<8;mask++){
  c.m[0x6023]=(mask&3)<<4;c.m[0x602e]=(mask&4)<<4;
  assert.equal(select(41),mask&1?0:mask&4?67:68);
  assert.equal(select(31),mask&2?0:mask&1?57:56);
 }
 assert.deepEqual(ops(67)[0],[250,116]);
 assert.deepEqual(dwarfSteps(r).slice(0,2),[[86,11,26,31,56],[90,5,7,41,68]]);
 const doors=worldDoors(r,true).filter(([w,m])=>!w&&[116,117,118].includes(m));
 assert.deepEqual(doors.map(row=>row[4]),[118,117,118,117,119]);
 assert.deepEqual(pairedCatalog(r).maps.filter(m=>!m.world&&m.map>=116&&m.map<=119).map(m=>m.group),[30,30,31,32]);
});
test('F7 victory, pickup and altar use distinct script continuations',()=>{
 assert.equal(gutscoRoom(r).monster,208);
 // 92EE and EB16 use different pointer tables. Match the object before
 // preflighting the F5/EE sequence so a misplaced horn cannot run it.
 const record=(table,id,n)=>Array.from(r.subarray(0x50010+r.readUInt16LE(table+2*id)).subarray(0,n));
 assert.deepEqual(record(0x58210,155,2),[255,136]);
 assert.deepEqual(record(0x58210,156,2),[255,137]);
 assert.deepEqual(record(0x58810,154-0x98,3),[161,255,177]);
 assert.deepEqual(record(0x58210,225,2),[4,175]);
 assert.deepEqual(ops(177).filter(([op])=>op===248),[[248,61]]);
 const changes=id=>ops(id).filter(([op])=>[231,238,242,244,245,246,247].includes(op));
 assert.deepEqual(changes(136),[[245,155],[247,81],[244,156],[238,4]]);
 assert.deepEqual(changes(137),[[246,154],[245,156],[242,28]]);
 assert.deepEqual(changes(177),[[231,154],[245,161],[245,191],[245,90],[238,0],[242,87]]);
 for(const back of [true,false]){
  const {waits,sounds}=bossDeath82(r,back,81);
  assert.equal(waits.length,72);assert.equal(sounds.length,9);
 }
});
test('hand table retains every coordinate and rejects divergent party poses',()=>{
 const profiles=Array.from({length:706},(_,i)=>({profile:i+4,key:[0,0,0,0,0,i&1]}));
 const hands=Buffer.concat(profiles.map((_,i)=>Buffer.concat([Buffer.alloc(16,i&255),Buffer.alloc(8,i&1)])));
 const data=pairedHands(profiles,hands);
 assert.equal(data.length,11312);
 for(let i=0;i<profiles.length;i++)for(let j=0;j<24;j++)
  assert.equal(data[j<16?(i+1)*16+j:(i&1)*8+j-16],hands[i*24+j]);
 hands[64]^=1;
 assert.throws(()=>pairedHands(profiles,hands),/Shared party/);
});

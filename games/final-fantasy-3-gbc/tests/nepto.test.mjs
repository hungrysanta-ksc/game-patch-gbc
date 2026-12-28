import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {treasureCatalog} from '../tools/treasure-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {urAssets,sleepPalette} from '../tools/ur-town.mjs';
import {worldDoors,neptoSteps} from '../tools/story-field-source.mjs';
import {pairedCatalog,neptoSea,ratRoom} from '../tools/encounter-catalog.mjs';

const {data:r}=await input();
const record=(table,id)=>{
 const at=0x50010+r.readUInt16LE(table+2*id);
 return r.subarray(at,at+64);
};
test('Both Viking approaches resolve the same facilities and the source Nepto stairs',()=>{
 const doors=worldDoors(r,true).filter(d=>!d[0]);
 for(const [id,x,y,next] of [[51,28,3,54],[160,28,3,163],[52,1,27,53],[161,1,27,162],
  [97,1,4,98],[97,9,4,99],[99,30,5,100],[97,11,25,184]])
  assert.ok(doors.some(d=>d.slice(1).join()===[id,x,y,next].join()));
 const {shops,beds}=urAssets(r,[54]);
 assert.deepEqual(shops.map(s=>[s.id,s.type,...s.list]),[[227,9,166,174,175],[234,10,249,250,251,242,243,244]]);
 assert.equal(beds.length,4);
 assert.deepEqual(sleepPalette(r,54).bytes,sleepPalette(r,163).bytes);
 assert.deepEqual([...record(0x58210,224).subarray(0,2)],[2,175]);
 for(const id of [96,184])assert.deepEqual(neptoSteps(r,id),[[id,7,5,37,63]]);
 const c=pairedCatalog(r);
 assert.deepEqual(c.maps.filter(m=>!m.world&&m.map>=97&&m.map<=100).map(m=>m.map),[97,98,99,100]);
 for(let f=16;f<=21;f++)assert.ok(c.formations.includes(f));
});

test('Return entrances preserve room tiles, NPC placements and already opened chests',()=>{
 const {groups:g}=makeMapAssets(r,{verify:false});
 const {offsets,cells,ids,items}=treasureCatalog(r);
 const loot=m=>Array.from({length:offsets[m+1]-offsets[m]},(_,i)=>{
  const p=i+offsets[m];return [cells[p],ids[p],items[ids[p]]];
 });
 for(const [a,b] of [[51,160],[52,161],[53,162],[54,163],[96,184],[98,99]]){
  assert.deepEqual(g.layout[g.selection[a][0]],g.layout[g.selection[b][0]]);
  assert.equal(g.properties[a][4],g.properties[b][4]);
  assert.deepEqual(loot(a),loot(b));
 }
 assert.deepEqual(loot(98).map(t=>t[1]),[88,89,90]);
});
test('9319 distinguishes all-Mini, the collected eye and its return from boarding',()=>{
 const cpu=stateCpu(r),m=cpu.m;cpu.banks=[60,61,62,63];
 const select=(table,id)=>{
  m.set(record(table,id),0x7b00);cpu.call(0x9319);return m[0x6c];
 };
 for(let n=0;n<8;n++){
  const restored=n&1,eye=n&2,mini=n&4;
  m[0x6023]=restored;m[0x602a]=eye<<1;m[0x602e]=mini<<5;
  assert.equal(select(0x58890,37),!eye&&mini?63:eye&&!restored?203:0);
  assert.equal(select(0x58890,6),restored?0:22);
  assert.equal(select(0x58210,99),restored?2:1);
 }
});
test('F7 returns to F4 before the eye is offered, with separate bag and switch commands',()=>{
 const sea=neptoSea(r);
 assert.deepEqual([sea.formation,sea.index,sea.npc,sea.monster],[87,1,6,114]);
 const rat=ratRoom(r);
 const script=id=>decodeEvent(r,r.readUInt16LE(0x58610+2*id)).commands;
 assert.equal(rat.formation,79);
 assert.equal(script(128)[rat.index+1].offset,rat.resumeOffset);
 const items=id=>script(id).filter(c=>[231,242,244,245,246,247].includes(c.op)).map(c=>[c.op,c.operand]);
 assert.deepEqual(items(128),[[245,105],[247,79],[244,106]]);
 assert.deepEqual(items(129),[[246,155],[245,106],[242,82]]);
 assert.deepEqual(items(176),[[246,160],[231,155],[245,104],[244,204],[242,24]]);
});

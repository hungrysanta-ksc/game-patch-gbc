import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,segment,sourceInitialState} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {placement} from '../tools/object-assets.mjs';
import {worldDoors} from '../tools/story-field-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {originalTreasure} from '../tools/treasure-source.mjs';
import {scriptState} from '../tools/story-field-audit.mjs';
import {sleepPalette,townHeader} from '../tools/ur-town.mjs';
import {westPassage} from '../tools/saronia-audit.mjs';
import {saroniaHeader} from '../tools/saronia-source.mjs';
import {eventTextHeader} from '../tools/battle-victory-source.mjs';

const {data,local}=await input();
const {groups}=makeMapAssets(data,{verify:false});
const commands=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
const apply=(state,ops)=>scriptState(data,{fieldWorld:3},state,ops);
const initial=sourceInitialState(data),victory=apply(initial,commands(158));
const npc=0x58410,step=0x58890,guest=0x58870;
const start=(table,id)=>0x50010+data.readUInt16LE(table+2*id);
function select(state,table,id){
 const c=stateCpu(data),ptr=start(table,id);
 c.m.set(state,0x6000);c.m.set(data.subarray(ptr,ptr+64),0x7b00);
 c.call(0x9319);
 return c.m[0x6c];
}
const fields=[22,23,24,26,27,28,29,30,31,39];
test('E2AF preserves both wings, the throne staircase and the treasury connections',()=>{
 const doors=worldDoors(data,true).filter(([w,m])=>w===3&&fields.includes(m));
 for(const row of [[22,15,14,23],[22,10,18,27],[22,20,18,31],[23,6,1,24],
                   [23,15,30,39],[24,26,7,26],[27,20,6,28],[28,22,20,29],[29,1,2,30]])
  assert.ok(doors.some(d=>d.slice(1).join()===row.join()),'Missing door '+row);
 for(const map of fields){
  const c=stateCpu(data),m=c.m;
  m.set(victory,0x6000);m[0x4d]=groups.properties[map+256][10];m[0x6c]=159;
  segment(c,0xe8ce,0xe8fd);
  assert.deepEqual([m[0x6c],m[0x70],m[0x71]],[159,248,5]);
 }
 assert.equal(select(initial,npc,99),1);
 assert.equal(select(victory,npc,99),2);
 assert.equal(select(victory,npc,183),113);
 assert.deepEqual(commands(113).map(x=>x.op),[208,208,248,214,215,214,215,255]);
 const tiles=groups.layout[groups.selection[283][0]];
 assert.deepEqual([4,5,6].map(y=>tiles[y*32+10]),[91,91,92]);
});

test('EA3D opens twenty chests once including aliases of the same treasure room',()=>{
 let state=Buffer.from(victory);
 state.fill(255,64,128);state.fill(0,192,256);
 const rooms=[[23,24],[29,30],[39,39]],items=[];
 for(const [room,alias]of rooms){
  const layout=groups.layout[groups.selection[room+256][0]];
  for(let i=0;i<1024;i++)if(layout[i]===124){
   const x=i&31,y=i>>5,found=originalTreasure(data,state,3,room,x,y,groups);
   assert.equal(found.text,345);assert.equal(found.tile,125);assert.equal(found.battle,null);
   state=found.state;items.push(found.item);
   assert.equal(originalTreasure(data,state,3,alias,x,y,groups),null);
  }
 }
 assert.deepEqual(items,[16,22,138,167,138,33,18,167,85,138,104,138,169,169,138,107,68,108,130,124]);
});

test('9319 selects engineers once, B983 grants the ship without rewriting its position',()=>{
 const actors=placement(data,groups.properties[287][4]).data;
 assert.deepEqual([...actors.subarray(0,32)].filter((v,i)=>!(i%4)),[217,217,217,217,108,108,108,108]);
 assert.equal(victory[160+(217>>3)]&(1<<(217&7)),0);
 assert.ok(victory[160+(108>>3)]&(1<<(108&7)));
 const id=select(victory,npc,108),ops=commands(id);
 assert.equal(id,159);
 assert.deepEqual(ops.filter(x=>x.op>=240&&x.op<252).map(x=>[x.op,x.operand]),
  [[240,0],[241,158],[248,50],[248,126],[240,1],[248,23],[248,126],[242,6]]);
 assert.deepEqual([...data.subarray(start(npc,108)+5,start(npc,108)+8)],[142,143,144]);
 const before=Buffer.from(victory);before.set([1,169,184,3]);
 assert.deepEqual(apply(before,ops.slice(0,-2)),before);
 const after=apply(before,ops);
 const expected=Buffer.from(before);expected[32]|=64;
 assert.deepEqual(after,expected);
 assert.equal(select(after,npc,108),3);
 assert.deepEqual(commands(3).map(x=>[x.op,x.operand]),[[240,2],[255,undefined]]);
 assert.deepEqual(apply(after,commands(3)),after);
});

test('918A at the mansion, D3AF and B6A6 preserve the palette, guest and one-shot trigger',()=>{
 const c=stateCpu(data),m=c.m;
 c.banks=[58,59,62,63];m.set(groups.properties[313],0x780);m[0x78]=3;
 m.set(groups.layout[groups.selection[313][0]],0x7400);c.call(0x918a);
 const tile=m[0x7400+5*32+10],trigger=m[0x720+(m[0x500+tile]&15)];
 assert.equal(trigger,55);
 const state=apply(victory,commands(159)),id=select(state,step,trigger);
 assert.equal(id,84);
 const ops=commands(id);
 assert.deepEqual(ops.filter(x=>x.op===210||x.op===211).map(x=>x.op),[210,211,210,211]);
 assert.deepEqual(ops.filter(x=>x.op===241).map(x=>x.operand),[55,56,57,58,226]);
 assert.deepEqual(ops.filter(x=>x.op===248).map(x=>x.operand),[61,126,44,126]);
 const {cuts,bytes}=sleepPalette(data,313),source=saroniaHeader(data);
 assert.deepEqual(cuts,[8,16]);
 assert.deepEqual(source.match(/mansion_palette\[\]=\{(.*)\}/)[1].split(',').map(Number),[...bytes]);
 c.banks=[58,59,62,63];m.set(state,0x6000);m[0x71]=ops.find(x=>x.op===238).operand;segment(c,0xb6a6,0xba5d);
 const joined=apply(Buffer.from(m.subarray(0x6000,0x6400)),ops);
 assert.equal(joined[11],7);assert.ok(joined[41]&1);
 assert.equal(select(joined,step,trigger),0);
 assert.equal(select(joined,guest,6),238);
 assert.equal(select(apply(joined,commands(238)),guest,6),239);
});

test('Each local castle conversation, direct engineer line and guest text resolves once',async()=>{
 const header=await eventTextHeader(local.text,true,data,true);
 const ids=[...header.matchAll(/\{(\d+),\d+,\d+\}/g)].map(x=>Number(x[1]));
 for(const id of [158,863,890,896,903,904,905,906,907,908,909,910,911,912,914,999,
                 55,56,57,58,226,213,214])assert.equal(ids.filter(x=>x===id).length,1,'Text '+id);
});

test('D219 sends 3B and 4A to AB71 and advances each jump for 48 draws',()=>{
 const jumps=commands(84).filter(c=>c.op===0x3b||c.op===0x4a);
 assert.deepEqual(jumps.map(c=>c.op),[0x3b,0x4a]);
 const actors=placement(data,groups.properties[313][4]).data;
 const table=townHeader(data).match(/jump\[\]=\{(.*)\}/)[1].split(',').map(Number);
 for(const {op,offset}of jumps){
  const c=stateCpu(data),m=c.m,slot=op>>4,address=0x7000+16*slot;
  const dx=slot===3?1:-1,x=actors[slot*4+1]+(slot===3?3:-3),y=actors[slot*4+2];
  m[address+4]=x;m[address+5]=y;
  const pc=offset-0x50010;
  m[0x72]=pc&255;m[0x73]=pc>>8;m[0x6c]=84;
  c.banks=[58,59,62,63];
  segment(c,0xd219,0xab71);
  assert.deepEqual([c.x,c.a],[slot*16,slot===3?0:1]);
  segment(c,0xab71,0xab8b);
  // Compare state at each ABB1 presentation boundary without clocking
  // the NMI or PPU. AB91 commits the final map coordinate.
  for(let i=0;i<48;i++){
   c.call(0xabbf);
   const pos=x*16+dx*(i+1);
   assert.deepEqual([...m.subarray(address+4,address+8)],
     [pos>>4,y-1,pos&15,15^table[i<24?i:47-i]]);
  }
  segment(c,0xab91,0xabb0);
  assert.deepEqual([m[address+2],...m.subarray(address+4,address+8)],[x+3*dx,x+3*dx,y,0,0]);
 }
});

test('Both 183 switches reopen the same wall after reloading the west wing',()=>{
 const room=283,tiles=groups.selection[room][0],layout=groups.layout[tiles];
 const objects=placement(data,groups.properties[room][4]).data,positions=[];
 for(let i=0;i<objects.length&&objects[i];i+=4)
  if(objects[i]===183)positions.push([...objects.subarray(i+1,i+3)]);
 assert.deepEqual(positions,[[8,2],[11,5]]);
 const changed=Buffer.from(layout);
 for(const {op} of commands(select(victory,npc,183))){
  if(op!==214&&op!==215)continue;
  const at=changed.indexOf(op===214?91:92);
  if(at>=0)changed[at]+=2;
 }
 for(const label of ['secret','secret-back']){
  const view={...groups};
  westPassage(view,room,{label});
  assert.deepEqual(view.layout[tiles],changed);
  assert.equal(view.layout[tiles][6*32+10],94);
  assert.equal(layout[6*32+10],92);
 }
 const untouched={...groups};
 westPassage(untouched,room,{label:'west'});
 assert.equal(untouched.layout[tiles],layout);
});

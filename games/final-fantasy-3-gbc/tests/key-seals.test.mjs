import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,sourceInitialState,sourceSeal,sourceValid,segment} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {scriptState} from '../tools/story-field-audit.mjs';

const {data}=await input();
const {groups:g}=makeMapAssets(data,{verify:false});
const pointer=id=>data.readUInt16LE(0x58610+2*id);
const commands=id=>decodeEvent(data,pointer(id)).commands;
const pc=m=>m[0x72]+256*m[0x73];
const seals=[
 {maps:[187,156],actor:4,slot:0,key:163,event:105,x:15,y:3,flashes:10},
 {maps:[74,75],actor:152,slot:16,key:157,event:183,x:14,y:12,flashes:9}
];
function party(earth){
 const s=sourceInitialState(data);
 s[8]=3;s[33]=7;
 // Doga and Une's actual rewards in the final two slots.
 s.fill(1,192,222);s.fill(1,224,254);
 return scriptState(data,{fieldWorld:3},s,[...commands(253),...commands(252),...(earth?commands(93):[])]);
}
function room(map,s){
 const c=stateCpu(data),m=c.m;
 m[0x78]=3;m[0x48]=map;m.set(s,0x6000);
 m.set(g.properties[256+map],0x780);
 m.set(g.layout[g.selection[256+map][0]],0x7400);
 for(const addr of [0x918a,0xb2fd]){c.banks=[58,59,62,63];c.call(addr);}
 return c;
}
function present(gate,map,s,item){
 const c=room(map,s),m=c.m;
 m[0x29]=(gate.x-7)&63;m[0x2a]=(gate.y-6)&63;m[0x33]=8;
 segment(c,0xeaa6,0xead9);
 assert.deepEqual([m[0x84],m[0x85],m[0xa0],c.x],[gate.x,gate.y,gate.actor,gate.slot]);
 // Resume on return from the item menu. EAEC checks the range, EB16 the
 // object in the 2C/8830 record, and 92EE resolves the switch branch.
 c.a=item;c.call(0xeaec);
 return c;
}
test('The tower seal accepts 163 independently of Earth, Eureka requires 157 plus switch 11',()=>{
 for(const earth of [false,true])for(const gate of seals)for(const map of gate.maps){
  const s=party(earth);
  assert.deepEqual([...s.subarray(222,224)],[163,157]);
  const event=earth||gate.actor===4?gate.event:103;
  for(let item=151;item<=176;item++){
   const {m}=present(gate,map,s,item);
   assert.equal(m[0x6c],+(item===gate.key));
   if(item===gate.key)assert.equal(pc(m),pointer(event));
   assert.deepEqual(Buffer.from(m.subarray(0x60a0,0x6100)),s.subarray(160,256));
  }
  // Defeating the two bosses is not an additional conditional in the seal record.
  s[38]&=63;
  assert.equal(pc(present(gate,map,s,gate.key).m),pointer(event));
 }
});

function execute(c,gate){
 const m=c.m,effects=[],removal=[];
 for(let tick=0;m[0x6c];tick++){
  assert.ok(tick<30);
  const op=m[0x17]?m[0x70]:data[0x50010+pc(m)];
  if(op===0xd1||op===0xe2){
   // Execute D219 including repeat handling and sound, stopping at the
   // presentation wait. The host CPU model has no PPU or VBlank source.
   const sp=c.s;segment(c,0xd219,0xb913);c.s=sp;
   effects.push([op,m[0x7f49]]);
  }else{
   c.call(0xd219);
   if(op===0xf5||op===9||op===25)removal.push([m[0x7000+gate.slot],m[0x60a0+(gate.actor>>3)]&(1<<(gate.actor&7))]);
  }
 }
 return {effects,removal};
}
test('Denial repeats D1 three times and keeps the key and seal available for a retry',()=>{
 const s=party(false),gate=seals[1];
 const c=present(gate,74,s,157);
 assert.deepEqual(execute(c,gate),{effects:Array(3).fill([0xd1,217]),removal:[]});
 assert.deepEqual(commands(103).filter(a=>a.op===0xf1).map(a=>a.operand),[235]);
 assert.equal(c.m[0x7010],152);
 assert.deepEqual(Buffer.from(c.m.subarray(0x60a0,0x6100)),s.subarray(160,256));
});
test('E7 takes one key, a live slot and its persistent bit clear in source order across both map aliases',()=>{
 for(const gate of seals)for(const map of gate.maps)for(const amount of [1,2]){
  const s=party(true),index=s.subarray(192,224).indexOf(gate.key);
  s[224+index]=amount;
  const c=present(gate,map,s,gate.key),m=c.m;
  const {effects,removal}=execute(c,gate);
  assert.deepEqual(effects,Array.from({length:gate.flashes},(_,i)=>[0xe2,i<(gate.actor===4?8:6)?0:220]));
  assert.deepEqual(removal,[gate.actor===4?[4,0]:[0,1],[0,0]]);
  if(amount===1)s[192+index]=0;
  s[224+index]--;s[160+(gate.actor>>3)]&=~(1<<(gate.actor&7));
  assert.deepEqual(Buffer.from(m.subarray(0x60a0,0x6100)),s.subarray(160,256));
  const saved=sourceSeal(data,m.subarray(0x6000,0x6400),[3,0,189,38]);
  assert.ok(sourceValid(data,saved,2));
  for(const id of gate.maps)assert.equal(room(id,saved).m[0x7000+gate.slot],0);
  c.banks=[58,59,62,63];c.call(0xe494);assert.equal(c.p&1,0);
  if(gate.actor===4){
   c.call(0xe39e);assert.equal(m[0xab],128);
   segment(c,0xe2a1,0xe2aa);segment(c,0xe2af,0xe2b9);
   assert.equal(m[0x48],188);
  }else{
   m[0x84]=14;m[0x85]=9;m[0x33]=8;c.call(0xe39e);
   assert.equal(pc(m),pointer(94));
  }
 }
 const warps=id=>commands(id).filter(a=>a.op===0xfa).map(a=>a.operand);
 assert.deepEqual(warps(94),[73,231]);
 assert.deepEqual(warps(108),[73,75]);
});

test('9274 / 9319 checks statue progress before the airship and Fang predicates',()=>{
 for(const [i,bit] of [57,24,25,37].entries()){
  const s=sourceInitialState(data),event=[29,31,32,33][i];
  const set=(n,on)=>s[32+(n>>3)]=(s[32+(n>>3)]&~(1<<(n&7)))|(+on<<(n&7));
  const read=vehicle=>{
   const c=stateCpu(data),at=0x50010+data.readUInt16LE(0x58890+2*(11+i));
   c.m.set(s,0x6000);c.m.set(data.subarray(at,at+64),0x7b00);
   c.m[0x78]=3;c.m[0x42]=vehicle;c.call(0x9274);c.call(0x9319);
   return c.m[0x6c];
  };
  set(38+i,false);set(bit,false);
  assert.equal(read(0),[30,0,0,34][i]);
  set(bit,true);
  assert.equal(read(7),28);
  assert.equal(read(0),event);
  const sequence=commands(event).map(({op,operand})=>operand??op);
  assert.deepEqual(sequence,[[159,160,158,161][i],206,224,5+i,225,38+i,255,255]);
  set(38+i,true);
  assert.equal(read(0),0);assert.equal(read(7),0);
 }
});

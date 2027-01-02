import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,sourceInitialState,segment,sourceSeal,sourceValid} from '../tools/state-source.mjs';
import {prepareKeysTest} from '../tools/boss-preparation.mjs';
import {keyRoute} from '../tools/key-route.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {grottoBattles} from '../tools/encounter-catalog.mjs';
import {npcOriginal} from '../tools/dialogue-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {scriptState} from '../tools/story-field-audit.mjs';

const {data}=await input(),{groups:g}=makeMapAssets(data,{verify:false});
const initial=sourceInitialState(data);
initial[8]=3;
const pc=m=>m[0x72]+256*m[0x73];
const pointer=id=>data.readUInt16LE(0x58610+2*id);
const commands=id=>decodeEvent(data,pointer(id)).commands;
const flags=(s,...bits)=>{
 const out=Buffer.from(s);
 for(const b of bits)out[32+(b>>3)]|=1<<(b&7);
 return out;
};
const actors=m=>[0,16,32,48].map(k=>m[0x7000+k]);
const state=m=>Buffer.from(m.subarray(0x6000,0x6400));
const ready=flags(initial,7,37,72);
function room(id,s){
 const c=stateCpu(data),m=c.m,i=256+id;
 m.set(s,0x6000);m[0x78]=3;m[0x48]=id;
 m.set(g.properties[i],0x780);m.set(g.layout[g.selection[i][0]],0x7400);
 for(const addr of [0x918a,0xb2fd]){c.banks=[58,59,62,63];c.call(addr);}
 return c;
}
function floor(id,s){
 const c=room(id,s),m=c.m;
 m[0x84]=id===57?10:15;m[0x85]=id===57?5:16;m[0x33]=8;
 c.banks=[58,59,62,63];c.call(0xe39e);
 return c;
}

test('E39E selects the first meeting, the Fang warp or a clear doorway on the same tile',()=>{
 for(let mask=0;mask<32;mask++){
  const s=flags(initial,...[72,7,37,54,55].filter((_,i)=>mask&(1<<i)));
  const {m}=floor(57,s);
  const event=!(mask&3)?84:(mask&6)===6&&(mask&24)!==24?85:0;
  assert.deepEqual([m[0x720],m[0x6c],pc(m)],[55,+!!event,event?pointer(event):0]);
 }
 const c=floor(57,ready),m=c.m;
 c.call(0xd219);assert.equal(m[0x76],59);
 c.call(0xd219);assert.equal(m[0x20],8);
 c.call(0xd219);assert.equal(m[0x33],4);
 const stream=commands(85),jump=stream.findIndex(a=>a.op===250);
 assert.deepEqual(stream.slice(3,jump).map(a=>[a.op,a.operand]),[
  [252,48],[209,undefined],[254,4],[239,13],[226,undefined],[226,undefined]
 ]);
 // The independent EF/flash video consumers finish before D219 issues FA.
 const at=stream[jump].offset-0x50010;
 m[0x72]=at;m[0x73]=at>>8;c.call(0xd219);
 assert.deepEqual([m[0xab],m[0x700],pc(m)],[128,105,at+2]);
 assert.equal(stream[jump+2].operand,159);
});

// Drive the NES interpreter and the moving slots, advancing to the next
// command after the independent text/battle owner has yielded the field.
function step(c){
 const m=c.m;
 m[0x76]=m[0xab]=0;
 c.call(0xd219);
 c.banks=[58,59,62,63];
 for(let i=0;i<192;i+=16)if(m[0x7000+i]){c.x=i;segment(c,0xb17c,0xb1ee);}
 m[0xf0]++;c.banks=[60,61,62,63];
}
function duel(){
 const c=floor(121,ready),m=c.m,text=[],calls=[];
 assert.deepEqual([m[0x720],pc(m),...actors(m)],[75,pointer(106),211,212,0,0]);
 for(let n=0;m[0x6c];n++){
  assert.ok(n<400);
  step(c);
  if(m[0x76])text.push(m[0x76]);
  if(m[0xab]===32){
   assert.equal(m[0x44],64);
   calls.push([256+m[0x6a],pc(m),m[0x6029]&16,m[0x60ba]&24,m[0x60b8]&24,...actors(m)]);
  }
 }
 assert.deepEqual(calls,[[363,0xb1c5,0,16,0,0,212,0,0],[384,0xb1d1,0,0,0,0,0,0,196]]);
 assert.deepEqual(text,[93,94,95,96]);
 assert.deepEqual(actors(m),[0,0,195,196]);
 assert.equal(m[0x6026]&192,0);
 return state(m);
}
test('D219 resumes twice in event 106, then publishes both key holders without awarding a key',()=>{
 const done=duel(),c=floor(121,done);
 assert.deepEqual([c.m[0x6c],...actors(c.m)],[0,0,0,195,196]);
 assert.deepEqual(done.subarray(192,256),ready.subarray(192,256));
 assert.deepEqual(grottoBattles(data).map(r=>[r.npc,r.index,r.resumeOffset-0x50010,r.formation]),
  [[75,23,0xb1c5,363],[75,31,0xb1d1,384]]);
});

const keys=[[195,253,163,54,98],[196,252,157,55,97]];
function talk(s,id){
 const c=room(121,s),m=c.m;
 const {event}=npcOriginal(data,3,id,s.subarray(32,64));
 assert.ok(actors(m).includes(id));
 m[0x6c]=1;m[0x72]=pointer(event);m[0x73]=pointer(event)>>8;
 return c;
}
test('Both orders work across re-entry, ending event 253 at BFFF and leaving both gates usable',()=>{
 const done=duel();
 for(const order of [keys,keys.slice().reverse()]){
  let s=done;
  for(const [i,[id,event,key,bit,text]] of order.entries()){
   const c=talk(s,id),m=c.m;
   assert.equal(pc(m),pointer(event));
   step(c);assert.deepEqual([m[0x60c0+i],m[0x60e0+i],m[0x6026]&(1<<(bit&7))],[key,1,0]);
   step(c);assert.equal(m[0x76],text);
   for(let t=0;m[0x6c];t++){assert.ok(t<110);step(c);}
   assert.equal(pc(m),event===253?0xc000:0xbfe5);
   assert.ok(!actors(m).includes(id));
   s=state(m);assert.ok(s[38]&(1<<(bit&7)));
   const again=floor(121,s).m;
   assert.deepEqual([again[0x6c],...actors(again).filter(Boolean)],[0,...(i?[]:[order[1][0]])]);
   assert.equal(pc(floor(57,s).m),i?0:pointer(85));
  }
  for(const event of [105,183])s=scriptState(data,{fieldWorld:3},s,commands(event));
  assert.ok(!s.subarray(192,224).some(v=>v===157||v===163));
  assert.equal(floor(57,s).m[0x6c],0);
 }
});
test('B6F4 rejects a full bag or full key stack before F1, F2, F5 or live actor changes',()=>{
 const done=duel();
 for(const [id,,key] of keys)for(const stack of [false,true]){
  const s=Buffer.from(done);
  if(stack){s[192]=key;s[224]=99;}else s.fill(1,192,256);
  const c=talk(s,id);
  step(c);
  assert.deepEqual([c.m[0x6c],c.m[0x76],...actors(c.m)],[0,144,0,0,195,196]);
  assert.deepEqual(state(c.m),s);
 }
});

test('Continue the Fang save with one Escape in a separate battery and no keys or level changes',()=>{
 const raw=Buffer.from(initial),position=[3,0,205,87],battery=Buffer.alloc(32768,255);
 raw[20]=29;raw[36]|=32;raw[38]&=63;raw[41]&=239;
 raw.set([48,64,3,1,211,95,3],1);
 raw.fill(0,192,256);raw[192]=161;raw[224]=1;raw.set([52,51],194);raw.set([1,1],226);
 for(let k=256;k<512;k+=64){raw[k]=14;raw[k+1]=34;raw[k+2]=0;raw[k+259]=raw[k+261]=47;}
 const party=sourceSeal(data,raw,position);
 party.copy(battery);
 const original=Buffer.from(battery),src={slot:1,position,state:party,battery};
 const out=prepareKeysTest(data,src);
 assert.ok(sourceValid(data,out.state,1));
 assert.deepEqual(original,battery);
 assert.deepEqual([...out.battery.keys()].filter(i=>out.battery[i]!==original[i]),[26,193,225]);
 assert.deepEqual([out.state[193],out.state[225]],[176,1]);
 assert.throws(()=>prepareKeysTest(data,out),/Fang and free/);
 const raised=prepareKeysTest(data,src,38);
 assert.equal(raised.preparation.growth.original,out.preparation.original);
 assert.equal(raised.preparation.original,raised.preparation.growth.prepared);
 assert.ok(sourceValid(data,raised.state,1));
 assert.deepEqual(raised.state.subarray(32,256),out.state.subarray(32,256));
 assert.deepEqual(raised.battery.subarray(512),original.subarray(512));
 assert.deepEqual(original,battery);
 for(let k=256;k<512;k+=64)assert.deepEqual([...raised.state.subarray(k,k+2)],[14,37]);
 assert.throws(()=>prepareKeysTest(data,src,36),/Three-level/);
 for(const [i,v] of [[20,28],[36,0],[38,64],[41,16],[192,0],[193,163],[194,0],[227,0],[515,0],[257,37]]){
  const copy=Buffer.from(party);copy[i]=v;
  const state=sourceSeal(data,copy,position),changed=Buffer.from(original);
  state.copy(changed);
  assert.throws(()=>prepareKeysTest(data,{...src,state,battery:changed}),/Dark Cave|Fang and free/);
 }
 const route=keyRoute(data,out.state,{journey:true});
 assert.deepEqual(route.slice(0,4).map(l=>l.name),['ship','restart','ridge','launch']);
 assert.equal(route[0].path,'DL');
 assert.deepEqual(route.slice(-9).map(l=>l.map),[57,105,106,115,116,120,121,121,121]);
 assert.deepEqual(route.slice(-3).map(l=>l.name),['duel','key-195','key-196']);
});

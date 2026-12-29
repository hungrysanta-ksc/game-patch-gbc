import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {sourceInitialState,stateCpu,segment} from '../tools/state-source.mjs';
import {worldRegion} from '../tools/world-source.mjs';
import {journeyCatalog} from '../tools/encounter-catalog.mjs';

const {data}=await input();
const s=sourceInitialState(data);
s[8]=3;s[32]=64;s.set([0,83,71,3]);
const r=worldRegion(data,s);

test('C303 uses the Nautilus switch and parked coordinates even when the Enterprise is gone',()=>{
 for(const [flag,world,x,y]of [[0,3,83,71],[64,0,83,71],[64,3,82,71],[64,3,83,70],[64,3,83,71]]){
  const c=stateCpu(data),m=c.m;
  m.set(s,0x6000);m[0x78]=world;m[0x6020]=flag;m[0x27]=x-7;m[0x28]=y-7;
  if(!flag||world!==3||x!==83||y!==71){
   c.call(0xc2b7);
   assert.deepEqual([m[0x42],m[0x46],m[0x7f49]],[0,0,0]);
   continue;
  }
  segment(c,0xc2b7,0xd6a7);
  assert.deepEqual([m[0x42],m[0x46],m[0x7f49]],[6,6,173]);
  c.call(0xc93a);
  assert.deepEqual([m[0x7f43],m[0x7f49]],r.travel[6].slice(3,5));
 }
});

test('C7A5 rejects the woods by the manor and parks one tile west on grass before restoring foot music',()=>{
 for(let x=126;x<=127;x++){
  const c=stateCpu(data),m=c.m;
  m.set(s,0x6000);m[0x78]=3;m[0x42]=m[0x46]=6;
  m[0x27]=x-7;m[0x28]=192-7;m[0x7700+x]=r.cells[192*256+x];m.set(r.collision,0x400);
  segment(c,0xc2b7,0xd710);
  assert.equal(c.p&1,x-126);
  if(c.p&1){
   assert.deepEqual([m[0x6001],m[0x6002],m[0x6003],m[0x7f49]],[83,71,3,0]);
  }else{
   assert.deepEqual([m[0x6001],m[0x6002],m[0x6003],m[0x7f49]],[126,192,3,164]);
   c.pop();c.pop();segment(c,0xc842,0xc84e);
   assert.deepEqual([m[0x42],m[0x46],m[0x7f43],m[0x7f49]],[0,0,...r.travel[0].slice(3,5)]);
  }
 }
});

function wind(y,v,enabled=0) {
 const c=stateCpu(data),m=c.m;
 m.set(s,0x6000);m[0x78]=3;m[0x602f]=enabled;m[0x27]=89;m[0x28]=y-6;
 m[0x42]=m[0x46]=v;m[0x33]=c.a=8;
 m[0x7660]=r.cells[256*y+96];m.set(r.collision,0x400);
 c.call(0xc4fc);
 return c;
}
function run(c,event){
 const m=c.m,keys=[],sounds=[],write=c.write.bind(c);
 c.write=(a,v)=>{if(a===0x7f49)sounds.push(v);write(a,v);};
 assert.equal(m[0x72]+m[0x73]*256,data.readUInt16LE(0x58610+event*2));
 while(m[0x6c]){
  assert.ok(keys.length<16);
  c.call(0xd219);keys.push(m[0x20]);
 }
 return {keys,sounds};
}
test('C4FC -> C911 -> 9319 distinguishes the two wind cells, including the C2 repeated during FE',()=>{
 for(const v of [0,4,5,6,7]){
  const c=wind(219,v);
  assert.equal(c.m[0x45],144);
  if(v===6){
   assert.deepEqual(run(c,15),{keys:[0],sounds:[]});
   assert.equal(c.m[0x602f],16);
  }else{
   assert.deepEqual(run(c,36),{keys:[0,0,4,4,4,0,0,4,4,4,0],sounds:[190,190]});
   assert.equal(c.m[0x602f]&64,64);
  }
  for(const flag of [0,1]){
   const d=wind(218,v,flag);
   assert.equal(d.m[0x45],148);
   if(v>=6){
    assert.deepEqual(run(d,flag?42:41),{keys:[0,flag?4:8,0],sounds:[]});
    assert.equal(d.m[0x602f]&1,1-flag);
   }else{
    // D1 of event 9 calls the independent PPU delay owner.
    assert.equal(d.m[0x72]+256*d.m[0x73],data.readUInt16LE(0x58610+2*(flag?9:15)));
   }
  }
 }
});

test('BC68 defers the first air roll until the scripted north step ends, C19D uses actual destination terrain',()=>{
 const c=wind(218,6),m=c.m;
 c.call(0xd219); // F2 78
 assert.equal(m[0x602f]&1,1);
 m[0x44]=64;c.call(0xbc68);assert.equal(m[0xf5],0);
 c.call(0xd219);c.call(0xd219);assert.equal(m[0x6c],0);
 const catalog=journeyCatalog(data,true,3);
 const formations=catalog.groups.find(g=>g.id===95).slots;
 let rolls=0;
 for(let i=0;i<256;i++){
  m[0x44]=64;m[0xf5]=m[0xf7]=i;m[0xf6]=0;c.call(0xbc68);
  if(m[0xf7]!==i){
   assert.ok(formations.includes(m[0x6a]+256));rolls++;
  }
 }
 assert.equal(rolls,18);
 // Enumerate the whole connected mountain corridor north of the trigger.
 const pending=[217*256+96],visited=new Set(),terrains=new Set();
 while(pending.length){
  const at=pending.pop(),id=r.cells[at],mask=r.collision[id*2],prop=r.collision[id*2+1];
  if(visited.has(at)||(mask&r.travel[6][0])||prop===148)continue;
  visited.add(at);
  if(mask&64)terrains.add(prop);
  pending.push(at-256,at+256,at-1,at+1);
 }
 const gate=191*256+127;
 assert.equal(visited.size,143);
 assert.deepEqual([...terrains].sort(),[0,2,7]);
 assert.ok(visited.has(gate));
 assert.equal(r.gates[r.collision[r.cells[gate]*2+1]],57);
});

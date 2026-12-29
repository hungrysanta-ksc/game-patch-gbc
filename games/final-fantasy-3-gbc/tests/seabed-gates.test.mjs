import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,sourceInitialState,segment} from '../tools/state-source.mjs';
import {worldRegion} from '../tools/world-source.mjs';
import {storyHeader} from '../tools/story-field-source.mjs';
import {pairedCatalog} from '../tools/encounter-catalog.mjs';

const {data}=await input(),state=sourceInitialState(data);
state[8]=4;state[15]=6;state[32]|=192;
const sea=worldRegion(data,state),mouths=[];
for(const [i,tile] of sea.cells.entries()){
 const mask=sea.collision[tile*2],gate=sea.collision[tile*2+1];
 if(mask&128)mouths.push([i&255,i>>8,gate,sea.gates[gate]]);
}

// Record only the source decisions. Exclude CF79/D08C iris drawing
// and begin each dispatch after the preceding movement has completed.
function enter(x,y,d,mini){
 const c=stateCpu(data),m=c.m;
 c.banks=[58,59,62,63];m.set(state,0x6000);
 m[0x78]=4;m[0x42]=m[0x46]=6;
 for(let i=0;i<4;i++)m[0x6102+i*64]=(mini>>i&1)*8;
 const dx=(d===1)-(d===2),dy=(d===4)-(d===8);
 m[0x27]=x-7-dx;m[0x28]=y-7-dy;
 c.call(0x8f43);m[0x2c]=y;m[0x30]=7+dy;c.call(0xcc47);
 c.a=d;segment(c,0xc4fc,0xc4ef);
 assert.deepEqual([m[0x82],m[0x83],m[0x44]&192],[x,y,128]);
 m[0x27]+=dx;m[0x28]+=dy;
 segment(c,0xc1e4,0xc1c0);
 assert.equal(m[0x7f49],147);
 segment(c,0xc1c3,0xc1d9);
 // E803 invokes CBA4 followed by 918A to expand the selected room,
 // collision, doors and entry camera. E8A5 installs the encounter rate.
 c.a=0;c.call(0xe803);segment(c,0xe8a5,0xe8bb);c.call(0xe8ce);
 return c;
}

test('C6B9 preserves each submerged gate and C1B0 admits the Nautilus regardless of Mini',()=>{
 assert.deepEqual(mouths,[[94,84,25,224],[43,145,24,122],[44,145,24,122],[231,209,26,133]]);
 const spawn={122:[30,3],224:[4,9],133:[24,8]};
 for(const [x,y,,id] of mouths)for(const mini of [0,5,15])for(const d of [1,2,4,8]){
  const c=enter(x,y,d,mini),m=c.m;
  assert.deepEqual([m[0x78],m[0x42],m[0x46],m[0x48],m[0xf8],m[0x7f43]],[4,6,6,id,10,15]);
  assert.deepEqual([(m[0x29]+7)&63,(m[0x2a]+7)&63],spawn[id]);
  const [tx,ty]=spawn[id];
  m[0x84]=tx;m[0x85]=ty+(id===224);
  c.call(0xe39e);
  assert.deepEqual([m[0x45],m[0xab]],[0,64]);
  segment(c,0xe217,0xd08c);
  assert.equal(m[0x7f49],148);
  segment(c,0xc1dc,0xc0ed);c.call(0xc93a);
  assert.deepEqual([m[0x27]+7,m[0x28]+7,m[0x78],m[0x42],m[0x7f43],m[0x7f49]],[x,y,4,6,21,171]);
 }
});

test('World 4 selects the high indoor page for E2AF doors and BDB9 encounters',()=>{
 const catalog=pairedCatalog(data),header=storyHeader(data,true,true);
 const rows=name=>[...header.split(name+'[][')[1].split(';')[0].matchAll(/\{([\d,]+)\}/g)].map(m=>m[1].split(',').map(Number));
 const maps=rows('story_maps'),doors=rows('story_doors').filter(r=>r[0]===4);
 for(const [x,y,,id] of mouths){
  const c=enter(x,y,8,0),m=c.m;
  assert.ok(maps.some(r=>r[0]===4&&r[1]===id&&r[2]===m[0xf8]));
  const links=[];
  for(let i=0;i<1024;i++){
   const tile=m[0x7400+i],a=m[0x400+tile],p=m[0x500+tile];
   if((a&128)&&[4,5,6].includes(p>>4))links.push([4,id,i&31,i>>5,m[0x700+(p&15)]]);
  }
  assert.deepEqual(doors.filter(r=>r[1]===id),links);
  const room=catalog.maps.find(r=>r.world===4&&r.map===id);
  const group=catalog.groups.find(g=>g.page===256&&g.id===room.group);
  // One tile on the entry corridor. Vary the source cursors, never
  // force a battle result or consume the world-4 offshore table.
  m[0x84]=(m[0x29]+7)&63;m[0x85]=(m[0x2a]+(id===224?7:8))&63;
  let hits=0;
  for(let i=0;i<256;i++){
   m[0xab]=m[0x6c]=m[0xf6]=0;m[0xf5]=i;m[0xf7]=i;
   c.call(0xe39e);
   if(m[0xab]){
    assert.equal(m[0xab],32);
    assert.ok(group.slots.includes(m[0x6a]+256));
    hits++;
   }
  }
  assert.equal(hits,m[0xf8]);
 }
});

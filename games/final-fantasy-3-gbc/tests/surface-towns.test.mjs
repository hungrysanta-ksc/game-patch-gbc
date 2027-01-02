import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {amurScriptWalk} from '../tools/campaign-resume.mjs';
import {enterpriseFrames} from '../tools/saronia-audit.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {originalTreasure} from '../tools/treasure-source.mjs';
import {worldDoors} from '../tools/story-field-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {eventTextHeader} from '../tools/battle-victory-source.mjs';
import {dusterShops,replitoShops,urAssets,sleepPalette,shopMasks} from '../tools/ur-town.mjs';

const {data:r,local}=await input();
const duster=urAssets(r,dusterShops),replito=urAssets(r,replitoShops);
const shops=[...duster.shops,...replito.shops];
const actor=id=>0x50010+r.readUInt16LE(0x58410+id*2);
const script=id=>decodeEvent(r,r.readUInt16LE(0x58610+id*2)).commands;

test('Surface merchants keep distinct room keys and the summon shop accepts item FF',()=>{
 assert.deepEqual(shops.map(({map,id,type,list})=>[map-224,id,type,...list]),[
  [14,232,7,67,70],[15,239,8,130,128,109,146],
  [16,227,9,167,170,171,172,173,174,175,153],
  [20,228,9,167,170,172,174,175,176,153,164],
  [21,243,10,255,248,241,234,227]
 ]);
 const masks=shopMasks(r,shops),c=stateCpu(r),m=c.m;
 for(const [i,shop] of shops.entries())for(const [j,item] of shop.list.entries()){
  c.banks=[52,53,62,63];
  for(let job=0;job<22;job++){
   c.x=64*(job&3);m[0x6100+c.x]=job;c.a=item;c.call(0x8009);
   assert.equal(!!(masks[24*i+3*j+(job>>3)]&(1<<(job&7))),!c.a);
  }
  c.banks=[60,61,62,63];
  const price=r.readUInt16LE(0x21e10+item*2);
  m[0x7ba8]=price;m[0x7bb0]=price>>8;m[0x7bb8]=0;
  for(const quantity of [1,4,99]){
   m[0x8e]=0;m[0x60c0]=item;m[0x60e0]=quantity;m[0x64]=+(quantity>1);c.call(0xb248);
   assert.equal(m[97]+256*m[98]+65536*m[99],Math.floor(price*quantity/2));
  }
  for(const [key,quantity] of [1,4,10].entries()){
   m[0x64]=key;c.call(0xb281);
   const total=price*quantity;
   assert.equal(m[0x7b90]+256*m[0x7b98]+65536*m[0x7ba0],
    total-((total*[0,26,51][key]>>8)&65535));
  }
 }
});

test('8E27 charges up to 320 gil at Duster and 200 at Replito, excluding KO and Stone',()=>{
 const c=stateCpu(r),m=c.m;
 for(const [town,room,id,unit] of [[duster,272,225,80],[replito,276,224,50]]){
  assert.deepEqual(town.beds,[6,7,8,11].map(x=>[room,x,3,36,62]));
  assert.deepEqual(sleepPalette(r,room),sleepPalette(r,8));
  m.set(r.subarray(actor(id),actor(id)+2),0x7b00);
  assert.equal(m[0x7b01],175);
  for(let mask=0;mask<256;mask++){
   let sum=0;
   for(let n=0;n<4;n++){
    const condition=(mask>>(2*n))&3;
    m[0x6102+n*64]=8|(condition<<6);
    if(!condition)sum+=unit;
   }
   c.call(0x8e27);
   assert.equal(m[97]+256*m[98]+65536*m[99],sum);
  }
 }
});

test('Replito rear door, passage changes and the nine non-repeatable town pickups',()=>{
 const {groups:g}=makeMapAssets(r,{verify:false});
 assert.deepEqual(worldDoors(r,true).filter(([w,m])=>w===3&&(m===13||m===17)),[
  [3,13,7,24,14],[3,13,11,24,15],[3,13,17,26,16],
  [3,17,21,12,25],[3,17,17,24,20],[3,17,24,28,21]
 ]);
 const tileAt=(m,x,y)=>g.layout[g.selection[256+m][0]][y*32+x];
 const terrain=m=>g.collision[g.properties[256+m][0]>>5];
 assert.equal(terrain(17)[tileAt(17,21,12)*2+1],64);
 for(const id of [183,202])assert.equal(r[actor(id)+1],113);
 assert.deepEqual(script(113).map(c=>c.op),[208,208,248,214,215,214,215,255]);
 const tile=tileAt(25,6,4);
 assert.equal(tile,0x5c);
 assert.equal(terrain(25)[tile*2]&3,3);
 assert.equal(terrain(25)[(tile+2)*2]&3,0);
 let state=Buffer.alloc(1024);
 state.fill(255,64,128);
 for(const [m,x,y,item] of [
  [13,12,7,183],[13,21,10,183],[14,2,22,153],[14,5,22,153],
  [17,2,16,186],[17,2,17,168],[17,29,20,169],[17,10,26,186],[25,16,4,168]
 ]){
  const found=originalTreasure(r,state,3,m,x,y,g);
  assert.equal(found.item,item);
  assert.equal(found.text,tileAt(m,x,y)===0x7c?345:374);
  state=found.state;
  assert.equal(originalTreasure(r,state,3,m,x,y,g),null);
 }
});

test('9319 selects both bard and conjurer lines, effects and original music requests',async()=>{
 const text=await eventTextHeader(local.text,true,r,true);
 const ids=new Set([...text.matchAll(/\{(\d+),\d+,\d+\}/g)].map(match=>Number(match[1])));
 const c=stateCpu(r),m=c.m;
 for(const switched of [false,true])for(const id of [41,...Array.from({length:22},(_,i)=>57+i),84,183,187,202,213]){
  const base=actor(id);
  m.set(r.subarray(base,base+64),0x7b00);m[0x6025]=switched?8:0;
  c.call(0x9319);
  const event=m[0x6c],ops=script(event),lines=ops.filter(x=>x.op===240)
   .map(x=>768+r[base+(id===84?5:2)+x.operand]);
  for(const line of lines)assert.ok(ids.has(line),'Missing dialogue '+line+' on actor '+id);
  const sounds=ops.filter(x=>x.op===248).map(x=>x.operand);
  if(id>=62&&id<=67){
   assert.deepEqual(lines,[863,id+780]);
   assert.deepEqual(sounds,[127,id===67?8:id===66?23:4,126]);
  }
  if(id===68){
   assert.deepEqual(lines,[848,849]);
   assert.deepEqual(sounds,[8,126]);
   assert.deepEqual(ops.filter(x=>[24,31,25].includes(x.op)).map(x=>x.op),[24,31,31,25]);
  }
  if(id===76)assert.deepEqual(lines,[857,858]);
  if(id===84)assert.deepEqual(lines,[switched?869:868]);
 }
 assert.equal(script(37).some(x=>x.op===241&&x.operand===129)&&ids.has(129),true);
});

test('D219 finishes the full FE walk at the E2BC door of all three inns',()=>{
 const {groups:g}=makeMapAssets(r,{verify:false});
 for(const room of [16,20,46]){
  const {x,y,steps,blocked}=amurScriptWalk(r,g,175,room,7,5);
  assert.deepEqual([x,y,steps,blocked],[7,11,20,0]);
 }
});

test('D710 draws include odd clock entry, wrap, refused descent and lift',()=>{
 const keys=[0,1,2,3,4,5,6],frames=[145,148,37,146,147,146,147];
 const trace=frames.map((n,i)=>'enterprise-frames:'+i+':'+(255-i)+':'+n+':'+((255-i+n)&255)).join('\n');
 assert.deepEqual(enterpriseFrames(trace,keys),frames);
 assert.throws(()=>enterpriseFrames(trace.replace(':37:',':38:'),keys),/D710/);
 assert.throws(()=>enterpriseFrames(trace.slice(trace.indexOf('\n')),keys),/D710/);
});

import {worldRegion} from '../tools/world-source.mjs';
import {auditBossRest} from '../tools/boss-preparation.mjs';
import {scriptState,storyTrace} from '../tools/story-field-audit.mjs';
import {auditHeinRounds} from '../tools/hein-audit.mjs';
import {battleCpu} from '../tools/battle-placement-source.mjs';
import {physicalRng} from '../tools/battle-physical-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {slashHeader} from '../tools/encounter-screen-assets.mjs';
import {input} from '../tools/source.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {enterpriseSteps,worldDoors,storySites} from '../tools/story-field-source.mjs';
import {pairedCatalog,prisonGuard} from '../tools/encounter-catalog.mjs';
test('Shared Odin rows reconstruct all eight slots, reject address wrap',()=>{
 const ids=Array.from({length:744*8},(_,i)=>(i%1592)&255);
 const result=slashHeader(ids,[1],true);
 const read=name=>result.split(name+'[]={')[1].split('}')[0].split(',').map(Number);
 const table=read('slash_ids'),index=read('slash_rows');
 assert.equal(table.length,32*8);
 assert.deepEqual(index.flatMap(k=>table.slice(k*8,k*8+8)),ids);
 const wide=Array.from({length:257},(_,k)=>[k&255,k>>8,0,0,0,0,0,0]).flat();
 const two=slashHeader(wide,[1],true);
 const get=name=>two.split(name+'[]={')[1].split('}')[0].split(',').map(Number);
 const hi=get('slash_high'),slots=get('slash_ids');
 assert.deepEqual(get('slash_rows').flatMap((v,i)=>{
  const at=8*(v+(((hi[i>>3]>>(i&7))&1)<<8));
  return slots.slice(at,at+8);
 }),wide);
 const overflow=Array.from({length:513},(_,k)=>[k&255,k>>8,0,0,0,0,0,0]).flat();
 assert.throws(()=>slashHeader(overflow,[1],true),/Odin row directory/);
});
const {data:r}=await input();
const ops=id=>decodeEvent(r,r.readUInt16LE(0x58610+2*id)).commands.map(c=>[c.op,c.operand]);
test('9319 evaluates the keeper, capture and all-party Mini independently',()=>{
 const c=stateCpu(r);c.banks=[60,61,62,63];
 function select(id,table=0x58890){
  const at=0x50010+r.readUInt16LE(table+id*2);
  c.m.set(r.subarray(at,at+64),0x7b00);c.call(0x9319);
  return c.m[0x6c];
 }
 for(let i=0;i<8;i++){
  c.m[0x6021]=i&1?2:0;
  c.m[0x6023]=i&2;
  c.m[0x602b]=i&4?2:0;
  assert.equal(select(83),i===1?206:0);
 }
 assert.deepEqual(ops(206).filter(([o])=>o===241||o===242),[[241,202],[241,203],[242,89]]);
 for(let i=0;i<32;i++){
  c.m[0x6023]=(i&1?64:0)|(i&2);
  c.m[0x602a]=i&4?128:0;
  c.m[0x602b]=i&8?4:0;
  c.m[0x602e]=i&16?128:0;
  assert.equal(select(157,0x58210),!(i&4)?1:!(i&1)?2:i&8?4:207);
  assert.equal(select(32),(i&3)===1?58:0);
  assert.equal(select(44),i&16?72:73);
 }
 assert.deepEqual(enterpriseSteps(r).filter(s=>[55,135].includes(s[0])),
  [[55,19,27,32,0],[55,19,28,32,0],[135,11,9,44,73]]);
 assert.deepEqual(ops(207).slice(-4,-1),[[245,157],[245,218],[244,103]]);
 assert.deepEqual(ops(58).filter(([op])=>[200,201,242,244,250].includes(op)),[[242,126],[201,undefined],[250,135],[244,176],[200,undefined]]);
 assert.deepEqual(ops(140).filter(([o])=>o===246).map(([,item])=>item),Array(8).fill(173));
 assert.deepEqual(ops(72).slice(0,-1),[[250,136],[245,181],[245,182],[245,170],[245,171]]);
});
test('E2AF stairs, ordinary encounters and distinct F7 callers',()=>{
 const doors=worldDoors(r,true);
 for(const [m,x,y,to]of [[136,0,13,137],[137,1,3,141],[141,12,2,138],[138,22,6,140],[140,27,24,142],[142,19,15,143],[143,9,8,139]])
  assert.ok(doors.some(row=>row.join()===[0,m,x,y,to].join()));
 const catalog=pairedCatalog(r);
 assert.deepEqual(catalog.maps.filter(m=>!m.world&&m.map>=136&&m.map<=146).map(m=>m.group),[40,40,41,41,41,42,42,42,43,43]);
 const guard=prisonGuard(r),hein=storySites(r)[0];
 assert.equal(guard.background,catalog.terrainByFormation[43]);
 for(const site of [guard,hein]){
  assert.deepEqual(ops(site.event)[site.index],[247,site.formation]);
  assert.equal(site.resumeOffset,site.offset+2);
 }
 assert.deepEqual([hein.map,hein.npc,hein.formation,hein.monster],[139,177,83,210]);
 assert.deepEqual(ops(142).filter(([o])=>[249,250,242,243].includes(o)),[[250,173],[249,13],[242,25],[243,3],[243,121]]);
});

import {deathOwnership,deathCapacity} from '../tools/battle-death-resources.mjs';
import {sourceDeath} from '../tools/battle-command-source.mjs';
import {hitFlashAssets} from '../tools/battle-hit-assets.mjs';
import {slashPlan,summonProgram} from '../tools/summon-program.mjs';
test('Castle six-actor flash, Odin and both death buffers fit on both sides',()=>{
 const body=summonProgram(r,16,'ur').body;
 for(const back of [false,true]){
  const a=deathOwnership(r,{formation:42,counts:[2,0,2,2],terrain:78,back});
  const trace=sourceDeath(r,back).trace.filter((_,i)=>!(i&1)).slice(0,37);
  const {peak,flashBound,combinations}=deathCapacity(a,trace);
  const flash=hitFlashAssets(r,a.p,a.base);
  for(let slot=0;slot<6;slot++)slashPlan(flash.objects.subarray(64*slot,64*slot+64),body);
  assert.equal(combinations,729);
  assert.ok(a.base.objects.length<=8);
  assert.ok(a.base.patterns.length/16+32+2*Math.max(peak,flashBound)<=256);
 }
});

test('Hein reserves the Wind Fang after the test rest, before every challenge page',()=>{
 const site=storySites(r)[0],commands=storyTrace(r,site).before;
 const apply=state=>scriptState(r,site,state,commands);
 const state=Buffer.alloc(1024);
 for(let i=0;i<4;i++)state[268+i*64]=state[270+i*64]=100;
 const entry={label:'approach',field:'00',frames:150,state:state.toString('hex')};
 const page={...entry,label:'challenge',frames:170,state:apply(state).toString('hex')};
 const q={inputOnly:false,bossRest:true,storyShots:[entry,{...entry,label:'test-rest'},page,{...page,frames:190}]};
 assert.throws(()=>auditBossRest(q,'approach'));
 assert.equal(auditBossRest(q,'approach',apply).frame,150);
 const other=apply(state);other[28]++;
 page.state=other.toString('hex');
 assert.throws(()=>auditBossRest(q,'approach',apply));
});

test('Hein shift keeps the script cursor and permits a repeated weakness',()=>{
 const c=battleCpu(r,0x18);
 c.m[0x7d6b]=storySites(r)[0].monster;c.m.set(physicalRng(r),0x7be3);
 c.a=c.y=0;c.call(0xa4f6);
 const ref=Buffer.from(c.m.subarray(0x7675,0x76b5));
 const party=Buffer.alloc(256).toString('hex');
 const shots=[2,3,3,4].map((cursor,i)=>{
  const enemy=Buffer.from(ref);enemy[44]|=16;enemy[46]=i===2?77:ref[54+cursor];enemy[47]=i===2?0:128;
  const plan=Buffer.from([i%3,cursor,c.m[0x7d6b],255,255,255]);
  return {label:'barrier-'+i,frames:100+i,flight:{enemy:enemy.toString('hex'),plan:plan.toString('hex'),party}};
 });
 const q={storyShots:shots,entries:[{formation:83,frames:100}],victories:[{label:'campaign-0',frames:150,records:party}]};
 assert.equal(auditHeinRounds(r,q).length,4);
 for(const [key,at] of [['plan',1],['enemy',46],['enemy',32],['party',7]]){
  const bad=structuredClone(q),f=bad.storyShots[2].flight,v=Buffer.from(f[key],'hex');
  v[at]^=1;f[key]=v.toString('hex');
  assert.throws(()=>auditHeinRounds(r,bad));
 }
});

test('C911 forest trigger 07 offers a gate before Hein and a returning walk afterwards',()=>{
 const c=stateCpu(r),m=c.m;
 c.banks=[60,61,62,63];
 const at=0x50010+r.readUInt16LE(0x58890+14);
 m.set(r.subarray(at,at+64),0x7b00);
 for(const [flags,event] of [[0,23],[2,24]]){
  m[0x6023]=flags;c.call(0x9274);c.call(0x9319);
  assert.equal(m[0x6c],event);
 }
 const w=worldRegion(r,m.subarray(0x6000,0x6400));
 assert.equal(w.gates[7],173);
 for(const [x,y] of [[41,66],[41,67],[40,66]]){
  const tile=w.cells[y*256+x];
  assert.ok(w.collision[2*tile]&128);
  assert.equal(w.collision[2*tile+1],135);
 }
 assert.equal(decodeEvent(r,r.readUInt16LE(0x58610+24*2)).begin-0x58010,0x2460);
 assert.deepEqual(ops(23),[[251,7],[255,undefined]]);
 assert.deepEqual(ops(24).map(([op,arg])=>op===242?arg:r[0x761da+(op&3)]).slice(0,-1),[126,2,1,126,1,2,4]);
 assert.deepEqual(ops(24).map(([op])=>op),[242,193,192,242,192,193,198,255]);
});

test('D8D3 on foot rotates across both F2 requests and clears 7E on draw 64',()=>{
 const c=stateCpu(r),m=c.m;
 m[0x19]=0;m[0x600b]=0;
 const headings=[];
 for(let frame=0;frame<64;frame++){
  if(!frame||frame===32)m[0x602f]|=64;
  c.y=0;m[0x33]=4;m[0xf0]=frame;m[0x26]=0;c.call(0xd8d3);
  assert.equal(m[0x19],(frame+1)*4&255);
  assert.equal(m[0x602f]&64,frame===63?0:64);
  if(!(frame&7))headings.push(m[0x201]);
 }
 assert.equal(new Set(headings).size,4);
 assert.deepEqual(headings.slice(0,4),headings.slice(4));
});

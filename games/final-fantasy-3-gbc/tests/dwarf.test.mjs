import test from 'node:test';
import {auditWarpDma,auditWarpOam} from '../tools/fire-audit.mjs';
import assert from 'node:assert/strict';
import {victoryDropIds} from '../tools/battle-victory-source.mjs';
import {battleCpu} from '../tools/battle-placement-source.mjs';
import {segment} from '../tools/state-source.mjs';
import {liveUiAssets} from '../tools/battle-live-ui.mjs';
import {input} from '../tools/source.mjs';
import {gutscoRoom,pairedCatalog} from '../tools/encounter-catalog.mjs';
import {dwarfSteps,worldDoors} from '../tools/story-field-source.mjs';
import {pairedHands} from '../tools/encounter-screen-assets.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {bossDeath82} from '../tools/battle-boss-cells.mjs';
const {data:r,local}=await input();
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

test('91 spring and 149 battle, crystal and outbound warp have separate owners',()=>{
 const spring=0x50010+r.readUInt16LE(0x58210+2*206);
 assert.deepEqual([...r.subarray(spring,spring+2)],[255,148]);
 assert.deepEqual(ops(148).filter(([op])=>op===232||op===223).map(([op,arg])=>[op,arg??null]),[[232,63],[223,null]]);
 assert.deepEqual(ops(71).slice(9,14),[[242,30],[247,82],[245,160],[244,191],[244,159]]);
 assert.deepEqual(ops(76).filter(([op])=>op===242),[[242,9]]);
 assert.deepEqual(ops(188).slice(0,4),[[242,126],[248,220],[239,13],[249,15]]);
});

test('paired Korean item and drop codes cannot alias first-cave target names',async()=>{
 const {formations}=pairedCatalog(r),pairedMonsters=new Set(),surfaceMonsters=new Set();
 for(const id of [...formations,82,364,77,78,79,80,81,85,87]){
  const c=battleCpu(r);c.m[0x7ced]=id;c.m[0x7cee]=id>>8;segment(c,0xa02a,0xa0b7);
  for(const m of c.m.subarray(0x7d6b,0x7d6f))if(m!==255){
   pairedMonsters.add(m);if(id>=256)surfaceMonsters.add(m);
  }
 }
 const drops=victoryDropIds(r,formations);
 const ui=await liveUiAssets(r,local.text,{items:true,worldRoute:true,region:3,journey:true,pairedMonsters,surfaceMonsters,drops});
 const labels=new Map(),b=ui.message_index;
 for(let i=0;i<b.length;i+=5){
  const id=b.readUInt16LE(i),at=b.readUInt16LE(i+2),n=b[i+4]&63;
  const codes=ui.message_words.subarray(at,at+n);
  if([0x520,0x521,0x522,0x523,0x636].includes(id))assert.ok(codes.every(g=>g<128));
  if(b[i+4]&64){
   assert.ok(n<14&&codes.every(g=>g<128+ui.itemCount));
   labels.set(id,n);
  }
 }
 assert.ok(ui.itemCount>0&&ui.itemCount<=127&&ui.glyphCount<249);
 assert.ok(labels.has(0x400+166));
 for(const drop of drops)assert.ok(labels.get(0x649)+labels.get(0x400+drop)<14);
});

test('EF 0D accepts the final DMA between LCD stops only with physical OAM evidence',()=>{
 const pages=Array.from({length:112},(_,i)=>Buffer.alloc(160,i+1));
 const sample=clock=>({clock,oam:pages[clock-1].toString('hex')});
 const frames=[sample(93),sample(1),...pages.slice(0,111).map((_,i)=>sample(i+1))];
 const log='world-last-star:'+sample(112).oam;
 auditWarpOam(frames,pages,log);
 auditWarpOam([...frames,sample(112)],pages,'');
 assert.throws(()=>auditWarpOam(frames,pages,''),/Physical OAM/);
 assert.throws(()=>auditWarpOam(frames,pages,log.slice(0,-2)+'ff'),/Physical OAM/);
 frames[72].oam=sample(93).oam;
 assert.throws(()=>auditWarpOam(frames,pages,log),/Warp LCD sample/);
});

test('Fire EF 0D verifies the held field page through reset and all 112 star DMAs',()=>{
 const expected=Array.from({length:112},(_,i)=>Buffer.alloc(160,i+1));
 const digest=page=>page.reduce((h,b)=>(h*33+b)>>>0,0);
 const prior=Buffer.alloc(160,193),hold='109:'+digest(prior);
 const dmas=[hold,hold,...expected.map((page,i)=>(i+1)+':'+digest(page))];
 const record=items=>items.map((_,i)=>i%20?'':'world-stars:'+items.length+':'+items.slice(i,i+20).join(',')).join('\n');
 const lcd=[prior,prior,...expected].map((p,i)=>({frames:900+i,clock:i?Math.max(1,i-1):109,oam:p.toString('hex')}));
 const run=(frames=lcd,items=dmas)=>auditWarpDma(frames,expected,record(items),clock=>{
  assert.equal(clock,109);return prior;
 });
 assert.equal(run(),112);
 for(const i of [0,1,60,113]){
  const wrong=lcd.slice();wrong[i]={...lcd[i],oam:Buffer.alloc(160).toString('hex')};
  assert.throws(()=>run(wrong));
  assert.throws(()=>run(lcd,dmas.map((v,k)=>k===i?v.split(':')[0]+':0':v)));
 }
 assert.throws(()=>run([lcd[0],...lcd.slice(2)]),/Held field DMA/);
 assert.throws(()=>run(lcd,dmas.slice(0,-1)));
});

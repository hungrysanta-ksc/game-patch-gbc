import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {sourceInitialState} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {summitTrigger} from '../tools/tower-mirror-source.mjs';
import {xandeTrace,xandeOpening} from '../tools/xande-source.mjs';

const {data}=await input(),{groups:g}=makeMapAssets(data,{verify:false});
function party(){
 const s=sourceInitialState(data);s[8]=3;
 return s;
}
test('NPC 175 reaches two distinct F7 sites, hides Xande locally and opens trigger 66 only between them',()=>{
 const before=party(),afterXande=Buffer.from(before);
 afterXande[268]=1;afterXande[304]=0;
 const {sites,pages,scene}=xandeTrace(data,g,before,{afterXande});
 assert.deepEqual(sites.map(({formation,pc})=>[formation,pc]),[[371,15225],[377,15287]]);
 assert.deepEqual(sites[0].state,before);
 const expected=Buffer.from(afterXande);expected[40]|=64;
 assert.deepEqual(sites[1].state,expected);
 for(const [i,{state}] of sites.entries()){
  const m=summitTrigger(data,g,state,204,7,7).m;
  assert.equal(m[0x6c],i);
  if(i)assert.equal(m[0x72]+256*m[0x73],data.readUInt16LE(0x58610+2*96));
 }
 assert.deepEqual(pages.map(p=>p.id),[204,205,206,207,208,212,210]);
 const cast=page=>page.actors.map(a=>a[1]);
 const helpers=[168,165,166,167,163],spirits=[169,170,...helpers];
 assert.deepEqual(pages.map(cast),[[175],[175],[171,172,173,174],helpers,spirits,spirits,helpers]);
 assert.equal(before[181]&128,128);
 assert.deepEqual(cast(scene),helpers);
});
test('D219 restores all four fallen members with E8 00 before D4/D5, preserving the other state bytes',()=>{
 const before=party(),afterCloud=Buffer.from(before);
 afterCloud[40]|=64;afterCloud[192]=152;afterCloud[224]=7;
 for(let i=256;i<512;i+=64){
  afterCloud[i+2]=[128,64,255,160][(i-256)/64];
  afterCloud.writeUInt16LE(0,i+12);afterCloud.writeUInt16LE(9999-i,i+14);
  for(let k=48;k<64;k+=2){afterCloud[i+k]=0;afterCloud[i+k+1]=k-47;}
 }
 const expected=Buffer.from(afterCloud);
 for(let i=256;i<512;i+=64){
  expected[i+2]=0;expected.copy(expected,i+12,i+14,i+16);
  for(let k=48;k<64;k+=2)expected[i+k]=expected[i+k+1];
 }
 const {revived,rooms,actors,pc}=xandeTrace(data,g,before,{afterCloud});
 assert.deepEqual(revived,expected);
 assert.deepEqual(rooms,[73,205]);
 assert.equal(pc,11804);
 assert.deepEqual(actors,[]);
 assert.deepEqual([...g.properties[461].subarray(0,2)].map(v=>v&31),[16,12]);
});
test('D0/D1, F8 and triggered E8CE songs retain both sides of the second F7 and the warp',()=>{
 const {audio}=xandeTrace(data,g,party());
 assert.deepEqual(audio,[[2,62],...Array(4).fill([[7,89],[7,88]]).flat(),
  [2,19],[5,127],[2,38],[7,89],[2,23],[2,37],
  [7,89],[7,89],[7,19],[2,48],[7,92],[7,19],[2,41],[7,89],[7,89]]);
});

test('Only the preceding field pose can precede the complete set of 112 star DMAs',async()=>{
 const {auditWarpDma}=await import('../tools/fire-audit.mjs');
 const prior=Buffer.alloc(160),images=Array.from({length:112},(_,i)=>Buffer.alloc(160,i+1));
 const pages=images.map((p,i)=>({clock:i+1,oam:p.toString('hex')}));
 const raw=[{clock:1,oam:prior.toString('hex')},...pages];
 const rows=images.map((p,i)=>(i+1)+':'+p.reduce((v,b)=>(33*v+b)>>>0,0));
 function trace(lines){
  const out=[];
  for(let i=0;i<lines.length;i+=20)out.push('world-stars:'+lines.length+':'+lines.slice(i,i+20).join(','));
  return out.join('\n');
 }
 assert.equal(auditWarpDma(pages,images,trace(rows)),112);
 assert.equal(auditWarpDma(raw,images,trace(['59:0',...rows]),prior),112);
 const held={clock:28,oam:raw[0].oam},traceWithHold=trace(['28:0',...rows]);
 assert.equal(auditWarpDma([held,...raw],images,traceWithHold,prior),112);
 for(const stops of [[{...held,clock:27},...raw],[{...held,oam:pages[0].oam},...raw],
  [held,...pages],[held,held,...raw]]){
  assert.throws(()=>auditWarpDma(stops,images,traceWithHold,prior),/Previous field DMA/);
 }
 // A debugger stop sampled FF46 at byte 125 of clock 100. DMA
 // evidence, clock adjacency, copy direction and every byte matter.
 const stops=pages.map((p,frames)=>({...p,frames}));
 const immediately=[{...held,frames:0},...pages.map((p,i)=>({...p,frames:i+1}))];
 assert.equal(auditWarpDma(immediately,images,traceWithHold,prior),112);
 for(const entry of [{frames:2},{oam:pages[1].oam}]){
  const broken=immediately.slice();broken[1]={...broken[1],...entry};
  assert.throws(()=>auditWarpDma(broken,images,traceWithHold,prior),/Previous field DMA/);
 }
 const prefix=Buffer.concat([images[99].subarray(0,125),images[98].subarray(125)]);
 stops[99].oam=prefix.toString('hex');
 assert.equal(auditWarpDma(stops,images,trace(rows)),112);
 // Adjacent partial FF46 copies in the post-Xande portal. Both
 // boundaries need a complete DMA source, and the run must close.
 const split=(i,n)=>Buffer.concat([images[i].subarray(0,n),images[i-1].subarray(n)]).toString('hex');
 const pair=stops.map((s,i)=>i===81||i===82?{...s,oam:split(i,i===81?73:94)}:s);
 assert.equal(auditWarpDma(pair,images,trace(rows)),112);
 for(const [i,wrong] of [[81,{oam:split(81,73).slice(0,-2)+'ff'}],[82,{oam:split(81,94)}],
  [82,{frames:84}],[82,{clock:84}],[83,{oam:pages[82].oam}]]){
  const broken=pair.slice();broken[i]={...broken[i],...wrong};
  assert.throws(()=>auditWarpDma(broken,images,trace(rows)),/Warp (LCD|DMA)/);
 }
 assert.throws(()=>auditWarpDma(pair,images,trace(rows.filter((_,i)=>i!==81))),/DMA/);
 for(const wrong of [{frames:100},{oam:Buffer.from(prefix).reverse().toString('hex')},
  {oam:prefix.toString('hex').slice(0,-2)+'ff'}]){
  const broken=stops.slice();broken[99]={...broken[99],...wrong};
  assert.throws(()=>auditWarpDma(broken,images,trace(rows)),/Warp (LCD|DMA)/);
 }
 assert.throws(()=>auditWarpDma(stops,images,trace(rows.filter((_,i)=>i!==99))),/DMA/);
 for(const lines of [['59:1',...rows],['59:0',...rows.slice(1)],['59:0','59:0',...rows],['59:0',...rows.slice(0,49),...rows.slice(50)]]){
  assert.throws(()=>auditWarpDma(raw,images,trace(lines),prior),/DMA/);
 }
});

test('the live climb pauses D219 at the first battle before trigger 66 or revival',()=>{
 const state=party(),original=Buffer.from(state);
 const opening=xandeOpening(data,g,state),full=xandeTrace(data,g,state);
 assert.deepEqual(opening.site,full.sites[0]);
 assert.deepEqual(opening.pages,[full.pages[0]]);
 assert.deepEqual(opening.audio,full.scene.audio.slice(0,opening.audio.length));
 assert.deepEqual(state,original);
});

test('the Eureka return spin expires before 377, which starts a separate spin on defeat',async()=>{
 const {stateCpu,segment}=await import('../tools/state-source.mjs');
 const {scriptState}=await import('../tools/story-field-audit.mjs');
 const {decodeEvent}=await import('../tools/registry-core.mjs');
 const ops=decodeEvent(data,data.readUInt16LE(0x58610+2*172)).commands;
 const before=party();before[47]|=64;
 const c=stateCpu(data);c.banks=[58,59,62,63];c.m.set(before,0x6000);
 for(let i=1;i<=64;i++){
  segment(c,0xd8f4,0xd91d);
  if(i===48||i===63)assert.equal(c.m[0x602f]&64,64);
 }
 const afterXande=Buffer.from(c.m.subarray(0x6000,0x6400));
 assert.equal(afterXande[47]&64,0);
 const {sites,revived}=xandeTrace(data,g,before,{afterXande});
 const entry=sites[1].state;
 assert.equal(entry[47]&64,0);
 const resumed=scriptState(data,{fieldWorld:3},entry,[ops[49]]);
 assert.equal(resumed[47]&64,64);
 assert.deepEqual(xandeTrace(data,g,before,{afterXande,afterCloud:resumed}).revived,revived);
 assert.equal(revived[47]&64,0);
});

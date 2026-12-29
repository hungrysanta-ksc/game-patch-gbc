import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {input} from '../tools/source.mjs';
import {sourceInitialState} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {parseTsv} from '../tools/korean-text.mjs';
import {eventTextHeader,eventLines} from '../tools/battle-victory-source.mjs';
import {dogaText} from '../tools/doga-text.mjs';
import {sleepPalette} from '../tools/ur-town.mjs';
import {saroniaHeader} from '../tools/saronia-source.mjs';
import {flightDmaPage} from '../tools/division-route.mjs';
import {homecoming} from '../tools/homecoming-source.mjs';

const {data,local}=await input(),{groups:g}=makeMapAssets(data,{verify:false});
const state=sourceInitialState(data);
state[8]=3;state[16]=8;state[181]&=127;
state[37]|=8; // Saronia castle's conditional song (E8CE, flag 43)
state[12]=250;state[13]=87; // C966 restores the camera, not the airship's last location
const tour=homecoming(data,g,state);
const commands=decodeEvent(data,data.readUInt16LE(0x58610+2*101)).commands.filter(v=>v.offset>=0x5af85);

test('CB, CA and FE fly through both world pages without losing the event PC',()=>{
 assert.deepEqual(tour.flights.map(s=>[s.pc,s.vehicle,s.world,...s.position]),[
  [0x2f8c,7,3,158,62],[0x303d,6,0,1,94],[0x307a,6,0,86,65],
  [0x30d3,6,0,86,65],[0x30fa,6,0,95,41]
 ]);
 assert.deepEqual(tour.rooms.map(s=>[s.world,s.outside?-1:s.map]),[
  [3,-1],[3,255],[3,253],[3,255],[3,26],[3,-1],[0,-1],
  [0,255],[0,-1],[0,254],[0,-1],[0,255],[0,-1],[0,253]
 ]);
 assert.equal(tour.moves.filter(m=>m.outside).length,411);
 assert.equal(tour.moves.filter(m=>!m.outside).length,33);
 assert.equal(tour.rooms[6].pc,0x303d);
 assert.deepEqual(tour.blocking,[{pc:0x3019,d:8,position:[5,5],slot:7}]);
 assert.deepEqual(tour.pages[4].position,[5,5]);
 const other=Buffer.from(state);other[12]=3;other[13]=23;other[37]&=~8;
 const alt=homecoming(data,g,other);
 assert.deepEqual(alt.flights[1].position,[10,30]);
 assert.deepEqual(alt.flights[2].position,tour.flights[2].position);
 assert.equal(alt.audio.filter(([op])=>op===2)[4][1],46);
});

test('F4 and F5 switch flag pages at C966 while party and inventory stay intact',()=>{
 const expected=Buffer.from(state);
 for(const {op,operand,offset} of commands)if(op===244||op===245){
  const bank=offset<0x50010+0xb03d?160:128,k=bank+(operand>>3),mask=1<<(operand&7);
  if(op===244)expected[k]|=mask;else expected[k]&=~mask;
 }
 assert.deepEqual(tour.state,expected);
 assert.deepEqual(tour.pages.map(p=>p.actors.length),[5,4,4,4,4,3,3,3,4,4,4,1,9,11,11,11]);
 assert.deepEqual(tour.pages[11].actors,[[2,65,8,5,65]]);
 const crowd=tour.pages.at(-1);
 assert.deepEqual(crowd.position,[16,26]);
 assert.deepEqual(crowd.actors.map(a=>a.slice(2,4)),[
  [17,26],[16,25],[17,25],[16,24],[15,25],[15,26],[16,27],[17,24],[18,26],[18,25],[17,27]
 ]);
 assert.equal(tour.pc,0x316b);
});

test('A006, E8CE, B58F and B71C retain the vehicle sounds, all shakes and final fade',()=>{
 assert.equal(tour.audio.length,128);
 assert.equal(tour.audio.filter(([op,arg])=>op===7&&arg===88).length,94);
 assert.deepEqual(tour.audio.filter(([op])=>op===2).map(([,song])=>song),
  [35,33,6,33,5,10,10,33,10,31,10,33,10,31]);
 assert.deepEqual(tour.audio.at(-1),[6,125]);
 const {cuts,bytes}=sleepPalette(data,253),header=saroniaHeader(data);
 assert.deepEqual(header.match(/home_palette\[\]=\{(.*?)\}/)[1].split(',').map(Number),[...bytes.subarray(0,cuts[0]*32)]);
});

test('The sixteen distinct F1 calls include D1 and end in FE then FD',async()=>{
 const ids=tour.pages.map(p=>p.id);
 assert.deepEqual(ids,commands.filter(v=>v.op===241).map(v=>v.operand));
 assert.deepEqual(ids.slice(-2),[254,253]);assert.equal(ids[6],209);
 const header=await eventTextHeader(local.text,true,data,true);
 const story=parseTsv(await fs.readFile(local.text.translationDir+'/story_mes_ko.txt','utf8'));
 const rows=new Map(dogaText(story));
 for(const id of ids){
  assert.equal([...header.matchAll(new RegExp('\\{'+id+',\\d+,\\d+\\}','g'))].length,1);
  const value=eventLines(rows.get(id));
  assert.ok(!value.includes('(PC')&&value.split('\n').every(row=>row.length<=18));
 }
 for(const name of ['루네스','아르크','레피아','잉구스'])assert.ok(rows.get(252).includes(name));
});

test('A final FC DMA stop needs every byte of the last two pages and both earlier frames',()=>{
 const pages=Array.from({length:4},(_,i)=>({
  clock:(254+i)&255,field:'00'.repeat(80),oam:Buffer.alloc(160,0x10+i).toString('hex')
 }));
 const [z,a,b,c]=pages,live=c.oam.slice(0,24)+b.oam.slice(24);
 const visible=[z.oam,a.oam,live];
 assert.equal(flightDmaPage(pages,pages,visible,live),b);
 assert.equal(flightDmaPage(pages,pages.slice(1),visible,live),undefined);
 assert.equal(flightDmaPage(pages,pages,[a.oam,z.oam,live],live),undefined);
 for(const invalid of [b.oam,c.oam,live.slice(0,-2)+'ff',b.oam.slice(0,24)+c.oam.slice(24)])
  assert.equal(flightDmaPage(pages,pages,[z.oam,a.oam,invalid],invalid),undefined);
 c.clock++;
 assert.equal(flightDmaPage(pages,pages,visible,live),undefined);
 c.clock--;
 a.field='01'+a.field.slice(2);
 assert.equal(flightDmaPage(pages,pages,visible,live),undefined);
});

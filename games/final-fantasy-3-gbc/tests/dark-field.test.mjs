import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {sourceInitialState} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {summitTrigger} from '../tools/tower-mirror-source.mjs';
import {storyHeader} from '../tools/story-field-source.mjs';
import {darkGuardians,darkFloors} from '../tools/encounter-catalog.mjs';
import {darkTrace} from '../tools/dark-source.mjs';

const {data}=await input(),{groups:g}=makeMapAssets(data,{verify:false});
const rooms=darkGuardians(data);
function party(){
 const state=sourceInitialState(data);
 state[8]=3;
 return state;
}
test('205 fans out through four E2AF stairs, preserving the distinct central exit and 918A selectors',()=>{
 const header=storyHeader(data,true,true);
 const rows=k=>[...header.split(k+'[][')[1].split(';')[0].matchAll(/\{([\d,]+)\}/g)].map(m=>m[1].split(',').map(Number));
 const maps=rows('story_maps'),steps=rows('mirror_steps');
 assert.deepEqual(maps.filter(([w,id])=>w===3&&darkFloors.includes(id)).map(r=>r.slice(1,3)),darkFloors.map(m=>[m,10]));
 assert.deepEqual(rows('story_doors').filter(([w,id])=>w===3&&darkFloors.includes(id)),[
  [3,205,3,2,206],[3,205,29,2,210],[3,205,16,6,216],[3,205,3,22,211],[3,205,29,22,212],
  [3,206,1,1,220],[3,210,15,11,221],[3,211,17,28,222],[3,212,31,11,223]]);
 for(const {map,event,trigger} of rooms){
  assert.equal(maps.filter(([w,id,rate])=>w===3&&id===map&&!rate).length,1);
  assert.deepEqual(steps.filter(([id])=>id===map),[[map,10,13,trigger,event]]);
 }
});
test('D219 sets the encounter switch before F7 and hides four copies only on return, independently of the warrior',()=>{
 for(const [i,{formation,resumeOffset}] of rooms.entries()){
  const state=party(),fight=Buffer.from(state);
  fight[39]|=8<<i;
  const afterBattle=Buffer.from(fight);
  afterBattle[268]=i+1;afterBattle[304]=i;
  const q=darkTrace(data,g,state,i,{afterBattle});
  assert.deepEqual(q.sites,[{formation,pc:resumeOffset-0x58010,state:fight}]);
  const won=Buffer.from(afterBattle);won[182]&=~(1<<i);
  assert.deepEqual(q.victory,won);
  assert.equal(summitTrigger(data,g,won,220+i,10,13).m[108],0);
  const freed=Buffer.from(won);freed[43]|=8<<i;
  assert.deepEqual(q.saved,freed);
  assert.deepEqual(q.pages.map(p=>p.id),[80+2*i,81+2*i]);
  assert.deepEqual(q.audio,[[7,92],[2,54],[7,89],[7,89],[7,89]]);
  const objects=[[4,[201,208,209,210][i],10,7,[201,208,209,210][i]],[5,188,10,6,188]];
  assert.deepEqual(q.scene.actors,objects);
  assert.deepEqual(q.release.pages[0].actors,[...objects,[6,180,10,9,180]]);
  assert.deepEqual(q.release.actors,objects);
  assert.deepEqual(q.revisit,{actors:objects,dialogue:775});
 }
});
test('Each chamber can be cleared in any order without replaying a previous encounter',()=>{
 const visit=(s,left)=>{
  if(!left.length){
   assert.equal(s[39]&120,120);assert.equal(s[43]&120,120);assert.equal(s[182]&15,0);return 1;
  }
  return left.reduce((n,i)=>n+visit(darkTrace(data,g,s,i).saved,left.filter(j=>j!==i)),0);
 };
 assert.equal(visit(party(),[0,1,2,3]),24);
});
test('9319 on floor 217 checks the four F7 switches, separately from all four first conversations',()=>{
 const state=party();
 for(let fights=0;fights<16;fights++)for(const talks of [0,15]){
  state[39]=(state[39]&135)|(fights<<3);state[43]=(state[43]&135)|(talks<<3);
  const {m}=summitTrigger(data,g,state,217,16,7);
  assert.equal(m[0x72]+256*m[0x73],data.readUInt16LE(0x58610+2*(fights===15?101:102)));
 }
});

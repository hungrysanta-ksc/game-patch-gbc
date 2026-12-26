import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {eventLines} from '../tools/battle-victory-source.mjs';
import {sourceInitialState} from '../tools/state-source.mjs';
import {storySites,storyHeader,worldExit} from '../tools/story-field-source.mjs';
import {storyTrace,scriptState,auditRevisit} from '../tools/story-field-audit.mjs';

test('NPC visibility, unconditional event, map terrain and formation page are separate',async()=>{
 const {data}=await input();
 assert.deepEqual(storySites(data).map(s=>[s.fieldWorld,s.map,s.npc,s.event,s.text,s.background,s.formation]),[
  [0,139,177,142,744,78,83],[3,237,154,167,969,85,365]
 ]);
 const rom=Buffer.from(data);
 rom[storySites(data)[0].offset]=0xff;
 assert.throws(()=>storySites(rom));
});
test('Original F6 needs room before dialogue, and only Amon replaces a reservation',async()=>{
 const {data}=await input();
 for(const site of storySites(data)){
  const {before,after}=storyTrace(data,site);
  const s=sourceInitialState(data),full=Buffer.from(s);full.fill(1,192,256);
  assert.deepEqual(scriptState(data,site,full,before),full);
  const nearlyFull=Buffer.from(full);
  nearlyFull[200]=site.reserve;nearlyFull[232]=98;
  const max=scriptState(data,site,nearlyFull,before);
  assert.equal(max[232],99);
  assert.deepEqual(scriptState(data,site,max,before),max);
  const start=scriptState(data,site,s,before);
  assert.deepEqual([start[192],start[224]],[site.reserve,1]);
  const end=scriptState(data,site,start,after);
  assert.deepEqual([end[192],end[224]],[site.world?64:158,1]);
  assert.equal(!!(end[(site.world?160:128)+(site.npc>>3)]&(1<<(site.npc&7))),!site.world);
 }
});
test('Revisiting checks source rewards, independent of ordinary fight gains and inventory consolidation',async()=>{
 const {data}=await input();
 for(const site of storySites(data)){
  const {before,after}=storyTrace(data,site),s=sourceInitialState(data);
  s[32]|=8;s[47]|=2;s[179]&=254;
  const done=scriptState(data,site,scriptState(data,site,s,before),after);
  const moved=Buffer.from(done);
  moved[28]++;moved[193]=moved[192];moved[192]=0;
  moved[225]=moved[224];moved[224]=0;
  const audit=(a,b)=>auditRevisit(site,s,done,a,b);
  assert.deepEqual(audit(moved,moved),{item:site.world?64:158,quantity:1});
  const duplicate=Buffer.from(moved);duplicate[225]++;
  assert.throws(()=>audit(duplicate,duplicate),/one event reward/);
  const paid=Buffer.from(moved);paid[28]++;
  assert.throws(()=>audit(moved,paid),/second interaction/);
  const reopened=Buffer.from(moved);
  if(site.world)reopened[179]|=4;else reopened[47]|=2;
  assert.throws(()=>audit(reopened,reopened),/hidden|absent/);
 }
});
test('18 cells preserve authored breaks and keep punctuation with its word',()=>{
 assert.equal(eventLines('123456789012345678!'), '12345678901234567\n8!');
 assert.equal(eventLines('1234567890123456 78!\\n9<P>'), '1234567890123456\n78!\n9');
});
test('Hein closes both castle entrances and exits via forest and floating continent',async()=>{
 const {data}=await input(),site=storySites(data)[0],s=sourceInitialState(data);
 s[32]|=8;s[47]|=2;
 const {after,texts,sound}=storyTrace(data,site),end=scriptState(data,site,s,after);
 assert.equal((end[32]&8)|(end[47]&2),0);
 assert.equal(end[35]&2,2);
 assert.deepEqual(texts,[169,170,171,172,162,163]);
 assert.deepEqual(sound.slice(-3),[[7,20],[2,30],[8,127]]);
 const w=worldExit(data);
 assert.deepEqual([w.index,w.x,w.y,w.tiles.length,w.graphics.length],[13,41,66,1024,4096]);
 assert.equal(w.collision[w.tiles[16*32+16]*2]&1,0);
 assert.match(storyHeader(data),/STORY_EXIT 13/);
});

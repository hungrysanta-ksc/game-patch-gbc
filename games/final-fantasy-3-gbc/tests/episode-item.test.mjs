import test from 'node:test';
import assert from 'node:assert/strict';
import {input,hash} from '../tools/source.mjs';
import {extractText} from '../tools/text-source.mjs';
import {sourceInitialState} from '../tools/state-source.mjs';
import {itemCatalog} from '../tools/rpg-catalog.mjs';
import {makerProject} from '../tools/maker-project.mjs';
import {compileDraft,episodeArgs,episodeSlot,validateEpisodeSlot} from '../tools/episode-item.mjs';

const {data}=await input(),digest=hash(data),db=itemCatalog(data);
for(const i of db.items)i.reviewed=true;
const maker=makerProject(db),font=new Map([['가',0x120]]);
const draft=(name='가가 가가',id=168)=>maker.save([maker.edit('draft:one','item:166','item:'+id,name)]);
test('episode linking is explicit, deterministic and leaves the base and editor IDs intact',()=>{
 assert.equal(episodeArgs([]),null);
 assert.equal(episodeArgs(['--project','new.json']),'new.json');
 for(const a of [[],['--dungeon'],['one','--project','two']])assert.throws(()=>episodeArgs(['--project',...a]));
 const before=structuredClone(db);
 for(const p of maker.presets){
  const project=draft('가가 가가',p.id),linked=compileDraft(db,project,font);
  assert.deepEqual(compileDraft(db,JSON.parse(JSON.stringify(project)),font),linked);
  assert.equal(linked.slot,87);assert.equal(linked.presetId,p.id);
  assert.equal(linked.spell,p.spell);assert.equal(linked.width,35);
  assert.equal(maker.preview(project.edits[0]).slot,null);
 }
 assert.deepEqual(db,before);assert.equal(hash(data),digest);
});
test('episode rejects stale, colliding, multiple and unrenderable drafts',()=>{
 const p=draft(),e=p.edits[0];
 assert.throws(()=>compileDraft(db,{...p,romSha256:'stale'},font),/revision/);
 assert.throws(()=>compileDraft(db,{...p,edits:[{...e,presetRevision:'stale'}]},font),/충돌/);
 for(const edits of [[],[e,{...e,key:'draft:two'}]])assert.throws(()=>compileDraft(db,{...p,edits},font),/one draft/);
 assert.throws(()=>compileDraft(db,draft('가나'),font),/glyph/);
 assert.throws(()=>compileDraft(db,draft('가'.repeat(7)),font),/49px/);
 assert.equal(compileDraft(db,draft('가'.repeat(6)),font).width,48);
 for(const extra of [{id:episodeSlot},{name:e.name}])assert.throws(()=>compileDraft({...db,items:[...db.items,extra]},p,font),/collision/);
});
test('slot checks bind raw source, reviewed translation, starting equipment and bag',()=>{
 const entries=extractText(data,{verify:false}).entries,state=sourceInitialState(data);
 const id=episodeSlot,row={id,reviewed:true,sourceSha256:entries[0x400+id].sha256,ko:''};
 const check=(s,b=row)=>validateEpisodeSlot(data,entries,{entries:{[id]:b}},s);
 check(state);
 for(const edit of [{ko:'가'},{reviewed:false},{sourceSha256:'stale'}])assert.throws(()=>check(state,{...row,...edit}),/collision/);
 for(const at of [192,223,224,515,512+3*64+5]){
  const changed=Buffer.from(state);changed[at]=id;
  assert.throws(()=>check(changed),/collision/);
 }
 assert.equal(hash(data),digest);
});

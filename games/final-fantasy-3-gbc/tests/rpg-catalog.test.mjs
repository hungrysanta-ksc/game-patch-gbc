import test from 'node:test';
import assert from 'node:assert/strict';
import {input,hash} from '../tools/source.mjs';
import {itemCatalog,liveItemIds,liveItemMacro,itemTarget} from '../tools/rpg-catalog.mjs';
import {makerProject} from '../tools/maker-project.mjs';

const {data}=await input(),digest=hash(data),db=itemCatalog(data);
test('complete item-use populations and reverse references without private names',()=>{
  assert.deepEqual(db.summary,{slots:134,weapons:86,itemSlots:48,checks:5632,references:49,
    linkedSpells:37,effects:12,targetChecks:115,reviewed:0,partyRenderers:6});
  const users=db.effects.flatMap(g=>g.users);
  assert.equal(new Set(users).size,49);
  for(const i of db.items){
    assert.equal(i.normalPlay,'unverified');
    assert.equal(users.includes(i.key),i.spell!==null);
    if(i.spell===null)continue;
    const s=db.spells[i.spell],g=db.effects.find(g=>g.id===s.effect);
    assert.ok(g.users.includes(i.key)&&g.spells.includes(s.id)&&s.users.includes(i.key));
    assert.deepEqual(i.target,s.target);
  }
  assert.ok(db.effects.find(g=>g.id===0).users.includes('item:196'));
  assert.equal(hash(data),digest);
});
test('menu FF is indexed before weapon mask; 7F is not an executable spell',()=>{
  const ff=db.items.filter(i=>i.raw===255);
  assert.equal(ff.length,9);
  for(const row of ff){
    assert.equal(row.spell,null);
    assert.equal(row.menuProperty,32);
    assert.equal(row.target.input,'no-cursor');
  }
  assert.equal(db.items.filter(i=>i.target.input==='automatic-enemies').length,2);
  assert.deepEqual(itemTarget(176),{input:'cursor',initial:'party',selectorFlags:2});
  assert.equal(db.items.find(i=>i.id===168).jobs.length,22);
});
test('generated C and UI share a fail-closed capability list',()=>{
  const ids=liveItemIds(data);
  assert.deepEqual(ids,[166,167,168,170,174,175]);
  assert.deepEqual(db.items.filter(i=>i.partyRenderer).map(i=>i.id),ids);
  assert.deepEqual([...liveItemMacro(data).matchAll(/==(\d+)/g)].map(m=>Number(m[1])),ids);
  const bad=Buffer.from(data);
  bad[db.spells[64].source.offset+6]^=1;
  assert.throws(()=>liveItemIds(bad),/linkage/);
});
test('draft can change the linked action without changing the base or reserving a real slot',()=>{
  const base=structuredClone(db);
  for(const i of base.items)i.reviewed=true;
  const maker=makerProject(base);
  const row=maker.edit('draft:new','item:168','item:166','Test');
  const saved=JSON.stringify(maker.save([row]));
  const imported=structuredClone(base);
  imported.items.reverse();
  const again=makerProject(imported);
  assert.deepEqual(again.restore(JSON.parse(saved)),[row]);
  const draft=again.preview(row);
  assert.equal(draft.slot,null);
  assert.equal(draft.spell,63);
  assert.equal(draft.effect,24);
  assert.equal(base.items.find(i=>i.id===168).spell,64);
  assert.throws(()=>maker.save([row,row]),/중복/);
  assert.throws(()=>maker.edit('item:166',row.base,row.preset,'bad'),/ID/);
  assert.throws(()=>maker.edit('draft:x',row.base,'item:169','bad'),/미지원/);
  assert.throws(()=>maker.edit('draft:x','weapon:1',row.preset,'bad'),/아이템/);
  assert.throws(()=>makerProject(db).restore(JSON.parse(saved)),/미지원/);
  imported.items.find(i=>i.id===166).revision='changed';
  assert.throws(()=>again.restore(JSON.parse(saved)),/충돌/);
  assert.deepEqual(maker.restore(maker.save([])),[]);
  assert.equal(hash(data),digest);
});

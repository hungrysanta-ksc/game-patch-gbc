import test from 'node:test';
import assert from 'node:assert/strict';
import {input,hash} from '../tools/source.mjs';
import {itemCatalog,sharedCalls,liveItemIds,liveItemMacro,itemTarget} from '../tools/rpg-catalog.mjs';
import {sourceAutoTargets,sourceTarget,targetEnvironment,sourceMagicTargetMode} from '../tools/battle-select-source.mjs';
import {makerProject} from '../tools/maker-project.mjs';

const {data}=await input(),digest=hash(data),db=itemCatalog(data);
test('complete item-use populations and reverse references without private names',()=>{
  assert.deepEqual(db.summary,{slots:134,weapons:86,itemSlots:48,checks:5632,references:49,
    linkedSpells:37,effects:12,targetChecks:115,reviewed:0,partyRenderers:7});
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
test('original outer edge selects only permitted sides, mirrored on back attack',()=>{
  const calls=sharedCalls(data);
  assert.deepEqual(calls.find(c=>c.id===43),{id:43,spell:49,side:'both'});
  assert.deepEqual(db.items.filter(i=>i.sharedTarget).map(i=>i.id).sort((a,b)=>a-b),[4,18,20,22,26,43,177,178,179,180,181,182,183,184,187,193,194,195]);
  for(const back of [false,true])for(const {id,spell} of [...calls.filter(c=>c.side!=='enemy'),{id:166,spell:63}]){
    const party=id===20||id===166,env=targetEnvironment(data,0,255,back);
    const flags=sourceMagicTargetMode(data,spell).flags;
    let t=sourceTarget(data,env,Buffer.alloc(11),flags,{begin:true});
    if(party)assert.equal(t[1],0x88);
    for(let i=0;i<4;i++)t=sourceTarget(data,env,t,party!==back?128:64);
    const accepted=sourceTarget(data,env,t,1),cancelled=sourceTarget(data,env,t,2);
    assert.deepEqual([...accepted.subarray(7,9)],id===166?[128,0]:id===18?[64,128]:party?[240,64]:[255,192]);
    assert.deepEqual([...cancelled.subarray(7,9)],[0,0]);
  }
});
test('B9F0 chooses all living enemies, including jumping slots, before execution',()=>{
 const records=Buffer.alloc(768);
 for(let mask=0;mask<256;mask++){
  for(let i=0;i<8;i++){
   records[257+i*64]=mask&(128>>i)?0:i%2?64:128;
   records[258+i*64]=1;
  }
  assert.deepEqual([...sourceAutoTargets(data,records)],[mask,192]);
 }
 assert.deepEqual(db.items.filter(i=>i.target.input==='automatic-enemies').map(i=>[i.id,i.sharedTarget]),[[183,'enemy'],[187,'enemy']]);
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
  assert.deepEqual(ids,[166,167,168,169,170,174,175]);
  assert.deepEqual(db.items.filter(i=>i.partyRenderer).map(i=>i.id),ids);
  assert.deepEqual([...liveItemMacro(data).split('\n')[0].matchAll(/==(\d+)/g)].map(m=>Number(m[1])),ids);
  const bad=Buffer.from(data);
  bad[db.spells[64].source.offset+6]^=1;
  assert.throws(()=>liveItemIds(bad),/linkage/);
});
test('Phoenix Down is a single party Life caller, not a shared or enemy item',()=>{
  const item=db.items.find(i=>i.id===169),spell=db.spells[item.spell];
  assert.deepEqual([item.spell,spell.effect,spell.body,spell.itemKernel],[25,5,5,'status']);
  assert.deepEqual(item.target,{input:'cursor',initial:'party',selectorFlags:2});
  assert.doesNotMatch(liveItemMacro(data).split('\n').slice(1).join('\n'),/==169\b/);
  for(const part of [3,4,5,6]){
    const bad=Buffer.from(data);
    bad[spell.source.offset+part]^=1;
    assert.throws(()=>liveItemIds(bad),/linkage 169/);
  }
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
  const life=maker.preview(maker.edit('draft:life',row.base,'item:169','Life'));
  assert.deepEqual([life.spell,life.effect,life.body],[25,5,5]);
  assert.throws(()=>maker.edit('draft:x',row.base,'item:171','bad'),/미지원/);
  assert.throws(()=>maker.edit('draft:x','weapon:1',row.preset,'bad'),/아이템/);
  assert.throws(()=>makerProject(db).restore(JSON.parse(saved)),/미지원/);
  imported.items.find(i=>i.id===166).revision='changed';
  assert.throws(()=>again.restore(JSON.parse(saved)),/충돌/);
  assert.deepEqual(maker.restore(maker.save([])),[]);
  assert.equal(hash(data),digest);
});

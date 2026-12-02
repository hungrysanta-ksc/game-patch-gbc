import test from 'node:test';import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {C,statusCastSeed,statusCastTables,sourceStatusCast} from '../tools/battle-status-cast-source.mjs';
import {R,sourceResult} from '../tools/battle-result-source.mjs';
const at=828;
test('bounded original properties identify 29 status-effect attacks and 15 consumable mappings',async()=>{
 const {data}=await input(),t=statusCastTables(data);assert.equal(t.properties.length,920);assert.equal(t.ids.length,29);assert.equal([...t.itemSpells].filter(id=>t.ids.includes(id)).length,15);
});
test('ordinary spells exclude stone/dead/jump before any hit RNG',async()=>{
 const {data}=await input();for(const [a,b]of [[64,0],[128,0],[0,1],[104,32]]){const s=statusCastSeed(data,8);s[65]=a;s[66]=b;const r=sourceStatusCast(data,s);assert.equal(r.state[at+C.mask],0);assert.equal(r.state[at+C.hit],0);assert.deepEqual([...r.counters],[17,0,239]);assert.equal(r.state.readUInt16LE(67),90);}
});
test('Soft uses the first selected record for the entire target exception',async()=>{
 const {data}=await input();let s=statusCastSeed(data,18,{actor:4,mask:192});s[1]=64;s[65]=128;let r=sourceStatusCast(data,s);assert.equal(r.state[at+C.mask],192);
 s[1]=128;s[65]=64;r=sourceStatusCast(data,s);assert.equal(r.state[at+C.mask],0);assert.deepEqual([...r.counters],[17,0,239]);
});
test('Soft preserves poison/confusion; Heal stone+confusion is ineffective',async()=>{
 const {data}=await input();for(const id of [18,11]){const s=statusCastSeed(data,id);s[65]=66;s[66]=32;const r=sourceStatusCast(data,s);assert.equal(r.state[at+C.hit],id===18?64:0);assert.equal(r.state[65],id===18?2:66);assert.equal(r.state[66],32);}
});
test('Life restores HP without cleansing prior persistent or temporary ailments',async()=>{
 const {data}=await input();const s=statusCastSeed(data,4);s[65]=0x8e;s[66]=0x26;s.writeUInt16LE(0,67);const r=sourceStatusCast(data,s);assert.equal(r.state[65],14);assert.equal(r.state[66],38);assert.equal(r.state.readUInt16LE(67),100);assert.equal(r.state.readUInt16LE(at+C.numbers+2),0x8064);
 const committed=sourceResult(data,r.state.subarray(0,828),0,r.counters);assert.equal(committed.state[65],14);assert.equal(committed.state[66],38);
});
test('item multipliers bypass caster silence/toad; magic keeps original restriction messages',async()=>{
 const {data}=await input(),t=statusCastTables(data);const item=0xaa,id=t.itemSpells[item-152],s=statusCastSeed(data,id,{item});s[1]=48;s[65]=64;
 const r=sourceStatusCast(data,s);assert.equal(r.state[65],0);assert.equal(r.state[at+C.effect],20);assert.deepEqual([...r.counters],[17,0,239]);
 const magic=statusCastSeed(data,18);magic[1]=48;const m=sourceStatusCast(data,magic);assert.equal(m.state[at+C.effect],24);assert.equal(m.state[at+C.messages],83);assert.equal(m.state[44],magic[44]);assert.deepEqual([...m.counters],[17,0,239]);
});
test('resistance and boss gates precede status application without invented immunity',async()=>{
 const {data}=await input();for(const [boss,resist]of [[128,0],[0,64]]){const s=statusCastSeed(data,8,{enemy:true});s[R.flags]=boss;s[5*64+36]=resist;s[5*64+19]=0;const r=sourceStatusCast(data,s);assert.equal(r.state[at+C.hit],0);assert.equal(r.state[R.targetStatus+2],0);assert.equal(r.state.readUInt16LE(5*64+3),90);}
});
test('unsupported effects and unresolved confusion fail without mutations or RNG',async()=>{
 const {data}=await input();for(const edit of [s=>s[2]=32,s=>s[1]=64,s=>s[at+4]=0]){const s=statusCastSeed(data);edit(s);const r=sourceStatusCast(data,s);assert.equal(r.ok,0);assert.deepEqual(r.state,s);assert.deepEqual([...r.counters],[17,0,239]);}
});

import test from 'node:test';import assert from 'node:assert/strict';
import {relocateField,checkSceneLayout,checkRegionalReference,overlayBase,commonModules,fieldModules,battleModules} from '../tools/scene-link-layout.mjs';
function banks(){const d=Buffer.alloc(16384),a=Buffer.alloc(16384,0x55),b=Buffer.alloc(16384,0xa7);d[0]=16;d.writeUInt16LE(16368,1);d.writeUInt16LE(16,3);d[5]=17;d.writeUInt16LE(3,6);d.writeUInt16LE(123,8);return new Map([[12,d],[16,a],[17,b]]);}
test('relocation changes every generated descriptor bank and no payload/offset/length bytes',()=>{
 const source=banks(),before=Buffer.from(source.get(12)),r=relocateField(source,[1,1],[0,5]);assert.equal(r.entries,2);assert.equal(r.changedBytes,2);assert.deepEqual(source.get(12),before);
 assert.equal(r.banks.get(12)[0],80);assert.equal(r.banks.get(12)[5],81);r.banks.get(12)[0]=16;r.banks.get(12)[5]=17;assert.deepEqual(r.banks.get(12),before);
 assert.deepEqual(r.banks.get(80),source.get(16));assert.deepEqual(r.banks.get(81),source.get(17));
});
test('relocation refuses missing banks, bank overflow, malformed groups and extent overrun',()=>{
 for(const edit of [b=>b.delete(16),b=>b.get(12)[0]=255,b=>b.get(12).writeUInt16LE(17,3),b=>b.get(12).writeUInt16LE(0,3)]){const b=banks();edit(b);assert.throws(()=>relocateField(b,[1,1],[0,5]));}
 assert.throws(()=>relocateField(banks(),[1,1],[0,6]));
});
function layout(){return {s__HEAP:0xca71,s__FF3_FIELD:overlayBase,l__FF3_FIELD:978,s__FF3_BATTLE:overlayBase,l__FF3_BATTLE:1355,s__INITIALIZER:0x3f00,l__INITIALIZER:43,l__CODE_74:2000,_ff3_game_state:0xc100,_ff3_state:0xc500,_native_queue:0xc600,_native_consumed:0xc580,_memory_bridge:0xc590,_scene_arena_owner:0xc0b0,_scene_video_owner:0xc0b1,_item_video_active:0xc0b2};}
test('Split reference arenas cannot relax current cartridge layout checks',()=>{
 const old={...layout(),s__HEAP:0xca64,s__FF3_FIELD:0xca80,s__FF3_BATTLE:0xca80,l__FF3_FIELD:1014,l__FF3_BATTLE:1408};
 assert.equal(checkRegionalReference(old).fixedEnd,0xd000);
 assert.throws(()=>checkSceneLayout(old),/Explicit shared/);
 assert.throws(()=>checkRegionalReference({...old,s__FF3_FIELD:0xca81}),/Explicit shared/);
 assert.throws(()=>checkRegionalReference({...old,l__FF3_BATTLE:1409}),/reference sizes/);
});
test('combined layout keeps common state disjoint and budgets both live and suspended data',()=>{
 const r=checkSceneLayout(layout());assert.equal(r.fixedFree,21);assert.equal(r.suspensionBytes,4050);
 assert.deepEqual(checkSceneLayout({...layout(),l__FF3_FIELD:1024}).suspensionBytes,4096);
});
test('combined layout rejects every RAM/ROM ownership boundary crossing',()=>{
 for(const edit of [{s__HEAP:overlayBase+1},{s__FF3_BATTLE:overlayBase+1},{l__FF3_FIELD:1025},{l__FF3_BATTLE:0x600},{l__CODE_74:16385},{s__INITIALIZER:0x4000},{_native_queue:overlayBase},{_item_video_active:overlayBase}])assert.throws(()=>checkSceneLayout({...layout(),...edit}));
 const bad=layout();delete bad.l__FF3_FIELD;assert.throws(()=>checkSceneLayout(bad));
 assert.throws(()=>checkSceneLayout({...layout(),_malloc:0x1234}));
});
test('paired HP and five labels live outside both DMA pages and stack guards',()=>{
 const paired={...layout(),_ff3_merchant:1,_effect_members:0xd380,_status_source:0xd4c0,_terrain_pixels:0xd500,
  _party_oam0:0xdc00,_party_oam1:0xdd00,_live_ui_hp:0xdcb0,_live_ui_lengths:0xdcec,_live_ui_words:0xdda0};
 assert.deepEqual(checkSceneLayout(paired),checkSceneLayout(layout()));
 for(const key of ['_party_oam0','_party_oam1','_live_ui_hp','_live_ui_lengths','_live_ui_words'])
  for(const value of [undefined,paired[key]-1,paired[key]+16])
   assert.throws(()=>checkSceneLayout({...paired,[key]:value}),/WRAM1 battle UI/);
});
test('each linked runtime module has one reviewed DATA lifetime',()=>{
 const all=[...commonModules,...fieldModules,...battleModules];assert.equal(new Set(all).size,all.length);
 for(const n of ['platform','audio-native','memory','text-vblank','scene-video','scene-memory'])assert.ok(commonModules.includes(n));
 for(const n of ['field-objects','npc-dialogue','text-window'])assert.ok(fieldModules.includes(n));
 for(const n of ['battle-party-video','battle-animation-video','battle-live-ui'])assert.ok(battleModules.includes(n));
});
test('paired freeze builders move together while VBlank DMA remains fixed',()=>{
 const s={...layout(),_ff3_wipe_batch:0x2200,_ff3_text_dma_begin:0x900,_ff3_text_rom_dma_begin:0xa00,
  _ff3_text_wram_dma_begin:0xb00,_ff3_text_video_init:0x1800,
  _ff3_text_frozen_patterns:0x494000,_ff3_text_restore_map:0x49405b};
 checkSceneLayout(s);
 for(const [name,value] of Object.entries(s))if(name.startsWith('_ff3_text_')||name==='_ff3_wipe_batch')
  assert.throws(()=>checkSceneLayout({...s,[name]:value<0x4000?0x494000:0x2000}),/Freeze builder|DMA entry/);
});

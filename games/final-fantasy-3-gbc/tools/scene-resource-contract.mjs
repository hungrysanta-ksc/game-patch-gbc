import fs from 'node:fs/promises';
import {ROOT,check,hash} from './source.mjs';

// Half-open offsets in physical WRAM banks. These are reviewed claims of
// EXISTING diagnostics, not a new allocator and not permission to use gaps.
const claim=(id,bank,begin,end,profiles,source)=>({id,bank,begin,end,bytes:end-begin,profiles,source});
export const storageClaims=[
 claim('field-suspension',7,0,4096,['scene-layout'],'src/scene-memory.c'),
 claim('live-party-records',5,0,256,['scene-layout'],'src/battle-live-party.c'),
 claim('live-battle-result',5,256,828,['scene-layout'],'src/battle-live-command.c'),
 claim('live-battle-fight',5,832,1007,['scene-layout'],'src/battle-live-command.c'),
 claim('live-battle-command',5,1008,1019,['scene-layout'],'src/battle-live-command.c'),
 claim('live-death-credit',5,1020,1024,['scene-layout'],'src/battle-live-command.c'),
 claim('live-status-cast',5,1280,1349,['scene-layout'],'src/battle-live-command.c'),
 claim('live-turn-order',5,1408,1426,['scene-layout'],'src/battle-live-command.c'),
 claim('live-enemy-plan',5,1426,1432,['scene-layout'],'src/battle-live-command.c'),
 claim('live-collection',5,1440,1495,['scene-layout'],'src/battle-live-command.c'),
 claim('live-collection-mailbox',5,1496,1500,['scene-layout'],'src/battle-live-command.c'),
 claim('live-command-menu',5,1504,1518,['scene-layout'],'src/battle-live-menu.c'),
 claim('live-item-cursor',5,1520,1534,['scene-layout'],'src/battle-live-items.c'),
 claim('live-command-uses',5,1584,1600,['scene-layout'],'src/battle-live-command.c'),
 claim('live-item-ui-backup',5,1600,2880,['scene-layout'],'src/battle-live-item-video.c'),
 claim('live-enemy-residuals',6,0,192,['scene-layout'],'src/battle-death-video.c'),
 claim('live-stone-residuals',6,1056,1312,['scene-layout'],'src/battle-live-stone.c'),
 claim('live-cell-directory',6,192,1056,['scene-layout'],'src/battle-cell-pool.c'),
 claim('field-parent-rooms',2,512,647,['scene-layout'],'src/story-field.c'),
 claim('audio-snapshots',2,0,464,['common'],'src/audio-native.c'),
 claim('effect-map-backup',3,0,1152,['effects','scene-layout'],'src/battle-effect-freeze.c'),
 claim('effect-oam-backup',3,1152,1312,['effects','scene-layout'],'src/battle-effect-freeze.c'),
 claim('effect-palette-backup',3,1312,1344,['effects','scene-layout'],'src/battle-effect-freeze.c'),
 // The B050 owner borrows the three inactive freeze backups above
 // after testing effect_signed and invalidating the cached screen.
 claim('summon-chr-tail',3,1344,1792,['scene-layout'],'src/battle-summon-family.c'),
 claim('effect-frozen-patterns',3,2816,4096,['effects','scene-layout'],'src/battle-effect-freeze.c'),
 claim('effect-dependencies',4,0,608,['effects','scene-layout'],'src/battle-effect-freeze.c'),
 claim('magic-retained-patterns',4,3280,3856,['effects','scene-layout'],'src/battle-magic-video.c'),
 claim('effect-glyph-cache',4,1408,3280,['effects','scene-layout'],'src/battle-effect-freeze.c'),
 claim('item-equipment-state',5,1024,1280,['item-atlas'],'src/battle-item-flow.inc'),
 claim('atlas-saved-keys',6,1600,1856,['item-atlas'],'src/battle-atlas.c'),
 claim('window-cache-0',3,0,4080,['composition-window'],'src/composition-window.c'),
 claim('window-cache-1',4,0,4080,['composition-window'],'src/composition-window.c'),
 claim('window-cache-2',5,0,2080,['composition-window'],'src/composition-window.c'),
 claim('window-previous',6,0,798,['composition-window'],'src/composition-window.c'),
 claim('window-slots',6,800,1199,['composition-window'],'src/composition-window.c'),
 claim('window-attrs',6,1200,1599,['composition-window'],'src/composition-window.c'),
 claim('window-saved-keys',6,1600,1856,['composition-window'],'src/composition-window.c'),
 claim('legacy-cache-0',3,0,3072,['composition-cache'],'src/composition-cache.c'),
 claim('legacy-cache-1',4,0,3072,['composition-cache'],'src/composition-cache.c')
];
export const diagnosticProfiles=['exploration','effects','item-atlas','composition-window','composition-cache','scene-layout'];
export function conflicts(claims){
 const ids=new Set();for(const r of claims){check(!ids.has(r.id),'Duplicate resource '+r.id);ids.add(r.id);check(Number.isInteger(r.bank)&&r.bank>=2&&r.bank<=7&&Number.isInteger(r.begin)&&Number.isInteger(r.end)&&r.begin>=0&&r.begin<r.end&&r.end<=4096,'Invalid storage range '+r.id);}
 const found=[];for(let i=0;i<claims.length;i++)for(let j=i+1;j<claims.length;j++){
  const a=claims[i],b=claims[j];if(a.bank===b.bank&&a.begin<b.end&&b.begin<a.end)found.push({a:a.id,b:b.id,bank:a.bank,begin:Math.max(a.begin,b.begin),end:Math.min(a.end,b.end)});
 }return found;
}
export function claimsFor(profiles,claims=storageClaims){
 for(const p of profiles)check(diagnosticProfiles.includes(p),'Unknown diagnostic profile '+p);
 return claims.filter(r=>r.profiles.includes('common')||r.profiles.some(p=>profiles.includes(p)));
}
export function checkSuspension(profiles,reservations){return conflicts([...claimsFor(profiles),...reservations]);}
export function diagnosticStorage(){return Array.from({length:6},(_,i)=>({bank:i+2,
 claims:storageClaims.filter(r=>r.bank===i+2),
 availability:'Not an allocation grant. Diagnostic-specific claims; unclaimed gaps require the combined link and lifecycle review.'}));}

// Sources touching absolute placement, banked storage, or scene ownership are
// pinned for review. A new allocator or a changed indirect offset formula must
// not silently inherit this contract. This is deliberately not a C parser.
const ownerSources=['src/battle-coordinates.inc','src/stone-geometry.inc','src/stone-overlap.inc','src/strike-ready.inc','src/dragon-flight.inc','src/dragon-rows.inc','src/boulder.c','src/field-text-bank.c','src/town.c','src/battle-live-menu.h','src/field-guest.inc','src/field-guest.h','src/field-shop.inc','src/npc-dialogue.c','src/restart-load.inc','src/exploration-viewer.c','src/scene-memory.c','src/battle-profile.c','src/battle-directory.c','src/battle-profile.h','src/audio-native-irq.inc','src/battle-dense-oam.c','src/battle-status-video.c','src/battle-live-stone.c','src/field-objects.c','src/platform.c','src/game-state.c','src/battle-live-ui.c','src/battle-workspace.h','src/battle-encounter.c','src/scene-video.c','src/scene-loop.c','src/story-field.c','src/story-world.inc','src/world-chart.c','src/field-menu.c','src/field-restore.c','src/exploration-render.c','src/wind-prologue.c','src/dark-epilogue.c','src/staff-roll.c','src/staff-roll-data.c','src/battle-final-video.c','src/battle-death-video.c','src/battle-terrain.c','src/saronia.c','src/exploration-video.c'];
const placement=/__at\s*\(|ff3_wram_copy\s*\(|SVBK_REG|add_VBL\s*\(|remove_VBL\s*\(/;
export async function resourceSourceInventory(root=ROOT){
 const files=[],out=[];
 async function walk(dir){for(const e of await fs.readdir(root+'/'+dir,{withFileTypes:true})){const path=dir+'/'+e.name;if(e.isDirectory())await walk(path);else if(e.isFile()&&/\.(c|h|inc)$/.test(e.name))files.push(path);}}
 await walk('src');
 for(const path of files.sort()){const bytes=await fs.readFile(root+'/'+path),text=bytes.toString('utf8');
  if(!placement.test(text)&&!ownerSources.includes(path))continue;
  const sites=text.split(/\r?\n/).flatMap((s,i)=>placement.test(s)?[{line:i+1,text:s.trim()}]:[]);
  out.push({path,sha256:hash(bytes),sites});
 }
 for(const path of ownerSources)check(out.some(s=>s.path===path),'Missing owner source '+path);
 return out;
}
export function checkResourceSources(actual,reviewed){
 check(actual.length===reviewed.length,'Resource source inventory changed; review new/removed owners');
 for(const a of actual){const b=reviewed.find(b=>b.path===a.path);check(b&&b.sha256===a.sha256,'Resource owner changed; review lifetime/claims: '+a.path);}
}

// Non-address ownership is just as important as free bytes. Each row states
// the required transition and its current limitation, not an implemented API.
export const lifecycleOwners=[
 {id:'live-item-selection',lifetime:'item/equipment selection until command handoff',sources:['src/battle-live-items.c','src/battle-live-item-video.c','src/battle-live-menu.c','src/battle-collection.c','src/battle-live-command.c'],rule:'Canonical inventory/equipment belongs to GameState. WRAM5 1520..1533 holds cursor state; WRAM5 1600..2879 retains the 80 live UI patterns only between item open and close. Capture before overwrite, restore after the VBlank raster release, and ignore repeated medicine-target close. It never survives a scene boundary or aliases field/effect caches. Three columns reside in VRAM0 signed IDs 132..211, 0..63 and 104..109. UI boundary IDs 112..131, stone 64..103, OBJ and enemy VRAM1 remain intact. The initialized item_video_active byte stays in common RAM because timer/bank-copy consumers also run in field mode. WRAM1 D0C0..D0CA reuses the expired entry terrain mask only while item_video_active owns the IRQ descriptor. Map rows 18..22 are double buffered. Close the raster at VBlank, invalidate frozen dependencies and restore HP before execution; scene teardown disables STAT before field restoration. Keep physical hands through scroll, then reposition. Return reservations before ordered execution and debit at the original item consumer. Elixir reads maximum MP directly from the fixed GameState character records (+256..511) during calculation; only the WRAM5 battle records receive current HP/MP. The pointer does not escape the action and adds no RAM reservation. Normal end-of-battle field commit remains separate.',status:'Live buttons, equipment eligibility/swap/stat rebuild, cancellation/reservation and supported medicine execution are connected. Automatic turn dispatch has no input-local stack frame. Incoming-column preparation and inactive-map publication precede six hardware scroll updates. Shared raw STAT dispatch serves terrain, dense numbers and the line-105 item split; memory bank transfers avoid that boundary. Remaining item bodies are pending.'},
 {id:'encounter-entropy',lifetime:'settled field boundary through battle entry',sources:['src/exploration-viewer.c','src/battle-context.c','src/battle-encounter.c','src/scene-loop.c'],rule:'Sample main-thread field/audio owners once before field suspension; keep IRQ output running. Only the one-byte seed crosses the arena boundary. Re-arm after return; do not consume field RNG.',status:'Approved 223-byte semantic stream folds without a shadow DP or persistent allocation; ready 2 -> 1 -> 0 and return -> 2. Exact-seed diagnostic hold remains available.'},
 {id:'game-state',lifetime:'boot/session',sources:['src/platform.c','src/game-state.c','src/inventory.c'],rule:'One canonical 1024-byte state. Commit battle changes; never restore the field entry snapshot over HP, inventory, equipment or event flags.',status:'Mode 4 preserves canonical state across controlled display returns; mode 5 additionally imports live party records and commits original equipment-derived stats. Victory commits rewards, growth and remaining status/HP/MP in the same state.'},
 {id:'audio',lifetime:'boot/session',sources:['src/audio-native.c'],rule:'Initialize once; preserve timer/queue/producer across display changes. Use original song, fade and SFX requests.',status:'Mode 4 initializes native audio once, then requests source battle/map music without resetting the queue, producer or timer; standalone cold diagnostics remain separate.'},
 {id:'field-context',lifetime:'suspended across battle',sources:['src/exploration.c','src/field-objects.c','src/scene-memory.c'],rule:'Keep field position/facing, NPC and event continuation separate from mutable GameState. Rebuild display; do not call fresh field init on return.',status:'Combined DATA overlay at CAA0; entire field DATA plus WRAM1 D000..DBFF preserved in bank 7. Controlled overwrite/restore and three unmodified-rate map-181 encounters with diagnostic returns tested; Chocobo escape commits party data before automatic field return. Victory resumes the registered F7 callers on test terrain. Story-map dispatch remains pending.'},
 {id:'field-workspace',lifetime:'field display',sources:['src/map-display.h','src/exploration-video.c'],rule:'WRAM1 D000..DBFF is suspended separately from display ownership; DC00 OAM requires old DMA drained before reuse. Rebuild VRAM and OAM before resuming field publication.',status:'Same-boot field display reconstruction retains map/NPC context and reloads overwritten VRAM in bounded audio-serviced chunks.'},
 {id:'defeat-restart',lifetime:'cold load menu or after action completion through field handoff',sources:['src/battle-party-video.c','src/battle-defeat-video.c','src/npc-dialogue.c','src/restart-load.inc','src/scene-memory.c','src/scene-loop.c','src/exploration-viewer.c','src/story-world.inc'],rule:'After fade and discard, D000..D3FF stages one save, D400..D5FF holds slot metadata and the map, D600..D78F builds one column. D800 end ticket, D950 staging and DC00/DD00 OAM are independent. Drain and detach video before releasing the battle arena. Never restore the defeated field or reset audio.',status:'World builds bind the selected slot and rebuild field ownership. Paired cold start skips the suspended map copy. New game and empty slots run BAC6 and the spawn event. The blank-SRAM battle diagnostic has no world owner.'},
 {id:'battle-profile',lifetime:'selected at entry, replaced only at B93A, discarded on return',sources:['src/battle-profile.c','src/battle-directory.c','src/battle-profile.h','src/battle-resident-bg.c','src/battle-death-video.c'],rule:'Two 16-bit view IDs and the current BG/hit descriptors occupy common DATA on the paired build. Select both records before any foreground reader, never in an interrupt. A spell returns borrowed CHR before a plane swap. Tile reads during death or stone composition must not overwrite the pending COW batch in text_staging. Row expansion writes only the inactive map workspace before private COW cells are allocated.',status:'The same linked directories back entry, hit, death, stone, spell recovery and reinforcement. The derived addresses are not saved to SRAM.'},
 {id:'battle-workspace',lifetime:'battle/display or bounded action',sources:['src/battle-workspace.h','src/battle-encounter.c','src/battle-party-video.c','src/battle-animation-video.c','src/battle-stone.c'],rule:'D200..D4BF union reuse is phase-bound; entry RNG table dies before live-party and map preparation. D200..D2BF numeral template/groups begin only after freeze composition and end before release. D600 animation versus stone and DC00/DD00 OAM are not independent allocations.',status:'Selected encounters share current enemy/death/stone maps. Adjacent stone cells append to the same bank-124 pool using expired D600..D627 cell scratch and D628 mask rows. Confused stone shares that pool and WRAM6 page residuals; dense numerals retain 32 glyphs while a bounded raster plan reuses eight remaining OBJ slots. Confused-stone magic and boss variants remain pending.'},
 {id:'fixed-ram-stack',lifetime:'whole executable',sources:['src/memory.c','src/platform.c'],rule:'Require one combined linker map plus measured minimum SP. Common state and initialized data cannot overlap the scene arena; no heap allocation in the shared address range.',status:'Combined effects/field link fits with explicit DATA lifetimes and cold code banks. Same-boot stack watermark, guard and bank/interrupt audit are required by verify-scene-roundtrip.'},
 {id:'vram',lifetime:'scene; some borrowed per action',sources:['src/battle-resident-bg.c','src/battle-effect-freeze.c','src/battle-magic-video.c','src/battle-ordinary-video.c'],rule:'Form changes release both maps before borrowing D200 for CHR and palette restoration. Rebuild map/pattern/palette ownership at scene switch. Invalidate frozen dependencies and signed clone. Do not retain cache validity after VRAM replacement.',status:'Battle reuse remains per loaded scene. Exit invalidates retained effects; re-entry clears battle DATA and reloads immutable assets. Field return rebuilds display without NPC initialization. Live stone reserves signed bank-0 IDs 64..103 and OBJ 212..213; frozen composition is capped at 64 cells while that reservation lives. Stone updates invalidate the freeze cache.'},
 {id:'publication',lifetime:'descriptor until consumption',sources:['src/text-vblank.c','src/scene-video.c','src/exploration-video.c','src/battle-party-video.c','src/battle-terrain.c'],rule:'Drain text pending/owner, field.pending/upload_pending, party_pending, and memory_busy before changing buffers or callback owner; keep audio service running.',status:'Shared attach/detach and drain API with fixed IRQ callbacks, automatic OAM stop and terrain LCD cleanup. Mode 4 joins the real scene entry loops; return waits for complete action and drained publication. Mode 6 joins map-181 natural encounters and submitted ordinary commands through enemy removal. Automatic party collection, victory, escape and the defeat restart boundary are linked for supported actions.'},
 {id:'rom-assets',lifetime:'build/ROM',sources:['tools/build-text.mjs','tools/build-battle-party-oam.mjs','tools/build-scene-layout.mjs','tools/encounter-screen-assets.mjs'],rule:'Reuse converted immutable assets in ROM. Field/battle bank assignments must be linked together, not concatenated.',status:'256-bank combined ROM relocates 36 field payload banks to 80..115; code owners use 116/117 and the current encounter group uses 128..141. Shared party arrays are byte-checked. Death cells use packed banks 172+ and one spatial mask dictionary in bank 123, with bank 124 as the display owner. Bank 127 holds immutable stone glyphs/IDs; no composed battle frames. Development builder consumes two generated diagnostics and source-derived spatial keys.'},
 {id:'destructive-probe',lifetime:'isolated diagnostic only',sources:['src/memory-probe.c'],rule:'Writes banks 2..7 and snapshots field/GameState into 3/4. Must never run while battle caches or persistent suspension are live.',status:'Combined build explicitly rejects the destructive probe without storage writes; isolated diagnostic remains available.'}
];
export function resourceReport(sources){
 const profiles=diagnosticProfiles.map(profile=>({profile,claims:claimsFor([profile]),conflicts:conflicts(claimsFor([profile]))}));
 for(const p of profiles)check(p.conflicts.length===0,'Existing diagnostic storage overlap: '+p.profile);
 return {schema:1,scope:'Storage claims and source ownership audit; executable combined layout is checked separately by build/verify-scene-layout. Not an executed gameplay scene switch.',sources,profiles,storage:diagnosticStorage(),lifecycleOwners,
  rejectedOldFieldReservation:checkSuspension(['effects'],[{id:'obsolete-field-snapshot',bank:3,begin:0,end:4096}]),
  rejectedLegacyCompositionMix:conflicts(claimsFor(['effects','composition-window','item-atlas'])),
  roundtripReady:false,unresolved:['Natural map encounter/return integration including NPC and event context; approved GBC semantic seed is connected','Other encounter groups/backgrounds, confused stone with magic, remaining current-party action owners','Remaining action and event branches, special outcomes and later campaign maps','Integrate remaining battle variants under the same combined memory/stack/display lifecycle']};
}

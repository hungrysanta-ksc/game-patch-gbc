# Original status-spell callers

2026-12-02. Baseline: PR 124 merge
`fbc31ee0968ae5e411014963455849f627945ca8`.

The shared status leaves now have a compiled GBC caller for original attack
effects 04..07. It filters targets, calculates magic hits/evasion, checks boss
and status resistance, routes undead Death/Life, calls the existing status
leaves, and publishes the original staged statuses, numerals and messages.
This is a resolved calculation boundary, **not normal item/magic gameplay**.
The combined scene's live command owner still accepts its earlier resolved
physical/defend/run commands; this new module is not linked into that scene.

## Source consumers and ownership

Supported original SHA-256:
`262a98737975df25fff80ad91090c3da039d2828035c6253140d2c5f3b176ea2`.
Addresses refer to the local FF3J disassembly and executable ROM, not the
provided Korean reference's modified code. Reference files remain private.

| Boundary | Original consumer | Retained behavior |
| --- | --- | --- |
| Spell targets | 35/A367..A3B8 (ff3j.asm 25908 onward) | Life/Life2 bypass; Soft/Heal test first selected record before deciding whether to filter the entire mask |
| Item targets | 35/A3BB..A432 | Phoenix Down bypass; Soft exception; ordinary dead/stone/jump filtering |
| Spell properties | 31/AF77..B031 | Original 8-byte property records; silence/toad restrictions and item bypass; action flags cleared at the source boundary |
| Hit calculation | 31/B069..B0D3 | Intellect/spirit, character level, job level, byte-wrapped chance, blindness and equipment hit boost |
| Evasion/resistance | 31/B8E7..B935, B875 | Ally-to-ally nonzero-hit exception, small-form evade suppression, boss and raw resistance mask |
| Status effect | 31/B30C..B473 | Apply/cure/revive/toggle through shared leaves; Kill level test; Death heals undead and Life targets undead differently |
| Post-effect | 31/B0D6..B15E, BDC5..BE13 | Per-slot numerals, staged actor/target status, zero-HP/death normalization; original slot iteration order |

The ordinary target gate is essential: `BBF3` alone is not a universal
stone/death immunity rule. The cast retains the source's distinctions between
canonical records, staged effects and display output. A hidden or skipped
ailment is never silently cleared.

The first-target exception is deliberately not rewritten as a per-target
healing rule. The source can keep an entire mixed mask when its first selected
target passes the Soft/Heal exception. Some mixed masks in the fixtures are
diagnostic stresses; menu reachability and multi-target permission are
separate claims.

`BDC5` contains a subtle control-flow detail: after zeroing HP, `BDF4` follows
an `INY` with Z clear, so it continues into the zero-HP test and stages death.
The port follows executed instructions, not the disassembly's return comment.
This matters for enemy toad/stone status and immediate HP zeroing.

## GBC structure and lifetime

`Ff3StatusCast` is 69 caller-owned bytes. `ff3_status_cast` uses the existing
828-byte result and 175-byte fight scratch supplied by its caller. It adds no
persistent globals, dynamic allocation, sprite owner, graphics cache or audio
stream. Per-target work follows the original loop; it does not simulate the
NES CPU or create precomputed gameplay outcomes.

The full 115-record property table ends at 30/9C57. Exactly 29 records dispatch
directly to effects 04..07; 15 entries of 2E/91A0's item map refer to them.
Item hit multipliers are read from 01/A35E, rather than rolling spell hits for
an item. The broader lifecycle inventory's damage-plus-status records and
summon effect aliases are not included in these 29.

Unsupported effects, unresolved confused/asleep/paralyzed/jumping or dead/
stone actors, invalid side masks and the player terrain-ineffective route
fail before writes or RNG. The resolved caller supplies immutable original
properties and item multiplier; this API is not a replacement for validating
selection, job restrictions, MP, inventory or summon selection.

## Verification

`tools/battle-status-cast-source.mjs` runs the actual 35/A367 or A3BB target
caller, then 31/AF77 and every called math/effect/status/death instruction.
No arithmetic instruction is intercepted. For items the explicit entry
boundary is after mapping/consumption supplies the original fixed multiplier;
the oracle does not pretend it consumed an inventory item.

The GBDK fixture ROM compares all 897 result/cast bytes and all three RNG
counters for 9,202 cases. Source-derived delta encoding only packs fixtures;
the native comparison remains a full byte comparison. Coverage includes
single and mixed masks, self-targeting, both sides, stale outputs, status
priority, undead routes, boss/resistance, silence/toad, level/job/stat width,
and invalid callers. A corrupted expected byte must fail at case 0/index 0.
Eight focused source tests separately explain the lifecycle rules and the
revival-to-status-commit boundary. The full Node regression suite passes
251 tests. The final GBC build has no compiler warnings; bank 120 uses
3,855 bytes and diagnostic static WRAM ends at 51,570 (below D000).

Verified native ROM SHA-256:
`343e92c50db2fa2d8460f60df291182ddb86108822b15649dfb0c456dede7711`.
Negative ROM SHA-256:
`91c92cf19c3a118d4bd9782daec4e10d3c4009a951feaa72ab2e1b3dbc2f8aec`.
Pinned MesenCore SHA-256:
`1ba99d2c848e007c60cbd7fceca058440758eb44837a93a6724d29d72723c994`.

Reproduce:

```
npm run build:battle-status-cast
npm run verify:battle-status-cast
npm run verify:battle-status-cast-negative
node --test tests/battle-status-cast.test.mjs
```

Local logs: `build/status-cast-{build,verify,negative,node,full-node}.log`.
Local native evidence: `evidence/battle-status-cast/{load,negative}.json`.
Exact final hashes/capacity are in `build/battle-status-cast/report.json`.
ROMs, fixture bytes, extracted properties and evidence are not published.

## Next integration gate

1. Connect normal command collection/turn ownership, including death/stone,
   sleep/paralysis and confusion dispatch. Do not submit unresolved commands
   directly to this calculation API.
2. Join 34/9F26's selected spell-level MP debit and 31/A65E..A731's item
   mapping/actual consumption with the selection-time reservation/restoration
   at 34/8374 and 9AE7. Include weapon-use and unusable-item routes explicitly.
3. Route supported results to the existing script/animation/status commit
   owners, then validate actual input→calculation→display in the same boot,
   including original audio and the confused-stone/magic capacity limit.
4. Connect turn-end poison and source victory/escape persistence. Keep ordinary
   defeat and event-battle continuations distinct.

No new combined-scene/audio run is credited to this isolated calculation
change. Audio, dots and numbers in the existing scene are unchanged; their
prior evidence is not proof of a new normal spell cast. No timing, complete
battle or full-game percentage improvement is claimed here.

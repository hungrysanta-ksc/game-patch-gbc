import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {ROOT,input} from '../tools/source.mjs';
import {cartridgeInventory} from '../tools/cartridge-inventory.mjs';
import {checkProfileKeys,flashTrial,sharingTrial,cartridgeBudget} from '../tools/cartridge-budget.mjs';

test('Regional dispatch preserves formation high byte, count, back flag and profile order',()=>{
 const rows=[0,1].map((back,i)=>({profile:i+4,key:[340,2,0,0,0,back]}));
 const header='static const uint8_t encounter_keys[][8]={{84,2,0,0,0,0,4,1},{84,2,0,0,0,1,5,1}};';
 checkProfileKeys(header,rows);
 assert.throws(()=>checkProfileKeys(header.replace('4,1','4,0'),rows),/key list/);
 assert.throws(()=>checkProfileKeys(header,rows.reverse()),/profile order/);
});

test('A738 uses both 56-column planes, u16 offsets, empty slots and raw fallback',()=>{
 const maps=Buffer.alloc(1232),hits=Buffer.alloc(704*3);
 maps[21*56+31]=7;maps[55]=3;
 hits[703]=7;hits[704+703]=8;hits.fill(10,1408);
 assert.deepEqual(flashTrial(maps,hits),{slots:3,sparseBytes:8+3+704,fullSlots:1,maxChanged:704});
 assert.throws(()=>flashTrial(maps,hits.subarray(1)),/dimensions/);
});

test('Trial keeps replacement maps, unchanged cells, CHR order and per-profile alignment',()=>{
 const maps=Buffer.alloc(1232),hit_maps=Buffer.alloc(704),patterns=Buffer.alloc(32);
 patterns[31]=3;
 const q=sharingTrial([{maps,hit_maps,patterns},{maps,hit_maps,patterns,upper_maps:maps,upper_hit_maps:hit_maps}]);
 assert.equal(q.wholeRepeatBytes,1232+704+32);
 assert.equal(q.tilePoolBytes,32);
 assert.equal(q.tileIndexBytes,8);
 assert.equal(q.sparseBytes,12);
 assert.equal(q.alignedProfileBytes,1248+2480);
 assert.equal(q.trialBytes,q.alignedProfileBytes+32);
 assert.throws(()=>sharingTrial([{maps,hit_maps,patterns:patterns.subarray(1)}]),/CHR extent/);
});

const ready=['world','surface'].every(area=>existsSync(ROOT+'/build/scene-'+area+'/report.json'));
test('Read-only linked regional census and placement projections', {skip:ready?false:'Build the world and surface ROMs first'},async()=>{
 const {data}=await input(),inventory=cartridgeInventory(data);
 const {regions,combined,projection,blockers}=await cartridgeBudget(ROOT,inventory);
 assert.equal(combined.formations,51);
 assert.equal(combined.profiles,276);
 assert.equal(combined.profileSlots,280);
 assert.equal(combined.residentSlots,282);
 assert.deepEqual(blockers.map(b=>b.code),['flat-profile-index','flat-resident-index']);
 assert.equal(regions.surface.profileBanks,83);
 for(const area of Object.values(regions)){
  assert.equal(area.profilePageSlack+area.profileBytes+area.sharedPageDeathBytes,area.profileBanks*16384);
  assert.ok(area.largestHole<area.minProfileBytes);
  assert.ok(area.glyphSlotsFree>=0&&area.messageSlotsFree>=0);
 }
 assert.equal(projection.candidate.profiles,inventory.summary.candidateProfiles);
 assert.ok(projection.candidate.meanRateBytes>projection.romBytes);
 const {fixedScenario,bodies,deaths,total}=projection.stress;
 assert.equal(total,fixedScenario+bodies+deaths);
 assert.ok(fixedScenario+bodies>projection.romBytes);
 assert.ok(combined.sharing.trialBytes<combined.profileBytes);
});

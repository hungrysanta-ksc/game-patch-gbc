import {encounterEntryOriginal} from '../tools/encounter-entry-source.mjs';
import {sourceInitialState} from '../tools/state-source.mjs';
import {sewerRescue} from '../tools/encounter-catalog.mjs';
import {itemUseTables,sourceSpellEligibility} from '../tools/battle-item-use-source.mjs';
import {battleCpu} from '../tools/battle-placement-source.mjs';
import {physicalRng} from '../tools/battle-physical-source.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {commandCastSeed,sourceCommandCast,Q} from '../tools/battle-command-cast-source.mjs';
import {sourceTurn,turnSeed,TURN,NUMBERS,PLAN,OP} from '../tools/battle-turn-source.mjs';
import {R,resultSeed,sourceResult} from '../tools/battle-result-source.mjs';
test('Hein and Amon enter with complementary elements and override the third turn without taking a script slot',async()=>{
 const {data}=await input();
 for(const id of [0xb4,0xd2]){
  const b=turnSeed(6);b[R.flags]=129;b[PLAN+2]=id;
  b.fill(255,R.types+1,R.types+8);for(let i=5;i<12;i++)b[i*64+1]=128;
  const entry=sourceTurn(data,b);
  assert.deepEqual([...entry.state.subarray(PLAN,PLAN+2)],[255,1]);
  assert.ok([4,8,16].includes(entry.state[274]));assert.equal(entry.state[288]^entry.state[274],255);
  const s=entry.state;s[OP]=0;s[PLAN]=2;s[PLAN+1]=8;
  const r=sourceTurn(data,s,entry.counters);
  assert.deepEqual([...r.state.subarray(302,305)],[77,0,0]);assert.equal(r.state[300]&16,16);
  assert.equal(r.state[PLAN+1],8);assert.deepEqual(r.counters,entry.counters);
  s[257]=64;assert.equal(sourceTurn(data,s).state[302],0);
 }
});
test('the common boss cursor wraps only after a valid all-party reservation',async()=>{
 const {data}=await input(),b=turnSeed();b[R.flags]=129;b[PLAN+1]=8;b[311]=100;b.fill(57,312,320);
 for(let i=5;i<12;i++)b[i*64+1]=128;
 const a=sourceTurn(data,b);assert.equal(a.state[PLAN+1],1);assert.deepEqual([...a.state.subarray(302,305)],[57,240,64]);
 for(let i=0;i<4;i++)b[i*64+1]=128;
 const c=sourceTurn(data,b);assert.equal(c.state[PLAN+1],8);assert.equal(c.state[302],0);
});
test('barrier executes on the acting monster even in slot eight, with no damage target',async()=>{
 const {data}=await input(),b=commandCastSeed(data,77,{actor:11,mask:0}),a=11*64;
 b[a+44]|=16;b[a+46]=77;b[a+48]=0;b[R.flags]=129;
 const r=sourceCommandCast(data,b);
 assert.equal(r.ok,1);assert.deepEqual([...r.state.subarray(a+46,a+49)],[77,1,128]);
 assert.equal(r.state[Q.command+2],255);assert.equal(r.state[a+18]^r.state[a+32],255);
 assert.equal(r.state.readUInt16LE(a+3),b.readUInt16LE(a+3));
});
test('original order includes twelve actors plus a thirteenth terminator',async()=>{
 const {data}=await input(),r=sourceTurn(data,turnSeed(1));
 assert.equal(r.state[TURN+12],255);assert.deepEqual([...r.state.subarray(TURN,TURN+12)].sort((a,b)=>a-b),[0,1,2,3,128,129,130,131,132,133,134,135]);
});
test('source order excludes stone/dead allies and small-form enemies, retaining sleeping/confused actors',async()=>{
 const {data}=await input(),b=turnSeed(1);b[1]=64;b[65]=128;b[4*64+1]=8;b[5*64+1]=32;b[6*64+2]=128;b[7*64+2]=32;
 const r=sourceTurn(data,b),q=[...r.state.subarray(TURN,TURN+13)],valid=q.slice(0,q.indexOf(255));
 assert.deepEqual(valid.sort((a,b)=>a-b),[2,3,130,131,132,133,134,135]);
 // Original writes one terminator; the inactive tail is not cleared.
 assert.notDeepEqual(q.slice(q.indexOf(255)+1),Array(4).fill(255));
});
test('first strike skips enemy preparation without touching actions or any RNG counter',async()=>{
 const {data}=await input(),b=turnSeed();b[R.first]=1;b[311]=100;
 const r=sourceTurn(data,b);assert.equal(r.ok,1);assert.deepEqual(r.state,b);assert.deepEqual([...r.counters],[17,73,239]);
});
test('stone precedence suppresses special AI, while confusion takes precedence over paralysis',async()=>{
 const {data}=await input(),b=turnSeed();b[257]=64;b[258]=32;b[311]=100;b[322]=96;
 const r=sourceTurn(data,b);assert.equal(r.ok,1);assert.equal(r.state[302],0);assert.equal(r.state[366],4);assert.equal(r.state[368],128);
});
test('unsupported active special AI rejects before clearing targets or consuming RNG',async()=>{
 const {data}=await input(),b=turnSeed();b[311]=100;b[312]=127;b[303]=128;b[300]|=16;
 const r=sourceTurn(data,b);assert.equal(r.ok,0);assert.deepEqual(r.state,b);assert.deepEqual([...r.counters],[17,73,239]);
});
test('all agility zero consumes only twelve RNG1 draws; excluded actors still consume their initial rolls',async()=>{
 const {data}=await input(),b=turnSeed(1);b.fill(0,TURN+13,TURN+17);for(let i=0;i<12;i++)b[i*64+1]=192;
 const r=sourceTurn(data,b,[17,250,239]);assert.deepEqual([...r.counters],[17,6,239]);assert.equal(r.state[TURN],255);
});
test('party sleep/paralysis reservation preserves targets and does not draw random numbers',async()=>{
 const {data}=await input();for(const status of [64,80,128,192]){const b=turnSeed(2);b[R.actor]=1;b[66]=status;b[111]=0xa5;b[112]=0xd7;const r=sourceTurn(data,b);assert.equal(r.ok,1);assert.equal(r.state[110],1);assert.equal(r.state[111],0xa5);assert.equal(r.state[112],0xd7);assert.deepEqual([...r.counters],[17,73,239]);}
});
test('confusion wins over sleep, retries ineligible party targets, and rejects a targetless loop atomically',async()=>{
 const {data}=await input(),b=turnSeed(2);b[R.actor]=0;b[2]=96;b[65]=128;b[129]=64;b[194]=1;
 const r=sourceTurn(data,b);assert.equal(r.ok,1);assert.deepEqual([...r.state.subarray(46,49)],[4,128,0]);assert.equal(r.counters[0],17);assert.equal(r.counters[2],239);assert.notEqual(r.counters[1],73);
 b[2]|=1;const bad=sourceTurn(data,b);assert.equal(bad.ok,0);assert.deepEqual(bad.state,b);assert.deepEqual([...bad.counters],[17,73,239]);
});
test('whole original poison caller keeps enemy and party numbers separate and ignores stone/dead poison',async()=>{
 const {data}=await input(),b=turnSeed(4);b[1]=2;b[65]=66;b[129]=130;b[193]=2;b.writeUInt16LE(6,195);b[257]=2;b.writeUInt16LE(0,259);
 const r=sourceTurn(data,b);assert.equal(r.ok,3);assert.equal(r.state.readUInt16LE(3),84);assert.equal(r.state.readUInt16LE(67),90);assert.equal(r.state.readUInt16LE(131),90);assert.equal(r.state.readUInt16LE(195),0);assert.equal(r.state[193],130);assert.equal(r.state[257],130);
 assert.equal(r.state.readUInt16LE(NUMBERS),6);assert.equal(r.state.readUInt16LE(NUMBERS+16),6);assert.equal(r.state.readUInt16LE(NUMBERS+18),65535);assert.equal(r.state.readUInt16LE(NUMBERS+22),6);assert.equal(r.state[R.script],5);assert.equal(r.state[R.message],65);assert.deepEqual([...r.counters],[17,73,239]);
});
test('original turn initialization preserves jumping reservations but clears stale flags and other tuples',async()=>{
 const {data}=await input(),b=turnSeed(3);b[44]=24;b.set([218,128,128],46);b[66]=1;b[108]=25;b.set([22,64,128],110);
 const r=sourceTurn(data,b);assert.equal(r.state[44],0);assert.deepEqual([...r.state.subarray(46,49)],[0,0,0]);assert.equal(r.state[108],1);assert.deepEqual([...r.state.subarray(110,113)],[22,64,128]);assert.deepEqual([...r.counters],[17,73,239]);
});

test('Salamander selects the original party-wide fire or a single strike before advancing its script',async()=>{
 const {data}=await input();
 const cpu=battleCpu(data,0x18),b=turnSeed();
 // A4F6 installs the actual enemy record. The test probes A732 separately
 // from live play so neither branch requires steering the campaign RNG.
 cpu.m[0x7d6b]=209;cpu.m.set(physicalRng(data),0x7be3);cpu.a=cpu.y=0;cpu.call(0xa4f6);
 b.set(cpu.m.subarray(0x7675,0x76b5),256);
 assert.equal(b.readUInt16LE(259),2100);
 assert.equal(b[274],8);
 assert.equal(b[311],80);
 // 02 in the tier-one book is Blizzard (50). The cursor uses the
 // first populated column. Antarctic Wind invokes Blizzara (36).
 const {spells,itemSpells}=itemUseTables(data).tables;
 assert.equal(itemSpells[178-152],36);
 for(const id of [36,50])assert.equal(spells[id*8],b[274]);
 for(const job of [4,5])assert.ok(sourceSpellEligibility(data,50,job));
 b[R.flags]=129;b.set([0,1,209],PLAN);
 b.fill(255,R.types+1,R.types+8);
 for(let i=5;i<12;i++)b[i*64+1]=128;
 for(const cursor of [1,8]){
  b[PLAN+1]=cursor;
  const fire=sourceTurn(data,b,[17,0,239]).state;
  assert.deepEqual([...fire.subarray(302,305)],[57,240,64]);
  assert.equal(fire[PLAN+1],cursor===8?1:2);
  const strike=sourceTurn(data,b,[17,73,239]).state;
  assert.equal(strike[302],4);
  assert.ok([16,32,64,128].includes(strike[303]));
  assert.equal(strike[PLAN+1],cursor);
 }
});

test('Kraken single-target magic rotates through eight slots only on a spell turn',async()=>{
 const {data}=await input(),cpu=battleCpu(data,0x18),b=turnSeed();
 cpu.m[0x7d6b]=211;cpu.m.set(physicalRng(data),0x7be3);cpu.a=cpu.y=0;cpu.call(0xa4f6);
 b.set(cpu.m.subarray(0x7675,0x76b5),256);
 assert.deepEqual([b[256],b.readUInt16LE(259),b[274],b[288],b[311]],[22,1950,0,0,80]);
 b[R.flags]=129;b.set([0,1,211],PLAN);
 b.fill(255,R.types+1,R.types+8);
 for(let i=5;i<12;i++)b[i*64+1]=128;
 for(let i=1;i<=8;i++){
  b[PLAN+1]=i;
  const cast=sourceTurn(data,b,[17,0,239]).state;
  assert.deepEqual([...cast.subarray(302,305)],[35+(i-1)%3,64,0]);
  assert.equal(cast[PLAN+1],i%8+1);
  const hit=sourceTurn(data,b,[17,73,239]).state;
  assert.deepEqual([...hit.subarray(302,305)],[4,32,0]);
  assert.equal(hit[PLAN+1],i);
 }
});

test('the sewer F7 installs eight ordinary goblins with a single-target strike in each live slot',async()=>{
 const {data}=await input(),{formation,monster}=sewerRescue(data);
 const cpu=battleCpu(data,0x18),b=turnSeed();
 assert.deepEqual([formation,monster],[401,0]);
 cpu.m[0x7d6b]=monster;cpu.m.set(physicalRng(data),0x7be3);cpu.a=cpu.y=0;cpu.call(0xa4f6);
 const goblin=cpu.m.subarray(0x7675,0x76b5);
 assert.deepEqual([goblin[0],goblin[3],goblin[4],goblin[18],goblin[32],goblin[55]],[1,5,0,0,0,0]);
 for(let k=0;k<8;k++)b.set(goblin,256+k*64);
 b.fill(monster,R.types,R.types+8);b[R.flags]=0;b.set([0,1,monster],PLAN);
 for(const rng of [0,73,239,255]){
  const r=sourceTurn(data,b,[17,rng,239]);
  assert.equal(r.ok,1);assert.equal(r.state[PLAN+1],1);
  for(let k=0;k<8;k++){
   const at=302+64*k;
   assert.equal(r.state[at],4);assert.ok([16,32,64,128].includes(r.state[at+1]));
   assert.equal(r.state[at+2],0);
  }
 }
 for(const job of [4,5])assert.ok(sourceSpellEligibility(data,50,job));
});

test('lower sewer ambush has three lightning-weak casters and confusion can block even Escape',async()=>{
 const {data}=await input(),party=sourceInitialState(data);
 // Replay the observed seed only in the source oracle, never during the walk.
 for(let i=0;i<4;i++)party[257+64*i]=18;
 const entry=encounterEntryOriginal(data,286,208,party);
 assert.deepEqual([entry.ids[0],entry.counts[0],entry.first],[83,3,128]);
 const cpu=battleCpu(data,0x18);
 cpu.m[0x7d6b]=entry.ids[0];cpu.m.set(physicalRng(data),0x7be3);cpu.a=cpu.y=0;cpu.call(0xa4f6);
 const enemy=cpu.m.subarray(0x7675,0x76b5),{spells}=itemUseTables(data).tables;
 assert.deepEqual([enemy[0],enemy[3]+256*enemy[4],enemy[55]],[28,400,40]);
 assert.equal(enemy[18]&spells[42*8],4);assert.equal(enemy[32]&spells[42*8],0);
 assert.ok(sourceSpellEligibility(data,42,4));
 assert.deepEqual([...new Set(enemy.subarray(56))],[69]);
 assert.equal(spells[69*8+3]&32,32);
 const s=resultSeed();s[R.flags]=8;
 assert.equal(sourceResult(data,s,3).state[R.result],2);
 s[2]=32;
 assert.equal(sourceResult(data,s,3).state[R.result],0);
});

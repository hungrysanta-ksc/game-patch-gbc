import test from 'node:test';import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {sourceTurn,turnSeed,TURN,NUMBERS} from '../tools/battle-turn-source.mjs';
import {R} from '../tools/battle-result-source.mjs';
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
 const {data}=await input(),b=turnSeed();b[311]=100;b[303]=128;b[300]|=16;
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

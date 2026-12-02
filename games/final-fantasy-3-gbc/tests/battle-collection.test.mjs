import test from 'node:test';import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';import {collectionSeed,sourceCollection,COLLECTION as K} from '../tools/battle-collection-source.mjs';
test('collector uses current records, restores guard defense and returns a pending item once',async()=>{
 const {data}=await input(),b=collectionSeed();b[35]=99;b[K.fight+130]=10;b[63]=152;b[K.bag]=152;b[K.bag+32]=1;
 const r=sourceCollection(data,b);assert.equal(r.ok,1);assert.equal(r.state[35],10);assert.equal(r.state[K.fight+130],0);assert.equal(r.state[63],0);assert.equal(r.state[K.bag+32],2);
 r.state[K.op]=1;const twice=sourceCollection(data,r.state);assert.equal(twice.state[K.bag+32],2);assert.deepEqual(twice.state.subarray(3,35),b.subarray(3,35));
});
test('all asleep reaches ready without inventing individual automatic actions',async()=>{
 const {data}=await input(),b=collectionSeed();for(let i=0;i<4;i++)b[i*64+2]=64;const r=sourceCollection(data,b);assert.equal(r.state[K.ui+1],1);assert.equal(r.state[K.ui],4);
 const other=collectionSeed();other[2]=32;const a=sourceCollection(data,other);assert.equal(a.state[K.ui+1],2);a.state[K.op]=4;assert.equal(sourceCollection(data,a.state).ok,0);
});
test('full inventory rejects return before any canonical or UI mutation; equipped return does not add stock',async()=>{
 const {data}=await input(),b=collectionSeed();b[63]=199;for(let i=0;i<32;i++){b[K.bag+i]=i+1;b[K.bag+32+i]=1;}
 const bad=sourceCollection(data,b);assert.equal(bad.ok,0);assert.deepEqual(bad.state,b);b[62]=1;const r=sourceCollection(data,b);assert.equal(r.ok,1);assert.deepEqual(r.state.subarray(K.bag,K.op),b.subarray(K.bag,K.op));assert.equal(r.state[62],0);assert.equal(r.state[63],0);
});
test('confirmation returns every reservation, counts run commands, and cannot be repeated',async()=>{
 const {data}=await input(),b=collectionSeed();b[K.ui+1]=1;b[K.ui+54]=255;b[K.op]=5;b[63]=152;b[127]=152;b[46]=6;b[110]=7;
 const r=sourceCollection(data,b);assert.equal(r.ok,1);assert.equal(r.state[K.bag],152);assert.equal(r.state[K.bag+32],2);assert.equal(r.state[K.fight+134],2);assert.equal(r.state[K.ui+54],0);assert.equal(r.state[K.ui+1],5);assert.equal(sourceCollection(data,r.state).ok,0);
});

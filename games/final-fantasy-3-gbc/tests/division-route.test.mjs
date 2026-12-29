import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {mirrorRooms} from '../tools/story-field-source.mjs';
import {divisionMaps} from '../tools/encounter-catalog.mjs';
import {divisionRoute,checkDetachedTopology} from '../tools/division-route.mjs';

test('two surface gates unwind the source stairs and cover the connected rooms',async()=>{
 const {data}=await input(),visited=new Set();
 for(const [gate,count,steps] of [[137,22,976],[164,20,444]]){
  const route=divisionRoute(data,gate),stack=[];
  assert.equal(route.length,count);
  assert.equal(route.reduce((n,r)=>n+r.path.length,0),steps);
  let current=255;
  for(const leg of route){
   assert.equal(leg.map,current);
   assert.match(leg.path,/^[UDLR]+$/);
   if(leg.landing||leg.to===255)assert.equal(leg.to,stack.pop());
   else stack.push(current);
   if(leg.to!==255)visited.add(leg.to);
   current=leg.to;
  }
  assert.equal(current,255);
  assert.equal(stack.length,0);
 }
 assert.deepEqual(divisionMaps.filter(m=>!visited.has(m)),[174,175]);
 assert.equal(visited.size,21);
 assert.throws(()=>divisionRoute(data,174),/gate/);
});

test('detached stair has no outside entrance and a new gate fails the audit',async()=>{
 const {data}=await input();
 checkDetachedTopology(data);
 const changed=Buffer.from(data);
 changed[0x850]=174;
 assert.throws(()=>checkDetachedTopology(changed),/Surface gate/);
});

test('only the paired build registers the 164 floor event, including the completed branch',async()=>{
 const {data}=await input(),base=mirrorRooms(data),paired=mirrorRooms(data,true);
 assert.deepEqual(paired.steps,[...base.steps,[164,24,16,60,90],[204,7,7,66,96]]);
 assert.deepEqual(paired.maps,[...base.maps,205]);
});

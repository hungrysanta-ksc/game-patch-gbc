import test from 'node:test';
import assert from 'node:assert/strict';
import {readMenuMotionCosts} from '../tools/menu-motion-cost.mjs';

test('movement cost evidence keeps exclusive CPU/audio/wait totals and rejects incomplete records',()=>{
 const row='menu-motion-cost:100,4000,4000000,2:party_oam=900,audio=1500,irq=100,wait=500,other=1000:200,400';
 const [r]=readMenuMotionCosts(row+'\n'+row);
 assert.equal(readMenuMotionCosts(row+'\n'+row).length,1);
 assert.equal(r.ms,1);assert.equal(r.frames,2);
 assert.deepEqual(r.waitMs,[0.05,0.1]);
 assert.deepEqual(r.costs,{party_oam:0.225,audio:0.375,irq:0.025,wait:0.125,other:0.25});
 for(const bad of ['',row.replace('audio=1500','audio=1499'),row.replace(',2:',',3:'),row.replace(',4000000,',',0,')])assert.throws(()=>readMenuMotionCosts(bad));
});

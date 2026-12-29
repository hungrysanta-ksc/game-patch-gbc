import test from 'node:test';
import assert from 'node:assert/strict';
import {checkSweep,expandDeath,expandHits,expandProfile} from '../tools/verify-profile-pool.mjs';

test('Read pooled CHR and 56-column rings across page boundaries, including offscreen cells',()=>{
 const left=Buffer.alloc(16384),right=Buffer.alloc(16),oldRows=Buffer.alloc(16384),newRows=Buffer.alloc(8);
 left[16383]=131;right[0]=82;oldRows.set([54,2,0,45,136],16376);newRows.set([54,2,0,0,230]);
 const pools=new Map([[128,left],[129,right],[137,oldRows],[138,newRows]]);
 const fields={patterns:Buffer.of(255,3,0,4),maps:Buffer.alloc(22),hit_maps:Buffer.of(2,0,0),hit_objects:Buffer.of(0),hit_normal:Buffer.alloc(64),hit_attributes:Buffer.of(1,0)};
 fields.maps.writeUInt16LE(4094);fields.maps.writeUInt16LE(4096,20);
 const {patterns,maps,hit_maps}=expandProfile(fields,pools);
 assert.equal(patterns[15],131);assert.equal(patterns[16],82);
 assert.equal(maps[55],45);assert.equal(maps[1231],14);
 assert.deepEqual(hit_maps,Buffer.alloc(704).fill(8,352));
 fields.maps[20]=2;
 assert.throws(()=>expandProfile(fields,pools),/Out of range maps/);
 fields.patterns[1]=36;
 assert.throws(()=>expandProfile(fields,pools),/Pool bank overflow/);
});

test('A738 resets both map planes between slots and rejects malformed offsets',()=>{
 const maps=Buffer.alloc(1232);
 maps[0]=19;maps[10*56+616+31]=8;
 const packed=Buffer.of(4,0,11,0,2,0,0,8,191,2,15,0);
 const expanded=expandHits(maps,packed,2);
 assert.deepEqual([expanded[0],expanded[703],expanded[704],expanded[1407]],[8,15,19,8]);
 assert.throws(()=>expandHits(maps,packed.subarray(0,11),2),/slot offset/);
 packed[8]=192;
 assert.throws(()=>expandHits(maps,packed,2),/map offset/);
 packed[0]=1;
 assert.throws(()=>expandHits(maps,packed,2),/slot offset/);
});

test('Reconstruct B33E single and mixed cells, prior residual, slot limits and both stamp halves',()=>{
 const dual=Buffer.alloc(34),mask=Buffer.alloc(10),rows=Buffer.alloc(257*8),limits=Buffer.alloc(52);
 dual[0]=64;dual[17]=1;dual[33]=90;mask[9]=255;limits[51]=18;
 mask.writeUInt16LE(256);rows[256*8+7]=97;
 const get=k=>({death_duals:dual,death_mask_4:mask,death_rows:rows,death_limits:limits})[k];
 const index=Buffer.of(0,128,0,4,219,65,0,48),bounds=Buffer.alloc(16),stamps=Buffer.alloc(1280);
 const edges=Buffer.alloc(16),maps=Buffer.alloc(1232),obj=Buffer.of(152,0,96,27,12);
 edges[1]=44;edges[15]=55;stamps[1279]=1;bounds.writeUInt16LE(1,14);maps[10*56+19]=21;
 const read=()=>expandDeath(index,bounds,stamps,edges,get,maps,obj);
 const raw=read();
 assert.deepEqual([...raw.cells.subarray(40,47)],[19,10,21,0,27,12,64]);
 assert.equal(raw.cells[6],128);assert.equal(raw.cells[14],97);assert.equal(raw.cells[22],255);
 assert.equal(raw.cells[63],1);assert.equal(raw.cells[79],90);
 assert.equal(raw.bounds[207],18);
 assert.equal(raw.stamps[20],44);assert.equal(raw.stamps[10239],55);
 mask.writeUInt16LE(257);
 assert.throws(read,/Death source row/);
 mask.writeUInt16LE(256);
 index[5]=64;
 assert.throws(read,/dual ownership/);
});

test('Sweep belongs to the bound link and crosses 255/256 within a single running batch',()=>{
 const keys=Array.from({length:276},(_,i)=>[i<92?82:340]);
 const parts=keys.map(()=>({objects:Buffer.of(24,0,0,0,0,160,0,0,0,0)}));
 const batch=(world,first,count)=>({world,profiles:Array.from({length:count},(_,i)=>first+i),residuals:count,
  effects:count,frames:count*2,apuWrites:count*3,timerSpreadMs:0.2});
 const romSha256='a'.repeat(64),report={romSha256,dllSha256:'b'.repeat(64),profiles:276,highIds:24,
  effects:276,apuWrites:828,frames:552,maxSpreadMs:0.2,residuals:276,batches:[batch(0,4,92),batch(3,96,184)]};
 const verify=changes=>checkSweep({...report,...changes},romSha256,{keys,parts});
 assert.equal(verify({}).batches,2);
 assert.throws(()=>verify({romSha256:'c'.repeat(64)}),/stale display/);
 assert.throws(()=>verify({batches:[report.batches[0],batch(3,96,160),batch(3,256,24)]}),/boundary/);
 assert.throws(()=>verify({effects:0}),/total effects/);
 assert.throws(()=>verify({batches:[batch(0,4,91),report.batches[1]]}),/Incomplete or reordered/);
 assert.throws(()=>verify({batches:[{...report.batches[0],timerSpreadMs:0.5}]}),/audio/);
 parts[255].objects[0]=160;
 assert.throws(()=>verify({}),/OAM residuals/);
});

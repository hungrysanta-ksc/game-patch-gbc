import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {profilePool,flashPatches} from '../tools/profile-pool.mjs';
import {expandProfile} from '../tools/verify-profile-pool.mjs';

test('Shared tile and row IDs leave palette, wrapped columns and attack slots exact',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-pool-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const raw={patterns:Buffer.alloc(48),maps:Buffer.alloc(1232),hit_maps:Buffer.alloc(704*3),
  hit_objects:Buffer.alloc(3*64),palette:Buffer.of(17,9)};
 raw.patterns[16]=128;raw.maps[0]=1;raw.maps[55]=1;raw.maps[671]=9;
 raw.hit_maps[0]=1;raw.hit_maps[352]=12;raw.hit_maps[2111]=10;
 raw.upper_maps=Buffer.from(raw.maps);raw.upper_maps[55]=2;
 raw.upper_hit_maps=Buffer.alloc(704);raw.upper_hit_objects=Buffer.alloc(64);
 const pool=profilePool(),fields={...raw};
 pool.pack(fields);
 assert.deepEqual([...fields.patterns],[0,0,1,0,0,0]);
 const {files,stats}=await pool.emit(dir);
 assert.equal(stats.tiles,2);assert.equal(stats.rows,3);
 const pages=new Map();
 for(const file of files){
  const text=await fs.readFile(file,'utf8'),bank=Number(text.match(/bank (\d+)/)[1]);
  pages.set(bank,Buffer.from(text.match(/\[\]=\{([0-9,]+)\}/)[1].split(',').map(Number)));
 }
 assert.deepEqual(expandProfile(fields,pages),raw);
});
test('No silent shortening on an oversized A738 difference or CHR pool',()=>{
 const all=Buffer.alloc(704,1);
 assert.throws(()=>flashPatches(Buffer.alloc(1232),all),/extent/);
 assert.throws(()=>flashPatches(Buffer.alloc(1232),Buffer.alloc(703)),/extent/);
 // 128..136 and 159..160 hold 11 full CHR pages.
 const limit=11*1024,patterns=Buffer.alloc((limit+1)*16);
 for(let i=0;i<=limit;i++)patterns.writeUInt16LE(i,16*i);
 assert.throws(()=>profilePool().pack({patterns}),/No free page/);
});

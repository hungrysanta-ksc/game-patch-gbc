import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {profilePool,flashPatches} from '../tools/profile-pool.mjs';
import {expandProfile} from '../tools/verify-profile-pool.mjs';

test('New map rows use the tails after summon programs with no wrap into CHR',()=>{
 const pool=profilePool();
 for(let i=0;i<3840;i+=11){
  const maps=Buffer.alloc(1232);
  for(let j=0;j<11;j++)maps.writeUInt16LE((i+j)%3840,56*j);
  const fields={maps,hit_maps:Buffer.alloc(704),patterns:Buffer.alloc(16)};
  pool.pack(fields);
  for(let j=0;j<11;j++){
   const id=(i+j)%3840;
   if(id<3456)continue;
   const key=fields.maps.readUInt16LE(j*2);
   assert.equal(137+(key>>7),[207,226,220][(id-3456)>>7]);
   assert.equal(key&127,id&127);
  }
 }
 const maps=Buffer.alloc(1232);maps.writeUInt16LE(3840);
 assert.throws(()=>pool.pack({maps,hit_maps:Buffer.alloc(704),patterns:Buffer.alloc(16)}),/No free page/);
});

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
test('Last CHR and row pages never alias and decode at the 8-bit bank register',()=>{
 const pool=profilePool(),patterns=Buffer.alloc(11265*16);
 for(let i=0;i<11265;i++)patterns.writeUInt16LE(i,16*i);
 let values;
 for(let n=0;n<303;n++){
  const maps=Buffer.alloc(1232);
  for(let j=0;j<11;j++)maps.writeUInt16LE(n*11+j,j*56);
  values={patterns:n?patterns.subarray(-16):patterns,maps,hit_maps:Buffer.alloc(704)};
  pool.pack(values);
 }
 assert.equal(128+(values.patterns.readUInt16LE(0)>>10),165);
 assert.equal((137+(values.maps.readUInt16LE(20)>>7))&255,31);
});

test('No silent shortening on an oversized A738 difference or CHR pool',()=>{
 const all=Buffer.alloc(704,1);
 assert.throws(()=>flashPatches(Buffer.alloc(1232),all),/extent/);
 assert.throws(()=>flashPatches(Buffer.alloc(1232),Buffer.alloc(703)),/extent/);
 // 128..136, 159..160 and 165 hold 12 full CHR pages, plus four half pages.
 const limit=12*1024+4*512,patterns=Buffer.alloc((limit+1)*16);
 for(let i=0;i<=limit;i++)patterns.writeUInt16LE(i,16*i);
 assert.throws(()=>profilePool().pack({patterns}),/No free page/);
});

test('Extension CHR keys skip every unused half-page and round trip at capacity',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-chr-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const pool=profilePool(),patterns=Buffer.alloc(14336*16);
 for(let i=0;i<14336;i++)patterns.writeUInt16LE(i,16*i);
 const raw={patterns,maps:Buffer.alloc(1232),hit_maps:Buffer.alloc(704),hit_objects:Buffer.alloc(64)};
 const fields={...raw};pool.pack(fields);
 for(let i=12288;i<14336;i++)assert.equal(fields.patterns.readUInt16LE(i*2),
  (38+((i-12288)>>9))*1024+(i&511));
 const pages=new Map();
 for(const file of (await pool.emit(dir)).files){
  const text=await fs.readFile(file,'utf8'),bank=Number(text.match(/bank (\d+)/)[1]);
  pages.set(bank,Buffer.from(text.match(/\[\]=\{([0-9,]+)\}/)[1].split(',').map(Number)));
 }
 for(const b of [203,204,208,197])assert.equal(pages.get(b).length,8192);
 assert.deepEqual(expandProfile(fields,pages),raw);
 assert.throws(()=>pool.pack({...raw,patterns:Buffer.alloc(16,255)}),/No free page/);
});

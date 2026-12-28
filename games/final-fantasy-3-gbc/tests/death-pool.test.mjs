import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {DeathPool} from '../tools/death-pool.mjs';
import {deathOwnership,deathCells,deathBounds,deathStamps,deathPictures,deathSourceVisible,sourceCoordinate} from '../tools/battle-death-resources.mjs';

function unpack(arrays,profile,i){
 const bytes=arrays['death_cells'+profile],pos=bytes[i*4],owners=bytes[i*4+1],id=bytes.readUInt16LE(i*4+2);
 const parts=[];
 if(id<11264){
  const masks=arrays['death_mask_'+(id>>10)],at=(id&1023)*16;
  parts.push({owner:owners,sy:masks.subarray(at,at+8),bits:masks.subarray(at+8,at+16)});
 }else{
  const masks=arrays.death_duals;
  for(let n=0;n<2;n++){
   const at=(id-11264)*34+n*17;
   parts.push({owner:masks[at],sy:masks.subarray(at+1,at+9),bits:masks.subarray(at+9,at+17)});
  }
 }
 assert.equal(parts.reduce((v,p)=>v|p.owner,0),owners);
 return {x:pos%20,y:Math.floor(pos/20),parts};
}

test('pooled mixed cells and both edge directions follow the 37 NES PPU/OAM publications',async()=>{
 const {data}=await input(),pool=new DeathPool(),views=[];
 for(const back of [false,true]){
  const options={formation:0,counts:[4,0,0,0],back},a=deathOwnership(data,options),cells=deathCells(a),bounds=deathBounds(a);
  const dx=Math.abs(a.p.enemyXOffset),stamps=Buffer.concat([deathStamps(false,a.glyphs,dx),deathStamps(true,a.glyphs,-dx)]);
  const profile=back?281:4,stamp=pool.stamp(dx,stamps);
  pool.view(profile,cells,bounds);
  views.push({options,a,cells,bounds,profile,stamp});
 }
 const arrays=Object.assign({},...pool.finish().map(p=>p.arrays));
 for(const {options,a,cells,bounds,profile,stamp} of views){
  const slots=arrays['death_bounds'+profile],edges=arrays['death_edges_'+stamp.bank],indices=arrays[stamp.name];
  assert.deepEqual(Buffer.concat(Array.from({length:8},(_,i)=>{const offset=slots.readUInt16LE(i*2)*26;return arrays.death_limits.subarray(offset,offset+26);})),bounds);
  const decoded=cells.map((_,i)=>unpack(arrays,profile,i));
  assert.deepEqual(decoded,cells.map(({x,y,parts})=>({x,y,parts})));
  assert.ok(decoded.some(c=>c.parts.length===2));
  const mask=170,{frames}=deathPictures(data,options,mask);
  assert.equal(frames.length,37);
  for(const frame of frames)for(const {x,y,parts} of decoded)for(const {owner,sy,bits} of parts){
   for(let r=0;r<8;r++)if(bits[r]){
    const cursor=frame.x[(sy[r]-48)>>3];
    const edge=edges[indices[(cursor+(options.back?32:0))*20+x]*8+(sy[r]&7)];
    for(let u=0;u<8;u++)if(bits[r]&(128>>u)){
     const [sx]=sourceCoordinate(a.p,x*8+u,y*8+r);
     assert.equal(!(owner&mask)||!!(edge&(128>>u)),deathSourceVisible(frame,sx,sy[r]));
    }
   }
  }
 }
});

test('shared mask IDs cross a 16 KiB bank and preserve independent owners and positions',()=>{
 const pool=new DeathPool(),cells=[];
 for(let n=0;n<1025;n++){
  const bits=Buffer.alloc(8);bits.writeUInt16LE(n+1);
  const i=n%200;cells.push({x:i%20,y:Math.floor(i/20),parts:[{owner:128,sy:Buffer.alloc(8,48),bits}]});
 }
 for(let i=0;i<6;i++)pool.view(4+i,cells.slice(i*200,i*200+200),Buffer.alloc(208));
 const moved={x:19,y:10,parts:[{...cells[1024].parts[0],owner:1}]};
 pool.view(255,[moved],Buffer.alloc(208));
 const arrays=Object.assign({},...pool.finish().map(p=>p.arrays));
 assert.equal(arrays.death_mask_0.length,16384);
 assert.equal(arrays.death_mask_1.length,16);
 assert.deepEqual(unpack(arrays,9,23),cells[1023]);
 assert.deepEqual(unpack(arrays,9,24),cells[1024]);
 assert.deepEqual(unpack(arrays,255,0),moved);
});

test('An odd number of edge patterns preserves the next party DMA alignment',()=>{
 const pool=new DeathPool();
 pool.stamp('single',Buffer.alloc(10240,7));
 pool.limits.intern(Buffer.alloc(26));
 const page=pool.finish().find(p=>p.bank===17);
 assert.equal(page.bytes%16,0);
 assert.deepEqual(page.arrays.death_edges_17,Buffer.concat([Buffer.alloc(8,7),Buffer.alloc(8)]));
});

test('invalid owners, colliding stamp keys and exhausted slot dictionaries fail before linking',()=>{
 const pool=new DeathPool(),part={owner:128,sy:Buffer.alloc(8),bits:Buffer.alloc(8,255)},cell={x:0,y:0,parts:[part]};
 assert.throws(()=>pool.view(4,[{...cell,parts:[part,part]}],Buffer.alloc(208)),/owner/);
 pool.stamp('pair',Buffer.alloc(10240));
 assert.throws(()=>pool.stamp('pair',Buffer.alloc(10240,255)),/collision/);
 for(let i=0;i<32;i++)pool.view(i+4,[cell],Buffer.concat(Array.from({length:8},(_,j)=>Buffer.alloc(26,i*8+j))));
 const extra=i=>{const b=Buffer.alloc(26);b.writeUInt16LE(i);return b;};
 const row=pool.view(36,[cell],Buffer.concat(Array.from({length:8},(_,j)=>extra(256+j))));
 assert.equal(pool.pages.get(row.bank).arrays.death_bounds36.readUInt16LE(0),256);
 for(let i=264;i<Math.floor(16384/26);i++)pool.limits.intern(extra(i));
 assert.throws(()=>pool.limits.intern(extra(630)),/slot bounds capacity/);
});

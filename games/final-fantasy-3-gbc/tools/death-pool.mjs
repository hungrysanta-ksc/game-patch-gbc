// BAA2/BB13/A247 identify slots independently of shared CHR. Only the
// position and slot mask belong to a view. Preserve the original source
// rows and every bit, including mixed cells at the 28px boundary.
import {check} from './source.mjs';

function dictionary(width,limit,what){
 const entries=[],index=new Map();
 return {entries,intern(bytes){
  check(bytes.length===width,'Invalid '+what+' width');
  const key=bytes.toString('hex');
  if(!index.has(key)){
   check(entries.length<limit,'Death '+what+' capacity');
   index.set(key,entries.length);
   entries.push(Buffer.from(bytes));
  }
  return index.get(key);
 }};
}

// A single owner uses an 8-byte row of source Y coordinates and eight
// bytes of dots. Index the recurring rows separately. Keep 256 masks
// together so the key's high byte selects the bank and pointer directly.
// 226 ends with the underwater decoder. Reserve a full future mask
// page beside the fixed strike resources in 54 instead. Bank 125
// holds encounter profiles. Three 2560-byte pages fit after the 8 KiB
// native audio prefix in 5, addressed through the same mask directory.
export const maskBanks=[
 ...Array.from({length:50},(_,i)=>172+Math.floor(i/5)),
 ...Array(6).fill(31),...Array(6).fill(123),
 25,25,25,26,26,26,27,27,27,73,182,9,207,79,5,157,54,219,208,7,
 // Reclaimed ring banks, each logical page holds 256 masks.
 ...Array(6).fill(152),...Array(3).fill(157)
];
export class DeathPool{
 single=dictionary(16,maskBanks.length*256,'mask');
 dual=dictionary(34,1440,'mixed mask');
 limits=dictionary(26,Math.floor(16384/26),'slot bounds');
 stampSets=new Map();
 stampBanks=new Map();
 pages=new Map();

 put(bank,name,bytes){
  if(!this.pages.has(bank))this.pages.set(bank,{bank,bytes:0,arrays:{}});
  const page=this.pages.get(bank);
  check(bytes.length&&page.bytes+bytes.length<=16384&&!page.arrays[name],'Death pool bank '+bank+' '+name);
  page.bytes+=bytes.length;page.arrays[name]=bytes;
 }

 // Graphics 13 projects three edge glyphs onto 20 columns. An index
 // addresses all eight rows of the same cursor/column in the same bank.
 // Both directions (or both bands for 348) remain independently addressable.
 stamp(key,source){
  if(this.stampSets.has(key)){
   const s=this.stampSets.get(key);
   check(s.source.equals(source),'Death edge key collision');
   return s;
  }
  check(source.length===10240,'Invalid death edge pair');
  // Preserve the first four banks of seven projections. Their CHR
  // tails leave room for one more 1280-byte stamp in 17 and 19.
  // The summit adds a fifth independent edge dictionary on 255.
  const n=this.stampSets.size,bank=n<28?17+Math.floor(n/7):[17,19,...Array(10).fill(255)][n-28];
  check(bank,'Death edge bank capacity');
  if(!this.stampBanks.has(bank))this.stampBanks.set(bank,dictionary(8,256,'edge'));
  const edges=this.stampBanks.get(bank),name='death_stamps_'+key,indices=Buffer.alloc(1280);
  for(let i=0;i<1280;i++){
   const rows=Buffer.alloc(8),start=Math.floor(i/20)*160+i%20;
   for(let y=0;y<8;y++)rows[y]=source[start+y*20];
   indices[i]=edges.intern(rows);
  }
  const result={bank,name,source,index:this.stampSets.size};
  this.stampSets.set(key,result);this.put(bank,name,indices);
  return result;
 }

 view(profile,cells,bounds){
  check(cells.length>0&&cells.length<=220&&bounds.length===208,'Invalid death view');
  const entries=Buffer.alloc(cells.length*4),slots=Buffer.alloc(16),seen=new Set();
  cells.forEach(({x,y,parts},i)=>{
   const at=y*20+x;
   check(x>=0&&x<20&&y>=0&&y<11&&!seen.has(at)&&[1,2].includes(parts.length),'Invalid death cell');seen.add(at);
   let owners=0;
   for(const {owner,sy,bits} of parts){
    check(owner>0&&owner<=128&&!(owner&(owner-1))&&!(owners&owner)&&sy.length===8&&bits.length===8,'Invalid death mask owner');
    owners|=owner;
   }
   let id=parts.length===1?this.single.intern(Buffer.concat([parts[0].sy,parts[0].bits])):
    12288+this.dual.intern(Buffer.concat(parts.flatMap(p=>[Buffer.of(p.owner),p.sy,p.bits])));
   if(parts.length===1&&id>=12288)id+=4096; // reserve mixed-mask keys
   entries[i*4]=at;entries[i*4+1]=owners;entries.writeUInt16LE(id,i*4+2);
  });
  for(let i=0;i<8;i++)slots.writeUInt16LE(this.limits.intern(bounds.subarray(i*26,i*26+26)),i*2);
  const bytes=entries.length+slots.length;
  // After 189, reuse the spare tail before the other party resources.
  // Pages 17..20 hold edge stamps and must stay independent.
  // Bank 6 starts with 4128 bytes of audio data. Keep its base fixed.
  // 25..27 already hold 768 masks apiece. The terrain arrays are
  // linked last. Keep cell records together in the intervening 3 KiB.
  // Preserve room for the D219 interpreter in 24. Overflow uses the
  // same cell directory in 207 without an extra lookup or transfer.
  // 172..181 have five 2560-byte mask pages each, leaving 3584 bytes.
  // Bank 11 ends with the linked job/status directory. Bank 207
  // also holds summon 2 and a 256-mask page added in finish().
  // Leave 29 to the three variable-size strike tables. The same 2560
  // bytes of indexed records fit beside the Odin row decoder in 45.
  // Native audio occupies 4000..5FFF in 3. These bank-addressed
  // indices use at most 4 KiB of its tail. Move the other 4 KiB
  // beside the summit maps in 254 via the same banked directory.
  // 52 contains the D219 script reader, save code and weapon poses.
  // Split the last 8 KiB across the two 28-chunk B909 selector tails.
  // Keep each view and its 16-byte bounds index in one bank. The
  // 36-chunk pair in 252/253 has no such reservation.
  // Keep complete records in the remaining tails beside summon data (207),
  // the battle code (42) and the mask page (9). No additional WRAM table.
  const pages=[183,184,185,186,187,188,189,21,22,23,24,216,6,34,224,225,25,26,27,53,58,164,45,157,79,43,74,11,207,172,173,174,175,176,177,178,179,180,181,3,254,4,196,42,9,232,250,251];
  const bank=pages.find(id=>(this.pages.get(id)?.bytes??0)+bytes<=([34,224,225].includes(id)?7000:[3,254,250,251].includes(id)?4096:id===4?2304:id===196?1024:id===42?768:id===9?1536:id===6?11264:id===24?2432:id===11?736:id<25?10240:id<=27?3072:id===53?3584:id===58?10240:id===216?13312:id===45?2560:id===157?2048:id===79?3520:id===43?3072:id===74?2180:id===207?11776:id>=172&&id<=181?3584:16384));
  check(bank,'Death cell index bank capacity');
  this.put(bank,'death_cells'+profile,entries);
  this.put(bank,'death_bounds'+profile,slots);
  return {bank,bytes,count:cells.length};
 }

 finish(){
  // Party CHR follows these arrays in banks 17..20. Keep the ROM
  // DMA source aligned even with an odd number of eight-byte edges.
  for(const [bank,edges] of this.stampBanks){
   const bytes=edges.entries.length*8;
   this.put(bank,'death_edges_'+bank,Buffer.concat(edges.entries,bytes+(bytes&8)));
  }
  const rows=dictionary(8,2048,'source rows');
  for(let i=0;i<this.single.entries.length;i+=256){
   const page=i>>8,masks=this.single.entries.slice(i,i+256);
   const packed=Buffer.alloc(masks.length*10);
   for(const [j,mask] of masks.entries()){
    packed.writeUInt16LE(rows.intern(mask.subarray(0,8)),10*j);
    mask.copy(packed,10*j+2,8);
   }
   this.put(maskBanks[page],'death_mask_'+page,packed);
  }
  if(rows.entries.length)this.put(163,'death_rows',Buffer.concat(rows.entries));
  // Reclaimed bank 156 leaves the entire final dialogue page in 30.
  // Mixed cells retain both independent owners in one transfer.
  if(this.dual.entries.length)this.put(68,'death_duals',Buffer.concat(this.dual.entries.slice(0,480)));
  if(this.dual.entries.length>480)this.put(158,'death_duals_extra',Buffer.concat(this.dual.entries.slice(480,960)));
  if(this.dual.entries.length>960)this.put(156,'death_duals_tail',Buffer.concat(this.dual.entries.slice(960)));
  this.put(46,'death_limits',Buffer.concat(this.limits.entries));
  return [...this.pages.values()].sort((a,b)=>a.bank-b.bank);
 }
}

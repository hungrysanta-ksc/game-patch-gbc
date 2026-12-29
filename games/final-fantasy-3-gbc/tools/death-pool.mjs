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

export class DeathPool{
 // Keep quarter page 29 in 154 and pages 30..32 in 123. Leave
 // 64 mixed records (2,176 bytes) alongside the cell spill in 30.
 single=dictionary(16,16640+3*256,'mask');
 dual=dictionary(34,1024,'mixed mask');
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
  const bank=17+Math.floor(this.stampSets.size/7);
  check(bank<=20,'Death edge bank capacity');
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
  // 25..27 already hold half-page masks. The terrain arrays are
  // linked last. Keep cell records together in the intervening 3 KiB.
  // Preserve room for the D219 interpreter in 24. Overflow uses the
  // same cell directory in 207 without an extra lookup or transfer.
  // Bank 11 ends with the linked job/status directory. Bank 207
  // also holds summon 2 and the 4 KiB death_mask_18 added in finish().
  const pages=[183,184,185,186,187,188,189,21,22,23,24,216,6,34,224,225,25,26,27,53,58,164,29,157,79,43,74,11,207,30];
  const bank=pages.find(id=>(this.pages.get(id)?.bytes??0)+bytes<=([34,224,225].includes(id)?7000:id===6?11264:id===24?2432:id===11?736:id<25?10240:id<=27?3072:id===53?3584:id===58?2560:id===216?13312:id===29?3584:id===157?2048:id===79?3520:id===43?3072:id===74?2180:id===207?9728:id===30?12288:16384));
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
  // Keep the ten full pages. Use half pages alongside the party
  // resources. Start the quarter pages after the two halves in 31.
  for(let i=0;i<this.single.entries.length;){
   const tail=i>=10240,small=i>=12800;
   const size=small?256:tail?512:1024,page=small?15+(i-12800)/256:tail?10+(i-10240)/512:i/1024;
   // Quarter pages follow the hand rows or share spare kernel space.
   this.put(small?[73,182,9,207,163,163,163,163,79,125,157,226,5,5,154,123,123,123][page-15]:page>=13?31:tail?25+page-10:172+page,'death_mask_'+page,Buffer.concat(this.single.entries.slice(i,i+size)));
   i+=size;
  }
  // Two full pages of 480 pairs each, then at most 64 more pairs.
  if(this.dual.entries.length)this.put(68,'death_duals',Buffer.concat(this.dual.entries.slice(0,480)));
  if(this.dual.entries.length>480)this.put(158,'death_duals_extra',Buffer.concat(this.dual.entries.slice(480,960)));
  if(this.dual.entries.length>960)this.put(30,'death_duals_tail',Buffer.concat(this.dual.entries.slice(960)));
  this.put(46,'death_limits',Buffer.concat(this.limits.entries));
  return [...this.pages.values()].sort((a,b)=>a.bank-b.bank);
 }
}

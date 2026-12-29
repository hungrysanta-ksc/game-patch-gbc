// A37F loads monster CHR once. A247 composes the plane separately.
// Keep physical tile numbers local to the encounter, including all padding
// borrowed by B589. Index full bytes, never silhouette or palette proximity.
import fs from 'node:fs/promises';
import {check} from './source.mjs';

// Full pages use 10 low bits. Sparse extension keys leave a gap
// after each 512-tile tail so contiguous DMA runs never cross banks.
export const chrTails=[203,204,208,197,202,215,153,155,33,44,75,229,249];
export function chrBank(key){
 const page=key>>>10;
 return page<38?128+page:chrTails[page-38];
}
class Dictionary {
 constructor(first,limit,bits,size,name){
  Object.assign(this,{first,limit,bits,size,name,records:[],ids:new Map()});
 }
 index(bytes){
  check(bytes.length%this.size===0,'Incomplete '+this.name);
  const result=Buffer.alloc(bytes.length/this.size*2);
  for(let at=0;at<bytes.length;at+=this.size){
   const row=bytes.subarray(at,at+this.size),key=row.toString('hex');
   if(!this.ids.has(key)){
    const id=this.records.length;
    // Leave 6 KiB for masks and death cells on 157.
    // Masks no longer share 154. Keep the existing slot numbers, including unused gaps.
    check(id<this.limit,'No free page for '+this.name);
    this.ids.set(key,id);this.records.push(Buffer.from(row));
   }
   const id=this.ids.get(key);
   check(this.records[id].equals(row),'Pattern mismatch');
   // Keep the original 128/137 address bases in the hot row and tile
   // readers. Additional pages follow the original row pool.
   result.writeUInt16LE(this.key(id),at/this.size*2);
  }
  return result;
 }
 key(id){
  if(this.first===156)return id<192?id:id<313?256+id-192:id<505?512+id-313:768+id-505;
  if(this.first===137)return Math.floor(id/341)*512+id%341;
  if(this.first===128&&id>=20864)return 49*1024+id-20864;
  if(this.first===128&&id>=19840)return (47+((id-19840)>>9))*1024+(id-19840)%512;
  if(this.first===128&&id>=18816)return 46*1024+id-18816;
  if(this.first===128&&id>=18304)return 45*1024+id-18304;
  if(this.first===128&&id>=17280)return 44*1024+id-17280;
  if(this.first===128&&id>=16768)return 43*1024+id-16768;
  if(this.first===128&&id>=14720)return 33*1024+id-14720;
  if(this.first===128&&id>=12288)return (38+((id-12288)>>9))*1024+(id&511);
  if(this.first===128&&id>=11*1024)return id+26*1024;
  if(this.first===128&&id>=9*1024)return id+22*1024;
  return id;
 }
 async emit(dir){
  const files=[];let stride=this.first===137?341:this.first===156?192:1<<this.bits;
  for(let i=0;i<this.records.length;i+=stride){
   if(this.first===128&&i>=12288)stride=(i>=19840&&i<20864)||i===18304||i===16768?512:i>=14720?1024:Math.min(512,14720-i);
   if(this.first===156)stride=i===192?121:i===505?195:192;
   const bank=this.first===128?chrBank(this.key(i)):this.first===137&&i===16*341?52:this.first===156&&i===313?154:this.first===156&&i===505?232:this.first+(this.key(i)>>this.bits);
   const bytes=Buffer.concat(this.records.slice(i,i+stride));
   const file=dir+'/pool'+bank+'.c';
   check(bytes.length<=16384,'Pool page size');
   await fs.writeFile(file,'#pragma bank '+bank+'\n#include <stdint.h>\nconst uint8_t '+this.name+bank+'[]={'+bytes.join()+'};\n');
   files.push(file);
  }
  return files;
 }
}

// A738 starts from the same 64-byte attribute table every time.
// A slot indexes a count and (address, value) pairs, including zero changes.
export function attributePatches(normal,states){
 check(normal.length===64&&states.length%64===0,'Flash attribute extent');
 const bytes=Array(states.length/64);
 for(let slot=0;slot<states.length/64;slot++){
  const at=bytes.length;
  check(at<=255,'Flash attribute offset');
  bytes[slot]=at;bytes.push(0);
  for(let i=0;i<64;i++)if(states[64*slot+i]!==normal[i]){
   bytes.push(i,states[64*slot+i]);bytes[at]++;
  }
  check(bytes[at]<=32,'Flash attribute scratch');
 }
 return Buffer.from(bytes);
}

// A738 selects a physical slot. Preserve interior holes as well as
// the future reserve slots. Both tile IDs and attributes can change
// where NES palette groups cross a CGB cell boundary.
export function flashPatches(rows,hits){
 check(rows.length===1232&&hits.length>0&&hits.length%704===0&&hits.length<=8*704,'Flash source extent');
 const base=Buffer.concat(Array.from({length:22},(_,i)=>rows.subarray(i*56,i*56+32)));
 const directory=Buffer.alloc(hits.length/352),parts=[directory];
 let offset=directory.length;
 for(let i=0;i<hits.length;i+=704){
  const changes=[0],restored=Buffer.from(base);
  for(let k=0;k<704;k++)if(base[k]!==hits[i+k]){
   changes[0]++;changes.push(k&255,k>>8,hits[i+k]);restored[k]=hits[i+k];
  }
  check(changes[0]<=255&&restored.equals(hits.subarray(i,i+704)),'Flash patch extent');
  directory.writeUInt16LE(offset,i/352);
  parts.push(Buffer.from(changes));offset+=changes.length;
 }
 return Buffer.concat(parts);
}

export function profilePool(compact=false){
 const tiles=new Dictionary(128,19840+2*512+2*1024,10,16,'chr_pool'),short=new Dictionary(137,16*341+272,9,48,'row_pool'),wide=new Dictionary(156,192+121+192+195,8,84,'row_pool');
 // The A247 ring scrolls through 56 cells. Omit only a proven blank
 // suffix. Back attacks and off-screen reserves can occupy either end.
 const rows={
  index(bytes){
   const refs=Buffer.alloc(bytes.length/56);
   for(let at=0;at<bytes.length;at+=112){
    const r=bytes.subarray(at,at+112);
    const compact=r.subarray(32,56).every(v=>!v)&&r.subarray(88).every(v=>v===8);
    const width=compact?32:56,packed=Buffer.alloc(width*3/2);
    r.copy(packed,0,0,width);
    // Only palette and VRAM bank bits occur. Do not discard priority or flip.
    for(let x=0;x<width;x+=2){
     const lo=r[56+x],hi=r[57+x];
     check((lo|hi)<16,'Unsupported ring attribute');
     packed[width+(x>>1)]=lo|(hi<<4);
    }
    // An already interned short row keeps its key forever. Once the
    // last short page fills, a new row can use the existing 56-column
    // reader without another bank table or a runtime branch.
    if(compact&&short.records.length===short.limit&&!short.ids.has(packed.toString('hex'))){
     const full=Buffer.alloc(84);
     r.copy(full,0,0,56);packed.copy(full,56,32);
     full.fill(0x88,72);
     refs.writeUInt16LE(0x8000|wide.index(full).readUInt16LE(),at/56);
    }else if(compact)short.index(packed).copy(refs,at/56);
    else refs.writeUInt16LE(0x8000|wide.index(packed).readUInt16LE(),at/56);
   }
   return refs;
  }
 };
 let before=0,after=0;
 return {
  pack(values){
   const sum=()=>Object.values(values).reduce((n,b)=>n+Math.max(1,b.length),0);
   before+=sum();values.patterns=tiles.index(values.patterns);
   // Restore the full extent before the first DMA. Only the trailing
   // references to dictionary tile zero can be implied on a 128-tile page.
   if(compact){
    const refs=values.patterns;
    check(tiles.records[0].every(v=>!v)&&refs.length>=256&&refs.length<=448,'Blank CHR prefix');
    let n=refs.length/2;
    if(n===128)while(n>1&&!refs.readUInt16LE(2*n-2))n--;
    values.patterns=Buffer.concat([Buffer.from([n]),refs.subarray(0,2*n)]);
   }
   for(const prefix of values.upper_maps?['','upper_']:['']){
    const key=prefix+'maps',h=prefix+'hit_maps',plane=values[key];
    const attr=prefix+'hit_attributes';
    // Keep the largest nonempty OAM prefix for this view. The runtime
    // restores the trailing zero bytes before publishing all 16 objects.
    const obj=prefix+'hit_objects',data=values[obj];
    if(data){
     const count=data.length/64;
     let stride=0;
     for(let i=0;i<data.length;i++)if(data[i])stride=Math.max(stride,1+(i%64));
     values[obj]=Buffer.concat([Buffer.of(stride),...Array.from({length:count},(_,i)=>data.subarray(i*64,i*64+stride))]);
    }
    values[attr]=attributePatches(values[prefix+'hit_normal'],values[attr]);
    values[h]=flashPatches(plane,values[h]);
    values[key]=rows.index(Buffer.concat(Array.from({length:22},(_,i)=>{
     const at=(i>>1)*56+(i&1)*616;return plane.subarray(at,at+56);
    })));
   }
   after+=sum();
  },
  async emit(dir){
   const files=[...await tiles.emit(dir),...await short.emit(dir),...await wide.emit(dir)];
   return {files,stats:{tiles:tiles.records.length,rows:short.records.length+wide.records.length,before,after,
    bytes:after+tiles.records.length*16+short.records.length*48+wide.records.length*84}};
  }
 };
}

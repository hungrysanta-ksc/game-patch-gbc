// A37F loads monster CHR once. A247 composes the plane separately.
// Keep physical tile numbers local to the encounter, including all padding
// borrowed by B589. Index full bytes, never silhouette or palette proximity.
import fs from 'node:fs/promises';
import {check} from './source.mjs';

// Full pages use 10 low bits. Sparse extension keys leave a gap
// after each 512-tile tail so contiguous DMA runs never cross banks.
export const chrTails=[203,204,208,197,202,215,153,155,33,44,75,229,249,151,154];
export function chrBank(key){
 const page=key>>>10;
 return page<38?128+page:chrTails[page-38];
}
class TileDictionary {
 constructor(){
  Object.assign(this,{limit:24960,size:16,name:"chr_pool",records:[],ids:new Map()});
 }
 index(bytes){
  check(bytes.length%this.size===0,'Incomplete '+this.name);
  const result=Buffer.alloc(bytes.length/this.size*2);
  for(let at=0;at<bytes.length;at+=this.size){
   const row=bytes.subarray(at,at+this.size),key=row.toString('hex');
   if(!this.ids.has(key)){
    const id=this.records.length;
    check(id<this.limit,'No free page for '+this.name);
    this.ids.set(key,id);this.records.push(Buffer.from(row));
   }
   const id=this.ids.get(key);
   check(this.records[id].equals(row),'Pattern mismatch');
   result.writeUInt16LE(this.key(id),at/this.size*2);
  }
  return result;
 }
 key(id){
  if(id>=20864)return 49*1024+id-20864;
  if(id>=19840)return (47+((id-19840)>>9))*1024+(id-19840)%512;
  if(id>=18816)return 46*1024+id-18816;
  if(id>=18304)return 45*1024+id-18304;
  if(id>=17280)return 44*1024+id-17280;
  if(id>=16768)return 43*1024+id-16768;
  if(id>=14720)return 33*1024+id-14720;
  if(id>=12288)return (38+((id-12288)>>9))*1024+(id&511);
  if(id>=11*1024)return id+26*1024;
  if(id>=9*1024)return id+22*1024;
  return id;
 }
 async emit(dir){
  const files=[];let stride=1024;
  for(let i=0;i<this.records.length;i+=stride){
   if(i>=12288)stride=(i>=19840&&i<20864)||i===18304||i===16768?512:i>=14720?1024:Math.min(512,14720-i);
   const bank=chrBank(this.key(i));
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

// A247 can display either end of the 56-column ring. Elide only pairs
// whose tile and attribute bytes are precisely the clear values. Keep
// single-pass addressing: 4-bit page, 12-bit offset in four-byte units.
// Every record is wholly inside one bank. No per-row WRAM directory.
class RingRows {
 ids=new Map();
 pages=[];
 bytes=0;
 index(bytes){
  check(bytes.length===1232,'Ring width');
  const refs=Buffer.alloc(22);
  for(let at=0;at<bytes.length;at+=112){
   const row=bytes.subarray(at,at+112),key=row.toString('hex');
   if(!this.ids.has(key)){
    const clear=i=>!row[i]&&!row[i+1]&&row[56+i]===8&&row[57+i]===8;
    let l=0,r=56;
    while(l<r&&clear(r-2))r-=2;
    while(l<r&&clear(l))l+=2;
    const n=r-l,len=(2+n*3/2+3)&~3;
    let page=this.pages.at(-1);
    if(!page||page.used+len>16384){
     check(this.pages.length<9,'No free ring page');
     page={data:Buffer.alloc(16384),used:0};
     this.pages.push(page);
    }
    const offset=page.used,data=page.data;
    data[offset]=l;data[offset+1]=n;
    row.copy(data,offset+2,l,r);
    for(let x=0;x<n;x+=2){
     const lo=row[56+l+x],hi=row[57+l+x];
     check((lo|hi)<16,'Unsupported ring attribute');
     data[offset+2+n+x/2]=lo|(hi<<4);
    }
    this.ids.set(key,(this.pages.length-1)*4096+offset/4);
    page.used+=len;this.bytes+=len;
   }
   refs.writeUInt16LE(this.ids.get(key),at/56);
  }
  return refs;
 }
 async emit(dir){
  const files=[];
  for(const [i,{data,used}]of this.pages.entries()){
   const bank=137+i,file=dir+'/pool'+bank+'.c';
   await fs.writeFile(file,'#pragma bank '+bank+'\n#include <stdint.h>\nconst uint8_t row_pool'+bank+'[]={'+data.subarray(0,used).join()+'};\n');
   files.push(file);
  }
  return files;
 }
}

export function profilePool(compact=false){
 const tiles=new TileDictionary(),rows=new RingRows();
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
   const files=[...await tiles.emit(dir),...await rows.emit(dir)];
   return {files,stats:{tiles:tiles.records.length,rows:rows.ids.size,rowPages:rows.pages.length,rowBytes:rows.bytes,before,after,
    bytes:after+tiles.records.length*16+rows.bytes}};
  }
 };
}

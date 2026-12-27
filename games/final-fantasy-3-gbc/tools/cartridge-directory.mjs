import {check} from './source.mjs';

// PC experiment. The NES ID and A02A count tuple stay intact. Each
// formation lives on one logical descriptor page, not one physical
// 16 KiB bank. The page-local addresses belong to the linker only.
export function cartridgeDirectory(inventory){
 const directory=Array.from({length:512},()=>null),pages=[];
 let profiles=0,swaps=0;
 for(const f of inventory.formations){
  if(!f.group&&!f.event&&!f.chest)continue;
  const rows=f.combinations.filter(c=>!c.issue);
  if(!rows.length)continue;
  const extra=f.id===340?2:0,need=rows.length*2+extra;
  check(Number.isInteger(f.id)&&f.id>=0&&f.id<512&&!directory[f.id]&&need<=252,'Invalid local formation '+f.id);
  let p=pages.at(-1);
  if(!p||p.used+need>256){
   check(pages.length<255,'Directory page overflow');
   pages.push(p={used:4,ids:[]});
  }
  const first=p.used;
  const tuples=rows.map(({counts})=>{
   check(counts.length===4&&counts.every(n=>Number.isInteger(n)&&n>=0&&n<=15),'Invalid A02A counts');
   return counts.reduce((v,n)=>(v<<4)|n,0);
  });
  check(new Set(tuples).size===tuples.length,'Duplicate count tuple');
  directory[f.id]={page:pages.length-1,first,tuples};
  p.ids.push(f.id);p.used+=need;profiles+=2*rows.length;swaps+=extra;
 }
 // 4-byte header per ID: page ($ff absent), first local index,
 // 16-bit offset into a length-prefixed table of 16-bit count keys.
 const packed=Buffer.alloc(4*512+profiles+pages.reduce((n,p)=>n+p.ids.length,0),255);
 check(packed.length<=16384,'Formation keys overflow one bank');
 let offset=2048;
 for(const [id,d] of directory.entries())if(d){
  packed[4*id]=d.page;packed[4*id+1]=d.first;
  packed.writeUInt16LE(offset,4*id+2);
  packed[offset++]=d.tuples.length;
  for(const key of d.tuples){packed.writeUInt16LE(key,offset);offset+=2;}
 }
 check(offset===packed.length&&profiles===inventory.summary.candidateProfiles,'Directory size');
 return {pages,directory,profiles,swaps,bytes:packed.length,packed};
}

export function localProfile(packed,id,counts,back,replaced=false){
 if(!Number.isInteger(id)||id<0||id>=512||packed[id*4]===255||
    counts.length!==4||!counts.every(n=>Number.isInteger(n)&&n>=0&&n<=15)||
    ![0,1].includes(+back)||replaced&&id!==340)return null;
 const offset=packed.readUInt16LE(id*4+2),n=packed[offset],key=counts.reduce((v,c)=>v*16+c,0);
 for(let j=0;j<n;j++)if(key===packed.readUInt16LE(offset+1+j*2)){
  if(replaced&&key!==0x2000)return null;
  return [packed[id*4],packed[4*id+1]+2*(replaced?n:j)+Number(back)];
 }
 return null;
}

import {sourceColumn,sourceRow} from './battle-resident-bg.mjs';
import {check,hash} from './source.mjs';
import {tailAssets} from './battle-entry-tail-source.mjs';
import {initializedBattle} from './battle-transition-source.mjs';

// B469 → B909 updates four NES tiles at a time. Compile the spatial
// selectors once. The eight shifts still come from the live entry tail.
// Slots 0..127 keep the final enemy, 128..159 the terrain. Before input
// the death/stone pool at 160..255 can display the emerging pattern.
export function risingBoss(rom,p,bg,shared){
 const graphic=p.tailSeed[66]&31,a=tailAssets(rom).bosses[graphic],b=p.initialPpu;
 const top=p.enemyYOffsets[0];
 check(((graphic===4&&a.chunks===13&&top===4)||(graphic===21&&a.chunks===9&&top===4)||(graphic===7&&a.chunks===28&&top===4)||(graphic===8&&a.chunks===36&&top===4)||((graphic===11||graphic===22)&&a.chunks===14&&top===4)||(graphic===15&&a.chunks===6&&top===4)||(graphic===17&&a.chunks===9&&top===4)||(graphic===3&&a.chunks===18&&top===4)||(graphic===0&&a.chunks===16&&top===4)||((graphic===1||graphic===2||graphic===18)&&a.chunks===20&&top===4)||(graphic===20&&a.chunks===9&&top===6)||((graphic===16||graphic===19)&&a.chunks===9&&top===4)||((graphic===13||graphic===12)&&a.chunks===6&&top===6))&&Math.abs(p.enemyXOffset)===(graphic===7?6:graphic===8||graphic===22?4:graphic===18||graphic===19?8:2)&&p.enemyYOffsets[1]===top,'Registered rising plane');
 const raw=rom.subarray(a.begin,a.begin+64*a.chunks);
 const parts=Array.from({length:a.chunks},()=>new Map()),layout=new Map();
 for(let y=top;y<88;y++)for(let x=0;x<160;x++){
  const dx=x-p.enemyXOffset,sx=sourceColumn(p,dx),sy=sourceRow(p,dx,y-top);
  const tx=sx>>3,ty=sy>>3,t=b[0x2000+ty*32+tx],pl=(b[0x23c0+(ty>>2)*8+(tx>>2)]>>(((ty&2)<<1)+(tx&2)))&3,off=t*16+(sy&7)-0x700;
  if(off<0||off>=raw.length){check(!(b[0x700+off]|b[0x708+off]),'No external boss dots');continue;}
  if(!(b[0x700+off]|b[0x708+off]))continue;
  const n=(y>>3)*56+(x>>3),block=parts[off>>6];
  if(!block.has(n))block.set(n,[]);
  block.get(n).push([y,x,off,7-(sx&7),pl]);
  if(!layout.has(n))layout.set(n,new Set());layout.get(n).add(pl);
 }
 // Keep each new CHR block contiguous. An old cell stays live until a
 // replacement is ready; a shared border can be completed by a later block.
 // Bahamut shares shades 0..2 across its two attribute regions. Route
 // a seam to the palette owning shade 3 in *any* of the eight shifts.
 if(graphic===18||graphic===0||graphic===16){
  check(p.bgPalette.subarray(0,6).equals(p.bgPalette.subarray(8,14)),'Bahamut shared ramp');
  for(const [k,owners] of layout)if(owners.size>1){
   const active=new Set();
   for(const block of parts)for(const [,,off,bit,pl] of block.get(k)??[])for(let s=0;s<8;s++){
    const j=bit+((off&1)?-s:s);
    if(j>=0&&j<8&&(raw[off]&raw[off+8]&(1<<j)))active.add(pl);
   }
   check(active.size<=1,'Incompatible Bahamut highlights');
   layout.set(k,active.size?active:new Set([0]));
  }
 }
 const keys=[...layout.keys()],ids=new Map(),palette=Buffer.alloc(8),updates=[];
 for(const [i,k]of [0,5,6,1].entries())palette.writeUInt16LE(p.bgPalette.readUInt16LE(2*k),2*i);
 const index=[0],code=[],tables=shared?Array.from({length:shared.length/256},(_,i)=>shared.subarray(256*i,256*i+256)):[],final=Buffer.alloc(keys.length*16);
 const written=[];
 for(const [j,block]of parts.entries()){
  const used=new Set(ids.values()),cells=[...block.keys()];
  // All $C8 callers share the same selectors, even when their hit palette
  // deduplicates more CHR than the summit variant. Reserve its full prefix.
  let slot=Math.max(graphic===8?170:160,bg.patterns.length/16+32);
  while(cells.some((_,i)=>used.has(slot+i)))slot++;
  check(slot+cells.length<=256&&cells.length<=16,'Entry-only VRAM window');
  const retire=[...ids.keys()].filter(k=>!parts.slice(j).some(b=>b.has(k)));
  updates.push(cells.length+retire.length);
  for(const k of retire){ids.delete(k);updates.push(k%56,Math.floor(k/56),bg.maps[k],bg.maps[616+k]-8);}
  if(!block.size){index.push(code.length);continue;}
  const initial=Buffer.concat(cells.map((k,i)=>{
   ids.set(k,slot+i);
   updates.push(k%56,Math.floor(k/56),slot+i,layout.get(k).size===1?[...layout.get(k)][0]:4);
   const start=keys.indexOf(k)*16;return final.subarray(start,start+16);
  }));
  const groups=new Map();
  for(const [k,dots]of block)for(const [y,x,off,bit,pl]of dots){
   const to=keys.indexOf(k)*16+2*(y&7),key=to*4096+off;
   if(!groups.has(key))groups.set(key,{to,off,bits:[],swap:layout.get(k).size===2&&pl===0});
   groups.get(key).bits.push([bit,7-(x&7)]);
  }
  // Constant contribution from completed chunks, plus a selector for
  // each intersected source byte. Never store the eight wait pictures.
  code.push(slot,cells.length,groups.size,...initial);
  for(const {to,off,bits,swap}of groups.values()){
   const lut=Buffer.from(Array.from({length:256},(_,v)=>bits.reduce((r,[src,dst])=>r|((v>>src&1)<<dst),0)));
   let id=tables.findIndex(q=>q.equals(lut));if(id<0){id=tables.length;tables.push(lut);}
   code.push(cells.indexOf(keys[to>>4])*16+(to&15),off&63,id|(swap?128:0));
   const lo=lut[b[0x700+off]],hi=lut[b[0x708+off]];
   final[to]|=lo;final[to+1]|=hi|(swap?lo:0);
  }
  // Distinct NES blocks contribute disjoint pixels, even when they
  // share a GBC tile. Remember the prefix through the current block.
  written[j]=cells.map(k=>{
   const at=keys.indexOf(k)*16;
   return {at,prefix:Buffer.from(final.subarray(at,at+16))};
  });
  check(3+initial.length+groups.size*3<=640&&tables.length<128,'Reveal scratch');
  index.push(code.length);
 }

 // BEA4 uses the same block order but starts with the completed plane.
 // For a shared tile keep only the remaining blocks' non-zero bytes.
 // Offsets are absolute within this bank-local table, including its header.
 const header=Buffer.alloc(2*index.length),future=[];
 for(let j=0;j<parts.length;j++){
  const start=future.length;
  header.writeUInt16LE(header.length+start,j*2);
  for(const [i,{at,prefix}] of (written[j]??[]).entries())for(let k=0;k<16;k++){
   const value=final[at+k]&~prefix[k];
   if(value)future.push(i*16+k,value);
  }
  check(index[j+1]-index[j]+future.length-start<=640,'Combined BEA4 scratch');
 }
 header.writeUInt16LE(header.length+future.length,header.length-2);
 const fall=Buffer.concat([header,Buffer.from(future)]);
 check(fall.length<1750,'BEA4 future byte budget');
 // Compare every projected dot of every wait with the executed B469 and BB0A.
 function trace(waits,death){
  const page=Buffer.alloc(4096),map=Buffer.alloc(352),attrs=Buffer.alloc(352);
  if(death)for(let y=0;y<11;y++)for(let x=0;x<32;x++){
   const k=y*56+x;
   map[y*32+x]=bg.maps[k];attrs[y*32+x]=bg.maps[616+k]-8;
  }
  const colors=Buffer.concat([p.bgPalette,palette]);
  check(waits.length===8*parts.length,'All entry and death shifts');
  let pos=0;
  const hashes=[];
  for(const [w,q] of waits.entries()){
   const chunk=w>>3,from=index[chunk],size=code[from+1]*16;
   if(index[chunk+1]!==from){
    const out=page.subarray(code[from]*16,code[from]*16+size);
    if(death){
     out.fill(0);
     for(let j=fall.readUInt16LE(2*chunk);j<fall.readUInt16LE(2*chunk+2);j+=2)out[fall[j]]=fall[j+1];
    }else out.set(code.slice(from+3,from+3+size));
    for(let j=from+3+size;j<index[chunk+1];j+=3){
     const to=code[j],off=0x700+chunk*64+code[j+1],id=code[j+2],lut=tables[id&127];
     const lo=lut[q.ppu[off]],hi=lut[q.ppu[off+8]];
     out[to]|=lo;out[to+1]|=hi|(id&128?lo:0);
    }
   }
   if(!(w&7))for(let i=updates[pos++];i;i--){
    const k=updates[pos]+32*updates[pos+1],retire=death&&updates[pos+2]<160;
    map[k]=retire?0:updates[pos+2];attrs[k]=retire?0:updates[pos+3];pos+=4;
   }
   const bytes=Buffer.from(page);bg.patterns.copy(bytes);
   let h=0;
   for(let k=0;k<352;k++){
    const t=map[k]*16;h=(h*33+map[k])>>>0;h=(h*33+attrs[k]+8)>>>0;
    for(let y=0;y<16;y++)h=(h*33+bytes[t+y])>>>0;
   }
   hashes.push(h);
   for(let y=0;y<88;y++)for(let x=0;x<160;x++){
    const k=(y>>3)*32+(x>>3),bit=7-(x&7),off=map[k]*16+2*(y&7);
    const v=(bytes[off]>>bit&1)|((bytes[off+1]>>bit&1)<<1);
    const dx=x-p.enemyXOffset,sx=sourceColumn(p,dx),sy=sourceRow(p,dx,y-top);
    const tx=sx>>3,ty=sy>>3,u=q.ppu,ix=u[0x2000+ty*32+tx]*16+(sy&7),pl=(u[0x23c0+(ty>>2)*8+(tx>>2)]>>(((ty&2)<<1)+(tx&2)))&3;
    const value=y<top?0:(u[ix]>>(7-(sx&7))&1)|((u[ix+8]>>(7-(sx&7))&1)<<1);
    check(colors.readUInt16LE(attrs[k]*8+2*v)===colors.readUInt16LE(pl*8+2*value),'Projected '+(death?'BEA4':'B909')+' dots at wait '+w);
   }
  }
  return hashes;
 }
 const hashes=trace(p.extra.filter(v=>v.tail?.[67]===1),false);
 // BEB7 branches to BF93 for $0178. No BEC9 shifts run on final victory.
 const fallHashes=p.formation===376?[]:trace(bossDeath82(rom,p.back,p.formation).waits,true);
 return {hashes,fall,fallHashes,updates:Buffer.from(updates),palette,raw,luts:Buffer.concat(tables),code:Buffer.from(code),index,keys};
}


// The BB0A caller books the kill and updates the slots *before* BEA4.
// Capture after A40B (BF58), not during the wait before its PPU writes.
// Host reference only; no picture or audio recording enters the ROM.
export function bossDeath82(rom,back=false,formation=82){
 const {m}=initializedBattle(rom,{formation,counts:[1,0,0,0],terrain:15,
  rows:[0,1,0,1],partyStatus:[0,0,0,0],back});
 const {c}=m,b=c.m;
 const chunks=tailAssets(rom).bosses[b[0x7d73]&31].chunks;
 m.call(0xb469,6000000);m.call(0xb304);
 // Enter with the same graphics 13 set as the damage numeral consumer.
 c.banks=[0x32,0x33,0x3e,0x3f];b[0x7cf6]=0x19;c.a=13;m.call(0xbf1e);
 c.banks=[0x2e,0x2f,0x3e,0x3f];b[0x7cf6]=0x17;
 const waits=[],sounds=[],step=c.step.bind(c),write=c.write.bind(c);
 const party=Buffer.from(b.subarray(0x2a0,0x300)),before=b[0x7dd3];
 let prefixWaits;
 c.write=(a,v)=>{
  if(a===0x7f49)sounds.push({at:waits.length,value:v});
  write(a,v);
 };
 c.step=function(){
  if(this.banks[1]===0x2f){
   if(this.pc===0xbea4){
    check(b[0x7da7]===255&&!b[0x7dd2]&&b[0x7dd3]===before+1,'BB0A records a single kill before BEA4');
    prefixWaits=m.waits.length;
   }
   if(this.pc===0xbf58){
    const chunk=b[0x90],shift=b[0x91]-1; // BF37 already advanced it
    check(chunk===(waits.length>>3)&&shift===1+(waits.length&7),'BF78 death shift order');
    waits.push({chunk,shift,ppu:Buffer.from(m.ppu.bytes)});
   }
  }
  step();
 };
 c.a=128;m.begin();m.call(0xbb0a,6000000);
 check(prefixWaits===1&&waits.length===chunks*8&&m.waits.length===chunks*8+1,'BB72 and eight shifts per block');
 // BED5 tests $86 (zero here), not the advancing block index $90.
 check(sounds.length===chunks&&sounds.every((s,i)=>s.at===8*i&&s.value===0xbc),'BEA4 sound requests');
 check(party.equals(b.subarray(0x2a0,0x300))&&m.ppu.bytes.subarray(0x700,0x700+64*chunks).every(v=>!v),'BB44 restores the party after the final clear');
 return {waits,sounds,prefixWaits};
}

// Spatial dependencies and palette routing, never a frame-indexed movie.
export function bossCells(rom,p){
 check(p.tailSeed?.length===75&&p.tailSeed[64]===9&&(p.tailSeed[65]&64)&&(p.tailSeed[66]&31)<24,'Registered boss entry profile');
 const graphic=p.tailSeed[66]&31,a=tailAssets(rom).bosses[graphic],raw=Buffer.from(rom.subarray(a.begin,a.begin+a.chunks*64)),b=p.initialPpu;
 check(b.subarray(0x700,0x1000).every(v=>!v),'Boss must begin with cleared CHR');
 const palettes=Array.from({length:4},(_,i)=>Array.from({length:4},(_,j)=>p.bgPalette.readUInt16LE((i*4+j)*2))),cells=[],bindings=[],routes=[],deps=Array.from({length:a.chunks},()=>[]);let residuals=0;
 const flip=p.back^!!(a.flags&16),black=palettes[0][0];check(black===0,'Boss blank is shared black');
 for(let y=0;y<11;y++)for(let x=0;x<20;x++){
  const pixels=[],blocks=new Set(),colors=new Set([black]);
  for(let yy=0;yy<8;yy++)for(let xx=0;xx<8;xx++){
   const dx=x*8+xx,dy=y*8+yy;let d=0x0fff;
   if(dy<84&&(p.back?dx>=42:dx<118)){
    const sx=p.back?239-Math.floor((167-dx+.5)*8/7):16+Math.floor((dx+8+.5)*8/7),sy=48+Math.floor((dy+.5)*8/7),tx=sx>>3,ty=sy>>3,t=b[0x2000+ty*32+tx],attr=b[0x23c0+(ty>>2)*8+(tx>>2)],pl=(attr>>(((ty&2)<<1)+(tx&2)))&3,off=t*16+(sy&7)-0x700;
    if(off>=0&&off+8<raw.length){check(pl<2,'Boss pixel palette owner');d=off|((flip?sx&7:7-(sx&7))<<12)|(pl<<15);blocks.add(off>>6);
     for(let s=0;s<8;s++){const pos=((d>>12)&7)+((off&1)?-s:s),v=pos<0||pos>7?0:(raw[off]>>pos&1)|((raw[off+8]>>pos&1)<<1);colors.add(palettes[pl][v]);}
    }else check(!b[t*16+(sy&7)]&&!b[t*16+(sy&7)+8],'Unregistered boss external CHR');
   }pixels.push(d);
  }
  if(!blocks.size)continue;
  let palette=palettes.findIndex((p,i)=>i!==2&&i!==3&&[...colors].every(c=>p.includes(c))),residual=255;
  if(palette<0&&colors.size<=4){check(palettes.length<8,'Boss/UI palette reservation');palette=palettes.length;const cs=[black,...[...colors].filter(c=>c!==black).sort((a,b)=>a-b)];while(cs.length<4)cs.push(black);palettes.push(cs);}
  if(palette<0){palette=[0,1].sort((a,b)=>[...colors].filter(c=>palettes[b].includes(c)).length-[...colors].filter(c=>palettes[a].includes(c)).length)[0];residual=1-palette;}
  const route=Array.from({length:8},(_,i)=>{const color=palettes[i>>2][i&3],n=palettes[palette].indexOf(color);if(n>=0)return n;if(residual<2){const k=palettes[residual].indexOf(color);if(k>0)return 128|k;}return 255;});
  // A route may omit an impossible color, but every possible shifted pixel
  // must have an exact route. Runtime rejects an unexpected color.
  for(const color of colors)check(palettes[palette].includes(color)||(residual<2&&palettes[residual].includes(color)),'Boss color coverage');
  const id=cells.length;cells.push({id,x,y:y+2,palette,residual,extra:residual===255?255:residuals++});bindings.push(...pixels);routes.push(...route);for(const k of blocks)deps[k].push(id);
 }
 check(cells.length>0&&cells.length<=128&&residuals<=8,'Boss cells / reserved party and status OAM');
 const bindingBytes=Buffer.alloc(bindings.length*2);bindings.forEach((v,i)=>bindingBytes.writeUInt16LE(v,i*2));
 const descriptors=Buffer.concat(cells.map(c=>Buffer.from([c.x,c.y,c.palette,c.residual,c.extra]))),index=Buffer.alloc((a.chunks+1)*2),list=[];
 deps.forEach((ids,i)=>{index.writeUInt16LE(list.length,i*2);list.push(...ids);});index.writeUInt16LE(list.length,a.chunks*2);
 const paletteBytes=Buffer.alloc(64);palettes.forEach((p,i)=>p.forEach((c,j)=>paletteBytes.writeUInt16LE(c,(i*4+j)*2)));
 const rows=Buffer.from(Array.from({length:12},(_,row)=>cells.filter(c=>c.y<row+2).length)),objects=Buffer.concat(cells.filter(c=>c.extra!==255).map(c=>Buffer.from([c.y*8+16,c.x*8+8,c.extra,12+c.residual])));
 const {program,luts}=bossRowProgram(bindingBytes);
 return {graphic,chunks:a.chunks,raw,bindings:bindingBytes,program,luts,routes:Buffer.from(routes),descriptors,index,list:Buffer.from(list),rows,objects,palette:paletteBytes,cells,deps,residuals,stats:{cells:cells.length,residuals,maxChanged:Math.max(...deps.map(d=>d.length)),palettes:palettes.length,sourceBegin:a.begin,sourceBytes:raw.length,sourceSha256:hash(raw),bindingBytes:bindingBytes.length,programBytes:program.length,lutBytes:luts.length}};
}
// Spatial bit selectors, independent of animation state. Each row intersects
// at most two source bytes. The original block shift still runs at runtime.
export function bossRowProgram(bindings){
 const program=Buffer.alloc(bindings.length/128*72),tables=[],dictionary=new Map();
 for(let row=0;row<bindings.length/16;row++){
  const groups=new Map();for(let x=0;x<8;x++){const d=bindings.readUInt16LE(row*16+x*2),off=d&4095;if(off===4095)continue;const key=off+':'+(d>>15);if(!groups.has(key))groups.set(key,{off,pal:d>>15,bits:[]});groups.get(key).bits.push([d>>12&7,7-x]);}
  check(groups.size<=2,'Boss row intersects more than two source bytes');program[row*9]=groups.size;let n=0;
  for(const g of groups.values()){const lut=Buffer.from(Array.from({length:256},(_,v)=>g.bits.reduce((r,[src,dst])=>r|((v>>src&1)<<dst),0))),key=lut.toString('hex');if(!dictionary.has(key)){dictionary.set(key,tables.length);tables.push(lut);}const at=row*9+1+n++*4;program.writeUInt16LE(g.off,at);program[at+2]=dictionary.get(key);program[at+3]=g.pal;}
 }
 check(tables.length<=64,'Boss selectors exceed one ROM bank');return {program,luts:Buffer.concat(tables)};
}
export function bossTileRows(a,cell,chunk,shift){
 const out=Buffer.alloc(32);for(let y=0;y<8;y++){const at=cell*72+y*9;for(let n=0;n<a.program[at];n++){const p=at+1+n*4,off=a.program.readUInt16LE(p);if((off>>6)>chunk)continue;const s=(off>>6)===chunk?shift:0,lut=a.program[p+2]*256,pal=a.program[p+3]*4,convert=v=>a.luts[lut+((off&1)?v<<s&255:v>>s)],lo=convert(a.raw[off]),hi=convert(a.raw[off+8]);for(let color=1;color<4;color++){const mask=color===1?lo&~hi:color===2?hi&~lo:lo&hi;if(!mask)continue;const r=a.routes[cell*8+pal+color];check(r!==255,'Unexpected boss row color');const dst=y*2+(r&128?16:0);if(r&1)out[dst]|=mask;if(r&2)out[dst+1]|=mask;}}}return out;
}
export function bossTile(a,cell,chunk,shift){
 check(cell>=0&&cell<a.cells.length&&chunk>=0&&chunk<a.chunks&&shift>=0&&shift<8,'Boss cell work bounds');const out=Buffer.alloc(32);
 for(let i=0;i<64;i++){const d=a.bindings.readUInt16LE(cell*128+i*2),off=d&4095;let v=0;
  if(off!==4095&&(off>>6)<=chunk){const s=(off>>6)===chunk?shift:0,pos=((d>>12)&7)+((off&1)?-s:s);if(pos>=0&&pos<8)v=(a.raw[off]>>pos&1)|((a.raw[off+8]>>pos&1)<<1);v=a.routes[cell*8+(d>>15)*4+v];check(v!==255,'Unexpected boss color');}
  const row=(i>>3)*2+(v&128?16:0),mask=128>>(i&7);if(v&1)out[row]|=mask;if(v&2)out[row+1]|=mask;
 }return out;
}
export function bossLogicalFrame(a,state,chunk,shift){
 for(const id of a.deps[chunk])state.set(id,bossTile(a,id,chunk,shift));
 const patterns=Buffer.alloc((a.cells.length+a.residuals+1)*16),map=Buffer.alloc(704),objects=[];
 map.fill(8,352);for(const c of a.cells){const t=state.get(c.id)??Buffer.alloc(32),at=(c.y-2)*32+c.x;patterns.set(t.subarray(0,16),(c.id+1)*16);map[at]=c.id+1;map[352+at]=8+c.palette;
  if(c.extra!==255){const tile=1+a.cells.length+c.extra;patterns.set(t.subarray(16),tile*16);objects.push({x:c.x*8,y:c.y*8,tile,attr:12+c.residual});}
 }return {patterns,map,objects,palette:a.palette};
}

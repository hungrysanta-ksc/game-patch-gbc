import {check} from './source.mjs';
import {resumeSource,restartSource} from './battle-restart-source.mjs';
import {nativePartyTiles} from './battle-party-oam-source.mjs';
import {cgbPalette} from './field-source.mjs';
import {auditLandings} from './division-route.mjs';
const unpack=h=>Buffer.from(h,'hex');

// Decode the displayed low plane, including blanks and zeroes, independently
// of the save fields. Compare against the running 3D/A9E1 nametable.
function checkFigures(vram,ppu,valid){
 const glyphs=['0000000','7555557','2622227','7117447','7117117','5557111','7447117','7447557','7112222','7557557','7557117','1122244'];
 const read=(x,y)=>{
  let bits='';
  for(let j=y;j<y+7;j++){
   const tile=vram[0x1800+32*(j>>3)+(x>>3)];
   bits+=(vram[tile*16+(j&7)*2]>>(5-(x&7)))&7;
  }
  const id=glyphs.indexOf(bits);
  check(id>=0,'Unrecognized slot numeral '+[x,y,bits]);
  return id===0?255:id===11?199:id+127;
 };
 function compare(x,y,tx,ty,n){
  for(let i=0;i<n;i++)check(read(x+i*4,y)===ppu[0x2000+32*ty+tx+i],'Original slot figure '+[x,y,tx,ty,i]);
 }
 for(let slot=0;slot<3;slot++){
  const y=24+40*slot,sy=6+slot*8;
  if(!(valid&(4>>slot))){
   for(let row=0;row<5;row++)for(let col=0;col<20;col++)
    check(vram[0x1800+32*((y>>3)+row)+col]<32,'Blank save row');
   continue;
  }
  compare(24,y+24,28,sy,2);
  for(let j=0;j<4;j++){
   const x=40+72*(j&1),top=y+4+16*(j>>1),left=7+14*(j&1),r=sy+1+3*(j>>1);
   compare(x+32,top,left+7,r,2);
   compare(x,top+8,left,r+1,5);
   // The NES writes maximum HP starting at the slash. V6 right-aligns
   // both numbers within the two four-character fields.
   const start=0x2000+(r+1)*32+left+5;
   const max=ppu.subarray(start,start+4).filter(n=>n!==255);
   for(let k=0;k<4;k++)check(read(x+20+k*4,top+8)===(max[k+max.length-4]??255),'Maximum HP');
  }
 }
}

// Use both source previews and the actual controller-selected GBC slot.
// The selected speed lives in the active copy only, just as at BAC1.
export async function auditResume(data,q,sound,slots,selected,region){
 const passes=selected===3?2:1;
 check(q.entries.length===passes+q.shots.filter(s=>s.label==='return').length&&q.storyShots.filter(s=>s.label==='restart').length===passes,'Restart count');
 const menus=sound.requests.flatMap((r,i)=>r.op===2&&r.arg===1?[i]:[]);
 check(menus.length===passes,'One prelude per defeat');
 const {valid,poses,ppu}=restartSource(data,slots);
 let pixels=0;
 for(let pass=0;pass<passes;pass++){
  const scene=label=>q.storyShots.filter(s=>s.label===label)[pass];
  check(valid===(selected===2?7:5),'AE97 slot mask');
  const base=scene('restart'),vram=unpack(base.screen.vram);
  checkFigures(vram,ppu,valid);
  check(unpack(base.screen.objPalette).subarray(0,32).equals(cgbPalette(ppu.subarray(0x3f10,0x3f20))),'Portrait colors');
  for(const [label,row] of [['restart',3],['slot-one',0],['slot-two',1],['slot-three',2],['wrap',3],['selected',selected-1],['speed',selected-1]]){
   const s=scene(label),o=unpack(s.screen.oam),v=unpack(s.screen.vram);
   const actors=row<3?poses[row]:Buffer.alloc(0);
   check(o[0]===(row===3?21:40+row*40)&&o[1]===10&&o[2]===220,'BB04 cursor '+label);
   check(o.subarray(16+actors.length).every(b=>!b),'No stale actor '+label);
   for(let j=0;j<actors.length;j+=4){
    const tile=actors[j+1],a=8192+16*tile-0x600;
    check(o[16+j+2]===tile-96&&o[16+j+3]===(8|actors[j+2])&&
     v.subarray(a,a+16).equals(nativePartyTiles(ppu.subarray(4096+tile*16,4112+tile*16))),'8241 pose '+label+' OBJ '+j/4);
   }
   for(let y=0;y<144;y++){
    let visible=0;
    for(let k=0;k<160;k+=4)if(y>=o[k]-16&&y<o[k]-8)visible++;
    check(visible<=10,'Restart OBJ limit');
   }
   if(label!=='speed')check(v.subarray(0x1800,0x1c00).equals(vram.subarray(0x1800,0x1c00)),'Persistent preview rows');
  }
  const speed=(slots[(selected-1)*1024+16]+1)&7;
  check(!unpack(scene('selected').screen.vram).subarray(0xb90,0xba0).equals(unpack(scene('speed').screen.vram).subarray(0xb90,0xba0)),'BB90 speed update');
  const expected=resumeSource(data,slots,selected,speed),loaded=scene('resumed'),moved=scene('moved');
  check(expected&&unpack(loaded.state).equals(expected)&&unpack(moved.state).equals(expected),'BAAC/BAC1 active 1024 bytes');
  const f=unpack(loaded.field),a=unpack(moved.field);
  check(f[23]===expected[8]&&f[79]===expected[15]&&f[24]===255&&a[24]===255&&
   loaded.origin.every((n,i)=>((n+f[i])&255)===expected[9+i])&&a[4]===4&&a[1]===f[1]+1,'C0ED saved world and movement');
  const idx=menus[pass],calls=sound.requests.slice(0,idx+(selected===2?11:10));
  check(idx>0&&calls[idx-1].arg===19&&calls[idx-1].op===2&&calls.slice(idx+1,-3).every(r=>r.op===7&&r.arg===24)&&
   calls.at(-3).op===7&&calls.at(-3).arg===5&&calls.at(-2).op===2&&calls.at(-2).arg===region.song,'BA41 and D20D/D213 requests');
  pixels+=await auditLandings(data,region,{home:q.home,storyShots:[loaded,moved]});
 }
 return {selected,passes,valid,world:region.world,pixels};
}

import {check} from './source.mjs';
import {offset} from './render-budget-source.mjs';
import {statusVideoOracle} from './battle-status-video.mjs';
import {residentEnemy,storyPlacement,sourceColumn,sourceRow} from './battle-resident-bg.mjs';
import {cgbPalette} from './field-source.mjs';

// 10/8B1E clears one byte at each of sixteen independent CHR addresses.
// A source tile projects onto at most four cells. Store cell IDs, left
// and right preserve masks, and a row selector for each NES scanline.
// An omitted source row has no corresponding V6 sample. No indexed movie.
export function cloudProjection(p,bg){
 const b=p.initialPpu,top=p.enemyYOffsets[0],slots=Array.from({length:144},()=>[]);
 const owners=new Map(),seen=Buffer.alloc(16*256);
 check(p.formation===376&&top===4&&!bg.objects.length,'Final Cloud plane');
 for(let y=top;y<88;y++)for(let x=0;x<160;x++){
  const k=(y>>3)*56+(x>>3),id=bg.maps[k];
  if(!id)continue;
  if(!owners.has(id))owners.set(id,k);
  check(owners.get(id)===k,'No shared mutable Cloud cells');
  const dx=x-p.enemyXOffset,sx=sourceColumn(p,dx),sy=sourceRow(p,dx,y-top);
  const source=b[0x2000+(sy>>3)*32+(sx>>3)]-0x70;
  if(source<0)continue;
  slots[source].push([x,y,sy&7]);
  for(let side=0;side<2;side++){
   const n=id*16+2*(y&7)+side,bit=128>>(x&7);
   if(b[0x700+source*16+(sy&7)+8*side]&(128>>(sx&7)))seen[n]|=bit;
  }
 }
 const out=Buffer.alloc(144*16);
 for(const id of owners.keys())check(seen.subarray(id*16,id*16+16).equals(bg.patterns.subarray(id*16,id*16+16)),'Cloud color planes');
 for(const [t,dots]of slots.entries()){
  const row=out.subarray(t*16,t*16+16);row.fill(255,4);
  if(!dots.length)continue;
  const left=Math.min(...dots.map(a=>a[0]))>>3,first=Math.min(...dots.map(a=>a[1]))>>3;
  for(const [x,y,lane]of dots){
   const h=(x>>3)-left,v=(y>>3)-first,slot=2*v+h,selector=32*v+2*(y&7);
   check(h<2&&v<2&&(row[8+lane]===255||row[8+lane]===selector),'Cloud tile intersection');
   row[slot]=bg.maps[(y>>3)*56+(x>>3)];
   row[4+h]&=~(128>>(x&7));row[8+lane]=selector;
  }
 }
 // Check independence of every affected bit, including both planes and
 // the pixels sharing each byte with an adjacent source tile.
 const tracked=Buffer.alloc(seen.length);
 for(let t=0;t<144;t++)for(let lane=0;lane<16;lane++){
  const row=out.subarray(t*16),sel=row[8+(lane&7)];
  if(sel===255)continue;
  for(let h=0;h<2;h++){
   const id=row[(sel>>4)+h];if(!id)continue;
   const addr=id*16+(sel&15)+(lane>>3),mask=seen[addr]&~row[4+h];
   check(!(tracked[addr]&mask),'Cloud lane collision');
   tracked[addr]|=mask;
  }
 }
 check(tracked.equals(seen),'Complete Cloud lane projection');
 return out;
}

export function finalHeader(rom,projection){
 const at=offset(0x10,0x8a4c),rgb=cgbPalette(Array.from({length:64},(_,i)=>i));
 check(projection.length===2&&projection.every(p=>p.length===2304),'Two Cloud projections');
 return ['/* Generated from 10/8A4C, B909 and the resident cell map. */',
  'static const uint8_t cloud_speed[]={'+[...rom.subarray(at,at+16)]+'};',
  'static const uint8_t cloud_wave[]={'+[...rom.subarray(at+16,at+24)]+'};',
  'static const uint16_t cloud_colors[]={'+Array.from({length:64},(_,i)=>rgb.readUInt16LE(2*i))+'};',
  ...projection.map((q,i)=>'static const uint8_t cloud_plane'+i+'[]={'+[...q]+'};'),''].join('\n');
}

// Check the physical VRAM bytes against the NES bit positions directly.
// Deliberately independent of the compact lane descriptors and the C queue.
export function verifyCloudFrames(rom,shots,back=false,faded=null){
 const formation=376,counts=[1,0,0,0],terrain=87,at=offset(0x10,0x8a4c);
 const p=statusVideoOracle(rom,{formation,counts,back,terrain,bossVideo:true});
 const {dx,dy}=storyPlacement(formation,counts,back);
 p.enemyXOffset=dx;p.enemyYOffsets=[dy,dy];p.initialPpu=p.extra.at(-1).ppu;p.frames=[];
 const bg=residentEnemy(p),b=p.initialPpu;
 let previous=0;
 check(shots.length===5,'Five BF93 collapse samples');
 return shots.map((sample,i)=>{
  const {screen,flight}=sample;
  // BFB8 changes colors only. The post-fade outcome still holds the
  // final BF93 map and both bitplanes, even with a batched input driver.
  const afterFade=sample===faded;
  const f=afterFade?1409:flight.current,vram=Buffer.from(screen.vram,'hex'),expected=Buffer.alloc(bg.patterns.length);
  check(vram.length===0x4000&&Number.isInteger(f)&&f>previous&&f<=1409&&
   f>=[1,350,700,1100,1409][i],'Cloud sample '+i);
  previous=f;
  const mapPage=[0x1840,0x1c40].find(base=>{
   for(let y=0;y<11;y++)for(let x=0;x<20;x++)for(let bank=0;bank<2;bank++)
    if(vram[base+bank*0x2000+y*32+x]!==bg.maps[bank*616+y*56+x])return false;
   return true;
  });
  const palette=Buffer.from(screen.bgPalette,'hex').subarray(0,24);
  check(mapPage&&palette.equals(afterFade?Buffer.alloc(24):p.bgPalette.subarray(0,24)),
   'Cloud map and colors '+f);
  let dots=0;
  for(let y=dy;y<88;y++)for(let x=0;x<160;x++){
   const sx=sourceColumn(p,x-dx),sy=sourceRow(p,x-dx,y-dy);
   const tile=b[0x2000+(sy>>3)*32+(sx>>3)],id=bg.maps[(y>>3)*56+(x>>3)];
   if(tile<112)continue;
   let pixel=0;
   for(let plane=0;plane<2;plane++){
    const lane=(sy&7)+8*plane;
    if(tile>=255-(((f-1)*rom[at+lane])>>8))continue;
    if(b[tile*16+lane]&(128>>(sx&7))){
     expected[id*16+2*(y&7)+plane]|=128>>(x&7);pixel=1;
    }
   }
   dots+=pixel;
  }
  check(expected.equals(vram.subarray(0x2000,0x2000+expected.length)),'Cloud CHR at projected wait '+f);
  return {wait:f,dots,bytes:expected.length,afterFade};
 });
}

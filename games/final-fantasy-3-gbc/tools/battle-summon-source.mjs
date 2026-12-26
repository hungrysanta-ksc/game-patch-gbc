import {check} from './source.mjs';
import {partyOamInput} from './battle-party-oam-source.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {offset} from './render-budget-source.mjs';
import {cgbPalette} from './field-source.mjs';

// Observe B050 itself, including both bank switches and FAF6's pending
// sound mailbox. Only static CHR, palette and map data enter the cartridge.
export function summonGraphics(rom,id,kind,back=false,observe=null,{actor=1,rows=[0,0,0,0],jobs,walk,targets,failed=false}={}){
 const {m}=initializedBattle(rom,{formation:3,rows,jobs,terrain:0,back});
 const {c}=m,z=c.m,step=c.step.bind(c),write=c.write.bind(c);
 m.call(0xb469);m.call(0xb304);m.call(0xafd8);
 z.set(physicalRng(rom),0x7be3);z.set([17,0,239],21);
 const desc=offset(42,0x9440+id*8),shape=rom[desc+4],width=shape>>4,height=shape&15;
 const base=offset(42,rom.readUInt16LE(desc+6)),map=rom.subarray(base,base+width*height);
 const cells=map.filter(x=>x!==255),count=1+Math.max(...cells.map(v=>v&63));
 const index=3*id+kind,prop=offset(48,0x98c0+(91+index)*8),flags=rom[prop+5];
 z[0x7e91]=id;z[0x7e92]=kind;z[0x7e93]=Number(failed);z[0x7e94]=id*16+kind;
 z[0x7e9a]=flags&128?0:64;z[0x7e98]=128>>actor;
 z[0x7e99]=z[0x7e9b]=targets??(flags&128?240:flags&64?255:128);
 z[0x95]=actor;z[0xb8]=0;z[0xc9]=0;
 const scans=[];
 let irqWaits=0,raster=[];
 const waits={},audio=[],resources={},entry=rom.readUInt16LE(offset(50,0x80da+2*index));
 const tiles=(start,n)=>{
  const block=Buffer.alloc(n*16);
  for(let i=0;i<n;i++)for(let j=0;j<16;j++)block[i*16+j]=m.ppu.bytes[4096+(start+i)*16+(j>>1)+(j&1)*8];
  return block;
 };
 let branch=false,fade=false;
 c.write=function(a,v){if(a===0xc000||a===0xc001||a===0xe000||a===0xe001)return;if(a===0x7f49)audio.push(v);write(a,v);};
 c.step=function(){
  if(walk&&this.banks[1]===0x33&&this.pc===0xbea0)walk.push(partyOamInput(this));
  // FB79 waits for the IRQ to clear $00. Supply only the completion
  // edge. This counter does not attest to raster timing on real hardware.
  if(this.banks[0]===50&&(this.pc===0x80b2||this.pc===0x8b64))raster.push(this.a);
  if(this.pc===0xfb7b&&z[0]){z[0]=0;irqWaits++;}
  if(this.banks[0]===50&&this.pc===0x8e21)fade=true;
  if(this.pc===0xfb80){
   if(observe&&branch)observe({pc:z[0x101+c.s]|z[0x102+c.s]<<8,z,branch,tiles,audio,nmi:true,fade});
   if(raster.length)scans.push(raster);
   raster=[];
   const saved=[this.a,this.x,this.y,this.p,this.pc];this.pc=0xfaf6;
   while(this.pc!==0xfb05)step();
   [this.a,this.x,this.y,this.p,this.pc]=saved;
  }
  if(this.banks[0]===50){
   if(this.pc===entry)branch=true;
   if([0xf8b0,0xf8c5,0xf8bc].includes(this.pc)){
    const pc=z[0x101+c.s]|z[0x102+c.s]<<8;
    waits[pc]=(waits[pc]??0)+1;
    if(observe&&!branch)observe({pc,z,branch,tiles,audio});
    if(pc===0xafc9&&!resources.charge){
     resources.charge=tiles(73,16);
     resources.color=Buffer.from(z.subarray(0x7d13,0x7d17));
    }
    if(pc===0x8e1d){
     resources.chr=tiles(57,count);
     resources.palette=Buffer.from(z.subarray(0x7d07,0x7d17));
     resources.oam=Buffer.from(z.subarray(512,768));
    }
    if(pc===0x8328&&waits[pc]===2){
     resources.impact=tiles(1,9);
     resources.palette.set(z.subarray(0x7d13,0x7d17),12);
    }
   }
  }
  step();
 };
 m.call(0xb050,6000000);
 check(branch&&waits[0xafc9]===40&&waits[0xafe7]===40&&waits[0x8e63]===10&&audio[0]===159,'Original B050/'+index);
 // Inspect the displayed cell list, not only the descriptor. The
 // first occupied cell fixes the origin even if the grid starts empty.
 if(!back){
  const first=map.findIndex(v=>v!==255),o=resources.oam;
  const x=o[3]-8*(first%width),y=o[0]-8*Math.floor(first/width);
  let n=0;
  for(const [i,v]of map.entries())if(v!==255){
   const p=4*n++;
   check(o[p]===y+8*Math.floor(i/width)&&o[p+3]===x+8*(i%width)&&o[p+1]===57+(v&63)&&o[p+2]===v>>6,'8E76 grid '+index+'/'+i);
  }
  resources.origin={x,y};
 }
 return {entry,flags,scans,waits,irqWaits,audio,resources,map,width,height,cells:cells.length,draws:(z[21]-17)&255};
}
export function summonAssets(rom){
 const a=[0,1,2].map(k=>summonGraphics(rom,4,k)),r=a[0].resources,{map,width,height,cells}=a[0];
 check(width===5&&height===7&&cells===30,'Titan cells');
 check(r.origin.x===192&&r.origin.y===63,'8E76 Titan origin');
 for(const [k,s]of a.entries()){
  check(s.resources.chr.equals(r.chr)&&s.audio.length===2&&s.audio[1]===(128|rom[offset(47,0xafcc+k)]),'B050 CHR and effect requests');
  check(k===2?s.draws===64&&s.waits[0x8622]===64:s.draws===32&&s.waits[0x8328]===64,'Titan frame and random counts');
 }
 const tables={titan_map:map,titan_tiles:r.chr,titan_colors:Buffer.concat(a.map(s=>s.resources.palette)),
  titan_hits:Buffer.concat(a.slice(0,2).map(s=>s.resources.impact)),titan_sfx:a.map(s=>s.audio[1]&127),
  summon_charge:r.charge,summon_color:cgbPalette(r.color),summon_wands:rom.subarray(offset(51,0xb1ee),offset(51,0xb1ee)+10),
  summon_rgb:cgbPalette(Array.from({length:64},(_,i)=>i))};
 return Object.entries(tables).map(([n,b])=>'static const uint8_t '+n+'[]={'+[...b]+'};').join('\n')+'\n';
}

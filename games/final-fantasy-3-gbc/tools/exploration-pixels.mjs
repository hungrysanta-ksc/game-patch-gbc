import {check} from './source.mjs';import {stateCpu,segment} from './state-source.mjs';import {fieldAddresses} from './exploration-source.mjs';import {npcSprites} from './npc-motion-source.mjs';
import {originalTreasureTiles} from './treasure-source.mjs';
import {convertTiles} from './map-assets.mjs';
import {cgbPalette} from './field-source.mjs';
const hasContinent=(s,f)=>s?.world&&(s.continent??!!s.worldFirstBank)&&(f[23]===2||f[23]===3);
// After the last STAT slot, VBlank DMA rewrites the upper page byte
// by byte. A debugger stop at LY 144 or 145 can split a four-byte entry.
// Accept only a prefix of that same DMA over the fully retired lower
// band. Still compare the entire completed LCD against both source bands.
export function sewerDmaPrefix(upper,lower,physical,samples){
 const p=samples?.at(-1),previous=samples?.at(-2);
 if(!p||!previous||![144,145].includes(p.ly)||![192,220].includes(p.dma)||
    p.physical!==physical.toString('hex')||p.first!==upper.toString('hex')||
    p.second!==lower.toString('hex')||p.first!==previous.first||p.second!==previous.second||
    p.dma!==Buffer.from(p.field,'hex')[46]||p.dma!==Buffer.from(previous.field,'hex')[46]||
    p.split!==(p.dma===220?'3070022c':'0070022c'))return false;
 // CF62..65 identify the source half, FE70 start, two-line stride
 // and final 44-byte cursor. Find the longest exact leading prefix.
 let i=0;
 while(i<160&&physical[i]===upper[i])i++;
 // A later stop also requires the preceding hardware sample to be
 // inside the same stable split, on the same line and DMA source.
 if(p.ly===145){
  if(previous.ly!==145||previous.dma!==p.dma||!previous.physical)return false;
  const prior=Buffer.from(previous.physical,'hex');
  let j=0;
  while(j<160&&prior[j]===upper[j])j++;
  if(j<112||prior.length!==160||!prior.subarray(j).equals(lower.subarray(j-112)))return false;
 }
 return i>=112&&physical.length===160&&physical.subarray(i).equals(lower.subarray(i-112));
}

// Player tile/attribute/animation decisions execute the NES renderer. Only the
// viewport anchor and the CGB tile/palette numbering change below.
export function fieldOam(rom,assets,f,part1,part2,s){
 const c=stateCpu(rom);fieldAddresses.forEach((a,i)=>c.m[a]=f[i]);c.y=s?.world?f[79]:0;c.m[0xf0]=s?.oamClock??f[73]??0;c.m[0x42]=c.y;
 if(s?.world&&s.guest&&(!f[23]||f[23]===3)){
  const party=Buffer.from(s.state,'hex');
  // D904 clears the switch on the final spinning frame itself.
  // A restored surface landing can also retain switch 126, e.g.
  // immediately after opening the tower. D8D3 owns the facing.
  const forest=s.pc>=0x2462&&s.pc<=0x246a;
  if((f[23]===3||forest||(party[11]===2&&!(party[32]&1)))&&((party[47]&64)||f[69]===64))c.m[0x602f]=64;
 }
 // A scripted spin can remain visible indoors after the battle returns.
 // D8D3 selects the actual pose from the published animation clock.
 if(s?.spinDraw){
  check(s.spinDraw<=64&&f[23]===3,'Indoor spin draw');
  c.m[0x602f]=64;c.m[0x19]=(s.spinDraw-1)*4;
 }
 c.call(0xd8d3);const sprites=[];
 const add=(x,y,t,a,p)=>{if(x<=-8||x>=160||y<=-8||y>=144)return;sprites.push(y+16,x+8,t,8+p+(a&1)+((a&64)?32:0)+((a&128)?64:0)+((a&32)?128:0));};
 // Feed the captured follow registers to the unmodified DB58 renderer.
 // D864 draws a parked vehicle before or after the guest on alternate frames.
 const guest=()=>{
  if(!s?.guest)return;
  const state=Buffer.from(s.state,'hex'),v=Buffer.from(s.guest,'hex');
  if(!state[11])return;
  const g=stateCpu(rom),m=g.m;
  m[0x600b]=state[11];m[0x2d]=s.world?0:1;m[0x42]=s.world?f[79]:0;
  m.set(f.subarray(0,2),s.world?0x27:0x29);m.set(f.subarray(2,4),0x35);
  m.set(v.subarray(0,2),0xac);m.set(v.subarray(2,4),0x13);m.set(v.subarray(4,6),0xa7);
  m[0xae]=v[6];m[0x7e]=v[7]&64;m[0xa9]=v[7]&1;
  g.call(0xdb58);
  for(let i=512;i<512+m[38];i+=4)add(m[i+3]-40,m[i]-47,192+m[i+1],m[i+2],0);
 };
 const lateGuest=s?.world&&((s.oamClock??f[73])&1);
 if(s?.world){
  const state=Buffer.from(s.state,'hex'),v=f[79],continent=hasContinent(s,f);
  const draw=(slot=null)=>{
   for(let i=512;i<512+c.m[38];i+=4){
    const [y,t,a,x]=c.m.subarray(i,i+4);if(y>=240)continue;
    const delta=j=>slot!==null?((state[slot+j+1]-s.origin[j]-f[j]-7)<<24>>24)*16-f[j+2]:0;
    const tile=t<32?t+192:t>=192?t-64:t>=176?t-176:t>=144&&t<148?t-132:continent&&t>=160&&t<176?t-160:t;
    add(x-40+delta(0),y-47+delta(1),tile,a,t<32?2:3);
   }
  };
  if(continent){
   // D8D3 can switch banks. D5E3 reinstates 3C before 8887 tests the
   // world camera, emits 86DC and rotates the first six NES objects.
   // Run that ordering before clipping to the smaller GBC viewport.
   // Ground and sea keep their live player ahead of this landmark
   // instead of moving its pieces to the NES-only OAM tail at $02F0.
   c.banks[0]=0x3c;
   c.m[0x27]=s.origin[0]+f[0];c.m[0x28]=s.origin[1]+f[1];
   c.m[0x35]=f[2];c.m[0x36]=f[3];
   c.m[0x42]=v<4?7:v;
   c.call(0x8887);c.m[0x42]=v;
  }
  // C9 hides the leader until C8, but the parked ship is independent.
  if(!s.hideLeader)draw();
  if(!lateGuest)guest();c.m.set(state,0x6000);c.m[0x78]=f[23];
  // DBE4 uses a local (7,7) anchor. draw(slot) applies the live camera once.
  c.m[0x27]=c.m[0x28]=c.m[0x35]=c.m[0x36]=0;
  // D864 places D537 before or after the inactive ship. D537
  // reads the absolute camera (unlike the virtual parked-ship anchor).
  const rock=()=>{
   if(!s.guest||f[23]||!(state[32]&5))return;
   c.m[38]=0;c.m[0x27]=s.origin[0]+f[0];c.m[0x28]=s.origin[1]+f[1];
   c.m[0x35]=f[2];c.m[0x36]=f[3];c.call(0xd537);draw();
   c.m[0x27]=c.m[0x28]=c.m[0x35]=c.m[0x36]=0;
  };
  if(f[23]===4){
   // D85A selects bank 3A and jumps through 850F directly to 9442.
   // Execute the source update from the published pre-draw registers.
   // This world has no parked vehicles and reuses the NPC workspace.
   const m=c.m;
   c.banks=[58,59,62,63];m[38]=0;
   m.set(part2.subarray(66,132),0x110);
   m[0x34]=part2[132];m[0xf1]=part2[133];m[0xee]=part2[134];
   m[0x33]=part2[135];m[0xf0]=part2[136];
   c.call(0x9442);draw();
  }else for(const [proc,slot] of [[0xd666,4],[0xdb09,0],[0xdb2f,0],[0xdad4,0]]){
   if(proc===0xdb09&&lateGuest)rock();
   c.m[38]=0;c.m[0x6001+slot]=c.m[0x6002+slot]=7;
   c.call(proc);
   if(c.m[38])draw(slot);
  }
  if(!lateGuest)rock();
 }else if(!s?.hideLeader)for(let q=0;q<4;q++){const a=0x200+q*4;add(c.m[a+3]-40,c.m[a]+1-48,192+c.m[a+1],c.m[a+2],2);}
 if(!s?.world||lateGuest)guest();
 const cameraX=((((f[0]+7)&63)*16+f[2])-72)&1023,cameraY=((((f[1]+7)&63)*16+f[3])-64)&1023;
 for(let slot=0;slot<12;slot++){const i=((f[19]===0||f[19]===3)&&((f[73]??f[32])&1))?176-slot*16:slot*16;if(!part1[i])continue;
  for(const sprite of npcSprites(rom,f,part1,part2,i))add(...sprite,0);
 }
 if(s?.flight?.sewer&&f[23]===3&&f[24]===86){
  // Independent DB58 quads. The field uses the tile page as the
  // object's slot. Check both submitted bands and every source dot.
  const oam=Buffer.from(sprites),upper=Buffer.alloc(160),lower=Buffer.alloc(48);
  let common=0;
  const used=Array(12).fill(0);
  for(let i=0;i<oam.length;i+=4){
   const slot=oam[i+2]>>4,high=[4,5,0].indexOf(slot),low=[2,8,9].indexOf(slot);
   if(high>=0)oam.copy(upper,112+16*high+4*used[slot]++,i,i+4);
   else if(low>=0)oam.copy(lower,16*low+4*used[slot]++,i,i+4);
   else{ oam.copy(upper,common,i,i+4);common+=4; }
  }
  check(common<=112&&upper.equals(Buffer.from(s.flight.first,'hex'))&&
   lower.equals(Buffer.from(s.flight.second,'hex')),'Sewer OAM bands '+s.label);
  for(let y=16;y<160;y++){
   let n=0;
   for(let i=0;i<oam.length;i+=4)if(y>=oam[i]&&y<oam[i]+8)n++;
   check(n<=10,'Sewer scanline '+y);
  }
  const physical=Buffer.from(s.screen.oam,'hex');
  check(Array.from({length:13},(_,n)=>n*4).some(n=>physical.equals(Buffer.concat([
   upper.subarray(0,112),lower.subarray(0,n),upper.subarray(112+n)])))||
   sewerDmaPrefix(upper,lower,physical,s.flight.samples),'Sewer OAM transfer '+s.label);
  return {oam,physical,cameraX,cameraY};
 }
 if(s?.flight?.shadow&&!f[23]&&f[24]===253&&cameraY>=352&&cameraY<=368){
  // B0..B1 Ur crowd. Keep every DB58 OBJ for the pixel comparison.
  // The last eight hardware entries are reused only after the top
  // guests and before the bottom guests, verified on the FE80 bus.
  const oam=Buffer.from(sprites),top=Buffer.alloc(160),tail=Buffer.alloc(32);
  let common=0,high=128,low=0;
  for(let i=0;i<oam.length;i+=4){
   const slot=oam[i+2]>>4;
   if(slot===3||slot===7){oam.copy(top,high,i,i+4);high+=4;}
   else if(slot===6||slot===10){oam.copy(tail,low,i,i+4);low+=4;}
   else{ oam.copy(top,common,i,i+4);common+=4; }
  }
  const split=Buffer.from(s.flight.split,'hex'),page=f[46]===220?1:0;
  check(common<=128&&high<=160&&low<=32&&f[46]===(page?220:192)&&
   top.toString('hex')===s.flight.shadow&&tail.equals(split.subarray(32*page,32*page+32))&&
   split[96+page]===396-cameraY,'Ur submitted OAM split '+s.label);
  for(let y=16;y<160;y++){
   let count=0;
   for(let i=0;i<oam.length;i+=4)if(y>=oam[i]&&y<oam[i]+8)count++;
   check(count<=10,'Ur scanline '+y);
  }
  const physical=Buffer.from(s.screen.oam,'hex');
  check(Array.from({length:9},(_,n)=>n*4).some(n=>physical.equals(Buffer.concat([
   top.subarray(0,128),tail.subarray(0,n),top.subarray(128+n)]))),'Ur physical OAM '+s.label);
  return {oam,physical,cameraX,cameraY};
 }
 if(s?.flight?.first&&f[24]===67&&cameraY===224){
  // Independent reference at (15,18). Keep all source objects for
  // the pixel comparison. Derive the two OAM bands from Y alone.
  const oam=Buffer.from(sprites),top=Buffer.alloc(160),bottom=Buffer.alloc(160);
  let hi=128,lo=128,common=0;
  for(let i=0;i<oam.length;i+=4){
   if(oam[i]<50){oam.copy(top,hi,i,i+4);hi+=4;}
   else if(oam[i]>=150){oam.copy(bottom,lo,i,i+4);lo+=4;}
   else{oam.copy(top,common,i,i+4);oam.copy(bottom,common,i,i+4);common+=4;}
  }
  check(common===128&&hi===160&&lo===144,'Valley 44 source objects');
  check([s.flight.first,s.flight.second].includes(top.toString('hex')),'Valley upper submission '+s.label);
  // Step may return either side of VBlank DMA. Validate the entire
  // observed band, and render all 44 objects against the completed LCD.
  return {oam,physical:s.screen.oam===top.toString('hex')?top:bottom,cameraX,cameraY};
 }
 check(sprites.length<=160,'Original OAM budget');const oam=Buffer.alloc(160);Buffer.from(sprites).copy(oam);return {oam,cameraX,cameraY};
}
const rgb=value=>{const r=value&31,g=value>>5&31,b=value>>10&31;return [Math.min(240,(r*26+g*4+b*2)>>2),Math.min(240,(g*24+b*8)>>2),Math.min(240,(r*6+g*4+b*22)>>2)];};
export function fieldPixels(rom,assets,report,s){
 const f=Buffer.from(s.field,'hex'),a=Buffer.from(s.part1,'hex'),b=Buffer.from(s.part2,'hex'),expected=fieldOam(rom,assets,f,a,b,assets.world||s.guest?s:null),g=assets.groups,map=report.exploration.map,p=g.properties[map],set=p[0]>>5,[layout,graphic]=g.selection[map],bgTiles=Buffer.concat([g.graphics[graphic],g.font[0]]),gfx=Buffer.alloc(3584),pal=Buffer.concat([g.npcPalette[map],Buffer.from(report.exploration.paletteBytes)]);
 check(s.oam===(expected.physical??expected.oam).toString('hex'),'Original OAM composition '+s.label);check(Buffer.from(s.scroll,'hex').equals(Buffer.from([expected.cameraY&255,expected.cameraX&255])),'Camera latch '+s.label);
 for(let i=0;i<12;i++)if(a[i*16+10])g.npcGraphics[g.npcSelection[0][a[i*16+10]+(f[23]>=2?256:0)]].copy(gfx,i*256);
 // DF50 can select graphic zero for an NPC (summit slot six).
 // Keep that CHR separate from the live party's 9091 leader.
 (assets.leaderGraphics??g.npcGraphics[0]).copy(gfx,3072);
 if(assets.world){
  assets.world.vehicles.copy(gfx,512);
  if(f[23]===4)assets.world.whirlpool.copy(gfx);
  if(s.guest&&!f[23]&&(Buffer.from(s.state,'hex')[32]&5)===4)assets.world.whirlpool.copy(gfx);
  if(s.guest&&!f[23]&&(Buffer.from(s.state,'hex')[32]&1))assets.world.boulder.copy(gfx,192);
 }
 if(s.guest&&s.state){
  const id=Buffer.from(s.state,'hex')[11];
  if(id){
   check(id<=8,'Supported field guest');
   const cpu=stateCpu(rom);cpu.banks=[58,59,62,63];
   cpu.m.set(Buffer.from(s.state,'hex'),0x6000);
   segment(cpu,0xba5d,0xbaf1);
   if(cpu.m[0x65]===13){
    const src=16+13*8192+0xf80;
    gfx.fill(0,3328);convertTiles(rom.subarray(src,src+32)).copy(gfx,3360);
   }else g.npcGraphics[cpu.m[0x64]-128].copy(gfx,3328);
   if(s.world){
    cpu.call(0x9091);
    cgbPalette([...cpu.m.subarray(0x3d8,0x3dc)]).copy(pal);
   }
  }
 }
 if(hasContinent(s,f)){
  // 3D/BE46 copies $0B:9980 into PPU $1A00. Compare all 16 patterns
  // to the cartridge independently of the generated OAM pose table.
  const start=16+0x0b*8192+0x1980,expected=convertTiles(rom.subarray(start,start+256));
  check(expected.equals(assets.world.continent),'Floating continent CHR');
  expected.copy(gfx,0);
 }
 const cells=s.world===0&&s.state&&'world' in assets?originalTreasureTiles(rom,p,g.layout[layout],f[23],Buffer.from(s.state,'hex')):g.layout[layout];
 const out=Buffer.alloc(160*144*3),o=expected.oam;
 for(let y=0;y<144;y++)for(let x=0;x<160;x++){
  const wx=(expected.cameraX+x)&1023,wy=(expected.cameraY+y)&1023,m=(wx>=512||wy>=512)?p[3]:cells[(wy>>4)*32+(wx>>4)],tile=g.metas[set][m*4+((wy>>3)&1)*2+((wx>>3)&1)],at=tile*16+(wy&7)*2,bit=7-(wx&7),bc=((bgTiles[at]>>bit)&1)|(((bgTiles[at+1]>>bit)&1)<<1);let value=g.palette[map].readUInt16LE((g.attributes[set][m]*4+bc)*2);
  for(let i=0;i<o.length/4;i++){const j=i*4,sx=o[j+1]-8,sy=o[j]-16,attr=o[j+3];if(x<sx||x>=sx+8||y<sy||y>=sy+8)continue;const px=attr&32?7-x+sx:x-sx,py=attr&64?7-y+sy:y-sy,t=o[j+2]*16+py*2,k=7-px,color=((gfx[t]>>k)&1)|(((gfx[t+1]>>k)&1)<<1);if(!color)continue;if(!(attr&128)||!bc)value=pal.readUInt16LE(((attr&7)*4+color)*2);break;}
  const color=rgb(value);for(let k=0;k<3;k++)out[(y*160+x)*3+k]=color[k];
 }
 return out;
}

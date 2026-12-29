// Rebuild each world from the live party, independently of the compact
// resource pages in the GBC cartridge. A match must include both OAM and RGB.
import fs from 'node:fs/promises';
import {check} from './source.mjs';
import {worldRegion} from './world-source.mjs';
import {convertTiles,makeMapAssets} from './map-assets.mjs';
import {makeObjectAssets} from './object-assets.mjs';
import {fieldOam,fieldPixels} from './exploration-pixels.mjs';
import {screenshotRgb} from './map-pixels.mjs';

const buf=hex=>Buffer.from(hex,'hex');

export async function verifyCrossingPixels(data,out,results,only=null){
 const {groups:g}=makeObjectAssets(data,makeMapAssets(data,{verify:false}),{verify:false});
 const directory=results[0].home+'/Screenshots/';
 const files=(await fs.readdir(directory)).filter(n=>n.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 let photo=0,verified=0;
 for(const [pass,actual] of results.entries()){
  // BDE0 starts each boot with the ship. Taking off overwrites four
  // CHR slots at $1600. C966 preserves them across the world boundary.
  let lifted=false;
  for(const s of actual.storyShots){
   if(s.label==='takeoff')lifted=true;
   if(only&&!only.has(s.label))continue;
   if(s.label==='saved')continue; // acknowledgement window still over the map
   const label='boot-'+pass+'-'+s.label,party=buf(s.state),f=buf(s.field);
   check(s.world===1&&f[24]===255,'World capture '+label);
   // SRAM world may still name the previous map until the player saves.
   party[8]=f[23];
   const r=worldRegion(data,party),v=buf(s.screen.vram),o=buf(s.screen.objPalette);
   check(r.graphics.equals(Buffer.concat([v.subarray(4096,6144),v.subarray(2048,4096)])),'World background CHR '+label);
   if(lifted){
    check(f[79]===4,'Enterprise after D77D '+label);
    // D81E, lift tick 127 reads the final 64-byte pose of the
    // 16-pose strip in PRG page $0B. Compare all other tiles too.
    const end=16+11*8192+0x1500;
    convertTiles(data.subarray(end-64,end)).copy(r.vehicles,0x400);
   }
   check(r.vehicles.equals(v.subarray(8704,11264)),'Airship CHR '+label);
   if(r.world)check(r.continent.equals(v.subarray(8192,8448)),'Continent CHR '+label);
   check(r.player.equals(o.subarray(16,32))&&r.vehiclePalette.equals(o.subarray(32,40)),'Object palettes '+label);
   check(r.palette.equals(buf(s.screen.bgPalette).subarray(0,32)),'World palette '+label);
   const tiles=Buffer.from(Array.from({length:1024},(_,i)=>r.cells[((s.origin[1]+(i>>5))&255)*256+((s.origin[0]+(i&31))&255)]));
   const groups={...g,properties:[Buffer.alloc(16)],selection:[[0,0]],layout:[tiles],graphics:[r.graphics],metas:[r.meta],
    attributes:[r.attr],palette:[r.palette],npcPalette:[Buffer.alloc(16)],npcGraphics:[...g.npcGraphics]};
   const leader=256+party[14],status=party[leader+2];
   groups.npcGraphics[0]=g.npcGraphics[status&32?22:status&8?23:party[leader]&63];
   check(groups.npcGraphics[0].equals(v.subarray(11264,11520)),'Leader CHR '+label);
   const report={exploration:{map:0,paletteBytes:Buffer.concat([r.player,r.vehiclePalette])}};
   const image=await fs.readFile(directory+files[photo+s.shot]),rgb=screenshotRgb(image);
   // Like the dungeon capture, the host can pause between the last DMA and
   // the next animation page. Each observed page must be a legal D8D3 pose.
   const pages=[{oam:s.screen.oam,oamClock:s.oamClock}];
   if(s.flight)pages.push(s.flight);
   const candidates=pages.map(page=>{
    for(let delay=0;delay<=2;delay++){
     const frame={...s,...s.screen,...page,oamClock:(page.oamClock-delay)&255};
     const ref=fieldOam(data,{},f,buf(s.part1),buf(s.part2),frame);
     if(ref.oam.toString('hex')===frame.oam)return fieldPixels(data,{groups,world:r},report,frame);
    }
    throw Error('Unmatched world OAM '+label);
   });
   check(candidates.some(ref=>ref.equals(rgb)),'Every world pixel '+label);
   await fs.writeFile(out+'/'+label+'.png',image);
   verified++;
  }
  photo+=actual.shots.length+actual.storyShots.length;
 }
 check(photo===files.length,'Complete crossing capture sequence');
 return verified;
}

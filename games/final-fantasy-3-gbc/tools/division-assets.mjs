import {initializedBattle} from './battle-transition-source.mjs';
import {residentEnemy} from './battle-resident-bg.mjs';
import {reinforcementPlane} from './reinforcement-source.mjs';
import {hitFlashAssets} from './battle-hit-assets.mjs';
import {check} from './source.mjs';

// B959 rebuilds from types, never from the number of living enemies.
// Compile each type once in the encounter dictionary. The six candidates
// must agree byte for byte, including the separate A738 attribute pass.
export function divisionAssets(rom,p,bg,hit){
 const {m}=initializedBattle(rom,{...p,terrain:0,rows:[0,1,0,1]});
 m.call(0xb469);m.call(0xb304);
 const blocks=[];
 check(!bg.objects.length,'Split entry uses BG only');
 for(let type=0;type<3&&m.c.m[0x7d6b+type]!==255;type++){
  reinforcementPlane(m,undefined,type);
  const q={...p,divisionType:type,frames:[],initialPpu:Buffer.from(m.ppu.bytes)};
  const view=residentEnemy(q,bg.patterns),flash=hitFlashAssets(rom,q,view);
  check(!view.objects.length&&!flash.objects.some(Boolean)&&view.palette.equals(bg.palette),'Split plane fits BG');
  bg.patterns=view.patterns;
  let first;
  for(let slot=0;slot<6;slot++){
   const x=p.back?15-5*(slot>>1):5*(slot>>1),y=1+5*(slot&1);
   const block=Buffer.alloc(100);
   for(let i=0;i<25;i++){
    const u=x+i%5,v=y+Math.floor(i/5),j=v*56+u,k=slot*704+v*32+u;
    block[i]=view.maps[j];block[25+i]=view.maps[616+j];
    block[50+i]=flash.maps[k];block[75+i]=flash.maps[352+k];
    if(p.tailSeed[51+slot]===type)
     check(block[i]===bg.maps[j]&&block[25+i]===bg.maps[616+j]&&block[50+i]===hit.maps[k]&&block[75+i]===hit.maps[352+k],'B304/B959 slot identity');
   }
   first??=block;
   check(first.equals(block),'Split slot phase');
  }
  blocks.push(first);
 }
 check(blocks.length&&bg.patterns.length<=2048,'Split resident budget');
 // No residual OBJ. Reuse its ROM pointer for the type dictionary.
 bg.residual=Buffer.concat(blocks);
}

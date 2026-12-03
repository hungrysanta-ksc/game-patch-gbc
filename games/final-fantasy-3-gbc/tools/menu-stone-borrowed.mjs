import {check} from './source.mjs';
import {stoneSurfaces} from './battle-stone-surface.mjs';
import {screen} from './battle-screen.mjs';

// Source B72B's normal stone at actor zero crosses V6's terrain boundary.
// The two exact head cells therefore borrow hidden party OBJ slots.
export function auditMenuStoneHead(rom,log,actual){
 const count=Number([...log.matchAll(/menu-motion-count:(\d+)/g)].at(-1)?.[1]);
 const rows=[...log.matchAll(/menu-motion:([SEF]):([^\r\n]+)/g)].slice(-count);
 const surfaces=stoneSurfaces(rom);let want,glyphs,palette,x,frames=0,borrowed=0;
 const objects=hex=>{const b=Buffer.from(hex,'hex'),found=[];for(let i=0;i<40;i++)if(b[i*4]&&(b[i*4+3]&16)){found.push([...b.subarray(i*4,i*4+4)]);if(i>=8&&i<32)borrowed++;}check(JSON.stringify(found)===JSON.stringify(want),'Complete original stone head objects');};
 for(const [,kind,raw]of rows){const a=raw.split(':');if(kind==='S'){
   const seed=Buffer.from(a[0],'hex'),back=seed[0]===136;check((seed[5]&197)===64,'Normal stone head owner');
   x=((back?0:16)+(seed[1]&1)*2)*8;want=[[24,x+8,212,23],[24,x+16,213,23]];
   glyphs=surfaces[+back].glyphs.subarray(32,64);palette=surfaces[+back].palette;
  }else if(kind==='F'){check(want,'Head motion owner');objects(a[1]);check(Buffer.from(a[5]||'','hex').equals(glyphs),'Unmodified source stone head glyphs');frames++;}
 }
 check(frames>0&&borrowed===frames*2,'Both head cells actually borrow party slots every frame');
 let pixels=0;for(const s of actual.menuShots){const visible=screen(s.screen);
  for(let cell=0;cell<2;cell++)for(let y=0;y<8;y++)for(let xx=0;xx<8;xx++){
   const at=cell*16+y*2,v=(glyphs[at]>>(7-xx)&1)|((glyphs[at+1]>>(7-xx)&1)<<1);if(!v)continue;
   const c=palette.readUInt16LE(v*2),r=c&31,g=c>>5&31,b=c>>10,rgb=Buffer.from([Math.min(240,(r*26+g*4+b*2)>>2),Math.min(240,(g*24+b*8)>>2),Math.min(240,(r*6+g*4+b*22)>>2)]),p=((8+y)*160+x+cell*8+xx)*3;
   check(visible.subarray(p,p+3).equals(rgb),'Source head pixel retained through command selection');pixels++;
  }
 }
 check(pixels>0,'Observed head pixels');return {frames,borrowedObjects:borrowed,pixels};
}

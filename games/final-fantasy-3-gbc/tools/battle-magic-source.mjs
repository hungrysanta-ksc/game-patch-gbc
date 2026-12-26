import {strikeSliceAnchor} from './battle-strike-assets.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
import {animationAssets} from './battle-animation-source.mjs';
import {cgbPalette} from './field-source.mjs';
import {check} from './source.mjs';
export function magicSource(rom,{profile,spell,mask,rows=[0,1,0,1],enemy=false,itemActor=null,formation=3,counts,offsets=[0,0],quake=null,spiral=false,jobs,traceParty,reflect,traceCast,enemySpecial=0,targets=mask}){
 const {m}=initializedBattle(rom,{formation,counts,rows,jobs,terrain:0,back:profile>=2,partyStatus:profile&1?[2,4,16,1]:[0,0,0,0]}),c=m.c;
 m.call(0xb469);m.call(0xb304);m.call(0xafd8);
 c.m[0x7e88]=spell;c.m[0x7e9d]=enemySpecial|| (quake?2:spiral?1:0);c.m[0x7e9a]=enemySpecial?(spell===77?192:128):enemy?64:itemActor===null?128:0;c.m[0x7e99]=c.m[0x7e9b]=mask;c.m[0x52]=0;c.m[0xcc]=traceCast?0:enemy||itemActor!==null?1:0;if(traceCast)c.m[0x7e89]=targets;c.m[0x7eb8]=0;c.m[0xc9]=0;c.m[0xca]=animationAssets(rom).tables.sounds[spell];
 if(reflect)c.m.set(reflect,0x7eb8);
 const scroll=[];let shaking=false;
 if(quake){
  check(spell===7&&enemy&&itemActor!==null&&quake.table.length===256,'Quake item caller');
  c.m.set(quake.table,0x7be3);c.m.set(quake.counters,0x15);
 }
 const frames=[],sounds=[],step=c.step.bind(c),write=c.write.bind(c);
 c.write=function(a,v){if(a===0x7f49)sounds.push(v);write(a,v);};
 c.step=function(){
  // presentationMachine intercepts NMI waits. Execute the actual pending-sound
  // fragment there with interrupt-preserved registers; audio VM is a separate oracle.
  if(this.pc===0xfb80){const saved=[this.a,this.x,this.y,this.p,this.pc];this.pc=0xfaf6;while(this.pc!==0xfb05)step();[this.a,this.x,this.y,this.p,this.pc]=saved;}
  if(enemySpecial&&this.banks[1]===0x33&&[0x8785,0xbb85,0xbb94,0x879f].includes(this.pc))
   frames.push({pc:this.pc,ink:this.m[0x7d07],chr:Buffer.from(m.ppu.bytes.subarray(0x1000,0x2000)),raw:Buffer.from(this.m.subarray(0x200,0x2a0)),palette:cgbPalette(m.ppu.bytes.subarray(0x3f1c,0x3f20))});
  // Observe the actual step and item waits before the temporary OAM
  // exchange. A callback keeps the optional trace out of game assets.
  if(traceCast&&this.banks[1]===0x33&&[0xb0e6,0xb10d,0xb129,0xb288,0xb308,0xb31b].includes(this.pc)){
   traceCast({pc:this.pc,raw:Buffer.from(this.m.subarray(0x200,0x2a0)),chr:Buffer.from(m.ppu.bytes.subarray(0x1490,0x1590)),palette:cgbPalette(m.ppu.bytes.subarray(0x3f1c,0x3f20))});
  }
  if(traceParty&&this.banks[1]===0x33&&(this.pc===0xbea0||this.pc===0xb0c7))traceParty(this);
  if(quake&&this.banks[0]===0x32){
   if(this.pc===0x8c8d)shaking=true;
   if(shaking&&[0x98c8,0x8620,0x8ca1].includes(this.pc))scroll.push(this.m[12]);
   if(this.pc===0x8ca1)shaking=false;
  }
  if(this.banks[1]===0x33&&([0xac40,0xb5bf,0xb7ad,0xb70e,0xbb12].includes(this.pc)||(quake&&this.pc===0x8c8d)||(spiral&&[0xb395,0xb3a0,0xb404,0xb471].includes(this.pc)))){
   const enemy=!!(this.m[0x7e9a]&64),target=this.m[0x90],x=this.m[enemy?0x7dd7+target*2:0xc0+target],y=this.m[enemy?0x7dd8+target*2:0xc4+target];
   const raw=Buffer.from(this.m.subarray(0x200,0x2a0));
   // 33/B7B5 moves the first 24 effect cells behind the party for the four waits.
   if(enemy&&this.pc===0xb7ad)raw.set(this.m.subarray(0x2a0,0x300));
   frames.push({pc:this.pc,target,props:this.m[0x7e8b],x,y,raw,enemy,offset:offsets[target&1],chr:Buffer.from(m.ppu.bytes.subarray(0x1000,0x2000)),palette:cgbPalette(m.ppu.bytes.subarray(0x3f1c,0x3f20))});}step();};
 // B15E -> B38E advances the item user before B68D reads party coordinates.
 if(itemActor!==null){c.x=c.m[0x95]=itemActor;c.m[0x7e98]=128>>itemActor;}
 m.call(0xb15e);if(enemySpecial)return {frames,sounds};check(frames.length&&(spiral||frames[0].pc===0xac40)&&frames.at(-1).pc===0xbb12,'Original ordinary magic owner boundaries');
 if(spiral)return {frames,sounds};
 if(quake)return {frames,sounds,scroll,counters:Buffer.from(c.m.subarray(0x15,0x18))};
 return {frames,sounds,scope:'Complete ordinary B15E execution; explicit animation waits selected separately from loader/NMI transfer waits. Includes B5BF reflect waits when routed.'};
}
export function magicSourcePixels(frame,base,back){
 const rgb=Buffer.from(base),shield=frame.pc===0xb5bf&&frame.raw[1]!==240;
 if(frame.pc!==0xb7ad&&!shield)return rgb;
 const o=frame.raw,[gx,gy]=strikeSliceAnchor(frame.x,frame.y,back);
 const dx0=frame.enemy?gx-(back?255-frame.x:frame.x):back?-16:-80;
 const dy0=frame.enemy?Math.max(15,Math.min(111,gy+frame.offset))-frame.y:-33-frame.target*4;
 const rawx=i=>(back&&!frame.enemy?(o[i+3]>=128?o[i+3]-256:o[i+3]):o[i+3]);
 const left=Math.min(...Array.from({length:36},(_,i)=>rawx(i*4)+dx0)),top=frame.y-(frame.enemy?16:(frame.props&32?24:12))+dy0;
 let dx=dx0+Math.max(0,-left)-Math.max(0,left-112),dy=dy0+Math.max(0,-top)-Math.max(0,top-96);
 if(shield){
  const x=Math.min(rawx(0),rawx(4)),y=o[0];
  dx=Math.max(0,Math.min(144,frame.enemy?gx:x+dx0))-x;
  dy=Math.max(0,Math.min(112,frame.enemy?gy+frame.offset:y+dy0))-y;
 }
 for(let i=shield?28:140;i>=0;i-=4){const t=o[i+1],a=o[i+2];if(!t)continue;const x=rawx(i)+dx,y=o[i]+dy;
  check(x>=0&&x+8<=160&&y>=0&&y+8<=144,'Whole original magic dot bounds');
  for(let yy=0;yy<8;yy++)for(let xx=0;xx<8;xx++){const sy=a&128?7-yy:yy,bit=a&64?xx:7-xx,v=((frame.chr[t*16+sy]>>bit)&1)|(((frame.chr[t*16+8+sy]>>bit)&1)<<1);if(!v)continue;
   const c=frame.palette.readUInt16LE(v*2),r=c&31,g=c>>5&31,b=c>>10;rgb.set([Math.min(240,(r*26+g*4+b*2)>>2),Math.min(240,(g*24+b*8)>>2),Math.min(240,(r*6+g*4+b*22)>>2)],((y+yy)*160+x+xx)*3);
  }
 }return rgb;
}

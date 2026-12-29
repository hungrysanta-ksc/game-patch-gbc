// Independent reconstruction from the NES sine and radius tables. Do not
// use the CGB polar lookup or rely on the private tile numbers chosen by C.
import {epilogueData} from './dark-epilogue.mjs';
import {check} from './source.mjs';

export async function verifyEpilogue(rom,config,shots){
 const {data:q}=await epilogueData(rom,config);
 const captures=shots.filter(s=>s.pc===0x2f42&&[0x93,0x9b].includes(s.screen.lcdc)).map(s=>{
  const {lcdc,vram,oam}=s.screen,v=Buffer.from(vram,'hex');
  const bg=Buffer.alloc(608*16),bank=(lcdc&8)?1:0,base=0x1800+bank*1024;
  for(let i=0;i<608;i++){
   check(v[base+8192+i]===8*bank,'Sky attribute '+i);
   const tile=8192*bank+16*v[base+i];
   v.copy(bg,16*i,tile,tile+16);
  }
  return {label:s.label,bank,scroll:parseInt(s.scroll.slice(0,2),16),oam:oam.toLowerCase(),bg};
 });
 const stars=Array.from({length:63},()=>({angle:0,life:1,age:0,phase:0,speed:255}));
 let angle=112,next=0,frame=0;
 function step(count,spin,scroll){
  const pending=captures.filter(c=>!c.matched&&c.scroll===(scroll&7)&&c.bank===((frame+1)&1));
  if(pending.length){
   const oam=Buffer.alloc(160),points=[];
   let off=0;
   for(let i=0;i<count;i++){
    const s=stars[i];
    function position(a){
     const v=q.sine[a&255],n=(v<128?v:255-v)*q.radius[s.life]>>7;
     return (v<128?1:-1)*Math.round(n*3/5);
    }
    const x=80+position(s.angle+64),y=72+position(s.angle);
    if(s.age>=60){
     if(x< -4||x>=164||y< -4||y>=148)continue;
     oam.set([y+12,x+4,s.age>=120?1:s.age>=100?2:3,i&15?1:0],off);off+=4;
    }else if(x>=0&&x<160&&y>=0&&y<144)points.push([x,y+(scroll&7),i&15?1:0]);
   }
   for(const c of pending)if(c.oam===oam.toString('hex')){
    const bg=Buffer.alloc(608*16);
    for(let j=0;j<608;j++){
     const src=q.pages[(scroll>>3)*32+j]*16;
     q.letters.copy(bg,16*j,src,src+16);
    }
    for(const [x,y,plane] of points){
     const dest=16*((y>>3)*32+(x>>3))+2*(y&7),mask=128>>(x&7);
     bg[dest]&=~mask;bg[dest+1]&=~mask;bg[dest+plane]|=mask;
    }
    if(c.bg.equals(bg))c.matched=frame+1;
   }
  }
  if(spin)for(const s of stars)s.angle+=2;
  for(let n=0;n<(spin||1);n++)for(const s of stars){
   s.phase+=s.speed;
   if(s.phase<256)continue;
   s.phase-=256;s.age++;
   if(!--s.life){
    s.age=0;s.angle=q.rng[++angle&255];s.life=q.life[next];s.speed=q.speed[next];next=next+1&15;
   }
  }
  frame++;
 }
 // B3EA publishes one unscrolled sky on the second map before the
 // fade. The very first 255 increment does not yet carry.
 step(63,0,0);
 for(let i=0;i<6;i++){
  for(let j=0;j<7;j++)step(63,0,i*144);
  for(let j=1;j<=240;j++)step(63,0,i*144+Math.floor(j*3/5));
  if(i<5)for(let j=0;j<100;j++)step(63,0,(i+1)*144);
 }
 for(let i=1;i<=7;i++)for(let j=0;j<32;j++)step(63,i,864);
 for(let n=62;n;n--)step(n,8,864);
 check(captures.length>=4&&captures.every(c=>c.matched),'DC active map or OAM '+captures.map(c=>c.label+'='+c.matched));
 return captures.map(c=>c.matched);
}

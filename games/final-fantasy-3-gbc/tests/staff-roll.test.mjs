import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {convertTiles} from '../tools/map-assets.mjs';
import {staffRollData,staffRollHeaders} from '../tools/staff-roll.mjs';
import {epilogueData} from '../tools/dark-epilogue.mjs';

const {data,local}=await input();
const {core:r,assets:a}=await staffRollData(data,local.text);
test('1F/BFFD runs 34 cards, all guest and job loads and the B9EF terminal loop',()=>{
 const c=stateCpu(data),m=c.m;
 c.banks=[30,31,62,63];m[0x7cf6]=15;m[6]=0x88;m[3]=8;
 const jobs=[3,13,18,21];
 for(const [i,job] of jobs.entries()){
  m[0x6100+i*64]=job;m[0x6101+i*64]=i*31;
  m.set([128,129,130,255,255,255],0x6106+i*64);
 }
 const write=c.write.bind(c),requests=[],loads=[],cards=[],guests=[],marks=[],levels=[];
 let waits=0,loops=0,addr=0,low=false;
 const chr=Buffer.alloc(8192),read=c.read.bind(c);
 c.read=a=>{if(a===0x2002)low=false;return read(a);};
 c.write=(reg,value)=>{
  if(reg===0x7f49)requests.push([waits,reg,value]);
  if(reg===0x7f42)requests.push([waits,value,m[0x7f43]]);
  // Cartridge IRQ latch and enable. The two IRQ/NMI acknowledge
  // bytes below model only the edge, never the scene's branch logic.
  if(reg===0xc000||reg===0xe001)return;
  if(reg===0x2006){addr=low?addr|value:value*256;low=!low;}
  if(reg===0x2007){if(addr<8192)chr[addr]=value;addr+=m[0x2000]&4?32:1;}
  write(reg,value);
 };
 c.pc=0xb5b6;
 for(let i=0;i<30000000&&loops<2;i++){
  switch(c.pc){
   case 0xfb80:waits++;break;
   case 0xfb7b:m[0]=0;break;
   case 0xfb82:m[5]=0;break;
   case 0xba41:cards.push(m[0x7ee2]);break;
   case 0xbe3a:loads.push(c.a);break;
   case 0xbdd8:guests.push(c.a);break;
   case 0xbcc7:levels.push(m[0x7a69]*256+m[0x7a6a]);break;
   case 0xb94a:case 0xb9e6:marks.push(waits);break;
   case 0xb9ef:
    if(!loops)for(let n=0;n<63;n++)assert.equal(m[0x7675+n],r.birth[n*5+2]);
    marks.push(waits);loops++;break;
  }
  c.step();
 }
 assert.equal(loops,2);
 assert.deepEqual(marks,[3308,17171,17172,17173]);
 assert.deepEqual(requests,[[0,4,0],[1906,0x7f49,255],[1906,1,59]]);
 assert.deepEqual(loads,[...jobs,...r.staff]);
 assert.deepEqual(guests,[5,6,7,9,0,10,11,12]);
 assert.deepEqual(cards,Array.from({length:30},(_,i)=>i));
 assert.deepEqual(levels,[0x8081,0x8382,0x8683,0x8984]);
 assert.deepEqual(convertTiles(chr.subarray(0xe00,0xf80)),a.logo);
 assert.deepEqual(convertTiles(chr.subarray(0x1010,0x1050)),a.stars);
});
test('DD live CHR, dual job poses, 8x16 object pairing and hardware limits',async()=>{
 const h=await staffRollHeaders(data,local.text);
 assert.ok(h.assets.includes('roll_stars')&&h.code.includes('roll_guest'));
 assert.ok(Object.values(a).reduce((n,b)=>n+b.length,0)<16384);
 const c=stateCpu(data);c.banks=[30,31,62,63];
 const raw=convertTiles(data.subarray(16+8*16384+0x1290,16+8*16384+0x1590));
 let peak=0,highest=0;
 for(let g=0;g<11;g++){
  const tile=(b,k,x,y)=>((b[16*k+2*y]>>(7-x))&1)+2*((b[16*k+2*y+1]>>(7-x))&1);
  const src=Buffer.alloc(40*32),dst=Buffer.alloc(40*32);
  for(let i=c.read(0xb805+2*g)+256*c.read(0xb806+2*g);c.read(i)!==255;i+=4){
   const a=c.read(i+2);
   for(let y=0;y<8;y++)for(let x=0;x<8;x++){
    const v=tile(raw,c.read(i+1),a&64?7-x:x,a&128?7-y:y);
    src[(c.read(i)+y)*40+c.read(i+3)+x]=v?v+4*(a&3):0;
   }
  }
  let t=r.offset[g];
  for(let n=r.metas[t++];n--;t+=4)for(let y=0;y<16;y++)for(let x=0;x<8;x++){
   const v=tile(a.clouds,r.metas[t+1]+(y>>3),x,y&7);
   if(v)dst[(r.metas[t]+y)*40+r.metas[t+3]+x]=v+4*r.metas[t+2];
  }
  assert.deepEqual(dst,src,'B7C9 metasprite '+g);
 }
 for(let f=0;f<3072;f++){
  const lines=new Uint8Array(144);
  let count=0;
  function meta(g,y){
   let t=r.offset[g];
   for(let n=r.metas[t++];n--;t+=4){
    count++;
    for(let j=0;j<16;j++)lines[y+r.metas[t]+j]++;
   }
  }
  if(f>=768)meta(f<808?2+((f-768)>>3):7+((f>>2)&1),22);
  if(f>=1536&&f<2048)meta(9+((f>>3)&1),Math.floor((87-((f-1536)>>3))*3/5));
  for(const [i,y] of [48,64,80,104].entries())meta(r.cloud[i*4+3],y);
  peak=Math.max(peak,...lines);highest=Math.max(highest,count);
 }
 assert.ok(peak<=10&&highest<=40,'B616 objects '+highest+' line '+peak);
 for(let job=0;job<22;job++)for(const [k,n] of r.bodies.entries()){
  const p=16+20*16384+672*job+16*c.read(0xbf35+k),off=320*job+16*n;
  assert.deepEqual(a.jobs.subarray(off,off+16),convertTiles(data.subarray(p,p+16)));
 }
 console.log({peak,highest});
});
test('B9EF keeps stars and THE END in separate layers for a full 16-bit clock',async()=>{
 const {data:q}=await epilogueData(data,local.text);
 const group=Array.from({length:63},(_,i)=>({life:r.birth[5*i],speed:r.birth[5*i+1],
  phase:r.birth[5*i+2],angle:r.birth[5*i+3],age:r.birth[5*i+4]}));
 let next=15,angle=0,peak=0,high=0;
 const lines=new Uint8Array(144);
 const project=(s,a)=>{
  const b=q.sine[a&255];
  return (b<128?1:-1)*Math.round((((b<128?b:255-b)*q.radius[s.life])>>7)*3/5);
 };
 for(let f=0;f<=65536;f++){
  let count=0;lines.fill(0);
  for(const s of group){
   if(s.age>=60){
    const x=80+project(s,s.angle+64),y=72+project(s,s.angle);
    if(x>=-4&&x<164&&y>=-4&&y<148){
     count++;
     for(let j=Math.max(0,y-4);j<Math.min(144,y+4);j++)peak=Math.max(peak,++lines[j]);
    }
   }
   s.phase+=s.speed;
   if(s.phase<256)continue;
   s.phase-=256;s.age++;
   if(!--s.life){
    s.life=q.life[next];s.speed=q.speed[next];next=(next+1)&15;
    s.angle=q.rng[++angle&255];s.age=0;
   }
  }
  high=Math.max(high,count);
 }
 console.log({peak,high});
 assert.ok(high<=40&&peak<=10,'Final stars');
});

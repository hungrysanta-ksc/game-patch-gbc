import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {epilogueData} from '../tools/dark-epilogue.mjs';

test('AF41 dispatch and B212 select five translated screens and a blank exit',async()=>{
 const {data,local}=await input(),{data:q,selectors}=await epilogueData(data,local.text);
 assert.deepEqual(selectors,[12,13,14,15,16,2]);
 assert.equal(data[0x5af51],0xdc);
 assert.equal(data.readUInt16LE(0x5af5e),0xfefa);
 assert.equal(q.pages.length,7*576+32);
 for(let page=0;page<=6;page++){
  const p=q.pages.subarray(page*576,page*576+576);
  assert.equal(p.some(Boolean),page>0&&page<6);
  assert.ok(p.every((id,i)=>id<q.letters.length/16&&(!(i%32>=20)||!id)));
 }
 assert.ok(q.letters.length<=128*16);
 for(let i=5*16;i<q.letters.length;i+=16){
  const glyph=q.letters.subarray(i,i+16);
  assert.ok(glyph.some(Boolean)&&glyph.some(v=>v!==255),'Ink and background in glyph '+i/16);
 }
});

// Compare the CGB resource split with the original B39F projection at
// the endpoints and through each acceleration boundary. Every particle
// is counted, including those sharing a text cell.
test('B413 respawns and B406 rotation stay inside both display budgets',async()=>{
 const {data,local}=await input(),{data:q,projection}=await epilogueData(data,local.text);
 const c=stateCpu(data),m=c.m;
 const position=(a,life)=>{
  const n=projection.angle[a&255],v=projection.polar[projection.offset.readUInt16LE(2*life)+(n&127)];
  return (n&128)?-v:v;
 };
 for(let life=0;life<128;life++)for(let a=0;a<256;a++){
  const v=q.sine[a],magnitude=(v<128?v:255-v)*q.radius[life]>>7;
  assert.equal(position(a,life),(v<128?1:-1)*Math.round(magnitude*3/5));
 }c.banks=[30,31,62,63];
 m.set(q.rng,0x7be3);m.set(q.sine,0x7200);m[0xb6]=112;m[0xb7]=0;
 m.fill(1,0x75f5,0x7635);m.fill(255,0x7635,0x76b5);
 m.fill(64,0x75b5,0x75f5);
 let peak=0,line=0,cells=0,frame=0,angle=112,next=0;
 const stars=Array.from({length:63},()=>({age:0,life:1,phase:255,speed:255,angle:0}));
 function step(count,spin,scroll){
  const compare=frame%127===0||spin>0&&frame%8===0||count<3;
  if(compare){m[0xcb]=count;c.call(0xb39f);}
  const rows=new Uint8Array(160),used=new Set();
  let n=0;
  for(const [i,s] of stars.slice(0,count).entries()){
   const proj=a=>{
    const v=q.sine[a&255],r=q.radius[s.life];
    return v>127?-((255-v)*r>>7):v*r>>7;
   };
   const x=position(s.angle+64,s.life),y=position(s.angle,s.life);
   const tile=s.age>=120?1:s.age>=100?2:s.age>=60?3:4;
   if(compare)assert.deepEqual([...m.slice(512+i*4,516+i*4)],[(120+proj(s.angle))&255,tile,i&15?2:0,(128+proj(s.angle+64))&255]);
   if(tile===4){
    if(x>=-80&&x<80&&y>=-72&&y<72)used.add(((y+72+(scroll&7))>>3)*32+((x+80)>>3));
   }else if(y>=-76&&y<76&&x>=-84&&x<84){
    n++;
    for(let j=0;j<8;j++)line=Math.max(line,++rows[76+y+j]);
   }
  }
  peak=Math.max(peak,n);cells=Math.max(cells,used.size);
  if(spin){c.call(0xb406);for(const s of stars)s.angle+=2;}
  for(let i=0;i<(spin||1);i++){
   c.call(0xb413);
   for(const s of stars){
    s.phase+=s.speed;
    if(s.phase<256)continue;
    s.phase-=256;s.age++;
    if(!--s.life){
     s.age=0;s.angle=q.rng[++angle&255];s.life=q.life[next];s.speed=q.speed[next];next=next+1&15;
    }
   }
  }
  frame++;
 }
 for(let i=0;i<6;i++){
  for(let j=0;j<7;j++)step(63,0,i*144);
  for(let j=1;j<=240;j++)step(63,0,i*144+Math.floor(j*3/5));
  if(i<5)for(let j=0;j<100;j++)step(63,0,(i+1)*144);
 }
 for(let i=1;i<=7;i++)for(let j=0;j<32;j++)step(63,i,864);
 for(let n=62;n;n--)step(n,8,864);
 assert.equal(frame,2268);
 assert.ok(peak>0&&peak<=40&&line<=10&&cells<=63);
 console.log({frame,peak,line,cells});
});

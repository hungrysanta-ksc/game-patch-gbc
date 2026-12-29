// Physical PPU pages, including blank gutters, active job/level and
// THE END after A+B+Start+Select. Never trust the stage marker alone.
import {check} from './source.mjs';
import {staffRollData} from './staff-roll.mjs';
import {epilogueData} from './dark-epilogue.mjs';
const buf=text=>Buffer.from(text,'hex');

export async function verifyRoll(data,local,q){
 const {core:r,assets:a}=await staffRollData(data,local.text);
 const {data:polar}=await epilogueData(data,local.text);
 let objects=0,peak=0,checks=0;
 function read(label){
  const shot=q.storyShots.find(x=>x.label===label);
  check(shot?.screen&&shot.flight,'Missing staff frame '+label);
  const {screen:s}=shot,bank=+(!!(s.lcdc&8)),base=0x1800+bank*1024;
  const v=buf(s.vram),oam=buf(s.oam),bg=buf(s.bgPalette),obj=buf(s.objPalette);
  const h=(s.lcdc&4)?16:8,lines=new Uint8Array(144);
  check((s.lcdc&0xf3)===0x93&&v.length===16384&&oam.length===160,'DD LCD state '+label);
  let count=0;
  for(let k=0;k<160;k+=4){
   const y=oam[k]-16;
   if(y<=-h||y>=144)continue;
   count++;
   for(let j=Math.max(0,y);j<Math.min(144,y+h);j++)check(++lines[j]<=10,'OAM limit '+label+' line '+j);
  }
  objects=Math.max(objects,count);peak=Math.max(peak,...lines);
  return {s,bank,v,oam,bg,obj,base,shot,count};
 }
 const ink=(v,b,t)=>v.subarray(8192*b+16*t,8192*b+16*t+16);
 for(const label of ['roll-intro','roll-pulse']){
  const {v,base,oam,count}=read(label);
  check(count>=22&&count<=40,'B783 cloud count');
  check(v.subarray(16,16+a.landscape.length).equals(a.landscape)&&
   v.subarray(8192,8192+a.clouds.length).equals(a.clouds),'B7B0 CHR');
  for(let y=0;y<18;y++)for(let x=0;x<20;x++){
   const i=y*32+x;
   check(v[base+i]===r.terrain[i]&&(v[8192+base+i]&3)===r.attrs[i],'B7B0 cell '+label+' '+i);
  }
  for(let k=0;k<count*4;k+=4)check((oam[k+3]&8)&&!(oam[k+2]&1)&&oam[k+2]<a.clouds.length/16,'B7C9 pairs');
 }
 const order=[0,31,32,33,34,...Array.from({length:29},(_,i)=>i+1)];
 for(const p of order){
  const {s,base,shot,v,oam,bg,obj,count}=read('roll-page-'+p),state=buf(shot.state);
  check(shot.flight.page===p&&!(s.lcdc&4)&&base===0x1800,'Card index '+p);
  const map=Buffer.alloc(576);
  if(p>=31){
   const who=p-31,l=state[257+64*who]+1;
   r.names.copy(map,11*32+8,3*who,3*who+3);
   map.set([r.numeral[0],r.numeral[1],r.numeral[2+Math.floor(l/10)],r.numeral[2+l%10]],13*32+8);
  }else{
   let z=r.page.readUInt16LE(2*p);
   while(r.runs[z]!==255){
    const y=r.runs[z++],x=r.runs[z++],n=r.runs[z++];
    map.set(r.runs.subarray(z,z+n),32*(y+2)+x+1);z+=n;
   }
  }
  for(let y=0;y<18;y++)for(let x=0;x<20;x++){
   const i=y*32+x,b=base+i,t=map[i];
   check(!v[8192+b]&&v[b]===t&&ink(v,0,t).equals(a.font.subarray(16*t,16*t+16)),
    'BA95 text '+p+' '+x+','+y+' got '+v[b]+' want '+t);
   checks++;
  }
  check(bg.subarray(0,8).equals(r.credit.subarray(0,8)),'Card fade '+p);
  const guest=p>=1&&p<=8,twins=p>=10&&p<30;
  const expected=p===0||p===9?0:p===5?24:twins?12:6;
  check(count===expected,'Visible actors '+p+' '+count);
  if(!count)continue;
  const id=guest?r.guests[p-1]:twins?r.staff[p-10]:state[256+(p-31)*64];
  const basePose=guest?null:twins?(oam[2]===r.bodies[24]?4:5):1;
  for(let k=0;k<count;k++){
   const g=Math.floor(k/6),piece=k%6,flip=g&1;
   const x=guest&&p===5?(g<2?84:100):twins?144:72;
   const col=x+r.coord[piece],t=guest?piece+(g>=2?6:0):r.bodies[6*basePose+piece];
   const attr=8+r.actors[id]+32*flip;
   const b=guest?a.guest:a.jobs,offset=guest?(g>=2?768:(p-1)*96)+16*piece:320*id+16*t;
   check(oam[4*k]===72+r.coord[6+piece]&&oam[4*k+1]===(flip?160-col:col+8)&&
    oam[4*k+2]===t&&oam[4*k+3]===attr&&ink(v,1,t).equals(b.subarray(offset,offset+16)),
    'BEE1 pose '+p+'/'+k);
   const pal=8*(attr&3);
   check(obj.subarray(pal,pal+8).equals(r.credit.subarray(32+pal,40+pal)),'B340 OBJ palette '+p);
  }
 }
 const starFrames=[];
 for(const label of ['roll-end','roll-stars','credits']){
  const {bank,v,base,shot,bg,oam}=read(label);
  const emblem=Buffer.alloc(608);
  for(let i=0;i<3;i++)emblem.set(r.emblem.subarray(10*i,10*i+10),261+32*i);
  const actual=Buffer.alloc(608*16);
  for(let i=0;i<608;i++){
   check(v[base+8192+i]===8*bank,'B9EF bank '+label);
   ink(v,bank,v[base+i]).copy(actual,i*16);
  }
  const image=Buffer.alloc(608*16);
  for(const [i,t] of emblem.entries())if(t)a.logo.copy(image,16*i,(t-5)*16,(t-4)*16);
  if(label==='roll-end'){
   check(image.equals(actual)&&!oam.some(Boolean)&&bg.subarray(0,8).equals(r.credit.subarray(320,328)),'BA09 end emblem');
   continue;
  }
  check(bg.subarray(0,8).equals(r.night)&&v.subarray(8192*bank+16,8192*bank+80).equals(a.stars),'B12D star palette and CHR');
  const stars=Array.from({length:63},(_,i)=>({life:r.birth[i*5],speed:r.birth[5*i+1],
   phase:r.birth[i*5+2],angle:r.birth[i*5+3],age:r.birth[i*5+4]}));
  let angle=0,next=15,matched=0;
  for(let n=1;n<=shot.flight.step+2;n++){
   if(n>=shot.flight.step-1&&(n&1)===bank){
    const b=Buffer.from(image),o=Buffer.alloc(160);
    let j=0;
    for(let i=0;i<stars.length;i++){
     const s=stars[i],point=a=>{
      const v=polar.sine[a&255];
      return (v<128?1:-1)*Math.round((((v<128?v:255-v)*polar.radius[s.life])>>7)*3/5);
     };
     const x=80+point(s.angle+64),y=72+point(s.angle);
     if(s.age>=60){
      if(x>=-4&&x<164&&y>=-4&&y<148){
       o.set([y+12,x+4,s.age>=120?1:s.age>=100?2:3,128+(i&15?1:0)],j);j+=4;
      }
     }else if(x>=0&&x<160&&y>=0&&y<144){
      const cell=(y>>3)*32+(x>>3);
      const off=16*cell+2*(y&7),mask=128>>(x&7);
      if(!((b[off]|b[off+1])&mask))b[off+(i&15?1:0)]|=mask;
     }
    }
    if(o.equals(oam)&&b.equals(actual))matched=n;
   }
   for(const s of stars){
    s.phase+=s.speed;
    if(s.phase>=256){
     s.phase-=256;s.age++;
     if(!--s.life){
      s.life=polar.life[next];s.speed=polar.speed[next];next=(next+1)&15;
      s.angle=polar.rng[++angle&255];s.age=0;
     }
    }
   }
  }
  check(matched,'B9EF star projection '+label+' near '+shot.flight.step);
  starFrames.push(matched);
 }
 check(starFrames[1]>starFrames[0],'B9EF still running');
 return {cards:order.length,checks,objects,peak,starFrames};
}

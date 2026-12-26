import {check} from './source.mjs';
import {presentationMachine} from './battle-transition-source.mjs';
import {entryState} from './battle-entry-source.mjs';
import {runPartyOam,v6PartyOam} from './battle-party-oam-source.mjs';
import {statusOamReference} from './battle-status-oam-source.mjs';

// Original B3C7/B3CD execute the real movement, pose and OAM consumers.
// Only NMI waits/PPU timing are intercepted by the existing reference.
export function menuMotionReference(rom,seed,second,party,actor,back){
 const frames=[];const m=presentationMachine(rom,{capture(row,c){if(row.reason==='before-NMI-wait')frames.push({motion:entryState(c),oam:Buffer.from(c.m.subarray(0x2a0,0x300))});}}),c=m.c;
 c.m[0x78c3]=seed[0];c.m.set(seed.subarray(1,5),0x7d8f);
 for(let i=0;i<4;i++){c.m[0x7d9b+i*2]=seed[5+i];c.m[0x7d9c+i*2]=second[i];}
 c.m.set(seed.subarray(9,13),0x7dc1);c.m.set(seed.subarray(13,21),0xc0);c.m.set(seed.subarray(21,25),0x7d7f);c.m.set(seed.subarray(25,29),0x7d83);
 for(const [i,a]of [[29,15],[30,16],[31,4],[32,7],[33,8],[34,0x7cf4]])c.m[a]=seed[i];
 c.m.set(party.subarray(12,16),0x7d93);c.m.set(party.subarray(16,20),0x7d97);c.m.set(party.subarray(20,24),0x7e22);c.m[0x98]=party[25];
 c.x=actor;m.begin();m.call(back?0xb3c7:0xb3cd);m.finish();check(frames.length>=2&&frames.length<=33,'Bounded original menu movement');
 return frames.map(f=>({...f,native:v6PartyOam(f.oam,seed[0]===136)}));
}

// 34/8411 -> 84D7 -> 3F/FA0E -> 2F/AF24 -> 33/BC89. The graphics
// trampoline restores pair 17 even though action dispatch starts in 1A.
// BC8C publishes the incoming party shadow before changing its first pose.
export function fleeReference(rom,motion,party,effect=6,escape=240){
 check(motion.length===39&&party.length===26&&[6,7].includes(effect),'Escape caller');
 const frames=[],sounds=[];
 const m=presentationMachine(rom,{capture(row,c){
  if(row.reason==='before-NMI-wait')frames.push({motion:entryState(c),native:v6PartyOam(c.m.subarray(0x2a0,0x300),party[24]===136)});
 }}),c=m.c;
 runPartyOam(c,party);
 for(let i=0;i<4;i++)c.m[0x7d9b+i*2]=motion[5+i];
 c.m.set(motion.subarray(9,13),0x7dc1);c.m[0x7cf4]=motion[34];
 c.banks=[0x34,0x35,0x3e,0x3f];c.m[0x7cf6]=0x17;
 c.m[0x7ec2]=effect;c.m[0x78d4]=escape;
 const write=c.write.bind(c);c.write=(a,v)=>{if(a===0x7f49)sounds.push([frames.length,v]);write(a,v);};
 m.begin();m.call(0x8411);m.finish();
 let hash=0;
 for(const {native}of frames)for(let at=0;at<96;at+=4){
  const visible=native[at]&&native[at+2];
  for(let i=at;i<at+4;i++)hash=(33*hash+(visible?native[i]:0))>>>0;
 }
 return {frames,sounds,hash};
}
export function auditFlee(rom,log){
 const count=Number([...log.matchAll(/world-flee-count:(\d+)/g)].at(-1)?.[1]??0);
 const entries=[...log.matchAll(/world-flee:([^\r\n]+)/g)].slice(-count);
 check(entries.length===count,'Complete escape observations');
 return entries.map(([,line],i)=>{
  const fields=line.split(':');
  const [index,formation,effect,frames,elapsed,maxGap,peak,sounds,hash,invalid]=fields.slice(0,10).map(Number);
  check(fields.length===12&&index===i+1&&!invalid&&sounds===1&&peak<=10&&maxGap>=1&&elapsed>=frames,'Escape wait order, $B3 timing and scanline budget');
  const motion=Buffer.from(fields[10],'hex'),party=Buffer.from(fields[11],'hex');
  const expected=fleeReference(rom,motion,party,effect);
  check(expected.frames.length===frames&&expected.hash===hash,'Original escape party OAM '+formation+' ('+frames+' waits, '+hash+' vs '+expected.hash+')');
  check(expected.sounds.length===1&&expected.sounds[0][0]===32&&expected.sounds[0][1]===0xb3,'Source escape sound');
  return {formation,frames,elapsed,maxGap,peak,back:party[24]===136,hash};
 });
}

export function auditMenuMotion(rom,log){
 const count=Number([...log.matchAll(/menu-motion-count:(\d+)/g)].at(-1)?.[1]),vramWrites=Number([...log.matchAll(/menu-motion-vram:(\d+)/g)].at(-1)?.[1]);
 check(count>0&&vramWrites===0,'Movement retains settled VRAM');
 const lines=[...log.matchAll(/menu-motion:([SEF]):([^\r\n]+)/g)].slice(-count);check(lines.length===count,'Complete motion observations');let active,groups=0,frames=0,maxGap=0,minGap=Infinity;
 const displayed=[0,0,0,0];
 for(const [,kind,raw]of lines){const a=raw.split(':');if(kind==='S'){check(!active,'No nested motion');active={seed:Buffer.from(a[0],'hex'),second:Buffer.from(a[1],'hex'),party:Buffer.from(a[2],'hex'),status:Buffer.from(a[3]||'','hex'),statusSource:Buffer.from(a[4]||'','hex'),frames:[]};}
  else if(kind==='F'){check(active,'Motion publication owner');active.frames.push({motion:Buffer.from(a[0],'hex'),oam:Buffer.from(a[1],'hex'),clock:Number(a[2]),status:Buffer.from(a[3]||'','hex'),statusSource:Buffer.from(a[4]||'','hex')});}
  else {check(active&&active.frames.length,'Complete motion');const first=active.frames[0].motion;let actor=-1;for(let i=0;i<4;i++)if(first[21+i]!==active.seed[21+i]){check(actor===-1,'Single selected actor');actor=i;}check(actor>=0,'Changed destination');
   const delta=(first[21+actor]-active.seed[21+actor])&255,back=(active.seed[5+actor]&8)?delta===240:delta===16||delta===32;
   const expected=menuMotionReference(rom,active.seed,active.second,active.party,actor,back);check(expected.length===active.frames.length,'All original movement waits');
   check(active.status.length===35&&active.statusSource.length===64,'Complete initial status shadow');
   let previousStatus=active.status,previousSource=active.statusSource;
   for(const f of active.frames){
    check(f.status.length===35&&f.statusSource.length===64,'Complete movement status shadow');const before=Buffer.from(f.status);before[34]=previousStatus[34];
    const original=statusOamReference(rom,before,previousSource);check(original.counter===f.status[34]&&original.oam.equals(f.statusSource),'Original per-picture status counter and all 64 OAM bytes');
    const back=f.status[32]===136;for(let actor=0;actor<4;actor++)for(let j=0;j<2;j++){const at=(actor*2+j)*4,q=f.statusSource.subarray(at,at+4),x=(q[3]-(back?8:72))&255,y=(q[0]-17-actor*4)&255,a=q[2],want=Buffer.from([q[0]>=239||!x||x>=168||y<=8||y>=160?0:y,x,q[1],(a&3)|((a&64)>>1)|((a&128)>>1)]);if(f.oam[at+3]&16)check(!want[0]||!want[2],'Stone does not replace a visible status icon');else check(f.oam.subarray(at,at+4).equals(want),'Original moving status icon pixels');}
    // Ordinary movement has no hands. On this route the trailing eight
    // slots contain the enemy residuals and the original selected numbers.
    const digits=[],observed=[];
    for(let i=0;i<8;i++){
     const [y,t,p,x]=original.oam.subarray(32+i*4,36+i*4);
     if(y!==240){
      const left=Math.floor(((back?248-x:x)-16)*7/8)-8;
      digits.push([32+Math.floor((y+1-48)*7/8),back?160-left:left+8,t,p].join());
      displayed[t-58]++;
     }
     const q=f.oam.subarray(128+4*i,132+4*i);
     if(q[0]&&q[2]>=58&&q[2]<=61&&q[3]===3)observed.push(q.join());
    }
    check(digits.join('|')===observed.join('|'),'Every moving confirmation, including final step '+groups);
    previousStatus=f.status;previousSource=f.statusSource;
   }
   for(const [i,f]of active.frames.entries()){check(f.motion.subarray(0,35).equals(expected[i].motion),'Original menu movement state '+groups+'/'+i);for(let j=0;j<24;j++){const at=32+j*4,want=expected[i].native.subarray(j*4,j*4+4);if(f.oam[at+3]&16)check(!want[0]||!want[2],'Stone only borrows invisible party dots');else check(f.oam.subarray(at,at+4).equals(want),'Original moving party dots '+groups+'/'+i+'/'+j);}for(let y=0;y<144;y++){let n=0;for(let j=0;j<40;j++)if(f.oam[j*4]&&y>=f.oam[j*4]-16&&y<f.oam[j*4]-8)n++;check(n<=10,'Motion scanline capacity');}if(i){const gap=((f.clock-active.frames[i-1].clock)&65535)/4096*1000;check(gap>=15,'No movement faster than one VBlank');maxGap=Math.max(maxGap,gap);minGap=Math.min(minGap,gap);}}
   frames+=expected.length;groups++;active=null;
  }
 }check(!active&&groups>0,'Complete recorded menu motion');return {groups,frames,maxGapMs:maxGap,minGapMs:minGap,statusFrames:frames,displayed,vramWrites};
}

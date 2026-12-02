import {check} from './source.mjs';
import {presentationMachine} from './battle-transition-source.mjs';
import {entryState} from './battle-entry-source.mjs';
import {v6PartyOam} from './battle-party-oam-source.mjs';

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
export function auditMenuMotion(rom,log){
 const count=Number([...log.matchAll(/menu-motion-count:(\d+)/g)].at(-1)?.[1]),vramWrites=Number([...log.matchAll(/menu-motion-vram:(\d+)/g)].at(-1)?.[1]);
 check(count>0&&vramWrites===0,'Movement retains settled VRAM');
 const lines=[...log.matchAll(/menu-motion:([SEF]):([^\r\n]+)/g)].slice(-count);check(lines.length===count,'Complete motion observations');let active,groups=0,frames=0,maxGap=0;
 for(const [,kind,raw]of lines){const a=raw.split(':');if(kind==='S'){check(!active,'No nested motion');active={seed:Buffer.from(a[0],'hex'),second:Buffer.from(a[1],'hex'),party:Buffer.from(a[2],'hex'),frames:[]};}
  else if(kind==='F'){check(active,'Motion publication owner');active.frames.push({motion:Buffer.from(a[0],'hex'),oam:Buffer.from(a[1],'hex'),clock:Number(a[2])});}
  else {check(active&&active.frames.length,'Complete motion');const first=active.frames[0].motion;let actor=-1;for(let i=0;i<4;i++)if(first[21+i]!==active.seed[21+i]){check(actor===-1,'Single selected actor');actor=i;}check(actor>=0,'Changed destination');
   const delta=(first[21+actor]-active.seed[21+actor])&255,back=(active.seed[5+actor]&8)?delta===240:delta===16||delta===32;
   const expected=menuMotionReference(rom,active.seed,active.second,active.party,actor,back);check(expected.length===active.frames.length,'All original movement waits');
   for(const [i,f]of active.frames.entries()){check(f.motion.subarray(0,35).equals(expected[i].motion),'Original menu movement state '+groups+'/'+i);check(f.oam.subarray(32,128).equals(expected[i].native),'Original moving party dots '+groups+'/'+i);for(let y=0;y<144;y++){let n=0;for(let j=0;j<40;j++)if(f.oam[j*4]&&y>=f.oam[j*4]-16&&y<f.oam[j*4]-8)n++;check(n<=10,'Motion scanline capacity');}if(i)maxGap=Math.max(maxGap,((f.clock-active.frames[i-1].clock)&65535)/4096*1000);}
   frames+=expected.length;groups++;active=null;
  }
 }check(!active&&groups>0,'Complete recorded menu motion');return {groups,frames,maxGapMs:maxGap,vramWrites};
}

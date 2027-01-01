import fs from 'node:fs/promises';
import {check} from './source.mjs';
import {nativeReference} from './native-reference.mjs';
import {sourceAction} from './engine-fixtures.mjs';

export async function auditJourneyAudio(data,dir,actual,log){
 const calls=new Map();
 for(const [,q]of log.matchAll(/journey-call:([\d,]+)/g)){
  const [id,tick,op,arg]=q.split(',').map(Number);calls.set(id,{tick,op,arg});
 }
 // Only the field song may predate installation of the bus observer.
 if(!calls.has(1)&&actual.requests.length)calls.set(1,actual.requests[0]);
 const requests=Array.from({length:actual.external},(_,i)=>calls.get(i+1));
 check(requests.every(Boolean)&&requests.some(r=>r.op===7)&&requests.some(r=>r.op===2),'Every song and sound request');
 const base=Buffer.from(actual.audioBase,'hex'),last=Buffer.from(actual.audio.at(-1).consumed,'hex');
 check(requests.every((r,i)=>!i||r.tick>=requests[i-1].tick),'Monotonic audio request clock');
 let nextRequest=0;
 const sparse=log.includes('roundtrip-sparse:1');
 const audio=nativeReference(data,await fs.readFile(dir+'/conversion.bin'),{sparse,plan:[],ticks:last.readUInt32LE(0)+32,
  beforeTick(c,t){
   while(requests[nextRequest]?.tick===t){
    const r=requests[nextRequest++];sourceAction(c,r.op,r.arg);
   }
  }
 });
 const initial=audio.advanceToEvent(base.readUInt32LE(4)).gbWrites;
 let ticks=0,prior=actual.audio[0].timer,min=0,max=0,end;
 for(const a of actual.audio){
  const b=Buffer.from(a.consumed,'hex');end=audio.advanceToEvent(b.readUInt32LE(4));
  check(end.ticks===b.readUInt32LE(0)&&end.sourceHash===b.readUInt16LE(8)&&end.gbHash===b.readUInt16LE(10),'Source and converted stream '+a.frame);
  ticks+=(a.timer-prior)&65535;prior=a.timer;
  const d=ticks/4096-(a.master-actual.audio[0].master)/a.rate;min=Math.min(min,d);max=Math.max(max,d);
 }
 check(nextRequest===requests.length,'Replay through last audio request');
 const bus=[...log.matchAll(/roundtrip-bus:([\d,]+)/g)].at(-1)?.[1].split(',').map(Number);
 check(bus&&[1,3,5,8].every(i=>bus[i]===0)&&bus[6]===end.gbWrites-initial&&bus[7]===end.gbHash,'Video and APU bus');
 check(max-min<0.0005&&[...log.matchAll(/roundtrip-timer-if:(\d+)/g)].at(-1)?.[1]==='0','Timer continuity');
 return {sparse,requests,bus,timerSpreadMs:(max-min)*1000};
}

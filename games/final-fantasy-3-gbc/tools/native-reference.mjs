import {Driver6502} from './driver6502.mjs';import {sourceAction} from './engine-fixtures.mjs';import {livePlan,liveTicks} from './native-plan.mjs';import {check} from './source.mjs';
const fold=(h,r,v)=>(((h<<1)|(h>>>15))^((r<<8)|v))&65535;
// Independent JS oracle runs original 6502 instructions; the output policy is
// the already adopted development approximation, not an audio-fidelity oracle.
export function nativeReference(data,table,options={}){const planData=options.plan??livePlan,tickLimit=options.ticks??liveTicks;check(Number.isInteger(tickLimit)&&tickLimit>0,'Reference tick limit');const cpu=new Driver6502(data),regs=cpu.m.subarray(0x4000,0x4018),timer=[0,0],reload=[0,0],divider=[0,0],volume=[255,255,255,255],high=[255,255,255],duty=[255,255],hardware=new Uint8Array(20);let noise=255,dirty=0,trigger=0,popSeen=false,popActive=false,sourceHash=0,gbHash=0,gbWrites=0,ticks=0,events=0,pops=0,nextVm=0,nextSweep=34,nextRestore=0,fraction=0,sweepFraction=16,plan=0,last;
 const dirtyMasks=[1,1,1,1,2,2,2,2,4,0,4,4,8,0,8,8,0,8,0,0,0,0,0,0];
 function write(r,v){sourceHash=fold(sourceHash,r,v);dirty|=dirtyMasks[r];if(r===1)reload[0]=1;if(r===5)reload[1]=1;if(r===2)timer[0]=(timer[0]&0x700)|v;if(r===3){timer[0]=(timer[0]&255)|((v&7)<<8);trigger|=1;}if(r===6)timer[1]=(timer[1]&0x700)|v;if(r===7){timer[1]=(timer[1]&255)|((v&7)<<8);trigger|=2;}if(r===15)trigger|=8;if(r===17){trigger|=8;if(v&127)popSeen=true;}}
 let valid=0;
 function emit(r,v){
  const repeat=[3,8,12,13].includes(r)&&!!(valid&(1<<r))&&hardware[r]===v;
  options.onSlot?.(r,v,repeat);
  if(options.sparse&&repeat)return;
  valid|=1<<r;
  options.onWrite?.(r,v);gbWrites++;gbHash=fold(gbHash,r,v);hardware[r]=v;
 }
 function sweep(){for(let ch=0;ch<2;ch++){const s=regs[ch*4+1],shift=s&7,t=timer[ch],delta=t>>>shift,target=((s&8)?t-delta-(ch?0:1):t+delta)&65535;if(!divider[ch]&&(s&128)&&shift&&t>=8&&target<=2047){timer[ch]=target;dirty|=1<<ch;}if(!divider[ch]||reload[ch]){divider[ch]=(s>>>4)&7;reload[ch]=0;}else divider[ch]--;}}
 function pulse(ch){const base=ch*4,gb=ch*5,s=regs[base+1],d=regs[base]&192,t=timer[ch];let v=regs[base]&15;if(t<8||(!(s&8)&&t+(t>>>(s&7))>2047))v=0;const f=table.readUInt16LE((t&2047)*2),h=f>>>8;if(duty[ch]!==d)emit(gb+1,d);emit(gb+3,f&255);if(volume[ch]!==v||(trigger&(1<<ch))){emit(gb+2,v<<4);emit(gb+4,h|(v?128:0));}else if(high[ch]!==h)emit(gb+4,h);volume[ch]=v;duty[ch]=d;high[ch]=h;}
 function flush(){if(dirty&1)pulse(0);if(dirty&2)pulse(1);if(dirty&4){const f=table.readUInt16LE((regs[10]|((regs[11]&7)<<8))*2),v=(regs[8]&127)?32:0,h=f>>>8;emit(13,f&255);emit(12,v);if(volume[2]===255)emit(14,h|128);else if(high[2]!==h)emit(14,h);volume[2]=v;high[2]=h;}if(dirty&8){let v=regs[12]&15,n=table[4096+(regs[14]&15)]|((regs[14]&128)?8:0);if(popActive){v=7;n=0;}if(noise!==n)emit(18,n);if(volume[3]!==v||(trigger&8)){emit(17,v<<4);emit(19,128);}noise=n;volume[3]=v;}dirty=trigger=0;}
 cpu.call(0x8000);for(const [a,v]of cpu.writes)write(a-0x4000,v);
 return {advanceToEvent(target){check(target>=events,'Reference cannot rewind');while(events<target){check(ticks<tickLimit,'Reference passed automatic end');let due=Math.min(nextVm,nextSweep);if(popActive)due=Math.min(due,nextRestore);if(popActive&&due===nextRestore){popActive=false;dirty|=8;}if(due===nextSweep){sweep();nextSweep+=34;sweepFraction+=16;if(sweepFraction>=120){sweepFraction-=120;nextSweep++;}}if(due===nextVm){while(plan<planData.length&&planData[plan][0]===ticks){sourceAction(cpu,planData[plan][1],planData[plan][2]);plan++;}options.beforeTick?.(cpu,ticks);cpu.writes=[];popSeen=false;cpu.call(0x8003);for(const [a,v]of cpu.writes)write(a-0x4000,v);options.afterTick?.(cpu,ticks);ticks++;if(popSeen){popActive=true;nextRestore=due+2;pops++;}nextVm+=68;fraction+=92816;if(fraction>=600988){fraction-=600988;nextVm++;}}flush();events++;options.onEvent?.(due);last={due,ticks,events,sourceHash,gbHash,gbWrites,pops,done:ticks===tickLimit,state:Buffer.concat([Buffer.from(cpu.m.subarray(0x7f40,0x8000)),Buffer.from(regs)]),hardware:Buffer.from(hardware)};}return last;}};
}

import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {auditJourneyAudio} from './journey-audio.mjs';
import {nativeReference} from './native-reference.mjs';
import {sourceAction} from './engine-fixtures.mjs';
import {check,hash,input} from './source.mjs';

export function instrument(audit,noi,rom,probe,control,music){
 const s=Object.fromEntries([...noi.matchAll(/^DEF _(\w+) (0x[0-9A-F]+)/gmi)].map(m=>[m[1],Number(m[2])]));
 const bank=name=>{
  const addr=s['ff3_'+name];
  check(addr>=0x84000&&addr<0x88000,'Missing bank 8 symbol '+name);
  return addr&65535;
 };
 const fixed=name=>{
  const addr=s['ff3_'+name];
  check(addr>0&&addr<0x4000,'Missing fixed symbol '+name);
  return addr;
 };
 const sites=[[bank('engine_tick'),2],[bank('music_update'),3],[fixed('backend_flush'),8],[fixed('output'),16]];
 // Resolve only linked CALLs in the two caller listings. Byte patterns
 // elsewhere in bank 8 may belong to literal data or instruction operands.
 const calls=[];
 for(const [lst,label] of [[control,'audio_tick'],[music,'music_update']]){
  const lines=lst.split(/\r?\n/);
  const anchor=lines.find(line=>line.endsWith('_ff3_'+label+'::'));
  check(anchor,'Listing anchor '+label);
  const base=bank(label)-parseInt(anchor,16);
  for(const line of lines){
   const m=line.match(/\bcall\s+_ff3_(script_tick|envelope_tick|engine_advance)$/);
   if(m)calls.push({name:m[1],a:base+parseInt(line,16)});
  }
 }
 for(const [name,n,k] of [['script_tick',3,4],['envelope_tick',2,5],['engine_advance',1,6]]){
  const matched=calls.filter(c=>c.name===name).sort((a,b)=>a.a-b.a);
  check(matched.length===n,'Recheck CALL sites for '+name);
  for(const {a} of matched){
   const p=7*0x4000+a;
   check(a>=0x4000&&a<=0x7ffd&&rom[p]===0xcd&&rom.readUInt16LE(p+1)===bank(name),'Linked CALL '+name);
   if(k===6)check(a>=bank('audio_tick')&&a<bank('audio_tick')+64,'Music dispatch');
   else sites.push([a,k]);
   sites.push([a+3,k===6?6:0]);
  }
 }
 const insert='local function profile(k,v,old,now)',dump='for name,row in pairs(producer)';
 check(audit.split(insert).length===2&&audit.split(dump).length===2,'Expected one cadence observer');
 return audit.replace(insert,()=>probe.replace('SITES',sites.map(x=>'{'+x+'}').join(','))+'\n'+insert+'\n  tracePacket(k,v,old,now)')
  .replace(dump,'dumpBudget()\n  '+dump);
}

const phases=['dispatch','effects','music','scripts','envelopes','sourceOutput','scheduler','gbOutput','publish'];
const total=row=>row.slice(0,9).reduce((a,b)=>a+b,0);
const ms=(n,hz)=>Number((1000*n/hz).toFixed(4));
export function report(log){
 const out={};
 for(const name of ['spell','wipe']){
  // Mesen's codeBreak repeats the entire observation. Take one complete dump.
  const blocks=log.split('pace-producer:'+name+',');
  check(blocks.length>=2,'Missing '+name);
  const [hz,...ref]=blocks.at(-1).match(/^[\d,]+/)[0].split(',').map(Number);
  check(hz===8388608&&ref.length===12,'Producer schema');
  const rows=[];
  for(const [,owner,rate,data] of blocks.at(-2).matchAll(/apu-cost:(\w+),(\d+);([\d,;]+)/g)){
   if(name!==owner)continue;
   check(+rate===hz,'Clock mismatch');
   for(const part of data.split(';')){
    const r=part.split(',').map(Number);
    check(part.split(',').every(Boolean)&&r.length===17&&r.every(Number.isSafeInteger)&&r[11]<=23&&r[16]<=1,'Invalid packet');
    check(r[0]&&r[7]&&r[8]&&(r[16]?r[1]&&r[2]&&r[5]&&r[6]:!r.slice(1,7).some(Boolean)),'Incomplete markers');
    rows.push(r);
   }
  }
  const summary={};
  for(const flag of [1,0]){
   const group=rows.filter(r=>r[16]===flag);
   const sums=group.reduce((a,r)=>r.map((v,i)=>v+a[i]),Array(17).fill(0));
   const j=flag?0:3,n=group.length;
   check(n&&n===ref[j]&&total(sums)===ref[j+1]&&sums[11]===ref[j+2],'Cadence mismatch '+name+' '+flag);
   if(flag)check(sums[3]&&sums[4]&&sums[9]&&sums[10]&&sums[15],'Missing command trace');
   const span=group.map(total).sort((a,b)=>a-b);
   const peak=group.find(r=>total(r)===span.at(-1));
   const stats={packets:n,empty:group.filter(r=>!r[11]).length,peakPartsMs:Object.fromEntries(phases.map((k,i)=>[k,ms(peak[i],hz)])),meanMs:ms(total(sums)/n,hz),p95Ms:ms(span[Math.ceil(n*.95)-1],hz),maxMs:ms(span.at(-1),hz),
    partsMs:Object.fromEntries(phases.map((k,i)=>[k,ms(sums[i]/n,hz)])),
    scriptCalls:sums[9],envelopeCalls:sums[10],sourceWrites:sums[15],writes:sums[11],maxWrites:Math.max(...group.map(r=>r[11])),
    triggers:sums[12],dacOffWrites:sums[13],sameInService:sums[14]};
   summary[flag?'vm':'sweepOrRestore']=stats;
  }
  const clocks=ref[1]+ref[4]+ref[7]+ref[9];
  out[name]={...summary,serviceMs:ms(clocks,hz),serviceMsPerTick:ms(clocks/ref[0],hz),pollAndExitMs:ms(ref[7]+ref[9],hz)};
 }
 return out;
}

export function counter(){
 const prev=new Map(),stats={events:0,empty:0,writes:0,maxWrites:0,repeat:0,triggers:0,dacOff:0,dacOn:0,source:0,direct:0,nonzero:0};
 const shadow=new Map();
 const sourceTriggers=new Set();
 Object.assign(stats,{volumeTriggers:0,sparseEvents:0});
 let count=0,kept=0;
 return {stats,
  afterTick(cpu){
   for(const [a,v] of cpu.writes){
    stats.source++;
    if(a===0x4003)sourceTriggers.add(4);
    if(a===0x4007)sourceTriggers.add(9);
    if(a===0x400f||a===0x4011)sourceTriggers.add(19);
    if(a===0x4011){stats.direct++;if(v&127)stats.nonzero++;}
   }
  },
  onWrite(r,v){
   check([1,2,3,4,6,7,8,9,12,13,14,17,18,19].includes(r)&&Number.isInteger(v)&&v>=0&&v<=255,'Unexpected GB register/value');
   const old=prev.get(r);
   if([3,8,12,13].includes(r)&&old===v)stats.repeat++;
   else {shadow.set(r,v);kept++;}
   check(shadow.get(r)===v,'Divergent register image');
   if([4,9,14,19].includes(r)&&v>=128){
    stats.triggers++;
    if(r!==14&&!sourceTriggers.has(r))stats.volumeTriggers++;
   }
   if([2,7,17].includes(r)&&old!==undefined){
    if(old>=8&&v<8)stats.dacOff++;
    if(old<8&&v>=8)stats.dacOn++;
   }
   prev.set(r,v);
   count++;
  },
  next(){
   check(count<=23,'Packet overflow');
   stats.events++;
   sourceTriggers.clear();
   if(kept)stats.sparseEvents++;
   kept=0;
   if(!count)stats.empty++;
   stats.writes+=count;
   stats.maxWrites=Math.max(count,stats.maxWrites);
   count=0;
  }
 };
}

// 36:85CB reads the low byte through (D6),Y *after* phase advance.
// Test a one-entry cache per channel. Never cache mutable envelope data.
function observeVolume(cpu,stats){
 const step=cpu.step,prev=Array(7);
 cpu.step=function(){
  if(this.pc===0x85cb){
   const m=this.m,ch=m[0xd0],phase=m[0x7fba+ch],id=m[0x7fc1+ch];
   const addr=m[0xd6]+256*m[0xd7]+this.y;
   check(this.banks[0]===0x36&&ch<7&&phase<3&&this.y===2*phase&&id<128&&
         this.read(this.pc)===0xb1&&this.read(this.pc+1)===0xd6,'Envelope pointer load');
   stats.lookups++;
   if(addr>=0x8000&&addr<0x9fff){
    const key=id*4+phase,pointer=this.read(addr)+256*this.read(addr+1);
    stats.local++;
    if(prev[ch]?.key===key){
     check(prev[ch].pointer===pointer,'Inconsistent volume pointer');
     stats.hits++;
    }
    prev[ch]={key,pointer};
   }else prev[ch]=undefined;
  }
  return step.call(this);
 };
}

export function conversion(table,rom){
 const off=6*16384;
 check(table.length===4128&&rom.subarray(off,off+4128).equals(table),'Linked bank 6 conversion');
 let clipped=0;
 for(let t=0;t<2048;t++){
  const divider=Math.round(2097152*(t+1)/1789772);
  check(table.readUInt16LE(t*2)===Math.max(0,2048-divider),'Pitch conversion');
  if(divider>2048)clipped++;
 }
 const periods=[4,8,16,32,64,96,128,160,202,254,380,508,762,1016,2034,4068];
 let maxNoiseRatio=1;
 for(const [i,p] of periods.entries()){
  const code=table[4096+i];
  check(!(code&8)&&code<224,'Noise code');
  const ratio=n=>{
   const hz=4194304/(((n&7)*16||8)*2**(n>>4));
   return Math.max(hz*p/1789772,1789772/(hz*p));
  };
  for(let n=0;n<224;n++)if(!(n&8))check(ratio(code)<=ratio(n)+1e-12,'Noise conversion');
  maxNoiseRatio=Math.max(maxNoiseRatio,ratio(code));
 }
 for(let i=0;i<32;i++){
  const value=table[4112+(i>>1)]>>(i%2?0:4);
  check((value&15)===(i<16?15-i:i-16),'Triangle wave RAM');
 }
 return {clipped,maxNoiseRatio};
}

async function replay(dir){
 const {data}=await input();
 const log=fs.readFileSync(dir+'/result.json.audit.log','utf8');
 const actual=JSON.parse(fs.readFileSync(dir+'/result.json'));
 const base=path.dirname(dir);
 const b=JSON.parse(fs.readFileSync(dir+'/boot.json'));
 const rom=fs.readFileSync(b.rom),table=fs.readFileSync(base+'/conversion.bin');
 check(hash(rom)===b.romSha256&&hash(table)===JSON.parse(fs.readFileSync(base+'/audio.json')).conversionSha256,'Replay inputs');
 const mapping=conversion(table,rom);
 const {sparse,requests,bus,timerSpreadMs}=await auditJourneyAudio(data,base,actual,log);
 const end=Buffer.from(actual.audio.at(-1).consumed,'hex');
 const c=counter(),volume={lookups:0,local:0,hits:0};
 let i=0;
 const ref=nativeReference(data,table,{
  sparse,plan:[],ticks:end.readUInt32LE(0)+32,afterTick:c.afterTick,onSlot:c.onWrite,
  beforeTick(cpu,t){
   if(t===0)observeVolume(cpu,volume);
   while(requests[i]?.tick===t){
    const r=requests[i++];
    sourceAction(cpu,r.op,r.arg);
   }
  }
 });
 let last;
 for(let j=1;j<=end.readUInt32LE(4);j++){last=ref.advanceToEvent(j);c.next();}
 check(i===requests.length&&last.gbHash===end.readUInt16LE(10)&&last.sourceHash===end.readUInt16LE(8)&&
       last.gbWrites===c.stats.writes-(sparse?c.stats.repeat:0)&&last.ticks===end.readUInt32LE(0),'Register replay');
 return {mapping,ticks:last.ticks,...c.stats,physicalWrites:last.gbWrites,volume,busWrites:bus[6],timerSpreadMs};
}

function prepare(dir,dest,save){
 const b=JSON.parse(fs.readFileSync(dir+'/boot.json'));
 const rom=fs.readFileSync(b.rom);
 const base=path.dirname(dir);
 check(hash(rom)===b.romSha256,'Mismatched ROM');
 const noi=fs.readFileSync(base+'/ff3-scene-layout.noi','utf8');
 for(const key of ['native_busy','native_ticks','native_events','native_tail','native_queue']){
  const m=noi.match(new RegExp('^DEF _'+key+' (0x[0-9A-F]+)','mi'));
  check(m&&Number(m[1])===b.symbols[key],'Layout mismatch '+key);
 }
 b.audit=instrument(b.audit,noi,rom,fs.readFileSync(new URL('audio-budget.lua',import.meta.url),'utf8'),
  ...['control','music'].map(key=>fs.readFileSync(base+'/audio-'+key+'.lst','utf8')));
 const bytes=fs.readFileSync(save);
 fs.mkdirSync(dest);
 b.home=path.resolve(dest,'home').replaceAll('\\','/');
 b.output=path.resolve(dest,'result.json').replaceAll('\\','/');
 fs.mkdirSync(b.home+'/Saves',{recursive:true});
 fs.writeFileSync(b.home+'/Saves/'+path.basename(b.rom,'.gbc')+'.srm',bytes);
 fs.writeFileSync(dest+'/boot.json',JSON.stringify(b));
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const [op,dir,dest,save]=process.argv.slice(2);
 if(op==='prepare'&&save)prepare(path.resolve(dir),dest,save);
 else if(op==='report'&&dir)console.log(JSON.stringify(report(fs.readFileSync(dir+'/result.json.audit.log','utf8')),null,2));
 else if(op==='replay'&&dir)console.log(JSON.stringify(await replay(path.resolve(dir)),null,2));
 else throw Error('Expected prepare RUN_DIR NEW_DIR INPUT_SAVE, report NEW_DIR, or replay RUN_DIR');
}

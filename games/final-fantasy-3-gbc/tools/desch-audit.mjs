import {check} from './source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {originalTreasure} from './treasure-source.mjs';
import {stateCpu,segment} from './state-source.mjs';
import {decodeEvent} from './registry-core.mjs';

// F7 is followed by ordinary world encounters on the way to Tozus.
// Match the call to its input frame, not the final fight in the log.
function nestEncounter(q){
 const frame=q.storyShots.find(s=>s.label==='bahamut')?.frames;
 const i=q.entries.findIndex(e=>e.frames===frame);
 check(i>=0,'Nest battle entry');
 return {encounter:q.entries[i],end:q.shots.find(s=>s.label==='return'&&s.cycles===i+1)};
}

export function auditDesch(rom,q,sound){
 const shot=label=>{
  const s=q.storyShots.find(t=>t.label===label);
  check(s,'Missing Canaan / mountain sample '+label);return s;
 };
 const bytes=(label,key='state')=>Buffer.from(shot(label)[key],'hex');
 const count=(label,id)=>{
  const m=bytes(label);let n=0;
  for(let i=192;i<224;i++)if(m[i]===id)n+=m[i+32];
  return n;
 };
 const audio=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(t=>t.op+'-'+t.arg);
 const lines=prefix=>[...new Set(q.storyShots.filter(t=>t.label.startsWith(prefix)).map(t=>t.text))];
 for(const [name,map] of Object.entries({arrival:31,inn:41,rested:41,water:31,wife:33,cured:33,vault:35,
  'return-cellar':33,'back-town':31,'outside-town':255,mountain:92,summit:255,nest:94,desch:255}))
  check(bytes(name,'field')[24]===map,'Map at '+name);
 for(const [kind,map] of Object.entries({armor:36,magic:38,weapon:39,item:41})){
  const key='canaan-'+kind;
  check(bytes(key+'-list','field')[24]===map&&bytes(key+'-counter').equals(bytes(key+'-closed')),
   'Browse without purchase '+kind);
 }
 const c=stateCpu(rom),m=c.m;
 m.set(bytes('fee'),0x6000);m[0x7b00]=rom[0x50010+rom.readUInt16LE(0x58210+2*224)];
 c.call(0x8e27);
 const fee=m[97]+256*m[98]+65536*m[99];
 check(bytes('fee').readUIntLE(28,3)-bytes('rested').readUIntLE(28,3)===fee,'Inn debit');
 for(let i=256;i<512;i+=64){
  const s=bytes('rested');
  if(!(s[i+2]&192))check(s.readUInt16LE(i+12)===s.readUInt16LE(i+14),'Inn HP');
 }
 check(count('water',168)+1===count('elixir-done',168)&&count('wife',168)-1===count('cured',168),'Elixir transfer');
 check(!(bytes('wife')[34]&32)&&(bytes('cured')[34]&32)&&shot('before-done').text===586&&
  shot('cured').text===136&&shot('cid-wall-done').text===584,'Cure flag and conditional dialogue');
 check(count('vault',244)+1===count('vault-box-done',244),'Vault chest');
 const event=decodeEvent(rom,rom.readUInt16LE(0x58610+2*124)).commands;
 const arg=op=>event.find(t=>t.op===op).operand;
 const formation=arg(247),item=arg(246),guest=arg(238),after=bytes('desch');
 check(nestEncounter(q).encounter.formation===formation&&shot('bahamut').frames>shot('nest').frames&&
  count('nest',item)+1===count('bahamut',item),'F6 before F7');
 check(lines('nest-line-').join()==='600,601,602'&&lines('escape-text-').join()===
  event.filter(t=>t.op===241).map(t=>t.operand).join(),'Nest and escape dialogue');
 const f=bytes('desch','field'),s=shot('desch');
 check(s.world&&((s.origin[0]+f[0]+7)&255)===90&&((s.origin[1]+f[1]+7)&255)===81,'F9 exit 21');
 check(!bytes('bahamut')[11]&&after[11]===guest&&(after[32]&14)===14&&(after[36]&1)&&
  (after[47]&64)&&!(after[137]&128),'EE guest, world switches and nest visibility');
 const music=audio('outside-town','desch');
 check(audio('wife','cured').includes('2-23')&&audio('outside-town','mountain').includes('2-53')&&
  audio('summit','nest').includes('2-53')&&audio('bahamut','desch').includes('2-44'),'Cure, flight and guest music');
 return {fee,formation,item,guest,music};
}

// D6/D7 mutate the first remaining matching metatile, only for the
// lifetime of the current map. Reloading the room restores its doors.
export function passageLayout(rom){
 return (groups,map,s)=>{
  const event=s.label==='healed'?182:['rested','tozus-rested','viking-rested','supply-rested','final-rested','supplied'].includes(s.label)?175:['candle-done','inside-done','open-rock'].includes(s.label)?113:0;
  if(!event)return;
  const index=groups.selection[map][0],tiles=Buffer.from(groups.layout[index]);
  groups.layout=groups.layout.slice();groups.layout[index]=tiles;
  for(const {op} of decodeEvent(rom,rom.readUInt16LE(0x58610+2*event)).commands){
   if(op!==214&&op!==215)continue;
   const tile=op-214+91,at=tiles.indexOf(tile);
   if(at!==-1)tiles[at]+=2;
  }
 };
}

// The Canaan campaign uses the four living members who reached the city.
// Town contacts, the inn and F7 all operate on that same save buffer.
export function auditDeschCampaign(rom,q,fee,sound,log){
 const get=label=>{
  const found=q.storyShots.filter(s=>s.label===label);
  check(found.length===1,'Unique Desch sample '+label);return found[0];
 };
 const state=label=>Buffer.from(get(label).state,'hex');
 const entry=state('arrival'),cpu=stateCpu(rom),m=cpu.m;
 cpu.banks=[58,59,62,63];
 const load=label=>m.set(state(label),0x6000);
 const verify=label=>{
  const expected=m.subarray(0x6000,0x6400),actual=state(label);
  check(actual.equals(expected),'Party at '+label+' changed offsets '+
   [...actual].flatMap((v,i)=>v===expected[i]?[]:[i]));
 };
 const cmd=(pc,arg)=>{m[0x71]=arg;cpu.call(pc);};
 const walk=()=>{m[0x34]=0;cpu.call(0xa0b1);};
 const party=s=>Buffer.concat([s.subarray(27,31),s.subarray(192)]);
 check(state('cid-absent').equals(entry)&&[0,1,2,3].every(i=>
  !(entry[258+i*64]&192)&&entry.readUInt16LE(268+i*64)>0),'Four survivors at Canaan');
 const steps=s=>Buffer.from(s.field,'hex').readUInt16LE(28);
 const labels=['arrival',...['armor','magic','weapon','item'].flatMap(kind=>
  ['counter','list','closed'].map(tag=>'canaan-'+kind+'-'+tag)),'fee'];
 load('arrival');
 for(let i=1;i<labels.length;i++){
  const a=get(labels[i-1]),b=get(labels[i]);
  check(a.frames<b.frames&&steps(a)<=steps(b),'Town sequence '+b.label);
  for(let k=steps(a);k<steps(b);k++)walk();
  check(party(m.subarray(0x6000,0x6400)).equals(party(state(b.label))),'Town party '+b.label);
 }
 load('fee');
 const gil=state('fee').readUIntLE(28,3)-fee;
 for(let i=0;i<3;i++)m[0x601c+i]=gil>>(i*8);
 // 8ED0 enters script 175. C0..C3 walk, FE repeats the previous
 // opcode. D4, D5 and E8 restore HP, MP and the original status mask.
 let last;
 for(const {op,operand} of decodeEvent(rom,rom.readUInt16LE(0x58610+2*175)).commands){
  if(op===0xd4)cpu.call(0xb881);
  if(op===0xd5)cpu.call(0xb862);
  if(op===0xe8)cmd(0xb7b0,operand);
  if(op>=192&&op<=195)walk();
  if(op===254&&last>=192&&last<=195)for(let n=1;n<operand;n++)walk();
  last=op;
 }
 verify('rested');
 const {groups:g}=makeMapAssets(rom,{verify:false});
 for(const [start,end,map,item] of [['water','elixir-done',31,168],['vault','vault-box-done',35,244]]){
  const f=Buffer.from(get(map===35?'vault-box-text-0':start).field,'hex');
  const chest=originalTreasure(rom,state(start),0,map,(f[0]+7)&63,(f[1]+8)&63,g);
  check(chest?.item===item&&chest.text===get(end).text&&chest.state.equals(state(end)),'EA3D '+start);
 }
 load('before-done');cmd(0xb673,168);cmd(0xb6e0,21);verify('cured');
 let floorHits=0;
 for(const [a,b] of [['rested','water'],['elixir-done','wife'],['cured','vault'],
  ['vault-box-done','outside-town']]){
  load(a);
  // E55B runs poison before checking $44 bit 3 and $45. The
  // waterfall on the round trip to the Elixir has damaging tiles.
  for(const {after} of q.commands){
   const f=Buffer.from(after,'hex'),n=f.readUInt16LE(28);
   if(n<=steps(get(a))||n>steps(get(b))||f[24]===255)continue;
   m[0x34]=f[5];cpu.call(0xa0b1);
   if(f[24]!==31)continue;
   const tile=g.layout[g.selection[31][0]][((f[1]+7)&63)*32+((f[0]+7)&63)];
   const col=g.collision[g.properties[31][0]>>5];
   if((col[tile*2]&8)&&!col[tile*2+1]){
    check(f[8]===col[tile*2]&&!f[9],'Waterfall collision');
    cpu.call(0xa09b);floorHits++;
   }
  }
  check(party(m.subarray(0x6000,0x6400)).equals(party(state(b))),'Party and bag through '+b);
 }
 const nest=decodeEvent(rom,rom.readUInt16LE(0x58610+2*124)).commands;
 const f7=nest.findIndex(t=>t.op===247),{encounter,end}=nestEncounter(q);
 check(f7>0&&encounter.formation===nest[f7].operand&&encounter.party===get('bahamut').state&&
  end?.formation===encounter.formation&&end.result===2&&
  encounter.frames<end.frames&&end.frames<get('escape-text-0').frames,'F7 escape resumes event 124');
 load('bush-done');
 for(const {op,operand} of nest.slice(0,f7)){
  if(op===246)cmd(0xb6f4,operand);
  if(op>=192&&op<=195)walk();
 }
 verify('bahamut');
 m.set(Buffer.from(end.party,'hex'),0x6000);
 for(const {op,operand} of nest.slice(f7+1)){
  if(op===238){
   // Stop before BA15 loads the new guest graphics.
   m[0x71]=operand;segment(cpu,0xb6a6,0xb6ae);
  }
  if(op===242||op===245)cmd(op===242?0xb6e0:0xb6ef,operand);
  if(op>=192&&op<=195)walk();
 }
 verify('desch');
 const waterfall=auditWaterfall(log,g.palette[31],floorHits);
 check(sound.requests.slice(get('rested').serial,get('wife').serial)
  .filter(r=>r.op===7&&r.arg===64).length===floorHits,'One A09B sound per damaging step');
 return {gil,waterfall,escape:end.result,levels:[0,1,2,3].map(i=>m[0x6101+64*i]+1),
  hp:[0,1,2,3].map(i=>m[0x610c+i*64]+256*m[0x610d+i*64])};
}

// The field controller publishes one four-palette block per pixel.
// Count the speed-zero restoration as part of each 16-pixel step.
export function auditWaterfall(log,colors,hits){
 const normal=colors.toString('hex'),gray=Buffer.alloc(32),rows=new Map();
 for(let i=0;i<32;i+=2){
  const c=colors.readUInt16LE(i);
  gray.writeUInt16LE((((c&31)+2*((c>>5)&31)+((c>>10)&31))>>2)*0x421,i);
 }
 const flash=gray.toString('hex');
 for(const [,first,group] of log.matchAll(/waterfall:(\d+):([0-9a-f:,]+)/g)){
  for(const [offset,row] of group.split(',').entries()){
   const i=+first+offset;
   check(!rows.has(i)||rows.get(i)===row,'Conflicting BG palette '+i);
   rows.set(i,row);
  }
 }
 check(hits>0&&rows.size===16*hits,'Waterfall writes '+rows.size);
 let flashes=0;
 for(let i=1;i<=rows.size;i++){
  const [speed,clock,actual]=(rows.get(i)??'').split(':');
  check(+speed===(i%16?1:0),'Waterfall movement '+i);
  const mono=+speed&&(+clock&1);
  check(actual===(mono?flash:normal),'Waterfall palette '+i);
  if(mono)flashes++;
 }
 check(flashes>0,'No waterfall flash');
 return {writes:rows.size,flashes,restores:hits};
}

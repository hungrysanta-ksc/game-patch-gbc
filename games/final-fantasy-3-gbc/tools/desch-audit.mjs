import {check} from './source.mjs';
import {stateCpu} from './state-source.mjs';
import {decodeEvent} from './registry-core.mjs';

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
 check(q.entries.at(-1).formation===formation&&shot('bahamut').frames>shot('nest').frames&&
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
  const event=s.label==='healed'?182:['rested','tozus-rested','supplied'].includes(s.label)?175:['candle-done','inside-done','open-rock'].includes(s.label)?113:0;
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

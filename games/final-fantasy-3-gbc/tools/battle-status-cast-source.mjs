import {check} from './source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {segment} from './state-source.mjs';
import {R,resultSeed} from './battle-result-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {offset} from './render-budget-source.mjs';
export const CAST_BYTES=897;
export const C={spell:8,item:9,itemId:10,itemHits:11,mask:12,hit:13,messageKind:14,effect:15,numbers:16,messages:48,statusMessage:68};
export function statusCastTables(rom){const at=offset(0x30,0x98c0),properties=Buffer.from(rom.subarray(at,at+115*8)),ids=[];
 for(let i=0;i<115;i++)if(properties[i*8+4]>=4&&properties[i*8+4]<=7)ids.push(i);
 return {properties,ids,itemSpells:Buffer.from(rom.subarray(offset(0x2e,0x91a0),offset(0x2e,0x91a0)+48)),itemHits:Buffer.from(rom.subarray(offset(1,0xa35e),offset(1,0xa35e)+34))};
}
export function statusCastSeed(rom,spell=0x12,{actor=0,enemy=false,mask=64,item=0}={}){const s=resultSeed(),t=statusCastTables(rom),c=Buffer.alloc(69,255);
 c.set(t.properties.subarray(spell*8,spell*8+8));c.set([spell,+!!item,item,item?(item<166?0:t.itemHits[item-166]):0,mask],8);
 s[R.actor]=actor;s[R.target]=enemy?128:0;s[actor*64+48]=s[R.target];s[actor*64+44]|=item?8:0;s[actor*64+46]=item||((spell+200)&255);s[actor*64+47]=mask;
 for(let i=0;i<12;i++){const a=i*64;s[a+0]=37;s[a+15]=65;s[a+16]=61;s[a+17]=63;s[a+19]=2;s[a+20]=30;s[a+21]=12;}
 return Buffer.concat([s,c]);
}
// Effect zero with ordinary B0D8/B129 preparation and no special body.
export const ordinaryDamageIds=Object.freeze([0,5,14,15,17,21,28,29,35,36,37,42,43,45,49,50]);
const dedicatedSpellEffects=new Map([[2,0],[7,0],[10,1],[24,1],[38,1],[52,1],[3,2],[9,3],[26,8],[19,9],[12,10],[23,11],[54,12],[31,13]]);
export function validStatusCast(b,party=false){const s=b.subarray(0,828),c=b.subarray(828),a=s.subarray(s[R.actor]*64,s[R.actor]*64+64),base=a[48]&128?4:0,limit=base?8:4;
 if(s[R.actor]>=12||s[R.result]||c[C.item]>1||c[C.spell]>=115||((c[4]<4||c[4]>7)&&!(!c[C.item]&&dedicatedSpellEffects.get(c[C.spell])===c[4])&&!(!c[4]&&(c[C.item]||c[C.spell]===60||ordinaryDamageIds.includes(c[C.spell])||(s[R.actor]>=4&&(c[C.spell]===57||c[C.spell]===58||c[C.spell]===59||[56,61,65,74].includes(c[C.spell])))))&&!(s[R.actor]>=4&&!c[C.item]&&((c[C.spell]===77&&c[4]===19)||(c[C.spell]===78&&c[4]===14)||(c[C.spell]===66&&c[4]===23)||(c[C.spell]===67&&c[4]===18)))&&!(c[C.item]&&((c[C.spell]===52&&c[C.itemId]===20&&c[4]===1)||(c[C.spell]===63&&c[4]===24)||(c[C.spell]===64&&c[4]===20&&party))))||(c[4]===5&&c[3]!==128)||!c[C.mask]||(c[4]===20&&base))return false;
 if((a[44]&135)!==(s[R.actor]<4?s[R.actor]:s[R.actor]+124)||(a[1]&192)||(a[2]&(s[R.actor]>=4?193:225))||(!base&&(c[C.mask]&15)))return false;
 if(c[C.item]?(!(a[44]&8)||!c[C.itemId]||(c[C.itemId]>=87&&c[C.itemId]<152)||c[C.itemId]>=200):((a[44]&8)||(!(a[44]&128)&&(a[44]&16)&&c[C.spell]>=80)))return false;
 return !Array.from({length:limit},(_,i)=>i).some(i=>(c[C.mask]&(128>>i))&&((s[(base+i)*64+44]&135)!==(base?128+i:i)));
}
// Run the original target caller, then AF77 and ALL effect/math/status/death
// callees. Item inventory/MP owners have already resolved these inputs; no
// instruction inside the arithmetic is replaced by a JS expectation.
export function sourceStatusCast(rom,b,counters=[17,0,239],table=physicalRng(rom)){
 check(b.length===CAST_BYTES,'Status cast ABI');const out=Buffer.from(b),s=out.subarray(0,828),v=out.subarray(828);if(!validStatusCast(b))return{state:out,ok:0,counters:Buffer.from(counters)};
 const c=battleCpu(rom,0x1a),a=0x7575+s[R.actor]*64,base=s[s[R.actor]*64+48]&128?4:0,mask=v[C.mask];let first=0;while(!(mask&(128>>first)))first++;
 const t=0x7575+(base+first)*64;c.m.set(s.subarray(0,768),0x7575);c.m.set([a&255,a>>8,t&255,t>>8],0x6e);
 c.m.set(s.subarray(R.actorStatus,R.actorStatus+16),0xf0);c.m.set(s.subarray(R.targetStatus,R.targetStatus+16),0xe0);c.m.set(s.subarray(R.dead,R.dead+8),0x7ec4);
 c.m[0x7ed8]=s[R.flags];c.m[0x7e99]=c.m[0x7e9b]=mask;c.m[0x7e9a]=(s[R.actor]>=4?128:0)|(base?64:0);c.m[0x78d5]=s[R.script];c.m[0x78d9]=255;
 c.m.set(table,0x7be3);c.m.set(counters,0x15);c.m.fill(255,0x7e4f,0x7e6f);c.m.fill(255,0x78da,0x78ee);c.m[0x78ee]=0;c.m[0x7ec2]=20;c.m[0x7ec1]=0;
 if(v[C.item]){c.m[0x1a]=v[C.itemId];segment(c,0xa3bb,0x8022);c.m[0x1a]=v[C.spell];c.m[0x7c]=c.m[0x30]=v[C.itemHits];c.m[0x78d5]=1;}
 else{c.m[0x1a]=(s[s[R.actor]*64+44]&16)?v[C.spell]:(v[C.spell]+200)&255;segment(c,0xa367,0x8012);}
 c.banks=[0x30,0x31,0x3e,0x3f];c.m[0x7cf6]=0x18;c.call(0xaf77);
 s.set(c.m.subarray(0x7575,0x7875));s.set(c.m.subarray(0xf0,0x100),R.actorStatus);s.set(c.m.subarray(0xe0,0xf0),R.targetStatus);s.set(c.m.subarray(0x7ec4,0x7ecc),R.dead);s[R.script]=c.m[0x78d5];
 v[C.mask]=c.m[0x7e99];v[C.hit]=c.m[0x7e9b];v[C.messageKind]=c.m[0x54];v[C.effect]=c.m[0x7ec2];v.set(c.m.subarray(0x7e4f,0x7e6f),C.numbers);v.set(c.m.subarray(0x78da,0x78ee),C.messages);v[C.statusMessage]=c.m[0x78d9];
 return{state:out,ok:1,counters:Buffer.from(c.m.subarray(0x15,0x18)),reflect:Buffer.from(c.m.subarray(0x7eb8,0x7ec1))};
}
export function statusCastCases(rom){const rows=[],tables=statusCastTables(rom),add=(tag,state,counter=0)=>rows.push({tag,state,counters:[17,counter,239]});
 for(const id of tables.ids)for(const actor of [0,4])for(const enemy of [false,true])for(const status of [0,2,8,32,64,128,160,194])for(const second of [0,1,6,32,152]){
  const s=statusCastSeed(rom,id,{actor,enemy});s[(enemy?5:1)*64+1]=status;s[(enemy?5:1)*64+2]=second;add('spell-target-status',s,status+second);
 }
 for(const id of tables.ids)for(const mask of [128,64,192,240,255])for(const boss of [0,128]){const enemy=mask===255,s=statusCastSeed(rom,id,{enemy,mask});s[R.flags]=boss;
  for(let i=0;i<12;i++){s[i*64+1]=[0,64,128,32,8,2,4,16][i%8];s[i*64+2]=[0,1,32,6][i%4];}s[1]=s[2]=0;add('mixed-multi-first-exception',s,73);}
 for(const id of tables.ids)for(const weak of [0,128])for(const resistance of [0,255])for(const blind of [0,4])for(const chance of [0,99,255]){
  const s=statusCastSeed(rom,id,{enemy:true});s[1]=blind;s[5*64+18]=weak;s[5*64+36]=resistance;s[5*64+20]=chance;add('undead-resist-evade',s,179);
 }
 for(let item=152;item<200;item++){const id=tables.itemSpells[item-152];if(!tables.ids.includes(id))continue;for(const status of [0,2,4,8,16,32,64,128,160,192,255])for(const second of [0,1,6,32])for(const mask of [64,192,240]){
  const s=statusCastSeed(rom,id,{item,mask});s[65]=status;s[66]=second;s[129]=64;s[193]=128;s[1]=48;add('item-fixed-hits-targets',s,239);
 }}
 for(const id of tables.ids)for(const status of [0,4,8,16,32,48,64,128])for(const mask of [128,192]){const s=statusCastSeed(rom,id,{mask});s[1]=status;s[2]=6;add('self-and-caster-restrictions',s,17);}
 for(const id of tables.ids)for(const level of [0,15,16,99,255])for(const job of [0,31,32,99,255]){const s=statusCastSeed(rom,id,{enemy:true});s[0]=level;s[15]=job;s[51]=224;add('hit-level-job-boost',s,255);}
 for(const id of tables.ids)for(const stat of [0,1,127,128,254,255])for(const actor of [0,11]){const s=statusCastSeed(rom,id,{actor,enemy:actor===0,mask:240});s[actor*64+16]=s[actor*64+17]=stat;s[actor*64+44]|=16;add('normalized-spell-stat-width',s,174);}
 for(const id of [1,4,25])for(const enemy of [false,true])for(const hp of [0,1,99,65535]){const s=statusCastSeed(rom,id,{enemy});const at=(enemy?5:1)*64;s[at+18]=128;s[at+1]=hp?0:128;s.writeUInt16LE(hp,at+3);add('undead-death-life-hp',s,73);}
 for(const id of tables.ids){const s=statusCastSeed(rom,id);s.fill(0xa5,828+13);add('stale-output-reset',s);}
 for(const change of [s=>s[828+4]=0,s=>s[828+12]=0,s=>s[2]=32,s=>s[1]=64,s=>s[828+9]=2,s=>s[828+8]=115]){const s=statusCastSeed(rom);change(s);add('unsupported-before-write',s);}
 return rows;
}
export function statusCastFixtures(rom){const table=physicalRng(rom),chunks=[],counts={};let previous=Buffer.alloc(CAST_BYTES),negativeOffset;
 const delta=(a,b,first=false)=>{const d=[];for(let i=0;i<a.length;i++)if(a[i]!==b[i]||(first&&i===0))d.push(i&255,i>>8,b[i]);return Buffer.from([d.length/3&255,d.length/3>>8,...d]);};
 const rows=statusCastCases(rom);for(const row of rows){const r=sourceStatusCast(rom,row.state,row.counters,table),initial=delta(previous,row.state),expected=delta(row.state,r.state,!chunks.length);if(!chunks.length)negativeOffset=initial.length+3+1+4;chunks.push(initial,Buffer.from(row.counters),Buffer.from([r.ok]),expected,r.counters);counts[row.tag]=(counts[row.tag]||0)+1;previous=r.state;}
 return{table,bytes:Buffer.concat(chunks),cases:rows.length,counts,negativeOffset};
}

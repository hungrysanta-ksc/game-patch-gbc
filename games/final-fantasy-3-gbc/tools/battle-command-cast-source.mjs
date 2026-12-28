import {check} from './source.mjs';
import {offset} from './render-budget-source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {segment} from './state-source.mjs';
import {R} from './battle-result-source.mjs';
import {C,ordinaryDamageIds,statusCastSeed,statusCastTables,validStatusCast} from './battle-status-cast-source.mjs';
export const Q={cast:828,command:897,bag:908,level:972,running:973,operation:974,party:975},COMMAND_CAST_BYTES=1231;
const bases=new WeakMap();
export function commandCastAssets(rom){const t=statusCastTables(rom),weapons=rom.subarray(offset(0x30,0x9400),offset(0x30,0x9400)+87*8);
 const at=offset(0x31,0xbb0e),bits=rom.subarray(at,at+14);
 return {t,weapons,header:'#include <stdint.h>\n#ifdef FF3_REFLECT_TABLE\nstatic const uint8_t cast_reflect[]={'+[...bits]+'};\n#else\n'+Object.entries({cast_weapons:weapons,cast_items:t.itemSpells,cast_item_hits:t.itemHits,cast_properties:t.properties}).map(([n,b])=>'static const uint8_t '+n+'[]={'+[...b]+'};').join('\n')+'\n#endif\n'};
}
export function commandCastSeed(rom,spell=18,options={}){const b=Buffer.alloc(COMMAND_CAST_BYTES);statusCastSeed(rom,spell,options).copy(b);b[Q.level]=2;b[7+2]=5;for(let i=0;i<4;i++)b[i*64+62]=b[i*64+63]=0;
 for(let actor=0;actor<4;actor++)for(let level=0;level<8;level++)b[Q.party+actor*64+49+level*2]=(actor*17+level*7+1)%100;
 if(options.item){b[Q.bag]=options.item;b[Q.bag+32]=3;}return b;
}
// Capability preflight is a port boundary, not an expectation for original
// arithmetic. Unsupported effects cannot spend MP/items or advance RNG.
export function resolvedCommandCast(rom,b){const s=Buffer.from(b.subarray(0,828)),actor=s[R.actor];if(actor>=12||s[R.result])return;
 const a=s.subarray(actor*64,actor*64+64),cmd=a[46];
 if(actor>=4&&cmd===77&&(a[44]&159)===actor+140&&!a[47]&&!a[48]){a[47]=128>>(actor-4);a[48]=128;}
 const flags=a[48],{t,weapons}=commandCastAssets(rom);let item=0,id,hits=0,none=false;
 if(actor<4&&b[Q.level]<8&&cmd===255-7*b[Q.level]&&a[7+b[Q.level]]&&!a[47]&&!flags&&!(a[44]&24)&&(a[44]&135)===actor&&!(a[1]&192)&&!(a[2]&225))return {summon:true,v:Buffer.alloc(69)};
 if((a[1]&192)||(a[2]&(actor>=4?193:225))||!a[47]||(flags&63)||(!(flags&128)&&(a[47]&15))||(a[44]&135)!==(actor<4?actor:actor+124))return;
 if(a[44]&16)id=cmd;else if(a[44]&8){item=1;id=cmd;}else if(cmd>=200){id=cmd-200;if(actor<4&&(b[Q.level]>=8||(cmd>=206&&(cmd-206)%7===0)))return;}else return;
 if(item){if(!id||(id>=87&&id<152)||id>=200)return;if(id<87){id=weapons[id*8+4]&127;hits=1;none=id===127;}
  else{id=t.itemSpells[id-152];none=id===127||((s[R.flags]&16)&&cmd===173);if(!none){if(!b.subarray(Q.bag,Q.bag+32).includes(cmd))return;hits=cmd<166?0:t.itemHits[cmd-166];}}}
 const v=Buffer.alloc(69);v.set([id,item,item?cmd:0,hits,a[47]],8);if(!none){if(id>=115)return;v.set(t.properties.subarray(id*8,id*8+8));if(!validStatusCast(Buffer.concat([s,v]),true))return;}
 return {v,none};
}
function originalCpu(rom,b){if(!bases.has(rom))bases.set(rom,Buffer.from(initializedBattle(rom,{formation:3,back:false,rows:[0,0,0,0],terrain:0}).m.c.m));
 const c=battleCpu(rom,0x1a);c.m.set(bases.get(rom));c.call(0x8213);c.m.set(b.subarray(0,768),0x7575);c.m.set(b.subarray(Q.party,Q.party+256),0x6100);c.m.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
 for(let i=0;i<32;i++){c.m[0x60c0+i*2]=b[Q.bag+i];c.m[0x60c1+i*2]=b[Q.bag+32+i];}return c;
}
// Run the original recursive 13th combatant directly. No injected
// damage, target masks, success flags, or job result.
export function summonReference(rom,level,job,counter,{actor=1,boss=false,excluded=0}={}){
 const b=commandCastSeed(rom,55-level*7,{actor}),at=64*actor;
 b[at+47]=b[at+48]=0;b[at+7+level]=3;b[Q.party+at]=job;
 for(let i=0;i<8;i++)if(excluded&(128>>i))b[64*(4+i)+1]=[128,64,32][i%3];
 const c=originalCpu(rom,b),m=c.m;
 m.set(physicalRng(rom),0x7be3);m.set([17,counter,239],21);
 m[0x7ac2]=0;m[0x7acb]=actor;m[0x7ac7+actor]=level;m[0x7ed8]=boss?128:0;
 m.fill(255,0x78da,0x78ee);m.fill(255,0x7e4f,0x7e6f);
 c.call(0x9de4);
 return {index:m[0x7e94],attack:m[0x7875+46],flags:m[0x7875+48],reserved:m[0x7875+47],
  mask:m[0x7e99],hit:m[0x7e9b],name:m[0x78d7],message:m[0x78da],failed:m[0x7e93],
  mp:m[0x7575+at+7+level],result:m[0x78d3],temporary:Buffer.from(m.subarray(0x7875,0x78b5))};
}
export function sourceCommandCast(rom,b,counters=[17,0,239],table=physicalRng(rom)){check(b.length===COMMAND_CAST_BYTES,'Command cast ABI');const out=Buffer.from(b),resolved=b[Q.operation]?null:resolvedCommandCast(rom,b);
 if(!b[Q.operation]&&!resolved)return {state:out,ok:0,counters:Buffer.from(counters)};
 // The original empty-slot scan escapes the 32-slot bag for corrupt input.
 // A bounded port rejects the entire confirmation, without partial returns.
 if(b[Q.operation]){const ids=[...b.subarray(Q.bag,Q.bag+32)];for(let i=0;i<4;i++){const id=b[i*64+63];if(!id||b[i*64+62]||ids.includes(id))continue;const empty=ids.indexOf(0);if(empty<0)return {state:out,ok:0,counters:Buffer.from(counters)};ids[empty]=id;}}
 const c=originalCpu(rom,b);c.m.set(table,0x7be3);c.m.set(counters,0x15);
 if(b[Q.operation]){c.call(0x8374);out[Q.running]=c.m[0x74];}
 else{const actor=b[R.actor];c.m.set(b.subarray(R.dead,R.dead+8),0x7ec4);c.m.set(b.subarray(R.types,R.types+8),0x7da7);c.m[0x78d3]=b[R.result];c.m[0x78ba]=b[R.first];c.m[0x7ed8]=b[R.flags];c.m[0x7cec]=b[R.near];
  c.m[0x7ac2]=0;c.m[0x7acb]=actor<4?actor:actor+124;c.m[0x7ac7+(actor&3)]=b[Q.level];c.m.fill(255,0x78da,0x78ee);c.m.fill(255,0x7e4f,0x7e6f);c.call(0x9de4);
  out.set(c.m.subarray(0xf0,0x100),R.actorStatus);out.set(c.m.subarray(0xe0,0xf0),R.targetStatus);out.set(c.m.subarray(0x7ec4,0x7ecc),R.dead);out[R.script]=c.m[0x78d5];out[R.escape]=c.m[0x78d4];out[R.target]=c.m[0x7575+actor*64+48];
  const v=resolved.v;
  if(resolved.summon){
   const index=c.m[0x7e94],attack=91+(index>>4)*3+(index&15);
   v.set(commandCastAssets(rom).t.properties.subarray(attack*8,attack*8+8));v[C.spell]=attack;
   out[R.target]=c.m[0x7875+48];out[R.result]=c.m[0x78d3];
  }
  v[C.mask]=c.m[0x7e99];v[C.hit]=c.m[0x7e9b];v[C.messageKind]=c.m[0x54];v[C.effect]=c.m[0x7ec2];v.set(c.m.subarray(0x7e4f,0x7e6f),C.numbers);v.set(c.m.subarray(0x78da,0x78ee),C.messages);v[C.statusMessage]=c.m[0x78d9];out.set(v,Q.cast);
  out.set([c.m[0x7ec2],c.m[0x78d6],c.m[0x78d8],c.m[0x7e9a],c.m[0x7e99],c.m[0x7e9b],c.m[0x78d7],c.m[0x78d9],c.m[0x7e1f],c.m[0x7e20],0],Q.command);
 }
 out.set(c.m.subarray(0x7575,0x7875));for(let i=0;i<32;i++){out[Q.bag+i]=c.m[0x60c0+i*2];out[Q.bag+32+i]=c.m[0x60c1+i*2];}
 let summonResult;
 if(resolved?.summon){
  // Keep the live $6E pointer after 9DE4. Recreating it from the
  // party slot alone would lose the recursive target flags.
  summonResult=Buffer.from(out.subarray(0,Q.cast));
  if(!(out[R.result]&2))segment(c,0x9369,0x93b6);
  summonResult.set(c.m.subarray(0x7575,0x7875));
  summonResult.set(c.m.subarray(0x7ec4,0x7ecc),R.dead);
  summonResult[R.near]=c.m[0x7cec];
 }
 return {state:out,ok:1,summonResult,counters:Buffer.from(c.m.subarray(0x15,0x18)),reflect:Buffer.from(c.m.subarray(0x7eb8,0x7ec1))};
}
export function commandCastCases(rom){const rows=[],{t,weapons}=commandCastAssets(rom),add=(tag,b)=>rows.push({tag,state:b,counters:[17,73,239]});
 for(let level=0;level<8;level++)if(level!==4)for(const job of [15,19,20])for(const n of [0,73,130]){
  const b=commandCastSeed(rom,55-level*7,{actor:1});b[Q.level]=level;b[Q.party+64]=job;
  b[71+level]=3;b[111]=b[112]=0;
  rows.push({tag:'summon-'+level,state:b,counters:[17,n,239]});
 }
 for(const actor of [0,1,2,3])for(const job of [15,19,20])for(const n of [0,73]){
  const b=commandCastSeed(rom,27,{actor});b[Q.level]=4;b[Q.party+actor*64]=job;
  const a=b.subarray(actor*64);a[11]=3;a[47]=a[48]=0;
  rows.push({tag:'titan',state:b,counters:[17,n,239]});
 }
 // B877 resolves the tier before 9DE4 spends one MP. Only B979
 // group-capable rows can carry the all-target flag.
 for(const spell of ordinaryDamageIds){
  for(const mask of (t.properties[8*spell+5]&32)?[128]:[128,255]){
   const b=commandCastSeed(rom,spell,{enemy:true,mask});
   if(mask===255)b[48]|=64;
   b[Q.level]=7-Math.floor(spell/7);b[7+b[Q.level]]=5;
   add('ordinary-learned',b);
  }
 }
 // Same reservation, different status at dispatch. A3D7 removes
 // unavailable slots before B9FA can consume their Reflect flag.
 for(const spell of [35,45])for(let actor=0;actor<4;actor++)for(const lost of [1,0x42,0x95,0xfe,0xff]){
  const b=commandCastSeed(rom,spell,{actor,enemy:true,mask:255});
  b[actor*64+48]|=64;b[Q.level]=7-Math.floor(spell/7);b[actor*64+7+b[Q.level]]=3;
  for(let i=0;i<12;i++){
   const t=b.subarray(i*64);
   t[1]=t[2]=t[19]=t[36]=0;t[16]=t[17]=96;
   t.writeUInt16LE(2000,3);t.writeUInt16LE(2000,5);
   if(i<4)continue;
   const bit=128>>(i-4);
   t[38]=(lost|0x55)&bit?2:0;
   if(lost&bit){
    if(i%3===0)t[2]=1;
    else if(i%3===1){t[1]=128;t.writeUInt16LE(0,3);}
    else t[1]=64;
   }
  }
  add('reserved-spell-loss',b);
 }
 // B131 checks the attacker after each target. B04C returns before
 // the next hit without erasing the selected mask or pending numerals.
 for(let actor=0;actor<4;actor++)for(const gate of [1,3,5,7])for(const item of [0,179]){
  const b=commandCastSeed(rom,37,{actor,enemy:true,item,mask:255});
  b[actor*64+48]|=64;b[actor*64+9]=5;
  for(let i=0;i<12;i++){
   const t=b.subarray(i*64);
   t[1]=i<4&&i!==actor?(i&1?64:128):0;t[2]=t[19]=t[36]=0;t[16]=t[17]=101;
   t.writeUInt16LE(i===actor?1:t[1]===128?0:2000,3);t.writeUInt16LE(3000,5);
   t[38]=i>=4+gate?2:0;
  }
  add('reflect-last-hero',b);
 }
 // B17C, B233 and BE43. The source CPU chooses every bounce, status
 // threshold, damage, accumulator and final RNG cursor.
 for(const id of [18,20,166,167,179,183,228,237,243,260])for(const enemy of [false,true])
 for(const kind of ['normal','immune','boss','prior','lethal','weak','reflect','repeat','skip','absorb','rebound-ko','rebound-miss','mini-caster','mini-party','mini-reflect']){
  const actor=id>=200&&!enemy?4:0,item=id<200?id:0,spell=item?0:id-200;
  const b=commandCastSeed(rom,spell,{actor,enemy,item,mask:enemy?255:240});
  const a=b.subarray(actor*64);a[48]|=64;
  if(!item){a[44]|=16;a[46]=spell;}
  b[R.flags]=kind==='boss'?128:0;
  for(let i=0;i<12;i++){
   const t=b.subarray(i*64),selected=enemy===(i>=4);
   t[1]=t[2]=t[19]=t[36]=0;t[16]=t[17]=101;
   t.writeUInt16LE(selected&&kind==='lethal'?1:2000,3);t.writeUInt16LE(3000,5);
   // B1D9 reads the original target form. B90D evaluates the
   // actual recipient. Include Mini on both sides of reflection.
   if(kind==='mini-caster'&&i===actor)t[1]=8;
   if(kind==='mini-party'&&selected){t[1]=8;t[19]=8;t[20]=100;t[21]=255;}
   if(kind==='mini-reflect'){
    if(i%2)t[1]=8;
    if(selected)t[38]=3;
   }
   if(!selected){
    if(kind==='rebound-ko'&&i!==actor)t.writeUInt16LE(1,3);
    if(kind==='rebound-miss'){t[19]=32;t[20]=100;}
    if(kind==='skip'&&i!==actor)t[1]=i%2?64:128;continue;}
   if(kind==='weak'||kind==='absorb')t[18]=128;
   if(kind==='absorb'){t[32]=255;t[36]=1;}
   if(kind==='immune')t[36]=255;
   if(kind==='prior'){t[1]=4;t[2]=4;}
   if((kind==='reflect'&&i%2)||kind==='repeat'||kind==='skip'||kind==='rebound-ko'||(kind==='rebound-miss'&&i===(enemy?4:0)))t[38]=3;
  }
  add('elemental-'+id+'-'+kind,b);
  // On a miss B129 advances from the rebound pointer. Keep every
  // subsequent record in the original twelve-slot battle array.
  if(kind==='rebound-miss')rows.at(-1).counters=[17,1,239];
 }
 // B35E performs two independent shifts. Include thresholds for odd
 // levels, sparse resistance, complete immunity and a full eight-slot hit.
 for(const level of [1,3,4,7,8,31,50,99])for(const kind of ['edge','boss','resist','all','evade','above']){
  const b=commandCastSeed(rom,22,{enemy:true,item:187,mask:255});b[48]|=64;b[0]=level;
  b[R.flags]=kind==='boss'?128:0;
  const cutoff=(level>>1)+(level>>2);
  for(let i=0;i<8;i++){
   const target=b.subarray((4+i)*64);
   target[0]=kind==='above'?cutoff+1:kind==='edge'&&i%2?cutoff:Math.max(0,cutoff-1);
   target[1]=target[2]=0;target[36]=kind==='resist'&&i%2===0?128:0;
   target[19]=kind==='evade'&&i===2?3:0;target[20]=100;
   target.writeUInt16LE(9999,3);target.writeUInt16LE(9999,5);
  }
  add('kill-'+kind,b);
 }
 for(const item of [22,26,177,178,179,180,181,182,183,187])for(const kind of ['plain','weak','strong','absorb','small','evade','lost','empty','reflect']){
  const spell=item<87?weapons[item*8+4]&127:t.itemSpells[item-152],element=t.properties[spell*8];
  const b=commandCastSeed(rom,spell,{enemy:true,item,mask:0xd5});b[48]|=64;
  for(let i=4;i<12;i++){
   const v=b.subarray(i*64);v.writeUInt16LE(i===5?2:2000,3);v.writeUInt16LE(3000,5);
   if(kind==='weak')v[18]=element;
   if(kind==='strong'||kind==='absorb')v[32]=element;
   if(kind==='absorb')v[36]=1;
   if(kind==='small')v[1]=i%2?8:32;
   if(kind==='evade'&&i===5){v[19]=1;v[20]=100;}
   if(kind==='reflect'&&i===5)v[38]=1;
   if(kind==='empty'||(kind==='lost'&&i<7)){if(i%3===0)v[2]=1;else v[1]=i%3===1?128:64;}
  }
  add('shared-'+item+'-'+kind,b);
 }
 for(const item of [4,184,193,194,195,20])for(const enemy of (item===20?[false]:[false,true]))
 for(const mask of (enemy?[128,192,85,255]:[128,160,240]))for(const status of [0,64,128,256]){
  const b=commandCastSeed(rom,item===20?52:32,{item,mask,enemy});
  if(mask!==128)b[48]|=64;
  for(let i=0;i<12;i++){b.writeUInt16LE(5,i*64+3);b.writeUInt16LE(200,i*64+5);}
  b.writeUInt16LE(status,(enemy?5:1)*64+1);
  add(item===20?'staff-living-restore':'shared-status-targets',b);
 }
 for(const actor of [0,1,2,3])for(const mask of [16,32,64,128,240])for(const status of [0,2,8,16,32,64,128,192])for(const mp of [0,1,99,255]){
  const b=commandCastSeed(rom,64,{item:168,actor,mask});b[actor*64+1]=48;
  for(let i=0;i<4;i++){b.writeUInt16LE(i+1,i*64+3);b.writeUInt16LE(1000+i*93,i*64+5);b.fill(mp,i*64+7,i*64+15);if(i!==actor)b[i*64+1]=status;
   for(let level=0;level<8;level++)b[Q.party+i*64+49+level*2]=(mp+i+level)&255;}
  b[Q.bag+32]=mp;add('elixir-canonical-mp-status-targets',b);
 }
 {const b=commandCastSeed(rom,64,{item:168,enemy:true});add('elixir-enemy-alias-reject',b);}
 for(const item of [166,167])for(const mask of [64,192,240])for(const hp of [0,1,31,99,65535])for(const status of [0,2,64,128]){
  const b=commandCastSeed(rom,63,{item,mask});for(let i=0;i<4;i++){b.writeUInt16LE(hp,i*64+3);b.writeUInt16LE(100,i*64+5);}b[65]=status;add('potion-original-heal-cap-status',b);
 }
 for(const spell of t.ids)for(const actor of [0,3,4,11])for(const status of [0,16,32,48])for(const target of [0,64,128]){const b=commandCastSeed(rom,spell,{actor,mask:64});b[actor*64+44]|=16;b[actor*64+46]=spell;b[actor*64+1]=status;b[65]=target;if(actor===0)b[Q.level]=255;add('normalized-command-status',b);}
 for(const spell of t.ids.filter(x=>x<56))for(const mp of [0,1,255])for(const target of [0,64,128]){const b=commandCastSeed(rom,spell);b[9]=mp;b[65]=target;add('selected-level-debit',b);}
 for(const actor of [0,1,2,3])for(let level=0;level<8;level++)for(const spell of [1,18,46,51]){const b=commandCastSeed(rom,spell,{actor});b[Q.level]=level;b[actor*64+7+level]=1;add('all-actors-selected-levels',b);}
 for(const spell of t.ids)for(const enemy of [false,true])for(const actor of [0,4]){const b=commandCastSeed(rom,spell,{actor,enemy,mask:enemy?255:240});b[actor*64+44]|=16;b[actor*64+46]=spell;b[actor*64+48]|=64;
  const base=enemy?4:0;for(let i=0;i<(enemy?8:4);i++){b[(base+i)*64+1]=[0,64,128,34][i%4];b[(base+i)*64+2]=i===3?1:0;}b[actor*64+1]=b[actor*64+2]=0;add('all-target-mixed-eligibility',b);}
 for(let item=1;item<200;item++){if(item>=87&&item<152)continue;const id=item<87?weapons[item*8+4]&127:t.itemSpells[item-152];if(id!==127&&!t.ids.includes(id))continue;
  for(const qty of [0,1,2,255])for(const status of [0,64,128]){const b=commandCastSeed(rom,18,{item});b[1]=48;b[65]=status;b[Q.bag+32]=qty;add(item<87?'weapon-no-consumption':'consumable-before-effect',b);}}
 for(const flags of [0,16]){const b=commandCastSeed(rom,47,{item:173});b[R.flags]=flags;add('mallet-boss-before-debit',b);}
 for(const edit of [b=>b[Q.level]=8,b=>b[46]=206,b=>b[46]=199,b=>b[1]=64,b=>b[2]=32,b=>b[47]=0]){const b=commandCastSeed(rom,18);edit(b);add('preflight-boundary',b);}
 {const b=commandCastSeed(rom,18,{item:170});b[Q.bag]=0;add('preflight-boundary',b);}
 for(const equipped of [0,1])for(const qty of [0,1,254,255])for(const empty of [0,1]){const b=commandCastSeed(rom);b[Q.operation]=1;b[Q.bag+7]=empty?0:170;b[Q.bag+39]=qty;
  for(let i=0;i<4;i++){b[i*64+62]=equipped;b[i*64+63]=170;b[i*64+46]=[4,6,7,5][i];}add('confirm-returns-all-reservations',b);}
 for(const lastEmpty of [false,true]){const b=commandCastSeed(rom);b[Q.operation]=1;b.fill(166,Q.bag,Q.bag+32);if(lastEmpty)b[Q.bag+31]=0;b[63]=170;b[127]=171;add('corrupt-reservations-atomic-reject',b);}
 // A3D7 sees the live slots, including removals after confirmation.
 for(let level=0;level<8;level++)for(const job of [15,19])for(const n of [0,73,130])for(const subset of [1,2,3]){
  const b=commandCastSeed(rom,55-level*7,{actor:1}),a=64;
  b[Q.level]=level;b[Q.party+a]=job;b[a+7+level]=3;b[a+47]=b[a+48]=0;
  b[1]=128;b[129]=64;b[194]=1;
  for(let i=0;i<8;i++){
   const p=(i+4)*64;
   if(i===subset)continue;
   b[p+1]=i%3===0?128:i%3===1?64:32;
   if(b[p+1]&192){b[R.types+i]=255;b[R.dead+i]=128;}
  }
  b[R.types+subset]=0;
  rows.push({tag:'filtered-summon-'+level,state:b,counters:[17,n,239]});
 }
 for(const actor of [4,7,11])for(const id of [35,36,37,57,77])for(const n of [0,17,73,199,254]){
  const b=commandCastSeed(rom,id,{actor,mask:id===77?0:id===57?240:128}),a=actor*64;
  b[a+44]|=16;b[a+46]=id;b[a+48]=id===57?64:0;b[R.flags]=129;
  rows.push({tag:'boss-cast-'+id,state:b,counters:[17,n,239]});
 }
 for(const {tag,state,counters} of rows.slice())if(tag.startsWith('summon-')||tag==='titan'){
  const b=Buffer.from(state);b[R.flags]|=128;
  rows.push({tag:'boss-'+tag,state:b,counters});
 }
 return rows;
}
export function commandCastFixtures(rom){const table=physicalRng(rom),chunks=[],counts={};let previous=Buffer.alloc(COMMAND_CAST_BYTES),negativeOffset;
 const delta=(a,b,first=false)=>{const d=[];for(let i=0;i<a.length;i++)if(a[i]!==b[i]||(first&&i===0))d.push(i&255,i>>8,b[i]);return Buffer.from([d.length/3&255,d.length/3>>8,...d]);};
 const rows=commandCastCases(rom);for(const row of rows){const r=sourceCommandCast(rom,row.state,row.counters,table),initial=delta(previous,row.state),expected=delta(row.state,r.state,!chunks.length);if(!chunks.length)negativeOffset=initial.length+8;chunks.push(initial,Buffer.from(row.counters),Buffer.from([r.ok]),expected,r.counters,...(r.ok&&!row.state[Q.operation]?[r.reflect]:[]));counts[row.tag]=(counts[row.tag]||0)+1;previous=r.state;}
 return {table,bytes:Buffer.concat(chunks),cases:rows.length,counts,negativeOffset};
}

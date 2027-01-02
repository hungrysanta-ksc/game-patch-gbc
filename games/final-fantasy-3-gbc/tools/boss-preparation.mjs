import {rewardTables} from './battle-victory-source.mjs';
import {sourceSeal,sourceValid} from './state-source.mjs';
import {check,hash} from './source.mjs';

// Offline test-only setup. Never write the user's slot or a live emulator.
// Apply the BE5E tables to the current job. Replace only the variable HP
// bonus with the midpoint of its range, without advancing the battle RNG.
export function prepareBossTest(data,previous,level){
 check(Number.isInteger(level)&&level>=1&&level<=99,'Boss test level');
 const {slot,position}=previous;
 check(slot===1&&previous.battery.length===32768&&previous.state.length===1024&&
  previous.battery.subarray(0,1024).equals(previous.state)&&sourceValid(data,previous.state,slot),'Valid test source');
 const {victory_levels:xp,victory_growth:growth}=rewardTables(data);
 const next=Buffer.from(previous.state),members=[];
 for(let i=0;i<4;i++){
  const c=next.subarray(256+64*i,320+64*i);
  check(c[0]<22&&c[1]<99&&!(c[2]&192),'Restore KO or stone normally before preparing boss test');
  const from=c[1]+1,hp=c.readUInt16LE(12);
  while(c[1]+1<level){
   const l=c[1]++,v=c[20],at=196*c[0]+2*l,mask=growth[at];
   c.writeUIntLE(xp.readUIntLE(3*l,3),3,3);
   c.writeUInt16LE(Math.min(9999,c.readUInt16LE(14)+v+(v>>2)+2*c[1]),14);
   for(let j=0;j<5;j++)if(mask&(128>>j)){
    for(const base of [18,23])c[base+j]=Math.min(99,c[base+j]+(mask&7));
   }
   for(let j=0;j<8;j++)if(growth[at+1]&(1<<j))c[49+2*j]=Math.min(99,c[49+2*j]+1);
  }
  c.writeUInt16LE(c.readUInt16LE(14),12);
  for(let j=48;j<64;j+=2)c[j]=c[j+1];
  members.push({from,to:c[1]+1,hp,restored:c.readUInt16LE(12)});
 }
 const state=sourceSeal(data,next,position),battery=Buffer.from(previous.battery);
 state.copy(battery);
 check(sourceValid(data,state,slot),'Prepared boss slot checksum');
 const preparation={level,members,original:hash(previous.battery),prepared:hash(battery)};
 return {slot,position,state,battery,romSha256:previous.romSha256,preparation};
}

// Validate the complete 1 KiB before/after image at the paused frame.
// KO is opt-in on the Water altar fixture. Never remove stone, frog or Mini.
export function auditBossRest(q,label,dialogueState=state=>state,revive=false){
 const get=name=>{
  const matches=q.storyShots.filter(s=>s.label===name);
  check(matches.length===1,'One rest boundary '+name);
  return matches[0];
 };
 const a=get(label),b=get('test-rest'),pages=q.storyShots.filter(s=>s.label==='challenge');
 // Scripted F6 may reserve a reward between the rest and the first text.
 const dialogue=dialogueState(Buffer.from(b.state,'hex')).toString('hex');
 check(q.inputOnly===false&&q.bossRest===true&&a.frames===b.frames&&a.field===b.field&&
  pages.length>0&&pages.every(page=>b.frames<page.frames&&dialogue===page.state),'Rest only once before the boss');
 const expected=Buffer.from(a.state,'hex'),changes=[];
 check(expected.length===1024,'Rest image');
 const clear=revive?0x96:0x16;
 if(revive){
  const f=Buffer.from(a.field,'hex');
  check(label==='altar'&&f[23]===2&&f[24]===218&&((f[0]+7)&63)===6&&((f[1]+7)&63)===16,
   'Test revival outside the Water altar');
 }
 for(let i=0;i<4;i++){
  const p=expected.subarray(256+64*i,320+64*i);
  check(!(p[2]&(revive?64:192)),'Cannot use test rest to cure KO/stone');
  changes.push({statusCleared:p[2]&clear,hp:p.readUInt16LE(14)-p.readUInt16LE(12),
   mp:Array.from({length:8},(_,j)=>p[49+j*2]-p[48+j*2])});
  p[2]&=~clear;
  p.writeUInt16LE(p.readUInt16LE(14),12);
  for(let j=48;j<64;j+=2)p[j]=p[j+1];
 }
 check(expected.equals(Buffer.from(b.state,'hex')),'Unexpected test rest mutation');
 return {frame:a.frames,changes};
}

// Isolated copy of the post-barrage slot. The tavern victory supplies
// the other four points. AE5C, not a live memory write, seals the copy.
export function prepareGarudaTest(data,previous,level=0){
 const {slot,position}=previous;
 check(slot===1&&position.join()==='3,0,75,67'&&previous.battery.length===32768&&
  previous.state.length===1024&&previous.battery.subarray(0,1024).equals(previous.state)&&
  sourceValid(data,previous.state,slot)&&previous.state[27]===31,'Expected Saronia CP source');
 if(level)check(level>=26&&level<=99&&(level-23)%3===0&&
  [0,1,2,3].every(i=>previous.state[257+i*64]===22),'Expected three-level Garuda retry');
 const trained=level?prepareBossTest(data,previous,level):previous;
 const next=Buffer.from(trained.state);next[27]+=69;
 if(level){
  check(next[209]===167&&next[241]===2,'Expected two Hi-Potions');
  next[241]+=30;next.writeUIntLE(next.readUIntLE(28,3)+10000,28,3);
 }
 const state=sourceSeal(data,next,position),battery=Buffer.from(previous.battery);
 state.copy(battery);
 check(sourceValid(data,state,slot)&&state[27]===100&&battery.every((b,i)=>i===26||i===27||level&&(i===241||i>=28&&i<=30)||b===trained.battery[i]),
  'Unexpected Garuda preparation mutation');
 return {slot,position,state,battery,romSha256:previous.romSha256,
  preparation:{...(level?{level,members:trained.preparation.members,gil:10000,hiPotions:30}:{}),capacity:69,original:hash(previous.battery),prepared:hash(battery)}};
}

// The previous run ends with four Dragoons. Fund only the difference
// between the original 70 CP and the three job changes at the library.
export function prepareCircleTest(data,previous){
 const {slot,position}=previous,old=previous.state;
 check(slot===1&&position.join()==='3,0,120,184'&&previous.battery.length===32768&&old.length===1024&&
  previous.battery.subarray(0,1024).equals(old)&&sourceValid(data,old,slot)&&old[20]===25&&old[27]===70&&
  old[11]===7&&(old[32]&192)===64&&[0,1,2,3].every(i=>old[256+64*i]===11),'Expected Doga manor save');
 const next=Buffer.from(old);next[27]+=18;
 const state=sourceSeal(data,next,position),battery=Buffer.from(previous.battery);
 state.copy(battery);
 check(sourceValid(data,state,slot)&&state[27]===88&&battery.every((v,i)=>i===26||i===27||v===previous.battery[i]),
  'Circle CP and checksum only');
 return {slot,position,state,battery,romSha256:previous.romSha256,
  preparation:{capacity:18,original:hash(previous.battery),prepared:hash(battery)}};
}

export function prepareTimeTest(data,previous){
 const {slot,position,state:old}=previous;
 check(slot===1&&position.join()==='3,0,119,185'&&previous.battery.length===32768&&old.length===1024&&
  previous.battery.subarray(0,1024).equals(old)&&sourceValid(data,old,slot)&&old[20]===26&&
  !old[11]&&(old[32]&192)===192&&[11,8,8,3].every((job,i)=>old[256+64*i]===job),'Expected circle save');
 const next=Buffer.from(old),counts=[];
 for(const [id,n]of [[168,1],[169,2]]){
  const at=next.subarray(192,224).indexOf(id);
  check(at>=0&&next[224+at]===n,'Prior recovery stock');
  counts.push(224+at);next[224+at]=99;
 }
 const state=sourceSeal(data,next,position),battery=Buffer.from(previous.battery);
 state.copy(battery);
 check(sourceValid(data,state,slot)&&battery.every((v,i)=>i===26||counts.includes(i)||v===previous.battery[i]),'Only recovery counts and checksum');
 return {slot,position,state,battery,romSha256:previous.romSha256,
  preparation:{elixirs:98,phoenixDowns:97,original:hash(previous.battery),prepared:hash(battery)}};
}

export function prepareUneTest(data,source,level){
 check(level===undefined||Number.isInteger(level)&&level>26&&level<=99&&(level-26)%3===0,'Ruins level');
 const previous=level?prepareBossTest(data,source,level):source;
 const {slot,position,state:old}=previous;
 check(slot===1&&position.join()==='3,6,36,139'&&previous.battery.length===32768&&old.length===1024&&
  previous.battery.subarray(0,1024).equals(old)&&sourceValid(data,old,slot)&&old[20]===27&&
  !old[27]&&!old[11]&&(old[41]&2)&&old.subarray(192,224).includes(162)&&
  [11,8,8,3].every((job,i)=>old[256+64*i]===job&&source.state[257+64*i]===25),'Expected Lute save');
 const next=Buffer.from(old);
 next[27]=88; // Two Thieves (32 each) and one White Mage (24) to Dragoon.
 const state=sourceSeal(data,next,position),battery=Buffer.from(previous.battery);
 state.copy(battery);
 check(sourceValid(data,state,slot)&&battery.every((v,i)=>i===26||i===27||v===previous.battery[i]),'Only CP and checksum');
 return {slot,position,state,battery,romSha256:previous.romSha256,
  preparation:{...previous.preparation,capacity:88,original:hash(source.battery),prepared:hash(battery)}};
}

export function prepareDarkTest(data,previous){
 const {slot,position,state:old}=previous;
 check(slot===1&&position.join()==='3,7,244,58'&&previous.battery.length===32768&&old.length===1024&&
  previous.battery.subarray(0,1024).equals(old)&&sourceValid(data,old,slot)&&old[20]===28&&
  old[27]===14&&!old[11]&&(old[40]&16)&&(old[43]&128)&&!(old[36]&32)&&
  [0,1,2,3].every(i=>old[256+64*i]===11&&old[257+64*i]===34),'Expected Invincible save');
 const next=Buffer.from(old),changed=[26,27,28,29,30];
 next[27]=192;
 // B281 applies the four-unit discount separately to each purchase.
 const quote=id=>{const n=data.readUInt16LE(0x21e10+2*id)*4;return n-(n*26>>8);};
 const cost=2*quote(47)+quote(131),gil=cost-old.readUIntLE(28,3);
 check(gil>0,'Falgabard allowance');
 next.writeUIntLE(cost,28,3);
 for(const id of [153,176]){
  const bag=next.subarray(192,224),k=bag.indexOf(0);
  check(k>=0&&!bag.includes(id)&&!next[224+k],'Free supply slot');
  next[192+k]=id;next[224+k]=1;changed.push(192+k,224+k);
 }
 const state=sourceSeal(data,next,position),battery=Buffer.from(previous.battery);
 state.copy(battery);
 check(sourceValid(data,state,slot)&&battery.every((v,i)=>changed.includes(i)||v===previous.battery[i]),'Only purse, CP, two supplies and checksum');
 return {slot,position,state,battery,romSha256:previous.romSha256,
  preparation:{capacity:178,gil,greens:1,escape:1,original:hash(previous.battery),prepared:hash(battery)}};
}

export function prepareKeysTest(data,previous,level){
 const {state:old,slot,position}=previous;
 check(slot===1&&position.join()==='3,0,205,87'&&previous.battery.length===32768&&
  previous.battery.subarray(0,1024).equals(old)&&sourceValid(data,old,slot)&&old[20]===29&&
  old.subarray(1,8).join()==='48,64,3,1,211,95,3'&&(old[36]&32)&&!(old[38]&192)&&!(old[41]&16)&&
  [0,64,128,192].every(k=>old[256+k]===14&&old[257+k]===34&&
   old[515+k]===47&&old[517+k]===47),'Expected Dark Cave save');
 if(level){
  check(Number.isInteger(level)&&level>35&&level<=99&&(level-35)%3===0,'Three-level retries');
  previous=prepareBossTest(data,previous,level);
 }
 const bag=previous.state.subarray(192,224),k=bag.indexOf(0);
 check(k>=0&&!previous.state[224+k]&&[161,52,51].every(id=>bag.includes(id)&&previous.state[224+bag.indexOf(id)])&&
  !bag.includes(176)&&
  !bag.includes(157)&&!bag.includes(163),'Fang and free escape slot');
 const next=Buffer.from(previous.state);
 next[192+k]=176;next[224+k]=1;
 const state=sourceSeal(data,next,position),battery=Buffer.from(previous.battery);
 state.copy(battery);
 check(sourceValid(data,state,1)&&battery.every((v,i)=>[26,192+k,224+k].includes(i)||v===previous.battery[i]),'Escape and checksum only');
 return {...previous,state,battery,preparation:{...(level?{growth:previous.preparation}:{}),
  escape:1,original:hash(previous.battery),prepared:hash(battery)}};
}

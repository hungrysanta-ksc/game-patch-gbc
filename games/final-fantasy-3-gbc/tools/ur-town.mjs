import {cgbPalette} from './field-source.mjs';
import {check} from './source.mjs';
import {stateCpu} from './state-source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {placement} from './object-assets.mjs';
import {decodeEvent} from './registry-core.mjs';

import {vehicleGraphics} from './world-source.mjs';
// 3E/C911 -> E6C6: desert tile 80 consults switch 50 and the
// inverted switch 3F. FB selects a world entrance, not a submap ID.
export const kazusMaps=[10,11,12,13,14,15,16,17,95];
export function kazusAssets(rom){
 const {groups:g}=makeMapAssets(rom,{verify:false}),steps=[];
 const seq=i=>decodeEvent(rom,rom.readUInt16LE(0x58610+2*i)).commands.map(c=>[c.op,c.operand].filter(n=>n!=null).join(':')).join();
 check(rom[0x810+22]===10&&rom[0x811]===95&&seq(16)==='251:1,255','C1CE desert entrance');
 check(seq(191)==='240:0,248:23,252:192,248:126,242:80,255','Cid switch');
 check(seq(40)==='201,253,248:189,239:0,200,248:10,248:165,242:63,255','Cid helm');
 for(const i of kazusMaps){
  const p=g.properties[i],t=g.layout[g.selection[i][0]],k=g.collision[p[0]>>5],c=stateCpu(rom),m=c.m;
  c.banks=[58,59,62,63];m.set(t,0x7400);m.set(p,0x780);c.call(0x918a);
  for(let j=0;j<1024;j++)if(k[t[j]*2+1]===240){
   const trigger=m[0x720+(m[0x500+m[0x7400+j]]&15)];
   check(trigger===26||trigger===36,'Kazus step '+trigger);
   steps.push([i,j&31,j>>5,trigger,trigger===26?51:62]);
  }
 }
 // A8EB has two ten-object sand phases. A956 independently chooses
 // the rotor pose from F0. Only the y coordinate changes during ascent.
 const cpu=stateCpu(rom),m=cpu.m;cpu.banks=[58,59,62,63];
 const poses=[];
 for(let phase=0;phase<2;phase++){
  m[0xbc]=phase*4;m[0xf0]=phase*8;m[0x40]=112;m[0x41]=111;
  cpu.call(0xa8eb);cpu.a=104;cpu.call(0xa956);
  check(m[38]===56,'A8EB + A956 parts');
  for(let j=0;j<14;j++){
   let [y,t,a,x]=m.slice(512+4*j,516+4*j);
   check((a&3)===3&&(t>=148&&t<=151||t>=254||t>=120&&t<=127),'Desert graphics');
   poses.push(y-111+80,x-112+80,t>=254?t-64:t>=148?t-148:t,12|((a&192)>>1));
  }
 }
 return {steps,poses};
}

export function shopMasks(rom,shops){
 const c=stateCpu(rom);c.banks=[52,53,62,63];
 return shops.flatMap(({list})=>Array.from({length:8},(_,i)=>{
  const mask=[0,0,0];
  if(list[i])for(let j=0;j<22;j++){
   c.m[0x6100]=j;c.x=0;c.a=list[i];c.call(0x8009);
   if(!c.a)mask[j>>3]|=1<<(j&7);
  }
  return mask;
 }).flat());
}

export const urMaps=[114,1,2,3,4,5,6,7,8,9,147];
export function urAssets(rom){
 const {groups:g}=makeMapAssets(rom,{verify:false}),shops=[],beds=[];
 check(rom[0x810+19]===114,'Ur world gate');
 for(const map of urMaps){
  const p=g.properties[map],t=g.layout[g.selection[map][0]],k=g.collision[p[0]>>5],o=placement(rom,p[4]).data;
  for(let i=0;i<o.length-1;i+=4)if(o[i]>=224){
   const id=o[i],at=0x50010+rom.readUInt16LE(0x58210+2*id),type=rom[at];
   const list=[];
   for(let j=1;j<=8&&rom[at+j];j++)list.push(rom[at+j]);
   check(id>=227&&type>=7&&type<=10&&list.length&&list.length<8,'B220 stock');
   shops.push({map,id,type,list});
  }
  const c=stateCpu(rom),m=c.m;c.banks=[58,59,62,63];
  m.set(p,0x780);m.set(t,0x7400);c.call(0x918a);
  for(let j=0;j<1024;j++)if(k[2*t[j]+1]===240){
   const id=m[0x720+(m[0x500+m[0x7400+j]]&15)],at=0x50010+rom.readUInt16LE(0x58890+2*id);
   m.set(rom.subarray(at,at+64),0x7b00);c.banks=[60,61,62,63];c.call(0x9319);
   beds.push([map,j&31,j>>5,id,m[0x6c]]);
  }
 }
 check(shops.length===4&&beds.length===4&&beds.every(b=>b[4]===62),'Ur facilities');
 const ops=decodeEvent(rom,rom.readUInt16LE(0x58610+124)).commands;
 check(ops.map(c=>c.op.toString(16)).join()==='f8,cd,c5,d2,fc,f8,fc,fc,d3,d4,d5,e8,cc,f8,c2,fc,f1,ff','Ur sleep script');
 return {shops,beds};
}
// D3AF prepares the working palette, then D440/D410 advance it every
// fourth VBlank. Store each distinct palette, never a movie or audio trace.
export function sleepPalette(rom,map){
 const c=stateCpu(rom),m=c.m;c.banks=[58,59,62,63];
 m.set(rom.subarray(0x4010+16*map,0x4020+16*map),0x780);m[0x2d]=1;c.call(0x9091);
 const base=m.slice(0x3c0,0x3d0);
 for(let i=0;i<16;i++)m[0x3f0+i]=base[i]&31;
 const pages=[],cuts=[];
 for(const pc of [0xd440,0xd410]){
  m[0x61]=2;
  for(let i=0;;i++){
   check(i<16,'D3AF palette did not settle');c.call(pc);if(!c.y)break;
   const row=Array.from(m.subarray(0x3f0,0x400),(v,j)=>j%4?v:15);
   pages.push(cgbPalette(row));
  }
  cuts.push(pages.length);
 }
 check(m.subarray(0x3f0,0x400).every((v,i)=>v===(base[i]&31)),'D410 palette restore');
 return {cuts,bytes:Buffer.concat(pages)};
}
export function townHeader(rom){
 const {shops}=urAssets(rom);
 const rows=shops.map(({map,id,type,list})=>'{'+[map,id,type,list.length,...list]+'}');
 const table=(name,at,n)=>'static const uint8_t '+name+'[]={'+rom.subarray(16+59*8192+at-0xa000,16+59*8192+at-0xa000+n).join()+'};\n';
 const {cuts,bytes}=sleepPalette(rom,8);
 check([9,12,13].every(i=>bytes.equals(sleepPalette(rom,i).bytes)),'Shared inn palettes');
 const {poses}=kazusAssets(rom),{sand}=vehicleGraphics(rom,Buffer.alloc(1024));
 return 'static const uint8_t desert_oam[]={'+poses+'},desert_sand[]={'+sand.join()+'},shop_masks[]={'+shopMasks(rom,shops)+'};\n'+
 '#define FADE_OUT '+cuts[0]+'\n#define FADE_END '+cuts[1]+'\nstatic const uint8_t inn_palette[]={'+bytes.join()+'};\n'+
 'static const uint16_t prices[]={'+Array.from({length:256},(_,i)=>rom.readUInt16LE(0x21e10+2*i))+'};\n'+'static const uint8_t shops[][12]={'+rows+'};\n'+table('jump',0xac0c,24)+table('spin',0xac64,4)+
  table('dance_x',0xadb1,50)+table('dance_y',0xae05,50)+table('dance_dir',0xae59,50);
}
// Bind by scene and speaker. Short NES-only lines have no remake key.
export function urText(story){
 const row=(key,...ids)=>ids.map(i=>story.get(key+String(i).padStart(2,'0'))).join('\\n');
 const town=n=>[...story].find(([k])=>k.endsWith('_005_'+String(n).padStart(2,'0')+'_01')&&k.startsWith('N'))?.[1];
 const elder=(...n)=>row('E0010_00_020_a_',...n);
 return [
  [546,row('E0011_00_013_a_',1)],[547,row('E0011_00_013_a_',2)],
  [549,story.get('N022_C00_014_01_01')],[555,story.get('N022_C00_016_01_01')],
  [557,story.get('N022_C00_014_04_01')],
  [559,story.get('N022_C00_014_02_01')],[561,story.get('N022_C00_014_05_01')],
  [562,row('E0012_00_014_a_',1,2,3)],[563,story.get('N022_C00_014_03_01')],
  [761,story.get('N999_C10_013_01_01')],
  [518,'아이템을 건네려면 비 버튼을 누르렴.\\n시험 삼아 내게 포션을 써 보렴!'],[4,row('E0208_00_005_a_',2,3)],
  [519,town(9)],[521,town(7)],[522,town(10)],[523,town(2)],[524,town(1)],
  [525,'맨 오른쪽 촛대가 비밀문의 스위치라네.'],[526,town(6)],[527,town(4)],[528,town(5)],[529,town(3)],
  [530,'던의 영력으로 너희에게 생긴 일을 알아챘단다. 장로님의 말씀을 들으렴.'],
  [531,row('E0293_00_012_a_',1,2)],[532,row('E0294_00_012_a_',1,2)],
  [533,elder(1,2)],[534,elder(3,4,5).replace('(PC1), (PC2), (PC3), (PC4)','@#\\n$%')],[535,story.get('N008_C00_012_02_01')],
  [536,story.get('N103_C08_006_04_01')],[537,story.get('E0210_00_007_a_01')],
  [538,story.get('E0292_00_006_a_01')+'\\n@#\\n$%\\n제대로 맞혔지?'],[539,story.get('N102_C05_006_01_01')],
  [542,story.get('N114_C03_007_01_01')],[544,story.get('N108_C03_007_03_01')],[545,story.get('N103_C03_007_02_01')],
  [104,story.get('E0212_00_007_a_01')],[723,'앗 뜨거워!'],[750,'다시 살아났다!'],[751,'HP와 MP가 회복됐다!'],
  [227,'아, 잘 잤다!\\nHP와 MP가 회복됐다!']
 ];
}

// Replay prices and recovery with the cartridge routines against the
// pre-input snapshots. Inspect the entire state, including untouched slots.
export function auditUr(rom,q,sound){
 const shot=name=>q.storyShots.find(s=>s.label===name);
 const state=name=>Buffer.from(shot(name).state,'hex');
 const f=name=>Buffer.from(shot(name).field,'hex');
 const gil=m=>m.readUIntLE(28,3),quantity=(m,id)=>m[224+m.subarray(192,224).indexOf(id)];
 const {shops}=urAssets(rom);
 check(f('ur-gate')[24]===114&&shot('ur-villager-text-0').text===518,'Ur NPC 5');
 const prev=state('ur-villager-done'),gift=state('ur-given');
 check(quantity(prev,166)-quantity(gift,166)===1&&gift.subarray(192,224).includes(172)&&shot('ur-gift-text-0').text===4,'EB16 potion exchange');
 for(const {map,type} of shops){
  const name=['weapon','armor','item','magic'][type-7]+'-counter';
  check(f(name)[24]===map&&shot(name).screen.oam.startsWith('4708e80f4710e90f4f08ea0f4f10eb0f'),'Counter and hand '+map);
 }
 const c=stateCpu(rom),m=c.m;c.banks=[60,61,62,63];
 const expected=state('weapon-list'),item=shops.find(s=>s.map===5).list[0];
 const price=rom.readUInt16LE(0x21e10+item*2);
 m[0x7ba8]=price;m[0x7bb0]=price>>8;m[0x7bb8]=0;m[0x64]=1;c.call(0xb281);
 const bill=m[0x7b90]+256*m[0x7b98]+65536*m[0x7ba0];
 const slot=expected.subarray(192,224).indexOf(0);check(slot>=0,'Open bag slot');
 expected[192+slot]=item;expected[224+slot]=4;expected.writeUIntLE(gil(expected)-bill,28,3);
 for(const key of ['bought','confirm','cancel'])check(expected.equals(state('weapon-'+key)),'B281 purchase and sale prompt '+key);
 m.set(expected,0x6000);m[0x64]=0;m[0x8e]=slot;c.call(0xb248);
 const credit=m[0x61]+256*m[0x62]+65536*m[0x63];
 expected[224+slot]--;expected.writeUIntLE(gil(expected)+credit,28,3);
 check(expected.equals(state('weapon-sold')),'B248 confirmed sale');
 check(state('item-counter').equals(state('item-poor'))&&state('item-poor').equals(state('item-exit')),'Insufficient funds atomicity');
 c.banks=[58,59,62,63];m.set(state('ur-bed'),0x6000);c.call(0xb881);c.call(0xb862);m[0x71]=232;c.call(0xb7b0);
 check(state('ur-rested').equals(m.subarray(0x6000,0x6400))&&shot('ur-sleep-text-0').text===227,'Free bed D4 D5 E8');
 const calls=sound.requests.slice(shot('ur-bed').serial,shot('ur-rested').serial).map(t=>[t.op,t.arg].join('-'));
 check(calls.join()==='5-127,2-0,4-126','Inn fade, sleep, resume');
 check(shot('ur-heal-text-0').text===751&&shot('ur-revive-text-0').text===750,'Ur spring selectors');
 check(shot('ur-topapa-done').text===534&&shot('ur-return').world===1&&f('ur-return')[24]===255,'Elder and overworld');
 return {shops:shops.length,bill,credit,gil:gil(expected),sleep:calls,exit:shot('ur-return').frames};
}

// Use the same interpreter state at both springs. This deliberately
// separate probe never participates in the normal campaign assertions.
export function auditSprings(rom,q){
 const state=label=>Buffer.from(q.storyShots.find(s=>s.label===label).state,'hex');
 const before=state('spring-before'),c=stateCpu(rom),m=c.m;
 const poses=['shop-eligible-0','shop-eligible-1','weapon-rod'].map(label=>{
  const shot=q.storyShots.find(s=>s.label===label),o=Buffer.from(shot.screen.oam,'hex');
  check(state(label).equals(state('weapon-four')),'No status mutation during shop preview');
  return Array.from({length:4},(_,i)=>o[18+i*24]).join();
 });
 check(poses.join('/')==='192,198,236,242/208,214,220,226/208,214,220,226','D113 dagger and rod portraits');
 c.banks=[58,59,62,63];m.set(before,0x6000);
 check(before[322]===130&&before[386]===64&&!before.readUInt16LE(332),'Spring probe states');
 c.call(0xb881);c.call(0xb862);
 check(state('ur-heal-done').equals(m.subarray(0x6000,0x6400)),'Healing spring D4/D5');
 m[0x71]=63;c.call(0xb7b0);c.call(0xb5fc);
 const after=state('ur-revive-done');
 check(after.equals(m.subarray(0x6000,0x6400)),'Revival spring E8/DF');
 return {hp:after.readUInt16LE(332),status:after[322],stone:after[386],poses};
}

export function auditKazus(rom,q,sound,log){
 const shot=label=>q.storyShots.find(s=>s.label===label);
 const state=l=>Buffer.from(shot(l).state,'hex'),field=l=>Buffer.from(shot(l).field,'hex');
 const pos=l=>[0,1].map(i=>(shot(l).origin[i]+field(l)[i]+7)&255).join();
 const calls=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(r=>r.op+'-'+r.arg).join();
 check(pos('desert-locked')==='90,59'&&field('desert-locked')[24]===255&&!(state('desert-locked')[42]&1),'Desert before Cid');
 check(field('kazus-entry')[24]===10&&shot('curse-text-0').text===546&&shot('curse-done').text===547,'Kazus traveler 118');
 const first=state('kazus-inn'),changed=state('cid-done');
 check(field('kazus-inn')[24]===12&&(first[133]&16)&&!(first[39]&128)&&!(first[42]&1),'Ghost Cid before the conversation');
 first[42]|=1;
 check(shot('cid-done').text===562&&changed.equals(first)&&changed.equals(state('cid-repeat-done')),'191 only sets switch 50');
 check(calls('kazus-inn','cid-repeat-done')==='2-23,4-126,2-23,4-126','Cid cue and resume');
 check(field('kazus-spring')[24]===11&&shot('well-done').text===750,'Kazus revival spring');
 check(pos('kazus-return')==='93,59'&&field('kazus-deck')[24]===95&&field('kazus-helm')[24]===95,'FB 01 deck');
 const helm=state('kazus-helm');
 helm[0]=1;helm[3]=0;helm[39]|=128;
 check(helm.equals(state('flying'))&&field('flying')[79]===5&&pos('flying')==='90,59','A8D6 and switch 3F');
 check(pos('flown')==='89,58'&&field('landed')[79]===0&&state('landed').subarray(0,4).join()==='1,89,58,0'&&field('reboarded')[79]===5,'Flight and landing');
 check(calls('kazus-helm','flying')==='7-20,2-30,8-127,7-61,2-10,7-37'&&calls('flown','reboarded')==='7-36,2-30,8-127,7-45,2-10,7-37','Helm, engine, landing and restart audio');
 const {poses}=kazusAssets(rom),pages=[];
 for(const [,n,at,row] of log.matchAll(/cid-dma:(\d+):(\d+):([\d,]+)/g)){
  pages.length=+n;pages.splice(+at-1,row.split(',').length,...row.split(',').map(Number));
 }
 // Derive the initial clock's low two bits from the number of advances.
 // F0 high phase is independent of BC. Compare each full 160-byte DMA.
 const n=pages.length;
 check(n>=61&&n<=64&&[0,4,8,12].some(phase=>Array.from({length:n},(_,i)=>{
  const clock=64-n+i,offset=i&4?56:0,rotor=(clock+phase)&8?96:40;
  const o=Buffer.alloc(160);o.set(poses.slice(offset,offset+40));o.set(poses.slice(rotor,rotor+16),40);
  for(let j=40;j<56;j+=4)o[j]-=clock>>2;
  return o.reduce((h,v)=>(h*33+v)>>>0,0)===pages[i];
 }).every(Boolean)),'A8A9 sand, rotor and ascent DMA');
 const vram=Buffer.from(shot('flying').screen.vram,'hex');
 const {sand,vehicles}=vehicleGraphics(rom,helm);
 check(vram.subarray(8192,8256).equals(sand)&&vram.subarray(0x2200,0x2c00).equals(vehicles),'BDE0 resident patterns');
 return {ascent:n,vehicle:field('reboarded')[79],landing:pos('landed')};
}

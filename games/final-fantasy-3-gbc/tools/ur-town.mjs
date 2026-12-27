import {cgbPalette} from './field-source.mjs';
import {check} from './source.mjs';
import {stateCpu} from './state-source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {placement} from './object-assets.mjs';
import {decodeEvent} from './registry-core.mjs';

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
 check(bytes.equals(sleepPalette(rom,9).bytes),'Shared Ur beds');
 return '#define FADE_OUT '+cuts[0]+'\n#define FADE_END '+cuts[1]+'\nstatic const uint8_t inn_palette[]={'+bytes.join()+'};\n'+
 'static const uint16_t prices[]={'+Array.from({length:256},(_,i)=>rom.readUInt16LE(0x21e10+2*i))+'};\n'+'static const uint8_t shops[][12]={'+rows+'};\n'+table('jump',0xac0c,24)+table('spin',0xac64,4)+
  table('dance_x',0xadb1,50)+table('dance_y',0xae05,50)+table('dance_dir',0xae59,50);
}
// Bind by scene and speaker. Short NES-only lines have no remake key.
export function urText(story){
 const row=(key,...ids)=>ids.map(i=>story.get(key+String(i).padStart(2,'0'))).join('\\n');
 const town=n=>[...story].find(([k])=>k.endsWith('_005_'+String(n).padStart(2,'0')+'_01')&&k.startsWith('N'))?.[1];
 const elder=(...n)=>row('E0010_00_020_a_',...n);
 return [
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

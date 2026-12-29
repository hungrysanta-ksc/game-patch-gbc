import fs from 'node:fs/promises';
import {parseTsv,glyphFor,fontMap} from './korean-text.mjs';
import {treasureText} from './treasure-source.mjs';
import {check} from './source.mjs';
import {offset} from './render-budget-source.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
import {nativePartyTiles} from './battle-party-oam-source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {formationRecords} from './battle-resource-contracts.mjs';

// 35/BB94..BC26. Collapse immutable indirections only. The counts, rolls,
// division, bag and growth still belong to the live post-battle consumer.
export function rewardTables(rom){
 const bytes=(b,a,n)=>rom.subarray(offset(b,a),offset(b,a)+n);
 const xp=bytes(0x10,0x9c80,256),rows=[];
 for(let i=0;i<256;i++){
  const index=bytes(0x30,0x800f+i*16,1);
  rows.push(Buffer.concat([bytes(0x10,0x9d80+xp[i]*2,2),bytes(0x30,0x9c58+i*2,2),bytes(0x39,0xb2ae+i,1),index]));
 }
 return {victory_rows:Buffer.concat(rows),victory_items:bytes(0x10,0x9b80,256),
  victory_levels:bytes(0x39,0xa0b0,98*3),victory_growth:bytes(0x39,0xa1d6,22*196)};
}
export function victoryDropIds(rom,formations){
 const {victory_rows:r,victory_items:t}=rewardTables(rom),all=formationRecords(rom),ids=new Set();
 for(const f of formations)for(const m of all[f].monsters){
  const p=r[m*6+5];if(m===255||p<32)continue;
  for(const id of t.subarray((p&31)*8,(p&31)*8+8))if(id)ids.add(id);
 }
 return [...ids];
}
export function victoryHeader(rom){
 const {m}=initializedBattle(rom,{formation:3,back:false,rows:[0,0,0,0],terrain:0}),poses=[];
 // 2F/A96E asks the original job loader for six additional OBJ tiles.
 for(let job=0;job<22;job++){
  m.c.m[0x7d8b]=job;m.c.x=0;m.call(0xa96e);
  poses.push(nativePartyTiles(m.ppu.bytes.subarray(0x1390,0x13f0)));
 }
 return Object.entries({...rewardTables(rom),victory_pose:Buffer.concat(poses)})
  .map(([name,bytes])=>'static const uint8_t '+name+'[]={'+[...bytes]+'};').join('\n')+'\n';
}

// Execute the original arithmetic and inventory routines, including the
// original mixed-width comparisons. Only graphics and script calls are traps.
export function victoryReference(rom,{state,records,ids,counts,uses,rng}){
 const c=battleCpu(rom,0x1a),m=c.m,step=c.step.bind(c),messages=[];
 check(state.length===1024&&records.length>=256&&uses.length===16&&rng.length===259,'Victory inputs');
 m.set(state,0x6000);for(let i=0;i<32;i++){m[0x60c0+2*i]=state[192+i];m[0x60c1+2*i]=state[224+i];}
 m.set([0,0x61,0,0x62,0x75,0x75],0x57);m.set(records.subarray(0,256),0x7575);
 m.set(ids,0x7d6b);m.set(counts,0x7dd3);m.set(uses,0x78f0);
 m.set(rng.subarray(0,256),0x7be3);m.set(rng.subarray(256),0x15);
 c.step=function(){
  if(this.pc===0xfa0e||this.pc===0x8ff7){
   if(this.pc===0x8ff7)messages.push([m[0x78da],m[0x78d5]===4?m[0x78d6]:255,m[0x78d5]===4?0:m[0x78e4]+(m[0x78da]===41?0:m[0x78e5]*256)]);
   this.pc=(this.pop()|this.pop()<<8)+1;return;
  }
  step();
 };
 c.call(0xbb49);
 const result=Buffer.from(m.subarray(0x6000,0x6400));
 for(let i=0;i<32;i++){result[192+i]=m[0x60c0+2*i];result[224+i]=m[0x60c1+2*i];}
 return {state:result,messages,counter:Buffer.from(m.subarray(0x15,0x18))};
}
// The GBC field window has 18 cells. Respect authored line breaks and
// wrap before a word so punctuation cannot fall onto an otherwise empty page.
export function eventLines(text){
 return text.replaceAll('<P>','').replaceAll('\\n','\n').split('\n').flatMap(line=>{
  const rows=[];
  while(line.length>18){
   let cut=line.lastIndexOf(' ',18);
   if(cut<=0)cut=/^[!?.…,。]/.test(line.slice(18))?17:18;
   rows.push(line.slice(0,cut));line=line.slice(cut).trimStart();
  }
  return [...rows,line];
 }).join('\n');
}
import {urText} from './ur-town.mjs';
export async function eventTextHeader(config,world=false,rom,paired=false){
 const read=async category=>parseTsv(await fs.readFile(config.translationDir+'/'+category+'_ko.txt','utf8'));
 const story=await read('story_mes'),system=await read('system'),font=fontMap(await fs.readFile(config.font));
 const line=i=>story.get('E0060_01_205_a_'+String(i).padStart(2,'0'));
 const lines=(prefix,n)=>Array.from({length:n},(_,j)=>story.get(prefix+String(j+1).padStart(2,'0'))).join('\\n');
 const forest=(...ids)=>ids.map(i=>story.get('E0061_00_091_a_'+i)).join('\\n');
 const rows=[[744,lines('E0060_00_205_a_',4)],[969,lines('E0259_00_320_a_',2)],[144,system.get('MSG_SYSTEM_274')],[169,[1,2,3,4,5].map(line).join('\\n')],
  [170,line(6)+'\\n'+line(7)],[171,line(8)],[172,line(9)+'\\n'+line(10)],[162,forest(11,12,13,14,15)],[163,forest(16,17)],[232,story.get('E0259_00_320_a_03')]];
 // The third local slot covers a failed battery readback on GBC.
 if(world){
  // 2C events 0D/0A use direct F1 IDs. For event 70 the first
  // two F0 operands index NPC 01's local dialogue bytes 01 and 66.
  // $0266 spells HP and MP with the three resident NES letter tiles.
  font.set('H',0x77);font.set('M',0x78);font.set('P',0x79);
  rows.push([174,lines('E0002_00_153_a_',4)],[211,lines('E0005_00_154_a_',4)],
   [513,story.get('E0006_00_154_a_01')],
   [614,[2,3].map(i=>story.get('E0006_00_154_a_0'+i)).join('\\n')]);
  // 2C/A842 and the Fire crystal use F1. NPC 180's repeat branch
  // instead uses F0 with dialogue 49 on the 18/8400 page, not 8600.
  // Only the two title lines belong to 001F before the NES fanfare.
  rows.push([27,lines('E0052_00_192_a_',3)],[31,lines('E0053_00_192_a_',2)],[0x249,lines('E0309_00_192_a_',2)]);
  const wind=(...ids)=>ids.map(i=>story.get('E0008_00_155_a_'+String(i).padStart(2,'0'))).join('\\n');
  rows.push([220,story.get('s0012_999_a_02')],[9,lines('E0007_00_155_a_',2)],[29,wind(1,2,3,4,5,6,7)],[30,wind(11,12)]);
  // 2C/8408, object 04 -> event 01 -> F0 00, surface text $0306.
  rows.push([774,lines('E0090_00_305_a_',2)]);
  // F0/C8 at the reflecting wall, F1/EB when switch 0B is clear.
  rows.push([0x3c8,lines('E0258_00_306_a_',2)],[235,story.get('E0258_00_306_a_03')]);
  const mirror=(id,scene,first,last)=>{
   const prefix='E0091_'+scene+'_a_',parts=[];
   for(let n=first;n<=last;n++)parts.push(story.get(prefix+String(n).padStart(2,'0')));
   check(parts.every(Boolean),'Mirror dialogue '+id);
   rows.push([id,parts.join('\\n').replace(/\(PC([1-4])\)/g,(_,i)=>['루네스','아르크','레피아','잉구스'][i-1])]);
  };
  mirror(68,'00_313',1,2);mirror(69,'00_313',3,3);mirror(70,'00_313',4,9);
  mirror(71,'01_035',1,2);mirror(72,'02_043',1,2);
  mirror(73,'03_313',1,1);mirror(74,'03_313',2,7);
  mirror(75,'04_108',1,2);mirror(76,'05_097',1,2);mirror(149,'05_097',3,5);
  mirror(77,'06_313',1,3);mirror(78,'06_313',4,4);
  const crystal=(...ids)=>ids.map(i=>story.get('E0319_00_300_a_0'+i)).join('\\n');
  // The NES title award closes 0043 before the fanfare. 004F ends
  // with the tower request. The remake's extra class list has no caller.
  rows.push([66,lines('E0089_00_300_a_',2)],[67,crystal(1,2,3,4)],[79,crystal(5,6)],[775,lines('E0320_00_300_a_',2)]);
 }
 if(world)rows.push([0x3b9,story.get('E0083_00_143_a_03')],[0x2d2,story.get('E0083_00_143_a_03')],[0x14c,system.get('MSG_SYSTEM_408')],[0x14d,system.get('MSG_SYSTEM_402')],[0x14e,system.get('MSG_SYSTEM_405')]);
 if(paired){
  rows.push(...urText(story));
  // EAEC / 92EE use direct F1 slots during the awakening. F0 in
  // event A1 uses the newly visible object 135's $AF / $B0 pair.
  const parts=(prefix,...ids)=>ids.map(i=>story.get(prefix+String(i).padStart(2,'0'))).join('\\n');
  // Falgabard's $93 dialogue suffixes skip $C0. Event A4 uses
  // direct F1 $7F after battle and F0 01 ($C1) on later visits.
  const blade='E0244_00_150_a_';
  rows.push([954,story.get('N030_C00_144_01_01')],[955,story.get('N030_C00_144_02_01')],
   [956,story.get('N030_C00_144_03_01')],[957,story.get('N030_C00_144_04_01')],
   [958,story.get('N104_C04_144_07_01')],[959,parts(blade,1)],[127,parts(blade,2,3)],
   [961,story.get('N008_C03_150_01_01')],[962,story.get('N030_C00_144_06_01')],[963,story.get('N103_C00_144_05_01')],
   [831,story.get('N030_C01_280_01_01')],[832,parts('E0285_00_280_a_',1,2,3,4,5)],
   [964,parts('E0084_00_291_a_',1,2,3)],[126,parts('E0084_01_291_a_',1,2)]);
  const wake='E0081_00_142_a_',join='E0318_00_142_a_',fang='E0315_00_142_a_';
  const ruins='E0082_00_253_a_',ship='E0083_01_143_a_';
  rows.push([836,parts(wake,1)],[175,parts(wake,2)],[176,parts(wake,3,4).replaceAll('~','ー')],[177,parts(wake,5,6,7).replaceAll('~','ー')],[178,parts(wake,8)],
   [938,story.get('N026_C00_142_01_02')],[939,story.get('N026_C00_142_01_01')],
   [943,lines(join,9).replaceAll('~','ー')],[944,lines(fang,5)],
   [947,story.get('N999_C10_253_a_01')],[65,parts(ruins,1,2)],[148,parts(ruins,3)],
   [948,lines('E0083_00_143_a_',2)],[114,parts(ship,1,2,3)],[115,parts(ship,4)],
   [116,parts(ship,5)],[117,parts(ship,6)],[112,parts(ship,7,8)],
   [118,parts(ship,9,10,11,12)],[113,parts(ship,13,14)]);
  for(let i=0;i<5;i++)rows.push([221+i,story.get('E103'+(5+i)+'_00_999_a_01')]);
  for(let i=1;i<=3;i++)rows.push([823+i,story.get('P013_C00_253_0'+i+'_01')],
   [i===3?830:826+i,story.get('P013_C00_255_0'+i+'_01')]);

  // 2C/AB8E and ABC8 use direct F1 IDs, while 107 uses the
  // high-page F0 table (909, shared with Saronia).
  const odin='E0282_00_113_a_',lute='E0080_00_252_a_';
  rows.push([62,lines(odin,2)],[145,[3,4].map(i=>story.get(odin+'0'+i)).join('\\n')],
   [64,story.get(lute+'01')],[147,story.get(lute+'02')]);
 }
 const messages=[];
 for(const [id,text] of rows){
  check(text&&!text.includes('undefined'),'Event text '+id);
  const tokens=[];
  for(const ch of eventLines(text)){
   if((id===538||id===534)&&'@#$%'.includes(ch)){tokens.push(16+'@#$%'.indexOf(ch),id===534?2:1);continue;}
   tokens.push(ch==='\n'?1:0x8000+glyphFor(ch,font));
  }
  messages.push([id,[...tokens,0]]);
 }
 if(paired){
  // E494 can target the crystal itself before Goldor. Actor 40 uses
  // F0 00 with $34 on the surface page. EE9A reads a terminator at
  // once, unlike actor 39's event 0 which never calls the window.
  const crystal=0x50010+rom.readUInt16LE(0x58410+2*40);
  const id=768+rom[crystal+2],end=rom[0x30010+rom.readUInt16LE(0x30010+2*id)];
  check(rom[crystal]===255&&rom[crystal+1]===1&&id===820&&end===0,'Goldor crystal dialogue');
  messages.push([id,[end]]);
 }
 if(world)for(const [id,words] of await treasureText(rom,config,story,system,font))messages.push([id,[...words,0]]);
 const {pages:[bytes,tail,final],index,book}=packEventText(messages,paired);
 const split=bytes.length,last=split+tail.length;
 return (paired?'#if defined(FF3_RETURN_FINAL)\nconst uint8_t event_return_final[]={'+(final.length?final:'0')+'};\n#elif defined(FF3_RETURN_BYTES)\nconst uint8_t event_return_tail[]={'+(tail.length?tail:'0')+'};\n#else\nextern const uint8_t event_return_tail[],event_return_final[];\n#define EVENT_FINAL '+last+'u\n#define EVENT_SPLIT '+split+'u\nstatic const uint16_t event_book[]={'+book+'};\n':'')+
  'static const uint8_t event_return_text[]={'+bytes+'};\nstatic const uint16_t event_return_index[][3]={'+index.map(row=>'{'+row+'}')+'};\n'+(paired?'#endif\n':'');
}

// EE9A resolves a source ID, then consumes a byte stream. Use frequent
// whole words for Korean, retaining even the operands of inline controls.
// Keep offsets in encoded bytes so page rewinds never need decoder state.
export function packEventText(messages,paired=true){
 // 14 shares the local page with the reader and its six-byte index
 // entries. The return trip adds sixteen entries here, so move 512
 // bytes of dialogue capacity to 30. Leave 64 bytes on 32.
 // Messages are indivisible even when a page ends mid-book.
 const freq=new Map(),pages=[[],[],[]],limits=[paired?6016:6528,16320,16384],index=[];
 for(const [,words] of messages)for(const v of words){
  check(Number.isInteger(v)&&v>=0&&v<=65535,'Event word '+v);
  freq.set(v,(freq.get(v)||0)+1);
 }
 const book=[...freq.keys()].sort((a,b)=>freq.get(b)-freq.get(a)||a-b).slice(0,240);
 const code=new Map(book.map((v,i)=>[v,i])),seen=new Map();
 let page=0,offset=0;
 for(const [id,words] of messages){
  const row=[];
  for(const v of words){
   if(!paired)row.push(v&255,v>>8);
   else if(code.has(v))row.push(code.get(v));
   else{
    const n=v>=0x8000?v-0x8000+1024:v;
    if(n>=3840||(v>=1024&&v<0x8000))row.push(255,v&255,v>>8);
    else row.push(240+(n>>8),n&255);
   }
  }
  const key=row.join();
  if(!seen.has(key)){
   if(paired)while(page<3&&pages[page].length+row.length>limits[page])page++;
   check(page<3,'Event text capacity at '+id);
   seen.set(key,offset);pages[page].push(...row);offset+=row.length;
  }
  index.push([id,seen.get(key),row.length]);
 }
 index.sort((a,b)=>a[0]-b[0]);
 check(index.every(([id],i)=>!i||id!==index[i-1][0]),'Duplicate event ID');
 return {pages,book,index};
}

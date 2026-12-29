import fs from 'node:fs/promises';
import {extractText} from './text-source.mjs';
import {check,hash} from './source.mjs';
import {cgbPalette} from './field-source.mjs';
import {convertTiles} from './map-assets.mjs';
import {fontMap,glyphFor,parseTsv} from './korean-text.mjs';
import {stateCpu} from './state-source.mjs';

// DD06 -> DFD6, DFF8, E092 and E1B0. Keep individual tiles in their
// original order. The field can page in any job, not just the boot party.
export function menuArt(rom){
 const at=(b,p)=>16+b*8192+(p&8191);
 const bytes=(b,p,n)=>rom.subarray(at(b,p),at(b,p)+n);
 const graphics=p=>convertTiles(bytes(40+(p>=0xa000),p,96));
 const poses=[],jumps=[];
 for(let i=0;i<22;i++){
  const p=rom.readUInt16LE(at(63,0xe0c7+2*i));
  check(p>=0x8000&&p+480<=0xbae0,'E092 menu pose pointer');
  poses.push(graphics(p),graphics(p+128));
  jumps.push(graphics(p+0x180)); // E0AE..E0B4, third six-tile block
 }
 // 3C/8136 uses a separate six-tile block for death, frog and mini.
 poses.push(...[0xbae0,0xbb40,0xbba0].map(graphics));
 const characters=Buffer.concat([...poses,...jumps]),hand=convertTiles(bytes(13,0xb440,64));
 const palettes=cgbPalette(bytes(63,0xe1c8,20)),jobColors=bytes(60,0x82d8,25);
 const start=0x30010+rom.readUInt16LE(0x30010+2*0x14a),list=rom.subarray(start,start+187);
 for(let i=0;i<22;i++){
  const p=i*8+(i>>1);
  check(list.subarray(p,p+8).equals(Buffer.from([21,i&1?15:1,30,i,16,72+i,31,i])),'014A choice, job, proficiency and cost '+i);
  if(i&1)check(list[p+8]===(i===21?0:1),'014A line ending');
 }
 // Check each six-part pose and palette against the original OAM writer.
 const c=stateCpu(rom);
 for(let actor=0;actor<4;actor++)for(let job=0;job<22;job++)for(const status of [0,1,8,32,64,128])for(const phase of [0,16]){
  c.m[0xf0]=phase;
  const a=actor*64;c.m[0x6100+a]=job;c.m[0x6102+a]=status;c.m[0x7f]=a;c.m[0x26]=0;c.call(0x9698);
  const base=status===128?72:status===32?78:status===8?84:actor*18+(status===64?6:status===1&&!phase?12:0);
  const color=status&192?3:status===32?2:jobColors[job||actor&&21+actor];
  for(let i=0;i<6;i++)check(c.m.subarray(512+i*4,516+i*4).every((v,k)=>v===[16+(i>>1)*8,base+i,color,176+(i&1)*8][k]),'9698 character OAM '+[actor,job,status,i]);
 }
 const units=convertTiles(bytes(13,0xb5c0,32));
 for(let i=0;i<32;i+=2)units[i]|=255^units[i+1];
 const towns=bytes(58,0x8190,16);
 check(towns.every((v,i)=>v===(i===12?8:0)),'8AD2 town dot');
 const chart=Buffer.concat([bytes(58,0x8080,192),convertTiles(bytes(58,0x81a0,16)),
  bytes(58,0x8040,16),cgbPalette(bytes(58,0x8050,4)),cgbPalette(bytes(58,0x8060,4)),
  ...Array.from({length:8},(_,i)=>cgbPalette(Buffer.from([15,i&1?15:55,[0,16,32,15][i>>1],34]))),
  convertTiles(Buffer.concat([0,14,15,19,20].map(i=>bytes(58,0x8180+i*16,16)))),
  cgbPalette(Buffer.from([bytes(58,0x8050,1)[0],...bytes(58,0x8059,3)]))]);
 return {characters,hand,palettes,jobColors,units,chart};
}
export async function worldNames(header,text){
 const font=fontMap(await fs.readFile(text.font));
 const names=['루네스','아르크','레피아','잉구스'].flatMap(s=>[...[...s].map(c=>glyphFor(c,font)),255,255,255]);
 const re=/dialogue_names\[\]=\{[0-9,]+\}/;
 check(re.test(header),'Expected generated field name slots');
 return header.replace(re,'dialogue_names[]={'+names+'}');
}
// 3F/F30B uses $01E2 + job. The companion translation moves Karateka
// after Bard and swaps the highest white and black magic jobs. Bind the
// two reviewed orders once without renumbering save data or equipment.
export function jobLabelKey(i){
 const index=i>=13&&i<=18?[16,13,14,15,18,17][i-13]:i;
 return 'MSG_JOB_NAME_'+String(index+1).padStart(2,'0');
}
export async function verifyJobNames(rom,dir){
 const entries=extractText(rom,{verify:false}).entries.slice(0x1e2,0x1f8);
 check(hash(Buffer.concat(entries.map(e=>e.raw)))==='e76f63e31cb4607c68552fb6d1b2155a4f3301e49fcde19ddca45dad6e6f90af','F30B name order');
 const ja=parseTsv(await fs.readFile(dir+'/system_ja.txt','utf8'));
 const names=Array.from({length:22},(_,i)=>ja.get('MSG_JOB_NAME_'+String(i+1).padStart(2,'0')));
 check(hash(Buffer.from(names.join('\n')))==='de0c5e8533ec3cc72c992bfe82207f38b35d6735d9e17747a229487112683129','Translation job order');
}
// E05A/E06E load two independent CHR pages. The 80D9 consumer
// replaces only the four upper-left tiles every eight frames. Place
// those four first so a single 64-byte VBlank transfer animates them.
export function storageArt(rom){
 const c=stateCpu(rom),m=c.m,frames=[];
 for(const clock of [0,8]){
  m[0x40]=16;m[0x41]=8;m[0x26]=0;m[0xf0]=clock;c.call(0x80d9);
  const tiles=[];
  for(let i=0;i<16;i++){
   const [y,t,p,x]=m.subarray(512+4*i,516+4*i);
   check(x===16+8*(i&3)&&y===8+(i>>2)*8&&p===3&&t>=176&&t<208,'80D9 storage sprite');
   const at=16+(t<192?10*8192+0xa00:13*8192+0xe00)+(t&15)*16;
   tiles.push(convertTiles(rom.subarray(at,at+16)));
  }
  frames.push(Buffer.concat([0,1,4,5,2,3,6,7,8,9,10,11,12,13,14,15].map(i=>tiles[i])));
 }
 check(frames[0].subarray(64).equals(frames[1].subarray(64)),'80D9 shared twelve tiles');
 const colors=Buffer.from(rom.subarray(0x7e1d8,0x7e1dc));
 colors[1]=15;colors[2]=39; // B383 changes OBJ palette 3
 return {storageTiles:Buffer.concat([frames[0],frames[1].subarray(0,64)]),storageColors:cgbPalette(colors)};
}
export async function fieldMenuHeader(rom,text){
 await verifyJobNames(rom,text.translationDir);
 const art={...menuArt(rom),...storageArt(rom)},map=fontMap(await fs.readFile(text.font));
 const table=new Map((await fs.readFile(text.translationDir+'/system_ko.txt','utf8')).replace(/^\uFEFF/,'').split(/\r?\n/).map(l=>l.split('\t')));
 const jobs=Array.from({length:22},(_,i)=>table.get(jobLabelKey(i)).replaceAll(' ',''));
 check(jobs.every(s=>s.length<=4),'Menu job name width');
 const gear=JSON.parse(await fs.readFile(text.itemNames,'utf8')).entries;
 check(gear.length===256&&gear.every((e,i)=>e.id===i&&e.reviewed),'Reviewed equipment');
 const labels=[...jobs,'아이템','마법','장비','상태','대열','직업','저장','장비해제','직업을 변경할까요?','예','아니오','장비를 모두 벗어야','직업을 바꿀 수 있습니다','캐퍼시티가 부족합니다!','레벨이 부족합니다!','장비를 벗었습니다','소지품이 가득 찼습니다','오른손','머리','왼손','몸','팔'];
 const prompts=['장비할 수 없습니다','사용할 수 없습니다','크기를 바꿀 수 없습니다',
  '누구의 체력을 회복할까요?','누구의 체력을 회복할까요?','누구를 회복할까요?','누구를 살릴까요?',
  '누구의 석화를 풀까요?','누구의 개구리를 풀까요?','누구의 침묵을 풀까요?',
  '누구의 크기를 바꿀까요?','누구의 암흑을 풀까요?','누구의 독을 풀까요?',
  '사망','석화','개구리','침묵','소인','암흑','독',
  '사용','교환','누구에게 줄까요?','이미 배운 마법입니다',
  '더 배울 수 없습니다','누구와 교환할까요?','누구에게 쓸까요?',
  '밖으로 나갈까요?','몇 층 돌아갈까요?','탈출할 수 없습니다','마법을 쓸 수 없습니다','주문서로 돌렸습니다'];
 const strings=[...labels,...gear.map(e=>e.ko.replaceAll(' ','')),...prompts];
 check(strings.slice(244,300).every(s=>s.length<=4),'Spell column width');
 check(strings.slice(44,300).every(s=>s.length<=10),'Selected inventory name overlaps page number');
 check(strings.slice(44).every(s=>s.length<=15),'Field item label width');
 // The left column holds weapons. The right column holds armour, with
 // the final tile reserved for the frame. Names must fit without clipping.
 check(strings.slice(labels.length,labels.length+152).every((s,id)=>s.length<=(id<0x62?8:7)),'Equipment label width');
 // The full job list is drawn before the modal. Both sets of glyphs
 // remain resident even where the modal covers the underlying text.
 // 9 frame/blank + 3 name + 4 CP/unit + 2 button tiles + 2 per
 // job for skill and cost. Cost <= 4*(15+15), thus two colon pairs.
 for(const message of [[30,31,32],[33,34],[35],[36]]){
  const unique=new Set([...jobs,...message.map(i=>labels[i])].join(''));
  check(9+3+4+2+2*jobs.length+2+unique.size<=127,'Job window exceeds VRAM tile cache');
 }
 const shop=['무기점','방어구점','도구점','마법점','사기','팔기','나가기','개','전부','길','어서 오세요!','무엇을 사실 건가요?','고맙습니다!','무엇을 파실 건가요?','길에 파시겠어요?','더 들 수 없습니다','돈이 부족합니다','몇 개를 파실 건가요?'];
 const shopBase=strings.length;check(shopBase===332,'Field shop word base');
 strings.push(...shop,'여관','길입니다.','묵고 가시겠어요?','편히 쉬세요.');
 // B383: option labels followed by $0151..$0158. The last five
 // short acknowledgements have no equivalent in the remake text.
 check(strings.length===354,'Storage label base');
 const storage=[428,429,430,431,432].map(i=>table.get('MSG_SYSTEM_'+i));
 storage.push('잘 먹겠습니다! 냠냠…','같은 건 더 못 먹어','소지품이 가득 찼어','나머진 맡아 둘게','잠깐, 지금 꺼낼게…');
 check(storage.every(s=>s&&s.length<=14),'Storage message width');
 strings.push(...storage);
 const words=[],index=strings.map(s=>{const at=words.length;words.push(...[...s].map(c=>glyphFor(c,map)),0);return at;});
 words.push(...Array(16).fill(0)); // bounded label copy for the last entry
 const array=(k,b,t='uint8_t')=>'const '+t+' field_menu_'+k+'[]={'+[...b]+'};\n';
 return '#define FIELD_SHOP_BASE '+shopBase+'\n'+Object.entries(art).map(([k,b])=>array(k,b)).join('')+array('index',index,'uint16_t')+array('words',words,'uint16_t');
}

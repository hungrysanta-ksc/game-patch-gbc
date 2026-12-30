import {dogaText} from './doga-text.mjs';
import {saroniaText} from './saronia-text.mjs';
import {itemUseTables} from './battle-item-use-source.mjs';
import {animationAssets} from './battle-animation-source.mjs';
import {cgbPalette} from './field-source.mjs';
import {check} from './source.mjs';
import {stateCpu,segment} from './state-source.mjs';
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

// D113 looks up equipment compatibility by item ID, not by shop.
// B492 also calls it for arbitrary items returned from storage. Keep
// one three-byte mask per distinct result and a one-byte index by ID.
export function itemMasks(rom){
 const c=stateCpu(rom);c.banks=[52,53,62,63];
 const masks=[],index=[];
 for(let id=0;id<256;id++){
  const row=[0,0,0];
  if(id)for(let j=0;j<22;j++){
   c.m[0x6100]=j;c.x=0;c.a=id;c.call(0x8009);
   if(!c.a)row[j>>3]|=1<<(j&7);
  }
  let k=masks.findIndex(r=>r.every((v,i)=>v===row[i]));
  if(k<0)k=masks.push(row)-1;
  index.push(k);
 }
 return {masks,index};
}

export function shopMasks(rom,shops){
 const {masks,index}=itemMasks(rom);
 return shops.flatMap(({list})=>Array.from({length:8},(_,i)=>masks[index[list[i]||0]]).flat());
}

export const urMaps=[114,1,2,3,4,5,6,7,8,9,147];
export const miniMaps=[185,43,44,45,46,47,50,122,123,164,179,183,51,52,53,54,160,161,162,163,96,97,98,99,100,184,...Array.from({length:12},(_,i)=>55+i),67,68,...Array.from({length:11},(_,i)=>124+i),85,86,87,88,89,90,91,116,117,118,119,...Array.from({length:12},(_,i)=>135+i),173];
export const tozusFacilities=[46,47,50];
export const argusMaps=[78,79,80,81,82,83,84,171,172];
export const canaanMaps=[31,32,33,35,36,38,39,41,42,92,94,193];
export const ancientShops=[61,62,63,65,66];
export const dusterShops=[270,271,272],replitoShops=[276,277];
// Merchant records are keyed by a single byte. The upper 36 rooms are
// reserved for surface villages so room 16 cannot wrap back to room 0.
export const saroniaShops=[291,298,299,301,302,303,464,465];
export const ruinShops=[256+9,256+11,256+12];
export const dogaShops=[256+58];
export const falgabardShops=[309,310,311,312];
export const eurekaShops=[256+241];
const surfaceRoom=224;
// Compact sparse surface interiors into the remaining range 246..255.
// Mirror the transform in ff3_merchant before matching a merchant.
export function surfaceShopKey(room){
 // The Invincible carries the same four B220 lists across both worlds.
 if(room===180)return room;
 if(room<=21)return surfaceRoom+room;
 // The original 224..255 aliases are occupied. Extend down five
 // unused keys, leaving all existing merchant addresses unchanged.
 if(room===241)return surfaceRoom-5;
 if(room>=53&&room<=56)return room-53+surfaceRoom-4;
 if(room===58)return surfaceRoom+31;
 if(room===35)return surfaceRoom+22;
 if(room>=42&&room<=47)return surfaceRoom+room-19;
 if(room===208||room===209)return surfaceRoom+room-179;
 throw Error('Unknown shop room '+room);
}
export function urAssets(rom,maps=urMaps){
 const {groups:g}=makeMapAssets(rom,{verify:false}),shops=[],beds=[];
 check(rom[0x810+19]===114,'Ur world gate');
 for(const map of maps){
  const p=g.properties[map],t=g.layout[g.selection[map][0]],k=g.collision[p[0]>>5],o=placement(rom,p[4]).data;
  for(let i=0;i<o.length-1;i+=4)if(o[i]>=227&&o[i]<252){
   // E9E8 sends FC..FF to storage. Their pointers are not B220 lists.
   const id=o[i],at=0x50010+rom.readUInt16LE((map>=256?0x58410:0x58210)+2*id),type=rom[at];
   const list=[];
   for(let j=1;j<=8&&rom[at+j];j++)list.push(rom[at+j]);
   check(id>=227&&type>=7&&type<=10&&list.length&&list.length<=8,'B220 stock');
   const key=map>=256?surfaceShopKey(map-256):map;
   check(map>=256?key<=255:key<surfaceRoom-5,'Merchant room '+map);
   shops.push({map:key,id,type,list});
  }
  const c=stateCpu(rom),m=c.m;c.banks=[58,59,62,63];
  m[120]=map>=256?3:0;m.set(p,0x780);m.set(t,0x7400);c.call(0x918a);
  for(let j=0;j<1024;j++)if(k[2*t[j]+1]===240){
   const id=m[0x720+(m[0x500+m[0x7400+j]]&15)],at=0x50010+rom.readUInt16LE(0x58890+2*id);
   // The shared 58/59 plan has a mini gate, never an inn bed.
   if((map===314&&id===50)||((map&255)===180&&id===61))continue;
   m.set(rom.subarray(at,at+64),0x7b00);c.banks=[60,61,62,63];c.call(0x9319);
   beds.push([map,j&31,j>>5,id,m[0x6c]]);
  }
 }
 const cabin=maps.length===1&&(maps[0]&255)===180,city=maps.includes(291),manor=maps.includes(314),eureka=maps.includes(497),expected=eureka?3:manor?2:city?8:maps.includes(66)?5:maps.some(m=>m===54||m===277)?2:
  maps.some(m=>m===46||m===87||m===261||m===272||m===267)?3:4;
 check(shops.length===expected&&beds.length===(cabin?1:manor||eureka?0:city?8:4)&&beds.every(b=>b[4]===62),'Town facilities '+maps);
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
 const shops=[...urAssets(rom).shops,...urAssets(rom,[36,38,39,41]).shops,...urAssets(rom,tozusFacilities).shops,...urAssets(rom,[54]).shops,...urAssets(rom,ancientShops).shops,...urAssets(rom,[87,88,89]).shops,...urAssets(rom,[258,259,261]).shops,...urAssets(rom,dusterShops).shops,...urAssets(rom,replitoShops).shops,...urAssets(rom,saroniaShops).shops,...urAssets(rom,dogaShops).shops,...urAssets(rom,ruinShops).shops,...urAssets(rom,falgabardShops).shops,...urAssets(rom,[180]).shops,...urAssets(rom,eurekaShops).shops];
 const {masks,index}=itemMasks(rom);
 const rows=shops.map(({map,id,type,list})=>'{'+[map,id,type,list.length,...list]+'}');
 const table=(name,at,n)=>'static const uint8_t '+name+'[]={'+rom.subarray(16+59*8192+at-0xa000,16+59*8192+at-0xa000+n).join()+'};\n';
 // D440/D410 change both palette and fade length at the castle.
 const colors=[],fadeRows=[],steps=[];
 for(const [first,...rooms] of [[8,9,12,13,41,46,66,261,267,272,276,298,302,312,336],[20,21,23,25,26,27,175,177,178],[187,188,189,190],[54,163],[87],[180,436]]){
  const {cuts,bytes}=sleepPalette(rom,first);
  check(cuts[1]===2*cuts[0]&&rooms.every(i=>bytes.equals(sleepPalette(rom,i).bytes)),'Shared inn palettes '+first);
  steps.push(fadeRows.length/4,cuts[0]);
  for(let i=0;i<bytes.length;i+=8){
   const b=bytes.subarray(i,i+8);
   let n=colors.findIndex(c=>c.equals(b));if(n<0)n=colors.push(b)-1;
   fadeRows.push(n);
  }
 }
 check(colors.length<=256&&fadeRows.length<=1024,'Inn palette capacity');
 const {poses}=kazusAssets(rom),{sand}=vehicleGraphics(rom,Buffer.alloc(1024));
 const inn=0x50010+rom.readUInt16LE(0x58210+224*2);
 check(rom[inn]===2&&rom[inn+1]===175,'Canaan inn and 8ED0');
 const tozus=0x50010+rom.readUInt16LE(0x58210+225*2);
 check(rom[tozus+1]===175,'Tozus inn continuation');
 const ancient=0x50010+rom.readUInt16LE(0x58210+226*2);
 check(rom[ancient+1]===175,'Ancient inn continuation');
 const amur=0x50010+rom.readUInt16LE(0x58410+224*2);
 const duster=0x50010+rom.readUInt16LE(0x58410+225*2);
 const falgabard=0x50010+rom.readUInt16LE(0x58410+226*2);
 check(rom[amur+1]===175&&rom[duster+1]===175&&rom[falgabard+1]===175,'Surface inn event');
 return '#define SURFACE_ROOM '+surfaceRoom+'u\n#define FALGABARD_INN_UNIT '+5*rom[falgabard]+'u\n#define DUSTER_INN_UNIT '+5*rom[duster]+'u\n#define AMUR_INN_UNIT '+5*rom[amur]+'u\n#define ANCIENT_INN_UNIT '+5*rom[ancient]+'u\n#define TOZUS_INN_UNIT '+5*rom[tozus]+'u\n#define INN_UNIT '+5*rom[inn]+'u\nstatic const uint8_t desert_oam[]={'+poses+'},desert_sand[]={'+sand.join()+'},shop_masks[]={'+masks.flat()+'},shop_mask_id[]={'+index+'};\n'+
 'static const uint8_t inn_steps[]={'+steps+'},inn_palette[]={'+fadeRows+'},inn_colors[]={'+Buffer.concat(colors).join()+'};\n'+
 'static const uint16_t prices[]={'+Array.from({length:256},(_,i)=>rom.readUInt16LE(0x21e10+2*i))+'};\n'+'static const uint8_t shops[][12]={'+rows+'};\n'+table('jump',0xac0c,24)+table('spin',0xac64,4)+
  table('dance_x',0xadb1,50)+table('dance_y',0xae05,50)+table('dance_dir',0xae59,50);
}
// Bind by scene and speaker. Short NES-only lines have no remake key.
export function urText(story){
 const row=(key,...ids)=>ids.map(i=>story.get(key+String(i).padStart(2,'0'))).join('\\n');
 const town=n=>[...story].find(([k])=>k.endsWith('_005_'+String(n).padStart(2,'0')+'_01')&&k.startsWith('N'))?.[1];
 const elder=(...n)=>row('E0010_00_020_a_',...n);
 return [
  ...saroniaText(story),...dogaText(story),
  // 2C/8400 city NPC suffixes and direct F1 messages in event 83.
  [50,row('E0075_00_119_a_',1)],[51,row('E0075_00_119_a_',2,3)],
  [52,row('E0075_00_119_a_',4)],[53,row('E0075_01_119_a_',1)],
  [54,row('E0075_01_119_a_',2,3,4,5,6,7,8)],
  [218,row('E1029_00_999_a_',1)],[219,row('E1030_00_999_a_',1)],
  [822,story.get('N101_C04_121_04_01')],[823,story.get('N104_C07_121_01_02')],
  [861,row('E0225_00_117_a_',1)],[870,story.get('N102_C02_115_02_01')],
  [872,story.get('N102_C02_115_05_01')],[873,story.get('N105_C02_121_02_01')],
  [875,story.get('N104_C00_121_03_01')],[876,story.get('N104_C00_121_03_02')],
  [877,story.get('N102_C04_120_01_01')],[879,story.get('N101_C00_120_02_01')],
  [881,row('E0222_00_115_a_',1)],[882,story.get('N101_C00_115_04_01')],
  [883,story.get('N101_C00_115_04_02')],[884,story.get('N101_C00_115_03_01')],
  [888,story.get('N108_C03_119_02_01')],[894,row('E0222_00_115_a_',2)],
  [895,row('E0222_00_115_a_',3,4,5)],
  [915,story.get('N102_C04_120_04_01')],[916,story.get('N102_C04_120_03_01')],
  [917,story.get('N108_C03_121_05_01')],[918,story.get('N103_C03_125_01_01')],
  ...[241,242,240,237,238,239,234,235,236].map((n,i)=>
   [921+i,row('E0'+n+'_00_124_a_',1,2,...(n===242?[3]:[]))]),
  [972,row('E0224_00_115_a_',1)],[973,row('E0224_00_115_a_',2,3)],
  [974,row('E0243_00_115_a_',2,3)],[975,story.get('N008_C03_115_06_01')],
  [991,row('E0205_00_120_a_',1)],
  // 92F3 selects the initial ghost king, his alternate line if Sara is
  // present, or the restored king. F1 labels survive FA and F7.
  [121,row('E1000_00_999_a_',1,2,3).replace('(PC1)<josa(이에요,예요)>','루네스예요')],
  ...[122,123,124,107,109,108,110,111].map((id,i)=>[id,story.get('E100'+(i+1)+'_00_999_a_01')]),
  [131,story.get('E0213_00_035_a_01')],
  [568,row('E0296_00_022_a_',1,2,3)],[569,story.get('N101_C04_022_02_01')],
  [570,story.get('N022_C00_026_01_01')],[571,story.get('N022_C00_026_02_01')],
  [572,story.get('N101_C04_035_04_01')],[573,story.get('N022_C00_023_01_01')],
  [574,story.get('N101_C04_022_02_02')],[575,row('E0013_00_026_a_',1,2,3,4,5,6,7,8,9)],
  [548,row('E0014_00_026_a_',1,2,3,4).replace('(PC1)','루네스')],
  [576,row('E0018_00_026_a_',1,2,3)],[607,story.get('N009_C00_035_05_01')],
  [577,row('E0298_00_035_a_',1,2,3)],[578,story.get('N104_C03_035_01_01')],
  [579,story.get('N103_C08_022_01_01')],[580,story.get('N101_C05_022_')],
  [581,row('E0015_00_163_a_',1,2,3,4,5,6)],[582,row('E0015_00_163_a_',7,8,9,10)],
  [2,row('E0015_00_163_a_',11).replace('L 버튼','비 버튼')],
  [10,row('E0016_00_164_a_',1,2)],[11,row('E0016_00_164_a_',3,4,5)],
  [12,row('E0016_00_164_a_',6,7)],[13,row('E0016_00_164_a_',8,9,10)],
  [14,row('E0017_00_027_a_',1,2,3)],[5,row('E0017_00_027_a_',4,5)+'\\n'+story.get('E0297_00_027_a_03')],
  [15,row('E0019_00_013_a_',1,2,3)],
  // 92F3 copies 35/36/37 for the smith. F0 02 follows F2 14 on
  // the next conversation. Canaan uses one F1 10 message.
  [565,row('E0020_00_019_a_',1,2)],[566,row('E0020_00_019_a_',3,4,5)],
  [567,story.get('N104_C06_019_01_01')],[16,row('E0022_00_036_a_',1,2,3)],
  // Canaan and the nest. Keep F0 suffixes distinct from F1 IDs.
  [584,row('E0024_00_043_a_',1,2)],[583,story.get('N002_C00_043_01_01')],
  [588,story.get('N002_C00_043_02_01')],[586,story.get('E0023_00_043_a_01')],
  [136,story.get('E0023_00_043_a_02')],[119,story.get('N002_C00_043_02_01')],
  [590,story.get('N102_C06_036_01_01')],[591,story.get('N102_C06_036_02_01')],
  [592,story.get('N104_C04_036_03_01')],[593,story.get('N103_C03_038_01_01')],
  [594,story.get('N103_C01_038_02_01')],[595,story.get('N105_C02_036_04_01')],
  [596,story.get('N103_C03_036_05_01')],[550,story.get('N102_C06_036_01_01')],
  [650,story.get('N002_C00_043_01_02')],
  [597,story.get('E0028_00_166_a_01')],[598,story.get('E0027_00_166_a_01')],
  [599,story.get('E0028_00_166_a_02')],
  [600,row('E0029_00_166_a_',1,2,3,4,5).replace('(PC1)<josa(이야,야)>','루네스야')],
  [601,row('E0029_00_166_a_',6,7)],[602,row('E0029_00_166_a_',8,9)],
  [166,row('E0029_01_166_a_',1,2,3,4,5)],[167,row('E0029_01_166_a_',6,7)],
  [168,row('E0029_01_166_a_',8,9)],[180,story.get('E1009_00_999_a_01')],
  [181,story.get('E1010_00_999_a_01')],
  [182,story.get('E1011_00_999_a_01')],[128,story.get('E1012_00_999_a_01')],
  [829,story.get('P010_C00_324_02_01')],
  [726,story.get('N122_C00_152_01_01')],[749,'상태 이상이 회복됐다!'],
  [605,story.get('N122_C00_045_01_01')],[606,story.get('N122_C00_045_02_01')],
  [608,story.get('N122_C00_045_04_01')],[609,story.get('N122_C00_045_05_01')],
  [610,story.get('N122_C00_045_06_01')],[611,story.get('N122_C00_045_06_02')],
  [617,story.get('N122_C00_045_03_01')],
  [613,story.get('E0030_00_046_a_01')],[137,story.get('E0030_00_046_a_02')],
  [138,row('E0030_00_046_a_',3,4)],[616,story.get('N122_C00_046_01_01')],
  [618,story.get('N122_C00_049_01_01')],[619,story.get('N122_C00_049_02_01')],
  [622,story.get('N111_C00_051_01_01')],[625,story.get('N111_C00_051_01_02')],
  [624,story.get('N111_C00_051_02_01')],[626,story.get('N111_C00_051_03_01')],
  [628,story.get('N102_C01_051_04_01')],[629,story.get('N102_C01_051_04_02')],
  [630,story.get('N111_C00_051_05_01')],
  [632,story.get('N111_C00_053_01_01')],[634,story.get('N111_C00_053_02_01')],
  [636,story.get('N111_C00_053_03_01')],[637,story.get('E0031_00_053_a_01')],
  [638,story.get('N109_C00_053_04_01')],[640,story.get('N109_C01_053_05_01')],
  [641,story.get('N109_C01_053_05_02')],[642,story.get('N104_C00_054_01_01')],
  [643,story.get('N104_C00_054_01_02')],[646,row('E0032_00_169_a_',1,2)],
  [26,row('E0032_00_169_a_',3,5)],[745,story.get('N999_C20_169_01_01')],
  [653,story.get('E0214_00_055_a_01')],[655,story.get('E0215_00_055_a_01')],
  [654,story.get('N106_C00_055_07_01')],[659,story.get('N106_C00_055_06_01')],
  [657,story.get('N104_C05_055_03_01')],[658,story.get('N104_C05_055_03_02')],
  [660,story.get('N104_C01_055_02_02')],[661,story.get('N104_C01_055_02_01')],
  [663,story.get('E0214_00_055_a_01')],
  [665,row('E0038_00_055_a_',1,2)],[666,story.get('N104_C04_058_02_01')],
  [667,story.get('N103_C08_058_01_01')],[668,story.get('N105_C03_058_03_01')],
  [670,row('E0037_00_057_a_',1,2,3)],[671,story.get('E0037_00_057_a_04')],
  [672,story.get('N103_C03_056_01_01')],[674,story.get('N106_C04_056_02_01')],
  [676,story.get('N102_C01_056_03_01')],
  [587,story.get('E0301_00_060_a_01')],[621,row('E0301_00_060_a_',2,3)],
  [697,story.get('N103_C05_060_01_01')],[698,story.get('N103_C05_060_03_01')],
  ...[4,5,6,7].map(n=>[695+n,story.get('N008_C02_060_0'+n+'_01')]),
  ...[1,2,3,4,5,6,8,9,10].map((n,i)=>[[686,687,688,689,690,693,694,695,696][i],story.get('N023_C00_075_'+String(n).padStart(2,'0')+'_01')]),
  [691,row('E0039_00_076_a_',1,2)],[692,story.get('N023_C00_076_01_01')],
  [17,row('E0041_00_147_a_',1)],[18,row('E0042_00_173_a_',1)],[19,row('E0043_00_179_a_',1)],
  [703,row('E0044_00_076_a_',1,2)],
  ...[[1],[2],[3,4],[5,6],[7,8],[9]].map((ns,i)=>[704+i,row('E0045_00_184_a_',...ns)]),
  [737,story.get('N101_C04_194_06_01')],[738,story.get('N101_C04_194_08_01')],
  [739,story.get('N101_C04_194_03_01')],[740,'도깨비 방망이로 소인이 되어라.\\n왼쪽 구석의 구멍으로 나가라….'],
  [741,story.get('N101_C04_194_04_01')],[742,row('E0059_00_194_a_',1,2,3,4)],
  [752,row('E0062_00_070_a_',1,2,3,4)],
  [753,story.get('N010_C00_070_01_01')],
  [754,story.get('N010_C00_070_01_02')],
  // Object 192 selects F0 01 (short hint) before F2 04, F0 00 afterwards.
  [516,story.get('E0063_00_043_a_01')],
  [765,story.get('N002_C00_043_01_02')],
  [139,row('E0063_00_043_a_',2,3)],
  [140,row('E0063_00_043_a_',4,5)],
  [743,story.get('E0058_00_194_a_01')],
  [202,row('E0054_00_084_a_',1,2,3)],[203,story.get('E0054_00_084_a_04')],
  [649,story.get('N112_C01_085_07_03')],
  [3,story.get('E0050_00_055_a_01')],[25,row('E0050_00_055_a_',2,3,4)],
  [102,row('E0057_00_194_a_',1,2,3)],
  [20,story.get('E0250_00_085_a_01')],[179,story.get('E1023_00_999_a_01')],
  [589,story.get('B006_C00_085_08_01')],
  [724,story.get('E0048_00_049_a_01')],[725,story.get('E0048_01_049_a_01')],
  [21,story.get('E0050_00_085_a_01')],[22,story.get('E0050_00_085_a_02')],
  [23,row('E0051_00_085_a_',1,2)],[24,row('E0051_00_085_a_',3,4,5)],
  [101,row('E0040_00_147_a_',1,2,3)],
  [769,story.get('N104_C06_094_01_01')],[770,row('E0308_00_094_a_',1,2,3)],
  [771,row('E0064_00_094_a_',1)],[237,row('E0064_00_094_a_',2,3,4)],
  [238,row('E0064_00_094_a_',5,6,7,8)],[239,row('E0064_00_094_a_',9,10,11,12,13)],
  [141,row('E0065_00_270_a_',1,2)],[773,row('E0065_00_270_a_',3,4,5,6)],
  [34,row('E0067_00_211_a_',1,2)],[35,row('E0067_00_211_a_',3,4,5)],
  [36,row('E0067_00_211_a_',6,7).replace('(PC1)','루네스')],[37,row('E0067_00_211_a_',8,9,10)],
  [38,row('E0067_01_211_a_',1,2,3,4,5)],[42,row('E0067_01_211_a_',6,7,8,9,10)],
  [39,row('E0067_01_211_a_',11,12,13,14)],
  // F1 direct lines and the surface 8400 speaker table. F2 2A is
  // the actual shoes award, after the speech, not a bag allocation.
  [43,row('E0069_00_214_a_',1,2,3)],[44,row('E0069_01_214_a_',1,2)],
  [143,row('E0072_00_218_a_',1,2)],[45,row('E0072_00_218_a_',3,4)],
  [46,row('E0072_00_218_a_',5)],[47,row('E0072_00_218_a_',6,7,8,9,10)],
  [48,row('E0072_00_218_a_',11,12)],[49,row('E0072_00_218_a_',13,14,15,16,17,18)],
  [228,story.get('N999_C12_999_01_01')],
  [777,row('E0312_00_100_a_',1,2)],[778,story.get('N104_C07_100_04_01')],
  [780,row('E0313_00_101_a_',1,2)],
  [781,story.get('N011_C00_101_08_01')],[782,story.get('N011_C00_101_08_02')],
  [783,story.get('N102_C01_101_03_01')],[784,story.get('N102_C01_101_03_02')],
  [785,story.get('N104_C07_101_01_')],[786,row('E0311_00_097_a_',1,2,3)],
  [787,story.get('N104_C02_097_04_01')],[788,story.get('N105_C00_097_02_01')],
  [789,story.get('N105_C00_097_02_02')],[790,story.get('N102_C01_101_02_01')],
  [791,story.get('N108_C03_101_04_01')],[792,story.get('N104_C07_101_05_01')],
  [793,story.get('N108_C01_097_05_01')],[794,story.get('N103_C01_097_03_01')],
  [796,row('E0070_00_099_a_',1,2,3,4,5)],[797,row('E0070_00_099_a_',6,7,8,9,10,11)],
  [798,row('E0070_00_099_a_',12)],[799,story.get('E0070_01_097_a_04')],
  [164,row('E0070_01_097_a_',1,2)],[165,row('E0070_01_097_a_',3)],
  [801,story.get('N999_C01_097_01_01')],[802,row('E0069_00_097_a_',1)],
  [803,row('E0069_00_097_a_',2).replace('~','')],[804,row('E0069_00_097_a_',3,4)],
  ...[6,7,8,9].map((n,i)=>[805+i,story.get('N011_C00_097_0'+n+'_01')]),
  ...[9,10,11,12].map((n,i)=>[809+i,story.get('N011_C00_214_'+String(n).padStart(2,'0')+'_01')]),
  [813,story.get('N012_C00_218_01_01')],
  // EAEC reads the surface key record, event B2 uses F1 67.
  [259,story.get('N999_C01_999_1_01')],[103,story.get('N999_C01_999_1_02')],
  [378,story.get('N999_C01_999_1_03')],
  // 2C/9DCE and 9DD4. F0 follows the two object records, F1 uses
  // direct slots. The shatter and the final laugh share C3.
  [814,row('E0073_00_226_a_',1)],[194,row('E0073_01_226_a_',1)],
  [195,row('E0073_01_226_a_',2,3,4,5)],
  [818,row('E0073_01_226_a_',6)],[819,row('E0073_01_226_a_',7,8)],
  // 2C/8400: this page is selected by $78, not by local room number.
  // The bards share the first byte $5F, and only F0 01 varies by singer.
  [821,story.get('N104_C06_141_01_01')],
  [837,story.get('N029_C00_134_05_01')],[838,story.get('N029_C00_134_04_01')],
  [839,story.get('N114_C03_134_02_01')],[840,story.get('N124_C01_134_01_01')],
  [841,story.get('N114_C01_134_03_01')],[863,row('E0219_00_134_a_',1)],
  [842,row('E0257_00_134_a_',2)],[843,row('E0219_00_134_a_',2)],
  [844,row('E0255_00_134_a_',2)],[845,row('E0256_00_134_a_',2,3)],
  [846,row('E0253_00_134_a_',2).replaceAll('~','ー')],
  [847,row('E0254_00_134_a_',2).replaceAll('~','ー')],
  [848,row('E0220_00_138_a_',1)],[849,row('E0220_00_138_a_',2)],
  [850,row('E0066_00_260_a_',1)],
  ...[5,2,6,8,7].map((n,i)=>[852+i,story.get('P020_C00_138_0'+n+'_01')]),
  [857,row('E0221_00_138_a_',1)],[858,row('E0221_00_138_a_',2,3)],
  [859,story.get('N104_C06_138_01_01')],[860,story.get('P020_C00_138_03_01')],
  [868,story.get('N102_C02_115_01_01')],[869,story.get('N102_C02_115_01_02')],
  [999,story.get('N999_C10_999_1_01')],
  [517,story.get('N028_C00_999_06_02')],[1004,story.get('N028_C00_999_06_03')],
  [129,row('E0074_01_105_00_',1)],
  [40,row('E0067_03_100_a_',1,2)],[41,row('E0067_03_100_a_',3,4)],
  [33,row('E0066_00_260_a_',1)],[32,row('E0066_00_260_a_',2,3)],[142,row('E0066_00_260_a_',4,5)],
  ...[196,197,198,199,200].map((id,i)=>[id,row('E'+(1024+i)+'_00_999_a_',1)]),
  [651,row('E0033_00_173_a_',1,2)],[652,story.get('E0033_01_173_a_01')],
  [173,story.get('E0035_00_169_a_01')],[133,story.get('E0035_00_169_a_02')],
  [134,row('E0035_00_169_a_',3,4)],[135,row('E0035_00_169_a_',5,7)],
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
 if(shot('sasune-gate')||shot('sasune-park')){
  // The first slot now holds the wind reserved for Djinn. EAEE
  // rejects B2 before dispatching a presentation script.
  const original=stateCpu(rom);
  original.banks=[60,61,62,63];original.m.set(prev,0x6000);original.a=prev[192];original.call(0xeaec);
  check(prev[192]===178&&original.m[0x67]===178&&gift.equals(original.m.subarray(0x6000,0x6400))&&
   !shot('ur-gift-text-0')&&shot('ur-given').text===518,'EAEE reserved wind stays in the bag');
 }else check(quantity(prev,166)-quantity(gift,166)===1&&gift.subarray(192,224).includes(172)&&shot('ur-gift-text-0').text===4,'EB16 potion exchange');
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
 // On the handoff to the flight renderer the final published page
 // can be read by FF46 once more. Accept only a byte-identical final
 // hash and still check every source advance from the initial phase.
 const n=[pages.length,pages.length-1].find(n=>n>=61&&n<=64&&
  (n===pages.length||pages[n]===pages[n-1])&&[0,4,8,12].some(phase=>Array.from({length:n},(_,i)=>{
  const clock=64-n+i,offset=i&4?56:0,rotor=(clock+phase)&8?96:40;
  const o=Buffer.alloc(160);o.set(poses.slice(offset,offset+40));o.set(poses.slice(rotor,rotor+16),40);
  for(let j=40;j<56;j+=4)o[j]-=clock>>2;
  return o.reduce((h,v)=>(h*33+v)>>>0,0)===pages[i];
 }).every(Boolean)));
 check(n,'A8A9 sand, rotor and ascent DMA');
 const vram=Buffer.from(shot('flying').screen.vram,'hex');
 const {sand,vehicles}=vehicleGraphics(rom,helm);
 check(vram.subarray(8192,8256).equals(sand)&&vram.subarray(0x2200,0x2c00).equals(vehicles),'BDE0 resident patterns');
 return {ascent:n,held:pages.length-n,vehicle:field('reboarded')[79],landing:pos('landed')};
}

// EA56 selects a reply using the active guest and persistent event bits.
// Use the first real page as the seed (a random battle can occur after
// descending to 106). Keep one state across the full dialogue cycle.
export function auditGuestAdvice(rom,q,guests=[['sara',1],['cid',2]]){
 const shot=label=>q.storyShots.find(s=>s.label===label),buf=h=>Buffer.from(h,'hex');
 const replies={};
 for(const [guest,id] of guests){
  const cpu=stateCpu(rom),m=cpu.m;
  const key=i=>guest+'-advice-'+i;
  m.set(buf(shot(key(0)+'-text-0').state),0x6000);
  check(m[0x600b]===id,'EA56 guest '+guest);
  replies[guest]=[];
  for(let i=0;i<5;i++){
   const first=shot(key(i)+'-text-0'),last=shot(key(i)+'-done');
   const g=buf(first.guest);
   check(g.length===12&&!(g[7]&65)&&!g[6],'B785 guest ready '+key(i));
   m[0x7e]=g[7];m[0xe1]=g[8];m[0xa9]=0;cpu.banks=[60,61,62,63];
   segment(cpu,0xea56,0xe9dd);
   check(buf(first.field)[4]===m[0x33]&&m[0xa9]===1,'EA8C face guest '+key(i));
   const {commands}=decodeEvent(rom,rom.readUInt16LE(0x58610+2*m[0x6c]));
   check(commands[0].op===241&&commands.at(-1).op===255,'F1 guest dialogue');
   const text=commands[0].operand;
   for(const s of q.storyShots.filter(t=>t.label.startsWith(key(i)+'-text-')))
    check(s.text===text&&buf(s.state).equals(m.subarray(0x6000,0x6400)),'Guest before switch '+s.label);
   cpu.banks[1]=59;
   for(const {op,operand}of commands.slice(1,-1)){
    check(op===242||op===243,'Guest F2/F3');
    cpu.y=operand;cpu.call(op===242?0xb983:0xb999);
   }
   check(last.text===text&&buf(last.state).equals(m.subarray(0x6000,0x6400)),'Guest after switches '+key(i));
   replies[guest].push(text);
  }
 }
 return replies;
}

export function sasuneEventState(rom,event,initial){
 const c=stateCpu(rom),m=c.m;
 c.banks=[58,59,62,63];m.set(initial,0x6000);m[0x78]=0;
 // The first observed page is after the F7 battle in event 50.
 // Replay only the continuation. C0..C3 walk a tile (E55E -> A0B1)
 // even during dialogue. C4..C7 turn in place without poison damage.
 const commands=decodeEvent(rom,rom.readUInt16LE(0x58610+2*event)).commands;
 const start=commands.findIndex(cmd=>cmd.op===247)+1;
 for(const {op,operand} of commands.slice(start)){
  if(op>=192&&op<=195){m[0x34]=0;c.call(0xa0b1);}
  if(op===238)m[0x600b]=operand;
  if(op>=242&&op<=245){c.y=operand;c.call([0xb983,0xb999,0xb9b1,0xb9e1][op-242]);}
 }
 return Buffer.from(m.subarray(0x6000,0x6400));
}

// Start each comparison at the last observed field state. A battle can
// change HP, inventory, rewards and encounter state independently of D219.
// The two winds can defeat Djinn before the reserved lightning acts.
// Check actual casts against the original item -> spell -> SFX tables,
// and check the bag at both victory and event resumption. Djinn's own
// attacks in this encounter do not use either item sound.
const djinnStock=(s,id)=>s.subarray(192,224).reduce((n,item,i)=>n+(item===id?s[224+i]:0),0);
export function auditDjinnItems(rom,before,victory,resumed,calls,{campaign=false}={}){
 const {itemSpells}=itemUseTables(rom).tables,{sounds}=animationAssets(rom).tables;
 const casts=[];
 for(const id of [178,179]){
  const cue=sounds[itemSpells[id-0x98]]&127,qty=djinnStock(before,id);
  const used=calls.filter(r=>r.op===7&&r.arg===cue).length;
  // The isolated route brings both winds and one lightning. In a
  // campaign B3 may already have been used in a regular battle, and
  // a stronger party can win before the second B2 reservation acts.
  check(used<=qty&&(campaign||qty===(id===178?2:1)&&(id!==178||used===2)),'Djinn cast count '+id);
  check(djinnStock(victory,id)===qty-used&&djinnStock(resumed,id)===qty-used,'Djinn item balance '+id);
  casts.push(used);
 }
 return casts;
}

export function auditSasune(rom,q,sound,events){
 const shot=name=>q.storyShots.find(s=>s.label===name);
 const state=name=>Buffer.from(shot(name).state,'hex');
 const field=name=>Buffer.from(shot(name).field,'hex');
 const lines=prefix=>[...new Set(q.storyShots.filter(x=>x.label.startsWith(prefix)).map(x=>x.text))];
 const c=stateCpu(rom),m=c.m;
 const select=(s,id,table=0x880)=>{
  const pc=0x50010+rom.readUInt16LE(0x58010+table+2*id);
  c.banks=[60,61,62,63];m.set(s,0x6000);m.set(rom.subarray(pc,pc+64),0x7b00);
  m[0x6c]=0;c.call(0x9319);return m[0x6c];
 };
 const replay=(event,first,last)=>{
  check(state(last).equals(sasuneEventState(rom,event,state(first))),'Persistent event effects '+event+' '+last);
 };
 const campaign=q.inputOnly===true&&!!shot('resumed');
 if(campaign&&!shot('sasune-gate')){
  // The checkpoint immediately outside the cave already visited Sasune.
  const s=state('resumed');
  check(s[20]===2&&s[8]===0&&s[9]===77&&s[10]===30&&field('resumed')[24]===255,'Second save outside the Sealed Cave');
 }else{
  check(field('sasune-gate')[24]===18&&field('sasune-hall')[24]===25&&shot('sasune-rested').text===227,'Gate and castle bed');
  check(shot('castle-gil-a-done').text===257&&shot('castle-gil-b-done').text===257,'Castle gil, not spell items');
  check(shot('ghost-king-done').text===575,'Ghost king');
 }
 check(field('sealed-gate')[24]===103&&field('skull-done')[24]===104,'Sealed Cave and B8A6');
 check(lines('sara-text-').join()==='581,582,2'&&state('sara-done')[11]===1,'Sara scene');
 replay(120,'sara-text-0','sara-done');
 const before=state('djinn-gate'),after=state('seal-return');
 check(shot('cave-wind-done').text===345&&djinnStock(state('cave-wind-done'),178)>0&&
  (campaign||before.subarray(192,224).includes(178)),'Sealed Cave chest');
 let itemCasts;
 if(campaign){
  const picked=state('cave-wind-done'),entry=state('sealed-gate');
  // The chest adds one B2. Confirm earlier casts against inventory
  // and audio separately from the F7 battle. Do not count reservations.
  const {itemSpells}=itemUseTables(rom).tables,{sounds}=animationAssets(rom).tables;
  const calls=sound.requests.slice(shot('sealed-gate').serial,shot('djinn-battle').serial);
  check(field('cave-wind-done')[24]===106&&djinnStock(entry,178)===1&&
   djinnStock(picked,178)===2&&djinnStock(entry,179)===1,'Sealed Cave starting stock and chest');
  for(const id of [178,179]){
   const cue=sounds[itemSpells[id-152]]&127;
   const uses=calls.filter(r=>r.op===7&&r.arg===cue).length;
   check(uses<=1&&djinnStock(before,id)===(id===178?2:1)-uses,'Item balance and cue before Djinn '+id);
  }
 }
 if(shot('zeus-done')||campaign){
  if(shot('zeus-done'))check(shot('zeus-done').text===374,'Hidden lightning');
  const win=q.shots.find(s=>s.label==='return'&&s.formation===78&&s.result===64);
  check(win?.party,'Djinn victory bag');
  const victory=Buffer.from(win.party,'hex'),continued=state('seal-text-0');
  // 2D/A674 enters F7 4E after two spoken lines. C7 and FC 10
  // between victory and F1 0C only change facing and wait.
  check(shot('djinn-battle').frames<win.frames&&win.frames<shot('seal-text-0').frames&&
   victory.equals(continued),'F7 victory party reaches the first seal line intact');
  itemCasts=auditDjinnItems(rom,campaign?state('djinn-battle'):before,victory,continued,
   sound.requests.slice(shot('djinn-battle').serial,shot('seal-text-0').serial),{campaign});
 }
 check(select(before,25)===50&&select(after,25)===0&&select(after,26)===51&&select(state('cid-guest'),26)===0,'Single-use boss and guest');
 const bosses=q.entries.filter(e=>e.formation===78),wins=q.shots.filter(s=>s.label==='return'&&s.formation===78&&s.result===64);
 check(bosses.length===1&&wins.length===1&&bosses[0].terrain===rom[0x73c10+106],'B70F battle 78');
 check(lines('djinn-line-').join()==='10,11'&&lines('seal-text-').join()==='12,13,14,5','F7 continuation and ring');
 check(field('ring')[24]===182&&field('seal-return')[24]===29&&after[11]===0&&(after[34]&4),'FA B6, EE 00 and FA 1D');
 replay(50,'seal-text-0','seal-return');
 check(!(after[46]&1)&&shot('canoe-done').text===576&&(state('canoe-done')[46]&1),'King gives canoe');
 replay(192,'canoe-text-0','canoe-done');
 check(q.commands.some(step=>Buffer.from(step.after,'hex')[79]===2)&&field('kazus-free')[24]===10,'Canoe crossing and Kazus');
 check(shot('cid-guest').text===15&&state('cid-guest')[11]===2&&!(after[34]&8)&&(state('cid-guest')[34]&8),'Cid joins');
 replay(51,'cid-join-text-0','cid-guest');
 check(state('cid-guest').equals(state('cid-advice-0-text-0')),'Cid advice starts with the joined party');
 // E55E still calls A0B1 on the five RRUUU steps after advice.
 // A party arriving from real encounters can still be poisoned.
 const steps=(field('cid-walk').readUInt16LE(28)-field('cid-advice-4-done').readUInt16LE(28))&65535;
 check(steps===5,'Cid follower route');
 c.banks=[58,59,62,63];m.set(state('cid-advice-4-done'),0x6000);m[0x34]=0;
 for(let i=0;i<steps;i++)c.call(0xa0b1);
 check(state('cid-walk').equals(m.subarray(0x6000,0x6400)),'A0B1 after Cid advice');
 const follower=shot('cid-walk');
 check(follower&&state('cid-walk')[11]===2&&select(state('cid-walk'),26)===0&&
  field('cid-walk')[24]===10&&follower.guest!==shot('cid-guest').guest,'Walk across the consumed Kazus trigger with Cid');
 const cues=(a,b,op)=>sound.requests.slice(shot(a).serial,shot(b).serial).filter(t=>t.op===op).map(t=>t.arg);
 const sfx=(a,b)=>cues(a,b,7);
 const djinn=events.find(e=>e.event===50&&e.formation===78);
 const music=cues('djinn-gate','seal-return',2);
 // The script requests 05 before the transfer. Map 29's E8CE
 // conditional music selector requests 05 again after switch 12.
 check(djinn&&music.join()===[61,djinn.song,7,rom[0x401a+106*16],12,54,43,5,5].join(),'Djinn, victory, cave, spring, castle audio');
 check(cues('kazus-free','cid-guest',2).join()==='44'&&cues('kazus-free','cid-guest',4).join()==='126','Cid theme and return');
 check(sfx('sealed-gate','skull-done').includes(3)&&sfx('seal-text-0','seal-return').includes(12),'Passage and ring sfx');
 return {itemCasts,advice:auditGuestAdvice(rom,q),boss:78,music,afterRing:after[11],cid:state('cid-guest')[11],formations:q.entries.map(t=>t.formation)};
}

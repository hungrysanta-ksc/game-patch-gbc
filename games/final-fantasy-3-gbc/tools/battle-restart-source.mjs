import fs from 'node:fs/promises';
import {check,hash} from './source.mjs';
import {presentationMachine} from './battle-transition-source.mjs';
import {nativePartyTiles} from './battle-party-oam-source.mjs';
import {cgbPalette} from './field-source.mjs';
import {compactOriginalBox} from './battle-action-ui.mjs';
import {fontMap,glyphFor,parseTsv} from './korean-text.mjs';
import {encodeTile} from './npc-composition.mjs';
import {segment,sourceSeal} from './state-source.mjs';

// Actual B9F6 first loop. Only VBlank/sound leaves are
// intercepted; graphics, windows, font loads and cursor execute ROM code.
export function restartSource(rom,slots){
 const m=presentationMachine(rom),c=m.c,windows=[],strings=[];c.banks=[60,61,62,63];c.m[0xfa]=0x77;
 if(slots)c.m.set(slots,0x6400);
 const step=c.step.bind(c),ret=()=>c.pc=((c.pop()|(c.pop()<<8))+1)&65535;
 c.step=function(){if(this.pc===0xff00){ret();return;}if(this.pc===0xaaf1)windows.push(this.x);if(this.pc===0xa678)strings.push(this.a);step();};
 c.pc=0xb9f6;let instructions=0;while(c.pc!==0xba54){check(++instructions<300000,'Restart source bound');c.step();}
 check(c.m[0x78f0]===12&&c.m[0x7f43]===1,'Source new-game cursor and prelude');
 const poses=[];
 if(slots){
  for(let i=0;i<3;i++){
   c.m[38]=0;c.a=i;c.p=i?c.p&253:c.p|2;c.call(0x8241);
   check(c.m[38]===((c.m[98]&(4>>i))?96:0),'8241 party OAM');
   poses.push(Buffer.from(c.m.subarray(512,512+c.m[38])));
  }
  c.m[38]=0;
 }
 c.call(0x9119);
 for(const y of [1,5,13,21])check(m.ppu.bytes[0x2000+y*32+1]===247,'Observed source window corner');
 check(strings.includes(0x22)&&strings.includes(0x23),'Source new-game/message-speed strings');
 return {valid:c.m[98],poses,ppu:Buffer.from(m.ppu.bytes),oam:Buffer.from(c.m.subarray(0x200,0x300)),windows,strings,instructions,source:['3E/C058..C0C6','3D/B9F6..BA54','3D/BBEF..BC00'],scope:'B9F6 menu and E15C/8241 save previews.'};
}
// BA7F receives the cursor after BB04, with per-slot speed in $09..0B.
// Stop at the new-game boundary or at the carry-set saved-game return.
export function resumeSource(rom,slots,slot,speed){
 const {c}=presentationMachine(rom);
 c.banks=[60,61,62,63];c.m.set(slots,0x6400);
 c.m[98]=restartSource(rom,slots).valid;
 c.m[0x78f0]=(slot-1)*4;c.m[8+slot]=speed;
 segment(c,0xba7f,slot<=3&&(c.m[98]&(4>>(slot-1)))?0xbac5:0xbac6);
 if(c.pc===0xbac6)return null;
 check(c.p&1,'BAC4 carry');
 return Buffer.from(c.m.subarray(0x6000,0x6400));
}

// E0F3/E15C install six tiles per actor. Execute the original loader in
// batches of twelve. Only the selected party owns the OAM rows (8241).
export function slotArt(rom){
 const pictures=[],colors=[],palettes=[];
 for(let start=0;start<47;start+=12){
  const slots=Buffer.alloc(3072);
  for(let i=0;i<12;i++){
   const id=start+i,pos=(i>>2)*1024+256+(i&3)*64;
   slots[pos]=id<44?id%22:0;
   slots[pos+2]=id<22?0:id<44?64:[128,32,8][id-44]??0;
  }
  for(let j=0;j<3;j++){
   const s=slots.subarray(j*1024,j*1024+1024);
   sourceSeal(rom,s,[0,0,0,0]).copy(s);
  }
  const {ppu,poses,valid}=restartSource(rom,slots);
  check(valid===7,'A9A0 preview slots');
  for(let i=0;i<12&&start+i<47;i++){
   const at=0x1600+i*96;
   pictures.push(nativePartyTiles(ppu.subarray(at,at+96)));
  }
  if(!start)palettes.push(cgbPalette(ppu.subarray(0x3f10,0x3f20)));
  for(let i=0;i<12&&start+i<22;i++)colors.push(poses[i>>2][(i&3)*24+2]&3);
 }
 return {slot_chr:Buffer.concat(pictures),slot_color:Buffer.concat([Buffer.from(colors),rom.subarray(16+60*8192+0x2d8+22,16+60*8192+0x2d8+25)]),slot_pal:palettes[0]};
}

export async function restartAssets(rom,config,gen){
 const s=restartSource(rom),font=await fs.readFile(config.font),fm=fontMap(font),ko=parseTsv(await fs.readFile(config.translationDir+'/system_ko.txt','utf8')),ja=parseTsv(await fs.readFile(config.translationDir+'/system_ja.txt','utf8'));
 check(ja.get('MSG_SYSTEM_373')!==undefined&&hash(Buffer.from(ja.get('MSG_SYSTEM_373')))==='860943305f232108ee05673587f339b4b5899bc987b0f68404a1cc1f014971ec'&&ko.get('MSG_SYSTEM_373')!==undefined&&hash(Buffer.from(ko.get('MSG_SYSTEM_373')))==='430694bfb843e76a2eb6a9b6ed2e6f35e5635f79a8d56f82b3728ba989ca2e7a','Reviewed new-game translation');
 check(ko.get('MSG_CFG_INF_04')!==undefined&&hash(Buffer.from(ko.get('MSG_CFG_INF_04')))==='296657d54d6458a5ff408a0fe7e5caa1ce89ffb19b73eef01cdca7abb8aff9e6','Reviewed speed label');
 const raw=nativePartyTiles(s.ppu.subarray(0,4096)),pixels=new Uint8Array(160*144),rects=[[0,0,72,24],[72,0,88,24],[0,24,160,40],[0,64,160,40],[0,104,160,40]];
 for(const [x,y,w,h]of rects){const box=compactOriginalBox(raw,w,h);for(let yy=0;yy<h;yy++)pixels.set(box.subarray(yy*w,(yy+1)*w),(y+yy)*160+x);}
 const write=(str,x,y)=>{for(const ch of str){const id=glyphFor(ch,fm);for(let yy=0;yy<8;yy++)for(let xx=0;xx<8;xx++){const bit=128>>xx,ink=id>=256?font[(id-256)*8+yy]&bit:raw[id*16+yy*2]&raw[id*16+yy*2+1]&bit;if(ink)pixels[(y+yy)*160+x+xx]=3;}x+=ch===' '?3:8;}};
 write(ko.get('MSG_SYSTEM_373'),24,9);write(ko.get('MSG_CFG_INF_04'),77,9);write('5',145,9);
 const tiles=[],map=[],ids=new Map();for(let y=0;y<18;y++)for(let x=0;x<20;x++){const p=Uint8Array.from({length:64},(_,i)=>pixels[(y*8+(i>>3))*160+x*8+(i&7)]),b=encodeTile(p),key=b.toString('hex');if(!ids.has(key)){ids.set(key,tiles.length);tiles.push(b);}map.push(ids.get(key));}
 check(tiles.length<220,'Restart UI tile budget');
 const cursor=[],cursorTiles=[];for(let i=0;i<64;i++){const o=s.oam.subarray(i*4,i*4+4);if(o[0]>=240)continue;cursor.push(...o);cursorTiles.push(nativePartyTiles(s.ppu.subarray(0x1000+o[1]*16,0x1010+o[1]*16)));}
 check(cursor.length>0&&cursor.length<=24,'Source hand cursor');
 const arrays={restart_tiles:Buffer.concat(tiles),restart_map:Buffer.from(map),restart_palette:cgbPalette(s.ppu.subarray(0x3f0c,0x3f10)),restart_cursor:Buffer.from(cursor),restart_cursor_tiles:Buffer.concat(cursorTiles),restart_cursor_palette:cgbPalette(s.ppu.subarray(0x3f1c,0x3f20))};
 const ink=Array.from('루네스아르크레피아잉구스',ch=>{const k=glyphFor(ch,fm)-256;check(k>=0,'Hangul name');return font.subarray(k*8,k*8+8);});
 const speed=Buffer.concat(Array.from({length:8},(_,n)=>{
  const tile=Buffer.from(tiles[map[38]]);
  for(let y=1;y<8;y++){
   const a=(129+n)*16+(y-1)*2;
   tile[y*2]=(raw[a]&raw[a+1])>>1;
  }
  return tile;
 }));
 Object.assign(arrays,slotArt(rom),{slot_names:Buffer.concat(ink),slot_speed:speed});
 await fs.writeFile(gen+'/restart-assets.h','#include <stdint.h>\n#define RESTART_TILE_BYTES '+arrays.restart_tiles.length+'\n#define RESTART_CURSOR_BYTES '+cursor.length+'\n'+Object.keys(arrays).map(n=>'extern const uint8_t '+n+'[];').join('\n'));
 const file=gen+'/restart126.c';await fs.writeFile(file,'#pragma bank 126\n#include <stdint.h>\n'+Object.entries(arrays).map(([n,b])=>'const uint8_t '+n+'[]={'+[...b]+'};').join('\n'));
 await fs.writeFile(gen+'/../restart-source.json',JSON.stringify({source:s.source,scope:s.scope,windows:s.windows,strings:s.strings,instructions:s.instructions,ppuSha256:hash(s.ppu),rects,tiles:tiles.length,cursor:[...s.oam.subarray(0,cursor.length)]},null,2));return file;
}

// The fixed-name policy skips only the B895 name editor. Run the actual
// BA84/BA94 fork, BACB initializer, speed store and carry consumer.
export function newGameSource(rom,row,speed,valid=0){
 check(row>=0&&row<=3&&!(row<3&&(valid&(4>>row))),'Expected new game or blank slot');
 const {c}=presentationMachine(rom),m=c.m;
 c.banks=[60,61,62,63];m.fill(0xa5,0x6000,0x6400);
 m[0x78f0]=row*4;m[98]=valid;m[8]=speed;
 segment(c,0xba7f,0xbad8);segment(c,0xbadb,0xbadc);
 segment(c,0xc0c9,0xc0ea);
 check(!m[0x78]&&!m[0x48]&&!m[0x42]&&m[0x27]===m[0x6009]&&m[0x28]===m[0x600a],'C0E6 local map boot');
 return Buffer.from(m.subarray(0x6000,0x6400));
}

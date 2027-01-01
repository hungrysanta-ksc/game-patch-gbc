import fs from 'node:fs/promises';
import {check} from './source.mjs';
import {fontMap,glyphFor} from './korean-text.mjs';
import {stateCpu} from './state-source.mjs';
import {jobLabelKey,menuArt,storageArt} from './field-menu-source.mjs';
import {sourceJobChange} from './field-jobs-source.mjs';
import {screenshotRgb} from './map-pixels.mjs';

// Independent 3x7 raster for the two digits packed into one CGB cell.
// Generate the strings from the actual save and the F38A/AD85 result.
const alphabet={
 '0':'7555557','1':'2622227','2':'7117447','3':'7117117','4':'5557111',
 '5':'7447117','6':'7447557','7':'7112222','8':'7557557','9':'7557117',
 ' ':'0000000',':':'0020200'
};
function figures(s){
 const tile=Buffer.alloc(16);
 for(let y=0;y<7;y++)tile[2*y]=tile[2*y+1]=Number(alphabet[s[0]][y])*32+Number(alphabet[s[1]][y])*2;
 return tile;
}
const decimal=(n,width)=>String(n).padStart(width,' ');
const names=['루네스','아르크','레피아','잉구스'];
const main=['아이템','마법','장비','상태','대열','직업','저장'];
const fromHex=s=>Buffer.from(s,'hex');
const button=rows=>Buffer.from([...rows,0].flatMap(v=>[v<<2,v<<2]));

// The observation includes the indexed planes and the final Mesen PNG.
// Compare the latter too: correct hidden VRAM alone cannot prove the
// window is visible or that a hand or another sprite did not cover it.
export function screenPixels(vram,oam,palette,chart=false){
 const colors=Array.from({length:palette.length/2},(_,i)=>{
  const value=palette.readUInt16LE(i*2),r=value&31,g=value>>5&31,b=value>>10&31;
  return [Math.min(240,(r*26+g*4+b*2)>>2),Math.min(240,(g*24+b*8)>>2),Math.min(240,(r*6+g*4+b*22)>>2)];
 });
 const rgb=Buffer.alloc(160*144*3);
 function blit(x,y,tile,p,attr=0){
  for(let j=0;j<8;j++)for(let k=0;k<8;k++){
   const lo=vram[tile+j*2],hi=vram[tile+j*2+1],v=(lo>>k&1)+2*(hi>>k&1);
   if(v||!p||p===5)rgb.set(colors[4*p+v],3*((y+((attr&64)?7-j:j))*160+x+((attr&32)?k:7-k)));
  }
 }
 for(let y=0;y<18;y++)for(let x=0;x<20;x++){
  const a=0x1c00+y*32+x,n=vram[a];
  blit(x*8,y*8,0x3000+16*(n<128?n:n-256),chart&&vram[a+8192]===14?5:0);
 }
 for(let i=156;i>=0;i-=4)if(oam[i])blit(oam[i+1]-8,oam[i]-16,0x2000+oam[i+2]*16,(oam[i+3]&7)-3,oam[i+3]);
 return rgb;
}

// Replay 3A/8A58 on the original unscaled map rows. Compare both
// CHR planes and all marked coordinates independently of OBJ grouping.
export async function auditFieldChart(rom,region,actual,shot){
 const art=menuArt(rom).chart,c=stateCpu(rom),m=c.m;
 const {vram,oam,objPalette,bgPalette}=shot.screen,v=fromHex(vram),o=fromHex(oam);
 c.banks[0]=58;
 const field=fromHex(shot.field),x=(shot.origin[0]+field[0]-57)&255,y=(shot.origin[1]+field[1]-49)&255;
 const base=16+58*8192;
 m.set(rom.subarray(base+128,base+256),0x7e00);
 if(region.world)m.set(rom.subarray(base+256,base+320),0x7e40);
 m[0x38]=x;m[0x26]=12;
 for(let j=0;j<112;j++){
  const at=((y+j)&255)*256;
  if(!(j&7))m.fill(0,0x500,0x600);
  m.set(region.cells.subarray(at,at+256),0x600);m[0x39]=j;c.call(0x8a58);
  for(let k=0;k<16;k++){
   const cell=0x1c42+(j>>3)*32+k,tile=0x2900+256*(j>>3)+16*k;
   const p=tile+2*(j&7),q=0x500+k*16+(j&7);
   check(v[cell]===((tile>>4)&255)&&v[cell+8192]===15&&v[p]===m[q]&&v[p+1]===m[q+8],'8A58 map row '+[j,k]);
  }
 }
 const markers=[],source=[];
 for(let i=16;i<=m[0x26];i+=4)source.push(m[512+i]-75+':'+(m[515+i]-60));
 for(let i=16;i<160;i+=4)if(o[i]){
  const p=8192+o[i+2]*16;
  for(let dy=0;dy<8;dy++)for(let dx=0;dx<8;dx++)if(v[p+1+2*dy]&(128>>dx))
   markers.push(o[i]-32+dy+':'+(o[i+1]-24+dx));
 }
 check(markers.sort().join()===source.sort().join(),'8AD2 town pixels');
 check(v.subarray(0x2200,0x2210).equals(art.subarray(192,208)),'8C25 marker CHR');
 for(let k=0;k<16;k+=4){
  const p=base+64+k;
  check(o.subarray(k,k+4).equals(Buffer.from([rom[p]-47,rom[p+3]-40,32,15|((rom[p+2]&192)>>1)])),'8C25 marker '+k);
 }
 const bg=fromHex(bgPalette),obj=fromHex(objPalette);
 check(bg.subarray(56).equals(art.subarray(region.world?232:224,region.world?240:232)),'8BA8 terrain palette');
 check(v.subarray(0x3700,0x3750).equals(art.subarray(304,384))&&bg.subarray(48,56).equals(art.subarray(384)),'8CA9 frame');
 const lines=Array(144).fill(0);
 for(let i=0;i<160;i+=4)if(o[i])for(let j=0;j<8;j++)lines[o[i]-16+j]++;
 check(Math.max(...lines)<=10,'Chart scanlines');
 const folder=actual.home+'/Screenshots/',files=(await fs.readdir(folder)).filter(s=>s.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 const png=screenshotRgb(await fs.readFile(folder+files[shot.shot]));
 const palette=Buffer.concat([bg.subarray(56),obj.subarray(32),bg.subarray(48,56)]);
 check(png.equals(screenPixels(v,o,palette,true)),'Map LCD '+shot.label);
 return {towns:markers.length,peak:Math.max(...lines)};
}

// B383 shares the field menu palette and cursor. 80D9's 16 parts are
// projected to BG6 to retain the entire hand and all four portraits.
export async function auditStorage(rom,q){
 const {storageColors,storageTiles}=storageArt(rom),art=menuArt(rom);
 const folder=q.home+'/Screenshots/',files=(await fs.readdir(folder)).filter(s=>s.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 const find=label=>q.storyShots.find(s=>s.label===label);
 const slot=fromHex(find('storage').state).subarray(192,224).indexOf(167);
 check(slot>=0,'Storage deposit item');
 let pixels=0;
 for(const label of ['storage','deposit','withdraw-list','withdraw']){
  const shot=find(label),s=fromHex(shot.state);
  const {vram,oam,bgPalette,objPalette}=shot.screen,v=fromHex(vram),o=fromHex(oam);
  const bg=fromHex(bgPalette),obj=fromHex(objPalette);
  const palette=Buffer.concat([bg.subarray(56),obj.subarray(32),bg.subarray(48,56)]);
  check(palette.equals(Buffer.concat([art.palettes,storageColors])),'Storage palettes '+label);
  const bird=Buffer.alloc(256);
  for(let y=0;y<18;y++)for(let x=0;x<20;x++){
   const cell=0x1c00+y*32+x,corner=x<4&&y<4;
   check(v[cell+8192]===(corner?14:15),'Storage attributes '+label);
   if(corner){
    const n=v[cell],t=0x3000+16*n;
    check(n>=111&&n<=126,'Storage CHR reservation');
    const i=[0,1,4,5,2,3,6,7,8,9,10,11,12,13,14,15][4*y+x];
    v.copy(bird,16*i,t,t+16);
   }
  }
  check(bird.subarray(64).equals(storageTiles.subarray(64,256))&&[0,256].some(n=>
   bird.subarray(0,64).equals(storageTiles.subarray(n,n+64))),'80D9 complete frame '+label);
  const sprites=Buffer.alloc(160);
  function parts(start,x,y,base,color,tiles){
   const at=0x2000+16*base;
   check(v.subarray(at,at+tiles.length).equals(tiles),'Storage OBJ tiles '+label);
   for(let i=0;i<tiles.length/16;i++)sprites.set([16+y+8*(i>>1),8+x+8*(i&1),base+i,12+color],4*(start+i));
  }
  const k=label==='deposit'?slot:0;
  parts(0,80*(k&1),[55,71,95,111][(k>>1)&3],232,3,art.hand);
  // This probe returns a potion. No job can equip it.
  for(let i=0;i<4;i++){
   const job=s[256+64*i],status=s[258+64*i];
   const pose=status&128?44:status&32?45:status&8?46:job*2+Number(!!(status&64));
   const color=status&192?3:status&32?2:art.jobColors[job||i&&21+i];
   parts(4+i*6,88+i*18,24,208+i*6,color,art.characters.subarray(pose*96,pose*96+96));
  }
  check(sprites.equals(o),'Storage hand and party '+label);
  const png=screenshotRgb(await fs.readFile(folder+files[shot.shot]));
  check(png.equals(screenPixels(v,o,palette,true)),'Storage LCD '+label);
  pixels+=160*144;
 }
 return pixels;
}

export async function auditFieldMenu(rom,local,actual,change=null){
 const art=menuArt(rom),font=await fs.readFile(local.text.font),map=fontMap(font);
 const table=new Map((await fs.readFile(local.text.translationDir+'/system_ko.txt','utf8')).replace(/^\uFEFF/,'').split(/\r?\n/).map(s=>s.split('\t')));
 const jobs=Array.from({length:22},(_,j)=>table.get(jobLabelKey(j)).replaceAll(' ',''));
 const gear=JSON.parse(await fs.readFile(local.text.itemNames,'utf8')).entries;
 function glyph(id){
  const b=Buffer.alloc(16);
  for(let y=0;y<8;y++){
   const k=0x1b710+(id-0x70)*16+y;
   const left=id<256?rom[k]:font[8*(id-256)+y],right=id<256?rom[k+8]:left;
   b[2*y]=left|~right;b[2*y+1]=right;
  }
  return b;
 }
 const shots=actual.storyShots,second=shots.some(s=>s.label==='job-same');
 const folder=actual.home+'/Screenshots/';
 const files=(await fs.readdir(folder)).filter(s=>s.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 const kit=shots.some(s=>s.label==='job-resume'),reload=shots.some(s=>s.label==='job-worn');
 const loaded=shots.some(s=>s.label==='job-loaded'),magic=loaded||shots.some(s=>s.label==='job-sight');
 const first=second||reload||loaded?files.length-shots.length:0;
 const limits=shots.some(s=>s.label==='job-capacity'),actor=change?.actor??(limits?3:0);
 const single=shots.some(s=>s.label==='job-singleton');
 const pages=change?[...change.expected.keys()].filter(label=>change.expected.get(label).page):magic?(loaded?['loaded']:shots.some(s=>s.label==='job-all')?['book','all','back','heal','swap','undo']:['rooms','maximum','zero','cancel','one']):kit?(reload?['worn','restored']:['stock','refused','book','wear','items','exchange','undo','potion','selected','patient','cancelled','used']):single?['main','party','list','singleton']:limits?['dead','stone','last','capacity','wrap']:['main','party','list',...(second?['same']:['equipped','exit','equipment','remove','empty','warrior','ask','cancel','changed'])];
 let objects=0,choices=0;
 for(const label of pages){
  const detail=change?.expected.get(label),page=detail?.page??label;
  const shot=shots.find(s=>s.label===(change?label:'job-'+page));
  check(shot,'Missing job menu '+page);
  const {lcdc,vram,oam,bgPalette,objPalette}=shot.screen,s=fromHex(shot.state),v=fromHex(vram),o=fromHex(oam);
  const assert=(ok,msg)=>check(ok,'Job menu '+page+' '+msg);
  assert((lcdc&0xf7)===0xe3,'signed window and 8x8 sprites');
  assert(Buffer.concat([fromHex(bgPalette).subarray(56),fromHex(objPalette).subarray(32)]).equals(art.palettes),'E1C8 palettes');
  const plane=Array.from({length:18},()=>Array(20).fill(255)),sprites=Buffer.alloc(160);
  function box(x,y,w,h){
   for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const edge=i===0?0:i===w-1?2:1;
    plane[y+j][x+i]=j===0?247+edge:j===h-1?252+edge:edge===1?255:edge===0?250:251;
   }
  }
  function put(x,y,s){
   for(const c of [...s])plane[y][x++]=glyphFor(c,map);
  }
  function packed(x,y,s){
   assert(s.length%2===0,'balanced numeric cells');
   for(let i=0;i<s.length;i+=2)plane[y][x+i/2]=figures(s.slice(i,i+2));
  }
  function object(slot,x,y,base,color,tiles){
   assert(v.subarray(0x2000+base*16,0x2000+base*16+tiles.length).equals(tiles),'OBJ pattern '+base);
   for(let i=0;i<tiles.length/16;i++){
    sprites.set([y+16+8*(i>>1),x+8+8*(i&1),base+i,12+color],4*(slot+i));
    objects++;
   }
  }
  function hand(slot,x,y){object(slot,x,y,232,3,art.hand);}
  function portrait(i,slot,x,y){
   const at=256+i*64,job=s[at],status=s[at+2];
   const pose=status&128?44:status&32?45:status&8?46:job*2+Number(!!(status&64));
   const color=status&192?3:status&32?2:art.jobColors[job||i&&21+i];
   // 8156 selects the alternate six tiles while bit 0 is set.
   // The change route separately checks the 16-frame OAM period.
   if(page==='changed'&&(status&0xe9)===1&&o[4*slot+2]===236)
    object(slot,x,y,236,color,art.characters.subarray((47+job)*96,(48+job)*96));
   else object(slot,x,y,208+i*6,color,art.characters.subarray(pose*96,pose*96+96));
  }
  if(magic&&page!=='all'){
   box(0,0,20,5);box(0,5,20,13);
   put(3,1,'사용');put(9,1,'교환');put(15,1,'아이템');put(1,3,names[0]);
   const cpu=stateCpu(rom);cpu.m.set(s,0x6000);cpu.m[127]=0;cpu.call(0xa2b4);
   for(let j=0;j<8;j++)packed(6+j,3,decimal(s[304+2*j],2));
   for(let j=0;j<24;j++){
    const id=cpu.m[0x7c00+j];
    if(id)put(3+(j%3)*6,6+Math.floor(j/3)+Math.floor(j/6),gear[id].ko.replaceAll(' ',''));
   }
   if(['rooms','maximum','one'].includes(page)){
    box(1,6,18,6);put(4,7,'몇 층 돌아갈까요?');put(9,9,page==='one'?'01':page==='maximum'?'45':'00');
   }else hand(0,['swap','undo'].includes(page)?56:8,7);
  }else if(page==='patient'||page==='all'){
   box(0,0,20,4);box(0,4,20,14);
   if(page==='all'){
    put(2,1,'케알');put(2,2,'누구에게 쓸까요?');
    for(let j=0;j<4;j++)hand(j*4,6,39+j*24);
   }else{
    put(2,1,'하이포션');put(2,2,'누구의 체력을 회복할까요?');hand(0,6,39);
   }
   for(let i=0;i<4;i++){
    const c=256+64*i,y=5+3*i;
    if(s[c+2]&128)put(5,y+1,'사망');else if(s[c+2]&64)put(5,y+1,'석화');
    put(5,y,names[i]);put(9,y,decimal(s.readUInt16LE(c+12),4)+'/'+decimal(s.readUInt16LE(c+14),4));
    for(let j=0;j<8;j++)packed(10+j,y+1,decimal(s[c+48+j*2],2));
    portrait(i,(page==='all'?16:4)+i*6,22,38+i*24);
   }
  }else if((kit&&!['wear','worn'].includes(page))||page==='refused'){
   const equip=['stock','book','refused'].includes(page);
   const pick=detail?.pick??(page==='book'?16:equip||['items','undo'].includes(page)?0:page==='exchange'?1:11);
   const start=pick&~7;
   box(0,0,20,4);box(0,4,20,14);
   if(equip){
    put(1,1,names[actor]);put(6,1,'오른손');portrait(actor,8,96,4);
   }else put(1,1,'아이템');
   if(page==='selected')put(5,1,'하이포션');
   put(15,1,(1+start/8)+'/4');
   for(let i=0;i<8;i++){
    const id=s[192+start+i];if(!id)continue;
    const name=gear[id].ko.replaceAll(' ',''),x=i%2?12:2,y=6+3*(i>>1);
    put(x,y,name.slice(0,6));put(x,y+1,name.slice(6));
    packed(x+6,y,decimal(s[224+start+i],2));
   }
   if(page==='refused'){box(1,6,18,6);put(4,8,'장비할 수 없습니다');}
   else hand(0,pick%2*80,47+24*((pick-start)>>1));
  }else if(['main','party','exit','changed','dead','stone'].includes(page)){
   box(0,0,13,18);box(13,0,7,15);box(13,14,7,4);
   hand(0,104,88);
   if(page==='party')hand(4,7,7);
   for(let i=0;i<4;i++){
    const at=256+i*64,y=1+i*4;
    put(3,y,names[i]);put(6,y,jobs[s[at]]);put(10,y,decimal(s[at+1]+1,2));
    put(3,y+1,decimal(s.readUInt16LE(at+12),4)+'/'+decimal(s.readUInt16LE(at+14),4));
    for(let j=0;j<8;j++)packed(3+j,y+2,decimal(s[at+48+j*2],2));
    portrait(i,(page==='party'?8:4)+i*6,5,(page==='party'?18:13)+i*32);
   }
   main.forEach((word,j)=>put(15,1+j*2,word));
   put(14,15,decimal(s[27],3));plane[15][17]=0x5c;
   packed(14,16,decimal(s.readUIntLE(28,3),8));plane[16][18]=0x5d;
  }else{
   box(0,0,12,4);box(14,0,6,4);box(0,4,20,14);
   put(1,1,names[actor]);put(6,1,jobs[s[256+actor*64]]);put(15,1,decimal(s[27],3));plane[1][18]=0x5c;
   portrait(actor,4,96,4);
   if(['equipment','empty','remove','wear','worn'].includes(page)){
    if(page!=='remove')hand(0,0,(detail?detail.pick===4:page==='empty')?103:55);
    const e=512+actor*64;
    for(const [i,k] of [3,0,5,1,null,2].entries()){
     const x=i%2?12:2,y=7+Math.floor(i/2)*3;
     if(k===null){put(x,y,'장비해제');continue;}
     put(x,y-1,['오른손','머리','왼손','몸','','팔'][i]);
     if(s[e+k])put(x,y,gear[s[e+k]].ko.replaceAll(' ',''));
     if(k>=3&&s[e+1+k])put(x+5,y-1,decimal(s[e+1+k],2));
    }
   }else{
    if(!['ask','equipped','capacity'].includes(page)){
     const pick=detail?.pick??(page==='last'?21:['list','wrap','singleton'].includes(page)?0:1);
     hand(0,(pick&1)*80,47+(pick>>1)*8);
    }
    const ref=sourceJobChange(rom,s,actor,single?0:1,false);
    choices=ref.count;
    for(const [i,cost] of ref.costs.entries()){
     const x=2+(i&1)*10,y=6+(i>>1);
     put(x,y,jobs[i]);
     packed(x+4,y,decimal(ref.state[528+actor*64+2*i]+1,2)+':'+decimal(cost,3));
    }
   }
   if(['ask','equipped','remove','capacity'].includes(page)){
    box(1,6,18,6);
    if(page==='ask'){
     put(4,7,'직업을 변경할까요?');plane[9][4]=button([14,17,17,31,17,17,17]);put(6,9,'예');
     plane[9][10]=button([30,17,17,30,17,17,30]);put(12,9,'아니오');
    }else if(page==='equipped'){
     put(4,7,'장비를 모두 벗어야');put(4,9,'직업을 바꿀 수 있습니다');
    }else put(4,8,page==='capacity'?'캐퍼시티가 부족합니다!':'장비를 벗었습니다');
   }
  }
  for(let y=0;y<18;y++)for(let x=0;x<20;x++){
   const a=0x1c00+y*32+x,id=plane[y][x],at=0x3000+16*v[a];
   assert(v[a]<128&&v[a+0x2000]===15&&v.subarray(at,at+16).equals(typeof id==='number'?glyph(id):id),'window '+[x,y]);
  }
  assert(o.equals(sprites),'OAM byte '+sprites.findIndex((n,i)=>n!==o[i]));
  const png=screenshotRgb(await fs.readFile(folder+files[first+shot.shot]));
  assert(png.equals(screenPixels(v,o,art.palettes)),'all LCD pixels');
 }
 return {screens:pages.length,cells:pages.length*360,objects,choices,pixels:pages.length*160*144};
}

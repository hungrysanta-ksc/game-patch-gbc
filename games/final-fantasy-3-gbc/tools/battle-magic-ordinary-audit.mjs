// The scene tests cover live inputs and CGB page commits. This independent
// oracle executes B15E and AFE7 on the supplied cartridge, including waits
// during which the NES has exchanged the two OAM priority ranges.
import {input,check} from './source.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
import {ordinaryVideoHeader,magicAssets,magicResidentAssets} from './battle-magic-assets.mjs';
import {statusCastTables} from './battle-status-cast-source.mjs';
import {animationAssets} from './battle-animation-source.mjs';
import {magicSequenceReference} from './battle-magic-frames.mjs';
import {landslideAssets} from './battle-landslide.mjs';
import {nativePartyTiles} from './battle-party-oam-source.mjs';
import {cgbPalette} from './field-source.mjs';

const {data}=await input(),p=statusCastTables(data).properties,sounds=animationAssets(data).tables.sounds;
const original=magicAssets(data),resident=magicResidentAssets(data,original),slide=landslideAssets(data);
const arrays=Object.fromEntries(Array.from(ordinaryVideoHeader(data).matchAll(/form_(\w+)\[\]=\{([\d,]+)\}/g),
 m=>[m[1],Buffer.from(m[2].split(',').map(Number))]));
const battle=back=>initializedBattle(data,{formation:3,rows:[0,1,0,1],terrain:0,back}).m;
let formChecks=0,casts=0,waits=0,cells=0;
for(const back of [0,1])for(const magic of [8,13]){
 const m=battle(back),c=m.c,frames=[],step=c.step.bind(c);
 let start;
 c.m[0x7e]=128;c.m[0xb8]=0;c.m[0x7e9d]=magic;
 c.step=function(){
  if(this.pc===0xbe01&&this.banks[1]===0x33)start=this.m.slice(0x7dd7,0x7dd9);
  if(this.pc===0xbe17&&this.banks[1]===0x33)frames.push(Buffer.from(this.m.subarray(0x200,0x204)));
  step();
 };
 const type=c.m[0x7da7],before=c.m[0x7dd3+type];
 m.call(0xafe7);
 check(type<4&&c.m[0x7da7]===255&&c.m[0x7dd3+type]===before+1,'BAEE counts the removed monster once');
 check(frames.length===16&&frames[0].every(v=>v===240),'BE17 cadence');
 for(let t=0;t<15;t++){
  const toad=magic===8,dx=toad&&t>=8?8:t+1,dy=toad?arrays.dy.subarray(0,dx).reduce((a,b)=>a+b,0):0;
  const o=Buffer.from([start[1]+dy,toad?arrays.steps[dx-1]:73+((t>>2)&1),back?67:3,back?247-start[0]+dx:start[0]-dx]);
  check(o.equals(frames[t+1]),'BE4E raw frame '+[back,magic,t]);formChecks++;
 }
 check(arrays[magic===8?'toad':'mini'].equals(nativePartyTiles(m.ppu.bytes.subarray(0x1490,0x14b0))),'AFE7 CHR');
 check(arrays.palette.equals(cgbPalette(m.ppu.bytes.subarray(0x3f1c,0x3f20))),'BE01 palette');
}

// Reconstruct each source half through the runtime lookup. Empty halves
// must actually be transparent and no colored cell may become a hole.
function verifyFrame(m,spell,enemy,back,{code,vertical}){
 const r=resident.records[spell],bank=resident.banks[r.bank-66],o=Buffer.from(m.c.m.subarray(0x200,0x2a0));
 if(enemy)o.set(m.c.m.subarray(0x2a0,0x300));
 let ptr=r.offset+10;
 for(let i=0;i<r.frames&&bank[ptr]!== (code&127);i++)ptr+=19;
 check(ptr<r.patterns&&bank[ptr]===(code&127),'B711 frame lookup '+spell);
 const tiles=nativePartyTiles(m.ppu.bytes.subarray(0x1490,0x1690));
 for(let cell=0;cell<36;cell++){
  const pair=bank[ptr+1+Math.floor(cell/12)*6+cell%6],half=Math.floor(cell/6)&1;
  const tile=o[cell*4+1],flags=o[cell*4+2],flip=(code>>7)^enemy^back;
  check(!tile||(tile>=73&&tile<105),'B7AD tile bounds');
  for(let y=0;y<8;y++)for(let plane=0;plane<2;plane++){
   let b=tile?tiles[(tile-73)*16+((flags&128)?7-y:y)*2+plane]:0;
   if(flip^((flags>>6)&1)){
    b=((b&85)<<1)|((b>>1)&85);b=((b&51)<<2)|((b>>2)&51);b=((b&15)<<4)|(b>>4);
   }
   const got=pair===255?0:bank[r.patterns+pair*32+half*16+(vertical?7-y:y)*2+plane];
   check(b===got,'B7AD pair mismatch '+[spell,code,cell,y,plane]);
  }
  cells++;
 }
}
for(let spell=0;spell<56;spell++){
 if(spell%7===6)continue;
 const magic=p[spell*8+6],prop=p[spell*8+5];
 if([7,8,13].includes(magic))check(prop&32,'Single-target form or Brak2');
 for(const hit of magic===5?[0,128]:[128]){
  const enemy=prop&128?0:1,back=spell&1,actor=spell%4,special=magic>=1&&magic<=4;
  const seq=special?null:magicSequenceReference(data,spell,magic===5&&hit?16:0);
  const m=battle(back),c=m.c;
  m.call(0xb469);m.call(0xb304);m.call(0xafd8);
  c.m[0x7e88]=spell;c.m[0x7e9d]=magic;c.m[0x7e9a]=enemy?64:0;
  c.m[0x7e99]=c.m[0x7e89]=128;c.m[0x7e9b]=hit;
  c.m[0x52]=c.m[0xcc]=c.m[0x7eb8]=c.m[0xc9]=0;
  c.m[0xca]=sounds[spell];c.x=c.m[0x95]=actor;c.m[0x7e98]=128>>actor;
  const step=c.step.bind(c),calls={};
  const probes=new Set([0xb276,0xb7ad,0xb70e,0xb0e6,0xb10d,0xb129,0xb50e,0xb404,0xb471,0xb994,0xba8d]);
  c.step=function(){
   if(this.banks[1]===0x33&&probes.has(this.pc)){
    const n=calls[this.pc]||0;calls[this.pc]=n+1;
    if(this.pc===0xb7ad&&!(n&3))verifyFrame(m,spell,enemy,back,seq.events[n>>2]);
    if(this.pc===0xba8d&&!n){
     const chr=nativePartyTiles(m.ppu.bytes.subarray(0x1490,0x1530));
     for(const [i,k] of [0,2,1,3,4,6,5,11,7,9,8,10].entries()){
      const tile=slide.slide_cells[k],bytes=tile?chr.subarray((tile-73)*16,(tile-72)*16):Buffer.alloc(16);
      check(bytes.equals(slide.meteor_tiles.subarray(16*i,16*i+16)),'B9E6 Meteor cells');
     }
     check(slide.meteor_palette.equals(cgbPalette(m.ppu.bytes.subarray(0x3f1c,0x3f20))),'B9E6 Meteor palette');
    }
   }
   step();
  };
  m.call(0xb15e);
  check((calls[0xb276]||0)===(special?0:1),'B276 projectile '+spell);
  const white=original.records[spell][520]&128;
  check((calls[0xb0e6]||0)+(calls[0xb10d]||0)+(calls[0xb129]||0)===(white?64:44),'B09B charge '+spell);
  if(seq){
   check(calls[0xb7ad]===seq.waits&&calls[0xb70e]===1,'B7AD waits '+spell);
   waits+=seq.waits;
  }else if(magic===1)check(calls[0xb404]===60&&calls[0xb471]===48,'B385 spiral');
  else if(magic===2)check(calls[0xb994]===1,'B994 quake');
  else if(magic===3)check(calls[0xba8d]===64,'B9E6 meteor');
  else check(calls[0xb50e]===31,'B48D drain');
  casts++;
 }
}
check(casts===50&&formChecks===60,'48 ordinary spells plus Life misses');
console.log(JSON.stringify({casts,formChecks,waits,cells}));

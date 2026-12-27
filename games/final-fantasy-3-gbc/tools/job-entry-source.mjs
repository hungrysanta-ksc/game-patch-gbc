// First command after a field job change. Start with the pre-walk save,
// never infer a job, spell school or weapon from the battle under test.
import {check} from './source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {segment} from './state-source.mjs';
import {livePartyAssets} from './live-party-source.mjs';
import {liveUiAssets} from './battle-live-ui.mjs';
import {screen} from './battle-screen.mjs';
import {menuArt} from './field-menu-source.mjs';

const buf=h=>Buffer.from(h,'hex');
const four=fn=>Array.from({length:4},(_,i)=>fn(i));
function match(actual,expected,label){
 check(actual.length===expected.length,label+' size');
 const at=expected.findIndex((v,i)=>actual[i]!==v);
 check(at<0,label+' at byte '+at);
}

export function jobEntryOriginal(rom,state,{seed,formation}){
 check(state.length===1024&&Number.isInteger(seed)&&seed>=0&&seed<256&&
  Number.isInteger(formation)&&formation>=0&&formation<512,'Invalid first battle input');
 const c=battleCpu(rom),m=c.m;
 m.set(state,0x6000);
 // Same FC27 boundary as encounterEntryOriginal. Run the actual A02A count
 // rolls and slot assignment before the algorithm bank consumes more RNG.
 m.fill(0,0,256);c.a=seed;c.p&=254;c.call(0xfc27);
 m[0x7ced]=formation;m[0x7cee]=formation>>8;
 c.call(0xa02a);c.call(0x9faa);c.call(0xa31f);c.call(0xb909);
 segment(c,0x9f46,0x9f57);
 c.banks=[0x34,0x35,0x3e,0x3f];m[0x7cf6]=0x1a;
 // 9CE3 dispatches through FDF3 to 31/A400, 87BE tests the levels,
 // 9474/9D06 normalize status, then AA16 updates all four equipment rows.
 c.call(0x9ce3);
 // 8074..808B. Capture before the automatic enemy round on 80 / 88.
 check(!(m[0x7ed8]&32),'Unexpected cannon before first input');
 c.call(0x81c3);
 if(!(m[0x78ba]&1))c.call(0x801a);
 const commands=four(i=>{
  m[0x52]=i;c.call(0xa541);
  segment(c,0x9a69,0x9a98); // job -> 9B21 -> 7400, before text rendering
  return [...m.subarray(0x7400,0x7404)];
 });
 return {first:m[0x78ba],state:Buffer.from(m.subarray(0x6000,0x6400)),records:Buffer.from(m.subarray(0x7575,0x7875)),
  counts:Buffer.from(m.subarray(0x7d6f,0x7d73)),type:m[0x78c3],normalized:Buffer.from(m.subarray(0x78bb,0x78c3)),
  rng:Buffer.from([(seed&2)>>1,...m.subarray(0x15,0x18)]),commands};
}

export function verifyJobEntry(rom,state,entry,open){
 const ref=jobEntryOriginal(rom,state,entry);
 check((ref.first&128?open.label==='job-ambush':open.label==='job-open'&&open.mode===1)&&
  open.turn===1&&!entry.boss,'Expected opening menu');
 check(ref.type===entry.type&&ref.counts.equals(buf(entry.counts)),'Original encounter mode or counts');
 // 88A4 toggles the low row bit in both NES copies. Our permanent
 // field rows stay intact. Compare them after undoing exactly that
 // temporary toggle and check the reversed battle copy below.
 const field=Buffer.from(ref.state);
 if(ref.type===0x88)for(let i=0;i<4;i++)field[527+64*i]^=1;
 match(buf(entry.party),field,'Entry field records');
 match(buf(open.canonical),field,'Command field records');
 match(buf(open.records).subarray(0,768),ref.records,'First battle records');
 match(buf(open.rng),ref.rng,'First enemy actions RNG');
 const vram=buf(open.screen.vram),patterns=livePartyAssets(rom).live_party_patterns;
 return four(actor=>{
  const c=ref.state.subarray(256+64*actor),e=c.subarray(256),r=ref.records.subarray(actor*64);
  const s=ref.normalized[actor*2],job=c[0],variant=s&4?44:s&1?45:s&128?job+22:job;
  match(vram.subarray(16+224*actor,16+224*(actor+1)),
   patterns.subarray(224*variant,224*(variant+1)),'AA00 actor '+actor+' CHR');
  return {actor,job,level:r[0]+1,rank:r[15]+1,progress:c[17],gear:[e[0],e[1],e[2],e[3],e[5]],
   base:[...c.subarray(18,23)],stats:[...c.subarray(23,28)],mp:[...r.subarray(7,15)],
   maxMp:Array.from({length:8},(_,j)=>c[49+2*j]),attack:[r[25],r[30]],defense:r[35],commands:ref.commands[actor]};
 });
}

// Rebuild the two overlapping command frames. Special jobs use the regional
// glyph namespace. The monster label table is not part of this panel.
function commandPanel(ui,commands){
 const panel=Buffer.from(ui.menuBox);
 for(const [row,cmd] of commands.entries()){
  const d=cmd*5,len=ui.menuLabels[d];
  check(len>0&&len<=4,'Missing command label '+cmd);
  let x=20;
  for(let i=0;i<len;i++){
   const id=ui.menuLabels[d+1+i],glyph=(id<128?id:ui.glyphCount+id-128)*16;
   for(let y=0;y<8;y++)for(let dx=0;dx<8;dx++){
    if(!(ui.glyphs[glyph+2*y]&ui.glyphs[glyph+2*y+1]&(128>>dx)))continue;
    const j=14*(5+row*8+y)+((x+dx)>>3)*2,mask=128>>((x+dx)&7);
    panel[j]|=mask;panel[j+1]|=mask;
   }
   x+=ui.advances[id];
  }
 }
 return panel;
}
function rgb15(c){
 const r=c&31,g=c>>5&31,b=c>>10;
 return Buffer.from([Math.min(240,(r*26+g*4+b*2)>>2),Math.min(240,(g*24+b*8)>>2),Math.min(240,(r*6+g*4+b*22)>>2)]);
}
export async function verifyJobCommandWindows(rom,local,summary,shots){
 check(summary.length===4,'Four command panels');
 const ui=await liveUiAssets(rom,local.text,{items:true,journey:true,worldRoute:true,region:0,pairedMonsters:new Set()});
 const colors=four(i=>rgb15(ui.palette.readUInt16LE(2*i))),handTiles=menuArt(rom).hand;
 for(const [actor,r] of summary.entries()){
  const q=shots.find(t=>t.label==='job-command-'+actor);
  check(q?.mode===1&&buf(q.ui)[0]===actor&&r.actor===actor&&r.commands.length===4,'Missing command panel '+actor);
  const row=buf(q.menu)[11],oam=buf(q.screen.oam);
  check(row<4&&oam.length===160,'Command row or OAM');
  match(buf(q.screen.vram).subarray(89*16,93*16),handTiles,'Command hand tiles '+actor);
  const hand=[];
  for(let j=0;j<160;j+=4)if(oam[j+2]>=89&&oam[j+2]<=92)hand.push(...oam.subarray(j,j+4));
  match(Buffer.from(hand),Buffer.from(four(i=>[120+8*(row+(i>>1)),12+8*(i&1),89+i,3]).flat()),'Hand on command '+actor);
  // Inspect the published tilemap under the hand, including all four rows.
  const bg=screen({...q.screen,oam:'00'.repeat(160)}),p=commandPanel(ui,r.commands);
  for(let y=2;y<40;y++)for(let x=0;x<56;x++){
   const j=y*14+2*(x>>3),mask=128>>(x&7),color=(p[j]&mask?1:0)|(p[j+1]&mask?2:0);
   const at=((104+y)*160+x)*3;
   check(bg.subarray(at,at+3).equals(colors[color]),'Command panel '+actor+' at '+x+','+(104+y));
  }
 }
 return {windows:4,pixels:4*56*38};
}

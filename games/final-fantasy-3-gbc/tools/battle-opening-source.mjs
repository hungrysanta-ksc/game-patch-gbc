import {cgbPalette} from './field-source.mjs';
import {convertTiles} from './map-assets.mjs';
import {check} from './source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {segment} from './state-source.mjs';
import {contextReference} from './battle-context-source.mjs';
import {offset} from './render-budget-source.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
export const openingSize=712,openingCore=705;
export const openingEvent={graphics:1,clear:2,message:3,close:4,button:5,wait:6,select:7,caller:8,victory:9,auto:10,item:11};
const select=(c,p)=>{c.banks=[p*2,p*2+1,62,63];},ret=c=>{c.pc=((c.pop()|(c.pop()<<8))+1)&65535;};
export function openingScript(rom){const at=rom.readUInt16LE(offset(0x34,0x950d+3*2)),bytes=rom.subarray(offset(0x34,at),offset(0x34,at)+7);check(bytes.equals(Buffer.from([9,11,12,14,10,4,255])),'Supported original cannon action script');return {at,bytes};}
// Original collector -> A50B -> entire action script -> A458 -> collector.
// Text/PPU consumers are explicit yield boundaries. The graphics adapter runs
// original metadata routines; it does not claim to execute raster/OAM/audio.
export function openingReference(rom,input,{shortWait=false,graphicsMachine,onRequest}={}){
 openingScript(rom);check(input.length===openingSize,'Opening ABI');const c=graphicsMachine?.c??battleCpu(rom,0x1a),initial=Buffer.from(input),view=contextReference(rom);select(c,0x1a);
 c.m.set([0,0x61,0,0x62,0x75,0x75],0x57);c.m[0x7cf6]=0x17;c.m[0x52]=0;
 const fields=[[1,26],[2,30],[35,38],[44,46],[63,50]];
 c.m.set(initial.subarray(2,6),0x78cf);c.m.set(initial.subarray(6,10),0x7ac3);c.m.set(initial.subarray(22,26),0x7e0f);c.m.set(initial.subarray(42,46),0x7ce4);c.m[0x7be1]=initial[54];
 for(let i=0;i<4;i++){const a=0x7575+i*64;c.m.set(initial.subarray(10+i*3,13+i*3),a+46);for(const[o,f]of fields)c.m[a+o]=initial[f+i];const s=Buffer.alloc(8);s[0]=initial[26+i];s[1]=initial[30+i];initial.set(view(2,s).state,633+i*8);}
 c.call(0x9d06);c.m.set(c.m.subarray(0x78bb,0x78c3),0x7d9b);
 c.m.set(initial.subarray(55,567),0x7675);c.m.set(initial.subarray(567,599),0x7e4f);c.m.set(initial.subarray(599,631),0xe0);c.m[0x7ec2]=initial[631];c.m[0x7e9a]=initial[632];
 for(const [at,n,len]of [[665,0x7da7,8],[673,0x7daf,8],[681,0x7ec4,8],[689,0x7dd3,4],[693,0x7dce,4]])c.m.set(initial.subarray(at,at+len),n);
 c.m[0x7dd2]=initial.subarray(693,697).reduce((a,b)=>a+b,0);c.m[0x7ed8]=initial[697];c.m[0x78ba]=initial[698];c.m[0x7cf3]=initial[699];c.m[0x78d3]=initial[700];c.m[0x6010]=initial[701];c.m[0x78da]=initial[702];c.m[0x78ee]=initial[703];c.m[0x7e6f]=initial[704];c.m[0x7ee1]=255;c.m.fill(255,0x78d6,0x78da);
 const rows=[];let terminal=false,steps=0;
 function snapshot(kind,value,phase=0){const s=Buffer.from(initial.subarray(0,openingCore));s[0]=c.m[0x52];s[1]=phase;s.set(c.m.subarray(0x78cf,0x78d3),2);s.set(c.m.subarray(0x7ac3,0x7ac7),6);s.set(c.m.subarray(0x7e0f,0x7e13),22);s.set(c.m.subarray(0x7ce4,0x7ce8),42);s[54]=c.m[0x7be1];
  for(let i=0;i<4;i++){const a=0x7575+i*64;s.set(c.m.subarray(a+46,a+49),10+i*3);for(const[o,f]of fields)s[f+i]=c.m[a+o];s[34+i]=c.m[0x78bb+i*2];}
  s.set(c.m.subarray(0x7675,0x7875),55);s.set(c.m.subarray(0x7e4f,0x7e6f),567);s.set(c.m.subarray(0xe0,0x100),599);s[631]=c.m[0x7ec2];s[632]=c.m[0x7e9a];
  for(const [at,n,len]of [[665,0x7da7,8],[673,0x7daf,8],[681,0x7ec4,8],[689,0x7dd3,4],[693,0x7dce,4]])s.set(c.m.subarray(n,n+len),at);
  s.set([c.m[0x7ed8],c.m[0x78ba],c.m[0x7cf3],c.m[0x78d3],c.m[0x6010],c.m[0x78da],c.m[0x78ee],c.m[0x7e6f]],697);
  const buttons=kind===5?1:kind===6&&shortWait?1:0;rows.push({kind,value,buttons,state:s});onRequest?.(rows.at(-1),c);c.m[0x12]=buttons;
 }
 function graphicsMetadata(id){const banks=c.banks.slice();select(c,0x17);
  if(id===0){segment(c,0xad78,0xad7b);c.call(0xb909);}
  if(id===10){c.a=c.m[0x7e];c.call(0xbaee);segment(c,0xbaa2,0xbab7);c.call(0xb909);}
  if(id===11){c.a=c.m[0x7e];segment(c,0xb959,0xb96f);c.call(0xb909);}
  c.banks=banks;
 }
 let insideGraphics=false;const step=c.step.bind(c);c.step=function(){
  if(insideGraphics){step();return;}
  if(this.pc===0xfa0e){const id=this.a;if(id!==19){snapshot(1,id);if(graphicsMachine){insideGraphics=true;graphicsMachine.call(0xfa0e);insideGraphics=false;}else graphicsMetadata(id);}ret(this);return;}
  if(this.pc===0x8f0b){snapshot(2,0);ret(this);return;}
  if(this.pc===0x9253){snapshot(3,this.m[0x78da]);ret(this);return;}
  if(this.pc===0x8e14){snapshot(4,this.a);ret(this);return;}
  if(this.pc===0x8185){const addr=this.m[0x100+((this.s+1)&255)]|(this.m[0x100+((this.s+2)&255)]<<8);if(addr===0x9461)snapshot(6,1);ret(this);return;}
  if(this.pc===0xfbaa){const addr=this.m[0x100+((this.s+1)&255)]|(this.m[0x100+((this.s+2)&255)]<<8);if(addr===0x9925)snapshot(5,0);ret(this);return;}
  if([0x9d9e,0x9ba2,0x9a69,0xa609,0x966a].includes(this.pc)){ret(this);return;}
  if(this.pc===0xa44a){snapshot(8,0,1);terminal=true;return;}
  if(this.pc===0x993f){snapshot(8,0);terminal=true;return;}
  if(this.pc===0xa66c){snapshot(10,this.m[0x52],2);terminal=true;return;}
  if(this.pc===0x9ae7){snapshot(11,this.m[0x52],3);terminal=true;return;}
  if(this.pc===0x9945){snapshot(7,this.m[0x52]);terminal=true;return;}
  if(this.pc===0x811c){snapshot(9,64);terminal=true;return;}
  step();
 };
 c.pc=0x81a0;c.push(0x98);c.push(0x6b);while(!terminal){check(++steps<200000,'Opening instruction budget '+c.pc.toString(16));c.step();}return rows;
}
export function fullOpeningReference(rom,{hp=500,status=[128,64,32,0],back=false,capture,onRequest,onSetup,health,speed=8}={}){
 const {m}=initializedBattle(rom,{formation:3,back,rows:[0,1,0,1],terrain:0,partyStatus:status,capture});
 const sounds=[],write=m.c.write.bind(m.c);m.c.write=(a,v)=>{if(a===0x7f49)sounds.push({request:v,boundary:m.waits.length});write(a,v);};
 const state=openingSeed(rom,{status,hp,speed,cannon:false}),types=Buffer.from(m.c.m.subarray(0x7da7,0x7daf));
 state.set(types,665);state.set(types,673);state.fill(0,693,697);for(let i=0;i<8;i++){state[56+i*64]=types[i]===255?128:0;state[681+i]=types[i]===255?128:0;if(types[i]<4)state[693+types[i]]++;}
 state[697]=32;state.set(contextReference(rom)(3,state.subarray(55,633)).state,55);
 if(health)for(let i=0;i<4;i++)for(let j=0;j<2;j++){const at=0x7578+i*64+j*2;m.c.m[at]=health[i][j]&255;m.c.m[at+1]=health[i][j]>>8;}
 onSetup?.(m);m.begin();const trace=openingReference(rom,state,{graphicsMachine:m,onRequest});m.finish();
 return {state,trace,boundaries:m.waits,sounds,scope:'Full original graphics consumers with virtual PPU transfers; text/input intercepted, no actual raster/audio'};
}
export function openingSeed(rom,{cannon=true,status=[0,0,0,0],hp=500,mask=255,speed=4,first=0,turn=0}={}){
 const s=Buffer.alloc(openingSize);s.fill(255,2,10);s.set(status,26);s[54]=255;s.fill(255,665,681);s.fill(128,681,689);
 for(let i=0;i<8;i++){const live=mask&(128>>i),at=55+i*64;s[at]=20;s[at+1]=live?0:128;s[at+44]=128|i;s.writeUInt16LE(hp,at+3);s.writeUInt16LE(hp,at+5);if(live){s[665+i]=s[673+i]=i%4;s[681+i]=0;s[693+i%4]++;}}
 if(cannon){const ref=contextReference(rom)(3,s.subarray(55,633));s.set(ref.state,55);}s[697]=cannon?32:0;s[698]=first;s[699]=turn;s[701]=speed;s[702]=255;return s;
}
export function openingCases(rom){const cases=[];const add=(name,options,edit,shortWait=false)=>{const state=openingSeed(rom,options);edit?.(state);cases.push({name,state,shortWait});};
 for(const cannon of [false,true])for(const status of [[0,0,0,0],[128,64,32,8],[128,128,128,128],[64,64,64,64]])for(const hp of [1,250,312,313,500])for(const speed of [0,4,8])add('entry-status-hp-speed',{cannon,status,hp,speed});
 for(let mask=0;mask<256;mask++)add('death-slots',{mask,hp:1,speed:8});
 for(const first of [0,1,128,136])for(const turn of [0,1])add('surprise-reentry',{cannon:false,first,turn});
 for(const status2 of [1,32,64,128])add('automatic-boundary',{},s=>{s[30]=status2;s[10+1]=128;});
 add('inventory-return',{},s=>s[50]=0xa6);add('short-message',{speed:0},null,true);
 for(const old of [0,254,255])add('reward-wrap',{hp:1,speed:8},s=>s.fill(old,689,693));
 for(const alive of [0,1,2,3])add('first-living',{status:[128,128,128,128],hp:500},s=>s[26+alive]=0);
 return cases;
}
export function openingFixtures(rom){const cases=openingCases(rom),chunks=[],counts={};let events=0;
 for(const row of cases){const trace=openingReference(rom,row.state,row),n=Buffer.alloc(2);n.writeUInt16LE(trace.length);chunks.push(row.state,n);for(const r of trace)chunks.push(Buffer.from([r.kind,r.value,r.buttons]),r.state);events+=trace.length;counts[row.name]=(counts[row.name]||0)+1;}
 return {bytes:Buffer.concat(chunks),cases:cases.length,events,counts,negativeOffset:openingSize+2+3,script:openingScript(rom)};
}

// 32/84C9 uses one projectile, four pointer-selected blast shapes,
// two OBJ palettes, and the same 87AD color wheel for BG 0 and 1.
// Observe the mapper/PPU transfer, never link a captured OAM sequence.
export function cannonResources(rom){
 openingScript(rom);
 let active=false,tiles,shot,blast,angle=[],sounds=[],rolls=[],waits=0;
 fullOpeningReference(rom,{
  onRequest:e=>{active=e.kind===1&&e.value===36;},
  onSetup:({c})=>{
   const step=c.step.bind(c),write=c.write.bind(c);
   c.step=function(){
    if(active&&this.pc===0x8507&&this.banks[0]===50)angle.push(this.m[0x8d]);
    if(active&&this.pc===0xfbef)rolls.push([this.x,this.a]);
    step();
   };
   c.write=(a,v)=>{if(active&&a===0x7f49)sounds.push(v);write(a,v);};
  },
  capture:(b,c,p)=>{
   if(!active||b.reason!=='before-NMI-wait')return;
   waits++;
   if(c.m[0x201]===0x4d){
    tiles=convertTiles(p.bytes.subarray(0x1390,0x1510));
    shot=cgbPalette(p.bytes.subarray(0x3f1c,0x3f20));
   }
   if(c.m[0x201]===0x45)blast=cgbPalette(p.bytes.subarray(0x3f1c,0x3f20));
  }
 });
 check(tiles?.length===384&&shot&&blast&&angle.length===32&&waits===105&&sounds.join()==='128','84C9 projectile and explosion transfers');
 check(rolls.length===34&&rolls.every((r,i)=>r.join()===(i&1?'47,111':'16,128')),'8608 random operands');
 const shapes=[],indices=[];
 for(let i=0;i<4;i++){
  const t=offset(50,rom.readUInt16LE(offset(50,0x8f8f)+i*2)),n=i?16:4;
  check(rom[t+n*4]===255,'85B7 terminator');
  indices.push(shapes.length);
  for(let j=0;j<n*4;j+=4){
   const [y,tile,attr,x]=rom.subarray(t+j,t+j+4);
   check(tile>=1&&tile<=20&&(attr&63)===3&&x<=24&&y<=24,'85B7 blast shape');
   shapes.push(y,x,222+tile,3|((attr&192)>>1));
  }
 }
 const ball=rom.subarray(offset(50,0x91d7),offset(50,0x91d7)+16);
 check([...ball].join()==='255,0,0,0,255,0,0,8,7,0,0,0,7,0,0,8','848E projectile quadrant order');
 const wheel=Buffer.concat(Array.from({length:4},(_,i)=>cgbPalette([15,...[0,1,2].map(j=>6+16*((i+j)&3))])));
 return {tiles,shot,blast,angle:Buffer.from(angle),shapes:Buffer.from(shapes),indices:Buffer.from(indices),wheel};
}
export function cannonHeader(rom){
 return Object.entries(cannonResources(rom)).map(([key,b])=>'static const uint8_t cannon_'+key+'[]={'+[...b]+'};\n').join('');
}

// Independent verification of 807E and 84C9. Draw all four original
// quadrants and every explosion part before 8511/8544 clear the shadow.
export function cannonReference(rom,entry,party){
 const {formation,counts,table,rng}=entry;
 check(!entry.first&&!entry.type,'87BE vehicle excludes surprise');
 const {m}=initializedBattle(rom,{formation,counts,back:false,rows:[0,0,0,0],terrain:0,partyState:party});
 const c=m.c;
 c.banks=[52,53,62,63];c.m[0x7cf6]=26;c.m.set(table,0x7be3);c.m.set(rng.subarray(1),0x15);c.call(0xa487);
 const numbers=Buffer.from(c.m.subarray(0x7e4f,0x7e6f)),records=Buffer.from(c.m.subarray(0x7675,0x7875));
 const counters=Buffer.from(c.m.subarray(0x15,0x18));
 let active=false,hash=0,objects=0,frames=0,after;
 fullOpeningReference(rom,{
  onRequest:(e,cpu)=>{
   if(active)after=Buffer.from(cpu.m.subarray(0x15,0x18));
   active=e.kind===1&&e.value===36;
   if(active){cpu.m.set(table,0x7be3);cpu.m.set(counters,0x15);}
  },
  onSetup:({c:cpu})=>{
   const step=cpu.step.bind(cpu);
   cpu.step=function(){
    if(active&&this.banks[0]===50&&(this.pc===0x850a||this.pc===0x853d)){
     const parts=[],page=Buffer.alloc(64);
     for(let i=512;i<576;i+=4){
      const [y,t,a,x]=this.m.subarray(i,i+4);if(y<152)parts.push({x,y:y+1,a,t});
     }
     check(parts.length===4||parts.length===16,'Full cannon shape');
     const xs=parts.map(v=>v.x),ys=parts.map(v=>v.y),x=Math.min(...xs),y=Math.min(...ys);
     const w=Math.max(...xs)-x+8,h=Math.max(...ys)-y+8;
     const dx=Math.floor(x*(120-w)/(256-w))-x,dy=Math.floor(y*(102-h)/(152-h))-y;
     for(const [i,v]of parts.entries())page.set([v.y+16+dy,v.x+8+dx,v.t+166,(v.a&3)|((v.a&192)>>1)],i*4);
     for(const v of page)hash=(Math.imul(hash,33)+v)>>>0;
     frames++;objects+=parts.length;
    }
    step();
   };
  }
 });
 check(frames===96&&after[0]===((counters[0]+34)&255),'84C9 duration and RNG 0 calls');
 return {frames,hash,objects,numbers,records,counters,after};
}

// E39E / 9319 select the final approach. Stop D219 at the actual F7
// handoff. An unwinnable fight cannot advance the field program counter.
import {check} from './source.mjs';
import {summitTrigger,runSummitEvent,actorPositions} from './tower-mirror-source.mjs';
import {segment,stateCpu} from './state-source.mjs';

export function finalTrace(data,g,state){
 const c=summitTrigger(data,g,state,217,16,7),m=c.m,sites=[];
 const gate=[101,102].find(id=>data.readUInt16LE(0x58610+id*2)===m[0x72]+256*m[0x73]);
 check(gate&&m[0x6c],'Final approach event');
 const scene=runSummitEvent(data,g,c,gate,(pc,formation)=>{
  sites.push({pc,formation,state:Buffer.from(m.subarray(0x6000,0x6400))});
  return false;
 });
 check(sites.length===1&&scene.pc===sites[0].pc,'Final F7 handoff');
 return {...scene,sites,state:sites[0].state,formation:sites[0].formation,gate};
}

// Resume at the first FA following DC, using the party after F5 AF.
// D219 remains active through the room exchange. B17C continues during
// the leader's C2 steps, while the event PC waits for the last pixel.
export function finalReunion(data,g,state){
 const c=stateCpu(data),m=c.m,pages=[],pc=()=>m[0x72]+256*m[0x73]-0x8000;
 m.set(state,0x6000);m[0x78]=3;m[0x48]=217;m[0x6c]=1;m[0x72]=0x4e;m[0x73]=0xaf;
 c.call(0xd219);
 const map=m[0x700],id=256+map,p=g.properties[id];
 check(m[0xab]===128&&map===254&&pc()===0x2f50,'FA FE reunion entry');
 m[0x48]=map;m.set(p,0x780);m.set(g.layout[g.selection[id][0]],0x7400);
 for(const addr of [0x918a,0xb2fd]){c.banks=[58,59,62,63];c.call(addr);}
 c.banks=[60,61,62,63];c.call(0xe8ce);
 check(m[0x7f42]===1,'E8CE reunion song');
 const audio=[[7,19],[2,m[0x7f43]]],actors=()=>actorPositions(m.subarray(0x7000,0x70c0));
 const x=p[0]&31;let y=p[1]&31;
 for(let t=0;t<1024&&pc()!==0x2f75;t++){
  c.banks=[60,61,62,63];m[0xab]=m[0x76]=m[0x20]=0;c.call(0xd219);
  check(m[0x6c]&&!m[0xab]&&!(m[0x20]&~4),'D219 reunion approach');
  if(m[0x76])pages.push({id:m[0x76],pc:pc(),map,hidden:m[0x7e]>>7,actors:actors()});
  const moving=m[0x20]===4;
  if(moving)y++;
  for(let i=0;i<(moving?16:1);i++){
   c.banks=[58,59,62,63];
   for(let a=0;a<192;a+=16)if(m[0x7000+a]){c.x=a;segment(c,0xb17c,0xb1ee);}
   m[0xf0]++;
  }
 }
 check(pc()===0x2f75&&data[0x58010+pc()]===0xcb,'Reunion CB boundary');
 return {map,pages,audio,pc:pc(),actors:actors(),position:[x,y]};
}

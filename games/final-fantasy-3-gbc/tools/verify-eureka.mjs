import {worldDoors} from './story-field-source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {stateCpu} from './state-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {check} from './source.mjs';

// D6/D7 update both the collision map and the displayed metatiles.
// Scope the replacement to this live visit, never the common layout.
export function passage241(data,g){
 const tiles=Buffer.from(g.layout[g.selection[497][0]]);
 for(const {op}of decodeEvent(data,data.readUInt16LE(0x58610+2*113)).commands){
  if(op!==214&&op!==215)continue;
  const cell=tiles.indexOf(op-214+91);
  if(cell<0)continue; // The same script can open two pairs on a different map.
  check(cell===13+32*(op-214+4),'Hidden passage metatile');
  tiles[cell]+=2;
 }
 check(tiles[13+4*32]===93&&tiles[13+5*32]===94,'Both hidden tiles opened');
 return tiles;
}

// F7 publishes the low formation byte. $78 selects the high page.
// Resolve the unconditional 92F3 script through the active actor, then
// walk to the cell immediately below that actor in the B2FD object list.
const routes={
 365:[237,154,64],366:[238,155,55],367:[239,156,54],final:[240,157,20],369:[240,158,56]
};
export function descentFor(data,supplied,mode){
 if(mode==='facilities')return {descent:eurekaRoute(data,supplied,241)};
 if(!Object.hasOwn(routes,mode))return null;
 const challenge=challengeFor(data,supplied,mode);
 const descent=eurekaRoute(data,supplied,challenge.map,[challenge.x,challenge.y]);
 return mode==='final'?{descent}:{descent,challenge};
}
function challengeFor(data,supplied,mode){
 const [map,npc,reward]=routes[mode];
 const ptr=0x50010+data.readUInt16LE(0x58410+2*npc),script=data[ptr+1];
 const commands=decodeEvent(data,data.readUInt16LE(0x58610+script*2)).commands;
 const formation=256+commands.find(o=>o.op===247).operand;
 check(data[ptr]===255&&formation===(mode==='final'?368:Number(mode))&&
  commands[0].op===246&&commands[0].operand===165&&
  commands.at(-2).op===246&&commands.at(-2).operand===reward,'NPC challenge and inventory reservation '+npc);
 const c=stateCpu(data),m=c.m;
 m.set(supplied,0x6000);m[0x78]=3;m[0x48]=map;
 m.set(data.subarray(0x5010+map*16,0x5020+map*16),0x780);
 c.banks=[58,59,62,63];c.call(0xb2fd);
 const slot=Array.from({length:12},(_,i)=>16*i).find(i=>m[0x7000+i]===npc);
 check(slot!==undefined,'Expected a visible guardian '+npc);
 const x=m[0x7002+slot],y=m[0x7003+slot]+1;
 const text=commands[1].op===240?768+data[ptr+2]:commands[1].operand;
 const end=commands.slice(2).find(o=>o.op===241).operand;
 return {formation,script,map,npc,slot,reward,x,y,text,end};
}
// E2AF resolves stairs from the ROM through 918A. The route to the
// pedestal is chosen with E3B4 at the current height. Never walk through
// treasure, another object or a different entrance.
function contextFor(data){
 return {g:makeMapAssets(data,{verify:false}).groups,doors:worldDoors(data,true)};
}
function eurekaRoute(data,supplied,goal,pedestal,{g,doors}=contextFor(data),start){
 const c=stateCpu(data),m=c.m;
 const floors=[231,232,236,237,238,239,240,241];
 const chain=start?[goal]:floors.slice(0,floors.indexOf(goal)+Number(!!pedestal));
 return chain.map((map,k)=>{
  const id=256+map,p=g.properties[id],tiles=g.layout[g.selection[id][0]],col=g.collision[p[0]>>5];
  const [, ,tx,ty]=map===goal?[3,map,...pedestal]:doors.find(([w,n,,,d])=>w===3&&n===map&&d===floors[k+1]);
  const [sx,sy]=start??[p[0]&31,p[1]&31];
  m[0x78]=3;m[0x48]=map;m.set(supplied,0x6000);
  m.set(p,0x780);m.set(tiles,0x7400);
  for(const pc of [0x918a,0xb2fd]){c.banks=[58,59,62,63];c.call(pc);}
  const blocked=new Set();
  for(let i=0x7000;i<0x70c0;i+=16)if(m[i])blocked.add(m[i+2]+32*m[i+3]);
  const seen=new Set(),queue=[[sx,sy,col[tiles[sy*32+sx]*2]&3,'']];
  for(const [x,y,z,path] of queue){
   const key=x+32*y+1024*z;if(seen.has(key))continue;seen.add(key);
   for(const [dx,dy,move] of [[0,-1,'U'],[0,1,'D'],[-1,0,'L'],[1,0,'R']]){
    const u=x+dx,v=y+dy;
    if(u<0||u>=32||v<0||v>=32||blocked.has(u+32*v))continue;
    const flags=col[2*tiles[u+v*32]];
    if(map===240&&u===14&&v===5){
     // The entrance has an E39E trigger directly before its stair.
     // Only the all-summons case changes the roster with event 12.
     const id=m[0x720+(m[0x500+tiles[u+v*32]]&15)];
     const ptr=0x50010+data.readUInt16LE(0x58890+id*2);
     m.set(data.subarray(ptr,ptr+64),0x7b00);
     c.banks=[60,61,62,63];c.call(0x9319);
     check(id===21&&m[0x6c]===((supplied[38]&7)===7?12:0),'9319 shop route');
     queue.push([u,v,0,path+move]);
    }else if(!(flags&128)){
     m[0xa5]=z;c.a=m[0x44]=flags;c.call(0xe3b4);
     if(c.p&1)continue;
     queue.push([u,v,m[0xa5],path+move]);
    }
    if(u===tx&&v===ty)return {map,path:path+move};
   }
  }
  throw Error('No path on Eureka map '+map);
 });
}

// Walk up through the entrance stairs (E2BC restores the parent door).
// Do not reverse the descent blindly. E3B4 tracks elevation, and the
// shop exit differs from its spawn. Reuse the decoded layouts only.
export function eurekaTour(data,state){
 const context=contextFor(data),{g,doors}=context,tour=[];
 const altar=challengeFor(data,state,'final');
 let point=[altar.x,altar.y];
 function go(map,target,action={}){
  const [step]=eurekaRoute(data,state,map,target,context,point);
  tour.push({...step,...action});point=target;
 }
 const door=(map,to)=>doors.find(([w,n,,,d])=>w===3&&n===map&&d===to).slice(2,4);
 function fight(id){
  const h=challengeFor(data,state,String(id));
  go(h.map,[h.x,h.y],{challenge:h});
 }
 go(240,door(240,241),{facilities:true});
 // Retrace the open D6/D7 passage from (30,5), then step south.
 tour.push({map:241,path:'L'.repeat(18)+'ULLLUU'+'D'.repeat(19)});
 point=door(240,241);
 fight(369);
 for(const [map,parent,id] of [[240,239],[239,238,367],[238,237,366],[237,236,365],[236,232],[232,231]]){
  if(id)fight(id);
  const p=g.properties[map+256];
  go(map,[p[0]&31,p[1]&31]);point=door(parent,map);
 }
 go(231,[15,5]);
 return tour;
}

// C6B9 / E39E and 3A/918A share one field state across the submerged
// gate and its children. Build joypad walks from the imported collision
// bytes. Only the destination cells below are chosen by the itinerary.
import {stateCpu,segment} from './state-source.mjs';
import {check} from './source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {originalTreasure} from './treasure-source.mjs';

const cells={
 122:[[122,21,13,124],[124,30,4],[124,25,9,122],
      [122,13,13,123],[123,7,4],[123,2,9,122],
      [122,16,8,130],[130,7,25],[130,1,25,122],[122,30,3,255]],
 133:[[133,4,26,134],[134,5,11],[134,30,13],[134,15,29],[134,11,12,133],[133,24,8,255]],
 224:[[224,4,2,225],[225,19,2,227],[227,17,15],[227,22,4],[227,20,4],
      [227,15,23,225],[225,30,10,224],[224,4,10,255]],
 west:[[224,4,2,225],[225,19,2,227],[227,13,15],[227,11,4],
       [227,15,23,225],[225,30,10,224],[224,4,10,255]]
};
const unpack=s=>Buffer.from(s,'hex');
const dirs=[['U',0,-1],['D',0,1],['R',1,0],['L',-1,0]];
function room(g,id){
 const k=256+id,p=g.properties[k],layout=g.layout[g.selection[k][0]],col=g.collision[p[0]>>5];
 return {spawn:[p[0]&31,p[1]&31],layout,col};
}
function walkTo({layout,col},start,x,y){
 const mask=(u,v)=>col[2*layout[u+32*v]];
 const seen=new Set(),queue=[[...start,mask(...start)&3,'']];
 for(const [a,b,z,walk] of queue){
  const code=(a+b*32)*4+z;
  if(seen.has(code))continue;
  seen.add(code);
  for(const [key,dx,dy]of dirs){
   const u=a+dx,v=b+dy;
   if(u<0||u>=32||v<0||v>=32)continue;
   const m=mask(u,v),k=m&7;
   if(u===x&&v===y&&(m&128)){
    const tile=layout[u+32*v];
    const action=tile===124?'chest':tile===113?'lock':'stair';
    return {walk,key,action,stop:[a,b]};
   }
   if(m&128||k===3||(z|k)===3)continue;
   queue.push([u,v,k>=4?z:k?z|k:0,walk+key]);
  }
 }
 throw Error('Unreachable depth cell '+[start,x,y]);
}
export function depthsPlan(data,target,west,keyFixture){
 check(!west||target===224,'West route is on 227');
 const {groups:g}=makeMapAssets(data,{verify:false}),parents=[];
 let current=target,at=room(g,current).spawn;
 const visits=keyFixture?[...cells[122].slice(0,3),cells[122].at(-1)]:cells[west?'west':target];
 const plan=visits.map(([map,x,y,next])=>{
  check(map===current,'Itinerary '+map);
  const area=room(g,map),{walk,key,action,stop}=walkTo(area,at,x,y);
  const name=action==='chest'?'box-'+map+'-'+x:'room-'+map+'-'+next;
  if(action==='chest')at=stop;
  else{
   const back=!area.col[2*area.layout[x+32*y]+1];
   if(back&&next!==255){
    const [id,pos]=parents.pop();check(id===next,'Parent of '+map);at=pos;
   }else if(next!==255){
    parents.push([map,[x,y]]);at=room(g,next).spawn;
   }else check(!parents.length&&back,'Outermost exit');
   current=next;
  }
  // Retrace two steps along the 130 chest corridor before heading back.
  // The shortest return route would reach the stairs before an encounter.
  const path=map===130&&action==='stair'?'LRLR'+walk:walk;
  return {map,x,y,walk:path,key,action:keyFixture&&next===124?'key':action,name,next:next??map,arrival:next===255?null:at};
 });
 check(current===255,'Return itinerary');
 return plan;
}

export function verifyDepths(data,plan,{locate,shot,sound,gate}){
 const {groups:g}=makeMapAssets(data,{verify:false});
 const state=label=>unpack(shot(label).state);
 const trace=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(r=>r.op+'/'+r.arg);
 const gear=state('equipped');
 check([144,102,123].every((id,j)=>gear[[514,576,705][j]]===id)&&
  state('inside').subarray(192,224).every(Boolean)&&
  [...gear.subarray(192,224)].filter(id=>!id).length===3,'Equipment from a full bag');
 let rev=2,prior='equipped';
 const parents=[];
 for(const {name,x,y,map,next,arrival,action}of plan){
  const effects=trace(prior,name);
  if(action==='chest'){
   const original=originalTreasure(data,state(name+'-before'),4,map,x,y,g);
   check(original&&original.battle===null&&original.tile===125&&
    original.state.equals(state(name))&&original.text===shot(name+'-text-0').text&&
    trace(name+'-before',name).filter(t=>t==='7/'+original.sound).length===1,'EA3D chest '+name);
  }else{
   rev++;
   const p=g.properties[map+256],t=g.layout[g.selection[map+256][0]];
   const back=!g.collision[p[0]>>5][2*t[32*y+x]+1];
   if(back){
    check(next===(parents.pop()??255)&&effects.includes('7/20'),'E2BC '+name);
   }else{
    const c=stateCpu(data),m=c.m;
    c.banks=[58,59,62,63];m.set(t,0x7400);m.set(p,0x780);m.fill(255,0x6040,0x6080);m[0x78]=4;
    c.call(0x918a);
    m[0x45]=m[0x500+m[0x7400+32*y+x]];segment(c,0xe2af,0xe2b9);
    check(m[0x48]===next&&effects.includes('7/19'),'E2AF '+name);
    parents.push(map);
   }
   if(action==='key'){
    const expected=Buffer.from(state('key-before'));
    const slot=expected.subarray(192,224).indexOf(152);
    check(slot>=0&&expected[224+slot]===1,'Magic Key in sorted bag');
    expected[192+slot]=expected[224+slot]=0;expected[33]|=64;
    check(shot('key-text-0').text===103&&expected.equals(state('key-after'))&&!(state(name)[33]&64)&&effects.includes('7/18'),'EAB0 key');
   }
   if(action==='lock'){
    const before=state(name+'-lock-text-0');
    if(next===124){
     const rejected=state('reject-text-0'),calls=trace('reject-text-0','thief');
     check(shot('reject-text-0').text===259&&!(rejected[33]&64),'E968 non-Thief');
     check(calls.length>0&&calls.length<=4,'Select presses');
     for(const request of calls){
      const c=stateCpu(data),m=c.m;
      m.set(rejected,0x6000);m[0x22]=1;m[0x42]=6;
      segment(c,0xe35b,0xf73d);
      check(request==='7/'+(m[0x7f49]&127),'F72C effect');
      rejected[14]=m[0x600e];
     }
     check(rejected.equals(state('thief')),'F72C only changes the displayed member');
    }
    check(before[256+before[14]]===8&&
     shot(name+'-lock-text-0').text===378&&(before[33]&64)&&!(state(name)[33]&64)&&
     effects.includes('7/18'),'E968 Thief '+name);
   }
  }
  locate(name,4,next,arrival??gate,rev);
  prior=name;
 }
 check(!parents.length,'Child maps returned');
}

import {check} from './source.mjs';
import {segment} from './state-source.mjs';
import {summitTrigger,runSummitEvent} from './tower-mirror-source.mjs';

function audience(data,g,state){
 const c=summitTrigger(data,g,state,204,7,11),m=c.m;
 check(m[0x7000]===175,'Xande is absent');
 c.a=m[0x7000];c.x=0x84;c.call(0xea04);
 c.banks=[60,61,62,63];c.call(0x92f3);c.call(0xc72c);
 return c;
}

// Stop D219 at the first F7. Do not predict the next encounter or
// perform the scripted revival when only the first battle was played.
export function xandeOpening(data,g,state){
 const c=audience(data,g,state);
 let site;
 const scene=runSummitEvent(data,g,c,172,(pc,formation)=>{
  site={pc,formation,state:Buffer.from(c.m.subarray(0x6000,0x6400))};
  return false;
 });
 check(site?.formation===371,'First F7 in event 172');
 return {...scene,site};
}

// F7 suspends D219 twice. Accept the state written by the battle engine
// at each return so B7B0/B881/B862 run on the actual fallen party.
export function xandeTrace(data,g,state,{afterXande,afterCloud}={}){
 const c=audience(data,g,state),m=c.m,sites=[];
 const snapshot=()=>Buffer.from(m.subarray(0x6000,0x6400));
 const scene=runSummitEvent(data,g,c,172,(pc,formation)=>{
  const outcome=[afterXande,afterCloud][sites.length];
  sites.push({pc,formation,state:snapshot()});
  if(outcome){check(outcome.length===1024,'F7 party size');m.set(outcome,0x6000);}
 });
 // D8F4 clears the transient spin bit after 64 draws during FC F0.
 check(m[0x602f]&64,'F2 7E after Cloud');
 for(let i=0;i<64;i++)segment(c,0xd8f4,0xd91d);
 check(!(m[0x602f]&64),'D8F4 spin end');
 const revived=snapshot();
 const step=summitTrigger(data,g,revived,204,7,7);
 step.m.set(m.subarray(0x7000,0x7180),0x7000);
 const gate=runSummitEvent(data,g,step,96);
 return {...gate,sites,revived,scene,pages:scene.pages,audio:scene.audio.concat(gate.audio)};
}

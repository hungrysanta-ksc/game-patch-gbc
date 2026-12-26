import {sourceParty,emptyParty} from './battle-party-source.mjs';
import {sourceCommandCast,Q,COMMAND_CAST_BYTES} from './battle-command-cast-source.mjs';
import {contextReference} from './battle-context-source.mjs';
import {commandCase} from './battle-command-source.mjs';
export const COLLECTION={fight:828,ui:1003,bag:1058,op:1122,args:1123,bytes:1126};
const K=COLLECTION;
export function collectionSeed(){const b=Buffer.alloc(K.bytes),r=commandCase();b.set(r.s);b.set(r.f,K.fight);b.set(emptyParty(),K.ui);b[K.ui+1]=255;return b;}
export function sourceCollection(rom,input){const b=Buffer.from(input),op=b[K.op],args=b.subarray(K.args),old=b.subarray(K.ui,K.bag);let p=Buffer.from(old);
 const reject=()=>({ok:0,state:Buffer.from(input)});
 if(b[816]||(op>6&&op!==9)||((!op||op===6)&&p[1]!==255))return reject();
 if(op===5? p[1]!==1:op&&op!==6&&(p[0]>=4||p[1]!==0))return reject();
 const project=()=>{const normalize=contextReference(rom);for(let i=0;i<4;i++){const at=i*64;for(const [off,f]of [[1,26],[2,30],[35,38],[44,46],[63,50]])p[f+i]=b[at+off];p.set(b.subarray(at+46,at+49),10+i*3);p[42+i]=b[K.fight+130+i];p[34+i]=normalize(2,Buffer.from([b[at+1],b[at+2],0,0,0,0,0,0])).state[2];}};
 const reservations=(actor)=>{const q=Buffer.alloc(COMMAND_CAST_BYTES);b.copy(q,0,0,828);b.copy(q,Q.bag,K.bag,K.op);q[Q.operation]=1;
  if(actor!==undefined)for(let i=0;i<4;i++)if(i!==actor)q[i*64+63]=0;
  const r=sourceCommandCast(rom,q);if(!r.ok)return false;
  r.state.copy(b,K.bag,Q.bag,Q.bag+64);
  for(let i=0;i<4;i++)if(actor===undefined||i===actor)r.state.copy(b,i*64+62,i*64+62,i*64+64);
  if(actor===undefined)b[K.fight+134]=r.state[Q.running];return true;
 };
 if(op===5){if(!reservations())return reject();p[54]=0;project();p[1]=5;}
 else{
  if(!op||op===6){p=emptyParty();p.fill(255,6,10);}project();if(op===6)p=sourceParty(rom,p,5);
  if(op===3){if(args[0]>=6)return reject();p=sourceParty(rom,p,3,Buffer.from([...args,0]));}
  else{
   if(op===9){
    const i=p[0],[id,mask,flags]=args;
    if(p[2+i]!==21||id>=56||(id%7===6?(mask||flags):!mask)||(flags&63)||(!(flags&128)&&(mask&15))||p[50+i]||!b[i*64+14-Math.floor(id/7)])return reject();
    p=sourceParty(rom,p,9,args);
   }
   if(op===2)p=sourceParty(rom,p,2);
   if(op===4){if(args[0]!==p[2+p[0]]||![4,5,6].includes(args[0]))return reject();p=sourceParty(rom,p,4,Buffer.from([...args,0]));}
   p=sourceParty(rom,p,1);
   if(p[1]===3){if(!reservations(p[0]))return reject();p[50+p[0]]=b[p[0]*64+63];p[1]=0;}
  }
  for(let i=0;i<4;i++){for(const[off,f]of [[35,38],[44,46],[63,50]])b[i*64+off]=p[f+i];p.copy(b,i*64+46,10+i*3,13+i*3);b[K.fight+130+i]=p[42+i];}
 }
 p.copy(b,K.ui);return {ok:1,state:b};
}
export function collectionCases(rom){const rows=[],add=(tag,b)=>{rows.push({tag,state:Buffer.from(b)});return sourceCollection(rom,b).state;};
 for(let v=0;v<256;v++){const b=collectionSeed();b[1]=v;b[66]=v;b[K.fight+130]=v;b[35]=7;add('entry-current-status-defense',b);}
 for(let v=0;v<256;v++){const b=collectionSeed();b[K.op]=6;for(let i=0;i<4;i++){b[i*64+1]=v;b[i*64+2]=(v+i*29)&255;b[i*64+35]=99;b[K.fight+130+i]=(v+i*73)&255;}add('turn-all-status-defense',b);}
 for(const used of [0,152,199])for(const equipped of [0,1])for(const qty of [0,1,255]){let b=collectionSeed();b[63]=used;b[62]=equipped;b[K.bag]=used;b[K.bag+32]=qty;add('entry-reservation-return',b);}
 // The fixture stream skips the live runtime banks. The host
 // cross-checks both spells in every slot, including the other diagonal.
 for(let actor=0;actor<4;actor++)for(const mp of [0,3]){
  const id=actor&1?43:37;
  const b=collectionSeed();b[K.ui]=actor;b[K.ui+1]=0;b[K.ui+2+actor]=21;b[actor*64+14-Math.floor(id/7)]=mp;
  b[K.op]=9;b.set([id,255,192],K.args);add('spell-selection',b);
  b[actor*64+11]=mp;b.set([27,0,0],K.args);add('summon-no-selector',b);
  b[K.args+1]=128;add('summon-reject-manual',b);
 }
 let b=add('sequence-begin',collectionSeed());
 const step=(op,args)=>{b[K.op]=op;b.set(args??[0,0,0],K.args);b=add('select-cancel-confirm-sequence',b);};
 step(3,[0,4,0]);step(4,[4,128,128]);step(2);step(3,[1,5,0]);step(4,[5,0,0]);
 for(let i=1;i<4;i++){step(3,[i===1?2:0,i===1?6:4,0]);step(4,[i===1?6:4,128,128]);}step(5);
 for(const actor of [0,1,3,4])for(const phase of [0,1,2,3,4,5,255])for(const op of [1,2,3,4,5,6]){const b=collectionSeed();b[K.ui]=actor;b[K.ui+1]=phase;b[K.op]=op;b.set([0,4,0],K.args);add('phase-guards',b);}
 for(const equipped of [0,1]){const b=collectionSeed();b[63]=199;b[62]=equipped;for(let i=0;i<32;i++){b[K.bag+i]=i+1;b[K.bag+32+i]=1;}add('full-bag-atomic-entry',b);b[K.op]=6;b[K.fight+133]=42;add('full-bag-atomic-turn-entry',b);b[K.ui+1]=1;b[K.op]=5;add('full-bag-atomic-confirm',b);}
 return rows;
}

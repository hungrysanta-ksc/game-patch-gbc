import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import {ROOT,input,check} from './source.mjs';
import {victoryReference} from './battle-victory-source.mjs';
const {data}=await input(),ins=[],outs=[],dir=ROOT+'/build/scene-dungeon';
for(let n=0;n<512;n++){
 const state=Buffer.alloc(1024),records=Buffer.alloc(256);
 const uses=Buffer.from(Array.from({length:16},(_,k)=>(k+n)%31));
 const rng=Buffer.from(Array.from({length:259},(_,k)=>(k*91+n)&255));
 const ids=Buffer.from([n%255,(n+1)%255,0,210]),counts=Buffer.from([1,n%4,2,1]);
 for(let k=0;k<4;k++){
  const i=256+64*k;
  state[i]=(n+k)%22;state[i+1]=(n+k)%99;state[i+16]=n%99;state[i+17]=n%100;
  state[i+20]=n%100;state[i+25]=n%100;
  state.writeUIntLE(n%4===0?9999998:n*17903,i+3,3);state.writeUInt16LE(n%2?9998:200,i+14);
  records[64*k+53]=(n+13*k)&255;records[64*k+1]=k?((n+k)%4)*64:0;
 }
 state[27]=n%256;state[28]=n%256;
 const v=victoryReference(data,{state,records,ids,counts,uses,rng});
 ins.push(state,records,ids,counts,uses,rng);
 outs.push(Buffer.concat([Buffer.from(v.messages.flatMap(([a,b,c])=>[a,b,c&255,c>>8])),Buffer.from([0]),v.state,v.counter]));
}
const path=await fs.mkdtemp(dir+'/reward-');
await fs.writeFile(path+'/input.bin',Buffer.concat(ins));
execFileSync(dir+'/victory-host'+(process.platform==='win32'?'.exe':''),[path+'/input.bin',path+'/output.bin']);
const bytes=await fs.readFile(path+'/output.bin');let off=0;
for(const [i,row] of outs.entries()){
 const got=bytes.subarray(off,off+row.length);
 check(row.equals(got),'BB49 differential case '+i+' byte '+row.findIndex((v,k)=>got[k]!==v));
 off+=row.length;
}
check(off===bytes.length,'Unexpected trailing output');
console.log(JSON.stringify({cases:outs.length,comparedBytes:off}));

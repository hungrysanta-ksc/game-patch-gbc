// Import an actual cartridge slot without editing its state, cartridge RAM
// or a running emulator. Keep the bound ROM local alongside private builds.
import fs from 'node:fs/promises';
import {ROOT,input,check,checkGbc} from './source.mjs';
import {sourceValid} from './state-source.mjs';
import {parseSymbols} from './scene-link-layout.mjs';
import {pathToFileURL} from 'node:url';

export function journeySlot(rom,save,slot){
 check(save.length===8192&&Number.isInteger(slot)&&slot>=1&&slot<=3,'8 KiB NES battery and slot 1..3 required');
 const state=save.subarray(slot*1024,(slot+1)*1024);
 check(sourceValid(rom,state,slot),'AE97 rejected save');
 const world=state[8];
 if(!world)check((state[32]&8)||(state[47]&2),'Castle unavailable');
 else{
  check(world===3,'Unsupported overworld');
  check(!(state[179]&1)||state.subarray(192,224).some((id,i)=>id===157&&state[224+i]),'Closed Eureka gate without key');
 }
 return {state,world,route:world?'amon':'hein'};
}
export async function bindJourney(rom,save,slot){
 const info=journeySlot(rom,save,slot),dir=ROOT+'/build/scene-journey',src=dir+'/ff3-scene-layout';
 const symbols=parseSymbols(await fs.readFile(src+'.noi','utf8')),addr=symbols._journey_save;
 const bytes=await fs.readFile(src+'.gbc'),offset=(addr>>>16)*16384+(addr&16383);
 check(addr>>>16===77&&(addr&16383)+1024<=16384&&bytes.subarray(offset,offset+1024).equals(Buffer.alloc(1024)),'Unbound journey save extent');
 info.state.copy(bytes,offset);
 bytes.fill(0,334,336);bytes.writeUInt16BE(bytes.reduce((sum,v)=>sum+v,0)&65535,334);
 checkGbc(bytes,256,0x1b,3);
 const file=dir+'/ff3-'+info.route+'.gbc';
 await fs.writeFile(file,bytes);return {...info,bytes,file,symbols};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {data}=await input(),[, ,path,slot]=process.argv;
 console.log((await bindJourney(data,await fs.readFile(path),Number(slot))).file);
}

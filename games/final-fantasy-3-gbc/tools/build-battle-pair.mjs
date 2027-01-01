// Local timing probe only. Compare the bank-8 engine at the same point
// in a real controller run. No seed, party, command or sound edits.
import fs from 'node:fs/promises';
import {ROOT,hash,check} from './source.mjs';
import {parseSymbols} from './scene-link-layout.mjs';

const [oldRom,oldNoi,newRom,newNoi]=process.argv.slice(2);
check(newNoi,'Usage: node tools/build-battle-pair.mjs BEFORE.gbc BEFORE.noi AFTER.gbc AFTER.noi');
const [before,after]=await Promise.all([oldRom,newRom].map(f=>fs.readFile(f)));
const [old,now]=await Promise.all([oldNoi,newNoi].map(async f=>parseSymbols(await fs.readFile(f,'utf8'))));
const page=16384,stub=0x3fc0,spare=154,formation=401;
const word=n=>[n&255,(n>>8)&255];
const addr=(s,key)=>8*page+(s[key]&16383);
check(before.length===after.length&&after.length>=(spare+1)*page,'Paired layout');
for(const key of ['_ff3_state','_ff3_error','_ff3_output','_ff3_rom_byte','_ff3_backend_write',
 '__current_bank','_native_ticks','_ff3_volume_pointers','___sdcc_bcall_ehl','_scene_formation'])
 check(now[key]&&now[key]===old[key],'Changed engine dependency '+key);
for(const s of [old,now])for(const key of ['_ff3_engine_tick','_ff3_audio_bank36'])
 check((s[key]>>>16)===8,'Engine page '+key);
const source=(rom,s)=>rom.subarray(addr(s,'_ff3_audio_bank36'),addr(s,'_ff3_audio_bank36')+8192);
check(source(before,old).equals(source(after,now)),'Different source bank');
const call=word(now.___sdcc_bcall_ehl),target=now._scene_formation;
const original=Buffer.from([0x1e,8,0x21,...word(now._ff3_engine_tick),0xcd,...call]);
const at=after.indexOf(original);
check(at>=0&&at+original.length<=stub&&after.lastIndexOf(original)===at,'Unique fixed tick call');
check(after.subarray(stub,page).every(v=>v===255)&&
 after.subarray(spare*page,(spare+1)*page).every(v=>v===255),'Occupied diagnostic space');
const entry=(bank,s)=>[0x1e,bank,0x21,...word(s._ff3_engine_tick),0xc3,...call];
const current=entry(8,now);
const out=await fs.mkdtemp(ROOT+'/build/scene-paired/battle-pair-');
for(const [name,test] of [['before',entry(spare,old)],['after',current]]){
 const rom=Buffer.from(after);
 before.copy(rom,spare*page,8*page,9*page);
 // Both builds pay the same branch and far-call cost. Dispatch to
 // the spare bank only for the reference arm in formation 401.
 const code=Buffer.from([0xfa,...word(target),0xfe,formation&255,0x20,14,
  0xfa,...word(target+1),0x3d,0x20,8,...test,...current]);
 check(formation>>>8===1&&stub+code.length<=page,'Dispatch bounds');
 code.copy(rom,stub);
 rom.set([0,0,0,0,0,0xcd,...word(stub)],at);
 rom.writeUInt16BE(0,334);
 rom.writeUInt16BE(rom.reduce((n,v)=>n+v,0)&65535,334);
 const file=out+'/'+name+'.gbc';
 await fs.writeFile(file,rom);
 console.log(JSON.stringify({file,sha256:hash(rom)}));
}

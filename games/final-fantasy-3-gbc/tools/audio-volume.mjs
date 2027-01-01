import {check} from './source.mjs';

// 36:85BB and 85CB. Resolve only immutable bank-36 pointer pairs.
// The first instrument starts immediately after the word directory.
export function volumePointers(data){
 const bank=data.subarray(16+0x36*8192,16+0x37*8192);
 const word=a=>{
  check(a>=0x8000&&a<0x9fff,'Volume table outside resident bank');
  return bank.readUInt16LE(a-0x8000);
 };
 const base=0x9a7c,first=word(base),count=(first-base)/2;
 check(count===41,'Unexpected volume directory');
 const result=[];
 for(let phase=0;phase<3;phase++)for(let id=0;id<count;id++){
  const instrument=word(base+2*id);
  check(instrument>=first,'Volume table overlaps directory');
  const pointer=word(instrument+2*phase);
  check(pointer>=0x8000&&pointer<0xa000,'Nonresident volume stream');
  result.push(pointer);
 }
 return result;
}

export function volumeHeader(data){
 return '#define FF3_VOLUME_COUNT 41u\nconst uint16_t ff3_volume_pointers[]={'+volumePointers(data).join(',')+'};\n';
}

export function checkVolumeLink(data,rom,at){
 const pointers=volumePointers(data);
 check((at>>>16)===8&&(at&65535)>=0x4000&&(at&65535)+2*pointers.length<=0x8000,'Expected volume pointers in bank 8');
 const start=8*16384+(at&16383);
 for(const [i,pointer] of pointers.entries())check(rom.readUInt16LE(start+2*i)===pointer,'Mismatched volume pointer '+i);
}

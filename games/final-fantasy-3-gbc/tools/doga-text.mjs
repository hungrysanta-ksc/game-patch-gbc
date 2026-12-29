import {check} from './source.mjs';

// D219/54 uses separate F1 entries before the flash, on the approach,
// and after turning to face the party. Keep 226 as one paged message.
export function dogaText(story){
 const line=(prefix,i)=>{const key=prefix+String(i).padStart(2,'0'),text=story.get(key);check(text,'Missing Doga text '+key);return text;};
 const mansion=(start,end=start)=>Array.from({length:end-start+1},(_,i)=>line('E0078_00_131_a_',start+i)).join('\\n');
 // 2C/8400 F0 offsets are in actor order, not translation file order.
 const moogle=(map,n,page=1)=>line('N119_C00_'+map+'_0'+n+'_',page);
 const end=(start,last=start)=>Array.from({length:last-start+1},(_,i)=>line('E0079_00_241_a_',start+i)).join('\\n');
 return [
  [120,line('N028_C00_999_06_',4)],
  [930,moogle(132,4)],[932,moogle(132,2)],[933,moogle(132,1)],[934,moogle(132,3)],
  [935,moogle(133,3)],[936,moogle(133,2)],[937,moogle(133,1)],[940,moogle(133,1,2)],
  [942,moogle(133,1,3)],[994,line('E0245_00_999_a_',1)],[995,line('E0246_00_999_a_',1)],
  // Event 86 has four F1 calls. EE 00 silently removes the guest.
  [230,end(1)],[231,end(2,3)],[60,end(4,8)],[61,end(9)],
  [55,mansion(1)],[56,mansion(2)],[57,mansion(3)],[58,mansion(4,5)],[226,mansion(6,13)],
  [213,line('E1031_00_999_a_',1)],[214,line('E1032_00_999_a_',1)]];
}

import {check} from './source.mjs';

// D219/54 uses separate F1 entries before the flash, on the approach,
// and after turning to face the party. Keep 226 as one paged message.
export function dogaText(story){
 const line=(prefix,i)=>{const key=prefix+String(i).padStart(2,'0'),text=story.get(key);check(text,'Missing Doga text '+key);return text;};
 const mansion=(start,end=start)=>Array.from({length:end-start+1},(_,i)=>line('E0078_00_131_a_',start+i)).join('\\n');
 return [[55,mansion(1)],[56,mansion(2)],[57,mansion(3)],[58,mansion(4,5)],[226,mansion(6,13)],
  [213,line('E1031_00_999_a_',1)],[214,line('E1032_00_999_a_',1)]];
}

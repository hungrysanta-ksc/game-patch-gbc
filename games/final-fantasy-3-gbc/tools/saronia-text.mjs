import {check} from './source.mjs';

// 2C/8400 records 81..83 on the approach, 99..100 in the hall.
// Event 9E uses offsets 1 and 2 of actor 100 before entering map 23.
// The eight F1 calls have their own boundaries across the battle.
export function saroniaText(story){
 const line=key=>{const s=story.get(key);check(s,'Missing Saronia line '+key);return s;};
 const rows=(part,first,last=first)=>{
  const prefix=['00_104','01_106','02_106'][part],out=[];
  for(let i=first;i<=last;i++)out.push(line('E0076_'+prefix+'_a_'+String(i).padStart(2,'0')));
  return out.join('\\n').replaceAll('(PC1)','루네스');
 };
 return [
  ...[1,2,3].map(n=>[864+n,line('N101_C00_105_0'+n+'_01')]),
  [890,line('N101_C01_104_01_01')],[896,line('N101_C00_104_01_01')],
  [891,rows(0,1)],[892,rows(0,2,4)],[893,rows(0,5,7)],
  [150,rows(1,1)],[151,rows(1,2,9)],[152,rows(1,10,12)],
  [153,rows(1,13,17)],[154,rows(1,18,22)],[155,rows(1,23,25)],
  [156,rows(2,1,7)],[157,rows(2,8,15)],
  // F0 on the surface uses the 0300 page. The bards share 035F.
  [903,[1,2,3].map(n=>line('E0316_00_108_a_0'+n)).join('\\n')],
  [904,line('N118_C03_110_01_01')],[905,line('N118_C03_110_02_01')],
  [906,line('E0203_00_108_a_02')],[907,line('E0204_00_108_a_02')],
  [908,line('N101_C03_108_03_01')],[909,line('N101_C02_113_01_01')],
  [914,line('N101_C00_104_08_01')],
  // 9F calls 038E, 009E, 038F in that order. 0390 is only reached
  // after B983 sets switch 6. There is no separate item message.
  [910,line('E0077_00_114_a_01')],[158,line('E0077_00_114_a_02')],
  [911,line('E0077_00_114_a_03')],[912,line('P013_C00_114_01_01')]
 ];
}

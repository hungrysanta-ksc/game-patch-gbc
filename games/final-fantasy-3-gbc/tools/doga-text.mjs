import {check} from './source.mjs';

// D219/54 uses separate F1 entries before the flash, on the approach,
// and after turning to face the party. Keep 226 as one paged message.
export function dogaText(story){
 const line=(prefix,i)=>{const key=prefix+String(i).padStart(2,'0'),text=story.get(key);check(text,'Missing Doga text '+key);return text;};
 const mansion=(start,end=start)=>Array.from({length:end-start+1},(_,i)=>line('E0078_00_131_a_',start+i)).join('\\n');
 // 2C/8400 F0 offsets are in actor order, not translation file order.
 const moogle=(map,n,page=1)=>line('N119_C00_'+map+'_0'+n+'_',page);
 const end=(start,last=start)=>Array.from({length:last-start+1},(_,i)=>line('E0079_00_241_a_',start+i)).join('\\n');
 // The exchange in event 106 ends after F1 96. The two F1
 // messages for the keys belong to the subsequent object calls.
 const cave=(name,first,last)=>Array.from({length:last-first+1},(_,i)=>line(name+'_298_a_',first+i)).join('\\n');
 // Event 107 calls F1 63 before battle and F1 64 before the fanfare.
 // The NES message ends with the two titles. The extra class-menu
 // instruction in the external translation has no matching F1 call.
 const staff=(...ids)=>ids.map(i=>line('E0262_00_323_a_',i)).join('\\n');
 // Event 172 resumes after each F7. Keep the two speeches after the
 // resurrection in script order (F1 D4 precedes F1 D2).
 const tower=(scene,first,last=first,event='0092')=>Array.from({length:last-first+1},(_,i)=>line('E'+event+'_0'+scene+'_314_a_',first+i))
  .join('\\n').replace(/\(PC([1-4])\)/g,(_,i)=>['루네스','아르크','레피아','잉구스'][i-1]);
 // F1 50..57 alternate between the four guardian encounters and the
 // four independently selected crystal conversations. Repeats use F0 00 → 07.
 const dark=(event,room,count=1)=>Array.from({length:count},(_,i)=>
  line('E'+String(event).padStart(4,'0')+'_00_'+room+'_a_',i+1)).join('\\n');
 // 58 and 59 are shared. 5A includes the reply before F8 3F begins,
 // then 5B follows the four sacrifices. NES-only 5C after an impossible
 // victory has three lines. Join the matching clause from Xande's last
 // words and the Cloud's challenge without the qualification about light.
 const cloud=(...ids)=>ids.map(i=>line('E0101_00_335_a_',i)).join('\\n');
 const taunt=cloud(3).split('\\n');
 const futile=tower(1,1).split('\\n')[0].split(' ').slice(-2).join(' ');
 const subject=cloud(9).split('\\n').at(-1).split(' ').at(-3);
 const challenge=[subject,...taunt.at(-1).split(' ').slice(2)].join(' ').replace(/\.$/,'!');
 // AF75..B16A. F1 D1 belongs to the same conversation as F5.
 // In Ur, FE precedes FD. The 18/8000 lines split before the
 // village crowd and once again after all twelve actors turn.
 const home=(scene,room,first,last)=>Array.from({length:last-first+1},(_,i)=>
  line('E0101_'+String(scene).padStart(2,'0')+'_'+room+'_a_',first+i)).join('\\n')
  .replace(/\(PC([1-4])\)/g,(_,i)=>['루네스','아르크','레피아','잉구스'][i-1]).replaceAll('~','ー');
 return [
  [240,home(3,'143',1,2)],[241,home(4,'097',3,5)],[242,home(4,'097',6,8)],
  [243,home(5,'143',1,2)],[244,home(6,'108',3,5)],
  [245,home(7,'143',1,2)],[209,home(7,'143',3,10)],
  [246,home(8,'036',1,2)],[247,home(8,'036',3,5)],[248,home(8,'036',6,7)],[249,home(8,'036',8,16)],
  [250,home(9,'143',1,6)],[251,home(10,'005',1,2)],[252,home(10,'005',3,7)],
  [254,home(10,'005',8,17)],[253,home(10,'005',18,22)],
  [80,dark(93,327)],[81,dark(94,327,4)],[82,dark(95,329)],[83,dark(96,329,3)],
  [84,dark(97,331)],[85,dark(98,331,2)],[86,dark(99,333)],[87,dark(100,333,2)],
  [88,cloud(1)],[89,cloud(2,3)],[90,cloud(4,5,6,7)],[91,cloud(8,9)],[92,[futile,challenge,taunt[0]].join('\\n')],
  [236,tower(2,1,7,'0101')],
  [204,tower(0,1)],[205,tower(1,1)],[206,tower(1,2,3)],[207,tower(2,1,7)],
  [208,tower(2,8,10)],[212,tower(2,11,19)],[210,tower(2,20,23)],
  // 167..169 call the local F0 slot then a direct F1. Amon's pair
  // already belongs to the two-region event catalog. 109 uses F1 twice.
  [970,[1,2].map(i=>line('E0259_00_321_a_',i)).join('\\n')],[233,line('E0259_00_321_a_',3)],
  [971,[1,2].map(i=>line('E0261_00_322_a_',i)).join('\\n')],[234,line('E0261_00_322_a_',3)],
  [105,line('E0263_00_323_a_',1)],[106,[2,3].map(i=>line('E0263_00_323_a_',i)).join('\\n')],
  [99,staff(1,2,3)],[100,staff(4,5)],
  [59,line('E0085_00_131_a_',1)],[159,[1,2].map(i=>line('E0085_01_291_a_',i)).join('\\n')],
  [93,cave('E0086_00',1,3)],[94,cave('E0086_00',4,8)],[95,cave('E0086_01',1,4)],
  [96,cave('E0087_00',1,1)],[97,cave('E0087_00',2,6)],[98,cave('E0087_00',7,10)],
  [120,line('N028_C00_999_06_',4)],
  [930,moogle(132,4)],[932,moogle(132,2)],[933,moogle(132,1)],[934,moogle(132,3)],
  [935,moogle(133,3)],[936,moogle(133,2)],[937,moogle(133,1)],[940,moogle(133,1,2)],
  [942,moogle(133,1,3)],[994,line('E0245_00_999_a_',1)],[995,line('E0246_00_999_a_',1)],
  // Event 86 has four F1 calls. EE 00 silently removes the guest.
  [230,end(1)],[231,end(2,3)],[60,end(4,8)],[61,end(9)],
  [55,mansion(1)],[56,mansion(2)],[57,mansion(3)],[58,mansion(4,5)],[226,mansion(6,13)],
  [213,line('E1031_00_999_a_',1)],[214,line('E1032_00_999_a_',1)]];
}

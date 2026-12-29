// This reader is deliberately independent of the packing code. Bind each
// symbol to the linked bytes, then undo references in the order used by
// the scene consumers. The two unpooled regional links are the oracles.
import {check} from './source.mjs';
import {columnShift} from './battle-resident-bg.mjs';
import {strikeSliceAnchor,strikeArrowAnchor,strikeImpactAnchor} from './battle-strike-assets.mjs';

const PAGE=16384;
function slice(data,at,n,label){
 check(data&&Number.isInteger(at)&&at>=0&&n>0&&at+n<=data.length,'Out of range '+label);
 return data.subarray(at,at+n);
}

// A738 starts with A697/A6B1's settled cells for *each* target.
// The first 32 of 56 columns of each plane are addressed by hardware.
export function expandHits(maps,patch,slots){
 check(maps.length===1232&&Number.isInteger(slots)&&slots>0&&slots<=8&&patch.length>=slots*3,'A738 dimensions');
 const out=Buffer.alloc(704*slots);
 let next=slots*2;
 for(let s=0;s<slots;s++){
  const pic=out.subarray(s*704,(s+1)*704);
  for(let row=0;row<22;row++)maps.copy(pic,row*32,row*56,row*56+32);
  check(next<patch.length&&patch.readUInt16LE(s*2)===next,'A738 slot offset '+s);
  const count=patch[next++];
  check(next+count*3<=patch.length,'A738 truncated record');
  for(let j=0;j<count;j++){
   const at=patch.readUInt16LE(next);
   check(at<704,'A738 map offset');
   pic[at]=patch[next+2];next+=3;
  }
 }
 check(next===patch.length,'A738 trailing bytes');
 return out;
}

import {chrBank,chrTails} from './profile-pool.mjs';
export function expandProfile(fields,pools,compact=false){
 if(compact){
  const refs=fields.patterns,n=refs[0];
  check(n>0&&n<=224&&refs.length===1+2*n&&slice(pools.get(128),0,16,'Blank CHR').every(v=>!v),'CHR extent');
  fields={...fields,patterns:Buffer.concat([refs.subarray(1),Buffer.alloc(2*Math.max(0,128-n))])};
 }
 function lookup(key,first,shift,size){
  const refs=fields[key];
  check(refs.length>0&&refs.length%2===0,'Pool references '+key);
  const restored=Buffer.alloc(refs.length/2*size);
  for(let i=0;i<refs.length;i+=2){
   const id=refs.readUInt16LE(i),at=i/2*size;
   if(first===128){
    const bank=chrBank(id),start=(id&1023)*16;
    check(bank>=128&&bank<137||bank===159||bank===160||bank===161||bank===162||bank===165||bank===153||bank===33||bank===229||bank===249||bank===151||bank===154||chrTails.includes(bank)&&start<(bank===202?6144:8192),'Pool bank overflow '+key);
    slice(pools.get(bank),start,size,key+' '+id).copy(restored,at);
   }else{
    const page=id>>>12,start=4*(id&4095);
    check(page<9,'Ring page');
    const pool=pools.get(137+page),[l,n]=slice(pool,start,2,key);
    check(!(l&1)&&!(n&1)&&l+n<=56,'Ring span');
    const data=slice(pool,start,(2+n*3/2+3)&~3,key);
    restored.fill(8,at+56,at+112);
    data.copy(restored,at+l,2,2+n);
    for(let j=0;j<n;j++)restored[at+56+l+j]=(data[2+n+(j>>1)]>>((j&1)*4))&15;
   }
  }
  return restored;
 }
 const result={...fields,patterns:lookup('patterns',128,10,16)};
 for(const p of fields.upper_maps?['','upper_']:['']){
  const rows=lookup(p+'maps',137,7,112);
  check(rows.length===1232,'Eleven ring rows');
  const maps=Buffer.alloc(1232);
  for(let y=0;y<11;y++)for(let plane=0;plane<2;plane++){
   const at=y*112+plane*56;
   rows.copy(maps,y*56+plane*616,at,at+56);
  }
  result[p+'maps']=maps;
  const attr=p+'hit_attributes',patch=fields[attr];
  const obj=p+'hit_objects',data=fields[obj],stride=data[0],count=patch[0];
  check(count>0&&count<=8&&stride<=64&&data.length===1+count*stride,'Flash OBJ extent');
  result[obj]=Buffer.alloc(count*64);
  for(let i=0;i<count;i++)data.copy(result[obj],64*i,1+stride*i,1+stride*(i+1));
  result[attr]=Buffer.concat(Array.from({length:count},(_,slot)=>{
   const row=Buffer.from(fields[p+'hit_normal']);
   let at=patch[slot],count=patch[at++];
   check(count<=32&&at+2*count===(slot+1<patch[0]?patch[slot+1]:patch.length),'Flash attribute bounds');
   while(count--){const address=patch[at++];check(address<64,'Attribute address');row[address]=patch[at++];}
   return row;
  }));
  result[p+'hit_maps']=expandHits(maps,fields[p+'hit_maps'],count);
 }
 return result;
}

export function expandDeath(cells,bounds,stamps,edges,get,maps,objects){
 check(cells.length>0&&cells.length%4===0&&bounds.length===16&&stamps.length===1280,'Death extent');
 const raw=Buffer.alloc(cells.length*10);
 for(let i=0;i<cells.length;i+=4){
  const x=cells[i]%20,y=Math.floor(cells[i]/20),owners=cells[i+1];let id=cells.readUInt16LE(i+2);
  check(y<11&&owners,'Death cell position and ownership');
  const at=i*10,k=y*56+x;
  // Death cells now use the live base plane and its residuals. Recover
  // even the old tile/attribute pairs for exact regional comparison.
  raw.set([x,y,maps[k],maps[k+616],0,12],at);
  for(let j=0;j+5<=objects.length;j+=5)if(objects.readUInt16LE(j)===x*8&&objects[j+2]===y*8+16){
   raw.set(objects.subarray(j+3,j+5),at+4);break;
  }
  if(id<12288||id>=16384){
   if(id>=16384)id-=4096;
   check(!(owners&(owners-1)),'Death single owner');
   raw[at+6]=owners;
   const mask=slice(get('death_mask_'+(id>>8)),(id&255)*10,10,'Death mask');
   raw.set(slice(get('death_rows'),mask.readUInt16LE(0)*8,8,'Death source row'),at+7);
   raw.set(mask.subarray(2),at+15);
  }else{
   const bytes=id<12768?slice(get('death_duals'),(id-12288)*34,34,'Death dual'):
    id<13248?slice(get('death_duals_extra'),(id-12768)*34,34,'Death dual extension'):
    slice(get('death_duals_tail'),(id-13248)*34,34,'Death dual tail');
   check(bytes[0]&&bytes[17]&&(bytes[0]|bytes[17])===owners,'Death dual ownership');
   raw.set(bytes,at+6);
  }
 }
 const limits=get('death_limits'),indices=Buffer.concat(Array.from({length:8},(_,i)=>slice(limits,bounds.readUInt16LE(i*2)*26,26,'Death limits')));
 const glyphs=Buffer.alloc(10240);
 for(let i=0;i<1280;i++){
  const col=slice(edges,stamps[i]*8,8,'Death edge');
  for(let y=0;y<8;y++)glyphs[Math.floor(i/20)*160+y*20+i%20]=col[y];
 }
 return {cells:raw,bounds:indices,stamps:glyphs};
}

// A generated static directory has no public symbol in .noi. Encode the
// compiler's little-endian layout and check its presence in the consumer's
// linked bank. For external directories also require the exact symbol.
function linkedTables({linked,parts}){
 const {bytes,profiles,symbols,banks,sources,pooled,death}=linked;
 const symbol=name=>symbols['_'+name],bankOf=name=>symbol(name)>>>16;
 function at(name,n,offset=0,bank=bankOf(name)){
  const v=symbol(name),local=(v&65535)-0x4000;
  check(bank&&bank===bankOf(name)&&local>=0&&offset>=0&&local+offset+n<=banks.get(bank),'Linked extent '+name);
  return slice(bytes,bank*PAGE+local+offset,n,name);
 }
 function present(name,bank,data){
  const b=bytes.subarray(bank*PAGE,(bank+1)*PAGE);
  check(data.length&&b.includes(data),'Missing linked table '+name);
  if(symbol(name)!==undefined)check(at(name,data.length,0,bank).equals(data),'Linked directory address '+name);
 }
 function rows(file,name,format,bank){
  const body=sources.get(file+'.h').split(name+'[]'+(name==='journey_offsets'?'[5]':'')+'={')[1].split(';')[0];
  const list=body.match(/\{[^{}]+\}/g).map(r=>r.slice(1,-1).split(','));
  const flat=[];
  for(const row of list){
   check(row.length===format.length,'Invalid descriptor '+name);
   row.forEach((key,i)=>{
    const kind=format[i],v=kind==='p'?symbol(key):Number(key);
    check(Number.isInteger(v)&&v>=0&&(kind==='p'?bankOf(key)>0:v<(kind==='b'?256:65536)),'Invalid descriptor field '+key);
    flat.push(v&255);if(kind!=='b')flat.push(v>>8&255);
   });
  }
  present(name,bank,Buffer.from(flat));
  return list;
 }
 function index(file,name,bank){
  const data=Buffer.from(sources.get(file+'.h').split(name+'[]={')[1].split('}')[0].split(',').map(Number));
  if(pooled&&name==='strike_layouts'){
   check(2*data.length===profiles.length+4,'Strike index pairs');
   present(name,bank,data);
   return Buffer.from(Array.from({length:2*data.length},(_,i)=>data[i>>1]+(i<4?0:i%2)));
  }
  check(data.length===profiles.length+4,'Invalid index '+name);
  present(name,bank,data);return data;
 }
 const number=index('number-seeds','number_seeds',49),strike=index('strike-layouts','strike_layouts',55);
 const terrain=index('terrain-assets','terrain_index',204),ground=rows('terrain-assets','terrain_assets','ppppppbb',204);
 const command=rows('live-command-assets','live_command_assets','pbb',pooled?204:120);
 const offsets=rows('journey-offsets','journey_offsets','bbbbb',117);
 const party=rows('party-video-assets','party_assets','ppppb',pooled?73:0);
 const status=rows('status-video-assets','status_assets','ppppwbb',11);
 const resident=rows('resident-bg-assets','resident_bg_assets','ppppwbb',pooled?199:124);
 const flash=rows('hit-assets','hit_flash_assets','ppppb',pooled?214:124);
 const stampsById=pooled?rows('death-assets','death_stamp_pages','pb',124):null;
 const wipe=rows('death-assets','death_assets',pooled?'pbbbb':'pppbbbbbbbb',124);
 const views=profiles.length+profiles.filter(p=>p.replacement).length;
 const resets=pooled?rows('status-video-assets','encounter_status_rows','ppb',11):null;
 check(offsets.length===profiles.length&&(pooled?party.length===6&&status.length===4&&resets.length===profiles.length:
  party.length===profiles.length+4&&status.length===party.length),'Linked state rows');
 check(command.length===profiles.length&&resident.length===views+4&&flash.length===views+4&&wipe.length===views,'Linked descriptor counts');
 // Reading a dictionary by symbol alone bypasses the C consumer's
 // static pointer array. Check the logical page order in ROM as well.
 if(pooled)for(const [name,prefix,start] of [['death_masks','death_mask_',0],['death_edge_pages','death_edges_',17]]){
  const count=[...death.keys()].filter(k=>k.startsWith(prefix)).length;
  const pointers=Buffer.alloc(2*count);
  for(let i=0;i<count;i++){
   const key=prefix+(start===17&&i===4?255:start+i);
   check(death.has(key)&&bankOf(key)>0,'Missing dictionary page '+key);
   pointers.writeUInt16LE(symbol(key)&65535,2*i);
  }
  present(name,124,pointers);
  if(name==='death_masks'){
   const pages=Buffer.from(Array.from({length:count},(_,i)=>bankOf(prefix+i)));
   present('death_mask_banks',124,pages);
  }
 }
 if(pooled)for(const k of death.keys()){
  const expected=k==='death_rows'?163:k==='death_duals'?68:k==='death_limits'?46:k==='death_duals_extra'?158:k==='death_duals_tail'?156:0;
  if(expected)check(bankOf(k)===expected,'Death dictionary bank '+k);
 }
 function read(p){
  const n=p.profile,fields=parts[n-4],out={},view=v=>{
   const alt=v!==n,prefix=alt?'upper_':'',base='encounter_'+prefix;
   const bg=resident[v],hit=flash[v];
   check(bg.join()===['encounter_patterns'+n,base+'maps'+n,base+'objects'+n,'encounter_palette'+n,
    fields.patterns.length,p.key[0]>=314&&p.key[0]<=321?0:Math.floor(fields[prefix+'objects'].length/5),p.bank].join(),'Resident descriptor '+v);
   check(hit.join()===['maps','objects','attributes','normal'].map(k=>base+'hit_'+k+n).concat(p.bank).join(),'Hit descriptor '+v);
   const row=wipe[v-4].slice();
   if(pooled){
    const set=stampsById[+row[1]];
    check(set&&bankOf(set[0])===+set[1],'Stamp directory '+v);
    row[1]=set[0];row.push(set[1]);
    const b=row[0].replace('death_cells','death_bounds');
    check(symbol(b)===symbol(row[0])+4*row[3],'Contiguous wipe bounds '+v);
    row.splice(4,0,Number(bg[4])/16+32);
    row.splice(1,0,b);
   }
   const [c,b,s,bank,count,pool,half,back,mask,stampBank,second,edges]=pooled?[...row.slice(0,6),(256-row[5])>>1,v&1,...row.slice(6),p.key[0]===348?64:v&1?255:0,'death_edges_'+row[7]]:row;
   const owner=p.key[0]>=314&&p.key[0]<=321?profiles.find(q=>q.key[0]>=314&&q.key[0]<=321&&q.key[5]===p.key[5]).profile:v;
   check(c==='death_cells'+owner&&b==='death_bounds'+owner&&bankOf(c)===+bank&&bankOf(b)===+bank&&bankOf(s)===+stampBank&&
    +back===p.key[5]&&(!pooled||bankOf(edges)===+stampBank),'Wipe descriptor '+v);
   const cells=death.get(c),bounds=death.get(b),stamps=death.get(s);
   check(cells.length===count*(pooled?4:40),'Wipe count '+v);
   const expanded=pooled?expandDeath(cells,bounds,stamps,death.get(edges),key=>death.get(key),
    fields[prefix+'maps'],p.key[0]>=314&&p.key[0]<=321?Buffer.alloc(0):fields[prefix+'objects']):{cells,bounds,stamps};
   for(const [k,data] of Object.entries(expanded))out[prefix+'death_'+k]=data;
   out[prefix+'death_meta']=Buffer.from([count,pool,half,back,mask,second].map(Number));
  };
  const base=2*p.key[5];
  const motion=pooled?p.motion:n,state=pooled?p.state:n;
  const resetRow=pooled?resets[n-4]:status[n];
  check(party[pooled?4+(n&1):n].join()===['encounter_seed'+motion,'encounter_input'+motion,'party_tiles'+base,'party_palette'+base,profiles[motion-4].bank].join()&&
   bankOf('encounter_status'+state)===p.bank&&resetRow.join()===['encounter_tail'+n,'encounter_status'+state,...(pooled?[p.bank]:['party_blocks'+base,'party_command_palette'+base,status[base][4],p.bank,0])].join(),'Entry and status state '+n);
  out.confirmationOffsets=Buffer.from(offsets[n-4].map(Number));
  view(n);
  if(p.replacement){
   const r=p.replacement;
   check(p.key[0]===340&&p.key[1]===2&&r.source===n&&r.replaced===0&&r.profile===profiles.length+4+p.key[5]&&
    profiles[r.lower-4].key.join()===[340,1,0,0,0,p.key[5]].join(),'340 replacement and lower owner');
   for(const [label,value]of [['PAIR',n],['LOWER',r.lower],['UPPER',r.profile]])
    check(sources.get('tower-planes.h').includes('#define TOWER_'+label+' '+(value-p.key[5])+'\n'),'340 '+label+' index');
   view(r.profile);
  }
  for(const [key,data] of Object.entries(fields))if(key!=='align'&&!key.startsWith('terrain_'))out[key]=data;
  const row=ground[terrain[n]];
  check(+row[6]*16===fields.patterns.length,'Terrain tile base '+n);
  for(const [j,k] of ['map','attributes','bindings','luts','spans','source'].entries()){
   const owner=Number(row[j].match(/(\d+)$/)[1]);
   check(row[j]==='encounter_terrain_'+k+owner&&bankOf(row[j])===+row[7],'Terrain owner '+n);
   out['terrain_'+k]=parts[owner-4]['terrain_'+k];
  }
  // AD2B uses 96-byte seeds and 8 pairs of coordinates. Menu hands have
  // four additional party targets. A7A5 has a separate angle indirection.
  out.numbers=at('effect_seeds',96,96*number[n],50);
  if(pooled){
   const coords=(name,i)=>at(name,16,at(name+'_offsets',2,2*i,7).readUInt16LE(),7);
   out.anchors=coords('effect_anchors',n);
   out.hands=Buffer.concat([coords('live_menu_anchors',n-3),coords('live_menu_anchors',0).subarray(8*(n&1),8*(1+(n&1)))]);
  }else{
   out.anchors=at('effect_anchors',16,n*16,195);
   out.hands=at('live_menu_anchors',24,(n-4)*24,43);
  }
  out.centers=at('strike_centers',32,(pooled?at('strike_center_index',1,n,215)[0]:n)*32,pooled?215:54);
  for(const k of ['angles','impact_centers','arrow_centers'])out[k]=at('strike_'+k,32,strike[n]*32,29);
  const [name,bank,flags]=command[n-4];
  if(pooled){
   const refs=at(name,24,0,+bank);
   const records=Array.from({length:8},(_,i)=>at('live_enemy_page'+refs[i*2+1],64,refs[i*2]*64,refs[i*2+1]));
   out.enemy=Buffer.concat([...records,refs.subarray(16)]);
  }else out.enemy=at(name,520,0,+bank);
  out.flags=Buffer.of(+flags);
  return out;
 }
 const hand=at('live_menu_hand',64,0,43);
 check(hand.equals(at('field_menu_hand',64,0,13)),'Field and battle hand CHR');
 const extra={};
 for(const file of ['world-extra.c','reserve-entry.c','djinn-entry.c']){
  const source=sources.get(file);
  if(source)for(const [,name,b] of source.matchAll(/const uint8_t (\w+)\[\]=\{([\d,]+)\}/g)){
   if(name==='effect_anchors')continue;
   const bank=pooled&&file==='reserve-entry.c'?218:file==='djinn-entry.c'?34:195;
   extra[name]=at(name,b.split(',').length,0,bank);
  }
 }
 return {read,extra,tiles:at('effect_tiles',528,0,50),palette:at('effect_palette',8,0,50),hand};
}

// The flat regional reference ROMs predate the new story rooms. Validate
// every resident directory and expand every mask in the current paired ROM
// independently of the smaller historical comparison below.
export function verifyResidentViews(paired){
 check(paired.linked.pooled&&!paired.stats.staleSources.length,'Rebuild the paired cartridge first');
 const tables=linkedTables(paired);
 // The packed CHR and the action tables have independent lifetimes.
 // Bounds checks alone miss a valid anchor from a superseded placement.
 for(const p of paired.linked.profiles){
  const view=tables.read(p),back=!!p.key[5],dx=p.enemyXOffset??0;
  for(let i=0;i<8;i++){
   if(p.types[i]===255)continue;
   const j=4*i,x=view.centers[j],y=view.centers[j+1];
   const [id,count]=p.key,dy=id===340&&count===2&&i===1?3:p.enemyYOffsets[i&1];
   const shift=p.enemyYOffsets.some(Boolean)||id===46||id===48?columnShift(id,p.key.slice(1,5),back,i):0;
   for(const [k,project,min,max] of [['centers',strikeSliceAnchor,15,111],['arrow_centers',strikeArrowAnchor,14,117],['impact_centers',strikeImpactAnchor,15,116]]){
    const [a,b]=project(x,y,back,dx);
    check(view[k][j]===x&&view[k][j+1]===y&&view[k][j+2]===a+shift&&view[k][j+3]===Math.max(min,Math.min(max,b+dy)),
     'Stale '+k+' for '+p.profile+'/'+i);
   }
   const left=Math.floor((x-16)*7/8)-8;
   const original=Math.max(0,Math.min(128,(back?159-left:left)+dx-16));
   check(view.anchors[i*2]===Math.max(0,Math.min(128,original+shift)),
    'Stale number anchor for '+p.profile+'/'+i);
  }
 }
 return paired.linked.profiles.length;
}

export function verifyProfilePool(paired,regions){
 check(paired.linked.pooled&&regions.length===2&&regions.every(r=>!r.linked.pooled),'Compare one shared and two independent flat images');
 const actual=linkedTables(paired),reference=new Map();
 let compared=0,flashSlots=0,deathCells=0,targets=0,highIds=0,replacements=0;
 for(const region of regions){
  const flat=linkedTables(region);
  for(const k of ['tiles','palette','hand'])check(actual[k].equals(flat[k]),'Changed numeral or hand resource '+k);
  for(const [name,data] of Object.entries(flat.extra))
   check(data.equals(actual.extra[name]),'Changed entry or boss asset '+name);
  for(const p of region.linked.profiles){
   const key=p.key.join();
   check(!reference.has(key),'Duplicate regional key '+key);
   reference.set(key,flat.read(p));
  }
 }
 for(const p of paired.linked.profiles){
  const key=p.key.join(),before=reference.get(key),after=actual.read(p);
  if(p.key[0]<=12||p.key[0]===254||p.key[0]===78||(p.key[0]>=45&&p.key[0]<=48)||p.key[0]===77||(p.key[0]>=312&&p.key[0]<=321)){
   check(!before&&after.tail.subarray(51,59).join()===p.types.join(),'Additional layout '+key);
   if(p.key[0]>=314)check(after.objects.length%100===0&&after.death_cells.length===6000&&after.death_meta[4]===252,'Split plane '+key);
  }else{
   check(before&&Object.keys(before).sort().join()===Object.keys(after).sort().join(),'Mismatched shared view '+key);
   for(const [field,bytes] of Object.entries(before)){
    check(bytes.equals(after[field]),'Changed linked '+field+' at '+key+' (profile '+p.profile+')');
    compared+=bytes.length;
    if(field.endsWith('hit_maps'))flashSlots+=bytes.length/704;
    if(field.endsWith('death_cells'))deathCells+=bytes.length/40;
   }
  }
  const tail=after.tail.subarray(51,59);
  check(tail.join()===p.types.join(),'Slot order '+key);
  for(let i=0;i<12;i++){
   if(i<8&&tail[i]===255&&!(p.reserve&&i<6))continue;
   check(after.hands[i*2]<=144&&after.hands[i*2+1]<=128,'Hand position '+key+'/'+i);
   if(i>=8)continue;
   check(after.anchors[i*2]<=128&&after.anchors[i*2+1]<=136,'Numeral position '+key+'/'+i);
   for(const k of ['centers','impact_centers','arrow_centers']){
    check(after[k][i*4+2]<160&&after[k][i*4+3]<144,'Combat position '+key+'/'+i);
   }
   targets++;
  }
  if(p.profile>=256)highIds++;
  if(p.replacement)replacements++;
  reference.delete(key);
 }
 const profiles=paired.keys.length;
 check(!reference.size&&profiles===476&&paired.stats.formations===81&&targets===1672&&highIds===224&&
  replacements===2&&flashSlots===812&&deathCells===21052,'Incomplete paired profile coverage');
 const totals={};
 for(const k of ['profileBytes','deathBytes','stampBytes'])totals[k]=regions.reduce((n,r)=>n+r.stats[k],0);
 const footprint=stats=>stats.profileBytes+stats.deathBytes+stats.stampBytes;
 check(footprint(paired.stats)<footprint(totals),'No storage saved');
 return {regionalSha256:regions.map(r=>r.stats.romSha256),profiles,highIds,replacements,targets,partyAnchors:profiles*4,flashSlots,deathCells,
  compared,regionalPayload:totals,sharedBytes:footprint(paired.stats),savedBytes:footprint(totals)-footprint(paired.stats)};
}

// The physical sweep is a mode-2 diagnostic. Only include it alongside
// mode-3 walks when the exact bound cartridge and every published state
// belong to this link. Full bus and picture replays stay in the sweep.
export function checkSweep(report,romSha256,{keys,parts}){
 const {batches,...summary}=report;
 check(report.romSha256===romSha256&&/^[a-f0-9]{64}$/.test(report.dllSha256)&&Array.isArray(batches),'Missing or stale display sweep');
 let boundary=false;
 for(const b of batches){
  check([0,3].includes(b.world)&&b.profiles.length>0&&b.effects===b.profiles.length&&
   Number.isInteger(b.frames)&&b.frames>b.profiles.length&&Number.isInteger(b.apuWrites)&&b.apuWrites>0&&
   Number.isFinite(b.timerSpreadMs)&&b.timerSpreadMs>=0&&b.timerSpreadMs<0.5,'Incomplete sweep audio');
  let count=0;
  for(const [i,id]of b.profiles.entries()){
   const key=keys[id-4];
   check(Number.isInteger(id)&&key&&(key[0]>=256?3:0)===b.world,'Wrong sweep region or profile');
   if(id===256&&b.profiles[i-1]===255)boundary=true;
   if(key[0]>=314&&key[0]<=321)continue; // BG type dictionary, no residuals.
   const {objects}=parts[id-4];
   for(let j=0;j+5<=objects.length;j+=5){
    const x=objects.readUInt16LE(j);
    if(x<160||x>440)count++;
   }
  }
  check(count===b.residuals,'Sweep OAM residuals');
 }
 for(const world of [0,3]){
  const ids=batches.filter(b=>b.world===world).flatMap(b=>b.profiles);
  const expected=keys.flatMap((key,i)=>(key[0]>=256?3:0)===world?[i+4]:[]);
  check(ids.join()===expected.join(),'Incomplete or reordered sweep '+world);
 }
 check(boundary&&report.profiles===keys.length&&report.highIds===keys.length+4-256,'Sweep 16-bit boundary');
 for(const key of ['frames','apuWrites','effects','residuals'])
  check(report[key]===batches.reduce((n,b)=>n+b[key],0),'Stale sweep total '+key);
 check(report.maxSpreadMs===Math.max(...batches.map(b=>b.timerSpreadMs)),'Sweep timer spread');
 return {...summary,batches:batches.length};
}

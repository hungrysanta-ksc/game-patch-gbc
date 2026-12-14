// Development-only, offline. Run the upstream parser and FF3 map layer, not a
// reimplementation. Only execute the reviewed LF-normalized sources below.
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {input,hash,ROOT,check} from './source.mjs';
import {decodeRle} from './registry-core.mjs';

const commit='5390cef7f13483681fa8b43f39a38c05a497946a';
const files={
  'rom/gfx.js':'c45c63083a7008c11e341031f3805d97e04e52d564d386788c1312983f02dcab',
  'rom/romtools.js':'8cf5ef2218e9c92335e9995f42494407dd1188f3d5236f404e098722b77dff8c',
  'rom/rom-observer.js':'d8d2de8b2916d675582102937a118452bb96409132784a63d2078fc1692912c1',
  'ff3/ff3-map-layer.js':'ef06656be1a2a236265e26bacb74a533912c7a654427db6cb71272f0dc7178da',
  'ff3/ff3j-nes.json':'71db83ed4f6e1b1330690e9f86b5ad087c6fa3576b4f6225c57405f4e0b3ae78'
};
const {data,profile,rom:original}=await input();
const pos=process.argv.indexOf('--ff6tools');
check(pos>0 && process.argv[pos+1],'Pass --ff6tools PATH to checkout '+commit);
const out=ROOT+'/build/maker';
await fs.mkdir(out,{recursive:true});
const registry=JSON.parse(await fs.readFile(ROOT+'/build/analysis/data-registry.json','utf8'));
check(registry.sourceSha256===hash(data) && !registry.failures.length &&
  registry.layouts.length===256 && registry.worlds.length===1024,'Run tools/register-data.mjs first');
const sources={};
for(const [file,digest] of Object.entries(files)){
  const text=(await fs.readFile(path.join(process.argv[pos+1],file),'utf8')).replaceAll('\r\n','\n');
  check(hash(text)===digest,'Unexpected FF6Tools file '+file+' at pinned revision '+commit);
  sources[file]=text;
}

function open(){
  // No web page, CDN scripts or external assets. VM isolates upstream globals,
  // not a security boundary. Never load arbitrary plugins or definitions.
  const context=vm.createContext({definition:sources['ff3/ff3j-nes.json'],bytes:[...data]});
  for(const [filename,js] of Object.entries(sources))if(filename.endsWith('.js'))
    vm.runInContext(js,context,{filename,timeout:5000});
  const run=js=>vm.runInContext(js,context,{timeout:10000});
  run(`
    const def=JSON.parse(definition),rom=ROMObject.create(null,def);
    rom.disassemble(new Uint8Array(bytes));
    function openLayer(world,id){
      const layer=new FF3MapLayer(rom);
      if(world){
        const g=id>>1,base=[0,0,1,2,3][id]*256;
        const tileset=new Uint8Array(512), paletteAssignment=new Uint8Array(512);
        tileset.set(rom.worldTilesetCommon.data);
        tileset.set(rom.worldTileset.item(g).data,256);
        paletteAssignment.set(rom.worldPaletteAssignmentCommon.data);
        paletteAssignment.set(rom.worldPaletteAssignment.item(g).data,256);
        layer.loadLayout({type:FF3MapLayer.Type.world,w:256,h:256,tileset,paletteAssignment,
          layout:Array.from({length:256},(_,n)=>rom.worldLayout.item(base+n))});
      }else{
        const t=rom.mapProperties.item(id).tileset.value;
        layer.loadLayout({type:FF3MapLayer.Type.layer1,w:32,h:32,
          layout:rom.mapLayout.item(rom.mapTilemap.item(id).tilemap.value),
          tileset:rom.mapTileset.item(t).data,paletteAssignment:rom.mapNameTable.item(t).data});
      }
      return layer;
    }
    function edit(layer,change){
      const {x,y,from,to}=change;
      if(layer.getLayout(x,y,1,1).tilemap[0]!==from)throw Error('Tile conflict');
      layer.setLayout({x,y,w:1,h:1,tilemap:Uint8Array.of(to)});
    }
  `);
  return run;
}
const run=open();
const crc=run('ROM.crc32(rom.data)>>>0'), registered=run('Number(def.crc32)');
const selectors=run('Array.from({length:512},(_,i)=>rom.mapTilemap.item(i).tilemap.value)');
check(Buffer.from(selectors).equals(data.subarray(0xa10,0xc10)),'Map selection mismatch');
for(const [table,records] of [['mapLayout',registry.layouts],['worldLayout',registry.worlds]]){
  const layouts=run('Array.from({length:'+records.length+'},(_,i)=>rom.'+table+'.item(i).data)');
  for(const [i,r] of records.entries())
    check(hash(layouts[i])===r.decodedSha256,table+' differs from original decoder at '+i);
}

const key=(world,id)=>world?'world:'+([0,0,1,2,3][id]):'layout:'+selectors[id];
function view(run,world,id){
  run('var layer=openLayer('+world+','+id+');');
  return Buffer.from(run('layer.getLayout(0,0,layer.w,layer.h).tilemap'));
}
const results=[];
const unchanged=open();
const baseline={accepted:unchanged('rom.assemble()'),identical:hash(unchanged('rom.data'))===profile.sha256};
check(baseline.accepted && baseline.identical,'Unedited FF6Tools assembly changed ROM');
for(const [world,id] of [[false,181],[true,0],[true,3]]){
  const size=world?256:32, before=view(run,world,id);
  const expected=world?registry.worlds.slice([0,0,1,2,3][id]*256,([0,0,1,2,3][id]+1)*256):[registry.layouts[selectors[id]]];
  for(const [i,r] of expected.entries()){
    const n=world?256:1024;
    check(hash(before.subarray(i*n,(i+1)*n))===r.decodedSha256,'Layer selection mismatch');
  }
  const x=7,y=11,at=y*size+x,from=before[at],to=before.find(t=>t!==from);
  check(to!==undefined,'No alternate tile');
  const delta={schema:1,base:hash(data),layout:key(world,id),x,y,from,to};
  const file=out+'/'+(world?'world-':'map-')+id+'.delta.json';
  const edited=Buffer.from(before);
  edited[at]=to;
  const read=ctx=>Buffer.from(ctx('layer.getLayout(0,0,layer.w,layer.h).tilemap'));
  run('edit(layer,'+JSON.stringify(delta)+')');
  check(read(run).equals(edited),'Layer changed outside one tile');
  run('rom.undo()');
  check(read(run).equals(before),'FF6Tools undo');
  run('rom.redo()');
  check(read(run).equals(edited),'FF6Tools redo');
  await fs.writeFile(file,JSON.stringify(delta,null,2)+'\n');
  const fresh=open(),saved=JSON.parse(await fs.readFile(file,'utf8'));
  check(saved.schema===1 && saved.base===hash(data) && saved.layout===key(world,id) &&
    saved.x===x && saved.y===y && saved.from===from && saved.to===to,'Invalid edit');
  check(view(fresh,world,id).equals(before),'Reimport before edit');
  fresh('edit(layer,'+JSON.stringify(saved)+')');
  check(read(fresh).equals(edited),'Reload delta');
  if(world&&id===0)check(view(fresh,true,1).equals(edited),'Shared world layout alias');
  // Probe the editor's ordinary save preflight on a disposable in-memory copy.
  // Never force an expansion or persist the assembled ROM. This is separate
  // from the supported delta route, which only reads the original.
  const accepted=fresh('rom.assemble()');
  const lengths=fresh(world?'[rom.worldLayout.range.length,rom.worldLayout.assembledLength]':
    '[rom.mapLayout.range.length,rom.mapLayout.assembledLength]');
  const changedBytes=fresh('rom.data.reduce((n,b,i)=>n+(b!==bytes[i]),0)');
  let mismatchCount=null;
  if(accepted){
    const blob=Buffer.from(fresh('rom.data'));
    mismatchCount=0;
    for(const [rows,table,end,size] of [[registry.layouts,0x22010,0x30010,1024],[registry.worlds,0xd010,0x13410,256]]){
      for(const [i,r] of rows.entries()){
        const altered=world?size===256 && i===Number(delta.layout.split(':')[1])*256+y:
          size===1024 && i===selectors[id];
        const digest=altered?hash(world?edited.subarray(y*256,(y+1)*256):edited):r.decodedSha256;
        try{
          const decoded=decodeRle(blob,table+blob.readUInt16LE(table+i*2),end,size);
          if(hash(decoded.data)!==digest)mismatchCount++;
        }catch{mismatchCount++;}
      }
    }
  }
  results.push({world,id,layout:delta.layout,changedCells:1,undo:true,redo:true,reopened:true,
    nesAssembly:{accepted,capacity:lengths[0],assembled:lengths[1],changedBytes,mismatchCount},
    aliases:world?[0,1,2,3,4].filter(i=>key(true,i)===delta.layout):selectors.flatMap((v,i)=>v===selectors[id]?[i]:[])});
}
check(hash(await fs.readFile(original))===profile.sha256,'Original ROM changed');
const report={commit,scope:'Headless FF3 parser and layer; delta replay and in-memory save preflight. No ROM export or browser UI.',baseline,
  originalUnchanged:true,crc,registered,automaticCrcMatch:crc===registered,
  selectors:selectors.length,layouts:256,worldRows:1024,results};
await fs.writeFile(out+'/ff6tools.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({...report,results:results.map(r=>({...r,aliases:r.aliases.length}))}));

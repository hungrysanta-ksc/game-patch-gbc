import fs from 'node:fs/promises';import {execFile} from 'node:child_process';import {promisify} from 'node:util';
import {ROOT,input,hash,check,checkGbc} from './source.mjs';import {collectionCases,sourceCollection,COLLECTION} from './battle-collection-source.mjs';import {commandCastAssets} from './battle-command-cast-source.mjs';import {stateAssets} from './state-source.mjs';
const {data,profile,local}=await input(),out=ROOT+'/build/battle-collection',gen=out+'/generated';await fs.mkdir(gen,{recursive:true});
const rows=collectionCases(data),counts={},chunks=[];for(const row of rows){const r=sourceCollection(data,row.state);chunks.push(row.state,Buffer.from([r.ok]),r.state);counts[row.tag]=(counts[row.tag]||0)+1;}
const fixture=Buffer.concat(chunks);
await fs.writeFile(gen+'/command-cast-assets.h',commandCastAssets(data).header);await fs.writeFile(gen+'/state-assets.h',stateAssets(data).header);await fs.writeFile(gen+'/battle-select-fixture.h','#define SELECT_CASES '+rows.length+'UL\n');await fs.writeFile(out+'/fixtures.bin',fixture);
const sources=[],count=Math.ceil(fixture.length/16384);// Keep the runtime in 118..120. Continue fixture reads at bank 121.
const bank=i=>17+i+(17+i>=118?3:0);
check(bank(count-1)<128,'Collection fixture banks');for(let i=0;i<count;i++){const p=gen+'/fixture'+i+'.c';await fs.writeFile(p,'#pragma bank '+bank(i)+'\n#include <stdint.h>\nconst uint8_t fixture'+i+'[]={'+[...fixture.subarray(i*16384,(i+1)*16384)]+'};\n');sources.push(p);}
const rom=out+'/ff3-battle-collection.gbc',compiler=local.gbdk+'/bin/lcc.exe',lock=JSON.parse(await fs.readFile(ROOT+'/spec/toolchain.json'));check(hash(await fs.readFile(compiler))===lock.gbdk.lccSha256,'Compiler identity');
try{const r=await promisify(execFile)(compiler,['-msm83:gb','-DFF3_BANKED_RUNTIME','-Wm-yC','-Wm-yt0x1b','-Wm-ya4','-Wm-yo128','-Wm-ynFF3COLLECTION','-Wl-m','-Wl-j','-I'+gen,'-o',rom,...['game-state','inventory','battle-physical','battle-ailment','battle-status-cast','battle-command-cast','battle-party','battle-collection','battle-collection-test'].map(n=>ROOT+'/src/'+n+'.c'),...sources],{cwd:out,maxBuffer:8e6});await fs.writeFile(out+'/compiler.log',r.stdout+r.stderr);}catch(e){await fs.writeFile(out+'/compiler.log',(e.stdout||'')+(e.stderr||''));throw e;}
const bytes=await fs.readFile(rom);checkGbc(bytes,128,0x1b,3);for(let i=0;i<count;i++){
 const block=fixture.subarray(i*16384,(i+1)*16384),at=bank(i)*16384;
 check(bytes.subarray(at,at+block.length).equals(block),'Linked fixture bank '+bank(i));
}check(!/overflow|Multiple write|undefined global/i.test(await fs.readFile(out+'/compiler.log','utf8')),'Link');
const symbols={};for(const m of(await fs.readFile(rom.replace('.gbc','.noi'),'utf8')).matchAll(/DEF (\w+) (0x[0-9a-f]+)/gi))symbols[m[1]]=Number(m[2]);check(symbols.b_ff3_collection===118&&symbols.b_ff3_party_enter===118&&symbols.l__CODE_118<=16384&&symbols.s__HEAP<0xd000,'Banked collector capacity');
const negative=Buffer.from(bytes);negative[17*16384+COLLECTION.bytes+1]^=1;let sum=0;for(let i=0;i<negative.length;i++)if(i!==334&&i!==335)sum=(sum+negative[i])&65535;negative.writeUInt16BE(sum,334);await fs.writeFile(out+'/ff3-battle-collection-negative.gbc',negative);
const report={sourceSha256:profile.sha256,romSha256:hash(bytes),negativeRomSha256:hash(negative),cases:rows.length,counts,bank118Bytes:symbols.l__CODE_118,scope:'Canonical record/collector/reservation bridge; screen/input and automatic actions separate'};await fs.writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));

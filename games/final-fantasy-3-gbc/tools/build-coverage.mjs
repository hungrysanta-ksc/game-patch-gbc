import fs from 'node:fs/promises';
import path from 'node:path';
import {check,hash,input,ROOT} from './source.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {verifyResidentViews} from './verify-profile-pool.mjs';
import {cartridgeInventory} from './cartridge-inventory.mjs';
import {campaign} from './world-source.mjs';
import {itemCatalog} from './rpg-catalog.mjs';
import {coverage,observation} from './source-coverage.mjs';

const {data}=await input(),out=ROOT+'/build/maker',dir=ROOT+'/build/scene-paired/';
const read=f=>fs.readFile(f,'utf8'),json=async f=>JSON.parse(await read(f));
const registry=await json(ROOT+'/build/analysis/data-registry.json');
check(registry.specSha256===hash(await fs.readFile(ROOT+'/spec/data-registry.json')),'Refresh registry:source');
const link=await readRegion(ROOT,'paired'),{stats,linked}=link;
check(!stats.staleSources.length,'Rebuild the paired cartridge');
const {bytes}=await campaign(data),sha256=hash(bytes);
const build={sha256,layoutSha256:stats.romSha256,views:verifyResidentViews(link),
 fixedRomFree:stats.fixedRomFree,fixedWramFree:stats.fixedWramFree,commonGap:stats.commonGap,
 suspensionFree:stats.suspensionFree,bankFree:Object.fromEntries([...linked.banks].map(([k,n])=>[k,16384-n]))};
const runs=[];
for(const arg of process.argv.slice(2).filter(a=>a.startsWith('--run='))){
 const folder=path.resolve(arg.slice(6)),boot=await json(path.join(folder,'boot.json'));
 const result=await json(path.join(folder,'result.json'));
 const file=path.resolve(boot.rom);
 check(path.dirname(file)===path.resolve(dir)&&file.endsWith('.gbc'),'Expected paired cartridge');
 runs.push(observation(boot,result,await fs.readFile(file),sha256));
}
const headers={};
for(const [key,file] of Object.entries({town:'town',story:'story-field-data',battle:'encounter-screen-assets',text:'text-config',messages:'event-return-text'}))
 headers[key]=await read(dir+'generated/'+file+'.h');
const report=coverage({rom:data,registry,inventory:cartridgeInventory(data),
 manifest:await json(dir+'encounter-resources.json'),headers,maker:itemCatalog(data),runs,build});
const payload=JSON.stringify(report);
const html=(await read(ROOT+'/tools/coverage.html')).replace('<!-- REPORT -->',()=>payload.replaceAll('<','\\u003c'));
await fs.mkdir(out,{recursive:true});
await fs.writeFile(out+'/coverage.json',payload+'\n');
await fs.writeFile(out+'/coverage.html',html);
const {room,formations,group,trap,F7,route}=report.summary;
console.log({sha256,rows:report.rows.length,room,formations,group,trap,F7,route,...report.counts,views:build.views,
 runs:runs.map(r=>[r.current,r.first,r.last,r.battles.length])});

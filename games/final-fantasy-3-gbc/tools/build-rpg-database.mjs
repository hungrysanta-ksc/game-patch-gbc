import fs from 'node:fs/promises';
import {input,ROOT,check} from './source.mjs';
import {extractText} from './text-source.mjs';
import {itemCatalog} from './rpg-catalog.mjs';
import {makerProject} from './maker-project.mjs';
import {jobPlannerPage} from './job-change-planner.mjs';

const {data,local}=await input(),out=ROOT+'/build/maker';
const bindings=local.text?.itemNames?JSON.parse(await fs.readFile(local.text.itemNames,'utf8')):null;
const db=itemCatalog(data,bindings,bindings?extractText(data,{verify:false}).entries:null);
if(bindings)check(db.summary.reviewed===db.items.length,'Resolve stale name bindings before authoring');
const maker=makerProject(db);
const jobs=await jobPlannerPage(data,local.text?.translationDir);
const arg=process.argv.indexOf('--project');
const edits=arg<0?[]:maker.restore(JSON.parse(await fs.readFile(process.argv[arg+1],'utf8')));
const template=await fs.readFile(ROOT+'/tools/rpg-browser.html','utf8');
// Embed plain JSON, never a supplied name or label as HTML/script source.
const payload=JSON.stringify({db,edits}).replaceAll('<','\\u003c');
const capacity=await fs.access(out+'/capacity.html').then(
 ()=>'<a style="color:#fff" href="capacity.html" target="_blank" rel="noopener">카트리지 용량</a>',()=>'');
const coverage=await fs.access(out+'/coverage.html').then(
 ()=>'<a style="color:#fff" href="coverage.html">원작 대응표</a>',()=>'');
const html=template.replace('<!-- CAPACITY -->',capacity+coverage).replace('/* PROJECT_API */',()=>makerProject.toString()).replace('<!-- DATA -->',()=>payload);
await fs.mkdir(out,{recursive:true});
await fs.writeFile(out+'/catalog.json',JSON.stringify(db,null,2)+'\n');
await fs.writeFile(out+'/jobs.html',jobs);
await fs.writeFile(out+'/index.html',html);
console.log(JSON.stringify({...db.summary,drafts:edits.length,editor:out+'/index.html'}));

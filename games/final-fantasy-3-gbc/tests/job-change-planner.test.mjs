import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fieldMenuHeader} from '../tools/field-menu-source.mjs';
import {parseTsv,fontMap,glyphFor} from '../tools/korean-text.mjs';
import {input} from '../tools/source.mjs';
import {sourceInitialState,sourceSeal} from '../tools/state-source.mjs';
import {sourceJobChange} from '../tools/field-jobs-source.mjs';
import {jobChangeRules,jobPlanner,jobPlannerPage} from '../tools/job-change-planner.mjs';

const {data}=await input(),rules=jobChangeRules(data),api=jobPlanner(rules);
function party(){
 const s=sourceInitialState(data,0);
 s[33]=31;s[27]=255;
 for(let i=0;i<4;i++){
  const c=256+i*64,e=c+256;
  s[c]=i;s[c+1]=98;s[c+16]=20+i;s[c+17]=34;
  s.fill(0,e,e+7);
  for(let j=0;j<22;j++){s[e+16+2*j]=(j+i)%13;s[e+17+2*j]=j+4;}
 }
 return s;
}
function seal(s){return sourceSeal(data,s,[0,0,41,47]);}
function read(s,i=0){
 const file=Buffer.alloc(8192);
 file.set(seal(s),1024);
 return api.battery(file)[0].actors[i];
}

test('maker switch and return project the two separately saved counters and AE23 costs for 22×22 jobs',()=>{
 const s=party();
 for(let from=0;from<22;from++){
  const i=from%4,c=256+i*64;
  s[c]=from;
  const p=read(s,i);
  for(let to=0;to<22;to++){
   const {out,back}=api.plan(p,to),changed=sourceJobChange(data,s,i,to);
   if(from===to){
    assert.equal(out.reason,'same');assert.equal(changed.check,0);assert.equal(back,null);
    continue;
   }
   const restored=sourceJobChange(data,changed.state,i,from);
   for(const [step,original] of [[out,changed],[back,restored]]){
    assert.equal(step.reason,'ok');assert.equal(original.check,0x70);
    assert.equal(step.cost,original.costs[step.to]);
    assert.equal(step.remaining,original.state[27]);
    assert.deepEqual([step.rank-1,step.progress],[...original.state.subarray(c+16,c+18)]);
   }
   assert.deepEqual([back.rank-1,back.progress],[s[c+16],s[c+17]]);
  }
 }
});

test('maker checks crystals, status, level, five slots and remaining CP in original order',()=>{
 const s=party();
 for(let bits=0;bits<32;bits++){
  s[33]=bits;
  const r=sourceJobChange(data,s,0,21,false);
  assert.equal(rules.unlocked[bits],r.count);
  assert.equal(api.plan(read(s),21).out.reason,!bits?'crystal':r.count<=21?'locked':'ok');
 }
 s[27]=0;s[257]=0;
 const deny=(why,message)=>{
  const {out,back}=api.plan(read(s),21);
  assert.equal(out.reason,why);assert.equal(back,null);assert.equal(out.remaining,s[27]);
  assert.equal(sourceJobChange(data,s,0,21,false).check,message);
 };
 s[512]=1;
 for(const status of [64,128,192]){s[258]=status;deny('status',0);}
 s[258]=0;deny('level',0x3a);
 s[257]=98;s[512]=0;
 for(const slot of [0,1,2,3,5]){
  s[512+slot]=1;deny('gear',0x71);s[512+slot]=0;
 }
 s[516]=s[518]=1;deny('cp',0x72);
 s[27]=sourceJobChange(data,s,0,21,false).costs[21];
 const q=api.plan(read(s),21);
 assert.equal(q.out.reason,'ok');assert.equal(q.out.remaining,0);
 assert.equal(q.back.reason,'cp');assert.equal(q.back.remaining,0);
});

test('maker opens NES slots and paired GBC primary or backup without modifying bytes',()=>{
 const s=party(),gbc=Buffer.alloc(32768),nes=Buffer.alloc(8192);
 gbc.set(seal(s),2048);nes.set(seal(s),3072);
 s[27]=22;
 gbc.set(seal(s),6144);gbc.set(seal(s),4096);
 const original=Buffer.from(gbc);
 const [one,three]=api.battery(gbc);
 assert.deepEqual([one.slot,one.backup,three.slot,three.backup],[1,true,3,false]);
 assert.deepEqual(three,api.battery(nes)[0]);assert.deepEqual(gbc,original);
 gbc[2050]^=1;
 assert.equal(api.battery(gbc)[1].actors[0].cp,22);
 nes[3097]=0;
 assert.throws(()=>api.battery(nes));assert.throws(()=>api.battery(Buffer.alloc(1024)));
 assert.throws(()=>api.plan({...one.actors[0],level:NaN},1));
});

test('offline page includes rules without local saves or translation dependency',async()=>{
 const html=await jobPlannerPage(data);
 const model=JSON.parse(html.split('id="data" type="application/json">')[1].split('</script>')[0]);
 assert.deepEqual(Object.keys(model),['rules','names','spells']);
 assert.deepEqual(model.rules,rules);assert.equal(model.names.length,22);
 assert.equal(model.spells.length,22);assert.equal(model.spells[20].flat().length,48);
 assert.equal(model.spells[0].flat().length,0);
 assert.ok(model.spells[17][7].includes('주문 2'));
 assert.ok(!model.spells[18][7].includes('주문 2'));
 assert.ok(model.spells[18][7].includes('주문 4'));
 assert.ok(model.spells[14][0].includes('주문 54'));
 assert.deepEqual(model.spells.flatMap((s,i)=>s.flat().length?[i]:[]),[3,4,5,6,14,17,18,20]);
 assert.match(html,/connect-src 'none'/);
});

test('F30B job order binds all 22 field and planner labels including Karateka, Bard, Magus and Devout',async()=>{
 const {local}=await input(),dir=local.text.translationDir;
 const table=parseTsv(await fs.readFile(dir+'/system_ko.txt','utf8'));
 const font=fontMap(await fs.readFile(local.text.font));
 const h=await fieldMenuHeader(data,local.text),html=await jobPlannerPage(data,dir);
 const model=JSON.parse(html.split('id="data" type="application/json">')[1].split('</script>')[0]);
 const seq=[1,2,3,4,5,6,7,8,9,10,11,12,13,17,14,15,16,19,18,20,21,22];
 const read=key=>h.split('field_menu_'+key+'[]={')[1].split('}')[0].split(',').map(Number);
 const words=read('words'),index=read('index');
 for(const [i,n] of seq.entries()){
  const name=table.get('MSG_JOB_NAME_'+String(n).padStart(2,'0')).replaceAll(' ','');
  assert.equal(model.names[i],name);
  assert.deepEqual(words.slice(index[i],index[i+1]),[...[...name].map(ch=>glyphFor(ch,font)),0]);
 }
});

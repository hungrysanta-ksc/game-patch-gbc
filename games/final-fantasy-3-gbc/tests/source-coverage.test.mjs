import test from 'node:test';
import assert from 'node:assert/strict';
import {array,matchSites,observation} from '../tools/source-coverage.mjs';
import {hash} from '../tools/source.mjs';

test('fixed arrays reject ambiguous headers and truncated records',()=>{
 const s='uint8_t rooms[][2]={{3,0},{4,0}};';
 assert.deepEqual(array(s,'rooms',2),[[3,0],[4,0]]);
 for(const h of [s+s,s.replace('4,0','4'),s.replace('4,0','x,0'),''])assert.throws(()=>array(h,'rooms',2));
});
test('F7 matches command position and page even for identical battle operands',()=>{
 const calls=[1,3].map(index=>({event:8,index,candidates:[1,257],offset:0x59010+index}));
 const site={event:8,index:3,world:1,map:44,npc:3,background:1,formation:257};
 const row=[8,3,1,1,5,16,44,3,1];
 const result=matchSites(calls,[site],[row]);
 assert.equal(result[0].site,undefined);
 assert.equal(result[1].site,site);
 assert.throws(()=>matchSites(calls,[site,site],[row,row]));
 assert.throws(()=>matchSites(calls,[{...site,world:0}],[row]));
 for(let j=0;j<row.length;j++)assert.throws(()=>matchSites(calls,[site],[row.map((n,i)=>n+(i===j?1:0))]));
});
test('observed entry, previous cartridge, loss and incomplete log stay distinct',()=>{
 const rom=Buffer.alloc(16),boot={romSha256:hash(rom),home:'run'};
 const q={...boot,done:true,boots:1,storyShots:[{label:'resume-menu'},{label:'loss'}],
  entries:[{formation:10,frames:10},{formation:11,frames:30}],shots:[{label:'return',formation:10,frames:20,result:64}]};
 const old=observation(boot,q,rom,'different');
 assert.equal(old.current,false);assert.equal(old.battles[1].result,null);
 assert.equal(observation(boot,q,rom,hash(rom)).current,true);
 assert.throws(()=>observation(boot,q,Buffer.alloc(15),hash(rom)));
 for(const change of [{done:false},{boots:2},{home:'other'},{shots:[{...q.shots[0],frames:30}]}])
  assert.throws(()=>observation(boot,{...q,...change},rom,hash(rom)));
});

test('maker report closes source references and separates unlinked branches from play evidence',
 {skip:!process.env.FF3_COVERAGE},async()=>{
 const fs=await import('node:fs/promises');
 const report=JSON.parse(await fs.readFile(process.env.FF3_COVERAGE,'utf8'));
 const {summary,rows,routes,counts}=report,ids=new Map(rows.map(t=>[t.id,t]));
 assert.equal(ids.size,rows.length);
 for(const t of rows)for(const k of t.refs)assert.ok(ids.has(k),t.id+' -> '+k);
 assert.equal(summary.normalMapProperties.total,512);
 assert.equal(summary.formations.total,512);
 assert.equal(summary.event.total,256);
 assert.equal(summary.F7.total,40);
 assert.equal(summary.text.total,1712);
 assert.equal(summary.trap.total,26);
 assert.equal(summary.profile.total,report.build.views);
 assert.equal(counts.direct,246);
 assert.equal(routes.length,4);
 for(const t of routes){
  assert.equal(t.steps.length,t.path.length-1);
  assert.equal(t.beforeBattle,t.event===74);
  assert.ok(t.steps.every(d=>d.candidates.length>0));
 }
 // Freeze only this known baseline. Future builds must be able to fill gaps.
 if(report.build.sha256==='5a47761e5e1dae0904358baf4ac11bf39bd17c54ca036a55e4ba54c07eb8cfb2'){
  assert.deepEqual(rows.filter(t=>t.kind==='F7'&&t.state==='missing').map(t=>t.detail.event),[74,88,166]);
  assert.deepEqual(routes.map(t=>t.missingText),[[28],[28],[63,146],[]]);
  assert.deepEqual(routes.map(t=>t.registered),[false,false,false,true]);
  assert.equal(counts.directMatched,228);
  assert.equal(counts.roomRows,363);assert.equal(summary.room.total,360);
  assert.equal(summary.group.indexed,106);assert.equal(summary.trap.indexed,20);
  assert.equal(summary.formations.indexed,216);
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,segment,sourceSeal,sourceValid} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {npcOriginal} from '../tools/dialogue-source.mjs';
import {scriptState} from '../tools/story-field-audit.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {prepareUneTest} from '../tools/boss-preparation.mjs';
import {uneRoute} from '../tools/une-route.mjs';
import {eventTextHeader} from '../tools/battle-victory-source.mjs';

const {data:r,local}=await input(),{groups:g}=makeMapAssets(r,{verify:false});
const script=id=>decodeEvent(r,r.readUInt16LE(0x58610+2*id)).commands;
const args=(event,op)=>script(event).filter(x=>x.op===op).map(x=>x.operand);
const result=(s,id)=>scriptState(r,{fieldWorld:3},s,script(id));
function room(map,s){
 const c=stateCpu(r),m=c.m;
 c.banks=[58,59,62,63];m[0x78]=3;m[0x48]=map;
 m.set(s,0x6000);m.set(g.properties[256+map],0x780);
 m.set(g.layout[g.selection[256+map][0]],0x7400);
 c.call(0x918a);c.banks=[58,59,62,63];c.call(0xb2fd);return c;
}
const slot=(c,i)=>[0,2,3,10].map(k=>c.m[0x7000+i*16+k]);
function before(){
 const s=Buffer.alloc(1024);
 s[176]=32;s[177]=3; // bird, sleeping Une, four barriers
 s[192]=162;s[224]=1;s[41]=2; // Temple of Time F6 and F2
 return s;
}
function resolve(table,id,...flags){
 const c=stateCpu(r),p=0x50010+r.readUInt16LE(table+id*2);
 c.m.set(r.subarray(p,p+64),0x7b00);
 for(const n of flags)c.m[0x6020+(n>>3)]|=1<<(n&7);
 c.call(0x9319);return c.m[0x6c];
}

test('B2FD and EB16 select the sleeping actor only with the lute, then restore the awake actor',()=>{
 const s=before(),c=room(62,s);
 assert.deepEqual([0,1,2,3].map(i=>slot(c,i)),[
  [0,15,11,134],[133,14,12,133],[136,15,11,136],[0,14,12,135]]);
 for(const has of [false,true]){
  const flags=Buffer.alloc(32);if(has)flags[9]=2;
  const bird=npcOriginal(r,3,133,flags);
  assert.equal(bird.event,has?2:1);
  assert.equal(768+bird.dialogue[bird.event-1],has?939:938);
 }
 for(let item=152;item<176;item++){
  const t=room(62,s);
  t.m[0xa0]=136;t.a=item;segment(t,0xeaec,0xeb1b);t.step();
  assert.equal(t.pc,item===162?0xeb1d:0xeaeb);
  if(item===162){t.call(0x92ee);assert.equal(t.m[0x6c],184);}
 }
 assert.deepEqual(args(184,0xf1),[175,176,177,178]);
 assert.deepEqual(args(184,0xf8),[4,23,27,127,38]);
 assert.deepEqual(args(184,0xfc),[240,240,240,240,240,192,16,16,32,48]);
 const awake=result(s,184);
 assert.deepEqual([awake[192],awake[224],awake[176],awake[177],awake[11]],[0,0,128,2,0]);
 const reloaded=room(62,awake);
 assert.deepEqual([0,1,2,3].map(i=>slot(reloaded,i)[0]),[0,0,0,135]);
 const npc=npcOriginal(r,3,135,awake.subarray(32,64));
 assert.equal(npc.event,161);
 assert.deepEqual(args(161,0xf0).map(i=>768+npc.dialogue[i]),[943,944]);
});

test('B6F4 reserves Fire Fang before B6A6 exposes guest 8 and F2 sets the ruins switch',()=>{
 const awake=result(before(),184),c=room(62,awake);
 const m=c.m;m[0x6c]=161;m[0x71]=159;m.fill(1,0x60c0,0x6100);
 const full=Buffer.from(m.subarray(0x6000,0x6400));c.call(0xb6f4);
 assert.deepEqual([m[0x6c],m[0x76]],[0,144]);assert.ok(full.equals(m.subarray(0x6000,0x6400)));
 const ops=script(161);assert.deepEqual([ops[0].op,ops[0].operand],[246,159]);
 assert.deepEqual(args(161,0xee),[8]);assert.deepEqual(args(161,0xf8),[44,38,23,38]);
 const joined=result(awake,161),t=room(62,joined);
 t.m[0x71]=8;segment(t,0xb6a6,0xbaf1);
 assert.deepEqual([t.m[0x600b],t.m[0x65],t.m[0x64]],[8,14,158]);
 assert.deepEqual([joined[192],joined[224],joined[176],joined[39],slot(t,3)[0]],[159,1,0,2,0]);
 for(const [id,flags]of [[246,[]],[247,[34]],[248,[56]],[249,[56,35]],[250,[56,35,36]]]){
  assert.equal(resolve(0x58870,7,...flags),id);
  assert.equal(args(id,0xf1)[0],id-25);
 }
});

test('918A and 9319 gate the four adamantite barriers on recruitment and first visit',()=>{
 const s=result(result(before(),184),161);s[11]=8;
 const c=room(164,s),m=c.m;
 assert.equal(m[0x720+(m[0x500+m[0x7400+16*32+24]]&15)],60);
 for(const [flags,e] of [[[],0],[[73],0],[[57],90],[[56],0],[[56,57],0]])
  assert.equal(resolve(0x58890,60,...flags),e);
 assert.deepEqual(slot(c,0),[0,24,15,134]);
 for(let i=1;i<=4;i++)assert.deepEqual(slot(c,i),[137,24,18+i,137]);
 const ops=script(90),seq=ops.map(x=>x.op);
 assert.equal(seq[0],205);
 for(let i=1;i<=4;i++){
  const pos=seq.indexOf(16*i+15);assert.ok(pos>0);
  assert.deepEqual(seq.slice(pos+1,pos+4),[209,208,16*i+9]);
 }
 assert.deepEqual(args(90,0xf1),[65,148]);
 const next=result(s,90),back=room(164,next);
 assert.deepEqual([next[11],next[39],next[177]],[8,3,0]);
 for(let i=0;i<=4;i++)assert.equal(slot(back,i)[0],0);
});

test('Korean windows cover field messages, advice, object suffixes and the airship tutorial',async()=>{
 const header=await eventTextHeader(local.text,true,r,true);
 const ids=header.split('event_return_index[][3]={')[1].split('};')[0];
 for(const id of [836,938,939,943,944,947,948,953,175,176,177,178,65,148,221,222,223,224,225,112,113,114,115,116,117,118,824,825,826,827,828,830]){
  assert.equal(ids.split('{'+id+',').length,2,'Missing or duplicate text '+id);
 }
});

test('Campaign preparation preserves the Lute, equipment and the original battery',()=>{
 const position=[3,6,36,139],raw=Buffer.alloc(1024),battery=Buffer.alloc(32768,255);
 raw[20]=27;raw[41]=2;raw[192]=162;raw[224]=1;
 for(const [i,job]of [11,8,8,3].entries()){
  const k=256+64*i;
  raw[k]=job;raw[k+1]=25;raw[k+14]=99;
 }
 const state=sourceSeal(r,raw,position);
 state.copy(battery);
 const initial=Buffer.from(battery),src={position,slot:1,state,battery};
 const cp=prepareUneTest(r,src),grown=prepareUneTest(r,src,35);
 for(const p of [cp,grown]){
  assert.ok(sourceValid(r,p.state,1));
  assert.equal(p.state[27],88);
  assert.deepEqual(p.state.subarray(32,256),state.subarray(32,256));
  assert.deepEqual(p.battery.subarray(512),initial.subarray(512));
 }
 assert.equal(grown.state[257],34);
 assert.deepEqual(cp.state.subarray(256),state.subarray(256));
 assert.deepEqual(battery,initial);
 assert.throws(()=>prepareUneTest(r,src,34),/Ruins level/);
 assert.throws(()=>prepareUneTest(r,cp),/Expected Lute save/);
 const legs=uneRoute(r,cp.state,true,true);
 assert.deepEqual(legs.filter(l=>l.chest).map(l=>l.map),[166,168,169,170,171]);
 for(const {map,x,y,chest}of legs.filter(l=>l.chest)){
  assert.equal(Math.abs(x-chest.x)+Math.abs(y-chest.y),1);
  assert.equal(g.layout[g.selection[map+256][0]][chest.y*32+chest.x],124);
 }
 assert.deepEqual(legs.slice(-6).map(l=>l.map),[173,177,178,179,180,180]);
});

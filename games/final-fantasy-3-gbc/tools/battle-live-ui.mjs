import {check,hash} from './source.mjs';
import {liveItemIds,sharedCalls} from './rpg-catalog.mjs';
import {addTextAssets,fontMap,glyphFor,parseTsv} from './korean-text.mjs';
import {originalActionFlow} from './battle-action-source.mjs';
import {actionUi} from './battle-action-assets.mjs';
import {compactOriginalBox,originalActionUi,uiPixels,projectMessageWindows} from './battle-action-ui.mjs';
import fs from 'node:fs/promises';
import {hpGlyphs} from './battle-hp-font.mjs';
import {sourceMessage} from './battle-message-source.mjs';
import {offset} from './render-budget-source.mjs';
import {scriptSeed,scriptReference} from './battle-script-source.mjs';

// 35/B751 stores the denied marker separately from the 7400 selection
// table. Keep names for every learned ID even without an action renderer.
// The book owns its own ROM-only page, independent of the 8-bit message IDs.
export function spellBook(text,font,tiles,labels){
 const codes=[255,0x73,0xc7,0x72,0x74,0x75],rows=[];
 function glyph(code){
  if(!codes.includes(code))codes.push(code);
  return codes.indexOf(code);
 }
 for(let id=0;id<56;id++){
  const col=id%7,tier=7-Math.floor(id/7),index=col===6?49+tier:1+(col<3?24:0)+tier*3+col%3;
  const key='MSG_MAGIC_NAME_'+String(index).padStart(2,'0'),name=labels.get(key);
  const school=text.analysis.entries[0x4c8+id].raw[0];
  check(name&&school===(col===6?0x72:col<3?0x75:0x74)&&
   name.startsWith(col===6?'<IC_SMGC>':col<3?'<IC_BMGC>':'<IC_WMGC>'),'Spell page school '+key);
  const letters=[...name.slice(9)].map(ch=>glyph(glyphFor(ch,font)));
  check(letters.length&&letters.length<=4,'Spell page width '+key);
  rows.push(glyph(school),...letters,...Array(4-letters.length).fill(0));
 }
 check(codes.length<=255,'Spell page glyph count');
 // Keep both planes. Summon and black magic share their white highlights.
 return Buffer.concat([Buffer.from(rows),...codes.map(id=>
  (id>=256?text.glyphs:tiles).subarray(id*16,id*16+16))]);
}

// Source call boundaries are verification inputs, never a movie linked into
// the cartridge. Runtime owns five text records and four mutable HP rows.
export async function liveUiAssets(rom,config,{items=false,episode=null,drops=[],journey=false,region,worldRoute=false,pairedMonsters,surfaceMonsters}={}){
 const {text}=await addTextAssets(rom,{groups:{},provenance:[]},config,{verify:false});
 const font=fontMap(await fs.readFile(config.font));
 const names=['루네스','아르크','레피아','잉구스'].map(s=>Array.from(s,ch=>glyphFor(ch,font)));
 const flows=[false,true].map(enemy=>originalActionFlow(rom,{enemy}));
 const resolve=words=>words[0]>=128&&words[0]<132&&words.slice(1).every(v=>v===255)?names[words[0]-128]:words;
 const profiles=flows.map(flow=>{const ui=actionUi(text,flow);ui.hp.forEach((r,i)=>r.name=names[i]);ui.windows=ui.windows.map(resolve);return {flow,ui};});
 const rectangles=[{x:48,y:2,w:112,h:38},...projectMessageWindows(flows[0].windowDescriptors).map(r=>({...r,y:r.y-6}))];
 // Keep the HP edge fixed. Extend only a long Korean action name to
 // the left of the standard box, leaving all three actor glyphs visible.
 if(items)rectangles.push({...rectangles[2],x:32,w:72});
 const boxes=Buffer.concat(rectangles.map(r=>{const pixels=compactOriginalBox(flows[0].menuTiles,r.w,r.h),packed=Buffer.alloc(r.w*r.h/4);for(let y=0;y<r.h;y++)for(let x=0;x<r.w;x++){const at=y*r.w/4+(x>>3)*2,v=pixels[y*r.w+x];if(v&1)packed[at]|=128>>(x&7);if(v&2)packed[at+1]|=128>>(x&7);}return packed;}));
 const regionNames=new Map();
 const messages=new Map();for(const [i,id]of text.sourceIds.entries()){if(id<256)continue;const words=[];let literal=true;for(let p=0;p<text.messages[i].length;p+=2){const w=text.messages[i].readUInt16LE(p);if(!w)break;if(w<0x8000){literal=false;break;}words.push(w-0x8000);}if(literal)messages.set(id,words);}
 // The source spell label owns its white/black-school glyph. Korean markup
 // supplies text only; retain the original menu tile without redrawing it.
 for(const [id,words] of messages)if(id>=0x4c8&&id<0x520){const first=text.analysis.entries[id].tokens[0];if(first?.kind==='glyph'&&(first.code===0x74||first.code===0x75))words.unshift(first.code);}
 if(items){const bindings=JSON.parse(await fs.readFile(config.itemNames));for(const id of [...liveItemIds(rom),...sharedCalls(rom).map(c=>c.id),...drops]){const e=bindings.entries[id];check(e?.id===id&&e.reviewed&&e.sourceSha256===text.analysis.entries[0x400+id].sha256,'Reviewed live item name '+id);const first=text.analysis.entries[0x400+id].raw[0],words=[...e.ko].map(ch=>glyphFor(ch,font));
  if(first>=0x60&&first<0x80)words.unshift(first);
  messages.set(0x400+id,words);}}
 // BBF3 status 14 and subsequent recovery 4 both call op 8. Keep text local.
 if(items)for(const [id,source,category,key,ja,ko] of [
  [0x635,'300eca339026345ab542744d4b6e0693a0f1be691d5f33a8f9375aed664d5c77','system','MSG_SYSTEM_212',
   'eac06b6d7b76e04a1e784cdf39e03e85ca900c08a25c3b398a1d6dab1cb8e7a9','27e3864e8da4d2c261d860a95e1e928b5f82eab949aa56b98af67df35a598902'],
  // ROM identifiers and signatures only. Read the private paired labels at build time.
  [0x4c8,'38a8950e87137e34431f73928d51b599fbf48018402e5ab1ef88bafbbc23c16e','system','MSG_MAGIC_NAME_46',
   'b470232b2021dda328918f021546ac5edb9abca617fa019bdb3785378bc7cbc9','560f435bbe1e7dac605f8ab38aac253f57842f7975861a1f2a1dd5fdc9cb154e'],
  [0x4cd,'27e53683d80503c2aaea2ef17b30a4383ece5bb029f018a9db8dbf83b79db320','system','MSG_MAGIC_NAME_24',
   'ceaf222cf56f1adeacff75b08b1b7b9bb73f188650f96533c3b3f7d7594bb833','1e9f6ae115b0ff41e37fddbae5207ad97e0ed1e07f6bac8cd29d4f4aaa89d74e'],
  [0x4d6,'656163bd8c3ae29d343c75253a01a0d9b88f14f432aeab5ccacf4f4c09c7d5bd','system','MSG_MAGIC_NAME_40',
   'a7a6233abbd3a5d29230d9522573b7ea52ab04f52e0f55897ef6ff2a88b05450','fc41522db0151e40fa50f1d1a9ecb2fa42dcfbaa08421bce300303e4d04d5dd0'],
  [0x4d7,'f2d9ce1cc94a41db1afb51705b12c880ef415519bb9a13a40c843c1be62532fc','system','MSG_MAGIC_NAME_41',
   '7f8e424a07ab064377711cb59d1aee923a7288782178cd07de050b2a77d41a28','b2f37e59458058d7260ae8f63ff74f81525be3777165b40f160ccd838a22a725'],
  [0x4d9,'3361266a5866c1d19789d8631ac28f52744362de6a66cbad4100e3857482539f','system','MSG_MAGIC_NAME_16',
   'cda15863f98e0762431c6295adc91e6b7122559cddb06a17dcf9491ba76033e5','4907a01c0920de490a358f590807aa7c900bb6dab2433a070695f86841d14696'],
  [0x4dd,'b5eb36b1e31a65eefe6fce08789b0d96bdf4d9970f1815875a7d7bfb83c6d8ec','system','MSG_MAGIC_NAME_37',
   'dea933e9cb6f468c1ca182fe881a0be8ff63a32a8bac86b0bcc295ceeb788ca1','0538651aff799493c7f30adeb6d1ebe21d5f0eebbe86fc12b6a32e725301a7a0'],
  [0x4e5,'a510a74a680bfdf6c08e323b51b6a1d99d913dec1c3f804973aeb845a6fcb4aa','system','MSG_MAGIC_NAME_35',
   '08ea6c95fade1fb027461dd9e6e18f84a5088611f3b9a19ed171e3544feb2ba0','d54eca1d67394f16b8d986a9fd2d2001297fca1fe25a6cfc2d8d052a6941385f'],
  [0x4eb,'ea9ddcc4f1f2f544c179c437239ea22e9d323f5d09a92584c29f4b988ce50ca3','system','MSG_MAGIC_NAME_31',
   '3cbf87809ed05e9b37ab0f4d46da57c5c47ebc0ade0d41f9109aa767697e8be4','f1c3f7f5fcda25cd3367a36914c42e411e80bf747c6d90d891396c7ae0ae22f0'],
  [0x4ec,'84135ada5b54b4cbe24ab5d72e26bc4399564a5253e0570ffb7fd44371ad55e9','system','MSG_MAGIC_NAME_32',
   '76071800ea0eeaa19859de88d9c8b69dcc5562f17a9fa73f552c8b746448f756','7de18c5b79011e8d93edb3b274c6c8a50be639b524c67dcb0333e82e9cfe11d7'],
  [0x4f2,'2a465304443b7250a0b1d4330aff1fdf5dfd933f04d576717f442d49189da923','system','MSG_MAGIC_NAME_28',
   'd81e29e4ad5a8636c37c65e42bea2730889b27799dd5a040054d7a391ecba5b2','1d79d8cff3f91a7befe12ea32e799ce817b8678e3880f825756b44e5bf32f4ce'],
  [0x4f5,'1019f131c36164c9b9bdaee96d01de295b9757a86179bd947ef4042a52d9e163','system','MSG_MAGIC_NAME_04',
   'cacc5318e1c0522c6c6ea1f4334c4a4bd11d081b66309c027f94ede52d510d87','342104eaa5af1552fd8e7ee7a1f4893e30d973e1b3e70793724ca1c6008c47af'],
  [0x4f9,'85039e589664b6002f019dbfcac4cc0cbd7a9d7d3d70ecad7d633bba18792c0a','system','MSG_MAGIC_NAME_25',
   'b60b05b61deb13c148349d23f3bc5c37460636d8239623d60a862bc0b73a28a2','2743cee4e5d9d39bc6da4884bad094d358cef1ef7ebd47eee19164f76c833d55'],
  [0x4fa,'3e5747dd1c9cdf92de0ca2edba8b8d1384dc354d85bde8b884ac53ee996dc81d','system','MSG_MAGIC_NAME_26',
   'b695b55257bd3573f84e03785a1dc98b898d335c9974759ffbdce246d9afd701','6096e4879fd145a4b6f63f8530d4c364278f5af9a404046f1d5080d08d87d1cf'],
  [0x4e4,'e5fe331c35f63d8fbadbe6cf19e75e76230cfd65922cefb4fae5c7830389f027','system','MSG_MAGIC_NAME_34',
   '6b1c40ad8139cd324b6996b90dec26ce89a51ad34a7504afb7d603e85972dbe5','6e34d2facb26f8a86cd13f0ff7c873aaa7f75c5d3675e009efd744e83054802c'],
  [0x4ed,'b235d621cb981dfc8f166c8e043146837fa6358af2d9729b67cfa44ecf778bbf','system','MSG_MAGIC_NAME_33',
   '8b3cc7d8d467bc3de925a3bc32a378c1297980c64fd81a2fd06742bbb8983593','0be05aadfab5ac0d94bd50caa35f7e7359e5f632a6da1a8514f64ee064694528'],
  [0x4f3,'d4f7d79656b1501f71b7d1f2ab2e43ddd680e77beb097446aa05f5e3f0773340','system','MSG_MAGIC_NAME_29',
   'd1d69e8f8d58fa2594087dfee9ec343ba1d0a0e9bc58b485f8253a5c85784823','0570a80c99a8dfa6fb7bfd053e260ac19a41f1c3f0f885030c8a3c421cee5ccf'],
  [0x11f,'f8a9668b8014c059951f30bca21c73c843ad92f219b215a19ffbf7f6c18d3486','system','MSG_SYSTEM_242',
   '3a5608f2697821a0126aa9ea52027ca53f762b81bf153bc029ad834045dc9c81','78e2cb418c99763182db68cd5beec5692a56be752a98a11c3cf9b0f0dd5aa514'],
  // 34/9070, 9114, 919E -> 95BD. Formation 3 uses all three
  // additional name slots, even before the first party member acts.
  [0x5f2,'45f7291e082227234a259f44ee42e5b27d9fc5cb7a3aa38645d96e0a153f7920','system','MSG_MON_NAME_203','14324cd7ef639f69298a4c328b4533e1a62f9a8c6f3642856436c5f9e58793c2','4f2891c218d75afe416d244a244af8e97da14e03aba4c67cb64514cd039f30fb'],
  [0x5d4,'4b00b3f63caa672cafd9747a3d8517907afa7dd047524ca3c5ad7959a5df87be','system','MSG_MON_NAME_214','5a910aa55c6457838e10244cc65305367644657a16ea906807c24b72f95f3285','112c3c98a63d28b2c62bee00a9d59ecad64ffbeb49fd2dd46473a760cd8722ff'],
  [0x515,'aed3db7982542ac0f7664b2e134f1b83f9130c855d337106fe8fa0df1a5b995f','system','MSG_MON_ATK_01','c51b414cc3606bcfbfac95a5a7433d7c9a8c0781fd48d0769616dabce90ea2d7','9fb641b89128cf3fb7c93af6111154a64d739521aac28221ae9177c9e726ffd4'],
  [0x501,'eb70deb215d755bf751d7dddae8bc9dede747dba8e9d599b0933e6f912674269','system','MSG_MON_ATK_04','1fddc5a562ee1fbeb4fc6def7d4be4911fcdae4273b02ae3a507b170ba0ea169','4e78947fa9ad59e074741c7d4d5dd2701c11ed4f94b79a994ec4010157622d14'],
  [0x521,'83251422ae33b2f42be778e5fb4b5ce803c235da51824ab458d3f8bd286dc7d9','system','MSG_MON_NAME_02',
   'a544ac8baaf0b2b81ad5afde6208102a43fb48954dde202a00bdf53bf496b695','83b96c1bf8e59a00b5b1f4d4fea46487d2af2503b5e96e3935342e80b10f1039'],
  [0x522,'a21654955e61cbd53a4bf0a88c588621238d4c5fd02cbad72d59fbc6401c3a41','system','MSG_MON_NAME_03',
   'f1aa7a5878516ca9120fa7dafcc0f8749aea29c68769f23b34eefa939335a54e','fcca4beb18a815e76a84ea9bdcad1df9a1a6f68fd829f4f6099c3ba270a3f2af'],
  [0x523,'dab5021465777044ea3a2640ab883121c483166852854e2aadef36185de49790','system','MSG_MON_NAME_04',
   '5a53ce8328b2e4ec5aa0629251b796addfdf8feca64d5ad2003015cd0b55554d','f1b3b1966711377718bea0c3e2bf21f419a9edc74a3e6ff711d786ed8d5ea349'],
  // 31/A09D can enqueue a critical hit on the way to 34/9DE4.
  [0x654,'9350d2de8e05f31b8a1049c27386874d3f19937384a6bb3d0e3a70b7f893a3db','supplement','FF3_BATTLE_CRITICAL',
   '8675f37a4d5e7b6e5118de3ef72fc78545d141863a962f5ad0113ced7b032596','ce0f7baccd8d56827cbe799f7bf29f087949b87726e8d56c07c2ad2edfb59ff2'],
  [0x117,'52bd767afe28013b449c6b515d8d386c46289ab92022430963b653f1c60d428e','system','MSG_SYSTEM_237',
   'fcdfef63f80d411ffaeb45f73fbd2cc84b360f70a2de9452240e2bb05e244702','cddf82b5f6a552e2bbd4ab7ba3c69d7c83079a2e640f1ec01391804a9ebf8d0a'],
  [0x116,'1656c80957a7098e3f9d27a2c99ffc718f86780451cb59bfbef3f399dc18e4a0','system','MSG_SYSTEM_243',
   '9623bd8603dd4863afe94753d92b308c08c159a573120df65a6e917d1c026f7b','15949bd498ad1c7f0dbb38c0bab611dd43a9e22a3e827f2c3b725dc856bef548'],
  [0x11a,'b9be96a226ddbbdc35ca8bd6d225d00650b9b2b63821d520ae5d7d77d5bec415','system','MSG_SYSTEM_236',
   'ff839e93c6e6212564517094f974b1cedc4dcc9cba3a08bc120da0f6db1e9437','d720ebe09857e59e1df91af84f89e99031ba165011ec11230fc6d5c0023dc275'],
  [0x110,'ac8f488120dc1045f46e04c96ca6e156d77d59bc2b08bcda2cbeaa79652f751d','supplement','FF3_BATTLE_CONFUSION_RECOVERY',
   '278f6c81bc1103e2fac8605946734d287e3b09a8f51f80c55c881010ca4bbe33','ca24891785989d17d830390231525422ddfa7684f3e4f7aee22f1a52a9c1e45f']
 ]){
  if(messages.has(id))continue;
  check(text.analysis.entries[id].sha256===source,'Battle message source changed '+key);
  for(const [locale,signature] of [['ja',ja],['ko',ko]]){
   const label=parseTsv(await fs.readFile(config.translationDir+'/'+category+'_'+locale+'.txt','utf8')).get(key);
   check(label&&hash(Buffer.from(label))===signature,'Review '+key+' '+locale);
   if(locale==='ko'){
    const school=/^<IC_[BW]MGC>/.test(label);
    if(school)check(text.analysis.entries[id].raw[0]===(label.startsWith('<IC_BMGC>')?0x75:0x74),'Original spell school '+key);
    const words=[...label.replace(/^<IC_[BW]MGC>/,'')].map(ch=>glyphFor(ch,font));
    if(school)words.unshift(text.analysis.entries[id].raw[0]);
    messages.set(id,words);
   }
  }
 }
 if(items){
  const labels=parseTsv(await fs.readFile(config.translationDir+'/system_ko.txt','utf8'));
  const glyphs=s=>Array.from(s,ch=>glyphFor(ch,font));
  // Cross-checked 0520+monster with the Japanese paired dictionary.
  if(worldRoute)for(const [id,label] of [[31,31],[32,32],[33,33],[34,34],[35,35],[62,62],
   ...[211,212,213].filter(id=>pairedMonsters?.has(id)).map(id=>[id,id-7]),
   ...[75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94].filter(id=>pairedMonsters?.has(id)).map(id=>[id,id]),
   [71,71],[72,72],[73,73],[74,74],[101,100],[103,101],[104,102],[105,103],[106,104],[107,105],[108,106],[109,107],[110,108],[111,109],[112,110],[113,111],[115,113],[116,114],
   // $0520 uses a different ordering from the translated monster list.
   ...[117,118,119,120,122,123,124,125,126,127,128,129,130,131,132,133,134,135]
    .filter(id=>pairedMonsters?.has(id)).map(id=>[id,id<=124?id+9:id<=129?id-4:id-15]),[171,168],[172,169],[4,5],[5,6],[6,7],
   [7,8],[8,9],[9,10],[10,11],[11,12],[12,13],[13,14],[14,15],[15,16],[16,17],[17,18],[18,19],[19,20],[24,24],[25,25],[26,26],[27,27],[28,28],[29,29],[30,30],[36,36],[38,38],[39,39],[44,44],[45,45],[46,46],[47,47],[48,48],[49,49],[50,50],[51,51],[52,52],[54,54],[55,55],[56,56],[57,57],[58,58],[59,59],[60,60],[208,201],[207,200],[206,199],[114,198],[201,209],[37,37],[205,197],[204,196],[209,202],[217,212],
   [23,166],[40,40],[41,41],[42,42],[43,43],[95,95],[96,96],[97,97],[98,98],[100,99],[154,160],[155,161],[157,162],[158,163],[61,61],[63,63],[64,64],[65,65],[66,66],[67,67],[68,68],[69,69],[70,70],[168,164],[169,165],[170,167],
   [173,177],[175,170],[176,171],[177,172],[178,173],[218,213],[181,175],[182,176],[183,178],[184,179],[185,180],[186,181],[223,187],[189,188],[200,185],[192,184],[174,186],[194,190],
   [136,134],[137,135],[138,136],[139,137],[140,138],[142,148],[143,149],[144,150],[145,151],[146,152],[147,153],[148,154],
   ...[[149,155],[150,156],[151,157],[152,158],[153,159],[159,139],[195,191],[202,207],[215,210],[216,211],[179,174],[219,215],[220,216],[221,218],[222,217],
    [224,219],[229,225],[230,225],[187,182],[188,183],[193,189],[197,193],[198,194],[199,195],[156,220],
    [225,221],[226,222],[227,223],[228,224]].filter(([id])=>pairedMonsters?.has(id))]){
   if((id>=24&&id<=30||id===206||id===114||id===204||id===205||id<=19||id===201||id===37||[36,38,39,44,45,46,47,48,49,50,51,52,54,55,56,57,58,59,60,66,67,68,69,70,208,207].includes(id))&&!pairedMonsters)continue;
   if(pairedMonsters?!pairedMonsters.has(id):region!==undefined&&(id===23||id>=71&&id!==209)!==!!region)continue;
   const name=labels.get('MSG_MON_NAME_'+String(label).padStart(2,'0'));
   check(name,'Missing entrance monster '+id);regionNames.set(0x520+id,glyphs(name));
  }
  if(worldRoute)for(const id of [0x5d4,0x5f2,0x515,0x521,0x522,0x523]){
   // Group zero reuses the reviewed dictionary for the cave monsters.
   if(id===0x515||!pairedMonsters?.has(id-0x520))messages.delete(id);
  }
  if(worldRoute&&(!region||pairedMonsters)){
   messages.set(0x50b,glyphs(labels.get('MSG_MON_ATK_03')));
   messages.set(0x664,glyphs('상황을 살핀다'));
  }
  if(worldRoute&&region){
   // Toad (46) calls op 8 with status 15, not the spell-name slot.
   check(text.analysis.entries[0x11b].sha256==='e0f6c4b7a407b3205375b6aa452759b3fc6e263c0ba3165899a632c0922c3eb6','Toad status label');
   messages.set(0x11b,glyphs(labels.get('MSG_SYSTEM_238')));
   // A second Toad can undo the transformation. Op 8 then selects
   // 0111 (return to normal), absent from the paired system labels.
   check(text.analysis.entries[0x111].sha256==='8e236c26ddba744f6166ffd0f638dd1bbc4805603e54bc9c4e32b692cdf08b92','Transformation recovery label');
   if(!messages.has(0x111))messages.set(0x111,glyphs('원상 복귀'));
   messages.set(0x65d,glyphs(labels.get('MSG_SYSTEM_023')));
   for(const [id,k] of [[0x4cb,22],[0x4d4,21]]){
    const name=labels.get('MSG_MAGIC_NAME_'+k);
    check(name.startsWith('<IC_WMGC>')&&text.analysis.entries[id].raw[0]===0x74,'Clone spell school');
    messages.set(id,[0x74,...glyphs(name.slice(9))]);
   }
   for(const [id,k] of [[0x4c9,47],[0x4cf,43],[0x4d0,44],[0x4d1,45]]){
    const name=labels.get('MSG_MAGIC_NAME_'+k);
    check(name.startsWith('<IC_BMGC>')&&text.analysis.entries[id].raw[0]===0x75,'Tower spell school');
    messages.set(id,[0x75,...glyphs(name.slice(9))]);
   }
   messages.set(0x502,glyphs(labels.get('MSG_MON_ATK_08')));
   messages.set(0x510,glyphs(labels.get('MSG_MON_ATK_09')));messages.set(0x664,glyphs('상황을 살핀다'));}
  if(journey&&!worldRoute)for(const id of [66,67,68,70,175,176,177,178]){
   const name=labels.get('MSG_MON_NAME_'+(id>=175?id-5:id));
   check(name,'Missing journey monster '+id);messages.set(0x520+id,glyphs(name));
  }
  if(journey){
   for(const [id,key] of [[0x4f4,'30'],[0x4f6,'05']]){
    const name=labels.get('MSG_MAGIC_NAME_'+key),icon=text.analysis.entries[id].raw[0];
    check(name.startsWith(icon===0x75?'<IC_BMGC>':'<IC_WMGC>'),'Encounter spell school');
    messages.set(id,[icon,...glyphs(name.slice(9))]);
   }
   messages.set(0x503,glyphs(labels.get('MSG_MON_ATK_05')));
   messages.set(0x50c,glyphs(labels.get('MSG_MON_ATK_14')));
   messages.set(0x50d,glyphs(labels.get('MSG_MON_ATK_14')));
   messages.set(0x675,glyphs(labels.get('MSG_SYSTEM_188').slice(0,2)+' 중 방어 불가'));
  }
  // 31/BBF3 stores 28 without incrementing the queue length on
  // final petrification. Script 09 still consumes the slot via 9205.
  if(worldRoute){
   check(text.analysis.entries[0x648].sha256==='5b5350987dcd1877c0fbf139b791b8b3fb19137bc007e75d97d3f5ad9d7f7356','Petrification notice');
   messages.set(0x648,glyphs(labels.get('MSG_SYSTEM_237')+'되어 부서졌다!'));
  }
  if(journey)messages.set(0x65c,glyphs(labels.get('MSG_SYSTEM_492')));
  messages.set(0x63e,glyphs(labels.get('MSG_SYSTEM_020')));
  messages.set(0x63f,glyphs(labels.get('MSG_SYSTEM_021')));
  if(drops.length){
   // 9205 message IDs remain the lookup key. Assemble the short NES
   // notices from the user's private glossary; the newer release has
   // no capacity mechanic, so its Korean term is a port label.
   const term=n=>labels.get('MSG_SYSTEM_'+n),[gain,gil]=term(181).split(' ');
   const up=term('CS_3_001').split(' ')[1];
   messages.set(0x64d,glyphs(' '+gil+' '+gain));
   messages.set(0x64e,glyphs(' 캐퍼시티 '+gain));
   messages.set(0x660,glyphs(' '+term(182).split(' ')[1]+' '+gain));
   messages.set(0x649,glyphs(gain+': '));
   messages.set(0x640,glyphs(term(306).split(' ')[1].slice(0,2)+' '+up+'!'));
   messages.set(0x642,glyphs(term(304)+' '+up+'!'));
   for(const id of drops)check(messages.get(0x649).length+messages.get(0x400+id).length<=14,'Drop message length '+id);
  }
  for(let level=0;level<8;level++){
   const name=labels.get('MSG_MAG_INF_'+(49+level)).match(/- (.+?)[을를] 소환/);
   const spell=labels.get('MSG_MAGIC_NAME_'+(49+level)),id=0x4c8+55-level*7;
   check(name&&spell.startsWith('<IC_SMGC>')&&text.analysis.entries[id].raw[0]===0x72,'Summon label '+level);
   messages.set(id,[0x72,...glyphs(spell.slice(9))]);
   for(let i=0;i<3;i++){
    const n=3*level+i,entry=text.analysis.entries[0x607+n];
    check(entry.raw.subarray(+(i<2)).equals(text.analysis.entries[0x609+level*3].raw),'Shared summon name '+n);
    messages.set(0x607+n,[...(i<2?[entry.raw[0]]:[]),...glyphs(name[1])]);
    messages.set(0x698+n,glyphs(labels.get('MSG_SYSTEM_'+(147+n))));
   }
  }
  messages.set(0x65b,glyphs(labels.get('MSG_SYSTEM_053')));
 }
 if(episode){
  check(items && episode.width<=rectangles[2].w-7,'Episode action window size');
  messages.set(0x400+episode.slot,episode.words);
 }
 // Name windows have their own index range. Keep the 8-bit transfer ABI.
 // The 24 summon outcomes are exclusive to the system window.
 // Share the name page while it is rendered, keeping the transfer byte-sized.
 // B74A already owns the spellbook. Keep the diagnostic name rows
 // out of the general page, except scrolls that can follow a drop label.
 const extended=id=>worldRoute&&((id>=0x698&&id<0x6b0)||
  (surfaceMonsters&&((id>=0x607&&id<0x61f)||(id>=0x4c8&&id<0x500&&!drops.includes(id-0x400)))));
 // 91xx selects an item label for either the action box or the
 // victory prefix. Both halves of a drop share this dictionary.
 const itemPage=id=>pairedMonsters&&(id===0x649||(id>=0x400&&id<0x500&&!extended(id)));
 const ids=[255,...Array.from({length:10},(_,i)=>128+i),199,...new Set([...profiles.flatMap(p=>[...p.ui.hp.flatMap(r=>[...r.name,...r.value]),...p.ui.windows.flat()]),...[...messages].filter(([id])=>!extended(id)&&!itemPage(id)).flatMap(([,w])=>w)])].filter((v,i,a)=>a.indexOf(v)===i);
 check(ids.length<256,'Live UI glyph dictionary '+ids.length);const index=id=>{const n=ids.indexOf(id);check(n>=0,'Missing live UI glyph');return n;};
 // Keep HP, numerals, commands and shared target labels below 128.
 // Only the upper half of a handle depends on the active window.
 if(pairedMonsters){
  // Distribute the remaining prefix slots to the most constrained
  // vocabulary. A common syllable may free one code on each page.
  const sets=[new Set(),new Set(),new Set()];
  for(const [id,w] of regionNames)for(const g of w)sets[+surfaceMonsters.has(id-0x520)].add(g);
  for(const [id,w] of messages)if(itemPage(id)||extended(id))for(const g of w)sets[itemPage(id)?2:0].add(g);
  // The first cave and 'all targets' labels also feed the actor/target
  // renderer. A common high code would be mistaken for a regional name.
  const targets=[...messages].filter(([id])=>id===0x636||pairedMonsters.has(id-0x520));
  const prefix=new Set([...ids.slice(0,64),...targets.flatMap(([,w])=>w),...[4,5,6,20,21].flatMap(cmd=>messages.get(0x620+cmd)??[])]);
  check(prefix.size<=128,'Shared target glyphs');
  const candidates=[...new Set(sets.flatMap(p=>[...p]))];
  while(prefix.size<128){
   const pressure=sets.map(p=>[...p].filter(g=>!prefix.has(g)).length);
   const score=g=>sets.reduce((v,p,i)=>v+(p.has(g)?pressure[i]**3:0),0);
   const available=candidates.filter(g=>!prefix.has(g));
   if(!available.length)break;
   prefix.add(available.reduce((a,b)=>score(b)>score(a)?b:a));
  }
  ids.splice(0,ids.length,...prefix,...ids.filter(g=>!prefix.has(g)));
 }
 // 0520+monster is resolved when the window opens. Partition by the
 // formation's actual source page, never by an assumed monster ID cutoff.
 const nameGlyphs=[],surfaceGlyphs=[],itemGlyphs=[];
 const surface=id=>surfaceMonsters?.has(id-0x520);
 function nameIndex(page,g){
  const n=ids.indexOf(g);if(n>=0&&n<128)return n;
  if(!page.includes(g))page.push(g);
  return 128+page.indexOf(g);
 }
 const regional=g=>nameIndex(nameGlyphs,g),ground=g=>nameIndex(surfaceGlyphs,g);
 for(const [id,w] of regionNames)w.forEach(surface(id)?ground:regional);
 const inventory=g=>nameIndex(itemGlyphs,g);
 const encode=id=>itemPage(id)?inventory:extended(id)?regional:index;
 for(const [id,w] of messages){
  if(itemPage(id)){
   check(w.length<14,'Item page marker');
   if(id===0x649)for(const drop of drops)check(w.length+messages.get(0x400+drop).length<14,'Drop page marker');
   w.forEach(inventory);
  }else if(extended(id))w.forEach(regional);
 }
 // 34/99E3 uses the job's four command numbers, even when a body is
 // unavailable. Resolve 0620+command in the regional text namespace.
 // Preserve action and queued-label indices. No 8-bit dictionary wrap.
 const special=new Map();
 if(worldRoute){
  const labels=parseTsv(await fs.readFile(config.translationDir+'/system_ko.txt','utf8'));
  const terms={7:labels.get('MSG_SYSTEM_197').slice(0,3),8:labels.get('MSG_SYSTEM_204'),
   11:labels.get('MSG_SYSTEM_206'),12:labels.get('MSG_SYSTEM_202'),13:'간파하기',
   14:labels.get('MSG_SYSTEM_196'),15:labels.get('MSG_SYSTEM_207').replaceAll(' ',''),
   16:labels.get('MSG_SYSTEM_198'),17:'위협하기',18:'응원하기'};
  for(const [cmd,term] of Object.entries(terms)){
   check(term.length>0&&term.length<=4,'Command label '+cmd);
   special.set(+cmd,[...term].map(ch=>regional(glyphFor(ch,font))));
  }
 }
 // All pages share the 8-bit extent and advances. Pad only the
 // unsourced suffix with existing 8px glyphs. 255 remains the terminator.
 const longest=Math.max(nameGlyphs.length,surfaceGlyphs.length,itemGlyphs.length);
 if(pairedMonsters)for(const g of [...nameGlyphs,...surfaceGlyphs,...itemGlyphs]){
  if(ids.length>=128+longest||ids.length>=255)break;
  if(!ids.includes(g))ids.push(g);
 }
 check(ids.length<256&&longest<=127&&(!worldRoute||ids.length>=128+longest),'Regional type names fit window codes '+nameGlyphs.length+'/'+surfaceGlyphs.length+'/'+itemGlyphs.length+'/'+ids.length);
 const glyphs=Buffer.concat([...ids,...nameGlyphs,...surfaceGlyphs,...itemGlyphs].map(id=>id>=256?text.glyphs.subarray(id*16,id*16+16):flows[0].menuTiles.subarray(id*16,id*16+16)));
 const advances=Buffer.from(ids.map(id=>id===255?3:8));
 const seed=Buffer.from(profiles[0].ui.hp.flatMap(r=>[...r.name,...Array(6-r.name.length).fill(255),...r.value].map(index)));
 check(seed.length===60,'HP record ABI');
 function expected(ui,live){const raster=originalActionUi(ui,flows[0],text,{smallHp:true,wideAction:items}),pixels=uiPixels(raster,live);return Buffer.from(pixels.subarray(6*160,46*160));}
 function partyPixels(party){const hp=profiles[0].ui.hp.map((r,i)=>{const at=256+i*64+12,cur=party.readUInt16LE(at),max=party.readUInt16LE(at+2),s=sourceMessage(rom,[15,i,0,255,1,cur&255,cur>>8,max&255,max>>8,255]);return {...r,value:[...s.raw]};});return expected({hp,windows:Array.from({length:5},()=>[])},0);}
 const cases=[];
 for(const [profile,{flow,ui}]of profiles.entries()){
  const state={hp:ui.hp.map(r=>({...r})),windows:Array.from({length:5},()=>[])};let live=0;
  for(const e of flow.events.filter(e=>e.kind==='open'||e.kind==='close')){
   const words=e.kind==='open'?ui.windows[e.window]:[];state.windows[e.window]=words;live=e.live;
   cases.push({profile,sourceBoundary:e.at,kind:e.kind,window:e.window,request:[e.kind==='open'?1:2,e.window,words.length,...words.map(index)],pixels:expected(state,live).toString('hex'),live});
  }
  for(const h of flow.hp.slice(4)){const row=state.hp[h.slot];row.value=[...h.raw.subarray(8,17)];cases.push({profile,kind:'hp',window:h.slot,request:[3,h.slot,15,...[...row.name,...Array(6-row.name.length).fill(255),...row.value].map(index)],pixels:expected(state,live).toString('hex'),live});}
 }
 for(const c of cases){const top=c.kind==='hp'?5+c.window*8:rectangles[c.window+1].y,h=c.kind==='hp'?8:14;c.patternBytes=(Math.floor((top+h-1)/8)-Math.floor(top/8)+1)*320;}
 const input=(op,v,item=0,next=255,script=1,current=0,max=0,mode=255)=>[op,v,item,next,script,current&255,current>>8,max&255,max>>8,mode];
 const decimal=words=>Number(words.filter(v=>v!==255).map(v=>v-128).join(''));
 for(const c of cases){const flow=profiles[c.profile].flow;
  if(c.kind==='hp'){const raw=flow.hp[4+c.window].raw;c.semantic=input(15,c.window,0,255,1,decimal([...raw.subarray(8,12)]),decimal([...raw.subarray(13,17)]));}
  else {const v=c.window===0?0:c.window===1?166:c.window===2?2:65;c.semantic=input(c.kind==='open'?5+c.window:c.window,v,c.window===1?1:0);}
  const s=sourceMessage(rom,c.semantic);c.sourceId=s.sourceId;c.wait=s.wait;c.rewind=s.rewind;c.error=0;c.draw=true;
  if(c.kind==='open'&&s.sourceId===65535){const name=names[c.semantic[1]];c.request=[1,c.window,6,...[...name,...Array(6-name.length).fill(255)].map(index)];}
 }
 // New probes use unformatted source inputs. The oracle executes the actual
 // 6502 handlers; it does not duplicate the C selector's arithmetic.
 const state={hp:profiles[1].ui.hp.map(r=>({...r})),windows:Array.from({length:5},()=>[])};let live=0;
 const monsters=Buffer.alloc(12);
 function probe(semantic,record=true){const s=sourceMessage(rom,semantic,monsters);let error=0,words=[];
  if(s.kind==='unsupported')error=2;
  else if(s.kind==='open'){
   if(s.sourceId===65535){const name=names[semantic[1]];words=[...name,...Array(6-name.length).fill(255)];}
   else if(!messages.has(s.sourceId))error=3;
   else words=[...(semantic[0]===6&&semantic[2]===0&&semantic[1]>0&&semantic[1]<33?[...s.raw.subarray(0,2)]:[]),...messages.get(s.sourceId)];
   if(!error&&(words.length>14||words.reduce((n,w)=>n+(w===255?3:8),0)>rectangles[items&&s.window===1?6:s.window+1].w-7))error=4;
  }
  const draw=!error&&['open','close','hp'].includes(s.kind);let request=[],patternBytes=0;
  if(draw){if(s.kind==='open'){state.windows[s.window]=words;live|=1<<s.window;request=[1,s.window,words.length,...words.map(encode(s.sourceId))];}
   else if(s.kind==='close'){live&=~(1<<s.window);request=[2,s.window,0];}
   else {state.hp[s.window].value=[...s.raw];const row=state.hp[s.window];request=[3,s.window,15,...[...row.name,...Array(6-row.name.length).fill(255),...row.value].map(index)];}
   const top=s.kind==='hp'?5+s.window*8:rectangles[s.window+1].y,h=s.kind==='hp'?8:14;patternBytes=(Math.floor((top+h-1)/8)-Math.floor(top/8)+1)*320;
  }
  const result={profile:2,kind:s.kind,window:s.window,semantic,sourceId:s.sourceId,wait:s.wait,rewind:s.rewind,error,draw,request,patternBytes,pixels:draw?expected(state,live).toString('hex'):undefined,live};if(record)cases.push(result);return result;
 }
 for(let v=0;v<256;v++)probe(input(6,v));
 for(let v=0;v<256;v++){
  const status=probe(input(8,v));
  if(worldRoute&&region&&(v===5||v===15))
   check(status.draw&&status.sourceId===0x10c+v,'Toad status must fit the op 8 window '+v);
 }
 for(let v=0;v<144;v++)probe(input(9,v));
 for(const op of [5,7])for(const v of [0,1,2,3,128,135,255,...(op===7?[136]:[])])probe(input(op,v));
 for(const script of [0,1,5])probe(input(3,0,0,65,script));
 for(let op=0;op<5;op++){probe(input(op,1));probe(input(op,255));}
 for(const v of [0,1,9,10,99,100,999,1000,9999,10000,65535])probe(input(15,v%4,0,255,1,v,65535-v));
 const scripts={cases:[],patternBytes:0};let hidden=false;
 for(const [tag,seed,autonomous,blocked]of [
  ['message-wait',scriptSeed(2,{speed:4}),false,false],
  ['actor-message',scriptSeed(4,{speed:8,names:[0,255,255,255]}),false,false],
  ['no-effect',scriptSeed(255,{effect:0}),false,false],
  ['autonomous-wait',scriptSeed(2,{speed:4,messages:[]}),true,false],
  ['animation-owner',scriptSeed(0,{speed:8,names:[0,255,1,255],messages:[]}),false,true]
 ]){let trace=scriptReference(rom,seed);if(blocked)trace=trace.slice(0,trace.findIndex(e=>e.state[23]===4)+1);const observations=[];
  for(const e of trace){const s=e.state,kind=s[23],op=s[24];if(!autonomous)observations.push({state:s.toString('hex'),shot:kind!==2,pixels:kind!==2?expected(state,live).toString('hex'):undefined,hidden});
   if(kind===1){const v=op<4?s[5+op]:op===4?s[9]:op<9?s[op]:s[9+s[20]],r=probe(input(op,v,s[4],s[9+s[20]],s[0]),false);check(!r.error,'Registered live script message');scripts.patternBytes+=r.patternBytes;}
   if(kind===5)hidden=true;
  }
  const terminal=Buffer.from(trace.at(-1).state);if(!blocked){terminal[23]=0;terminal[25]=1;}
  scripts.cases.push({tag,seed:[...seed],autonomous,blocked,observations,terminal:terminal.toString('hex'),hidden,pixels:expected(state,live).toString('hex'),waitFrames:trace.filter(e=>e.state[23]===2).length});
 }
 const messageIndex=[],messageWords=[];for(const [id,words]of messages){const at=messageWords.length;messageIndex.push(id&255,id>>8,at&255,at>>8,words.length|(itemPage(id)?64:0));messageWords.push(...words.map(encode(id)));}
 for(const [id,words] of regionNames){
  check(!messages.has(id),'Distinct region name '+id.toString(16));
  const at=messageWords.length;
  check(words.length<14,'Name must leave the window page byte free');
  messageIndex.push(id&255,id>>8,at&255,at>>8,words.length|(surface(id)?128:0));
  messageWords.push(...words.map(surface(id)?ground:regional));
 }
 // World 9205 lookups share the original text ID. Sort just the five-byte
 // pointers, leaving the glyph pages and the word stream unchanged.
 if(worldRoute){
  const rows=Array.from({length:messageIndex.length/5},(_,i)=>messageIndex.slice(i*5,i*5+5));
  const key=row=>row[0]+256*row[1];
  rows.sort((a,b)=>key(a)-key(b));
  check(rows.length*5<=16384&&rows.every((r,i)=>!i||key(rows[i-1])<key(r)),'World message directory');
  messageIndex.splice(0,messageIndex.length,...rows.flat());
 }
 // Decode the five-byte records as the window renderer will, including
 // redraw after a second message has replaced the global source ID.
 if(pairedMonsters)for(let i=0;i<messageIndex.length;i+=5){
  const [lo,hi,a,b,len]=messageIndex.slice(i,i+5),id=lo+256*hi;
  const expected=regionNames.get(id)??messages.get(id);
  const page=len&128?surfaceGlyphs:len&64?itemGlyphs:
   pairedMonsters.has(id-0x520)||id===0x636||extended(id)?nameGlyphs:ids;
  check(expected.length===(len&63)&&expected.every((g,j)=>{
   const code=messageWords[a+256*b+j];
   return code<ids.length&&g===(code<128||page===ids?ids[code]:page[code-128]);
  }),'Window glyph ownership '+id.toString(16));
 }
 let boxOffset=0;const rect=rectangles.map(r=>{const b=[r.x,r.y,r.w,r.h,boxOffset&255,boxOffset>>8];boxOffset+=r.w*r.h/4;return b;});
 const menuLabels=Buffer.alloc(32*5,255);for(let cmd=0;cmd<32;cmd++){const w=messages.get(0x620+cmd);if(w&&w.length<=4){menuLabels[cmd*5]=w.length;w.map(index).forEach((v,i)=>menuLabels[cmd*5+1+i]=v);}}
 for(const [cmd,word] of special)menuLabels.set([word.length,...word],cmd*5);
 if(worldRoute)for(const cmd of [4,5,6,20,21]){
  const at=cmd*5,len=menuLabels[at];
  check(len>0&&len<=4&&menuLabels.subarray(at+1,at+1+len).every(x=>x<128),'Shared menu glyph '+cmd);
 }
 const mb=compactOriginalBox(flows[0].menuTiles,48,38),commandBox=compactOriginalBox(flows[0].menuTiles,40,38),menuBox=Buffer.alloc(560);for(let y=2;y<40;y++)for(let x=0;x<56;x++){const v=x>=16?commandBox[(y-2)*40+x-16]:mb[(y-2)*48+x],at=y*14+(x>>3)*2;if(v&1)menuBox[at]|=128>>(x&7);if(v&2)menuBox[at+1]|=128>>(x&7);}
 const book=items?spellBook(text,font,flows[0].menuTiles,parseTsv(await fs.readFile(config.translationDir+'/system_ko.txt','utf8'))):null;
 return {itemCount:itemGlyphs.length,nameCount:nameGlyphs.length,surfaceCount:surfaceGlyphs.length,menuLabels,menuBox,partyPixels,book,boxes,glyphs,hpGlyphs,advances,seed,rect:Buffer.from(rect.flat()),palette:flows[0].menuPalette,message_index:Buffer.from(messageIndex),message_words:Buffer.from(messageWords),message_types:Buffer.from(rom.subarray(offset(0x34,0x9575),offset(0x34,0x9575)+72)),messageCount:messages.size+regionNames.size,initial:expected(profiles[0].ui,0),cases,scripts,glyphCount:ids.length,source:flows[0].source,namesPolicy:'Explicit Korean party-name inputs for the diagnostic; not canonical names read from the Japanese ROM.'};
}

export function liveUiRgb(rgb,pixels,palette){const out=Buffer.from(rgb);for(let y=0;y<40;y++)for(let x=0;x<160;x++){if(y<2)continue;const v=palette.readUInt16LE(pixels[y*160+x]*2),at=((y+104)*160+x)*3,r=v&31,g=v>>5&31,b=v>>10;out.set([Math.min(240,(r*26+g*4+b*2)>>2),Math.min(240,(g*24+b*8)>>2),Math.min(240,(r*6+g*4+b*22)>>2)],at);}return out;}

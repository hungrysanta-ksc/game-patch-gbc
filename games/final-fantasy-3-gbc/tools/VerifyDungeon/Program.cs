using System.Runtime.InteropServices;using System.Text;using System.Text.Json;using System.Diagnostics;
class Program {
 // A 15.6 ms Sleep quantum per debugger poll dwarfs a short LCD step.
 // Use a process-local one-shot timer. Never change emulated clock rates
 // or the system timer resolution. Older hosts retain the normal wait.
 [DllImport("kernel32.dll",EntryPoint="CreateWaitableTimerExW",ExactSpelling=true)]
 static extern Microsoft.Win32.SafeHandles.SafeWaitHandle CreateTimer(IntPtr attr,IntPtr name,uint flags,uint access);
 [DllImport("kernel32.dll",ExactSpelling=true)]
 static extern bool SetWaitableTimer(Microsoft.Win32.SafeHandles.SafeWaitHandle handle,ref long time,int period,IntPtr callback,IntPtr arg,bool resume);
 static EventWaitHandle? poll;
 static void PausePoll(){
  long delay=-10000;
  if(poll!=null&&SetWaitableTimer(poll.SafeWaitHandle,ref delay,0,IntPtr.Zero,IntPtr.Zero,false)){poll.WaitOne();return;}
  Thread.Sleep(1);
 }
 static void Wait(Func<bool> f){var t=Stopwatch.StartNew();while(!f()){if(t.ElapsedMilliseconds>30000)throw new Exception("Debugger timeout");PausePoll();}}
 static void Step(int n=1,int kind=6){var before=Core.GetTimingInfo(7).clock;Core.Step(7,n,kind);Wait(()=>Core.GetTimingInfo(7).clock>before&&Core.IsExecutionStopped()&&Core.IsPaused());}
 static void Main(string[] args){using var doc=JsonDocument.Parse(File.ReadAllText(args[0]));var c=doc.RootElement;
 if(c.TryGetProperty("campaignSave",out _)||c.TryGetProperty("campaignResume",out _))Core.RequireInputOnly();
 string Text(string k)=>c.GetProperty(k).GetString()!;var addresses=c.GetProperty("symbols").EnumerateObject().ToDictionary(x=>x.Name,x=>x.Value.GetUInt32());
 uint Addr(string k)=>addresses[k];
 int profileBytes=c.TryGetProperty("paired",out var pairedImage)&&pairedImage.GetBoolean()?2:1;
 uint Num(string k,int n=1){uint v=0;for(int i=0;i<n;i++)v|=(uint)Core.GetMemoryValue(7,Addr(k)+(uint)i)<<(i*8);return v;}
 void Put(string k,uint v){Core.SetMemoryValue(7,Addr(k),(byte)v);}
 void Write(string k,string hex){var b=Convert.FromHexString(hex);for(int i=0;i<b.Length;i++)Core.SetMemoryValue(7,Addr(k)+(uint)i,b[i]);}
 string Mem(int type,uint a,int n){var b=new byte[n];Core.GetMemoryValues(type,a,a+(uint)n-1,b);return Convert.ToHexString(b).ToLowerInvariant();}
 string Bytes(string k,int n)=>Mem(7,Addr(k),n);byte F(uint i)=>Core.GetMemoryValue(7,Addr("field")+i);
 void Assert(bool ok,string message){if(!ok)throw new Exception(message+" phase="+Num("scene_phase")+" field="+Bytes("field",79));}
 NativeLibrary.SetDllImportResolver(typeof(Core).Assembly,(n,a,p)=>n=="MesenCore.dll"?NativeLibrary.Load(Text("dll")):IntPtr.Zero);
 bool denseCast=c.TryGetProperty("denseCast",out var cast8)&&cast8.GetBoolean();
 bool mixed=denseCast&&c.TryGetProperty("mixed",out var mixedFlag)&&mixedFlag.GetBoolean();
 string? queued=mixed&&c.TryGetProperty("queued",out var queueFlag)?queueFlag.GetString():null;
 bool casterKO=mixed&&c.TryGetProperty("casterKO",out var ko)&&ko.GetBoolean();
 bool lastHero=casterKO&&c.GetProperty("lastHero").GetBoolean();
 int learned=denseCast&&c.TryGetProperty("learned",out var school)?school.GetInt32():0;
 int group=denseCast&&c.TryGetProperty("group",out var groupId)?groupId.GetInt32():0;
 int family=c.TryGetProperty("family",out var branchId)?branchId.GetInt32():-1;
 using var wait=(family>=0||c.TryGetProperty("journey",out _))&&OperatingSystem.IsWindows()?new EventWaitHandle(false,EventResetMode.AutoReset):null;
 if(wait!=null){
  var handle=CreateTimer(IntPtr.Zero,IntPtr.Zero,2,0x100002);
  if(handle.IsInvalid)handle.Dispose();else{wait.SafeWaitHandle=handle;poll=wait;}
 }
 int summonJob=group==27?c.GetProperty("summonJob").GetInt32():0;
 bool vanished=group!=0&&c.TryGetProperty("vanished",out var singleLoss)&&singleLoss.GetBoolean();
 bool combined=group!=0&&c.TryGetProperty("combined",out var both)&&both.GetBoolean();
 bool loss=vanished||combined||(group!=0&&mixed&&!casterKO);
 bool cure=learned==40&&c.GetProperty("cure").GetBoolean();
 bool position=c.TryGetProperty("position",out _);
 bool eventBattle=c.TryGetProperty("eventId",out var eventId),foe=c.TryGetProperty("foe",out _);
 var victories=new List<object>();
 int frames=0;
 bool journeyMode=c.TryGetProperty("journey",out _);
 bool crossing=c.TryGetProperty("crossing",out var passage)&&passage.ValueKind==JsonValueKind.Object;
 bool recordingBoundary=false;
 var crossingFrames=new List<object>();
 bool sweepBatch=false;
 bool towerRoute=c.TryGetProperty("towerBattles",out var towerRun)&&towerRun.GetBoolean();
 bool darkCampaign=c.TryGetProperty("grove",out var chapterDark)&&chapterDark.TryGetProperty("dark",out _);
 bool darkJourney=darkCampaign||c.TryGetProperty("tozus",out var south)&&south.TryGetProperty("dark",out _);
 // Aerial encounters on the surface and the long, unescapable
 // 316..321 sequence need a whole-route budget independent of a turn.
 int frameLimit=!journeyMode?24000:darkJourney?1600000:c.TryGetProperty("djinn",out _)?450000:towerRoute?800000:180000;
 bool story=c.TryGetProperty("story",out var storyArg)&&storyArg.GetBoolean();
 bool castle=story&&eventId.GetByte()==142;
 var storyShots=new List<object>();
 var waterFrames=new List<string>();
 string Status()=> $"frame={frames} pos={(F(0)+7)&63},{(F(1)+7)&63} map={F(24)} mode={F(19)} step={F(5)} revision={Num("story_revision")} cmd={Num("npc_pc",2)} text={Num("npc_text_id",2)} npc={Num("npc_error")} fault={Num("scene_fault")} field={F(16)} video={F(39)} asset={Num("asset_error")} textError={Num("text_error")}";
 bool journeyBoss=false;
 int shotIndex=0;
 var journeyTurns=new List<string>();
 var finalPages=new List<object>();string? finalTiles=null;
 var warpPages=new List<object>();string? warpTiles=null;
 void VictoryShot(string label){
  Audit.TakeScreenshot();
  victories.Add(new{label,frames,shot=shotIndex++,state=Bytes("ff3_game_state",1024),records=Mem(39,0x5000,828),uses=Mem(39,0x5000+1584,16),counts=Mem(39,0x5000+1020,4),rng=Bytes("battle_rng_cursor",4),action=Bytes("action_script",29),reward=Mem(7,0xd810,94),motion=Bytes("party_motion",39),pc=Num("npc_pc",2),resume=Num("scene_event_resume",2),text=Num("npc_text_id",2),screen=ItemScreen()});
 }
 void FinishStory(){
  int startStory=frames;
  while(F(19)!=0||Num("npc_active")!=0){
   if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
    Frame();Frame();StoryShot("text-"+Num("npc_text_id",2)+"-"+Num("text_page"));PageButton();
   }else Frame();
   Assert(frames-startStory<7200,"Finish event "+Status());
  }
  Frame();Frame();Frame();StoryShot("event-done");
 }
 void FinishVictory(uint cycle){
  int start=frames;
  VictoryShot("result");
  int beat=0,n=0;
  while(Num("scene_phase")==3){
   Assert(frames-start<12000&&Num("action_blocked")+Num("defeat_error")==0,"Victory stage "+Num("defeat_phase")+" message "+Num("message_source",2)+" block "+Num("action_blocked"));
   if(Num("defeat_phase")==3&&Num("party_pending")==0){
    uint actor=(uint)Enumerable.Range(0,4).FirstOrDefault(i=>(Core.GetMemoryValue(39,(uint)(0x5001+i*64))&0xe8)==0);
    uint tile=Core.GetMemoryValue(44,34+24*actor);
    if(beat<4&&tile==(beat%2==0?57u+6*actor:1u+14*actor)){
     Frame();Frame();VictoryShot(new[]{"cheer","rest","cheer-2","rest-2"}[beat++]);
    }
   }
   if(Num("action_enabled")!=0&&Core.GetMemoryValue(7,Addr("action_script")+23)==3){
    Frame();Frame();VictoryShot("notice-"+n++);
    Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
    Until(()=>Core.GetMemoryValue(7,Addr("action_script")+23)!=3,"Reward acknowledgement",90);Keys("");
   }
   Frame();
  }
  Until(()=>Num("scene_phase")==1&&Num("scene_cycles")==cycle,"Victory field restore",1400);
 }
 void StoryShot(string label,object? flight=null){
  Audit.TakeScreenshot();
  bool worldRegisters=crossing||recordingBoundary;
  storyShots.Add(new{label,frames,flight,guest=addresses.ContainsKey("field_guest")?Bytes("field_guest",12):null,worldFirstBank=worldRegisters?Num("world_first_bank"):0u,worldSound=worldRegisters?Num("world_sound"):0u,oamClock=c.TryGetProperty("worldBoot",out _)?Num("world_oam_clock"):0u,shot=shotIndex++,serial=Num("native_external_serial",2),after=Num("scene_cycles")!=0,field=Bytes("field",c.TryGetProperty("worldBoot",out _)?80:79),part1=Bytes("object_part1",192),part2=Bytes("object_part2",192),pc=Num("npc_pc",2),text=Num("npc_text_id",2),page=Num("text_page"),revision=Num("story_revision"),state=Bytes("ff3_game_state",1024),world=Num("story_world"),origin=new[]{Num("story_world_x"),Num("story_world_y")},scroll=Mem(7,0xff42,2),screen=ItemScreen()});
 }
 void Travel(string path){
  foreach(char key in path){
   // Control only the field encounter RNG to isolate this scripted
   // encounter from random fights. Movement and map events use buttons.
   if(F(25)>0&&F(14)%20==0)Core.SetMemoryValue(7,Addr("field")+14,73);
   int n=F(28)|(F(29)<<8),rev=(int)Num("story_revision");
   Keys(key.ToString());
   for(int t=0;;t++){
    Assert(t<160,"Approach "+key+" "+Status());
    Frame();
    if(F(5)!=0||F(10)!=0)Keys("");
    if((F(28)|(F(29)<<8))!=n&&F(5)==0)break;
   }
   Keys("");
   if(F(10)!=0||Num("story_transition")!=0)Until(()=>Num("story_revision")!=rev,"Stair "+Status(),600);
   Frame();Frame();
  }
 }
 void PageButton(){
  var page=Num("text_page");var pc=Num("npc_pc",2);
  Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
  Until(()=>Num("text_visible")==0||Num("text_page")!=page||Num("npc_pc",2)!=pc,"Page "+Status(),150);
  Keys("");Frame();Frame();
 }
 string floorRoute="DDDDDDDDDDDRRDRDDDDDDDDDDDDDLLLLLLULULLLLDDDLLLLLLLLDDD";
 string bossRoute="DDDDDDDRRRRRRRRRUUUUURRRRRRRRRDDDDDDDDDDD";
 string ReverseRoute(string route)=>new string(route.Reverse().Select(k=>k=='D'?'U':k=='U'?'D':k=='R'?'L':'R').ToArray());
 bool victory=c.TryGetProperty("victory",out var winArg)&&winArg.GetBoolean();
 bool escaped=c.TryGetProperty("escapeReturn",out var returnArg)&&returnArg.GetBoolean();
 bool filtered=c.TryGetProperty("filtered",out var filterArg)&&filterArg.GetBoolean();
 int castSlot=denseCast?c.GetProperty("caster").GetInt32():1;
 bool denseMenu=c.TryGetProperty("denseMenu",out var denseOptionMenu)&&denseOptionMenu.GetBoolean();
 bool stockMode=c.TryGetProperty("stockMode",out var stockOption)&&stockOption.GetBoolean();
 bool confusedMode=c.TryGetProperty("confusedMode",out var confusedOption)&&confusedOption.GetBoolean();
 bool coverMode=c.TryGetProperty("coverMode",out var coverOption)&&coverOption.GetBoolean();
 bool statusActions=c.TryGetProperty("statusActions",out var statusActionOption)&&statusActionOption.GetBoolean();var specialShots=new List<object>();var statusMessages=new List<object>();object? statusIntro=null;
 bool roundsMode=c.TryGetProperty("rounds",out var roundsOption)&&roundsOption.GetBoolean();bool roundsDeath=c.TryGetProperty("roundsDeath",out var roundsDeathOption)&&roundsDeathOption.GetBoolean();bool roundsRetarget=c.TryGetProperty("roundsRetarget",out var retargetOption)&&retargetOption.GetBoolean();var roundShots=new List<object>();
 string killCase=c.TryGetProperty("killCase",out var killOption)?killOption.GetString()!:"partial";
 byte sharedItem=c.TryGetProperty("sharedItem",out var sharedId)?sharedId.GetByte():(byte)0;
 bool itemMode=c.TryGetProperty("items",out var itemOption)&&itemOption.GetBoolean();
 bool itemStone=c.TryGetProperty("itemStone",out var itemStoneOption)&&itemStoneOption.GetBoolean();
 bool itemElixir=c.TryGetProperty("itemElixir",out var itemElixirOption)&&itemElixirOption.GetBoolean();
 byte episodeSlot=c.TryGetProperty("episodeSlot",out var episodeOption)?episodeOption.GetByte():(byte)0;
 bool itemBodyProbe=c.TryGetProperty("itemBodyProbe",out var itemBodyOption)&&itemBodyOption.GetBoolean();
 bool menuGuard=c.TryGetProperty("menuGuard",out var menuGuardOption)&&menuGuardOption.GetBoolean();
 bool menuStoneHead=c.TryGetProperty("menuStoneHead",out var menuHeadOption)&&menuHeadOption.GetBoolean();
 bool menuStone=c.TryGetProperty("menuStone",out var menuStoneOption)&&menuStoneOption.GetBoolean();
 bool menuAuto=c.TryGetProperty("menuAuto",out var menuAutoOption)&&menuAutoOption.GetBoolean();
 bool menuMode=c.TryGetProperty("menu",out var menuOption)&&menuOption.GetBoolean();var menuShots=new List<object>();object? menuBase=null;
 bool collectionMode=c.TryGetProperty("collection",out var collectionOption)&&collectionOption.GetBoolean();var collectionRuns=new List<object>();
 bool turnMode=c.TryGetProperty("turns",out var turnOption)&&turnOption.GetBoolean();object? turnRun=null;
 bool castMode=c.TryGetProperty("casts",out var castOption)&&castOption.GetBoolean();var castRuns=new List<object>();object? rejectedCast=null;
 var audio=new List<object>();var requests=new List<object>();var shots=new List<object>();var entries=new List<object>();var commands=new List<object>();bool ailmentMode=c.TryGetProperty("ailments",out var ailmentOption)&&ailmentOption.GetBoolean();bool commandMode=c.TryGetProperty("commands",out var commandOption)&&commandOption.GetBoolean();bool deathMode=c.TryGetProperty("death",out var deathOption)&&deathOption.GetBoolean();bool stoneMode=c.TryGetProperty("stone",out var stoneOption)&&stoneOption.GetBoolean();bool denseMode=c.TryGetProperty("denseStone",out var denseOption)&&denseOption.GetBoolean();var denseRuns=new List<object>();int partyActor=stoneMode?1:0;bool deathAutomatic=c.TryGetProperty("deathAutomatic",out var autoOption)&&autoOption.GetBoolean();var stoneUpdates=new List<object>();var stoneMagicFrames=new List<object>();object? stoneMagicAfter=null;var magicFrames=new List<object>();object? magicAfter=null;var deathFrames=new List<object>();var postDeathFrames=new List<object>();int deathPicture=-1;uint external=0;int script=-1;bool done=false,detailAuditCaptured=false;string audioBase="";
 var itemScrollShots=new List<object>();uint itemScrollLastStep=0;
 uint stockShotSerial=0;string stockPicture="";int stockStable=0;
 object ItemScreen()=>new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40),itemRaster=new{active=Num("item_video_active"),x=Core.GetMemoryValue(39,0x1000+Addr("item_video")-0xd000),page=Core.GetMemoryValue(39,0x1000+Addr("item_video")-0xd000+1),top=(Core.GetMemoryValue(7,0xff40)&0xe7)|(Num("resident_page")!=0?8:0)|(Num("stone_live")!=0?0:16)}};
 // Capture the just-completed PPU frame at LY144+4 before the next
 // VBlank publication. No game state is modified by this phase alignment.
 void CaptureItem(){  if(itemMode&&Num("scene_phase")==3&&Num("item_video_active")==1){
   if(Core.GetMemoryValue(39,0x1000+Addr("item_video")-0xd000+8)!=0){var failureLog=new StringBuilder(65536);Audit.GetScriptLog(script,failureLog,65536);File.WriteAllText(Text("output")+".raster.log",failureLog.ToString());}
   Assert(Core.GetMemoryValue(39,0x1000+Addr("item_video")-0xd000+8)==0,"Item raster deadline "+Mem(39,0x1000+Addr("item_video")-0xd000,10));uint stepNow=Core.GetMemoryValue(39,0x1000+Addr("item_video")-0xd000+5);
   if((stepNow!=0||itemScrollLastStep!=0)&&stepNow!=itemScrollLastStep){Audit.TakeScreenshot();var clock=Core.GetTimingInfo(7);itemScrollShots.Add(new{before=menuShots.Count,frame=frames,master=clock.clock,rate=clock.rate,video=Mem(39,0x1000+Addr("item_video")-0xd000,10),item=Mem(39,0x5000+1520,14),canonical=Bytes("ff3_game_state",1024),screen=ItemScreen()});}itemScrollLastStep=stepNow;
  }else itemScrollLastStep=0;
 }
 // Confirmed numerals rotate even when no key is held. Pair the
 // just-scanned screen with its own OAM before DMA also in plain menus.
 // Keep all eight two-pixel B45C steps visible to the observer. The
 // regular journey batches eight frames between command samples.
 bool TraceRow()=>c.TryGetProperty("jobRoute",out _)&&(c.TryGetProperty("jobStatus",out _)||Core.GetMemoryValue(39,0x5000+1008) is 2 or 3)||
  c.TryGetProperty("towerMirror",out var tower)&&tower.TryGetProperty("finale",out _)&&Num("scene_formation",2)==376&&Num("death_video_picture") is >=250 and <=254;
 void Frame(){if(sweepBatch){Step(8);frames+=7;}else if((itemMode||menuMode)&&Num("scene_phase")==3&&(Num("item_video_active")==1||((denseMenu||menuMode)&&Num("menu_enabled")!=0&&(denseCast||Num("menu_enabled")!=3)))){Step(144,7);Step(4,4);}else if(journeyMode&&Num("scene_phase")==3&&Num("menu_enabled")==3&&Num("command_phase")!=0&&(!journeyBoss||Num("command_phase")!=3)&&!TraceRow()){Step(8);frames+=7;}
  else Step();frames++;if(itemMode)CaptureItem();for(int i=0;Num("native_irq_busy")!=0||(Core.GetMemoryValue(7,0xff70)&7)!=1;i++){Assert(i<20000,"IRQ yield");Step(c.TryGetProperty("journey",out _)?160:17,0);}
  if(Num("native_underruns",2)!=0){var failureAudioLog=new StringBuilder(65536);Audit.GetScriptLog(script,failureAudioLog,65536);File.WriteAllText(Text("output")+".audio-failure.log",failureAudioLog.ToString());Audit.TakeScreenshot();File.WriteAllText(Text("output")+".failure.json",JsonSerializer.Serialize(new{frames,video=Bytes("item_video",10),active=Num("item_video_active"),menu=Num("menu_enabled"),work=Num("party_work"),busy=Num("text_transfer_busy"),screen=ItemScreen()}));}
  Assert(frames<frameLimit,"Bounded route");Assert(Num("scene_fault")+Num("scene_arena_fault")+Num("memory_fault")+Num("text_transfer_fault")+Num("ff3_error")+Num("native_underruns",2)+Num("native_max_late",2)==0,(story?Status():"")+" Shared runtime/audio scene="+Num("scene_fault")+" arena="+Num("scene_arena_fault")+" memory="+Num("memory_fault")+" transfer="+Num("text_transfer_fault")+" engine="+Num("ff3_error")+" underrun="+Num("native_underruns",2)+" late="+Num("native_max_late",2));
  if(Num("scene_phase")==1)Assert((F(16)==0||F(16)==4)&&F(39)+Num("asset_error")+Num("npc_error")+Num("text_error")==0,"Field runtime npc="+Num("npc_error")+" event="+Num("npc_event")+" text="+Num("npc_text_id",2)+" error="+Num("text_error")+" asset="+Num("asset_error")+" "+(story?Status():""));
  if(Num("scene_phase")==3)Assert(Num("party_error")==0,"Battle runtime party="+Num("party_error")+" defeat="+Num("defeat_error")+" victory="+Mem(7,0xd810,32)+" actors="+Bytes("party_state",32)+" status="+Mem(39,0x5000,2)+Mem(39,0x5040,2)+Mem(39,0x5080,2)+Mem(39,0x50c0,2)+" resident="+Num("resident_error")+" death="+Num("death_video_error")+" terrain="+Num("terrain_fault")+" stone="+Num("stone_error")+" live="+Num("live_party_error"));
  uint serial=Num("native_external_serial",2);if(serial!=external){Assert(serial==external+1||(story||journeyMode)&&serial>external,"Sound request sequence");external=serial;requests.Add(new{tick=Num("native_external_tick",2),op=Num("native_external_op"),arg=Num("native_external_arg")});}
  if(stockMode&&Num("command_phase")==1&&Core.GetMemoryValue(39,0x5000+1009)<4&&((Num("animation_video_owner")==18&&Num("strike_picture")!=0)||Num("animation_video_owner")==28)&&Num("party_pending")==0){string pic=Mem(44,0,160)+Mem(43,0,16384)+Mem(46,0,64)+Mem(45,0,64)+Core.GetMemoryValue(7,0xff40);stockStable=pic==stockPicture?stockStable+1:0;stockPicture=pic;uint serialNow=Num("command_serial",2);if(stockStable>=2&&serialNow!=stockShotSerial){stockShotSerial=serialNow;Audit.TakeScreenshot();roundShots.Add(new{label="attack-"+serialNow,owner=Num("animation_video_owner"),canonical=Bytes("ff3_game_state",1024),serial=serialNow,screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}});}}else{stockStable=0;stockPicture="";}

  var t=Core.GetTimingInfo(7);audio.Add(new{master=t.clock,rate=t.rate,timer=Num("native_clock",2),consumed=Bytes("native_consumed",12),frame=frames});
 }
 void Until(Func<bool> predicate,string why,int limit=2000){for(int i=0;!predicate();i++){Assert(i<limit,why);Frame();}}
 void Keys(string k)=>Audit.SetInputOverrides(0,new Audit.Buttons{Up=(byte)(k=="U"?1:0),Down=(byte)(k=="D"?1:0),Left=(byte)(k=="L"?1:0),Right=(byte)(k=="R"?1:0)});
 string FieldSignature()=>Bytes("field",16)+Mem(44,0,160)+Mem(43,0,16384)+Mem(45,0,128)+Mem(7,0xff42,2);
 void FieldShot(string label){Keys("");Frame();Frame();for(int i=0;;i++){Assert(i<300,"Settled field capture after input release");Until(()=>F(5)==0&&F(64)==0&&F(47)==0&&F(65)==0&&F(66)==0,"Settled field picture");Frame();Frame();int x=(((F(0)+7)&63)*16+F(2)-72)&255,y=(((F(1)+7)&63)*16+F(3)-64)&255;if(F(5)==0&&Core.GetMemoryValue(7,0xff42)==y&&Core.GetMemoryValue(7,0xff43)==x){var signature=FieldSignature();Frame();if(F(5)==0&&F(64)==0&&F(47)==0&&F(65)==0&&F(66)==0&&FieldSignature()==signature)break;}}Audit.TakeScreenshot();shots.Add(new{label,field=Bytes("field",79),part1=Bytes("object_part1",192),part2=Bytes("object_part2",192),oam=Mem(44,0,160),vram=Mem(43,0,16384),palette=Mem(45,0,128),state=Bytes("ff3_game_state",1024),scroll=Mem(7,0xff42,2)});}
 object PlayMagic(List<object> captures){
    var probe=c.GetProperty("postDeathMagic");Write("animation_state",probe.GetProperty("animation").GetString()!);Write("action_script",probe.GetProperty("script").GetString()!);
    int survivor=0;while(survivor<8&&Core.GetMemoryValue(39,0x5000+808+(uint)survivor)==255)survivor++;Assert(survivor<8,"Magic survivor");
    Core.SetMemoryValue(7,Addr("animation_state")+10,(byte)(128>>survivor));for(uint i=0;i<8;i++)Core.SetMemoryValue(7,Addr("animation_state")+40+i,Core.GetMemoryValue(39,0x5000+808+i));
    Put("animation_video_probe",(uint)(deathAutomatic?0:1));Put("action_request",1);int beginMagic=frames;
    while(Num("action_request")!=0||Num("action_enabled")!=0){Assert(Num("action_blocked")==0&&frames-beginMagic<2500,"Post-death magic owner block="+Num("action_blocked")+" owner="+Num("animation_video_owner")+" anim="+Num("animation_video_error")+" magic="+Num("magic_error")+" freeze="+Num("effect_freeze_error")+" stage="+Num("effect_freeze_stage"));Frame();if(Num("animation_video_gate")!=0){Frame();if(Num("animation_video_owner")==29)captures.Add(new{source=Bytes("animation_source",160),screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}});Put("animation_video_gate",0);}}
    Put("animation_video_probe",0);Frame();Frame();Audit.TakeScreenshot();return new{screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}};
 }
 try{
  Core.InitDll();Core.InitializeEmu(Text("home"),IntPtr.Zero,IntPtr.Zero,true,true,true,true);Audit.ConfigureVideo();Core.SetEmulationConfig(new Core.Speed{speed=0,turbo=0,rewind=100});Assert(Core.LoadRom(Text("rom"),IntPtr.Zero),"ROM load");Core.InitializeDebugger();Core.Pause();Wait(()=>Core.IsExecutionStopped()&&Core.IsPaused());
  if(c.TryGetProperty("journey",out var journey)){
   // No debugger writes, including at boot. Walk each map with joypad
   // input and allow any naturally selected fights to interrupt the trip.
   bool opening=c.TryGetProperty("opening",out var startChoice);
   bool southbound=false,templeJourney=false,fromValley=c.TryGetProperty("valleyResume",out _);
   string passagePlan=c.TryGetProperty("grove",out var road)&&road.TryGetProperty("passage",out var tacticArg)?tacticArg.GetString()!:"";
   string shrinePlan=c.TryGetProperty("grove",out var taskRoute)&&taskRoute.TryGetProperty("shrine",out var strategy)?strategy.GetString()!:"";
   bool coastal=shrinePlan is "temple" or "launch";
   bool owenJourney=shrinePlan=="medusa",dwarfJourney=shrinePlan=="dwarf",fireJourney=shrinePlan=="fire",heinJourney=shrinePlan=="hein";
   bool meleeAudit=c.TryGetProperty("amurMelee",out var meleeFlag)&&meleeFlag.GetBoolean();
   bool garudaJourney=shrinePlan=="garuda",nautilusJourney=shrinePlan=="nautilus";
   bool circleJourney=shrinePlan=="circle",timeJourney=shrinePlan=="time",uneJourney=shrinePlan=="une";
   bool goldorJourney=shrinePlan=="goldor";
   bool krakenJourney=shrinePlan=="kraken",amurJourney=shrinePlan=="amur"||goldorJourney;
   bool argusJourney=shrinePlan=="argus",ariaJourney=shrinePlan=="aria"||krakenJourney||amurJourney;
   bool volley=shrinePlan=="volley";
   int volleyFights=0;
   bool practice=volley||shrinePlan is "coast" or "drill" or "study";
    bool stockUp=passagePlan is "supplies" or "stock";
   bool campaignResume=c.TryGetProperty("campaignResume",out _);
   string tactic=c.TryGetProperty("tactic",out var planC)?planC.GetString()??"":"";
   bool djinn=c.TryGetProperty("djinn",out _);
   bool training=c.TryGetProperty("training",out var trainingGoal);
   bool hein=journey.GetString()=="hein";
   bool paired=c.TryGetProperty("paired",out var pairFlag)&&pairFlag.GetBoolean();
   // Same cartridge and button logic on fresh boots, resumes and
   // recovery. The selected slot still has to pass AE97 in cartridge code.
   if(paired&&!opening)Audit.SetInputOverrides(0,new Audit.Buttons{Select=(byte)(hein?0:1)});
   File.WriteAllText(Text("output")+".progress","");
   // WRAM is undefined before the cartridge has initialized the scene.
   for(int i=0;Num("state_ready")!=165||(opening?Num("scene_phase")!=5:Num("scene_phase")!=1||F(26)!=165);i++){
    if(i>=700)Assert(false,"Journey boot "+Status()+" scene="+Num("scene_phase")+" fault="+Num("scene_fault")+" menu="+Num("defeat_error")+" pending="+Num("party_pending"));
    Step();
   }
   if(paired&&!opening){
    Keys("");
    // SELECT chooses a save slot, not the current world recorded in it.
    int expected=crossing?(c.GetProperty("worldBoot").GetInt32()==1?0:passage.GetProperty("world").GetInt32()):hein?0:3;
    if(c.TryGetProperty("tozus",out var wreckRoute)&&wreckRoute.TryGetProperty("wreck",out _))expected=2;
    Assert(F(23)==expected,"Paired boot world "+Status());
   }
   audioBase=Bytes("native_consumed",12);
   script=Audit.LoadScript("journey",Text("auditPath"),"local auditStartHash="+BitConverter.ToUInt16(Convert.FromHexString(audioBase),10)+"\n"+Text("audit"),-1);
   Assert(script>=0,"Journey bus observer");
   if(c.TryGetProperty("profileSweep",out var profiles)){
    // Display fixture only. Bypass encounters/commands, never touch ROM,
    // generated tables, VRAM, palettes, OAM or mixer queues. Use only
    // the ordinary sound request port. Normal walks never enter this branch.
    int ix=0;
    Put("scene_mode",2);
    foreach(var fixture in profiles.EnumerateArray()){
     uint id=fixture.GetProperty("id").GetUInt32(),profile=fixture.GetProperty("profile").GetUInt32();
     int begin=frames;
     void Number(string key,uint n,int size){
      for(int j=0;j<size;j++)Core.SetMemoryValue(7,Addr(key)+(uint)j,(byte)(n>>(8*j)));
     }
     Number("scene_formation",id,2);Number("scene_profile",profile,profileBytes);
     Put("scene_background",fixture.GetProperty("terrain").GetByte());
     if(ix==0){
      Put("scene_request",1);
      Until(()=>Num("scene_phase")==3&&Num("party_ready")==165,"Sweep enter battle");
     }else{
      Number("party_profile",profile,profileBytes);
      Put("party_request",1);Put("party_pause",0);
     }
     // The first transfer switches memory owners and clears the battle
     // arena. Supply the reserve-plane count after that switch only.
     Write("encounter_counts",fixture.GetProperty("counts").GetString()!);
     Until(()=>Num("party_request")==0&&Num("party_load_stage")==0,"Sweep load "+profile,300);
     int loaded=frames;
     var chr=Mem(43,0x2000,fixture.GetProperty("bytes").GetInt32());
     // Stress a real menu cursor request while the entry scroll is active.
     Assert(Num("native_request")==0,"Sweep request queue");
     Put("native_argument",24);Put("native_request",7);
     // Entry runs autonomously. Batch debugger polls only. The bus and
     // timer observer stay active over every intervening instruction.
     sweepBatch=true;
     Until(()=>Num("party_pause")==1&&Num("party_pending")==0&&Num("status_stage")==2,"Sweep picture "+profile,250);
     sweepBatch=false;
     Frame();Frame();
     Assert(Num("party_profile",profileBytes)==profile&&Num("resident_profile",profileBytes)==profile&&
      Num("resident_fixed")==1&&Num("resident_scroll")==0&&Num("resident_dead")==0&&Num("stone_live")==0,"Sweep owner "+profile);
     uint page=Num("resident_page"),baseAddr=0x1840+page*1024;
     Assert(page<=1&&((Core.GetMemoryValue(7,0xff40)>>3)&1)==page,"Sweep page "+profile);
     entries.Add(new{profile,id,frames,loaded,begin,chr,settled=Mem(43,0x2000,chr.Length/2),
      maps=Mem(43,baseAddr,352)+Mem(43,baseAddr+0x2000,352),oam=Mem(44,128,32),palette=Mem(46,32,32),bg=Mem(45,0,64)});
     if(++ix%8==0)File.AppendAllText(Text("output")+".progress",profile+" "+frames+"\n");
    }
    for(int i=0;i<32;i++)Frame();
    done=true;return;
   }
   void Note(string label){
    Console.WriteLine($"{label} frame={frames} map={F(24)} xy={(F(0)+7)&63},{(F(1)+7)&63} formation={Num("scene_formation",2)} cycles={Num("scene_cycles")}");
    File.AppendAllText(Text("output")+".progress",label+" "+frames+" "+Num("scene_formation",2)+"\n");
    shots.Add(new{label,frames,shot=shotIndex++,plane=c.TryGetProperty("replace",out _)?new{profile=Num("resident_profile",profileBytes),dead=Num("resident_dead")}:null,towerCast=label.StartsWith("tower-spell-")||label.StartsWith("calling-")||label.StartsWith("reveal-")?new{
     animation=Bytes("animation_state",109),types=Mem(39,0x5000+808,8),remaining=Core.GetMemoryValue(39,0x5000+822),records=Mem(39,0x5100,384)
    }:null,salvo=label.StartsWith("projectile-")?new{
     state=Bytes("animation_state",109),records=Mem(39,0x5100,512),rng=Bytes("battle_rng_cursor",4),tiles=Mem(43,0xdf0,384)
    }:null,numerals=label.StartsWith("salvo-damage-")?new{
     rng=Bytes("battle_rng_cursor",4),tiles=Mem(43,0xdf0,528)
    }:null,field=Bytes("field",79),party=Bytes("ff3_game_state",1024),cycles=Num("scene_cycles"),formation=Num("scene_formation",2),profile=Num("scene_profile",profileBytes),result=Num("scene_result")});
    Audit.TakeScreenshot();
   }
   bool watchCastle=heinJourney||c.TryGetProperty("tozus",out var chapter)&&chapter.TryGetProperty("castle",out _);
   bool publishedCast=false;
   void JourneyFrame(){
    try{Frame();}
    catch(Exception ex) when(c.TryGetProperty("worldBoot",out _)){
     throw new Exception($"Travel frame={frames} formation={Num("scene_formation",2)} turn={Num("turn_phase")} menu={Num("menu_enabled")} action={Num("action_enabled")} owner={Num("animation_video_owner")} cmd={Num("command_phase")}/{Num("command_serial",2)} actor={Mem(39,0x5000+1009,7)} spell={Mem(39,0x5000+1288,6)} queue={Num("native_head")}/{Num("native_tail")} {ex.Message}",ex);
    }
    if(watchCastle){
     bool activeCast=Num("animation_video_owner")==29&&Num("dense_state")==2;
     if(activeCast&&!publishedCast)denseRuns.Add(new{frames,formation=Num("scene_formation",2),initial=Bytes("dense_initial",32),records=Bytes("dense_records",144),count=Num("dense_count")});
     publishedCast=activeCast;
    }
    if(recordingBoundary&&!darkJourney)crossingFrames.Add(new{
     frame=frames,world=F(23),bank=Num("world_first_bank"),transition=Num("story_transition"),revision=Num("story_revision"),
     lcdc=Core.GetMemoryValue(7,0xff40),scroll=Mem(7,0xff42,2),bgPalette=Mem(45,0,64),objPalette=Mem(46,0,64),sound=Num("world_sound")
    });
    if(frames%300==0&&Num("scene_phase")==3)File.AppendAllText(Text("output")+".progress",$"{frames} phase={Num("scene_phase")} turn={Num("turn_phase")} menu={Num("menu_enabled")} cmd={Num("command_phase")}/{Num("command_serial",2)} owner={Num("animation_video_owner")} action={Num("action_enabled")} status={Num("status_stage")} msg={Num("message_error")} enemyHp={Core.GetMemoryValue(39,0x5103)+256*Core.GetMemoryValue(39,0x5104)}\n");
    if(Num("scene_phase")==3&&Num("party_ready")==165){
     if(Num("turn_error")==6)File.WriteAllText(Text("output")+".turn.json",JsonSerializer.Serialize(new {
      records=Mem(39,0x5000,828),plan=Mem(39,0x5000+1426,6),rng=Bytes("battle_rng_cursor",4)
     }));
     foreach(var key in new[]{"command_error","turn_error","menu_error","live_ui_error","action_blocked","defeat_error","death_video_error","magic_error","animation_video_error"}){
      if(Num(key)==0)continue;
      if(Num("animation_video_error")==4)Console.Error.WriteLine($"NUM oam={Bytes("animation_source",160)} lines={Bytes("animation_lines",144)} base={Bytes("animation_base",160)} work={Mem(7,0xd7d0,144)} signed={Num("effect_signed")} groups={Mem(7,0xd2a0,32)}");
      if(Num("magic_error")!=0||Num("strike_error")==6)
       Console.Error.WriteLine($"MAGIC oam={Bytes("animation_source",160)} lines={Bytes("animation_lines",144)} magic={Bytes("magic_tall",60)} stage={Num("magic_prepare_stage")} mode={Num("effect_keep_head")} retained={Num("effect_retained")} anim={Bytes("animation_state",109)} base={Bytes("animation_base",160)} packed={Bytes("battle_workspace",144)} rows={Mem(7,Addr("battle_workspace")+304,8)} paired={Mem(7,Addr("battle_workspace")+576,72)} oam0={Mem(7,0xdc00,160)} oam1={Mem(7,0xdd00,160)}");
      Assert(false,$"{key}={Num(key)} freeze={Num("effect_freeze_error")} packet={Bytes("message_input",5)} monsters={Bytes("message_monsters",12)} owner={Num("animation_video_owner")} anim={Num("animation_video_error")} magic={Num("magic_error")} strike={Num("strike_error")} death={Num("death_video_error")}/{Num("death_video_picture")} picture={Num("animation_video_frames",2)} stone={Num("stone_error")} party={Num("live_party_error")} dense={Num("dense_error")}/{Num("dense_state")}/{Num("dense_count")} profile={Num("party_profile",profileBytes)} frame={frames} formation={Num("scene_formation",2)} command={Num("command_request")} turn={Num("turn_phase")} message={Num("message_source",2):x} error={Num("command_error")}/{Num("turn_error")} crit={Num("strike_critical")} weapons={Bytes("strike_weapons",2)} order={Mem(39,0x5000+1408,18)} hp={string.Join("/",Enumerable.Range(0,4).Select(n=>Mem(39,(uint)(0x5000+n*64),15)))} actor={Mem(39,0x5000+1009,6)} records={string.Join("/",Enumerable.Range(0,12).Select(n=>Mem(39,(uint)(0x5000+n*64+44),8)))}");
     }
    }
   }
   // 34/9951, 9975, 9996 and 99C6 are exercised with joypad input only.
   // Observe both row copies and the command queue at the same frame.
   byte JobByte(int k)=>Core.GetMemoryValue(39,(uint)(0x5000+k));
   void JobShot(string label){
    Note(label);
    menuShots.Add(new{label,frames,serial=Num("command_serial",2),request=Num("native_external_serial",2),
     dead=Num("resident_dead"),visible=Bytes("message_monsters",8),mode=Num("menu_enabled"),turn=Num("turn_phase"),phase=Num("command_phase"),owner=Num("animation_video_owner"),
     rng=Bytes("battle_rng_cursor",4),canonical=Bytes("ff3_game_state",1024),menu=Mem(39,0x5000+1504,14),ui=Mem(39,0x5000+1440,55),
     records=Mem(39,0x5000,828),reflect=Mem(39,0x5000+832,9),messages=Mem(39,0x5000+832+139,20),call=Mem(39,0x5000+1008,11),order=Mem(39,0x5000+1408,18),
     motion=Bytes("party_motion",39),hidden=Mem(7,Addr("party_state")+20,4),picture=Num("animation_video_frames",2),animation=Bytes("animation_state",109),screen=ItemScreen()});
   }
   void JobButton(char key){
    if(key=='A'||key=='B')Audit.SetInputOverrides(0,new Audit.Buttons{A=(byte)(key=='A'?1:0),B=(byte)(key=='B'?1:0)});
    else Keys(key.ToString());
    int held=key switch{'A'=>1,'B'=>2,'U'=>16,'D'=>32,'L'=>64,'R'=>128,_=>throw new ArgumentException("Battle button")};
    for(int n=0;JobByte(1516)!=held&&Num("menu_enabled")!=3;n++){
     if(n>=500)throw new Exception($"No input {key} mode={Num("menu_enabled")} held={JobByte(1516)} actor={JobByte(1440)}");
     JourneyFrame();
    }
    Keys("");
    for(int n=0;Num("menu_enabled")!=3&&(JobByte(1516)!=0||Num("party_pending")+Num("party_work")+Num("text_transfer_busy")!=0);n++){
     if(n>=500)throw new Exception($"No release {key} mode={Num("menu_enabled")}");
     JourneyFrame();
    }
    for(int j=0;j<3&&Num("menu_enabled")!=3;j++)JourneyFrame();
   }
   void JobRound(JsonElement plan){
    for(int n=0;Num("turn_phase")!=1||Num("menu_enabled")!=1||Num("party_work")+Num("party_pending")+Num("text_transfer_busy")!=0;n++){
     Assert(n<800,"Command menu ready");JourneyFrame();
    }
    JourneyFrame();JourneyFrame();JobShot("job-open");
    for(int i=0;i<4;i++){
     var spec=plan[i];int command=spec.GetProperty("command").GetInt32();
     if(command==0){
      Assert(c.TryGetProperty("ordinary",out _)&&i==3&&(JobByte(64*i+1)&128)!=0&&Num("menu_enabled")==3,"Dead revive target");
      JobShot("job-queued-"+i);continue;
     }
     Assert(JobByte(1440)==i&&Num("menu_enabled")==1,"Selectable member "+i);
     if(command==2||command==3){
      char yes=(Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(527+64*i))&1)==0?'R':'L',no=yes=='R'?'L':'R';
      JobButton(no);JobButton(no);JobShot("job-denied-"+i);
      foreach(char key in new[]{'B',no,'A'}){
       JobButton(yes);JobShot("job-latch-"+i+"-"+key);
       JobButton(yes);JobShot("job-arrow-"+i+"-"+key);
       Assert(Num("menu_enabled")==10,"35/A7AA pending arrow");
       JobButton(key);
       if(key!='A')JobShot("job-cancel-"+i+"-"+key);
      }
     }else{
      int slot=spec.GetProperty("slot").GetInt32();
      for(int n=0;JobByte(1515)!=slot;n++){Assert(n<4,"Find command slot");JobButton('D');}
      JobShot("job-command-"+i);JobButton('A');
      if(command==21){
       int down=spec.GetProperty("down").GetInt32();
       bool cast=spec.GetProperty("cast").GetBoolean();
       for(int pass=0;pass<2;pass++){
        Assert(Num("menu_enabled")==9,"Open learned list "+i);
        for(int n=0;n<down;n++)JobButton('D');
        if(pass==0){
         JobShot("job-book-"+i);
         JobButton('B');
        }else{
         JobButton('A');JobShot("job-spell-"+i);
         if(spec.TryGetProperty("auto",out var automatic)&&automatic.GetBoolean()){
          Assert(cast&&Num("menu_enabled") is 1 or 3,"B9F0 automatic group "+i);
          break;
         }
         Assert(Num("menu_enabled")== (cast?6:9),"Spell eligibility "+i);
         if(cast&&spec.TryGetProperty("target",out var targetKeys)){
          foreach(char key in targetKeys.GetString()!)JobButton(key);
         }
         if(cast){JobButton('A');break;}
         JobButton('B');
        }
        Assert(Num("menu_enabled")==1&&JobByte(1440)==i&&JobByte(1515)==0,"Cancel magic at top "+i);
        JobShot((pass==0?"job-close-":"job-denied-")+i);
        if(pass==0){for(int n=0;n<slot;n++)JobButton('D');}
        else slot=0; // Fight after the two real list cancellations
        JobButton('A');
       }
      }
      if(Num("menu_enabled")==2){
       JobShot("job-target-"+i);
       JobButton('B');JobShot("job-back-"+i);
       Assert(Num("menu_enabled")==1&&JobByte(1440)==i,"Cancel target");
       for(int n=0;JobByte(1515)!=slot;n++){Assert(n<4,"Find command again");JobButton('D');}
       JobButton('A');
       if(command==4&&spec.TryGetProperty("fightTarget",out var fightKeys))foreach(char key in fightKeys.GetString()!)JobButton(key);
       JobButton('A');
      }
     }
     JobShot("job-queued-"+i);
    }
    Assert(Num("menu_enabled")==3,"Complete ordered party input");
   }
   void Battle(bool boss,bool retreat=false,bool crystalCall=false,bool finalCall=false){
    bool selectedAll=false,castAll=false,damageAll=false;
    int handWait=0,castWait=0,damageWait=0;
    uint firstHandPage=0;
    bool journeySummit=Num("scene_formation",2) is 371 or 377 or 372 or 373 or 374 or 375 or 400&&c.TryGetProperty("grove",out var road)&&
     road.TryGetProperty("earthRoad",out var climbRoad)&&climbRoad.TryGetProperty("summit",out _);
    bool lastTower=c.TryGetProperty("towerMirror",out var summitRoute)&&(summitRoute.TryGetProperty("xande",out _)||summitRoute.TryGetProperty("finale",out _));
    bool sealedRun=journeySummit&&Num("scene_formation",2)==400;
    bool finale=finalCall||sealedRun||lastTower&&summitRoute.TryGetProperty("finale",out _)&&Num("scene_formation",2) is 376 or 400;
    // At the start of a random encounter the previous formation can
    // still be in WRAM. Only the suspended crystal F7 owns this probe.
    bool guardian=crystalCall&&(journeySummit||lastTower&&summitRoute.TryGetProperty("guardians",out _))&&Num("scene_formation",2) is >=372 and <=375;
    bool credits=finalCall&&!lastTower;
    var carePlan=credits||guardian&&journeySummit?c.GetProperty("grove").GetProperty("earthRoad").GetProperty("summit"):default;
    bool useDown=carePlan.ValueKind==JsonValueKind.Object&&carePlan.TryGetProperty("revive",out _);
    bool selfCare=credits&&carePlan.TryGetProperty("selfCare",out _);
    bool useNeedle=useDown&&carePlan.TryGetProperty("remedies",out _);
    string summitLabel=finale?"last":guardian?"guardian-"+Num("scene_formation",2):Num("scene_formation",2)==377?"cloud":"xande";
    bool cloud=(lastTower||journeySummit)&&Num("scene_formation",2)==377,terminal=false,beam=false,lossMessage=false,showMenu=false,beamOam=false;
    uint summitSerial=0;
    int collapse=0;
    bool caveParty=retreat&&c.TryGetProperty("tozus",out var continuing)&&continuing.TryGetProperty("flame",out _)&&
     ((F(24) is >=107 and <=110)||Core.GetMemoryValue(7,Addr("ff3_game_state")+11)==4);
    // The original A275 increases the exposure of a running party.
    // Fight the return groups and use the learned ice spell on the whole
    // formation. Keep at least three third-tier charges for the crystal.
    // Castle groups can keep the party from escaping. Use the same
    // learned area spell strategy and save three charges for Hein.
    if(retreat&&F(24) is >=136 and <=146&&c.TryGetProperty("tozus",out var route)&&route.TryGetProperty("castle",out _))caveParty=true;
    // The same black mage still has the learned ice spell for the
    // four tavern attackers. Select the whole enemy side with the pad.
    bool towerParty=F(23)==3&&c.TryGetProperty("tozus",out var tavern)&&tavern.TryGetProperty("garuda",out _);
    if(towerParty&&F(24) is 37 or 38 or 76 or 157 or 158 or 159 or 207)caveParty=true;
    if(caveParty)retreat=false;
    // All four Dragoons still have their two spears. Resolve corridor
    // encounters through Fight on the actual target menu.
    bool sky=(towerParty||nautilusJourney)&&F(24)==255&&F(79)==6;
    bool diving=timeJourney||c.TryGetProperty("tozus",out var seaPlan)&&seaPlan.TryGetProperty("underwater",out _);
    bool odinFight=diving&&Num("scene_formation",2)==381;
    bool ruinsFight=F(24) is 177 or 178&&(uneJourney||c.TryGetProperty("tozus",out var ruins)&&ruins.TryGetProperty("une",out _));
    bool earthTrip=darkCampaign&&c.GetProperty("grove").TryGetProperty("earthRoad",out _);
    if(sky||ruinsFight||darkJourney)retreat=false;
    uint cycle=Num("scene_cycles");int bossStart=frames;
    bool castlePack=heinJourney&&retreat&&F(24) is >=136 and <=146;
    int observedRounds=0;
    bool waitingForRound=true;
    bool waterBoss=krakenJourney&&Num("scene_formation",2)==359;
    bool routeBoss=heinJourney&&boss||owenJourney&&Num("scene_formation",2)==80||dwarfJourney&&Num("scene_formation",2)==81||fireJourney&&Num("scene_formation",2)==82;
    bool mounted=c.TryGetProperty("ride",out var rideRoute)&&rideRoute.GetBoolean()&&!hein;
    int shot=0;
    for(int i=0;Num("scene_phase")!=3||Num("party_ready")!=165||Num("menu_enabled")==0;i++){
     Assert(i<(cloud||finale?2600:1400),"Entry "+Status());JourneyFrame();
     if(!mounted||Num("party_ready")!=165||Num("action_enabled")==0||Num("command_phase")!=1)continue;
     var a=Convert.FromHexString(Bytes("animation_state",109));
     if(shot==0&&Num("animation_video_owner")==36&&a[80]>=8&&a[80]<32){
      Assert(Num("message_source",2)==0x65d,"Cannon support message");
      Note("projectile-"+cycle);shot++;
     }else if(shot==1&&a[80]>=48&&a[80]<90){Note("explosion-"+cycle);shot++;}
     else if(shot==2&&Num("animation_video_owner")==28&&Num("animation_video_frames",2)>=7){
      Note("salvo-damage-"+cycle);shot++;
     }
    }
    // An ordinary encounter can still expose the previous F7 formation
    // until the encounter resources and command menu are ready.
    bool sewerFight=amurJourney&&Num("scene_formation",2)==401,sewerCast=false,sewerPicture=false;
    bool syncHands=sewerFight&&!meleeAudit;
    if(mounted){
     Assert(shot==3&&Num("action_enabled")==0&&Num("command_phase")==0,"A50B graphics before input");
     Note("salvo-menu-"+cycle);
    }
    bool probeSpell=c.TryGetProperty("ordinary",out var ordinary);
    bool firstEncounter=probeSpell||c.TryGetProperty("afterChange",out _);
    uint spellShot=0,postShot=0,nameShot=0,impactShot=0,formShot=0;
    bool surprised=firstEncounter&&(Num("encounter_type")&128)!=0;
    uint surpriseSerial=0;
    if(surprised){
     Assert(Num("turn_phase")==1&&Num("command_serial",2)==0,"Before ambush order");
     JobShot("job-ambush");
    }
    if(boss||c.TryGetProperty("eurekaWalk",out _)||c.TryGetProperty("jobRoute",out _)){
     // Wait for hardware publication, since input ownership precedes the
     // command window and the four hand tiles by multiple VBlanks.
     for(int i=0;!Enumerable.Range(0,40).Any(j=>Core.GetMemoryValue(44,(uint)(4*j))!=0&&Core.GetMemoryValue(44,(uint)(4*j+2))==89);i++){
      if(surprised&&Num("command_serial",2)!=surpriseSerial){
       surpriseSerial=Num("command_serial",2);JobShot("job-surprise-"+surpriseSerial);
      }
      Assert(i<(c.TryGetProperty("jobRoute",out _)?15000:360),"Battle command hand "+Status());JourneyFrame();
     }
     JourneyFrame();JourneyFrame();
    }
    Note(boss&&!heinJourney?"boss":"random");
    if(c.TryGetProperty("desch",out _)&&Num("scene_formation",2)==85)StoryShot("bahamut");
    if(c.TryGetProperty("sasune",out _)&&Num("scene_formation",2)==78)StoryShot("djinn-battle");
    // The indoor job-change probe follows the second member into each
    // battle. Capture both the live bank-5 record and all 14 VRAM tiles.
    var leaderEntry=c.TryGetProperty("northJobs",out var probeLeader)&&probeLeader.GetBoolean()
     ?new{record=Mem(39,0x5040,64),tiles=Mem(43,0xf0,224)}:null;
    if(southbound)StoryShot("mini-encounter-"+cycle,new{records=Mem(39,0x5000,768),rules=JobByte(819)});
    else if(c.TryGetProperty("tozus",out _))StoryShot("mini-encounter-"+cycle,new{records=Mem(39,0x5000,256)});
    entries.Add(new{boss,frames,leaderEntry,monsters=Bytes("message_monsters",12),formation=Num("scene_formation",2),seed=Num("scene_rng_seed"),terrain=Num("scene_background"),counts=Bytes("encounter_counts",4),profile=Num("scene_profile",profileBytes),type=Num("encounter_type"),party=Bytes("ff3_game_state",1024)});
    if(boss){Assert(Num("scene_formation",2)==(hein?83:365),"F7 boss");journeyBoss=true;}
    bool garudaFight=Num("scene_formation",2)==361&&(towerParty||garudaJourney);
    bool jobProbe=c.TryGetProperty("jobRoute",out var jobPlan)&&cycle==0;
    // A loose A pulse after a victory notice can land the Nautilus.
    // Acknowledge the exact message and release before world input.
    bool growthCheck=sky||guardian&&!journeySummit||jobProbe&&c.TryGetProperty("jobGrowth",out _);
    bool capturedRewards=false;
    if(growthCheck)journeyBoss=true; // observe each victory frame, including script 4
    if(jobProbe)JobRound(jobPlan);
    // A controlled cross-species reuse trial. Leave initiative, hit
    // rolls and BF53 intact. Only change the two targets' current HP.
    if(c.TryGetProperty("divisionReuse",out var reuse)&&reuse.GetBoolean()){
     Assert(Num("scene_formation",2)==318&&JobByte(809)==1,"Two species in adjacent slots");
     Core.SetMemoryValue(39,0x5103,1);Core.SetMemoryValue(39,0x5104,0);
     Core.SetMemoryValue(39,0x5143,48);Core.SetMemoryValue(39,0x5144,117);
    }
    // Separate controlled mixtures from joypad-only AI observations. Alter
    // only the declared input records before 8F57, never dice or results.
    bool mixed=c.TryGetProperty("mixedMagic",out var mix);
    if(mixed){
     Assert(jobProbe&&probeSpell&&Num("scene_formation",2)==327&&Num("turn_phase")==1&&Num("command_phase")==0,"Mixed magic boundary");
     foreach(var op in mix.EnumerateArray()){
      int member=op[0].GetInt32(),offset=op[1].GetInt32();
      Assert(member>=0&&member<12&&(member<4||JobByte(808+member-4)!=255)&&
       (offset is 16 or 17 or 18 or 19 or 32 or 36 or 38||(member>=4&&(offset is 2 or 3 or 4 or 44 or 46 or 47 or 48||(offset==56&&op[2].GetByte()==79)))),"Mixed input");
      Core.SetMemoryValue(39,(uint)(0x5000+member*64+offset),op[2].GetByte());
     }
     JobShot("mixed-ready");
    }
    uint wave=0,appearance=0,hostileShot=0,hostileImpact=0,hostileName=0;
    // Isolated hit-result fixtures. Use the last enemy's existing attack
    // before slot 0. Do not edit initiative, RNG or the selected target.
    bool inject=c.TryGetProperty("jobStatus",out var inj),staged=false,committed=false,secondRound=false;
    if(inject)Assert(jobProbe&&c.GetProperty("roundOnly").GetBoolean()&&Num("scene_formation",2)==36,"Status fixture context");
    uint jobSerial=jobProbe?Num("command_serial",2):0,lastX=255;
    uint poseSerial=uint.MaxValue,impactSerial=uint.MaxValue;
   bool jobNext=false,rise=false,fall=false,airborne=false,awaitLanding=jobProbe&&!inject&&jobPlan.EnumerateArray().Any(t=>t.GetProperty("command").GetInt32()==8);
    uint lastTurn=0;
    bool appearing=false;int reveals=0,scanout=0;
    uint towerSerial=uint.MaxValue;
    bool awaitBreak=c.TryGetProperty("towerGuard",out var guard)&&guard.GetBoolean()&&Num("scene_formation",2)==342;
    bool awaitCall=c.TryGetProperty("towerCalls",out var defense)&&defense.GetBoolean();
    // Isolated 340 regression. Keep the caller alive through weapon ailments and raise its call probability.
    // The controller selects targets. B936, B93A, BB0A and RNG remain live.
    int replace=c.TryGetProperty("replace",out var selectedSlot)?selectedSlot.GetInt32():-1;
    int replacedBit=replace<0?0:128>>replace,stage=0;
    uint caller=replace==0?0x5140u:0x5100u;
    if(replace>=0){
     Assert(Num("scene_formation",2)==340&&Core.GetMemoryValue(39,0x5000+822)==2,"340 pair formation="+Num("scene_formation",2)+" count="+Core.GetMemoryValue(39,0x5000+822));
     uint target=replace==0?0x5100u:0x5140u;
     Core.SetMemoryValue(39,target+3,1);Core.SetMemoryValue(39,target+4,0);
     for(uint offset=3;offset<=5;offset+=2){
      Core.SetMemoryValue(39,caller+offset,48);Core.SetMemoryValue(39,caller+offset+1,117);
     }
     Core.SetMemoryValue(39,caller+36,255);
     Core.SetMemoryValue(39,target+55,0);Core.SetMemoryValue(39,caller+55,0);
     awaitCall=false;
    }
    // Repeated packs on the lowest floor. On the direct route, spend
    // one of two winds if the leader has no lightning left. On reload
    // preserve both winds for Djinn. Only the game can resolve Run.
    bool spareWind=false;
    // Save the attack items for Djinn. Run can fail and never
    // replaces the ordinary battle roll or its consequences.
    // Map IDs 105/106 also exist on the surface (Doga). The Sealed
    // Cave tactics belong to the Floating Continent alone.
    bool sealedRegion=F(23)==0;
    if(sealedRegion&&tactic=="reserve"&&F(24) is 105 or 106&&Num("scene_formation",2)!=78)retreat=true;
    if(sealedRegion&&djinn&&F(24)==106&&Num("scene_formation",2)!=78){
     int Stock(int id){
      uint bag=Addr("ff3_game_state")+192;
      for(uint k=0;k<32;k++)if(Core.GetMemoryValue(7,bag+k)==id)return Core.GetMemoryValue(7,bag+32+k);
      return 0;
     }
     if(Stock(179)==0){
      spareWind=training&&Stock(178)>1&&Num("scene_formation",2) is 10 or 11;
      retreat=!spareWind;
     }
    }
    for(int i=0;Num("scene_phase")!=1||Num("scene_cycles")==cycle;i++){
     if((lastTower||journeySummit||credits)&&Num("scene_phase")==3&&(guardian||finale||Num("scene_formation",2) is 371 or 377)){
      if(!showMenu&&Num("menu_enabled")==1&&Num("live_ui_transfer")==0&&
         Enumerable.Range(0,40).Any(j=>Core.GetMemoryValue(44,(uint)(4*j))!=0&&Core.GetMemoryValue(44,(uint)(4*j+2))==89)){
       StoryShot(summitLabel+"-menu");showMenu=true;
      }
      if(Num("command_serial",2)>summitSerial){
       summitSerial=Num("command_serial",2);
       roundShots.Add(new{formation=Num("scene_formation",2),serial=summitSerial,frames,request=Num("native_external_serial",2),call=Mem(39,0x5000+1008,8),enemy=Mem(39,0x5100,64),party=Mem(39,0x5000,256),cast=Mem(39,0x5500,72),rng=Bytes("battle_rng_cursor",4)});
      }
      if((cloud||finale&&JobByte(1009)>=128)&&!beam&&Num("animation_video_owner")==29&&Num("command_phase")==1&&Num("animation_video_frames",2)>4){
       StoryShot((credits?"final-":sealedRun?"sealed-":"cloud-")+"attack",new{animation=Bytes("animation_state",109),actor=JobByte(1009)});
       beam=true;
      }
      if((cloud||finale&&JobByte(1009)>=128)&&!beamOam&&Num("animation_video_owner")==29&&Num("command_phase")==1&&Core.GetMemoryValue(44,92)!=0){
       StoryShot((credits?"final-":sealedRun?"sealed-":"cloud-")+"beam",new{animation=Bytes("animation_state",109),oam=Mem(44,0,160)});beamOam=true;
      }
      // During BF93, sample physical WRAM1 only after the game yields
      // bank one. Keep a complete OAM/VRAM snapshot at five stages.
      if(finale&&Num("scene_formation",2)==376&&Num("death_video_picture")==251){
       int current=Core.GetMemoryValue(7,0xd200)+256*Core.GetMemoryValue(7,0xd201);
       int goal=collapse switch{0=>1,1=>350,2=>700,3=>1100,4=>1409,_=>65536};
       if(current>=goal&&current<=1409)StoryShot("collapse-"+collapse++,new{current});
      }
      if(!terminal&&(JobByte(816)&192)!=0){
       if(finale)VictoryShot("final-result");
       StoryShot(summitLabel+"-outcome",new{result=JobByte(816),party=Mem(39,0x5000,256),enemies=Mem(39,0x5100,512)});
       terminal=true;
      }
      if((cloud||finale)&&!lossMessage&&Num("defeat_phase")==2&&Core.GetMemoryValue(7,Addr("action_script")+23)==2&&Num("live_ui_transfer")==0){
       StoryShot((credits?"final-":sealedRun?"sealed-":"cloud-")+"loss",new{action=Bytes("action_script",29),message=Num("message_source",2)});
       lossMessage=true;
      }
     }
     if(jobProbe&&Num("scene_phase")==3){
      if(inject&&i>=12000)throw new Exception("Stalled status action "+Status());
      uint serial=Num("command_serial",2);
      if(serial!=jobSerial){
       jobSerial=serial;lastX=255;
       // A9D8 already writes 9 into the reservation during takeoff.
       // Only the next physical command can finish the jump.
       if(JobByte(820)<4&&JobByte(1008)==9)awaitLanding=false;
       if(!jobNext)JobShot((secondRound?"job-follow-":"job-execute-")+serial);
       if(inject&&!staged&&serial<12&&JobByte(1408+(int)serial)==0){
        Assert(JobByte(820)>=4&&JobByte(1008)==4&&JobByte(1010)==0&&Num("command_phase")==1,"Expected predecessor attack on slot 0");
        byte first=inj.GetProperty("first").GetByte(),second=inj.GetProperty("second").GetByte();
        Assert(JobByte(784)==0&&JobByte(785)==0&&JobByte(1)==0&&JobByte(2)==0,"Expected a clean target");
        Core.SetMemoryValue(39,0x5000+784,first);
        Core.SetMemoryValue(39,0x5000+785,second);
        // HP updates are immediate. BC62 clears the action ID and spell
        // flags before 9369, preserving both target bytes even for FF/C0.
        if((first&128)!=0){Core.SetMemoryValue(39,0x5003,0);Core.SetMemoryValue(39,0x5004,0);}
        if((second&32)!=0){Core.SetMemoryValue(39,0x5000+46,0);Core.SetMemoryValue(39,0x5000+44,(byte)(JobByte(44)&231));}
        staged=true;JobShot("job-staged");
       }
      }
      // A physical action consumes motion RNG after its executor returns.
      // Sample the committed result before advancing to the next actor.
      if(mixed&&serial>0&&Num("command_phase")==1&&Num("animation_video_owner")==12&&appearance!=serial&&Num("animation_video_frames",2)>=8&&JobByte(1008) is 4 or 20){
       appearance=serial;JobShot("mixed-appear-"+serial);
      }
      if(mixed&&serial>0&&Num("command_phase")==1&&JobByte(820)>=4&&JobByte(1008)==20&&hostileName!=serial&&
         Num("message_source",2)==0x4c8+JobByte(1014)-128&&Num("text_transfer_busy")==0){
       hostileName=serial;JobShot("mixed-name-"+serial);
      }
      if(mixed&&serial>0&&Num("command_phase")==1&&JobByte(820)>=4&&JobByte(1008)==20&&Num("animation_video_owner")==29){
       uint picture=Num("animation_video_frames",2);
       if(JobByte(1014) is 193 or 194&&Num("magic_tall")==1&&wave!=serial&&
          (JobByte(1014)==193?picture>=35:picture>=110)&&Core.GetMemoryValue(44,3)==11){
        wave=serial;JobShot("mixed-wave-"+serial);
       }
       if(picture>=6&&hostileShot!=serial){hostileShot=serial;JobShot("mixed-body-"+serial);}
       if(picture>=38&&hostileImpact!=serial){hostileImpact=serial;JobShot("mixed-impact-"+serial);}
      }
      if(probeSpell&&serial>0&&Num("command_phase")==1&&JobByte(820)==0){
       uint owner=Num("animation_video_owner"),picture=Num("animation_video_frames",2);
       if(nameShot!=serial&&Num("message_source",2)==0x4c8+ordinary.GetInt32()&&Num("text_transfer_busy")==0){
        nameShot=serial;JobShot("spell-label");
       }
       if(owner==29&&picture>=6&&spellShot!=serial){spellShot=serial;JobShot("spell-body");}
       if(owner==29&&picture>=38&&impactShot!=serial){impactShot=serial;JobShot("spell-impact");}
       if(owner==35&&picture>=7&&formShot!=serial){formShot=serial;JobShot("spell-form");}
       if(owner is 34 or 35&&postShot!=serial){postShot=serial;JobShot("spell-post");}
      }
      if(firstEncounter&&serial>0&&Num("command_phase")==2&&impactSerial!=serial){
       impactSerial=serial;JobShot("job-commit-"+serial);
      }
      if(inject&&staged&&!committed&&Num("command_phase")==2&&JobByte(820)>=4){
       JobShot("job-committed");committed=true;
      }
      if(!jobNext&&Num("command_phase")==1){
       uint owner=Num("animation_video_owner"),picture=Num("animation_video_frames",2);
       if(owner is 22 or 23 or 26 or 27&&picture>=20&&poseSerial!=serial){poseSerial=serial;JobShot("job-pose-"+serial);}
       if(owner==24&&!rise&&picture>=11){rise=true;JobShot("job-takeoff");}
       if(owner==25&&!fall&&picture>=7){fall=true;JobShot("job-landing");}
      }
      if(!jobNext&&Num("command_phase")==1&&JobByte(1008) is 2 or 3){
       int member=JobByte(820);
       if(member<4){
        uint x=Core.GetMemoryValue(7,Addr("party_motion")+(uint)(13+member));
        if(x!=lastX){
         lastX=x;roundShots.Add(new{serial,member,x,frames});
        }
       }
      }
      // The menu is armed before the next party pose and cursor DMA.
      // Require actual hand publication before acknowledging a round.
      if(!jobNext&&serial>0&&(!awaitLanding||rise&&!airborne)&&Num("menu_enabled")==1&&Num("turn_phase")==1&&Num("party_work")+Num("party_pending")==0&&
         Enumerable.Range(0,40).Any(j=>Core.GetMemoryValue(44,(uint)(4*j))!=0&&Core.GetMemoryValue(44,(uint)(4*j+2))==89)){
       if(inject)Assert(staged&&committed,"Missing hit or 9369 commit");
       if(awaitLanding){airborne=true;JobShot("job-airborne");}
       else{
        JobShot(secondRound?"job-return":"job-next");
        if(inject&&!secondRound&&inj.GetProperty("id").GetString() is "poison-sleep" or "poison-hit"){
         // Run another queue. 81DD leaves script 5 from BA41 live.
         secondRound=true;
         JourneyFrame();JourneyFrame();
         for(int member=1;member<4;member++){
          Assert(JobByte(1440)==member&&jobPlan[member].GetProperty("command").GetInt32()==5,"Guard after poison");
          for(int j=0;JobByte(1515)!=jobPlan[member].GetProperty("slot").GetInt32();j++){
           Assert(j<4,"Find guard after poison");JobButton('D');
          }
          JobButton('A');
         }
         Assert(Num("menu_enabled")==3,"Second queue");
         JobShot("job-requeued");
         continue;
        }
        jobNext=true;
        if(c.GetProperty("roundOnly").GetBoolean()){
         Keys("");for(int j=0;j<24;j++)JourneyFrame();
         done=true;return;
        }
       }
      }
     }
     if(c.TryGetProperty("worldBoot",out _)&&(Num("scene_formation",2) is 327 or 340 or >=314 and <=321)&&Num("scene_phase")==3){
      // The last HBlank table spans 84 lines. The lower four lines of
      // the shifted GBC plane are visible after the next full scanout.
      if(scanout>0&&--scanout==0){
       Note("resident-"+(reveals-1));
       if(c.TryGetProperty("divisionMap",out _))JobShot("division-"+reveals);
       if(replace>=0){
        Core.SetMemoryValue(39,caller+55,0);stage=2;
       }
      }
      if(replace>=0&&(Num("resident_dead")&replacedBit)!=0&&Num("command_phase")==0){
       if(stage==0){
        Note("vacant");stage=1;awaitCall=true;
        Core.SetMemoryValue(39,caller+55,100);
       }else if(stage==2){
        Note("removed");stage=3;
        Core.SetMemoryValue(39,caller+3,1);Core.SetMemoryValue(39,caller+4,0);
       }
      }
      if(Num("reserve_active")!=0){
       if(!appearing){Note("calling-"+reveals);appearing=true;}
      }else if(appearing){
       Note("reveal-"+reveals++);appearing=false;scanout=2;
       journeyTurns.Add(Mem(39,0x5000+808,15));
      }
     }
     if(c.TryGetProperty("towerBattles",out var fights)&&fights.GetBoolean()&&Num("scene_phase")==3&&
        Num("animation_video_owner")==29&&Num("command_phase")==1&&
        Num("command_serial",2)!=towerSerial&&Core.GetMemoryValue(7,Addr("animation_state")+3) is 1 or 7 or 8 or 9){
      towerSerial=Num("command_serial",2);
      Note("tower-spell-"+cycle+"-"+towerSerial);
     }
     if((training||djinn)&&!capturedRewards&&Num("scene_phase")==3&&Num("command_phase")==3&&JobByte(816)==64){
      VictoryShot("campaign-"+cycle);capturedRewards=true;
     }
     if((boss||growthCheck)&&Num("scene_phase")==3){
      uint turn=Num("turn_phase");
      if(turn==2&&lastTurn!=2&&(Core.GetMemoryValue(39,0x5000+818)&128)==0)journeyTurns.Add(Mem(39,0x5000+1446,4));
      lastTurn=turn;
      if(Num("command_phase")==3){
       Keys("");Assert(Core.GetMemoryValue(39,0x5000+816)==64,"Expected victory "+Status());
       FinishVictory(cycle+1);journeyBoss=false;
       Assert(Num("scene_result")==64&&Num("scene_rng_ready")==2,"Victory restore");
       VictoryShot("returned");Note(boss&&!heinJourney?"boss-return":"return");return;
      }
     }
     if(Num("scene_phase")==5&&c.TryGetProperty("resumeSlot",out var resume)){
      Keys("");
      void MenuPage(string label){
       for(int j=0;j<12;j++)JourneyFrame();
       Assert(Num("scene_phase")==5&&Num("defeat_error")==0&&Num("defeat_frames")==20,"Post-defeat menu");
       StoryShot(label,null);
      }
      void Tap(string dir,string label){Keys(dir);for(int j=0;j<5;j++)JourneyFrame();Keys("");MenuPage(label);}
      MenuPage("restart");
      Tap("D","slot-one");Tap("D","slot-two");Tap("D","slot-three");Tap("D","wrap");
      if(resume.GetInt32()==2)Tap("D","via-first");
      Tap(resume.GetInt32()==3?"U":"D","selected");Tap("R","speed");
      Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
      for(int j=0;Num("scene_phase")!=1;j++){
       Assert(j<750&&(Num("scene_phase")!=5||Num("defeat_error")==0),"Slot rejected "+Num("scene_phase")+" request "+Num("scene_request")+" "+Status());
       JourneyFrame();if(j==4)Keys("");
      }
      Keys("");for(int j=0;j<16;j++)JourneyFrame();
      Assert(Num("world_loaded")==1&&Num("story_world")==1&&Num("scene_cycles")==cycle+1&&Num("scene_event_resume",2)==0,"Saved world");
      StoryShot("resumed",null);
      done=true;return;
     }
     if(finale&&Num("scene_phase")==5){
      Keys("");uint serial=Num("command_serial",2);
      for(int j=0;j<90;j++)JourneyFrame();
      Assert(Num("defeat_frames")==20&&Num("defeat_error")==0&&Num("command_serial",2)==serial&&
       Num("scene_cycles")==cycle,"Cloud defeat at restart");
      StoryShot((credits?"final-":sealedRun?"sealed-":"cloud-")+"defeat");done=true;return;
     }
     if(garudaFight&&Num("scene_phase")==5){
      Keys("");uint serial=Num("command_serial",2);
      for(int j=0;j<90;j++)JourneyFrame();
      Assert(Num("defeat_frames")==20&&Num("defeat_error")==0&&Num("command_serial",2)==serial&&
       Num("scene_cycles")==cycle&&Num("scene_formation",2)==361,"Garuda defeat at restart");
      StoryShot("garuda-defeat");done=true;return;
     }
     if(Num("scene_phase")==5&&c.TryGetProperty("fireLoss",out var lost)&&lost.GetBoolean()){
      Keys("");uint serial=Num("command_serial",2);
      for(int j=0;j<90;j++)JourneyFrame();
      Assert(Num("scene_formation",2)==82&&Num("defeat_frames")==20&&Num("defeat_error")==0&&
             Num("command_serial",2)==serial&&Num("scene_cycles")==cycle,"Fire defeat at restart");
      Note("fire-defeat");done=true;return;
     }
     bool longFight=finale||Num("scene_formation",2) is 360 or 361 or 371 or 377;
     if(routeBoss||krakenJourney||amurJourney||garudaJourney||nautilusJourney||circleJourney||timeJourney||uneJourney||darkCampaign)Assert(frames-bossStart<=35836,"Battle ten minutes "+Status());
     Assert(i<(longFight?150000:50000)&&Num("scene_phase")!=5,$"Fight {frames} menu={Num("menu_enabled")} turn={Num("turn_phase")} cmd={Num("command_phase")} action={Num("action_enabled")}");
     // The cave regression uses Run in formation 35. This chooses
     // a menu row only. A8BC/A954 still own the roll and the outcome.
     bool runProbe=c.TryGetProperty("run",out var flee)&&flee.GetBoolean();
     bool escaping=runProbe&&hein&&!boss&&Num("scene_formation",2)==35;
     // The earlier cave-only comparison attempts Run on the lower
     // floor. The trained party fights on, including after Sara joins.
     if(sealedRegion&&campaignResume&&!djinn&&F(24)==106&&Num("scene_formation",2)!=78)retreat=true;
     if(retreat)escaping=true;
     if(garudaJourney&&retreat)escaping=JobByte(1440)<4;
     // A954 rejects even Thief Escape while any ally is confused.
     // Fight until that clears. Otherwise both Thieves try Escape
     // and the Red Mage can Run if they are disabled before acting.
     bool ambush=retreat&&(amurJourney&&Num("scene_formation",2)==286||goldorJourney&&Num("scene_formation",2)==291);
     if(ambush)escaping=JobByte(1440)!=2&&
      ((JobByte(2)|JobByte(66)|JobByte(130)|JobByte(194))&32)==0;
     // Mermen are weak to lightning. Fight the deep lake packs with
     // Thunder rather than repeatedly taking the Run defense penalty.
     bool lakeFight=dwarfJourney&&(Num("scene_formation",2) is 32 or 33 or 34);
     // Repeated Run failures expose the front rank to A275 on the
     // three-enemy lava packs. Use the learned area spells instead.
     bool caveFight=castlePack||fireJourney&&!routeBoss&&Num("scene_formation",2)==36;
     if(lakeFight||caveFight)escaping=false;
     if(owenJourney)escaping=Num("scene_formation",2)!=80&&(F(79)!=3||cycle==0);
     // Use Run when the fifth enemy slot is occupied. Some
     // mixed packs leave gaps in the preceding four slots.
     bool shore=templeJourney&&practice&&F(24)==255;
     if(shore)escaping=!volley&&JobByte(812)!=255;
     if(volley&&shore||sewerFight){
      if(!selectedAll&&Num("turn_phase")==1&&Num("menu_enabled")==6&&JobByte(1508)==1){
       // Let both 9A93 hand pages reach the LCD before pressing A.
       if(++handWait==1)StoryShot("all-target-"+cycle,new{menu=Mem(39,0x5000+1504,12)});
       if(handWait>=28&&handWait<=40)StoryShot("hand-"+cycle+"-"+handWait,new{oam=Mem(44,0,160)});
       // Keep the same number of published 9A93 halves in paired
       // comparisons, independent of how many polls one DMA takes.
       if(syncHands&&handWait==1)firstHandPage=Num("party_serial",2);
       selectedAll=syncHands?((Num("party_serial",2)-firstHandPage)&65535)>=16:handWait>=42;
      }
      if(selectedAll&&Num("command_phase")==1&&JobByte(1009)<4&&Num("animation_video_frames",2)>=3){
       uint owner=Num("animation_video_owner");
       // Observe hardware OAM. The owner can be set before any pixels
       // are committed, and animation_video_frames spans several requests.
       // B0E6 publishes each bubble pair even when the host advances
       // past several LCD frames. Capture the first confirmed black
       // 4x4 grid, not the fifth host poll with one specific flip.
       if(sewerFight&&!meleeAudit&&castWait==0&&owner==29&&Num("magic_tall")==0&&
          Core.GetMemoryValue(7,Addr("animation_state")+3)==50&&
          Enumerable.Range(10,16).Where(j=>j!=14&&j!=18).All(j=>{
           uint p=(uint)j*4;
           return Core.GetMemoryValue(44,p)>0&&Core.GetMemoryValue(44,p+2) is >=73 and <=80&&
            (Core.GetMemoryValue(44,p+3)&7)==3;
          })){
        StoryShot("charge-"+cycle,new{oam=Mem(44,0,160)});castWait=5;
       }
       if(!sewerFight&&castWait<5&&Core.GetMemoryValue(44,42) is >=73 and <=88&&
          Core.GetMemoryValue(44,43) is 3 or 35&&Core.GetMemoryValue(44,38) is >=57 and <=88&&
          ++castWait==5)StoryShot("charge-"+cycle,new{oam=Mem(44,0,160)});
       // Capture the actual 8x16 hardware page while B765 shares
       // the screen with the front rank, after the tile transfer.
       if(sewerFight&&!sewerPicture&&owner==29&&Num("magic_tall")!=0&&
          Num("effect_signed")!=0&&Enumerable.Range(0,40).Any(j=>{
           uint p=(uint)j*4;var tile=Core.GetMemoryValue(44,p+2);
           return Core.GetMemoryValue(44,p)>0&&tile>=74&&tile<110;
          })){
        StoryShot("sewer-picture",new{oam=Mem(44,0,160),mode=Num("effect_keep_head")});
        sewerPicture=true;
       }
       if(owner==28&&castAll&&damageWait<3&&Core.GetMemoryValue(44,2)>=223&&
          Core.GetMemoryValue(44,3)==3&&++damageWait==3)
        StoryShot("digits-"+cycle,new{oam=Mem(44,0,160),animation=Bytes("animation_state",101)});
       // Steal uses the same video owner with spell zero. Only the
       // Blizzard reservation belongs to this all-enemy assertion.
       if(!castAll&&owner==29&&(!sewerFight||Core.GetMemoryValue(7,Addr("animation_state")+3)==50)){
        castAll=true;StoryShot("all-cast-"+cycle,new{animation=Bytes("animation_state",101)});
       }
       if(castAll&&!damageAll&&owner==28){
        volleyFights|=Num("scene_formation",2) switch {47=>1,48=>2,_=>0};
        damageAll=true;StoryShot("all-damage-"+cycle,new{animation=Bytes("animation_state",101)});
       }
      }
     }
     // Both Thieves attempt Escape. Keep the mage and fighter
     // attacking even if one or both Thieves are incapacitated.
     if(towerParty&&F(24) is 37 or 38 or 157 or 158 or 159 or 207&&JobByte(1440) is 0 or 3)escaping=true;
     if(c.TryGetProperty("ascent",out _)&&!c.GetProperty("towerBattles").GetBoolean()&&!boss&&Num("menu_enabled")==1){
      uint member=Core.GetMemoryValue(39,0x5000+1440);
      // Look up Run/ Escape on each live job, including after a change.
      if(member<4){
       byte job=Core.GetMemoryValue(7,Addr("ff3_game_state")+256+64*member);
       byte command=c.GetProperty("jobThird")[job].GetByte();
       escaping=command==6||command==7;
      }
     }
     // The Hunter has Magic in row three. Guard while the Thief escapes.
     int fleeRow=escaping&&JobByte(1440)<4&&Core.GetMemoryValue(7,Addr("ff3_game_state")+256+64u*JobByte(1440))==6?1:2;
     // Guard with the Fighter. Keep both mages on Run alongside
     // the Thief's Escape so a disabled Thief cannot strand the party.
     if((krakenJourney||amurJourney)&&retreat&&JobByte(1440)==2)fleeRow=1;
     if(garudaJourney&&retreat&&JobByte(1440)>=2)fleeRow=1;
     bool run=escaping&&Num("menu_enabled")==1&&JobByte(1515)<fleeRow;
     // Controlled status rounds use JobButton for every selection. A pulse
     // carried into the next menu can open Fight before the first Guard.
     byte push=(byte)(!inject&&i%10<5?1:0);
     // For all 401 casts, release each physical button only after
     // input_poll has latched it. A free-running pulse advances 9F11 a
     // different number of times when the renderer gets faster.
     if(syncHands&&Num("turn_phase")==1)
      push=(byte)(JobByte(1516)==0?1:0);
     // 34/8FF7 samples A during every 0A, including enemy attacks.
     // Release after menu collection for the entire action queue.
     // Otherwise the input pulse can shorten a different enemy hold
     // whenever UI rendering crosses a controller sample boundary.
     // The through-campaign trace must measure the same holds as
     // the paired run. Only explicit acknowledgements accept A.
     if(sewerFight&&Num("turn_phase")==2&&
        Core.GetMemoryValue(7,Addr("action_script")+23)!=3)push=0;
     // In the 401 victory script, acknowledge explicit button prompts
     // as soon as observed. Release A during the timed 0A messages.
     // A free-running pulse train otherwise changes the measured reward
     // duration whenever an earlier effect finishes on a different LCD.
     if(sewerFight&&Num("turn_phase")==7)
      push=(byte)(Num("action_enabled")==1&&Core.GetMemoryValue(7,Addr("action_script")+23)==3?1:0);
     var keys=run?new Audit.Buttons{Down=push}:new Audit.Buttons{A=push};
     // Steal and Guard leave all eight targets for the two mages.
     if(sewerFight&&!meleeAudit&&Num("turn_phase")==1&&Num("menu_enabled")==1&&
        (JobByte(1440) is 1 or 2)&&JobByte(1515)==0)keys=new Audit.Buttons{Down=push};
     // The two equipped fighters have Guard as their second command.
     // Wait for a natural B936 or Breakga roll, then let the party attack normally.
     if((awaitCall&&reveals==0||awaitBreak&&towerSerial==uint.MaxValue)&&Num("menu_enabled")==1&&
        Core.GetMemoryValue(39,0x5000+1440) is 0 or 2&&Core.GetMemoryValue(39,0x5000+1515)==0)
      keys=new Audit.Buttons{Down=push};
     if(replace>=0&&stage<3&&Num("menu_enabled")==1&&Core.GetMemoryValue(39,0x5000+1440)==2&&
        Core.GetMemoryValue(39,0x5000+1515)==0)keys=new Audit.Buttons{Down=push};
     if(replace>=0&&(stage==0||stage==2)&&Num("menu_enabled")==2&&
        Core.GetMemoryValue(39,0x5000+1504)!=replacedBit)
      keys=replace==0?new Audit.Buttons{Up=push}:new Audit.Buttons{Down=push};
     // The elders' F7 battle has eight goblins. Use the first learned
     // black spell and the normal all-enemy gesture, mirrored on back attacks.
     if(Num("turn_phase")==1&&((southbound&&F(23)==0&&(F(24) is 123 or 183)&&JobByte(1440)<4)||
        (sewerFight&&!meleeAudit&&(JobByte(1440) is 0 or 3)))){
      if(sewerFight&&!sewerCast&&Num("menu_enabled")==6&&JobByte(1508)==1){
       StoryShot("sewer-all",new{party=Mem(39,0x5000,256),enemies=Mem(39,0x5100,512),plans=Mem(39,0x5000+1426,14)});sewerCast=true;
      }
      int caster=JobByte(1440);
      uint mode=Num("menu_enabled");
      if(mode==1&&JobByte(7+64*caster)>0)keys=JobByte(1515)==0?new Audit.Buttons{Down=push}:new Audit.Buttons{A=push};
      if(mode==9&&JobByte(1504)>JobByte(1505))keys=new Audit.Buttons{Down=push};
      if(mode==6&&JobByte(1508)!=1)keys=Num("encounter_type")==136?new Audit.Buttons{Right=push}:new Audit.Buttons{Left=push};
     }
     // Move to the rear on the outward voyage. Confirm each arrow
     // through A71C/A7AA. Only the actual action can change the row.
     // Keep the fighter in back until the boss. Failed escape attempts
     // in the last two rooms can otherwise knock her out.
     if((owenJourney||fireJourney&&JobByte(1440)==2)&&cycle==0&&Num("turn_phase")==1&&Num("menu_enabled")==1&&
        JobByte(1440)<4&&(JobByte(51+64*JobByte(1440))&1)==0)
      keys=Num("encounter_type")==136?new Audit.Buttons{Left=push}:new Audit.Buttons{Right=push};
     bool redIce=false;
     if(routeBoss&&!heinJourney&&Num("turn_phase")==1){
      uint mode=Num("menu_enabled");
      if(JobByte(1440)==2&&mode==1&&(JobByte(179)&1)!=0)keys=new Audit.Buttons{Left=push};
      if(JobByte(1440)==3){
       // Keep Refia attacking while Ingus covers a wounded front
       // line with a potion or casts Zeus's Wrath from the lake chests.
       int hp=JobByte(131)+256*JobByte(132);
       bool aid=dwarfJourney&&hp>0&&hp<85;
       redIce=fireJourney; // Ingus switches to Blizzard after both Antarctic Winds.
       for(int k=0;k<32;k++){
        if(Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(192+k))!=(fireJourney?178:aid?166:179)||
           Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(224+k))==0)continue;
        redIce=false;
        if((mode==1&&JobByte(1515)<3)||(mode==5&&JobByte(1520)<k%4))keys=new Audit.Buttons{Down=push};
        else if(mode==5&&JobByte(1521)<1+k/4)keys=new Audit.Buttons{Right=push};
        else if(aid&&mode==6&&JobByte(1508)==4&&JobByte(1509)!=2)keys=new Audit.Buttons{Down=push};
        break;
       }
      }
     }
     if((routeBoss&&!heinJourney||lakeFight||caveFight||owenJourney&&!escaping)&&Num("turn_phase")==1&&(JobByte(1440)<2||redIce)){
      int who=JobByte(1440);
      // Both black mages learned only Blizzard in the first tier.
      // Its compacted book column is zero, even though the bit is 02.
      int level=fireJourney&&routeBoss?0:(caveFight||routeBoss)&&JobByte(9+64*who)>0?2:JobByte(8+64*who)>0?1:0;
      uint mode=Num("menu_enabled");
      if(mode==1&&JobByte(7+64*who+level)>0)
       keys=JobByte(1515)==0?new Audit.Buttons{Down=push}:new Audit.Buttons{A=push};
      if(!routeBoss&&mode==6&&JobByte(1508)!=1)keys=Num("encounter_type")==136?new Audit.Buttons{Right=push}:new Audit.Buttons{Left=push};
      if(mode==9&&JobByte(1504)-JobByte(1505)>level)keys=new Audit.Buttons{Down=push};
     }
     if(templeJourney&&Num("turn_phase")==1&&JobByte(1440)<4&&
        (Num("scene_formation",2)==79||shore&&!escaping&&(volley||Num("scene_formation",2)!=48))){
      int actor=JobByte(1440),mode=(int)Num("menu_enabled");
      bool rat=Num("scene_formation",2)==79;
      int tier=rat&&actor<2&&JobByte(9+64*actor)>0?2:(actor==0||rat&&actor==1)&&JobByte(8+64*actor)>0?1:0;
      // Books, gear and drops can move the remaining battle items.
      int wind=0;
      if(rat&&actor>=2){
       uint bag=Addr("ff3_game_state")+192;
       while(wind<32&&(Core.GetMemoryValue(7,bag+(uint)wind)!=177||Core.GetMemoryValue(7,bag+32+(uint)wind)==0))wind++;
      }else wind=32;
      if(wind<32){
       if((mode==1&&JobByte(1515)<3)||(mode==5&&JobByte(1520)<wind%4))keys=new Audit.Buttons{Down=push};
       else if(mode==5&&JobByte(1521)<1+wind/4)keys=new Audit.Buttons{Right=push};
      }else if(JobByte(7+64*actor+tier)>0){
       if(mode==1)keys=JobByte(1515)==0?new Audit.Buttons{Down=push}:new Audit.Buttons{A=push};
       if(mode==9&&JobByte(1504)-JobByte(1505)>tier)keys=new Audit.Buttons{Down=push};
       if(!rat&&mode==6&&JobByte(1508)!=1)keys=Num("encounter_type")==136?new Audit.Buttons{Right=push}:new Audit.Buttons{Left=push};
      }else if(rat&&mode==1)keys=new Audit.Buttons{A=push};
     }
     // The original cave save has Blizzard / Blizzara in column two.
     // Keep two third-tier casts for the crystal room. Only input keys
     // are sent. No writes to the party, command queue or random state.
     if(!templeJourney&&c.TryGetProperty("tozus",out var trial)&&((trial.TryGetProperty("nepto",out _)&&Num("scene_formation",2) is 21 or 79)||(trial.TryGetProperty("owen",out _)&&Num("scene_formation",2)==80)||(trial.TryGetProperty("dwarf",out _)&&Num("scene_formation",2) is 81 or 82))&&Num("turn_phase")==1){
      int member=JobByte(1440);
      uint mode=Num("menu_enabled");
      if(member is 1 or 3){
       int level=member==1?2:1;
       // Keep exploiting Salamander's weakness with Blizzard when
       // the last Blizzara charge is gone.
       if(member==1&&Num("scene_formation",2)==82&&JobByte(73)==0)level=0;
       if(Num("scene_formation",2)==21&&mode==6&&JobByte(1508)!=1)
        keys=Num("encounter_type")==136?new Audit.Buttons{Right=push}:new Audit.Buttons{Left=push};
       if(JobByte(7+64*member+level)>0){
        if(mode==1)keys=JobByte(1515)==0?new Audit.Buttons{Down=push}:new Audit.Buttons{A=push};
        if(mode==9){
         if(JobByte(1504)-JobByte(1505)>level)keys=new Audit.Buttons{Down=push};
         else if(member==1&&JobByte(1506)==0)keys=new Audit.Buttons{Right=push};
        }
       }
      }
     }
     if(!escaping&&!boss&&hein&&(caveParty||(c.TryGetProperty("deep",out var cave)&&cave.GetBoolean())||runProbe)&&
        Num("scene_phase")==3&&Num("turn_phase")==1){
      int actor=Core.GetMemoryValue(39,0x5000+1440);
      bool crystal=c.TryGetProperty("fire",out var room)&&room.GetBoolean();
      bool salamander=crystal&&Num("scene_formation",2)==82;
      uint mode=Num("menu_enabled");
      if(actor==1||salamander&&actor==3){
       // Aero (45) also hits the ice weakness. It is the first
       // learned second-tier spell of this save's white mage.
       int keep=caveParty?3:crystal&&!salamander&&Core.GetMemoryValue(7,Addr("ff3_game_state")+373)<=4?2:0;
       int level=actor==3?1:Core.GetMemoryValue(39,0x5049)>keep?2:0;
       int mask=actor==3?15:3,learned=actor==3?8:3;
       if(Core.GetMemoryValue(39,(uint)(0x5007+64*actor+level))>0&&
          (Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(519+64*actor+level))&mask)==learned){
        if(mode==1&&Core.GetMemoryValue(39,0x5000+1515)==0)keys=new Audit.Buttons{Down=push};
        if(mode==9){
         if(Core.GetMemoryValue(39,0x5000+1504)-Core.GetMemoryValue(39,0x5000+1505)>level)keys=new Audit.Buttons{Down=push};
         else if(actor==1&&Core.GetMemoryValue(39,0x5000+1506)==0)keys=new Audit.Buttons{Right=push};
        }
        if(!salamander&&mode==6&&Core.GetMemoryValue(39,0x5000+1508)!=1)
         keys=Num("encounter_type")==136?new Audit.Buttons{Right=push}:new Audit.Buttons{Left=push};
       }
      }
      // The warrior's swords are fire-elemental. Locate Antarctic Wind
      // again after every reservation instead of assuming an inventory row.
      if(salamander&&actor==2){
       for(int k=0;k<4;k++){
        if(Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(192+k))!=178||
           Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(224+k))==0)continue;
        if((mode==1&&Core.GetMemoryValue(39,0x5000+1515)<3)||
           (mode==5&&Core.GetMemoryValue(39,0x5000+1520)<k))keys=new Audit.Buttons{Down=push};
        break;
       }
      }
     }
     // The two fire swords are ineffective here. Select the remaining
     // Zeus's Wrath from this party's bag through the normal item menu.
     if(c.TryGetProperty("tozus",out var volcano)&&volcano.TryGetProperty("flame",out _)&&
        Num("scene_formation",2)==82&&Num("turn_phase")==1&&JobByte(1440)==2){
      uint mode=Num("menu_enabled");
      for(int k=0;k<32;k++){
       if(Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(192+k))!=179||
          Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(224+k))==0)continue;
       if((mode==1&&JobByte(1515)<3)||(mode==5&&JobByte(1520)<k%4))keys=new Audit.Buttons{Down=push};
       else if(mode==5&&JobByte(1521)<1+k/4)keys=new Audit.Buttons{Right=push};
       break;
      }
     }
     if(c.TryGetProperty("wind",out _)&&Num("scene_formation",2)==77&&Num("scene_phase")==3&&
        (!c.TryGetProperty("sasune",out _)||Core.GetMemoryValue(7,Addr("ff3_game_state")+224)>1)){
      // Use Antarctic Wind from the seven chests. The regular menu
      // and reservation logic still own targeting and consumption.
      uint mode=Num("menu_enabled");
      for(int k=0;k<32;k++){
       if(Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(192+k))!=178||
          Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(224+k))==0)continue;
       if((mode==1&&JobByte(1515)<3)||(mode==5&&JobByte(1520)<k%4))keys=new Audit.Buttons{Down=push};
       else if(mode==5&&JobByte(1521)<1+k/4)keys=new Audit.Buttons{Right=push};
       break;
      }
     }
     // In the sealed cavern, use the regular two-hand exchange. Choose
     // a free left hand and the first spare knife from the live bag.
     // Kazus has a single Zeus's Wrath. Use it on the large undead
     // pack before considering any of the winds. The menu
     // alone decides eligibility, target mask and actual consumption.
     bool lightning=!retreat&&campaignResume&&(Num("scene_formation",2)==10||djinn&&Num("scene_formation",2)==11)&&JobByte(1440)==0;
     if(c.TryGetProperty("sasune",out _)&&(lightning||Num("scene_formation",2)==78)&&Num("scene_phase")==3){
      int actor=JobByte(1440),mode=(int)Num("menu_enabled");
      if(actor<4&&(mode==1||mode==5)){
       byte Bag(int n)=>Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(192+n));
       int FindItem(int id)=>Enumerable.Range(0,32).FirstOrDefault(k=>Bag(k)==id&&Bag(k+32)>0,-1);
       int slot=!djinn&&!lightning&&Bag(512+5-192+64*actor)==0?FindItem(30):-1;
       bool equip=slot>=0;
       if(!lightning&&slot<0)slot=FindItem(178);
       if(slot<0)slot=FindItem(179);
       if(lightning&&slot<0&&spareWind){
        int wind=FindItem(178);
        if(wind>=0&&Bag(wind+32)>1)slot=wind;
       }
       if(slot>=0){
        if(mode==1&&JobByte(1515)<3)keys=new Audit.Buttons{Down=push};
        if(mode==5){
         if(equip&&JobByte(1523)!=0){
          if(JobByte(1521)>0)keys=new Audit.Buttons{Left=push};
          else if(JobByte(1520)!=3)keys=new Audit.Buttons{Down=push};
         }else if(JobByte(1520)<slot%4)keys=new Audit.Buttons{Down=push};
         else if(JobByte(1521)<1+slot/4)keys=new Audit.Buttons{Right=push};
        }
       }
      }
     }
     // The save's summoner can use the same command against the tower's
     // Death/Breakga caster. Leave MP consumption and targeting to the game.
     bool summon=c.TryGetProperty("towerSummon",out var magic)&&magic.GetBoolean()&&
      Num("scene_formation",2)==343&&Core.GetMemoryValue(39,0x5047)>0;
     // The second member of the Earth checkpoint has the Summoner job.
     // Select only a learned tier with live MP, through the spell menu.
     if(c.TryGetProperty("altarSummon",out _)&&Num("turn_phase")==1&&
        JobByte(1440)==1&&Core.GetMemoryValue(7,Addr("ff3_game_state")+320)==19){
      for(int tier=7;tier>=0;tier--){
       uint learned=Core.GetMemoryValue(7,Addr("ff3_game_state")+583+(uint)tier);
       if(JobByte(71+tier)==0||(learned&64)==0)continue;
       summon=true;
       if(Num("menu_enabled")==9){
        // B74A retains the unavailable black/white spell names to
        // the left of bit 6 when dropping to the next learned row.
        if(JobByte(1504)-JobByte(1505)>tier)keys=new Audit.Buttons{Down=push};
        else if(JobByte(1506)<System.Numerics.BitOperations.PopCount(learned&63))keys=new Audit.Buttons{Right=push};
       }
       break;
      }
     }
     if((boss&&!hein||summon)&&Num("menu_enabled")==1&&Core.GetMemoryValue(39,0x5000+1440)==1&&Core.GetMemoryValue(39,0x5000+1515)==0)
      keys=new Audit.Buttons{Down=push}; // Summoner, highest learned level
     // B74A counts all learned names before the chosen bit. Against
     // the guardians, let the first available Sage select Arise on
     // a fallen member. Prefer the other Sage if both an attacker
     // and a caster are down. Otherwise choose the learned summon.
     if(lastTower&&(Num("scene_formation",2)==371||guardian||finale&&Num("scene_formation",2)==376)&&Num("turn_phase")==1){
      int sage=JobByte(1440);
      // B74A keeps the seventh row selectable when tier eight is
      // spent. Use the actual book and MP for both healing and attack.
      bool lower=(sage==1||sage==3)&&(guardian||finale)&&JobByte(64*sage+14)==0&&JobByte(64*sage+13)>0;
      uint fifth=(sage==1||sage==3)?Core.GetMemoryValue(7,Addr("ff3_game_state")+523u+64u*(uint)sage):0u;
      if(finale&&(fifth&8)!=0&&JobByte(64*sage+11)>0&&!lower&&JobByte(64*sage+14)==0){
       // Curaga remains available after Curaja and Bahamut are spent.
       uint menu=Num("menu_enabled");
       if(menu==1&&JobByte(1515)==0||menu==9&&JobByte(1504)-JobByte(1505)>4)keys=new Audit.Buttons{Down=push};
       else if(menu==9&&JobByte(1506)<System.Numerics.BitOperations.PopCount(fifth&7u)||
        menu==6&&JobByte(1508)==4&&JobByte(1510)!=0)keys=new Audit.Buttons{Right=push};
      }else if((sage==1||sage==3)&&(lower||JobByte(64*sage+14)>0)&&Core.GetMemoryValue(7,Addr("ff3_game_state")+256u+64u*(uint)sage)==20){
       uint learned=Core.GetMemoryValue(7,Addr("ff3_game_state")+526u+64u*(uint)sage);
       if((learned&64)!=0&&(!lower||(Core.GetMemoryValue(7,Addr("ff3_game_state")+525u+64u*(uint)sage)&64)!=0)){
        int revive=-1;
        if(!lower&&guardian&&(learned&16)!=0&&(sage==1||(JobByte(65)&192)!=0||JobByte(78)==0)){
         if((JobByte(65)&128)!=0)revive=1;
         else if((JobByte(193)&128)!=0)revive=3;
         else if((JobByte(1)&128)!=0)revive=0;
         else if((JobByte(129)&128)!=0)revive=2;
        }
        // On the fourth arm successive group spells can wipe out the
        // party. Have one Sage use the seventh-tier group cure instead
        // of accepting another summon while several members are hurt.
        int hurt=0;
        for(int j=0;j<256;j+=64){
         int hp=JobByte(j+3)+256*JobByte(j+4),max=JobByte(j+5)+256*JobByte(j+6);
         if(hp>0&&hp*3<max*2)hurt++;
        }
        uint row=Core.GetMemoryValue(7,Addr("ff3_game_state")+525u+64u*(uint)sage);
        bool finalArm=guardian&&Num("scene_formation",2)==375&&cycle==5;
        // On a late visit, keep tier eight for Arise. The other Sage
        // can keep attacking with the highest available summon.
        bool heal=(guardian&&Num("scene_formation",2)==375||finale)&&(finale?(sage==3||hurt>0):sage==1&&hurt>=(finalArm?1:2))&&revive<0&&JobByte(64*sage+13)>0&&(row&8)!=0;
        if(finalArm&&sage==1&&revive<0&&JobByte(78)<=2&&JobByte(77)>0&&(row&64)!=0)lower=true;
        // Both Sages know Haste on row six. Support the two Ninjas
        // before switching to Curaja or a remaining summon. All MP
        // checks and target choices still run through the game menu.
        uint sixth=Core.GetMemoryValue(7,Addr("ff3_game_state")+524u+64u*(uint)sage);
        bool haste=finale&&Num("command_serial",2)==0&&(sixth&32)!=0&&JobByte(sage*64+12)>0;
        if(haste)heal=false;
        if(Num("menu_enabled")==1&&JobByte(1515)==0)keys=new Audit.Buttons{Down=push};
        else if(haste&&Num("menu_enabled")==9&&JobByte(1504)-JobByte(1505)>5)keys=new Audit.Buttons{Down=push};
        else if(haste&&Num("menu_enabled")==6&&JobByte(1508)==4&&JobByte(1509)!=sage-1)keys=new Audit.Buttons{Down=push};
        else if((heal||lower)&&Num("menu_enabled")==9&&JobByte(1504)-JobByte(1505)>6)keys=new Audit.Buttons{Down=push};
        else if(Num("menu_enabled")==9&&JobByte(1506)<System.Numerics.BitOperations.PopCount(haste?sixth&31u:heal?row&7u:lower?row&63u:learned&(revive>=0?15u:63u)))keys=new Audit.Buttons{Right=push};
        else if(heal&&Num("menu_enabled")==6&&JobByte(1508)==4&&JobByte(1510)!=0)keys=new Audit.Buttons{Right=push};
        else if(revive>=0&&Num("menu_enabled")==6&&JobByte(1508)==4&&JobByte(1509)!=revive)keys=new Audit.Buttons{Down=push};
       }
      }
     }
     // The last available members use the bag. Each action reserves a
     // different target. A367 owns consumption, cancellation and speed.
     if(useDown&&Num("turn_phase")==1&&JobByte(1440)<4){
      int actor=JobByte(1440),rank=0,who=-1;
      for(int j=3;j>actor;j--)if((JobByte(64*j+1)&192)==0)rank++;
      int cure=169;
      for(int j=0;j<4;j++)if((JobByte(64*j+1)&128)!=0&&rank--==0){who=j;break;}
      if(useNeedle&&who<0){
       for(int j=0;j<4;j++)if((JobByte(64*j+1)&192)==64&&rank--==0){who=j;cure=170;break;}
      }
      // Protect the two strongest Ninja against the next party-wide
      // beam. Only consume Elixirs actually remaining in the field bag.
      if(selfCare){
       // A Phoenix Down returns only a few HP. A beam can erase it
       // before the next turn, so keep each surviving attacker healthy.
       int hp=JobByte(64*actor+3)+256*JobByte(64*actor+4);
       who=hp<carePlan.GetProperty("elixir").GetInt32()?actor:-1;
       cure=168;
      }else if(credits&&who<0&&actor>=2&&carePlan.TryGetProperty("elixir",out var limit)){
       for(int j=0;j<2;j++){
        int hp=JobByte(64*j+3)+256*JobByte(64*j+4);
        if(hp>0&&hp<limit.GetInt32()&&rank--==0){who=j;cure=168;break;}
       }
      }
      if(who>=0){
       uint mode=Num("menu_enabled");
       for(int k=0;k<32;k++){
        if(Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(192+k))!=cure||
           Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(224+k))==0)continue;
        if((mode==1&&JobByte(1515)<3)||(mode==5&&JobByte(1520)<k%4)||
           (mode==6&&JobByte(1508)==4&&JobByte(1509)!=who))keys=new Audit.Buttons{Down=push};
        else if(mode==5&&JobByte(1521)<1+k/4)keys=new Audit.Buttons{Right=push};
        break;
       }
      }
     }
     if(ambush&&Num("turn_phase")==1&&JobByte(1440)<4){
      int actor=JobByte(1440);
      if(waitingForRound){
       StoryShot((goldorJourney?"manor-round-":"sewer-round-")+cycle+"-"+observedRounds++,new{records=Mem(39,0x5000,768)});
       waitingForRound=false;
      }
      uint mode=Num("menu_enabled");
      // A954 tests the raw confusion bit even on a fallen companion.
      // While it blocks Escape, use an unarmed hit to remove the last
      // confusion counter (A229). Never target a KO, stone, jumper or
      // a critically wounded ally. Use the actual party target cursor.
      uint MemberByte(int offset)=>Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)offset);
      int wake=-1;
      if(!escaping&&actor<2&&MemberByte(256+actor*64)==8&&
         MemberByte(515+actor*64)==0&&MemberByte(517+actor*64)==0){
       for(int ally=0;ally<4;ally++){
        int p=ally*64;
        // Two thieves should not both strike the same ally.
        if(actor==1&&JobByte(46)==4&&JobByte(48)==0&&JobByte(47)==(128>>ally))continue;
        if(ally!=actor&&(JobByte(p+1)&193)==0&&(JobByte(p+2)&57)==40){wake=ally;break;}
       }
      }
      if(wake>=0&&mode==2){
       if(JobByte(1508)!=4)keys=Num("encounter_type")==136?new Audit.Buttons{Left=push}:new Audit.Buttons{Right=push};
       else if(JobByte(1509)!=wake)keys=new Audit.Buttons{Down=push};
      }else if(actor==1&&!escaping&&wake<0&&mode==1&&JobByte(46)==4&&JobByte(48)==0){
       // The first thief may clear the final stack before Escape resolves.
       if(JobByte(1515)<2)keys=new Audit.Buttons{Down=push};
      }else if(!escaping&&actor==3&&MemberByte(448)==5&&
        (MemberByte(711)&3)==2&&JobByte(199)>0&&(JobByte(193)&16)==0){
       // This Red Mage has Blizzard in column zero, no Thunder.
       // Spend real MP on a single monster rather than splitting damage.
       if(mode==1&&JobByte(1515)==0)keys=new Audit.Buttons{Down=push};
       if(mode==9&&JobByte(1504)>JobByte(1505))keys=new Audit.Buttons{Down=push};
      }else if(actor>=2&&mode==1&&(JobByte(51+64*actor)&1)!=0){
       // In an 88 back attack, the party faces right. A71C rejects
       // the opposite arrow because it would keep the same row.
       keys=Num("encounter_type")==136?new Audit.Buttons{Right=push}:new Audit.Buttons{Left=push};
      }
     }else if(ambush)waitingForRound=true;
     if(goldorJourney&&Num("scene_formation",2)==360){
      if(Num("turn_phase")!=1)waitingForRound=true;
      else if(JobByte(1440)<4){
       if(waitingForRound){
        StoryShot("goldor-round-"+observedRounds++,new{plan=Mem(39,0x5000+1426,6),enemy=Mem(39,0x5100,64),party=Mem(39,0x5000,256)});
        waitingForRound=false;
       }
       if(Num("menu_enabled")==1&&(JobByte(51+64*JobByte(1440))&1)!=0)keys=new Audit.Buttons{Left=push};
      }
     }
     if(waterBoss){
      if(Num("turn_phase")!=1)waitingForRound=true;
      else if(JobByte(1440)<4){
       int actor=JobByte(1440);
       if(waitingForRound){
        StoryShot("kraken-round-"+observedRounds++,new{plan=Mem(39,0x5000+1426,6),enemy=Mem(39,0x5100,64),party=Mem(39,0x5000,256)});
        waitingForRound=false;
       }
       // A2B4 packs the learned third-tier spells into the first
       // column. The Red Mage only knows first-tier attack magic.
       // Use both equipped hands instead, as for the Fighter.
       uint mode=Num("menu_enabled");
       if(actor>=2){
        if(mode==1&&(JobByte(51+64*actor)&1)!=0)keys=new Audit.Buttons{Left=push};
       }else{
        int tier=JobByte(9+64*actor)>0?2:JobByte(8+64*actor)>0?1:0;
        if(mode==1&&JobByte(7+64*actor+tier)>0&&JobByte(1515)==0)keys=new Audit.Buttons{Down=push};
        if(mode==9&&JobByte(1504)-JobByte(1505)>tier)keys=new Audit.Buttons{Down=push};
       }
      }
     }
     if(Num("scene_formation",2)==359&&c.TryGetProperty("tozus",out var krakenPlan)&&krakenPlan.TryGetProperty("kraken",out _)){
      int member=JobByte(1440);
      // One companion can cover an injured ally with the save's Hi-Potions.
      if(krakenPlan.TryGetProperty("support",out var aid)&&member==aid.GetInt32()&&
         Num("turn_phase")==1&&Core.GetMemoryValue(7,Addr("ff3_game_state")+203)==167&&
         Core.GetMemoryValue(7,Addr("ff3_game_state")+235)!=0){
       int who=-1,lowest=260;
       for(int target=0;target<4;target++){
        int at=64*target,hp=JobByte(at+3)+256*JobByte(at+4);
        if(hp!=0&&hp<lowest&&(JobByte(at+1)&192)==0){who=target;lowest=hp;}
       }
       if(who>=0){
        uint mode=Num("menu_enabled");
        if((mode==1&&JobByte(1515)<3)||(mode==5&&JobByte(1520)<3)||
           (mode==6&&JobByte(1508)==4&&JobByte(1509)!=who))keys=new Audit.Buttons{Down=push};
        else if(mode==5&&JobByte(1521)<3)keys=new Audit.Buttons{Right=push};
       }
      }
      // The Hunter can spend the actual attack items from the wreck save.
      // Selection only. Consumption and targeting belong to the game.
      if(member==3&&krakenPlan.TryGetProperty("items",out _)&&Num("turn_phase")==1){
       for(int k=0;k<3;k++){
        if(Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(192+k))!=179-k||
           Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(224+k))==0)continue;
        if((Num("menu_enabled")==1&&JobByte(1515)<3)||(Num("menu_enabled")==5&&JobByte(1520)<k))keys=new Audit.Buttons{Down=push};
        else if(Num("menu_enabled")==5&&JobByte(1521)<1)keys=new Audit.Buttons{Right=push};
        break;
       }
      }
      int tier=member==1&&JobByte(73)>0?2:1;
      int column=member==1&&tier==2?2:0;
      if((member==1||(member==3&&!krakenPlan.TryGetProperty("wreck",out _)))&&JobByte(member*64+7+tier)>0){
       if(Num("menu_enabled")==1&&JobByte(1515)==0)keys=new Audit.Buttons{Down=push};
       if(Num("menu_enabled")==9){
        if(JobByte(1504)-JobByte(1505)>tier)keys=new Audit.Buttons{Down=push};
        else if(JobByte(1506)<column)keys=new Audit.Buttons{Right=push};
       }
      }
     }
     if(Num("scene_formation",2)==360&&c.TryGetProperty("tozus",out var manor)&&manor.TryGetProperty("goldor",out _)&&Num("turn_phase")==1){
      int member=JobByte(1440);
      uint mode=Num("menu_enabled");
      if(member==1||(member==3&&(JobByte(65)&192)!=0)){
       // Goldor resists this party's spells. Support the front line
       // through live item selection. A367 still controls consumption.
       int who=-1,least=335;
       for(int t=0;t<4;t++){
        int p=64*t,hp=JobByte(p+3)+256*JobByte(p+4);
        if(hp<least&&(JobByte(p+1)&64)==0){who=t;least=hp;}
       }
       if(who>=0){
        for(int k=0;k<32;k++){
         if(Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(192+k))!=(least==0?169:167)||
            Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(224+k))==0)continue;
         if((mode==1&&JobByte(1515)<3)||(mode==5&&JobByte(1520)<k%4)||
            (mode==6&&JobByte(1508)==4&&JobByte(1509)!=who))keys=new Audit.Buttons{Down=push};
         else if(mode==5&&JobByte(1521)<1+k/4)keys=new Audit.Buttons{Right=push};
         break;
        }
       }
      }
     }
     if(boss&&heinJourney){
      if(Num("turn_phase")!=1)waitingForRound=true;
      else if(JobByte(1440)<4){
       // A7C5 reserves 4D on the third turn. Do not spend the
       // previous weakness's MP on a moving target. B57A can repeat it.
       int actor=JobByte(1440),weak=JobByte(274);
       bool shift=JobByte(302)==77;
       if(waitingForRound){
        StoryShot("barrier-"+observedRounds++,new{plan=Mem(39,0x5000+1426,6),enemy=Mem(39,0x5100,64),party=Mem(39,0x5000,256)});
        waitingForRound=false;
       }
       // The two black mages know different third-tier spells.
       // Tier one starts with Blizzard, including for the red mage.
       int tier=weak switch{
        16 when actor==0=>2,
        8 when actor!=2=>0,
        4 when actor==1&&JobByte(73)>0=>2,
        4 when actor<2=>1,
        _=>-1
       };
       uint menu=Num("menu_enabled");
       if(!shift&&tier>=0&&JobByte(7+64*actor+tier)>0){
        if(menu==1&&JobByte(1515)==0)keys=new Audit.Buttons{Down=push};
        if(menu==9&&JobByte(1504)-JobByte(1505)>tier)keys=new Audit.Buttons{Down=push};
       }else if(actor==2&&!shift&&weak==16){
        // A spare flame sword can invoke Fire without a scroll or MP.
        for(int k=0;k<32;k++){
         if(Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(192+k))!=43)continue;
         if(menu==1&&JobByte(1515)<3||menu==5&&JobByte(1520)<k%4)keys=new Audit.Buttons{Down=push};
         else if(menu==5&&JobByte(1521)<1+k/4)keys=new Audit.Buttons{Right=push};
         break;
        }
       }
      }
     }else if(boss&&hein){
      // Pick from the party's learned level-three spells and held attack
      // items using the regular command, inventory and target cursors.
      int element=Core.GetMemoryValue(39,0x5112) switch{16=>0,8=>1,4=>2,_=>-1};
      int actor=Core.GetMemoryValue(39,0x5000+1440);
      bool spell=element>=0&&actor==1&&Core.GetMemoryValue(39,0x5049)>0;
      int tier=2,column=element;
      if(watchCastle&&element>=0){
       // Reserve Aero for Hein. After the third-tier charges use Fire / Blizzard
       // or the first second-tier black spell. The white mage has
       // Aero in the first column of the second tier.
       if(actor==1&&!spell){
        tier=element==2?1:0;column=element==1?1:0;
        spell=JobByte(71+tier)>0;
       }else if(actor==3){
        tier=1;column=0;spell=JobByte(200)>0;
       }
      }
      int index=-1;
      for(int k=0;k<3;k++){
       byte id=Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(192+k));
       if(element>=0&&id==177+element&&Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(224+k))>0){index=k;break;}
      }
      uint mode=Num("menu_enabled");
      if(mode==1&&Core.GetMemoryValue(39,0x5000+1515)<(spell?1:index<0?0:3))keys=new Audit.Buttons{Down=push};
      if(mode==5&&Core.GetMemoryValue(39,0x5000+1520)<index)keys=new Audit.Buttons{Down=push};
      if(mode==9){
       int level=Core.GetMemoryValue(39,0x5000+1504)-Core.GetMemoryValue(39,0x5000+1505);
       if(level>tier)keys=new Audit.Buttons{Down=push};
       else if(Core.GetMemoryValue(39,0x5000+1506)<column)keys=new Audit.Buttons{Right=push};
      }
     }
     if(garudaJourney&&Num("turn_phase")==1&&JobByte(1440)<4){
      int actor=JobByte(1440);
      if(waitingForRound){
       StoryShot("city-round-"+cycle+"-"+observedRounds++,new{plan=Mem(39,0x5000+1426,6),enemy=Mem(39,0x5100,64),party=Mem(39,0x5000,256)});
       waitingForRound=false;
      }
      if(!escaping&&Num("menu_enabled")==1&&(JobByte(51+64*actor)&1)!=0)
       keys=Num("encounter_type")==136?new Audit.Buttons{Right=push}:new Audit.Buttons{Left=push};
     }else if(garudaJourney)waitingForRound=true;
     if(earthTrip&&Num("turn_phase")==1&&Num("menu_enabled")==1&&JobByte(1440)<4){
      // 34/9B21 gives the Mystic Knight Fight, Guard, Magic and Item.
      // After a back attack move to the front before drawing swords.
      if((JobByte(51+64*JobByte(1440))&1)!=0)
       keys=Num("encounter_type")==136?new Audit.Buttons{Right=push}:new Audit.Buttons{Left=push};
     }
     if(garudaFight||odinFight||ruinsFight||darkJourney){
      if(Num("turn_phase")==1&&Num("menu_enabled")==1&&JobByte(1440)<4&&JobByte(1515)==0&&
         (!garudaJourney||(JobByte(51+64*JobByte(1440))&1)==0)&&
         (!(darkJourney||garudaJourney)||Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(256+64*JobByte(1440)))==11))
       keys=new Audit.Buttons{Down=push};
      if(!ruinsFight&&!darkJourney&&Num("command_phase")==1){
       uint owner=Num("animation_video_owner"),picture=Num("animation_video_frames",2);
       if(owner==24&&!rise&&picture>=11){rise=true;StoryShot(odinFight?"odin-takeoff":"garuda-takeoff");}
       if(owner==25&&!fall&&picture>=7){fall=true;StoryShot(odinFight?"odin-landing":"garuda-landing");}
      }
     }
     if(jobProbe&&Num("menu_enabled")==1&&JobByte(1440)<4&&
        Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(256+64*JobByte(1440)))==16&&JobByte(1515)<2)
      keys=new Audit.Buttons{Down=push}; // Bard has no Fight. Use Cheer on later turns.
     // Once escape commits, release A before field input resumes.
     // Another A would land or surface the Nautilus, or lift the Invincible.
     if((diving||darkJourney&&F(24)==255)&&(Num("scene_phase")!=3||((Num("command_phase")==3||Num("turn_phase")==7)&&JobByte(816)!=64)))keys=new Audit.Buttons();
     if(cloud&&terminal)keys=new Audit.Buttons(); // 0179 does not wait for A.
     if(finale&&terminal&&Num("defeat_phase")!=3)keys=new Audit.Buttons(); // 0190 waits for A, then opens the restart menu.
     if(!cloud&&!finale&&(diving||darkJourney)&&Num("command_phase")==3&&Num("scene_phase")==3)
      Assert(JobByte(816)!=128,"Party defeated "+Status());
     if(handWait>0&&!selectedAll)keys=new Audit.Buttons();
     Audit.SetInputOverrides(0,keys);JourneyFrame();
    }
    Keys("");JourneyFrame();Note("return");
   }
   void AltarEvent(string label,Action<string>? captureWorld=null){
    Keys("");int pages=0;
    int title=0,introIndex=0;
    string candidate="",shown="";
    for(int i=0;i<(label is "water-end" or "alus-end" or "garuda-end" or "engineers" or "doga" or "diving" or "lute" or "awake" or "join" or "passage" or "claim"?12000:label=="amur-gate"||label=="shoes"?6000:label=="wind"||label=="desch"||label=="theft"||label=="capture"?7800:label=="seal"||label=="escape"?5000:1500);i++){
     if(label=="claim"&&F(24)==255&&Num("story_transition")==0){
      if(title==0){StoryShot("emergence-start");title=1;}
      if(F(64)!=0&&Num("object_oam_count")==40){
       var line=Mem(44,0,160);
       // Raw published ship and mask rows include the rotor and shadow.
       // Retain the entire physical OAM stream without perturbing vblank.
       waterFrames.Add(line);
       if(waterFrames.Count==184)StoryShot("emergence");
      }
      if(title==1&&F(79)==7&&F(64)==0){StoryShot("emerged");title=2;}
     }
     if(label=="water-end"&&F(23)==3&&F(24)==255&&title==0){
      if(Num("story_transition")!=0){
       if((Core.GetMemoryValue(7,0xff40)&128)!=0&&Core.GetMemoryValue(7,Addr("ff3_game_state")+17)<128)
        waterFrames.Add(Mem(43,0x1000,2048)+Mem(43,0x800,2048));
       JourneyFrame();continue;
      }
      captureWorld!("surface");title++;
     }
     if(label=="water-end"&&krakenJourney&&title==1&&F(24)==80&&Num("npc_pc",2)==0x2981){
      captureWorld!("inn");title++;
     }
     if(label=="upgrade"&&title==0&&Num("npc_active")!=0&&
        Core.GetMemoryValue(7,Addr("object_part1")+96)==217&&Core.GetMemoryValue(7,Addr("object_part1")+99)==13){
      StoryShot("mechanic");title++;
     }
     if(label=="seal"&&F(24)==182&&Num("npc_active")!=0&&Core.GetMemoryValue(7,Addr("npc_execution")+1)==10&&title++==0)StoryShot("ring");
     if(label=="wind"&&Num("npc_active")!=0&&Core.GetMemoryValue(7,Addr("npc_execution")+1)==219){
      title++;
      // DB page durations are in VBlanks, not debugger polling steps.
      // Wait for a stable nonempty publication, including the split
      // first page. The independent ROM decoder verifies all ten pages.
      if(title>200&&(title&7)==0&&introIndex<10){
       string sample=introIndex==0?Mem(43,0x1840,32)+Mem(43,0x19e0,32):Mem(43,0x1940,192);
       bool textPresent=(introIndex==0?sample:sample.Substring(64,256)).Any(x=>x!='0');
       if(textPresent&&sample==candidate&&sample!=shown){
        StoryShot("prologue-page-"+introIndex++);
        shown=sample;
       }
       candidate=sample;
      }
     }
     if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
      for(int j=0;j<3;j++)JourneyFrame();
      StoryShot(label+"-text-"+pages++);PageButton();
     }else if(F(19)==0&&Num("npc_active")==0&&Num("text_visible")==0)return;
     else JourneyFrame();
    }
    throw new Exception("Cave event "+label+" "+Status());
   }
   Action? recover=null;
   void Walk(byte id,string path){
    Assert(F(24)==id,"Map "+id);Note("map");
    foreach(char direction in path){
     // Optional navigation isolation after the first real encounter.
     // No teleport, injected outcome, input change or RNG cursor write.
     // Separate event-only diagnostic. The default Sasune itinerary
     // always retains ordinary encounters, including the sealed cavern.
     if((id is >=103 and <=106&&c.TryGetProperty("sealIsolation",out _))||
        (id is >=105 and <=120&&c.TryGetProperty("keyIsolation",out _))||
        (c.TryGetProperty("towerMirror",out var summit)&&summit.GetProperty("isolate").GetBoolean()&&
         (id is >=187 and <=196||summit.TryGetProperty("guardians",out _)&&id is 205 or 206 or 210 or 211 or 212))||
        (c.TryGetProperty("earthSeals",out var gateProbe)&&
         ((id is >=231 and <=240&&gateProbe.TryGetProperty("descent",out _)&&c.GetProperty("lowerIsolation").GetBoolean())||
          (id==156&&gateProbe.GetProperty("mode").GetString()=="both"&&c.GetProperty("mirrorIsolation").GetBoolean())))||
        (entries.Count>0&&c.TryGetProperty("divisionWalkOnly",out var isolate)&&isolate.GetBoolean()))
      Core.SetMemoryValue(7,Addr("field")+25,0);
     int steps=F(28)|(F(29)<<8);uint revision=Num("story_revision");
     int size=c.TryGetProperty("worldBoot",out _)?80:79;
     string before=Bytes("field",size);
     bool traceLava=fireJourney&&(id is >=107 and <=110)||hein&&((c.TryGetProperty("deep",out var trace)&&trace.GetBoolean())||
       (id is >=107 and <=110&&c.TryGetProperty("tozus",out var area)&&area.TryGetProperty("flame",out _)));
     string? partyBefore=traceLava?Bytes("ff3_game_state",512):null;
     byte speed=0;
     // Reproduce the required turn order with neutral pad input before the encounter.
     if(id==107&&steps==61&&c.TryGetProperty("jobStepWait",out var delay)){
      Keys("");for(int j=0;j<delay.GetInt32();j++)JourneyFrame();
     }
     Keys(direction.ToString());
     for(int t=0;;t++){
      // Wait for walking villagers to clear the aisle, keeping the direction held.
      // Returning from a long job menu can leave a roaming guard in the
      // castle aisle. Wait on the pad and let B17C move the actual NPC.
      // A patrol can get trapped between the north gate and the
      // leader. Step out of its way before trying the gate again.
      if(templeJourney&&id==52&&t==360&&direction=='U'&&F(0)==22&&F(1)==60&&F(5)==0&&F(19)==0){
       Keys("");for(int j=0;j<8;j++)JourneyFrame();Walk(id,"D");
       for(int j=0;j<72;j++)JourneyFrame();Walk(id,"U");
       steps=F(28)|(F(29)<<8);before=Bytes("field",size);Keys("U");
      }
      // A Viking can stand at (1,26) while the leader waits at
      // (2,26). Step away and let the patrol pass before retrying.
      if(templeJourney&&id==52&&t==360&&direction=='L'&&F(0)==59&&F(1)==19&&F(5)==0&&F(19)==0){
       Keys("");for(int j=0;j<8;j++)JourneyFrame();Walk(52,"R");
       for(int j=0;j<90;j++)JourneyFrame();Walk(52,"L");
       steps=F(28)|(F(29)<<8);before=Bytes("field",size);Keys("L");
      }
      // At the inn the leader can trap a villager at (4,19).
      // Back out along the approach and let the villager leave before
      // retrying the step. Both extra steps use the ordinary pad audit.
      if(amurJourney&&id==0&&direction=='U'&&F(0)==61&&F(1)==13&&F(5)==0&&F(19)==0&&t>0&&t%480==0){
       Keys("");JourneyFrame();Walk(0,"R");
       for(int n=0;n<120;n++)JourneyFrame();
       Walk(0,"L");steps=F(28)|(F(29)<<8);before=Bytes("field",size);Keys("U");
      }
      if(t>=(amurJourney&&id==0?3600:templeJourney&&(id is 52 or 160 or 161 or 163)?4800:southbound&&id is 185 or 44 or 46 or 47 or 50 or 51?3600:campaignResume&&id==25?1200:(id is 32 or 36 or 41 or 44)&&F(23)==3?3600:
         (id is 13 or 17 or 43 or 49 or 50 or 51 or 52 or 57 or 58 or 59 or 60 or 79 or 86 or 161)&&(southbound||c.TryGetProperty("tozus",out _))?1200:id==10&&c.TryGetProperty("canaan",out _)?500:
         campaignResume&&c.TryGetProperty("desch",out _)&&(id is 31 or 36 or 38 or 39 or 41)?1200:180))throw new Exception("Step "+direction+" "+Status()+" fields="+Bytes("field",80));JourneyFrame();
      if((opening||id is 85 or 86 or 125 or 128 or 129)&&F(19)==2&&Num("npc_active")!=0&&F(5)==0){
       AltarEvent("hint-"+id);
       if(id==85&&F(10)==0&&F(5)==0)Keys(direction.ToString());
       else Assert(F(10)==1||F(5)!=0,"E6ED pending movement");
       t=0;continue;
      }
      if(F(5)>speed)speed=(byte)F(5);
      if(F(5)!=0||F(10)!=0)Keys("");
      if((F(28)|(F(29)<<8))!=steps&&F(5)==0)break;
     }
     Keys("");
     var after=Bytes("field",size);
     commands.Add(new{before,after,speed,partyBefore,partyAfter=traceLava?Bytes("ff3_game_state",512):null});
     if(F(10)==32||Num("scene_phase")!=1){Battle(false,(!campaignResume&&c.TryGetProperty("sasune",out _)&&id is >=103 and <=106)||(id==92&&c.TryGetProperty("desch",out _))||southbound||c.TryGetProperty("tozus",out _));if(done)return;recover?.Invoke();}
     else if(F(10)!=0||Num("story_transition")!=0){
      for(int t=0;Num("story_revision")==revision;t++){if(t>=600)throw new Exception("Stair "+Status());JourneyFrame();}
     }
     JourneyFrame();JourneyFrame();
    }
   }
   if(c.TryGetProperty("worldBoot",out var worldBoot)){
    int pass=worldBoot.GetInt32();
    void Idle(int n=10){Keys("");for(int i=0;i<n;i++)JourneyFrame();}
    void Press(Audit.Buttons button){
     Audit.SetInputOverrides(0,button);
     for(int i=0;i<5;i++)JourneyFrame();
     Idle(18);
    }
    void MaybeRest(){
     if(!c.TryGetProperty("bossRest",out var rest)||!rest.GetBoolean())return;
     Assert(c.TryGetProperty("preparation",out _)&&Num("scene_phase")==1,"Boss rest outside field");
     bool revive=c.TryGetProperty("bossRaise",out var raise)&&raise.GetBoolean();
     Assert(!revive||krakenJourney&&F(23)==2&&F(24)==218&&((F(0)+7)&63)==6&&((F(1)+7)&63)==16,"Unexpected test revival");
     Core.BossRest(Addr("ff3_game_state")+256,revive);
     StoryShot("test-rest");
    }
    void Snapshot(string label){
     // The PNG is the last completed LCD frame. A vehicle or NPC may
     // publish its next OAM page before the debugger returns from Step.
     object? before=null;
     // Allow the guest to complete the trailing step before sampling idle OAM.
     bool miniShot=darkCampaign||timeJourney||circleJourney||nautilusJourney||garudaJourney||ariaJourney||shrinePlan=="saronia"||southbound||c.TryGetProperty("tozus",out _);
     bool bands=miniShot&&F(23)==3&&F(24)==86&&Core.GetMemoryValue(7,Addr("ff3_game_state")+40)<128;
     if(miniShot&&!bands)Idle(36);
     if(bands){
      // During composition the next clock can precede the page flip.
      // Record both parts of each published page and its actual clock
      // throughout the same 36+3 idle frames. No extra input or delay.
      var samples=new List<object>();
      string first="",second="";
      for(int tick=0;tick<39;tick++){
       Idle(1);
       first=Mem(7,(uint)F(46)<<8,160);
       second=Mem(7,F(46)==220?0xcf30u:0xcf00u,48);
       samples.Add(new{tick,first,second,clock=Num("world_oam_clock"),field=Bytes("field",80),
        ly=Core.GetMemoryValue(7,0xff44),dma=Core.GetMemoryValue(7,0xff46),physical=Mem(44,0,160),split=Mem(7,0xcf62,4)});
      }
      before=new{first,second,sewer=true,samples};
     }else if(miniShot||opening&&c.TryGetProperty("altar",out _)&&(F(24)==115||
        (c.TryGetProperty("ur",out _)&&((label.StartsWith("ur-")||label.StartsWith("kazus-")||c.TryGetProperty("sasune",out _)&&(campaignResume||Num("story_revision")>26))&&F(24)!=255||F(79)==5)))){
      // During idle the two spring objects still alternate their OAM order.
      // Capture submitted buffers and their clocks ahead of the LCD DMA.
      var pages=new List<object>();
      var published=new HashSet<string>();var visible=new List<string>();
      var settled=new HashSet<string>();
      int lastPose=-1;
      for(int t=0;;t++){
       if(t>=90)throw new Exception("Physical field OAM did not catch up "+label+" "+Status()+" pages="+string.Join(",",published.Select(x=>x[..32]))+" last="+string.Join(",",visible.TakeLast(6).Select(x=>x[..32])));
       Idle(1);
       // In flight the renderer can already be building the OTHER page
       // on every debugger stop. Record the last published page even then.
       // The audit checks the clock, the full OAM and the LCD independently.
       if((F(64)==0||F(79) is 4 or 5 or 6||darkCampaign&&F(79)==7)&&F(46) is 192 or 220){
        string oam=Mem(7,(uint)F(46)<<8,160);
        pages.Add(new{clock=Num("world_oam_clock"),oam,guest=addresses.ContainsKey("field_guest")?Bytes("field_guest",12):null,field=Bytes("field",80),part1=Bytes("object_part1",192),part2=Bytes("object_part2",192)});published.Add(oam);
       }
       // While rendering, the clock may already describe the next page.
       visible.Add(Mem(44,0,160));
       // On return from Odin, 9442 can already be updating the fish
       // coordinates for the next transfer. Wait for both the current
       // and preceding physical pages to match complete publications.
       if((label=="room-224-255"||label=="water")&&F(79)==6&&F(24)==255){
        if(F(64)==0&&F(46) is 192 or 220&&Core.GetMemoryValue(7,Addr("object_part2")+136)==Num("world_oam_clock"))
         settled.Add(Mem(7,(uint)F(46)<<8,160));
        // 9442 can advance the ambient clock before the next buffer
        // becomes active. Keep the adjacent observation. The host
        // reconstructs its 160 bytes and checks the completed LCD.
        int clock=(int)Num("world_oam_clock");
        if(F(23)==4&&F(64)!=0&&F(46) is 192 or 220&&lastPose==((clock-1)&255)&&F(73)==clock)
         settled.Add(Mem(7,(uint)F(46)<<8,160));
        lastPose=Core.GetMemoryValue(7,Addr("object_part2")+136)==clock?clock:-1;
        if(visible.Count<2||!settled.Contains(visible[^1])||!settled.Contains(visible[^2]))continue;
       }
       // The airship shadow blinks and Canaan's NPCs keep walking.
       // Require samples on both sides of the LCD boundary.
       if(t>=(miniShot?20:9)&&published.Contains(visible[^1])&&((!miniShot&&F(79) is not (5 or 6)&&F(24)!=31)||published.Contains(visible[^2])))break;
      }
      // The DDF0 sentinel is installed only by battle-party-video.
      // Field-only visits use the four guards set by exploration-viewer.
      if(c.TryGetProperty("tozus",out var chapterPlan)&&(chapterPlan.TryGetProperty("manorKeys",out _)||c.TryGetProperty("earthSeals",out _)||c.TryGetProperty("towerMirror",out _)))
       before=new{submitted=pages,visible=visible.TakeLast(3).ToArray(),
        guards=Mem(39,0x17f0,16)+Mem(39,0x1940,16)+Mem(39,0x1b60,16)+Mem(39,0x1ca0,16)};
      else before=new{submitted=pages,visible=visible.TakeLast(3).ToArray()};
     }else if(c.TryGetProperty("divisionRoute",out _)&&Num("story_world")==0){
      // The LCD may still show the previous DMA page on an NPC pose change.
      // Keep the two preceding physical pages without adding a single tick.
      object Page()=>new{oam=Mem(44,0,160),field=Bytes("field",80),part1=Bytes("object_part1",192),part2=Bytes("object_part2",192)};
      Idle(8);var first=Page();Idle(1);before=new{pages=new[]{first,Page()}};Idle(1);
     }else if((F(79)>=4&&Num("story_world")==1)||F(24)==219||(hein&&F(24)==149)){
      Idle(9);before=new{oam=Mem(44,0,160),oamClock=Num("world_oam_clock")};Idle(1);
     }else Idle();
     Assert(F(5)==0&&Num("story_transition")==0&&Num("text_transfer_busy")==0,"Stable "+label);
     StoryShot(label,before);Console.WriteLine(label+" "+Status()+" menu="+Num("world_save"));
    }
    void MenuKey(char key){
     Press(key switch{
      'S'=>new Audit.Buttons{Start=1},'A'=>new Audit.Buttons{A=1},'B'=>new Audit.Buttons{B=1},
      'D'=>new Audit.Buttons{Down=1},'U'=>new Audit.Buttons{Up=1},'L'=>new Audit.Buttons{Left=1},
      'R'=>new Audit.Buttons{Right=1},_=>throw new ArgumentException("Menu input")
     });
     for(int i=0;Num("text_transfer_busy")!=0;i++){if(i>=240)throw new Exception("Window transfer "+Status());Idle(1);}
     Idle(3);
    }
    void Enterprise(byte mode){
     MenuKey('A');
     // D77D/D789 share field.render_busy with D73E. During a
     // lift the new vehicle becomes visible before the last tick.
     Until(()=>F(79)==mode&&F(64)==0,"Enterprise change "+Status(),540);
    }
    void Menu(uint target){
     MenuKey('S');MenuKey('U');
     Assert(Num("field_menu_phase")==1&&Num("field_menu_choice")==5+target,"A597 save exclusion "+Status());
     MenuKey(target==0?'B':'A');
     if(target!=0)Until(()=>Num("world_save")!=0,"Wait for save window",120);
     Assert(Num("world_save")==target&&Num("text_visible")==Math.Min(target,1u),"Save availability "+Status());
    }
    Idle(24);
    if(c.TryGetProperty("towerMirror",out var mirrorPlan)){
     Snapshot("start");
     if(mirrorPlan.TryGetProperty("finale",out var finale)){
      FinalSequence(mirrorPlan,finale,false);return;
     }
     Walk(255,"U");Snapshot("entered");
     Summit(mirrorPlan,false);return;
    }
    bool climbing=false,topOff=false;
    void FinalSequence(JsonElement mirrorPlan,JsonElement finale,bool campaign){
      // FC at AF73 leaves the PC on AF75 for the whole delay. Count
      // actual map publications and acknowledge only complete windows.
      void Homecoming(){
       int rooms=0,lines=0,finalLoop=-1;
       uint revision=Num("story_revision");
       string Guards()=>Mem(39,0x17f0,16)+Mem(39,0x1940,16)+Mem(39,0x1b60,16)+Mem(39,0x1ca0,16);
       uint Roll(uint i)=>Core.GetMemoryValue(39,0x17e0+i);
       var seen=new HashSet<string>();
       string progress=Text("output")+".progress";
       void Save(string label,object info){
        File.AppendAllText(progress,$"{label} frame={frames} pc={Num("npc_pc",2):x} map={F(23)}/{F(24)} rev={Num("story_revision")} song={Num("native_external_serial",2)}\n");
        StoryShot(label,info);
       }
       Save("ending",new{guards=Guards()});
       for(int start=frames;frames-start<125000;){
        Assert(Num("scene_phase")==1&&(Num("story_transition")!=0||Num("npc_event")==101&&Num("npc_active")!=0),"Homecoming owner "+Status());
        if(Num("story_transition")==0&&Num("story_revision")!=revision){
         Assert(Num("story_revision")==((revision+1)&255),"One transition "+Status());
         revision=Num("story_revision");
         Save("homecome-"+rooms++,new{hidden=Num("cabin_hidden"),guards=Guards()});
        }
        if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
         Idle(3);
         Save("home-text-"+lines++,new{hidden=Num("cabin_hidden"),guards=Guards(),
          shadow=Mem(7,(uint)F(46)<<8,160),split=Mem(7,0xcf00,102)});
         PageButton();continue;
        }
        uint cursor=Num("npc_pc",2);
        if(Num("story_world")!=0&&Num("story_transition")==0&&
           cursor is 0x2f8c or 0x303d or 0x307a or 0x30d3 or 0x30fa&&
           (Core.GetMemoryValue(7,Addr("npc_execution")+4)&128)!=0&&seen.Add("flight-"+cursor)){
         // Observe the active airship and its shadow during FC, after
         // the final tile has been submitted and before the next FB.
         var sample=new List<object>();
         var visible=new List<string>();
         for(int j=0;j<14;j++){
          JourneyFrame();
          Assert((Num("npc_pc",2)==cursor||Num("npc_pc",2)==cursor+2)&&Num("story_transition")==0,"Unbroken airship dwell "+Status());
          if(F(46) is 192 or 220)sample.Add(new{clock=Num("world_oam_clock"),
           oam=Mem(7,(uint)F(46)<<8,160),guest=Bytes("field_guest",12),
           field=Bytes("field",80),part1=Bytes("object_part1",192),part2=Bytes("object_part2",192)});
          visible.Add(Mem(44,0,160));
         }
         Save($"flight-{cursor:x}",new{submitted=sample,visible=visible.TakeLast(3).ToArray(),guards=Guards()});
        }
        if(Num("npc_pc",2)==0x316b&&Roll(0)==221){
         uint stage=Roll(1),step=Roll(2)+256*Roll(3),page=Roll(4),subframe=Roll(5)+256*Roll(6);
         void Capture(string label){
          if(seen.Add(label))Save(label,new{stage,step,page,subframe,guards=Guards(),l=Mem(7,0xff40,24)});
         }
         if(stage==1&&step>=1900)Capture("roll-intro");
         if(stage==1&&step>=2900)Capture("roll-pulse");
         // Sample after the 60 walking frames, 65 swing frames,
         // full text upload and 112-step fade of party members.
         if(stage==2&&subframe>=(page>=31?280:page is >=1 and <=8?170:130))Capture("roll-page-"+page);
         if(stage==3&&step>=190)Capture("roll-end");
         if(stage==4&&step>=100){
          if(finalLoop<0)finalLoop=frames;
          if(frames-finalLoop==60){
           Capture("roll-stars");Audit.SetInputOverrides(0,new Audit.Buttons{A=1,B=1,Start=1,Select=1});
          }
          if(frames-finalLoop==75)Keys("");
          if(frames-finalLoop>=240&&Core.GetMemoryValue(7,0xff55)==255){Capture("credits");done=true;return;}
         }
        }
        if(frames%240==0)File.AppendAllText(progress,$"frame={frames} pc={Num("npc_pc",2):x} stage={Roll(1)} step={Roll(2)+256*Roll(3)} map={F(23)}/{F(24)} phase={F(19)} tr={Num("story_transition")}\n");
        JourneyFrame();
       }
       throw new Exception("Homecoming timeout "+Status());
      }
      if(!campaign){
       // This is a section probe, not a dungeon save feature. Load
       // the carried party through AE97, then ask the normal map
       // loader for the hub. From there use only controller input.
       Put("story_destination",205);Put("story_transition",128);
       Until(()=>Num("story_transition")==0&&F(24)==205,"Restore hub");
      }
      Snapshot("hub");
      Walk(205,finale.GetProperty("hub").GetString()!);Snapshot("bridge");
      Walk(216,finale.GetProperty("bridge").GetString()!);Snapshot("final-room");
      // Top up only damaged members with a learned fifth-tier spell,
      // conserving the last high-level charges. No field resource is
      // consumed by the sealed route or an already healthy party.
      byte Party(int at)=>Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)at);
      bool freed=(Party(39)&120)==120;
      if(campaign){topOff=true;recover!();topOff=false;}
      else if(freed)for(int who=0;who<4;who++){
       int at=256+64*who;
       if((Party(at+2)&192)!=0||Party(at+12)+256*Party(at+13)>=Party(at+14)+256*Party(at+15))continue;
       int mage=Enumerable.Range(0,4).FirstOrDefault(i=>(Party(258+64*i)&240)==0&&Party(312+64*i)>0&&(Party(523+64*i)&8)!=0,-1);
       if(mage<0)continue;
       int column=System.Numerics.BitOperations.PopCount((uint)(Party(523+64*mage)&7));
       foreach(char key in "SDA"+new string('D',mage)+"AADDDD"+new string('R',column)+"A")MenuKey(key);
       Assert(Num("field_menu_phase")==11,"Fifth-tier field cure target "+Status());
       foreach(char key in new string('R',who)+"ABB")MenuKey(key);
       Assert(Num("field_menu_phase")==0,"Return from field cure "+Status());
      }
      string approach=finale.GetProperty("approach").GetString()!;
      Walk(217,approach[..^1]);Snapshot("before-cloud");
      if(mirrorPlan.TryGetProperty("pause",out var pause))Idle(pause.GetInt32());
      MenuKey(approach[^1]);
      int lines=0,elapsed=0;bool fought=false,reunion=false;
      for(int t=0;;t++){
       Assert(t<16000,"Final event "+Status()+" pc="+Num("npc_pc",2));
       if(Num("scene_phase")==1&&Num("scene_request")==4){JourneyFrame();continue;}
       if(Num("scene_phase")!=1){
        uint id=Num("scene_formation",2);
        Assert(!fought&&Num("scene_event_id")==(freed?101:102)&&id==(freed?376:400),"Final F7 "+Status());
        StoryShot("call-"+id,new{resume=Num("scene_event_resume",2),index=Num("scene_event_index"),world=Num("scene_event_world")});
        Battle(false,finalCall:true);fought=true;
        if(done)return;
        Assert(freed&&Num("scene_result")==64&&Num("npc_active")!=0,"Final victory "+Status());
        StoryShot("after-cloud");
        continue;
       }
       if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
        Idle(3);StoryShot("final-text-"+lines++,new{hidden=Num("cabin_hidden")});PageButton();
       }else{
        JourneyFrame();
        if(!fought&&Num("npc_event")==101&&Core.GetMemoryValue(7,Addr("npc_execution")+1)==239){
         uint clock=Num("world_oam_clock");
         if(clock>=1&&clock<=112){
          if(clock>=2&&clock<=100&&F(64)!=0){if(campaign)finalTiles??=Mem(43,0x2100,2816);else warpTiles??=Mem(43,0x2100,2816);}
          (campaign?finalPages:warpPages).Add(new{clock,frames,oam=Mem(44,0,160)});
         }
        }
        if(fought){
         elapsed++;
         if(elapsed is 120 or 320 or 440 or 600 or 900 or 1400 or 2000 or 2600 or 3200 or 3800 or 4400 or 5000 or 5600)
          StoryShot("ending-"+elapsed,new{hidden=Num("cabin_hidden"),v=Mem(43,0,16384),l=Mem(7,0xff40,24),o=Mem(44,0,160)});
         if(!reunion&&F(24)==254&&Num("story_transition")==0){
          reunion=true;StoryShot("reunion");
         }
         if(reunion&&Num("npc_event")==101&&Num("npc_pc",2)==0x2f75){
          Homecoming();return;
         }
        }
       }
      }
     }
    void Summit(JsonElement mirrorPlan,bool campaign,Action? prepare=null){
     foreach(var leg in mirrorPlan.GetProperty("ascent").EnumerateArray()){
      byte id=leg.GetProperty("map").GetByte();
      Walk(id,leg.GetProperty("path").GetString()!);Snapshot("above-"+id);
     }
     if(campaign){topOff=true;recover!();prepare?.Invoke();Snapshot("summit-ready");}
     Walk(203,mirrorPlan.GetProperty("approach").GetString()!);
     Snapshot("front");
     int prior=203,changes=0,summitPages=0;
     Keys("U");
     for(int t=0;t<18000;t++){
      JourneyFrame();
      if(t==5)Keys("");
      if(F(24)!=prior){
       prior=F(24);changes++;Note("summit-room-"+prior);
      }
      if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
       Assert(Num("npc_event")==95&&Num("npc_active")!=0,"Mirror owner");
       Idle(3);StoryShot("summit-text-"+summitPages++,new{hidden=Num("cabin_hidden")});PageButton();
      }
      if(F(24)==204&&Num("npc_active")==0&&Num("story_transition")==0&&F(19)==0){
       Assert(changes==11&&Num("cabin_hidden")==0,"Five visits, five returns and arrival");
       Snapshot("end");Idle(25);
       if(mirrorPlan.TryGetProperty("xande",out var finalPlan)){
        Walk(204,finalPlan.GetProperty("approach").GetString()!);
        Snapshot("audience");
        MenuKey('A');
        int count=0,lines=0;
        bool throughGate=campaign&&finalPlan.TryGetProperty("exit",out _);
        for(int i=0;;i++){
         Assert(i<20000,"Xande script "+Status());
         // F7 clears npc_active before the final tile publication.
         // Wait for the scene exchange instead of treating that frame as FF.
         if(Num("scene_phase")==1&&Num("scene_request")==4){JourneyFrame();continue;}
         if(Num("scene_phase")!=1){
          uint id=Num("scene_formation",2);
          Assert(Num("scene_event_id")==172&&count<2&&id==(count==0?371:377),"Xande F7 "+Status());
          StoryShot("call-"+id,new{resume=Num("scene_event_resume",2),index=Num("scene_event_index"),world=Num("scene_event_world")});
          Battle(false);count++;
          Assert(Num("scene_result")== (id==371?64:0)&&Num("npc_active")!=0,"F7 continuation "+Status());
          if(campaign&&id==377){
           StoryShot("cloud-return",new{owner=Num("npc_event"),active=Num("npc_active"),result=Num("scene_result")});
          }
          if(campaign&&id==371){
           StoryShot("xande-return",new{owner=Num("npc_event"),active=Num("npc_active")});
           // The return queues a new song on the same frame. Let the
           // consumer reach it while D219 opens the next F1.
           Keys("");
           for(int wait=0;;wait++){
            Assert(wait<1200&&Num("scene_phase")==1&&Num("npc_active")!=0&&Num("npc_event")==172,"After Xande "+Status());
            if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0)break;
            JourneyFrame();
           }
           Idle(60);StoryShot("xande-dialogue",new{hidden=Num("cabin_hidden")});
           if(!throughGate){done=true;return;}
           PageButton();
          }
          continue;
         }
         if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
          Assert(Num("npc_event")==172&&Num("npc_active")!=0,"Summit script owner");
          Idle(3);StoryShot((throughGate&&count>0?"cloud-text-":"audience-text-")+lines++,new{hidden=Num("cabin_hidden")});PageButton();
         }else if(Num("npc_active")==0&&F(19)==0&&Num("story_transition")==0&&Num("text_visible")==0){
          Assert(count==2,"Both summit battles");break;
         }else JourneyFrame();
        }
        Snapshot("revived");
        Walk(204,finalPlan.GetProperty("exit").GetString()!);
        Snapshot("portal");
        int room=204;
        Keys("U");
        for(int i=0;;i++){
         Assert(i<6000,"Dark World entrance "+Status());
         JourneyFrame();if(i==5)Keys("");
         if(F(24)!=room){room=F(24);Note("portal-room-"+room);}
         if(room==73&&Num("npc_event")==96&&Core.GetMemoryValue(7,Addr("npc_execution")+1)==239){
          uint clock=Num("world_oam_clock");
          if(clock>=1&&clock<=112){
           warpTiles??=Mem(43,0x2400,1792);
           warpPages.Add(new{clock,frames,oam=Mem(44,0,160)});
          }
         }
         if(room==205&&Num("npc_active")==0&&Num("story_transition")==0&&F(19)==0)break;
        }
        Snapshot("dark-world");
        MenuKey('S');Assert(Num("field_menu_phase")==1,"Control after 96 "+Status());
        MenuKey('B');Assert(Num("field_menu_phase")==0,"Exit field menu");
        Snapshot("dark-return");
        if(throughGate){
         Idle(90);Snapshot("dark-idle");
         if(!mirrorPlan.TryGetProperty("guardians",out _)&&!mirrorPlan.TryGetProperty("sealed",out _)){done=true;return;}
         topOff=false;
        }
        if(mirrorPlan.TryGetProperty("guardians",out var guardians)){
         // Walk up to E6BE, then let D219 own both C3 steps. Stop the
         // pad until the program returns from F7, or until the actor
         // finishes its release script. F0 on a second contact must
         // not enter either of these paths again.
         void CrystalEvent(string label,int script,int battle=0){
          bool started=false,fought=false;
          int lines=0;
          for(int j=0;;j++){
           Assert(j<5000,"Crystal event "+script+" "+Status());
           if(Num("scene_phase")==1&&Num("scene_request")==4){JourneyFrame();continue;}
           if(Num("scene_phase")!=1){
            Assert(started&&!fought&&battle!=0&&Num("scene_event_id")==script&&Num("scene_formation",2)==battle,"Guardian F7 "+Status());
            StoryShot("call-"+battle,new{resume=Num("scene_event_resume",2),index=Num("scene_event_index"),world=Num("scene_event_world")});
            Battle(false,crystalCall:true);fought=true;
            Assert(Num("scene_result")==64&&Num("npc_active")!=0,"Guardian continuation "+Status());
            continue;
           }
           if(Num("npc_active")!=0){
            Assert(Num("npc_event")==script,"Crystal script owner "+Status());
            started=true;
           }
           if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
            Idle(3);StoryShot(label+"-text-"+lines++,new{hidden=Num("cabin_hidden")});PageButton();
           }else if(started&&Num("npc_active")==0&&F(19)==0&&Num("text_visible")==0&&Num("story_transition")==0){
            Assert(fought==(battle!=0)&&lines>0,"Crystal sequence "+label);return;
           }else JourneyFrame();
          }
         }
         // Use the learned field book after each return, including MP
         // costs. No healing between actions or editing battle records.
         void RestoreParty(){
          byte Party(int index)=>Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)index);
          for(int who=0;who<4;who++){
           int at=256+64*who;
           int Hp()=>Party(at+12)+256*Party(at+13);
           // 99EB ignores petrified targets for HP spells. Restore life
           // and remove stone before asking the book for a single cure.
           foreach(int spell in new[]{0xcc,0xe1,0xd3,0xd2}){
            int mask=spell switch{0xcc or 0xe1=>128,0xd3=>64,_=>0};
            if(mask!=0?(Party(at+2)&mask)==0:(Party(at+2)&192)!=0||Hp()==Party(at+14)+256*Party(at+15))continue;
            int level=7-(spell-200)/7,bit=1<<((spell-200)%7);
            int mage=Enumerable.Range(0,4).FirstOrDefault(n=>(Party(258+64*n)&240)==0&&
             Party(304+level*2+64*n)>0&&(Party(519+level+64*n)&bit)!=0,-1);
            if(mage<0)continue;
            int column=System.Numerics.BitOperations.PopCount((uint)(Party(519+level+64*mage)&(bit-1)));
            int mp=304+level*2+64*mage,charges=Party(mp),before=Hp();
            foreach(char key in "SDA"+new string('D',mage)+"AA"+new string('D',level)+new string('R',column)+"A")MenuKey(key);
            Assert(Num("field_menu_phase")==11,"Healing target "+Status());
            foreach(char key in new string('R',who)+"ABB")MenuKey(key);
            Assert(Num("field_menu_phase")==0&&Party(mp)+1==charges&&
             (mask!=0?(Party(at+2)&mask)==0:Hp()>before),"Healing "+who+" "+spell+" "+Status());
           }
          }
         }
         foreach(var branch in guardians.EnumerateArray()){
          int n=branch.GetProperty("index").GetInt32();
          byte arm=branch.GetProperty("map").GetByte(),roomId=(byte)(220+n);
          string hub=branch.GetProperty("hub").GetString()!,corridor=branch.GetProperty("path").GetString()!;
          Walk(205,hub);Snapshot("arm-"+n);
          Walk(arm,corridor);Snapshot("crystal-"+n);
          Walk(roomId,"UUUU");
          if(campaign){topOff=true;recover!();topOff=false;}
          Snapshot("approach-"+n);
          MenuKey('U');CrystalEvent("guardian-"+n,97+n,372+n);Snapshot("won-"+n);
          Walk(roomId,"UUUU");Snapshot("sealed-"+n);
          MenuKey('A');CrystalEvent("warrior-"+n,199+n);Snapshot("free-"+n);
          Walk(roomId,"DDDDDDDDDD");Snapshot("left-"+n);
          // Re-enter from the parent stair. Reread both the floor
          // switch and the NPC script after a fresh 918A/B2FD load.
          Walk(arm,"DU");Snapshot("reenter-"+n);
          Walk(roomId,"UUUUUUUUUU");MenuKey('A');CrystalEvent("again-"+n,1);Snapshot("again-"+n);
          Walk(roomId,"DDDDDDDDDD");
          if(campaign)recover!();else RestoreParty();
          Snapshot("ready-"+n);
          Walk(arm,ReverseRoute(corridor));Snapshot("back-"+n);
          Walk(205,ReverseRoute(hub));Snapshot("hub-"+n);
         }
         MenuKey('S');Assert(Num("field_menu_phase")==1,"Control after crystals");
         MenuKey('B');Snapshot("all-free");
         if(campaign){Idle(90);Snapshot("warriors-idle");}
        }
        if(campaign&&mirrorPlan.TryGetProperty("credits",out var route)){FinalSequence(mirrorPlan,route,true);return;}
        if(campaign&&mirrorPlan.TryGetProperty("sealed",out var finale)){
         Snapshot("hub");
         Walk(205,finale.GetProperty("hub").GetString()!);Snapshot("bridge");
         Walk(216,finale.GetProperty("bridge").GetString()!);Snapshot("final-room");
         string path=finale.GetProperty("approach").GetString()!;
         Walk(217,path[..^1]);Snapshot("before-cloud");
         MenuKey(path[^1]);
         int pages=0;
         for(int wait=0;;wait++){
          Assert(wait<16000,"Sealed Cloud "+Status());
          if(Num("scene_phase")!=1){
           Assert(Num("scene_event_id")==102&&Num("scene_formation",2)==400,"Unweakened Cloud F7 "+Status());
           StoryShot("call-400",new{resume=Num("scene_event_resume",2),index=Num("scene_event_index"),world=Num("scene_event_world")});
           Battle(false);
           Assert(done&&Num("scene_phase")==5,"Sealed Cloud game over");return;
          }
          if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
           Idle(3);StoryShot("final-text-"+pages++,new{hidden=Num("cabin_hidden")});PageButton();
          }else JourneyFrame();
         }
        }
       }
       done=true;return;
      }
     }
     throw new Exception("Summit event timeout "+Status());
    }
    if(c.TryGetProperty("earthSeals",out var probe)){EarthSeals(probe);return;}
    bool tendingWeapons=false;
    void EarthSeals(JsonElement seals){
     string sealMode=seals.GetProperty("mode").GetString()!;
     uint ReadState(int i)=>Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)i);
     void Input(string keys){foreach(char key in keys)MenuKey(key);}
     int Find(int item)=>Enumerable.Range(0,32).FirstOrDefault(i=>ReadState(192+i)==item&&ReadState(224+i)>0,-1);
     string Pick(int id){
      int index=Find(id);Assert(index>=0,"Missing item "+id);
      return new string('D',index/2)+(index%2==0?"":"R");
     }
     void JobList(int count,string label){
      int who=Enumerable.Range(0,4).First(i=>(ReadState(258+i*64)&192)==0);
      Input((F(24)==255?"SUUA":"SUA")+new string('D',who)+"AL");
      Assert(Num("field_menu_phase")==3&&Num("field_menu_pick")==count-1,"F38A "+label+" "+Num("field_menu_phase")+" "+Num("field_menu_pick"));
      StoryShot(label,new{last=Num("field_menu_pick"),actor=who});
      Input("R");Assert(Num("field_menu_pick")==0,"Job wrap");
      Input("BB");Assert(Num("field_menu_phase")==0,"Exit job list");
     }
     void BattleEvent(string name,uint formation,uint script){
      int page=0;
      for(int i=0;Num("scene_phase")==1;i++){
       Assert(i<1600,"Event "+script+" "+Status());
       if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
        Idle(3);StoryShot(name+"-text-"+page++);PageButton();
       }else JourneyFrame();
      }
      Assert(Num("scene_formation",2)==formation&&Num("scene_event_id")==script,"Event battle "+Status());
      StoryShot("dispatch-"+formation,new{resume=Num("scene_event_resume",2),script,world=Num("scene_event_world")});
      Battle(false);AltarEvent(name+"-end");Snapshot(name+"-return");
     }
     Snapshot("start");
     if(sealMode=="springs"){
      Walk(255,"UR");Snapshot("manor");
      Walk(57,"DDR"+new string('D',12)+"RRRUUU");Snapshot("hall");
      Walk(58,"UUUULLLLLLU"+"D"+new string('R',12)+"ULLLLLLUUUUUUU");Snapshot("library");
      Walk(59,"UULLU");Input("LA");AltarEvent("revive");
      Walk(59,"D");Input("LA");AltarEvent("heal");Snapshot("rested");
      Idle(25);done=true;return;
     }
     if(sealMode is "earth" or "cross"){
      JobList(17,"water-jobs");Snapshot("prepared");
      Walk(255,"U");Snapshot("labyrinth");
      Walk(181,"UUUUU");Snapshot("earth");
      Keys("U");Until(()=>Num("npc_event")==92&&Num("text_visible")==1,"Earth trigger",450);Keys("");
      BattleEvent("titan",364,92);
      Walk(219,"UUUUU");Snapshot("altar");
      MenuKey('A');AltarEvent("crystal");Snapshot("unlocked");
      JobList(20,"earth-jobs");MenuKey('A');AltarEvent("revisit");Snapshot("restored");
      Walk(219,"DDDDDDDDD");Snapshot("exit");
      if(sealMode=="cross"){
       Walk(181,"DDDDD");
       foreach(var step in seals.GetProperty("crossing").EnumerateArray()){
        byte floor=step.GetProperty("map").GetByte();
        Walk(floor,step.GetProperty("path").GetString()!);Snapshot("cross-"+floor);
       }
       CampaignSave();
      }else{Walk(181,"DDDDDD");Snapshot("shore");}
      Idle(25);done=true;return;
     }
     void Gate(bool tower,bool reject){
      string name=tower?"tower":"eureka";int key=tower?163:157;
      MenuKey('U');Snapshot(name+"-locked");
      MenuKey('A');AltarEvent(name+"-hint");
      var before=Bytes("ff3_game_state",1024);
      Input("BB");Assert(Num("field_menu_phase")==0&&Bytes("ff3_game_state",1024)==before,"Cancel at seal");
      if(Find(tower?157:163)>=0){
       Input("B"+Pick(tower?157:163)+"A");
       Assert(Num("field_menu_phase")==0&&Bytes("ff3_game_state",1024)==before,"Wrong key");
      }
      Input("B"+Pick(key));
      Assert(Num("field_menu_phase")==6&&Num("field_menu_pick")==Find(key),"Seal key selected");
      StoryShot(name+"-offer",new{key,pick=Num("field_menu_pick")});MenuKey('A');
      AltarEvent(name+"-use");Snapshot(name+"-result");
      if(reject){MenuKey('U');Snapshot("denied");}
     }
     void Mirror(int destination){
      int next=0,prior=F(24);Keys("U");
      for(int i=0;i<12000;i++){
       JourneyFrame();
       if(F(24)!=prior){prior=F(24);Assert(prior==(next++==0?73:destination),"Mirror map "+prior);}
       if(Num("text_visible")!=0)Audit.SetInputOverrides(0,new Audit.Buttons{A=(byte)(i%24<4?1:0)});
       else if(i>5)Keys("");
       if(F(24)==destination&&F(19)==0&&Num("npc_active")==0&&Num("story_transition")==0){
        Assert(next==2,"Mirror crossing");Idle(20);return;
       }
      }
      throw new Exception("Mirror did not complete "+Status());
     }
     if(sealMode=="tower"&&!c.TryGetProperty("skipTowerJobs",out _)){JobList(17,"water-jobs");Snapshot("prepared");}
     Walk(255,"U");Snapshot("tower");
     if(sealMode=="last"){
      Walk(187,seals.GetProperty("tower").GetString()!);Gate(true,false);
      Walk(187,"U");Snapshot("up");Walk(188,"UD");Snapshot("downstairs");
      Walk(187,seals.GetProperty("back").GetString()!);Snapshot("barrier");
     }
     if(sealMode!="tower"){
      if(sealMode!="last"){Walk(187,"UUUUUUUUUU");Snapshot("barrier");}
      Walk(74,"UUUUU");Gate(false,sealMode=="denied");
      if(sealMode=="denied"){Idle(20);done=true;return;}
      Walk(74,"UUU");Mirror(231);Snapshot("eureka-in");
      if(seals.TryGetProperty("descent",out var descent)){
       foreach(var step in descent.EnumerateArray()){
        var map=step.GetProperty("map").GetByte();
        Walk(map,step.GetProperty("path").GetString()!);Snapshot("down-"+map);
       }
       void Facilities(){
        Assert(F(24)==241,"Eureka shops "+Status());
        void Facility(string label,char facing){
         MenuKey(facing);Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
         Until(()=>F(19)!=0,label+" talk "+Status(),200);
         AltarEvent(label);Snapshot(label);
        }
        void Vendor(string label,char facing,uint type,bool purchase=false){
         MenuKey(facing);Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
         Until(()=>Num("field_menu_phase")==14,label+" reception "+Status(),220);
         Keys("");Until(()=>Num("text_transfer_busy")==0,label+" transfer",400);Idle(16);
         Assert(Num("shop_type")==type,label+" type");StoryShot(label+"-desk");
         Input("AA");
         Assert(Num("field_menu_phase")==16,label+" stock");
         StoryShot(label+"-list",new{count=Num("shop_count"),type=Num("shop_type")});
         if(purchase){Input("A");StoryShot(label+"-purchase");}
         Input("BBB");
        }
        Walk(241,"UUUUUUULLLLLL");Facility("eureka-revive",'L');
        Walk(241,new string('R',12));Facility("eureka-heal",'R');
        Walk(241,"LLLLLLUUUUUUL");Vendor("eureka-magic",'U',10,true);
        Walk(241,"RR");
        // Step 21 changes only the occupant of (10,5), before B2FD.
        if((ReadState(191)&4)!=0)Vendor("eureka-summons",'U',10);
        else Facility("eureka-tip",'U');
        Walk(241,"LUUUU");Facility("eureka-switch",'U');
        Walk(241,"DDRRRD"+new string('R',18));Vendor("eureka-hidden",'R',9);
        Snapshot("eureka-done");
       }
       if(sealMode=="facilities")Facilities();
       else{
        uint guardianId=368,guardianScript=107;
        if(seals.TryGetProperty("challenge",out var challenge)){
         guardianId=challenge.GetProperty("formation").GetUInt32();
         guardianScript=challenge.GetProperty("script").GetUInt32();
         Assert(F(24)==challenge.GetProperty("map").GetByte(),"Wrong guardian room");
        }else Assert(F(24)==240&&F(0)==2&&F(1)==0,"Eureka altar "+Status());
        if(seals.TryGetProperty("inspectJobs",out _))JobList(20,"altar-jobs");
        MenuKey('U');Snapshot("pedestal");
        MenuKey('A');BattleEvent("guardian",guardianId,guardianScript);
        if(guardianId==368)JobList(22,"final-jobs");
        MenuKey('A');Idle(40);Snapshot("recheck");
        if(seals.TryGetProperty("tour",out var tour)){
         Assert(recover!=null&&guardianId==368,"Expected campaign recovery after Scylla");
         tendingWeapons=true;recover!();Snapshot("altar-care");
         foreach(var leg in tour.EnumerateArray()){
          var room=leg.GetProperty("map").GetByte();
          Walk(room,leg.GetProperty("path").GetString()!);
          if(leg.TryGetProperty("challenge",out var h)){
           var id=h.GetProperty("formation").GetUInt32();
           string name="guardian-"+id;
           MenuKey('U');Snapshot(name+"-before");
           MenuKey('A');BattleEvent(name,id,h.GetProperty("script").GetUInt32());
           MenuKey('A');Idle(40);Snapshot(name+"-recheck");
           recover!();Snapshot(name+"-ready");
          }else if(leg.TryGetProperty("facilities",out _)){
           Snapshot("shop-arrival");Facilities();
          }else Snapshot("climb-"+room);
         }
         Mirror(75);Snapshot("eureka-back");
         Walk(75,"DDDDDDDDDD");Snapshot("tower-back");
         MenuKey('S');Assert(Num("field_menu_phase")==1,"Control after mirror");
         MenuKey('B');Snapshot("tower-ready");
         if(seals.TryGetProperty("summit",out var climbPlan)){
          void GearKeys(string keys){foreach(char key in keys){MenuKey(key);Idle(9);}}
          void PrepareSummit(){
           if(!climbPlan.TryGetProperty("ninjas",out var ninjas))return;
           int i=0;
           foreach(var arms in ninjas.EnumerateArray()){
            string who=new string('D',i);
            GearKeys("SDDA"+who+"ADDAABDDDA"+who+"AURAAB");
            Assert(ReadState(256+64*i)==21,"Summit job "+i+" "+Status());
            foreach(var pair in arms.EnumerateArray()){
             int slot=pair[0].GetInt32(),id=pair[1].GetInt32();
             string move=slot switch{3=>"",5=>"D",0=>"R",1=>"RD",2=>"RDD",_=>throw new Exception("Gear slot")};
             GearKeys("SDDA"+who+"A"+move+"A"+Pick(id)+"ABB");
             Assert(Num("field_menu_phase")==0&&ReadState(512+64*i+slot)==id,"Summit gear "+i+"/"+id+" "+Status());
            }
            Snapshot("summit-job-"+i++);
           }
          }
          if(climbPlan.TryGetProperty("weapons",out var weapons)){
           foreach(var swap in weapons.EnumerateArray()){
            int actor=swap[0].GetInt32(),slot=swap[1].GetInt32(),id=swap[2].GetInt32();
            // 9D9B removes the current sword first. Acknowledge 6E
            // before opening the bag and locating the new weapon.
            GearKeys("SDDA"+new string('D',actor)+(slot==5?"ADA":"AA"));
            Assert(ReadState(512+actor*64+slot)==0&&Num("field_menu_message")==0x6e,"Remove sword "+id);
            GearKeys("AA"+Pick(id)+"ABB");
            Assert(Num("field_menu_phase")==0&&ReadState(512+actor*64+slot)==id,"Equip "+id+" "+Status());
            Snapshot("summit-weapon-"+id);
           }
          }
          climbing=true;Summit(climbPlan,true,PrepareSummit);return;
         }
        }
       }
       Idle(25);done=true;return;
      }
      Mirror(75);Snapshot("eureka-back");
      Walk(75,"DDDDDDDDDD");Snapshot("return");
     }
     Walk(F(24),seals.GetProperty("tower").GetString()!);Gate(true,false);
     Walk(F(24),"U");Snapshot("up");
     Idle(25);done=true;return;
    }
    void CampaignSave(string prefix=""){
     Snapshot(prefix+"save-before");Menu(1);MenuKey('A');
     Assert(Num("world_save")==2,"Campaign slot write "+Status());Snapshot(prefix+"saved");
     MenuKey('B');Assert(Num("world_save")==0,"Campaign save closed");
     Snapshot(prefix+"save-closed");
    }
    if(c.TryGetProperty("tozus",out var southRoute)){SouthRoad(southRoute);return;}
    void SouthRoad(JsonElement miniRoute){
     // Continue from the live party or a local checkpoint. Only buttons from here, including each
     // movement that advances BC68 and every attempt to flee.
     void Tap(string keys){foreach(char ch in keys){MenuKey(ch);Idle(9);}}
     void Spring(string label,char direction){
      MenuKey(direction);
      Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
      Until(()=>F(19)!=0,label,120);
      AltarEvent(label);Snapshot(label+"-done");
     }
     int mage=miniRoute.GetProperty("mage").GetInt32();
     uint PartyByte(int off)=>Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)off);
     void ChooseMini(int member){
      // A2B4 packs the three known spells from each level in ID order.
      uint known=PartyByte(520+64*member);
      Assert((known&32)!=0,"Mini must be learned");
      int col=Enumerable.Range(0,5).Count(b=>(known&(1<<b))!=0);
      Tap("SDA"+new string('D',member)+"AAD"+new string('R',col));
      Assert(Num("field_menu_phase")==10&&Num("field_menu_pick")==3+col,"Mini cursor");
      Tap("A");
     }
     void SailWest(){
      Snapshot("sea-start");
      Walk(255,"U"+new string('L',18)+new string('D',7));Snapshot("landed");
      Walk(255,"D");Snapshot("tokkul");
      Walk(55,"UUDDD");Snapshot("tokkul-exit");
      Walk(255,"LLLDLLLLLLLLLLLLLLLDLDLDDDDDDDDLDLLLDLLLLLLLLLLLLLLLLLULLLLL");Snapshot("ancient");
      Walk(60,"UUUUUUUUUURUUUULLLDLLDLLUUUU");Snapshot("sanctuary");
      Walk(64,"UUUUU");Snapshot("at-spring");Speak("resurrection",'U');Snapshot("revived");Walk(64,"DDDDD");
      Walk(60,"DDDDRRURRURRRDDDDLDDRRURU");Snapshot("ancient-shop");
      Walk(66,"UUURRRRU");ListStock("ancient-items",9);Tap("BBB");
      Walk(66,"DLLLLU");Counter("ancient-inn",2);
      Tap("A");MenuKey('A');Until(()=>Num("npc_active")!=0,"Ancient rest",160);
      AltarEvent("ancient-sleep");Snapshot("rested");
      Walk(66,"D");Snapshot("ancient-return");
      Walk(60,"DLDLLDDDDDDDDD");Snapshot("village-exit");
      Walk(255,"RRRRRDRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRUUURRUUUUUUUUUUUR");Snapshot("shore");
      Walk(255,"U");Snapshot("aboard");
      // Sail out and back along the channel to exercise a genuine BC68 roll.
      Walk(255,"RR"+new string('U',30)+"DDDDDD"+new string('U',21));Snapshot("offshore");
     }
     void Transform(string label,bool all){
      ChooseMini(mage);Assert(Num("field_menu_phase")==11,"Mini target");
      if(all)Tap("L");
      StoryShot(label+"-target");Tap("A");StoryShot(label+"-cast");
      Tap("BB");Snapshot(label);
     }
      void Counter(string label,uint type){
       Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
       Until(()=>Num("field_menu_phase")==14,label+" reception "+Status(),220);
       Keys("");Until(()=>Num("text_transfer_busy")==0,label+" transfer",400);Idle(16);
       Assert(Num("shop_type")==type,label+" type");StoryShot(label+"-desk");
      }
      void ListStock(string label,uint type){
       Counter(label,type);Tap("AA");
       Assert(Num("field_menu_phase")==16,label+" list");StoryShot(label+"-list");
      }
      void Speak(string label,char facing){
       MenuKey(facing);Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
       Until(()=>F(19)!=0,label+" talk "+Status(),200);
       AltarEvent(label);
      }
      // Use Cure from the actual healer's grid between fights.
      void Tend(int threshold){
       uint Hp(int i)=>PartyByte(268+64*i)+256*PartyByte(269+64*i);
       uint Max(int i)=>PartyByte(270+64*i)+256*PartyByte(271+64*i);
       for(int heal=0;heal<6&&PartyByte(304+64*mage)!=0&&(PartyByte(258+64*mage)&240)==0;heal++){
        int who=Enumerable.Range(0,4).Where(i=>(PartyByte(258+64*i)&192)==0&&Hp(i)>0&&Hp(i)*100<Max(i)*threshold)
         .OrderBy(i=>Hp(i)*100/Max(i)).DefaultIfEmpty(-1).First();
        if(who<0)return;
        uint before=Hp(who);
        if(ariaJourney)Snapshot("cure-before-"+entries.Count+"-"+heal);
        // A2B4 places known black magic before Cure on the same row.
        int col=ariaJourney?Enumerable.Range(0,3).Count(bit=>(PartyByte(519+64*mage)&(1<<bit))!=0):0;
        Tap("SDADDDAA"+new string('R',col)+"A"+new string('R',who)+"ABB");
        Assert(Hp(who)>before,"Cure "+who+" "+Status());
        if(ariaJourney)Snapshot("cure-after-"+entries.Count+"-"+heal);
       }
      }
      void Toad(string label){
       Assert((PartyByte(520+3*64)&16)!=0,"Known Toad");
       Tap("SDADDDAAD");
       int col=Enumerable.Range(0,4).Count(b=>(PartyByte(520+3*64)&(1<<b))!=0);
       Tap(new string('R',col)+"A");Assert(Num("field_menu_phase")==11,"Toad target");
       Tap("LABB");Snapshot(label);
      }
      void Saronia(){
       // AE5C resume after Goldor. Each leg is a held direction per
       // tile, including the Enterprise's real water landing and boarding.
       void Goods(string label,uint type){
        MenuKey('U');ListStock(label,type);Assert(Num("shop_count")>0,label+" stock");
        Tap("A");StoryShot(label+"-purchase");Tap("BBB");
       }
       void Inn(byte room,string label){
        Walk(room,"UUURRRUR");Goods(label+"-items",9);
        Walk(room,"DLLLUL");MenuKey('U');Counter(label+"-inn",2);
        Tap("A");MenuKey('A');Until(()=>Num("npc_active")!=0,label+" rest",160);
        AltarEvent(label+"-sleep");
        Until(()=>F(24)==(room==16?13:17)&&Num("story_transition")==0,label+" automatic exit",480);
        Snapshot(label+"-rested");
       }
       if(shrinePlan=="saronia"){
        // Return from the actual slot in flight. 8E27 excludes dead
        // members, so visit the spring (event 148) before paying.
        Snapshot("amur-air");Enterprise(3);Snapshot("amur-ship");
        Walk(255,"RRUU");Snapshot("amur-return");
        Walk(0,"UULULLLLLLUUULLLUUULUU");Snapshot("amur-shop");
        Walk(5,"DD");Snapshot("amur-town");
        Walk(79,"DDRDDLLLLDDDDDDDRRU");Snapshot("amur-spring");
        Walk(7,"UUUUU");Speak("amur-raise",'U');Snapshot("amur-raised");
        Assert((PartyByte(450)&192)==0,"Ingus spring "+Status());
        Walk(7,"DDDDD");Walk(79,"DLLUUUUURRRURUUULUU");Walk(5,"UUUU");Snapshot("amur-inn-desk");
        Tap("UAAA");AltarEvent("amur-inn");Snapshot("amur-rested");
        Walk(79,"DDRDDDRRRDDDRRRRRRDRDDDD");Snapshot("amur-out");
        Walk(255,"DDLL");Snapshot("amur-aboard");Enterprise(4);
       }
       Snapshot("saronia-air");
       Walk(255,"LLLLLL"+new string('U',63)+new string('L',48)+"U");Snapshot("duster-land");
       Enterprise(4);Snapshot("duster-denied");
       Walk(255,"D");Snapshot("duster-coast");
       Enterprise(3);Snapshot("duster-ship");Walk(255,"UL");Snapshot("duster");
       Walk(13,"UUUUUUUUUUU");Speak("duster-bard",'U');
       Walk(13,"DDDDDDDLLLLLLLLU");Snapshot("duster-smith");
       Walk(14,"UU");Goods("duster-weapons",7);Walk(14,"DDDD");
       Walk(13,"DRRRRU");Snapshot("duster-armor-shop");
       Walk(15,"UU");Goods("duster-armor",8);Walk(15,"DDDD");
       Walk(13,"DRRRRDDRRU");Snapshot("duster-lodge");
       Inn(16,"duster");Walk(13,"DLLDDD");Snapshot("duster-out");
       Walk(255,"RD");Snapshot("duster-aboard");Enterprise(4);
       Walk(255,new string('U',93)+new string('L',78));Snapshot("replito-coast");
       Enterprise(3);Snapshot("replito-ship");Walk(255,"DDDDDDDDD");Snapshot("replito");
       Walk(17,"UUUURRRRRUUR");Speak("replito-conjurer",'U');
       Walk(17,"LUUUUUUUULLLUUUURRRR");Snapshot("replito-house");
       Walk(25,"DDDRR");Speak("replito-switch",'U');StoryShot("replito-passage");
       Walk(25,new string('R',10));StoryShot("replito-box");
       Speak("replito-loot",'R');StoryShot("replito-open");
       Walk(25,new string('L',12)+new string('D',12));
       // Follow the roaming elder in the one-tile hall. E494 rounds
       // the visible pose at half a tile, unlike movement reservation.
       int ElderX()=> (int)Core.GetMemoryValue(7,Addr("object_part1")+4)+(Core.GetMemoryValue(7,Addr("object_part1")+6)>=8?1:0);
       int LeaderX()=> (F(0)+7)&63;
       char facing=LeaderX()<ElderX()?'R':'L';
       // Release on movement like Walk. Holding across tile boundaries
       // can start the next step before the next debugger sample.
       string approach=Bytes("field",80);
       int count=F(28)|(F(29)<<8);
       byte speed=0;
       for(int t=0;F(5)!=0||F(4)!=(facing=='R'?1:2)||Math.Abs(LeaderX()-ElderX())!=1;t++){
        Assert(t<500,"Replito elder");Keys(F(5)==0?facing.ToString():"");Frame();
        if(F(5)>speed)speed=(byte)F(5);
        int next=F(28)|(F(29)<<8);
        if(F(5)==0&&next!=count){
         Assert(next==count+1,"Replito elder step");
         string after=Bytes("field",80);
         commands.Add(new{before=approach,after,speed});
         approach=after;count=next;speed=0;
        }
       }
       Keys("");Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
       Until(()=>F(19)!=0,"Replito elder dialogue",200);AltarEvent("replito-elder");
       if(LeaderX()!=3)Walk(25,new string(LeaderX()<3?'R':'L',Math.Abs(LeaderX()-3)));
       Walk(25,new string('U',15));
       Walk(17,"LLLLDDDDRRRDDDDDDDDRDDDDRDRRU");Snapshot("replito-magic");
       Walk(21,"UU");Goods("replito-summons",10);Walk(21,"DDDD");
       Walk(17,"DLLULUULLLLUU");Snapshot("replito-lodge");
       Inn(20,"replito");Walk(17,"DDLLDDDDD");Snapshot("replito-out");
       Walk(255,"UUUUUUUUU");Snapshot("replito-aboard");Enterprise(4);
       Walk(255,new string('R',48)+new string('D',35)+"LLLLLDDDDDDDD");Snapshot("saronia-near");
       Walk(255,"R");
       int flight=0;
       for(int i=0;F(24)==255;i++){
        Assert(i<2400,"EF 04 "+Status());
        if(Num("npc_active")!=0&&Num("npc_event")==37&&Core.GetMemoryValue(7,Addr("npc_execution")+1)==239){
         if(flight==38)StoryShot("saronia-cannon");
         if(flight==216)StoryShot("saronia-barrage");
         flight++;
        }
        JourneyFrame();
       }
       Assert(flight>0,"Missing EF 04 "+Status());
       Until(()=>F(24)==73&&Num("story_transition")==0,"Saronia FB 1F "+Status(),700);
       StoryShot("saronia-crash");
       Until(()=>F(24)==48&&Num("story_transition")==0,"Saronia FA 30 "+Status(),1800);
       AltarEvent("saronia");Snapshot("saronia-arrival");
       Assert(F(24)==48&&F(79)==0&&PartyByte(0)==0,"Saronia landing "+Status());
       Walk(48,"DDDDDDDD");Snapshot("saronia-out");
       if(shrinePlan=="saronia")CampaignSave();
       Walk(255,"DU");Snapshot("saronia-back");
       Assert(F(24)==48&&F(79)==0&&PartyByte(0)==0,"Saronia reentry "+Status());
      }
      void EquipDragoons(){
        string Held(int id){
         int slot=Enumerable.Range(0,32).First(j=>PartyByte(192+j)==id&&PartyByte(224+j)>0);
         return new string('D',slot/2)+(slot%2==1?"R":"");
        }
        for(int i=1;i<4;i++){
         string who=new string('D',i);
         Tap("SDDA"+who+"ADDAABDDDA"+who+"ADDDDDRAAB");
         Assert(PartyByte(256+i*64)==11,"Change to Dragoon "+i+" "+Status());
         Tap("SDDA"+who+"AA"+Held(uneJourney?27:26)+"ABB");
         Tap("SDDA"+who+"ADA"+Held(26)+"AURA"+Held(108)+"ADA"+Held(127)+"ABB");
         int k=512+i*64;
         Assert(PartyByte(k)==108&&PartyByte(k+1)==127&&PartyByte(k+3)==(uneJourney?27:26)&&PartyByte(k+5)==26,
          "Dragoon weapons and armour "+i+" "+Status());
        }
      }
       void Depth(uint w){
        var old=Num("story_revision");
        MenuKey('A');
        Until(()=>Num("story_revision")!=old&&Num("story_transition")==0&&
             Num("story_world")==1&&F(23)==w&&F(79)==6&&F(64)==0,
             "Nautilus world "+w+" "+Status(),1400);
       }
       void DiveFromWind(){
       // Walk out of the wind corridor. C2 in event 42 moves from
       // (96,218) to (96,219); a held D here would add another step.
       Walk(255,"ULLLLLLDDDDDDLDLDLLLLLDLDLDDDDDDDLDLDLDLDDLDLLLLLLDLLLLDD");
       Snapshot("wind");
       Assert(F(79)==6&&PartyByte(47)%2==1,"Wind ride "+Bytes("field",80)+" party "+Bytes("ff3_game_state",48));
       Walk(255,"D");
       Until(()=>Num("npc_active")==0&&F(5)==0&&(PartyByte(47)&1)==0,"Wind exit "+Status(),720);
       Snapshot("outside");
       Walk(255,new string('D',8));Snapshot("coast");
       Enterprise(6);Snapshot("coast-refused");
       Walk(255,"D");Snapshot("sea");MenuKey('B');Snapshot("sea-b");
       Depth(4);Snapshot("submerged");
       MenuKey('B');Snapshot("submerged-b");
       }
      void Underwater(){
       // Slot 2 resumes immediately outside the manor, after event 86.
       // No memory writes, injected battle outcome or encounter isolation.
       if(miniRoute.TryGetProperty("seabed",out var site)){
        // The airship is above open water. Check the real A button,
        // step onto the gate, then use the actual E2BC return tile.
        byte room=site.GetByte();
        Assert(room is 122 or 224 or 133,"Seabed gate");
        void Restore(){
         void Use(int id,int member){
          int slot=Enumerable.Range(0,32).FirstOrDefault(j=>PartyByte(192+j)==id&&PartyByte(224+j)>0,-1);
          if(slot<0)return;
          if(timeJourney)Snapshot("use-"+entries.Count+"-"+member+"-"+id);
          Tap("SA"+new string('D',slot/2)+(slot%2==1?"R":"")+"AA"+new string('D',member)+"ABB");
          if(timeJourney)Snapshot("used-"+entries.Count+"-"+member+"-"+id);
         }
         for(int i=0;i<4;i++){
          int b=256+64*i;
          if((PartyByte(b+2)&128)!=0)Use(169,i);
          uint hp=PartyByte(b+12)+256*PartyByte(b+13);
          if(hp>0&&hp*2<PartyByte(b+14)+256*PartyByte(b+15))Use(168,i);
         }
        }
        if(timeJourney){
         Snapshot("parked");
         for(int i=1;i<=3;i++){
          int helm=i==3?98:102;
          Tap("SDDA"+new string('D',i)+"ARA"+Bag(helm)+"ADA"+Bag(115)+"ABB");
          if(i<3)Tap("SDDA"+new string('D',i)+"AA"+Bag(88)+"ABB");
          else Tap("SDDADDDARDDA"+Bag(142)+"ABB");
          Assert(PartyByte(512+64*i)==helm&&PartyByte(513+64*i)==115&&
           (i<3?PartyByte(515+64*i)==88:PartyByte(514+64*i)==142),"Time gear "+i+" "+Status());
         }
         Snapshot("equipped");recover=Restore;
         Enterprise(6);Snapshot("nautilus");DiveFromWind();
         Walk(255,miniRoute.GetProperty("approach").GetString()!);Snapshot("dive");
        }else{Snapshot("air");Depth(4);Snapshot("dive");}
        Walk(255,room==133?"UU":"U");Snapshot("inside");
        Assert(F(24)==room&&Num("story_world")==0,"Gate "+Status());
        bool enterDepths=miniRoute.TryGetProperty("depths",out var itinerary);
        // The short 133 round trip also faces the 308 group with a
        // fallen party member. Use the same armor before pacing.
        if(!timeJourney&&(enterDepths||room==133)){
         // The imported Doga party has a full inventory. Use the equipment
         // menu to make space. No injected keys, treasure flags or gil.
         void Wear(int who,string move,int id,int part){
          int slot=Enumerable.Range(0,32).First(j=>PartyByte(192+j)==id);
          Tap("SDDA"+new string('D',who)+"A"+move+"A"+new string('D',slot/2)+(slot%2==1?"R":"")+"ABB");
          Assert(PartyByte(512+64*who+part)==id&&PartyByte(192+slot)==0,"Equip "+id+" "+Status());
         }
         Wear(0,"RDD",144,2);
         Wear(1,"R",102,0);
         Wear(3,"RD",123,1);
         Snapshot("equipped");
        }
        if(enterDepths){
         // Long routes may need both Thieves alive. Phoenix Downs and
         // Elixirs use no field RNG. Search again after each battle sort.
         if(!timeJourney&&miniRoute.TryGetProperty("supplies",out _)){recover=Restore;Restore();}
         foreach(var op in itinerary.EnumerateArray()){
          int x=op.GetProperty("x").GetInt32(),y=op.GetProperty("y").GetInt32();
          string name=op.GetProperty("name").GetString()!;
          byte map=op.GetProperty("map").GetByte();
          char key=op.GetProperty("key").GetString()![0];
          Walk(map,op.GetProperty("walk").GetString()!);
          uint cell=Addr("map_workspace")+(uint)(y*32+x);
          switch(op.GetProperty("action").GetString()){
           case "chest":
            Assert(Core.GetMemoryValue(7,cell)==124,"Closed chest "+name);
            Snapshot(name+"-before");Speak(name,key);
            Assert(Core.GetMemoryValue(7,cell)==125,"Opened chest "+name+" "+Status());
            string once=Bytes("ff3_game_state",1024);MenuKey('A');
            Assert(F(19)==0&&Bytes("ff3_game_state",1024)==once,"Already open "+name);
            break;
           case "odin":{
            // Use the regular equipment and job menus at the end of
            // the corridor. The two Thieves can escape on the way in.
            EquipDragoons();
            Snapshot("odin-before");MenuKey(key);
            Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
            Until(()=>Num("npc_active")!=0,"Odin "+Status(),240);Keys("");
            int page=0;
            for(int i=0;Num("scene_phase")==1;i++){
             Assert(i<3200,"Odin approach "+Status());
             if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
              Idle(3);StoryShot("odin-text-"+page++);PageButton();
             }else JourneyFrame();
            }
            Assert(Num("scene_formation",2)==381&&(PartyByte(185)&32)==0,"F7 Odin");
            Battle(false);AltarEvent("odin-end");
            Assert((PartyByte(38)&1)!=0,"Odin award");
            recover?.Invoke();
            // Remove the lances and armour and switch back at the
            // original job cost. Escape is useful on the walk back.
            for(int i=1;i<=2;i++){
             if((PartyByte(258+64*i)&192)!=0)continue;
             string who=new string('D',i);
             Tap("SDDA"+who+"ADDAABDDDA"+who+"ADDDDAAB");
             Assert(PartyByte(256+64*i)==8,"Return Thief "+i+" "+Status());
            }
            break;
           }
           case "lute":
            Assert((PartyByte(185)&128)!=0&&(PartyByte(41)&2)==0,"Lute entrance");
            Snapshot("lute-before");Speak(name,key);
            Assert((PartyByte(185)&128)==0&&(PartyByte(41)&2)!=0,"Lute flags "+Status());
            break;
           case "key":
            MenuKey(key);
            int magicKey=Enumerable.Range(0,32).First(i=>PartyByte(192+i)==152);
            Assert(PartyByte(224+magicKey)==1&&PartyByte(14)==192,"Key fixture");
            string locked=Bytes("ff3_game_state",1024);
            Tap("BB");Assert(locked==Bytes("ff3_game_state",1024),"Cancel");
            Tap(magicKey==0?"BRA":"BA");Assert(locked==Bytes("ff3_game_state",1024),"Wrong key");
            Snapshot("key-before");MenuKey('B');
            Assert(Num("field_menu_phase")==6,"Key item selector");
            Tap(new string('D',magicKey/2)+(magicKey%2==1?"R":""));MenuKey('A');AltarEvent("key");Snapshot("key-after");
            Assert(PartyByte(192+magicKey)==0&&PartyByte(224+magicKey)==0&&(PartyByte(33)&64)!=0,"Spent key");
            Walk(map,key.ToString());Assert((PartyByte(33)&64)==0,"Lock after key");
            break;
           case "lock":
            Assert(Core.GetMemoryValue(7,cell)==113&&(PartyByte(33)&64)==0,"Lock "+name);
            if(PartyByte(256+(int)PartyByte(14))!=8){
             Speak("reject",key);
             Assert((PartyByte(33)&64)==0,"Reject");
             for(int j=0;j<4&&PartyByte(256+(int)PartyByte(14))!=8;j++)
              Press(new Audit.Buttons{Select=1});
             Assert(PartyByte(256+(int)PartyByte(14))==8,"Thief leader "+Status());
             Snapshot("thief");
            }
            Speak(name+"-lock",key);Assert((PartyByte(33)&64)!=0,"Open "+name);
            Walk(map,key.ToString());Assert((PartyByte(33)&64)==0,"One step "+name);
            break;
           case "stair":Walk(map,key.ToString());break;
           default:throw new Exception("Depth operation "+name);
          }
          Snapshot(name);
         }
         Assert(F(24)==255&&F(23)==4&&F(79)==6,"Return to ship "+Status());
         Walk(255,room==133?"DD":"D");Snapshot("water");
         Depth(3);Snapshot("surface");
         if(timeJourney){recover=null;CampaignSave();}
         return;
        }
        int previous=entries.Count;
        if(room!=224)Walk(room,"D");
        // Pace on reachable encounter cells. Never write probability,
        // pending requests, random counters, outcomes or party records.
        string laps=room==224?"UUUUUUDDDDDD":room==122?"DDDUUU":"DDUU";
        for(int i=0;i<48&&entries.Count==previous;i++)Walk(room,laps);
        Assert(entries.Count>previous,"No dungeon battle "+Status());
        Snapshot("floor");Walk(room,room==224?"D":"U");Snapshot("gate");
        // Both halves of the 122 entrance are distinct return cells.
        Walk(255,room==122?"DRU":"DU");Snapshot("again");
        Walk(room,room==224?"D":"DU");Snapshot("gate-again");
        Walk(255,room==133?"DD":"D");Snapshot("water");
        Depth(3);Snapshot("surface");return;
       }
       Snapshot("parked");
       // Restore the surviving party from Mini with the same white mage
       // who passed Doga's tunnels, then use her learned Cure before flight.
       Transform("normal",true);Tend(93);
       Enterprise(6);Snapshot("air");
       DiveFromWind();
       // Stop in open water to see 9442 update the bubbles and fish.
       Idle(278);Snapshot("ambient");
       Until(()=>Core.GetMemoryValue(7,Addr("object_part2")+16)!=0,
             "9442 school "+Status(),2400);
       Idle(96);Snapshot("school");
       if(miniRoute.TryGetProperty("ceiling",out _)){
        Walk(255,new string('R',64)+new string('U',24)+"L");Snapshot("ceiling");
        MenuKey('A');Snapshot("denied");
        Walk(255,"R"+new string('D',24)+new string('L',64));
       }else{
        Walk(255,new string('D',28));Snapshot("wrapped");
        Walk(255,new string('D',38));Snapshot("trench");
        Walk(255,new string('U',66));
       }
       Snapshot("return");
       Depth(3);Snapshot("surface");Walk(255,"UUUU");Snapshot("grass");
       Enterprise(0);Snapshot("landed");
      }
       string Bag(int id){
        int slot=Enumerable.Range(0,32).FirstOrDefault(j=>PartyByte(192+j)==id&&PartyByte(224+j)>0,-1);
        Assert(slot>=0,"Missing item "+id+" "+Bytes("ff3_game_state",256));
        return new string('D',slot/2)+(slot%2==1?"R":"");
       }
       void RestockParty(){
        for(int i=0;i<4;i++){
         uint hp=PartyByte(268+64*i)+256*PartyByte(269+64*i);
         if(garudaJourney&&(PartyByte(258+64*i)&64)!=0&&Enumerable.Range(0,32).Any(j=>PartyByte(192+j)==170)){
          string label=Num("scene_cycles")+"-"+i;
          StoryShot("stone-"+label);Tap("SA"+Bag(170)+"AA"+new string('D',i)+"ABB");
          StoryShot("clear-"+label);
         }
         if(hp==0&&Enumerable.Range(0,32).Any(j=>PartyByte(192+j)==169)){
          Tap("SA"+Bag(169)+"AA"+new string('D',i)+"ABB");
          hp=PartyByte(268+64*i)+256*PartyByte(269+64*i);
         }
         while(hp>0&&hp+80<PartyByte(270+64*i)+256*PartyByte(271+64*i)&&Enumerable.Range(0,32).Any(j=>PartyByte(192+j)==167)){
          Tap("SA"+Bag(167)+"AA"+new string('D',i)+"ABB");
          if(!garudaJourney&&!nautilusJourney&&!circleJourney)break;
          uint healed=PartyByte(268+64*i)+256*PartyByte(269+64*i);
          Assert(healed>hp,"Hi-Potion recovery");hp=healed;
         }
        }
       }
      void Doga(){
       void Trigger(string name){
        Keys("U");
        Until(()=>Num("npc_active")!=0,name+" activation "+Status(),180);
        AltarEvent(name);
       }
       Snapshot("parked");Walk(255,circleJourney?"DU":"UR");Snapshot("manor");
       // Walk through the old recruitment cell with Doga already present.
       Walk(57,"DDR"+new string('D',12)+"RRRUUU");Snapshot("hall");
       void Storage(){
        // E7 consumes one of the party's own greens. The four parts
        // of the summoned NPC are on the upper platform.
        Walk(58,circleJourney?"D"+new string('R',7)+"UUU":"UUUU"+new string('R',13)+"UUU");MenuKey('U');
        string Pick(int id){
         int index=Enumerable.Range(0,32).First(j=>PartyByte(192+j)==id&&PartyByte(224+j)>0);
         return new string('D',index/2)+(index%2==1?"R":"");
        }
        Tap("B"+Pick(153)+"A");AltarEvent("summon");Snapshot("called");
        Walk(58,"LUUU");MenuKey('R');MenuKey('A');
        Assert(Num("field_menu_phase")==18,"Storage owner "+Status());StoryShot("storage");
        Tap("A"+Pick(167)+"A");StoryShot("deposit");
        Tap("BRA");StoryShot("withdraw-list");Tap("A");StoryShot("withdraw");
        Tap("BB");Snapshot("counter-exit");
       }
       if(miniRoute.TryGetProperty("storage",out _)){Storage();return;}
       Walk(58,"UUUULLLLLLU");MenuKey('U');ListStock("items",9);
       Tap("A");StoryShot("items-purchase");Tap("BBB");
       if(circleJourney){
        MenuKey('U');ListStock("greens",9);Tap("DDDDDDDA");StoryShot("greens-purchase");Tap("BBB");
       }
       Walk(58,"D"+new string('R',12)+"U");MenuKey('U');ListStock("spells",10);Tap("BBB");
       if(circleJourney){
        Storage();Walk(58,"DDDRDDD"+new string('L',13)+"U");
       }else Walk(58,"LLLLLL");
       Walk(58,"UUUUUUU");Snapshot("library");
       // The existing lance and armour stacks leave enough room for
       // three characters to unequip. Use two Thieves for Escape and
       // change the original Mini user back to a White Mage.
       for(int i=1;i<=3;i++){
        string who=new string('D',i);
        Tap("SDDA"+who+"ADDAABDDDA"+who+"A"+(i==3?"DR":"DDDD")+"AAB");
        Assert(PartyByte(256+i*64)==(i==3?3:8),"Library job "+i+" "+Status());
       }
       Snapshot("casters");
       Walk(59,"UULLU");Speak("revive",'L');Walk(59,"D");Speak("restore",'L');
       Snapshot("rested");Walk(59,"RR");Speak("candle",'U');Snapshot("passage");
       Walk(59,"RRRU"+new string('R',14));Snapshot("hole");
       Trigger("too-large");Snapshot("refused");
       Transform("small",true);Trigger("shrink-gate");
       Snapshot("circle-1");
       Walk(100,"DDDDLLULUUULLLLDDDDDDDDDDLLLLULLLLUUULLLLLLLULLULLUUULLLDD");Snapshot("circle-2");
       Walk(101,"DDRRDRRRURUUUUUUUULLLUUUUUUULLLLLLLLLLLLLLLLLLDDD");Snapshot("circle-3");
       Walk(103,"DDDDLLLULULLUUULLLLLDDDDDDDDDDDDDRDDDDDDDDDLDLLLLLLLLUUU");Snapshot("ritual");
       Walk(61,new string('U',12));Snapshot("ritual-door");Trigger("diving");
       Snapshot("surface");Walk(255,"LD");Snapshot("ship");
       if(circleJourney){
        Transform("normal",true);RestockParty();Snapshot("recovered");CampaignSave();
       }
       Enterprise(6);Snapshot("nautilus");
       if(circleJourney){DiveFromWind();Depth(3);Snapshot("resurfaced");}
      }
      void Garuda(){
       void Forced(string name,int encounter,char contact){
        if(contact=='A')Audit.SetInputOverrides(0,new Audit.Buttons{A=1});else Keys(contact.ToString());
        Until(()=>Num("npc_active")!=0,name+" trigger "+Status(),260);Keys("");
        int pages=0;
        for(int i=0;Num("scene_phase")==1;i++){
         Assert(i<10000,name+" approach "+Status());
         if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
          Idle(3);StoryShot(name+"-intro-"+pages++);PageButton();
         }else JourneyFrame();
        }
        Assert(Num("scene_formation",2)==encounter,"F7 "+name+" "+Status());
        Battle(false);if(done)return;
        AltarEvent(name+"-end");Snapshot(name+"-done");
       }
       void Nautilus(){
        // Retain the exact event return stack across the bedroom entrance.
        Walk(23,"UUUUU");Snapshot("gallery");
        Walk(24,"LLDDDDDDRRUU");Snapshot("throne");Walk(26,"UUUU");
        Speak("king",'U');Walk(26,"DDDD");Walk(24,"DDLLUUUUUURR");
        Walk(23,"DDDDDRRRRRR"+new string('D',24)+"LL");Snapshot("treasury");
        // Only collect as much as the unmodified party can carry.
        Speak("vault-s",'L');Walk(23,"U");Speak("vault-m",'L');Walk(23,"U");Speak("vault-n",'L');
        Walk(23,"DDRRRRR");Snapshot("vault-lower");
        Walk(39,new string('D',11)+new string('R',12));
        Speak("vault-inner",'R');Snapshot("vault-full");
        Walk(39,new string('L',12)+new string('U',11));
        Walk(23,"LLL"+new string('U',24)+"LLLLLLLDDDDDD");Snapshot("courtyard");
        Walk(22,"DDDDDRRRRRU");Snapshot("hangar");
        Walk(31,"UL");Speak("engineers",'U');Snapshot("received");Speak("engineers-again",'U');
        Walk(31,"RDDD");Snapshot("unlocked");
        Walk(22,"DLLLLL"+new string('D',12));Snapshot("castle-exit");
        Walk(255,"DDR");Snapshot("nautilus-port");
        Enterprise(6);Snapshot("nautilus-air");
        // World rows wrap at 255. C3 in event 41 owns the step from
        // (96,218) to (96,217); no second Up press is sent there.
        Walk(255,"UUUUUUUURR"+new string('U',98)+new string('R',10)+"URU");Snapshot("wind-gate");
        Walk(255,"U");
        Until(()=>Num("npc_active")==0&&F(5)==0&&(PartyByte(47)&1)!=0,"Wind entry "+Status(),720);
        Snapshot("wind-inside");
        Walk(255,"UURRRRURRRRRRURUURURURURUUUUUUURURURRRRRURURUUUUUURRRRRRD");
        Snapshot("doga-overhead");Enterprise(0);Snapshot("doga-parked");
        Walk(255,"UR");Snapshot("doga-manor");
        Walk(57,"D");Keys("D");Until(()=>Num("npc_active")!=0,"Doga trigger "+Status(),180);
        AltarEvent("doga");Snapshot("doga-follow");
        for(int i=0;i<2;i++){
         Audit.SetInputOverrides(0,new Audit.Buttons{B=1});
         Until(()=>Num("npc_active")!=0,"Guest advice "+Status(),180);AltarEvent("advice"+i);
        }
        Snapshot("doga-ready");
       }
       void WestWing(){
        Walk(22,new string('U',11)+"LLLLLU");Snapshot("west");
        Walk(27,"UURRRUUU");Speak("switch",'U');Snapshot("secret");
        Walk(27,"DDD"+new string('R',12));Snapshot("west2");
        Walk(28,"LLUUURRRRRRDDDLL");Snapshot("west3");
        Walk(29,"LL");Snapshot("west4");
        Walk(30,new string('R',9)+new string('D',10)+"L");Speak("westbox",'L');Snapshot("west-end");
       }
       if(nautilusJourney){
        RestockParty();Snapshot("castle-rested");
        Walk(255,"UU");Snapshot("castle");
        WestWing();
        Walk(30,"R"+new string('U',10)+new string('L',9));Walk(29,"RR");
        Walk(28,"RRUUULLLLLLDDDRR");Walk(27,new string('L',9));
        // Reloading 27 closes the wall. Use the second 183 on the inside.
        Speak("switch-back",'U');Snapshot("secret-back");
        Walk(27,"LLLLLLDDDD");Snapshot("west-return");
        Walk(22,"DRRRRRUUUUU");Snapshot("bedroom");
        Walk(23,"UUUUR");Snapshot("passage");
        Nautilus();
        Walk(57,"UUUU");Snapshot("manor-out");CampaignSave();
        return;
       }
       // Separate castle-only diagnostic from a sealed world save.
       if(miniRoute.TryGetProperty("westProbe",out _)){
        Snapshot("castle-probe");Walk(255,"DU");Snapshot("castle");
        WestWing();return;
       }
       if(miniRoute.TryGetProperty("castleProbe",out _)){
        Snapshot("castle-probe");Walk(255,"DU");Snapshot("castle");
        Walk(48,new string('U',16));Walk(22,"U");Snapshot("guards");Forced("garuda",361,'A');
        if(!done&&miniRoute.TryGetProperty("nautilus",out _))Nautilus();
        return;
       }
       // Resume the actual post-barrage party. Sell the unused equipment
       // from earlier dungeons to clear inventory slots for the tower.
       Snapshot("garuda-start");Walk(255,"D"+new string('L',10)+"UUU");Snapshot("saronia-nw");
       Walk(41,"UUUUURRRRRRU");Walk(42,"UUURRRUR");MenuKey('U');
       Counter("bazaar",9);
       if(garudaJourney){
        Tap("RARA"+new string('D',11)+"AADAADDDAADAA");
       }else{
        Tap("RARA"+new string('D',13));
        for(int j=13;j<=28;j++)Tap("AAD");
       }
       StoryShot("bazaar-sold");Tap("BBB");Walk(42,"DLLLLDDDDD");Walk(41,"DLLLLLLDDDDDD");
       Walk(255,"DDDRDD");Snapshot("saronia-sw");
       Walk(32,"UUUUUUUULLUULUUULUUUULLLLLLU");
       Walk(33,"UUUUU");Speak("revive",'U');Snapshot("revived");Walk(33,"DDDDD");
       if(garudaJourney){
        for(int i=0;i<2;i++){
         Tap("SDDA"+new string('D',i)+"AA"+Bag(30)+"ADA"+Bag(30)+"ABB");
        }
        Snapshot("knives");
       }
       RestockParty();Walk(32,"DRRRRRRUURRRRUUUURRRDRRU");Snapshot("tavern");
       Forced("alus",380,'U');
       // The last attacker remains at (5,8). Re-cross the trigger
       // after switch 52 is set, and leave via the bottom door.
       Walk(76,"DLLDDD");
       Walk(32,"DLLULLLDDDDLLLLDDLLLLLLDDRRRRRRRRU");
       Speak("armor",'R');Snapshot("armor-received");Speak("armor-repeat",'R');
       Walk(32,"DLLLLLLLLUULLLDDDDDDDDDDD");Speak("spear",'D');Snapshot("spear-received");Speak("spear-repeat",'D');RestockParty();
       Walk(32,"UUUUUUUUUUURRRRRRRRRDDDDRDDDRDDRRDDDDDDDDD");
       Walk(255,"UU"+new string('R',17)+"UUU");Snapshot("saronia-ne");
       Walk(44,"UUUULUUUUUUULLUUUUUUUUULULLU");
       Walk(45,"UU");Counter("lance",7);Tap("ARA");
       bool windLances=garudaJourney&&c.TryGetProperty("preparation",out var supply)&&supply.TryGetProperty("gil",out _);
       if(windLances)Tap("D");
       StoryShot("lance-list");
       Tap("A");StoryShot("lance-stock");Tap("BBB");Walk(45,"DDDD");
       Walk(44,"DRRDRDDDDDDDDDRRRDDRDDDDDRRU");
       Walk(46,"UUURRRUR");MenuKey('U');ListStock("escape",9);Tap("DDDDDA");StoryShot("escape-stock");Tap("BBB");
       Walk(46,"DLLLUL");MenuKey('U');Counter("saronia-inn",2);Tap("A");MenuKey('A');
       Until(()=>Num("npc_active")!=0,"Saronia rest",160);
       AltarEvent("saronia-sleep");
       Until(()=>F(24)==44&&Num("story_transition")==0,"Saronia automatic exit",480);
       Snapshot("saronia-rested");Walk(44,"DLLLDDDDD");recover=RestockParty;
       Walk(255,"DDDDDD");Snapshot("saronia-se");
       // The Hunter has no Run. Use the unlocked Thief job to provide a
       // second Escape command, then return the helm to that member.
       if(garudaJourney){
        for(int i=0;i<2;i++){
         Tap("SDDA"+new string('D',i)+"ARA"+Bag(98)+"ADA"+Bag(115)+"ABB");
         Assert(PartyByte(512+i*64)==98&&PartyByte(513+i*64)==115,"Thief armour");
        }
        Snapshot("tower-ready");
       }else{
        Tap("SDDADDDADDAABDDDADDDADDDDAAB");
        Assert(PartyByte(448)==8,"Backup thief "+Status());
        Tap("SDDADDDARA"+Bag(98)+"ABB");Snapshot("thieves");
       }
       Walk(36,"UUUUUULLLLLLLULLULUUURRRRRDDRRRUUUUUUUU");Snapshot("tower-base");
       Walk(37,"UUUURRRRDDDDRDRRRRRRURUUUULLLULUUURRRURUUUULLLLLLLLDDDDRDDLLULLLUUUUULL");
       Walk(38,"RURRDR");Walk(157,"LULLDL");Walk(158,"RURRDR");Walk(159,"LULLDL");
       Snapshot("tower-loot");Walk(207,"RR"+new string('U',10));
       for(int n=0;n<2;n++){
        Walk(207,"L");StoryShot("west-"+n);
        Speak("box"+n+"-nw",'U');Speak("box"+n+"-w",'L');Speak("box"+n+"-sw",'D');StoryShot("west-open-"+n);
        Walk(207,"RR");StoryShot("east-"+n);
        Speak("box"+n+"-ne",'U');Speak("box"+n+"-e",'R');Speak("box"+n+"-se",'D');StoryShot("east-open-"+n);
        Walk(207,"L");if(n==0)Walk(207,new string('D',20));
       }
       Snapshot("tower-open");
       Tap("SA"+Bag(176)+"AA");Assert(Num("field_menu_message")==0x65,"Tower Escape");
       MenuKey('A');Until(()=>Num("story_transition")==0&&Num("story_world")==1,"Tower exit",480);
       RestockParty();
       // Change jobs in the field. The two gifts complete all four suits.
       Snapshot("before-jobs");
       int members=garudaJourney&&PartyByte(27)<104?1:4;
       Assert(!garudaJourney||!c.TryGetProperty("preparation",out _)||members==4,"Insufficient Dragoon points");
       for(int i=0;i<members;i++){
        string who=new string('D',i);
        Tap((i==0&&!garudaJourney?"SDDDDDA":"SDDA"+who+"ADDAABDDDA")+who+"ADDDDDRAAB");
        Assert(PartyByte(256+i*64)==11,"Dragoon "+i+" "+Status());
        Tap("SDDA"+who+"AA"+Bag(windLances?27:26)+"ABB");
        Assert(PartyByte(515+i*64)==(windLances?27:26),"Lance "+i+" "+Status());
       }
       Snapshot("dragoons");
       for(int i=0;i<members;i++){
        Tap("SDDA"+new string('D',i)+"ADA"+Bag(i==0?27:26)+"AURA"+Bag(108)+"ADA"+Bag(127)+"ABB");
        Assert(PartyByte(512+i*64)==108&&PartyByte(513+i*64)==127,"Dragon armour "+i+" "+Status());
       }
       Snapshot("equipped");RestockParty();Snapshot("armed");
       if(garudaJourney)CampaignSave("armed-");
       Walk(255,"UUULLLLLLLLU");Snapshot("castle");
       Walk(48,new string('U',16));Walk(22,"U");Snapshot("guards");Forced("garuda",361,'A');
       if(garudaJourney&&!done){
        Walk(23,"DDDLDDD");Walk(22,new string('D',17));CampaignSave();
       }
      }
      const string marsh="DDDDDDDDDDRRDRDDDDDDDDDDDDDDLDDDDDLDDDDDRRRRRRRRRRRRRUUUUU";
      void Goldor(){
       void Supply(){
        for(int i=0;i<4;i++){
         uint hp=PartyByte(268+64*i)+256*PartyByte(269+64*i);
         if(hp==0){
          int down=Enumerable.Range(0,32).FirstOrDefault(j=>PartyByte(192+j)==169&&PartyByte(224+j)>0,-1);
          if(down>=0){
           Tap("SA"+new string('D',down/2)+(down%2==1?"R":"")+"AA"+new string('D',i)+"ABB");
           hp=PartyByte(268+64*i)+256*PartyByte(269+64*i);
          }
         }
         if(hp+80>=PartyByte(270+64*i)+256*PartyByte(271+64*i))continue;
         int slot=Enumerable.Range(0,32).FirstOrDefault(j=>PartyByte(192+j)==167&&PartyByte(224+j)>0,-1);
         if(hp>0&&slot>=0)Tap("SA"+new string('D',slot/2)+(slot%2==1?"R":"")+"AA"+new string('D',i)+"ABB");
        }
       }
       if(goldorJourney){
        recover=()=>Tend(80);
        Walk(255,marsh[1..]);Snapshot("swamp");
        Walk(255,"UUULU");
       }else recover=Supply;
       Snapshot("manor-road");Walk(255,"U");Snapshot("manor");
       bool vault=goldorJourney||miniRoute.TryGetProperty("vault",out _);
       if(!goldorJourney){
        // The returning party's bag is full. Head and body gear go back
        // on the trained Monk. The fourth member remains the Thief leader.
        Tap("SDDDDDAADAAB");Assert(PartyByte(256)==2,"Restore Monk "+Status());
        Tap("SDDAAR");
        for(int k=0;k<2;k++){
         int id=k==0?103:121;
         int slot=Enumerable.Range(0,32).First(j=>PartyByte(192+j)==id);
         Tap((k==0?"A":"DA")+new string('D',slot/2)+(slot%2==1?"R":"")+"A");
         Assert(PartyByte(512+k)==id,"Monk armour "+Status());
        }
        if(vault)Tap("BB");
        else{
         Tap("BADDDARA");
         int head=Enumerable.Range(0,32).First(j=>PartyByte(192+j)==98);
         Tap(new string('D',head/2)+(head%2==1?"R":"")+"ABB");
         Assert(PartyByte(704)==98,"Thief helm "+Status());
        }
       }
       Assert(PartyByte(256+(int)PartyByte(14))==8,"Thief leader "+Status());
       Snapshot("manor-gear");
       if(vault){
        Walk(91,new string('U',24));Snapshot("vault");
        Walk(96,"UUUUUUUUUUUUULLLLLLLLLLLLLLLLLLLLLLDDDDDDDDDDDDDDDDDRRRRRRRRRRR");
        for(int x=13;x<=24;x++){
         if(x!=13)Walk(96,"R");
         uint cell=Addr("map_workspace")+(uint)(22*32+x);
         Assert(Core.GetMemoryValue(7,cell)==124,"Closed chest "+x);
         StoryShot("box-"+x);Speak("loot-"+x,'D');StoryShot("opened-"+x);
         Assert(Core.GetMemoryValue(7,cell)==125,"Goldor chest "+x);
        }
        var once=Bytes("ff3_game_state",1024);MenuKey('A');
        Assert(F(19)==0&&Bytes("ff3_game_state",1024)==once,"Goldor chest replay");
        Snapshot("vault-done");
        Walk(96,"LLLLLLLLLLLLLLLLLLLLLLUUUUUUUUUUUUUUUUURRRRRRRRRRRRRRRRRRRRRRDDDDDDDDDDDDD");Snapshot("hall");
        Walk(91,"DDDDDDDDDDDDRRRRRRRR");
       }else Walk(91,new string('U',12)+new string('R',8));
       Snapshot("locked");Speak("lock",'U');Snapshot("unlocked");
       Assert((PartyByte(33)&64)!=0,"Thief lock");
       Walk(91,"U");Snapshot("side");
       Walk(93,"ULLUULL");Snapshot("corridor");
       Walk(99,"LDDLLLUU");Snapshot("maze");
       Walk(97,"UULLDDLLLLUULLLLLLDDLLLLUUUUULLUUUU");Snapshot("throne");
       if(goldorJourney){
        Tend(100);Snapshot("manor-ready");
        // Leave enough capacity to put the lead Thief back on the road.
        Tap("SDDDDDAADAAB");Tap("SDDDDDADADAAB");
        Tap("SDDADDDADDAABDDDADDDADAAB");
        Assert(PartyByte(256)==2&&PartyByte(320)==2&&PartyByte(448)==2,"Three Monks "+Status());
        foreach(int actor in new[]{0,1,3}){
         Tap("SDDA"+new string('D',actor)+"AR");
         for(int k=0;k<2;k++){
          int id=k==0?98:115;
          int slot=Enumerable.Range(0,32).First(j=>PartyByte(192+j)==id);
          Tap((k==0?"A":"DA")+new string('D',slot/2)+(slot%2==1?"R":"")+"A");
          Assert(PartyByte(512+actor*64+k)==id,"Manor armour "+Status());
         }
         Tap("BB");
        }
        Snapshot("manor-jobs");MaybeRest();
        if(Core.Rested){Idle(1);StoryShot("challenge");}
       }else{
        if(vault)return;
        // 3D/A631 checks capacity and gear. Restore the trained Hunter
        // with the same bow, arrows and helm carried out of the sewers.
        Tap("SDDADDDADDAABDDDADDDADDDAAB");
        Assert(PartyByte(448)==6,"Hunter at the throne "+Status());
        Tap("SDDADDDA");
        for(int k=0;k<3;k++){
         int id=k==0?77:k==1?84:98;
         int slot=Enumerable.Range(0,32).First(j=>PartyByte(192+j)==id);
         Tap((k==0?"A":k==1?"DA":"URA")+new string('D',slot/2)+(slot%2==1?"R":"")+"A");
         Assert(PartyByte(704+(k==0?3:k==1?5:0))==id,"Hunter weapon "+Status());
        }
        Tap("BB");
       }
       Walk(98,"UUU");Snapshot("approach");
       Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
       Until(()=>Num("npc_active")!=0,"Goldor "+Status(),240);Keys("");
       int pages=0;
       for(int i=0;Num("scene_phase")==1;i++){
        Assert(i<3200,"Goldor approach "+Status());
        if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
         Idle(3);StoryShot("goldor-intro-"+pages++);PageButton();
        }else JourneyFrame();
       }
       Assert(Num("scene_formation",2)==360,"F7 Goldor");
       Battle(false);AltarEvent("goldor-end");Snapshot("defeated");
       Walk(98,"UUU");Snapshot("before-key");Speak("key",'U');Snapshot("free");
       Assert((PartyByte(32)&32)==0,"Enterprise released");
       Tap("SAAA");Assert(Num("field_menu_message")==0x65,"Escape item");
       MenuKey('A');Until(()=>Num("story_transition")==0&&Num("story_world")==1,"Manor exit",480);
       Snapshot("manor-exit");
       if(goldorJourney){
        Assert((PartyByte(258)&192)==0,"First Thief available "+Status());
        Tap("SDDAADDAABDDDAADDDDAAB");
        // The fourth member may be KO. Restore Escape on the two
        // living leaders, never enter the job menu for a fallen ally.
        Assert((PartyByte(322)&192)==0,"Second Thief available "+Status());
        Tap("SDDADADDAABDDDADADDDDAAB");
        Assert(PartyByte(320)==8,"Second Thief "+Status());
        Snapshot("road-jobs");recover=null;
       }else{
        Supply();
        // The party has a second trained Thief. Restore Escape on foot.
        Tap("SDDAADDAABDDDAADDDDAAB");
       }
       Assert(PartyByte(256)==8,"Return Thief "+Status());
       Walk(255,"DDRDDDDDDDDLLLLLLLLLLLLLUUUUURUUUUURUUUUUUUUUUUUUULULLUUUUUUUULL");
       Snapshot("ship");Enterprise(4);Snapshot("air");
       Assert(F(79)==4,"Enterprise takeoff "+Status());
       if(goldorJourney)CampaignSave();
      }
      void Amur(){
       void Shop(byte room,byte kind,string name){
        Tap("UAAA");Assert(Num("field_menu_phase")==16&&Num("shop_type")==kind&&Num("shop_count")>0,name+" "+Status());
        StoryShot(name,new{room,type=Num("shop_type"),count=Num("shop_count")});Tap("BBB");
       }
       // Use the current bag after the rescue. Equipment changes and
       // the preceding battles can move the Hi-Potion to another slot.
       void SewerMedicine(){
        for(int i=0;i<4;i++){
         int at=256+64*i;uint hp=PartyByte(at+12)+256*PartyByte(at+13);
         if(hp==0||hp+100>=PartyByte(at+14)+256*PartyByte(at+15))continue;
         int slot=Enumerable.Range(0,32).FirstOrDefault(j=>PartyByte(192+j)==167&&PartyByte(224+j)>0,-1);
         if(slot>=0)Tap("SA"+new string('D',slot/2)+(slot%2==1?"R":"")+"AA"+new string('D',i)+"ABB");
        }
       }
       recover=null;
       // The event leaves us on the inn door. Re-enter the regular inn.
       if(F(24)==79)Walk(79,"DU");
       Walk(5,"UUURRRRU");Shop(5,9,"amur-items");
       Walk((byte)F(24),"LDLLLDDDDD");Snapshot("amur-town");
       Walk(79,"DDRDDLLLLDDDDDDDRRU");Snapshot("amur-spring");
       Walk(7,"UUUUU");Speak("amur-raise",'U');Walk(7,"DDDDD");
       Walk(79,"DLLUUUUURRRURUUULUU");Walk(5,"UUUU");
       if(amurJourney)Snapshot("amur-inn-desk");
       Tap("UAAA");AltarEvent("amur-inn");Snapshot("amur-rested");
       Assert(F(24)==79,"FE04 inn door "+Status());
       Walk(79,"DDRRRRUUURRDDRRUU");Walk(3,"UU");Shop(3,8,"amur-armor");Walk(3,"DDDD");
       Walk(79,"DDRRRRURRUU");Walk(2,"UU");Shop(2,7,"amur-weapons");Walk(2,"DDDD");
       Walk(79,"DDRRUURRRDDDDDRRRU");Snapshot("amur-house");
       Walk(4,"UU");Speak("amur-gate",'U');Snapshot("amur-open");
       Assert((PartyByte(40)&4)!=0,"Jill did not unlock the sewer");
       if(amurJourney){
        // Unequip Arc and switch back to his trained Thief job via the menu.
        // Ingus keeps Cure for the route through the sewers and the marsh.
        Tap("SDDADADDAABDDDADADDDDAAB");
        Assert(PartyByte(320)==8,"Sewer thief "+Status());Snapshot("amur-ready");
        recover=()=>Tend(75);
       }else{
        Tap("SDDAADDAABDDDAADDDDAAB");
        Assert(PartyByte(256)==8,"Sewer thief "+Status());
       }
       Walk(79,"DDRRRDDDDDDDDDDLLDD");Snapshot("sewer");
       Walk(84,"DDDDRRURRRRRRRRRRRDD");Snapshot("sewer2");
       Walk(85,"DDLLLDLLLLUULLLLLLLLLLLLDDD");Snapshot("sewer3");
       Walk(86,"DDDDRRUUUURRRRRR");Snapshot("rescue");
       Keys("R");Until(()=>Num("npc_active")!=0,"Sewer platform "+Status(),240);Keys("");
       int pages=0;
       for(int i=0;Num("scene_phase")==1;i++){
        Assert(i<2800,"Rescue trigger "+Status());
        if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
         Idle(3);StoryShot("rescue-intro-"+pages++);PageButton();
        }else JourneyFrame();
       }
       Assert(Num("scene_formation",2)==401,"Sewer F7");
       Battle(false);AltarEvent("rescue-end");Snapshot("rescued");
       Assert((PartyByte(40)&128)!=0,"Sewer rescue switch");
       // A paired timing comparison ends after the same field snapshot.
       // All controls and gameplay through this marker remain unchanged.
       if(amurJourney&&(meleeAudit||c.TryGetProperty("stopAtRescue",out var stopAtRescue)&&stopAtRescue.GetBoolean()))return;
       if(amurJourney)recover?.Invoke();
       else{
        SewerMedicine();recover=SewerMedicine;
        // The Hunter has no Run. Free the hands and helm, then use the
        // ordinary job screen for a second Escape command in the lower sewers.
        Tap("SDDADDDADDAABDDDADDDADDDDAAB");
        Assert(PartyByte(448)==8,"Second sewer thief "+Status());
       }
       // Verify the event stays consumed when crossing the trigger again.
       Walk(86,"LLLLLLRR");
       Assert((PartyByte(40)&128)!=0,"Repeat crossing");
       if(amurJourney)Snapshot("rescue-repeat");
       if(amurJourney){
        // At (11,3), use the open south row. The northern approach
        // shares the elder patrol and can push a villager down the
        // single-file east passage, trapping them at the stair.
        Walk(86,"DDRRR");
       }else Walk(86,new string('R',16-((F(0)+7)&63)));
       // Leave both the north approach and the one-cell passage free.
       // Walking into an elder changes their AF97 movement and can
       // push them all the way to the stair where they cannot turn.
       Keys("");
       bool InAisle(int i){
        uint at=Addr("object_part1")+16u*(uint)i;
        if(Core.GetMemoryValue(7,at)==0)return false;
        // Include each elder's in-flight destination, and the approach
        // from the west, before committing to the one-cell passage.
        for(uint cell=2;cell<=4;cell+=2){
         int x=Core.GetMemoryValue(7,at+cell),y=Core.GetMemoryValue(7,at+cell+1);
         // The south route crosses y=5 before turning at (21,5).
         // Waiting for the entire room east of x=15 to empty can
         // deadlock the controller even with the path already clear.
         if(amurJourney){
          if((x>=15&&x<=21&&y==5)||(x==21&&y>=3&&y<=4)||
             (x==22&&y==3)||(x==23&&y>=3&&y<=7))return true;
         }else if(x>=16||x==15&&y<=6)return true;
        }
        return false;
       }
       // A free aisle for one frame can still admit a moving elder
       // from behind the party during the fourteen-step approach.
       int clearFrames=0;
       for(int wait=0;wait<=3600;wait++){
        clearFrames=Enumerable.Range(0,4).Any(InAisle)?0:clearFrames+1;
        if(clearFrames>=(amurJourney?120:1))break;
        if(wait==3600)throw new Exception("Sewer aisle "+Status()+" actors="+Bytes("object_part1",64));
        JourneyFrame();
       }
       Walk(86,amurJourney?"RRRRRRRUURRDDDD":"RDDRRRRUURRDDDD");
       Snapshot("sewer4");
       // The thief can be disabled before Escape fires. Once past the
       // elders, use the ordinary field menus for a second trained thief.
       if(amurJourney){
        Tap("SDDAADDAABDDDAADDDDAAB");
        Assert(PartyByte(256)==8,"Lower sewer thief "+Status());Snapshot("sewer-thief");
        // Enter the confusion packs with the wounded party restored using
        // the learned Cure command. Leave the measured rescue input intact.
        // Both thieves can lose their turn to confusion. Top off the
        // whole party on entry, just as we do between encounters.
        Tend(100);
        // A second 286 can disable both thieves. Use the same learned
        // Cure between lower-floor encounters, while MP remains.
        // Separate input-only replay after rescue. Keep the unpaused
        // route available, including legitimate losses to confusion.
        bool pauseAfterCure=c.TryGetProperty("sewerPause",out var pause)&&pause.GetBoolean();
        recover=()=>{Tend(100);if(pauseAfterCure)Idle(60);};
       }
       Walk(89,"DDDDLLUULLDDDLLLLLLLLLLLLLLLLLLLDDDDDDDDDDDDDDDRRRRRRU");Snapshot("delilah");
       Keys("U");Until(()=>Num("npc_active")!=0,"Shoes trigger "+Status(),240);Keys("");
       AltarEvent("shoes");Snapshot("shod");
       Assert((PartyByte(37)&4)!=0&&F(24)==0,"Shoes FA 00 "+Status());
       if(amurJourney){
        // A confused party can lose Arc even on a winning round.
        // The spring cures KO. The inn on its own only refills HP/MP.
        Walk(0,"UULULLLLLLUUULLLUUULUU");Snapshot("rescue-shop");
        Walk(5,"DD");Snapshot("rescue-town");
        Walk(79,"DDRDDLLLLDDDDDDDRRU");Snapshot("rescue-spring");
        Walk(7,"UUUUU");Speak("rescue-raise",'U');Snapshot("rescue-raised");Walk(7,"DDDDD");
        Walk(79,"DLLUUUUURRRURUUULUU");Walk(5,"UUUU");Snapshot("rescue-desk");
        Tap("UAAA");AltarEvent("rescue-inn");Snapshot("rescue-rested");
        Assert(F(24)==79&&Enumerable.Range(0,4).All(i=>(PartyByte(258+i*64)&192)==0),"Amur revival "+Status());
        Walk(79,"DDRDDDRRRDDDRRRRRRDRDDDD");
       }else Walk(0,"DD");
       Snapshot("amur-out");
       if(amurJourney){Walk(255,"D");CampaignSave();}
       Walk(255,amurJourney?marsh[1..]:marsh);Snapshot("swamp");
       Walk(255,"UUULUU");Snapshot("goldor");
       Assert(F(24)==91,"Goldor's mansion "+Status());
      }
     if(miniRoute.TryGetProperty("aria",out _)){
      recordingBoundary=true;
      bool wreck=miniRoute.TryGetProperty("wreck",out _);
      if(miniRoute.TryGetProperty("dark",out var voyage)){
       Snapshot("air");
       string Pick(int id){
        int slot=Enumerable.Range(0,32).FirstOrDefault(j=>PartyByte(192+j)==id&&PartyByte(224+j)>0,-1);
        Assert(slot>=0,"Missing supply "+id+" "+Bytes("ff3_game_state",256));
        return new string('D',slot/2)+(slot%2==1?"R":"");
       }
       void Restore(){
        for(int i=0;i<4;i++){
         int off=268+64*i;
         uint hp=PartyByte(off)+256*PartyByte(off+1),max=PartyByte(off+2)+256*PartyByte(off+3);
         if(darkCampaign){
          void Use(int id){
           string mark=entries.Count+"-"+i+"-"+id;
           StoryShot("use-"+mark);Tap("SA"+Pick(id)+"AA"+new string('D',i)+"ABB");StoryShot("used-"+mark);
          }
          // A033 rejects stone and leaves the target selector open.
          if((PartyByte(off-10)&64)!=0){
           if(!miniRoute.TryGetProperty("earthRoad",out _))continue;
           Use(170);
           Assert((PartyByte(off-10)&64)==0,"Stone after Gold Needle");
          }
          if((PartyByte(off-10)&128)!=0){Use(169);hp=PartyByte(off)+256*PartyByte(off+1);}
          if(tendingWeapons){
           if((PartyByte(off-10)&32)!=0)Use(171);
           if((PartyByte(off-10)&4)!=0)Use(174);
          }
          if(climbing){
           // Keep four Elixirs for the summit. Leave the previous itinerary intact.
           int Stock(int id){
            int pos=Enumerable.Range(0,32).FirstOrDefault(j=>PartyByte(192+j)==id,-1);
            return pos<0?0:(int)PartyByte(224+pos);
           }
           if(hp>0&&(topOff?hp<max:hp*5<max*3)){
            if(Stock(168)>(topOff?0:4))Use(168);
            else for(int n=0;n<8&&hp*4<max*3&&Stock(167)>0;n++){
             Use(167);hp=PartyByte(off)+256*PartyByte(off+1);
            }
           }
          }else if(hp>0&&(tendingWeapons?hp<max:hp*4<max*3))Use(168);
          continue;
         }
         for(int j=0;j<8&&hp>0&&hp+200<max;j++){
          int item=new[]{167,166}.FirstOrDefault(id=>Enumerable.Range(0,32).Any(k=>PartyByte(192+k)==id&&PartyByte(224+k)>0));
          if(item==0)break;
          Tap("SA"+Pick(item)+"AA"+new string('D',i)+"ABB");
          var changed=PartyByte(off)+256*PartyByte(off+1);
          if(changed<=hp)break;
          hp=changed;
         }
        }
       }
       void Fly(string path){
        // Lower case marks a blocked direction and a separate A edge.
        // Sample all three real steps. Do not edit field or collision RAM.
        for(int index=0;index<path.Length;index++){
         char key=path[index];
         if(char.IsUpper(key)){
          int start=index;
          while(index+1<path.Length&&char.IsUpper(path[index+1]))index++;
          Walk(255,path[start..(index+1)]);continue;
         }
         Keys("");
         Until(()=>Num("world_jump")==0&&F(5)==0,"Wait for ride",360);
         int steps=F(28)|(F(29)<<8),originSteps=steps;
         MenuKey(char.ToUpperInvariant(key));
         Assert(steps==(F(28)|(F(29)<<8))&&F(5)==0,"Expected ridge "+Status());
         string prior=Bytes("field",80);
         Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
         Until(()=>Num("world_jump")!=0,"A at ridge",100);Keys("");
         for(int j=0;Num("world_jump")!=0;j++){
          Assert(j<340,"Stalled jump "+Status());JourneyFrame();
          int next=F(28)|(F(29)<<8);
          if(next==steps)continue;
          var after=Bytes("field",80);
          commands.Add(new{before=prior,after,speed=1,jump=Num("world_jump"),oam=Mem(44,0,160)});
          steps=next;prior=after;
         }
         Assert(steps==originSteps+3,"Short ridge "+Status()+" "+Bytes("field",80));
         Idle(5);
         // C6F7 is also reached by the last step of a successful lift.
         if(F(10)==32||Num("scene_phase")!=1){Battle(false);recover?.Invoke();}
        }
       }
       void Cabin(){
        Press(new Audit.Buttons{B=1});
        Until(()=>F(24)==180&&Num("story_transition")==0,"Flying cabin",600);
       }
       void Challenge(string name,uint formation){
        if(formation==382){
         uint actor=Addr("object_part1")+(uint)(16*Enumerable.Range(0,12).First(j=>Core.GetMemoryValue(7,Addr("object_part1")+(uint)(16*j))==147));
         // E3F1 reserves a destination before EA35 can address the visible NPC there.
         uint Cell(uint axis)=>(Core.GetMemoryValue(7,actor+4+axis)+(Core.GetMemoryValue(7,actor+6+axis)>=8?1u:0u))&63;
         for(int t=0;Num("npc_active")==0;t++){
          Assert(t<6000,"Shinobi in reach "+Status());
          if(Cell(0)==27&&Cell(1)==5&&Core.GetMemoryValue(7,actor+2)==27&&Core.GetMemoryValue(7,actor+3)==5){
           if(F(4)!=8){Keys("U");Until(()=>F(4)==8,"Face the Shinobi",30);}
           Press(new Audit.Buttons{A=1});
          }else Idle(1);
         }
        }else{
         MenuKey('U');Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
        }
        Until(()=>Num("npc_active")!=0,name+" activation "+Status(),220);Keys("");
        int page=0;
        for(int i=0;Num("scene_phase")==1;i++){
         Assert(i<3200,name+" approach "+Status());
         if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
          Idle(3);StoryShot(name+"-text-"+page++);PageButton();
         }else JourneyFrame();
        }
        Assert(Num("scene_formation",2)==formation,name+" F7 "+Status());
        Battle(false);AltarEvent(name+"-end");StoryShot(name+"-award");
       }
       bool manorKeys=miniRoute.TryGetProperty("manorKeys",out _);
       if(miniRoute.TryGetProperty("earthRoad",out var road)){
        recover=Restore;
        if(road.GetProperty("mode").GetString()=="cross"){
         Assert(PartyByte(386)==64,"Refia stone");
         Tap("SA"+Pick(170)+"AADDABB");Snapshot("soft");
         Assert(PartyByte(386)==0&&Num("field_menu_phase")==0,"Gold Needle "+Status());
         Restore();
        }
       }else if(manorKeys){
        if(miniRoute.TryGetProperty("fromCave",out _))
         Assert(F(24)==255&&F(79)==0&&F(23)==3,"Fang landing "+Status());
        else{
         Assert(F(24)==255&&F(79)==6&&F(23)==3,"Manor air "+Status());
         Enterprise(0);Snapshot("parked");
        }
        // A return visit with switch 76 set is a check of the carried
        // party and bag. Leave even the last potion exactly as saved.
        if((PartyByte(41)&16)==0)Restore();
        if(darkCampaign){
         // Replace one Ashura on each of the first two fighters. The
         // removal message owns a separate A before opening EQUIP_BAG.
         for(int i=0;i<2;i++){
          int blade=52-i,hand=515+64*i;
          Tap("SDDA"+new string('D',i)+"AA");
          Assert(PartyByte(hand)==0&&Num("field_menu_message")==0x6e,"Remove Ashura "+i+" "+Status());
          Tap("AA"+Pick(blade)+"ABB");
          Assert(PartyByte(hand)==blade&&PartyByte(hand+2)==47&&Num("field_menu_phase")==0,"Ready swords "+i+" "+Status());
          StoryShot("blade-"+i);
         }
        }
        recover=Restore;
        Snapshot("ready");
       }else if(miniRoute.TryGetProperty("shore",out _)){
        Assert(F(24)==255&&F(79)==0&&F(23)==3,"Resumed shore "+Status());
        recover=Restore;
       }else{Cabin();Snapshot("cabin");}
       foreach(var leg in voyage.EnumerateArray()){
        string name=leg.GetProperty("name").GetString()!;
        string path=leg.GetProperty("path").GetString()!;
        byte map=leg.GetProperty("map").GetByte();
        File.AppendAllText(Text("output")+".progress",name+" "+frames+" "+string.Join(",",Enumerable.Range(0,4).Select(i=>PartyByte(268+i*64)+256*PartyByte(269+i*64)))+"\n");
        if(map==255&&F(79)==7)Fly(path);else Walk(map,path);
        if(name is "shinobi" or "fang" or "kotetsu")StoryShot(name+"-arrival");
        switch(name){
         case "south-wind":
          Until(()=>Num("npc_active")==0&&F(5)==0&&(PartyByte(47)&1)==0,"Leave wind "+Status(),720);break;
         case "fang1":case "fang2":case "fang3":case "fang4":
          Until(()=>Num("npc_active")==0&&F(19)==0,"Statue "+Status(),600);break;
         case "launch":Enterprise(6);break;
         case "wind":
          Until(()=>Num("npc_active")==0&&F(5)==0&&(PartyByte(47)&1)!=0,"Wind corridor "+Status(),720);
          break;
         case "parked":Snapshot("overhead");Enterprise(0);break;
         case "summons":
          StoryShot("portal-approach");Keys("D");
          Until(()=>Num("npc_active")!=0,"Mansion portal "+Status(),180);
          Assert(Num("npc_event")==85,"Portal event 85 "+Status());
          AltarEvent("portal");
          Assert(F(24)==105,"Portal destination "+Status());break;
         case "duel":{
          if(darkCampaign)Restore();
          StoryShot("duel-approach");Keys("U");
          Until(()=>Num("npc_active")!=0,"Final chamber "+Status(),180);Keys("");
          Assert(Num("npc_event")==106,"Doga and Une trigger "+Status());
          // The two F7 calls share one event and permit no player movement
          // or healing between them. Let the engine resume its own PC.
          int page=0;
          foreach(int id in new[]{363,384}){
           for(int i=0;Num("scene_phase")==1;i++){
            Assert(i<3200,"Event 106 before "+id+" "+Status());
            if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
             Idle(3);StoryShot("duel-text-"+page++);PageButton();
            }else JourneyFrame();
           }
           Assert(Num("scene_formation",2)==id,"Expected duel "+id+" "+Status());
           StoryShot("dispatch-"+id,new{resume=Num("scene_event_resume",2),script=Num("scene_event_id"),world=Num("scene_event_world")});
           Battle(false);
          }
          AltarEvent("duel-end");
          Assert((PartyByte(41)&16)!=0,"Duel complete "+Status());break;
         }
         case "key-195":case "key-196":{
          if(miniRoute.TryGetProperty("fullBag",out _)&&(PartyByte(38)&192)==0){
           // Put two distinct weapons back in the bag. F6 must stop
           // before either NPC is consumed. Use #4 in the older party.
           const int member=3,hand=515+64*member;
           string select="SDDA"+new string('D',member)+"AA";
           int first=(int)PartyByte(hand),second=(int)PartyByte(hand+2);
           Assert(first!=second&&Enumerable.Range(0,32).Count(j=>PartyByte(192+j)==0)==2,"Two open slots");
           Tap(select+"ADAABB");
           Assert(Enumerable.Range(0,32).All(j=>PartyByte(192+j)!=0)&&PartyByte(hand)==0&&PartyByte(hand+2)==0,"Full equipment bag "+Status());
           StoryShot("full");Speak("refused",'U');StoryShot("still-full");
           Tap(select+Pick(first)+"ADA"+Pick(second)+"ABB");
           Assert(PartyByte(hand)==first&&PartyByte(hand+2)==second,"Restored both weapons "+Status());
           StoryShot("retry");
          }
          Speak(name,'U');
          Assert((PartyByte(38)&(name=="key-195"?64:128))!=0,"Key "+name+" "+Status());
          string once=Bytes("ff3_game_state",1024);MenuKey('A');
          Assert(F(19)==0&&Num("npc_active")==0&&Bytes("ff3_game_state",1024)==once,"Repeat "+name);break;
         }
         case "walk-through":
          Assert(F(24)==57&&Num("npc_active")==0,"Portal inactive "+Status());break;
         case "cleared":
          Assert(F(24)==121&&Num("npc_active")==0&&Num("scene_phase")==1,"Duel already complete "+Status());break;
         case "summon":MenuKey('L');Tap("B"+Pick(153)+"A");AltarEvent(name);break;
         case "vault":
          MenuKey('U');MenuKey('A');
          Assert(Num("field_menu_phase")==18,"Storage owner "+Status());StoryShot("storage");
          Tap("A"+Pick(167)+"A");StoryShot("deposit");
          Tap("BRA");StoryShot("withdraw-list");Tap("A");StoryShot("withdraw");
          if(darkCampaign){
           foreach(int id in new[]{115,110,106,102,98,94,88,72,69,49}){
            Tap("BA"+Pick(id)+"A");StoryShot("store-"+id);
           }
          }
          Tap("BB");break;
         case "blades":case "mail":{
          bool blades=name=="blades";
          MenuKey('U');Counter(name,blades?7u:8u);
          Tap(blades?"ARAAA":"ARAA");StoryShot(name+"-bought");Tap("BBB");
          if(!blades){
           for(int i=0;i<4;i++){
            string who=new string('D',i);
            Tap("SDDA"+who+"ADDAABDDDA"+who+"A"+new string('D',7)+"AAB");
            int k=512+64*i;
            Assert(PartyByte(256+64*i)==14,"Change to Mystic Knight "+i+" "+Status());
            Tap("SDDA"+who+"AA"+Pick(47)+"ABB");
            Tap("SDDA"+who+"ADA"+Pick(47)+"AURDA"+Pick(131)+"ABB");
            Assert(PartyByte(k+1)==131&&PartyByte(k+3)==47&&PartyByte(k+5)==47,"Dark gear "+i+" "+Status());
           }
          }
          break;
         }
         case "depart":case "restart":
          Press(new Audit.Buttons{A=1});
          Until(()=>Num("text_visible")!=0,"Helm message",360);
          Assert(Num("npc_event")==163&&Num("npc_text_id",2)==953,"Helm switch");
          Idle();StoryShot(name+"-helm");Press(new Audit.Buttons{A=1});
          Until(()=>F(24)==255&&Num("story_transition")==0,"CB FD takeoff",600);
          Assert(F(79)==7,"Invincible active");break;
         case "pass":case "ridge":
          Snapshot(name+"-flight");Cabin();Snapshot(name+"-cabin");
          Keys("L");Until(()=>Num("npc_active")!=0,"Ladder",140);Keys("");
          Assert(Num("npc_event")==91,"5B ladder");
          Until(()=>Num("cabin_hidden")==1,"C9 hide",180);
          Until(()=>F(24)==255&&Num("story_transition")==0,"CE FD landing",600);
          Assert(F(79)==0,"Disembark "+Status());break;
         case "ship":case "reboard":
          Press(new Audit.Buttons{A=1});
          Until(()=>F(24)==180&&Num("story_transition")==0,"Gate zero",600);break;
         case "revive":Speak(name,'U');Restore();recover=Restore;break;
         case "shinobi":Challenge(name,382);Restore();break;
         case "coffer":{
          uint cell=Addr("map_workspace")+13*32+15;
          Assert(Core.GetMemoryValue(7,cell)==124,"Closed "+name);
          Speak(name,'U');Assert(Core.GetMemoryValue(7,cell)==125,"Opened "+name+" "+Status());
          string once=Bytes("ff3_game_state",1024);MenuKey('A');
          Assert(F(19)==0&&Bytes("ff3_game_state",1024)==once,"Already open "+name);break;
         }
         case "kotetsu":Speak(name,'U');break;
         case "fang":Challenge(name,388);break;
        }
        Snapshot(name);
       }
       if(miniRoute.TryGetProperty("earthRoad",out var trip)){EarthSeals(trip);return;}
       if(darkCampaign){
        recover=null;Restore();StoryShot("exit-ready");
        Tap("SA"+Pick(176)+"AA");
        Assert(Num("field_menu_message")==0x65,"Cave Escape "+Status());
        MenuKey('A');Until(()=>Num("story_transition")==0&&Num("story_world")==1,"Cave exit",600);
        Snapshot("shore");CampaignSave();
       }
       done=true;return;
      }
      if(miniRoute.TryGetProperty("une",out var legs)){
       // AE5C resumes the actual Lute route. Only button input from here,
       // including healing, the guest trigger and the whole cabin event.
       Snapshot("air");
       if(miniRoute.TryGetProperty("supplies",out _)){
        void Restore(){
         void Use(int id,int member){
          int slot=Enumerable.Range(0,32).FirstOrDefault(j=>PartyByte(192+j)==id&&PartyByte(224+j)>0,-1);
          string item=entries.Count+"-"+member+"-"+id;
          if(uneJourney)StoryShot("use-"+item);
          if(slot>=0)Tap("SA"+new string('D',slot/2)+(slot%2==1?"R":"")+"AA"+new string('D',member)+"ABB");
          if(uneJourney)StoryShot("used-"+item);
         }
         for(int i=0;i<4;i++){
          int off=256+64*i;
          if((PartyByte(off+2)&128)!=0)Use(169,i);
          uint hp=PartyByte(off+12)+256*PartyByte(off+13);
          // Before descending to the lower chambers, restore the
          // party through the ordinary item and target menus.
          var max=PartyByte(off+14)+256*PartyByte(off+15);
          if(uneJourney){
           if(hp>0&&hp<max&&(hp*4<max*3||F(24) is 173 or 177 or 178))Use(168,i);
          }else if(F(24)==177){
           for(int j=0;j<4&&hp>0&&hp<max;j++){
            Use(167,i);uint after=PartyByte(off+12)+256*PartyByte(off+13);
            if(after<=hp)break;
            hp=after;
           }
          }else if(hp>0&&(hp*2<max||F(24)==173&&hp<max))Use(167,i);
         }
        }
        recover=Restore;
       }
       foreach(var leg in legs.EnumerateArray()){
        string name=leg.GetProperty("name").GetString()!;
        var path=leg.GetProperty("path").GetString()!;
        Walk(leg.GetProperty("map").GetByte(),path);
        if(leg.TryGetProperty("chest",out var chest)){
         uint cell=Addr("map_workspace")+chest.GetProperty("y").GetUInt32()*32+chest.GetProperty("x").GetUInt32();
         Assert(Core.GetMemoryValue(7,cell)==124,"Closed "+name);
         Snapshot(name+"-before");Speak(name,chest.GetProperty("key").GetString()![0]);
         Assert(Core.GetMemoryValue(7,cell)==125,"Open "+name+" "+Status());
         string once=Bytes("ff3_game_state",1024);MenuKey('A');
         Assert(F(19)==0&&Bytes("ff3_game_state",1024)==once,"Already open "+name);
        }
        switch(name){
         case "shop":{
          MenuKey('U');Counter("ruins-items",9);Tap("RARA");
          int cursor=0;
          foreach(int id in new[]{175,174,170,138,114,68,41,40,30}){
           int slot=Enumerable.Range(0,32).First(k=>PartyByte(192+k)==id);
           Tap(new string(slot<cursor?'U':'D',Math.Abs(slot-cursor))+"AA");
           cursor=slot;Assert(PartyByte(192+slot)==0,"Sale "+id+" "+Status());StoryShot("sold-"+id);
          }
          Tap("BBB");break;
         }
         case "une-land":case "ruins-land":Enterprise(0);break;
         case "nautilus":Enterprise(6);break;
         case "awake":{
          MenuKey('R');Snapshot("asleep");
          int index=Enumerable.Range(0,32).First(j=>PartyByte(192+j)==162&&PartyByte(224+j)>0);
          MenuKey('B');Assert(Num("field_menu_phase")==6,"Lute picker "+Status());
          Tap(new string('D',index/2)+(index%2==1?"R":""));StoryShot("offer");
          MenuKey('A');AltarEvent("awake");break;
         }
         case "join":
          Speak("join",'D');
          Assert(PartyByte(11)==8&&(PartyByte(39)&2)!=0,"Une guest "+Status());break;
         case "passage":
          Keys("D");Until(()=>Num("npc_active")!=0,"Passage trigger "+Status(),240);
          AltarEvent("passage");
          Assert((PartyByte(39)&3)==3,"Boulders "+Status());
          break;
         // $7D68 disables Escape. Reuse the trained Saronia jobs and
         // the actual lances from the party bag before the lower floors.
         case "third":if(uneJourney)Snapshot("gear-before");EquipDragoons();break;
         case "flight":
          Press(new Audit.Buttons{A=1});
          Until(()=>Num("text_visible")!=0,"Helm message",360);
          Assert(Num("npc_event")==163&&Num("npc_text_id",2)==953,"Helm switch");
          Idle();StoryShot("takeoff");Press(new Audit.Buttons{A=1});
          Until(()=>F(24)==255&&Num("story_transition")==0,"CB FD takeoff",600);
          Assert(F(79)==7,"Invincible active");break;
         case "claim":
          Speak("claim",'R');
          Assert(PartyByte(11)==0&&(PartyByte(40)&16)!=0&&(PartyByte(43)&128)!=0,"Invincible "+Status());
          break;
        }
        Snapshot(name);
       }
       if(uneJourney){recover=null;CampaignSave();}
       done=true;return;
      }
      if(miniRoute.TryGetProperty("underwater",out _)){Underwater();done=true;return;}
      if(miniRoute.TryGetProperty("doga",out _)){Doga();done=true;return;}
      if(miniRoute.TryGetProperty("garuda",out _)){Garuda();done=true;return;}
      if(miniRoute.TryGetProperty("saronia",out _)){Saronia();done=true;return;}
      if(miniRoute.TryGetProperty("goldor",out _)){Goldor();done=true;return;}
      if(miniRoute.TryGetProperty("townStart",out _)){Walk(255,"U");Snapshot("town-start");Walk(0,"UULULLLLLLUUULLLUUULUU");Amur();done=true;return;}
      if(!krakenJourney){
      if(wreck){Snapshot("flood");Walk(255,"DRRRRUULD");}
      else{
      if(!ariaJourney){Snapshot("edge");Walk(255,"R");}
      Snapshot("flood");
      Walk(255,"DL"+new string('D',97)+new string('L',116));Snapshot("wreck-air");
      Enterprise(3);Snapshot("wreck-sea");
      Walk(255,"LD");}
      Snapshot("deck");
      Walk(63,"DDDDDRRDDDDDLLLL");Walk(64,"DDDRRDDRRRRRRRRRRRRRR");Snapshot("cabin");
      Walk(65,"DDDDDDRRDRRRRURRRRRR");Speak("elder",'R');
      Walk(65,"URRRDDRRUUR");Speak("sick",'R');
      MenuKey('B');Assert(Num("field_menu_phase")==6,"Wreck picker "+Status());
      uint remedy=ariaJourney?miniRoute.GetProperty("aria").GetUInt32():166u;
      int potion=Enumerable.Range(0,32).First(i=>PartyByte(192+i)==remedy&&PartyByte(224+i)>0);
      Tap(new string('D',potion/2)+(potion%2==1?"R":""));StoryShot("offer",new{pick=Num("field_menu_pick")});
      MenuKey('A');AltarEvent("aria");Snapshot("joined");
      Walk(65,"DLLUULLLDLLLLLLDLLLLULLUUUUUU");Snapshot("lower");
      Walk(64,"LLLLLLLLLLLLLLUULLUUU");Walk(63,"RRRRUUUUULLUUUUUU");Snapshot("outside");
      Walk(255,"UR");Snapshot("aboard");
      Walk(255,new string('D',98)+new string('R',30)+new string('U',9));Snapshot("temple");
      if(ariaJourney){
       // A8BC can give this party a zero Run chance. Unequip Arc and
       // spend real capacity on Thief before the temple springs.
       Tap("SDDADADDAABDDDADADDDDAAB");
       Assert(PartyByte(320)==8,"Temple Thief "+Num("field_menu_message")+" "+Status());
      }else{
       // Remove the Monk's gear and change to Thief via the field menu.
       // Its third command requests Escape, checked by A954 like Run.
       Tap("SDDAADDAABDDDAADDDDAAB");
       Assert(PartyByte(256)==8,"Temple job "+PartyByte(256)+" "+Num("field_menu_phase")+" "+Num("field_menu_message")+" "+Status());
      }
      Snapshot("thief");
      Walk(66,"UUUUURRRRRRRRRDRR");Speak("revive",'R');if(ariaJourney)Snapshot("revived");
      Walk(66,"UU");Speak("restore",'R');Snapshot("rested");
      Walk(66,"D"+new string('L',11)+new string('U',18));Walk(163,"UUUU");Speak("shard",'U');Snapshot("blessed");
      Walk(163,"DDDDDD");Walk(66,new string('D',23));Snapshot("island");
      if(ariaJourney){Walk(255,"D");CampaignSave();}
      }
      void Supply(){
       for(int i=0;i<4;i++){
        uint hp=PartyByte(268+64*i)+256*PartyByte(269+64*i);
        if(hp==0&&PartyByte(233)>0)Tap("SADDDDRAA"+new string('D',i)+"ABB");
        if(hp+100<PartyByte(270+64*i)+256*PartyByte(271+64*i)&&PartyByte(235)>0)
         Tap("SADDDDDRAA"+new string('D',i)+"ABB");
       }
      }
      recover=()=>{if(wreck)Supply();else Tend(krakenJourney?(F(24) is 70 or 71?90:70):ariaJourney?75:95);};
      Walk(255,ariaJourney?"RRUUUUURRU":"DRRUUUUURRU");Snapshot("cave");
      Walk(67,"DDDDLDDDDDDDDLDLDDDDDDDDDDLLLLLUU");Snapshot("door");
      Keys("U");Until(()=>Num("npc_active")!=0,"Seal "+Status(),240);Keys("");AltarEvent("seal");Snapshot("open");
      Walk(67,"UUUUUU");Snapshot("passage");
      Walk(81,"UUUULLUULLLLLLLLLLLLLLLLLDDD");Snapshot("bridge");
      Walk(82,"DDLLLDDDDDLLLLLLLLLLDLLDD");Snapshot("water2");
      Walk(69,"DDDDDDDDDLLLULLLLLLULLUULLLLLUUUULLLLLLLLLLDDDDDDDDDDDLLDLDDDDDDRRRDD");Snapshot("water3");
      Walk(70,"DDDDRRRRRRRUURRRRDDLDDDDLLDLDDLDDDDDDDRDRRRRURRUUUUURRDRDDRRRRDD");Snapshot("water4");
      Walk(71,"DDDDDDDDRDRRRUURURUURRUURRRRRDRRRRDRRDRDRDRRRDDRDDDDDDLDDDLDLDDLDLDLLLLLLLULLLULUUUUUU");Snapshot("sanctum");
      if(miniRoute.TryGetProperty("kraken",out _)){
       if(krakenJourney){
        // Return the Thief to his trained job through the menu. Put the
        // two pieces removed at the temple back on from their live slots.
        Tap("SDDDDDADADDAAB");
        Assert(PartyByte(320)==4,"Restore Arc "+Status());
        Tap("SDDADAR");
        for(int piece=0;piece<2;piece++){
         int id=piece==0?98:115;
         int slot=Enumerable.Range(0,32).First(i=>PartyByte(192+i)==id&&PartyByte(224+i)>0);
         Tap((piece==0?"A":"DA")+new string('D',slot/2)+(slot%2==1?"R":"")+"A");
         Assert(PartyByte(576+piece)==id,"Arc armour "+Status());
        }
        Tap("BB");Snapshot("mage");
       }else if(wreck){
        Supply();
        // Change the thief back to the party's trained bare-handed Monk.
        Tap("SDDDDDAADAAB");Assert(PartyByte(256)==2,"Monk restored "+Status());
        // Restore the Monk's original head and body pieces from the bag.
        Tap("SDDAAR");
        for(int piece=0;piece<2;piece++){
         int id=piece==0?103:121;
         int slot=Enumerable.Range(0,32).First(i=>PartyByte(192+i)==id);
         Tap((piece==0?"A":"DA")+new string('D',slot/2)+(slot%2==1?"R":"")+"A");
         Assert(PartyByte(512+piece)==id,"Monk equipment "+Status());
        }
        Tap("BB");
       }else for(int i=0;i<4;i++){
        uint hp=PartyByte(268+64*i)+256*PartyByte(269+64*i);
        if(hp==0||hp+120>PartyByte(270+64*i)+256*PartyByte(271+64*i)||PartyByte(227)==0)continue;
        Assert(PartyByte(195)==166,"Potion stack");
        Tap("SADRAA"+new string('D',i)+"ABB");
       }
       Walk(218,"UUUUU");Snapshot("altar");
       if(krakenJourney){MaybeRest();Idle(1);StoryShot("challenge");}
       File.AppendAllText(Text("output")+".progress","HP "+string.Join(",",Enumerable.Range(0,4).Select(i=>PartyByte(268+i*64)+256*PartyByte(269+i*64)))+"\n");
       Keys("U");Until(()=>Num("npc_active")!=0,"Water platform "+Status(),240);Keys("");
       int waterPages=0;
       for(int t=0;Num("scene_phase")==1;t++){
        Assert(t<3200,"Water approach "+Status());
        if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){Idle(3);StoryShot("water-intro-"+waterPages++);PageButton();}
        else JourneyFrame();
       }
       Assert(Num("scene_formation",2)==359,"F7 Kraken");
       Battle(false);AltarEvent("water-end",Snapshot);Snapshot("amur");
       Assert(F(23)==3&&F(24)==79,"FB 1D and inn door "+Status());
       Tap("SDDDDDA"+new string('D',Enumerable.Range(0,4).First(i=>(PartyByte(258+i*64)&192)==0))+"A");Assert(Num("field_menu_phase")==3,"Water jobs");
       Tap("DDDDDDDD");Assert(Num("field_menu_pick")==16,"Seventeen jobs");StoryShot("jobs17",new{pick=Num("field_menu_pick"),actor=Num("field_menu_actor")});Tap("BB");
       Snapshot("returned");
       if(krakenJourney){
        recover=null;
        Walk(79,"DDRDDDRRRDDDRRRRRRDRDDDD");Snapshot("amur-out");
        Walk(255,"D");CampaignSave();
       }
       if(miniRoute.TryGetProperty("amur",out _))Amur();
      }
      done=true;return;
     }
     if(argusJourney||miniRoute.TryGetProperty("argus",out _)){
      bool heal=!argusJourney&&miniRoute.GetProperty("heal").GetBoolean();
      Snapshot("released");
      // The inherited leader can leave Hein on 13 HP, below one
      // ordinary hit. Use a carried Potion before boarding, keeping
      // the remaining stock for Aria. Leave --no-cure unchanged.
      if(heal&&PartyByte(268)+256*PartyByte(269)<30){
       int slot=Enumerable.Range(0,32).First(j=>PartyByte(192+j)==166&&PartyByte(224+j)>1);
       uint count=PartyByte(224+slot);
       Tap("SA"+new string('D',slot/2)+(slot%2==1?"R":"")+"AAABB");
       Assert(PartyByte(224+slot)+1==count&&PartyByte(268)+256*PartyByte(269)>=90,"Argus Potion");
      }
      Walk(255,"RRRRDDDDDDDDDDDDDDDDDRRRRRRRRRRRRRURURRU");Snapshot("ship");
      MenuKey('A');Snapshot("before-upgrade");
      Walk(255,new string('U',27)+"L");Snapshot("harbor");
      Walk(255,"LLLLLLL");Snapshot("argus");
      Walk(78,"UU");Snapshot("stairs");
      Walk(83,"UUUUUUUUUU");Snapshot("hall");
      Walk(82,"UUUU");Snapshot("throne");
      Walk(81,"UURRDRRR");Snapshot("king");
      Speak("wheel",'R');Snapshot("gift");
      Speak("reminder",'R');Snapshot("repeat");
      if(heal)Tend(70);
      Walk(81,"ULLLLLDD");Walk(82,"DDDD");Walk(83,new string('D',10));Walk(78,"DDDD");
      Snapshot("coast");Walk(255,"DRURRRRRR");Snapshot("board");
      Walk(255,new string('D',13)+new string('R',26));Snapshot("canaan");
      Walk(31,"UUUULUULUUUUUUUULLLLLUUUUUUULLU");Snapshot("home");
      Walk(33,"UUU");Speak("cid",'U');Snapshot("workshop");
      MenuKey('B');Assert(Num("field_menu_phase")==6,"Cid item");
      MenuKey('B');Snapshot("cancel");
      MenuKey('B');Assert(Num("field_menu_phase")==6,"Reopen Cid item");
      int gear=Enumerable.Range(0,32).First(i=>PartyByte(192+i)==156);
      Tap(new string('D',gear/2)+(gear%2==1?"R":""));StoryShot("offer");
      MenuKey('A');AltarEvent("upgrade");Snapshot("ready");
      Speak("pilot",'U');Snapshot("after");
      Walk(33,"DDDDD");Walk(31,"DDDDRRDDDDDDRDRRRRDDDDDDDDDRRDDD");Snapshot("port");
      Walk(255,"LLL");Snapshot("sea");
      Enterprise(4);Snapshot("lift");
      Enterprise(3);Snapshot("landed");
      Enterprise(4);Walk(255,"R");Enterprise(4);Snapshot("land-blocked");
      Walk(255,"ULURRRRRRRDRD"+new string('R',36));Snapshot("edge");
      recordingBoundary=true;
      Walk(255,"R");Snapshot("flood");
      recordingBoundary=false;
      if(argusJourney)CampaignSave();
      done=true;return;
     }
     if(heinJourney||miniRoute.TryGetProperty("castle",out _)){
      Snapshot("fire-exit");
      Walk(255,"DLLDDDDDDDDRRRUU");Snapshot("dwarves");
      Walk(85,"DDLLLLLLLLLLLDD");
      Walk(86,"DDLLLLLLDDD");Snapshot("keeper");
      Speak("vault-key",'D');Snapshot("opened");
      Walk(86,"RDRRRRRDD");Snapshot("passage");
      Walk(91,"DDDDDDDDDDD");if(heinJourney)Snapshot("spring-before");Speak("spring",'L');Snapshot("alive");
      Walk(91,"RRRURRR"+new string('D',18)+"R");Snapshot("cache");
      Speak("vault-loot",'U');Snapshot("treasure");
      Walk(91,"L"+new string('U',18)+"LLLDLLL"+new string('U',11));
      Walk(86,"UULLLLLUUUUUUULUUULLLLLLLLLLLUU");
      Walk(87,"UUUU");MenuKey('U');Counter("rest",2);
      Tap("A");MenuKey('A');Until(()=>Num("npc_active")!=0,"Rest",160);
      AltarEvent("sleep");Snapshot("supplied");
      Walk(87,"D");Walk(86,"DDRRRRRRRRRRRRRDDDDDDRRRRUU");
      Walk(85,"UURRRRRRRRRRRUU");if(heinJourney)Snapshot("embark");
      Walk(255,"DD");Snapshot("ship");
      if(!heinJourney)recover=()=>Tend(95);
      Walk(255,"DRRRRRRRRURURUUURRRRRRRRRRRRRRRRDRDRDR"+new string('D',49)+"LLLLLLDD");
      Snapshot("tokkul");
      void Trigger(string label,uint ev){
       Keys("U");Until(()=>Num("npc_active")!=0,label+" trigger "+Status(),240);Keys("");
       Assert(Num("npc_event")==ev,label+" selector");
       AltarEvent(label);Snapshot(label+"-done");
      }
      Trigger("capture",58);
      Walk(135,"UUUULLLL");Trigger("hole",73);
      Transform("tiny",true);Trigger("escape",72);Transform("human",true);
      Walk(136,"UUUULULLLLLLDDDDLLLLDDLLLDDLLLL");Snapshot("corridor");
      Walk(137,"LLLLUUUU");Snapshot("rooms");
      Walk(141,"UUULLLLLLLLLLLUUUUUUUUURRRRRRRRRRRU");Snapshot("upper");
      Walk(138,"UULLLLLLL");Walk(140,"LLLLUUU");Snapshot("ramp");
      Walk(142,"UURURRUUURRRRRRRRRRDDDDDRDDDDDDRRDDDRRUU");
      Walk(143,"UURRRUUUUULLLUU");Walk(139,"UUUUU");if(!heinJourney)Tend(100);Snapshot("approach");
      if(heinJourney)MaybeRest();
      MenuKey('U');Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
      Until(()=>F(19)!=0,"Hein contact",200);Keys("");
      for(int i=0;Num("scene_phase")==1;i++){
       Assert(i<1800,"Hein approach "+Status());
       if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){Idle(3);StoryShot("challenge");PageButton();}
       else JourneyFrame();
      }
      Battle(true);
      Until(()=>Num("text_visible")!=0&&F(19)==2,"Hein continuation",1200);
      FinishStory();Snapshot("released");
      if(heinJourney)CampaignSave();
      done=true;return;
     }
     if(fireJourney){
      Snapshot("outside");
      Walk(255,"DU");Snapshot("ice-cave");
      Walk(85,"DDLLLLLLLLLLLDD");Snapshot("ice-hall");
      Walk(86,"DDLLLLLLLUUUUUUUU");Snapshot("ice-shop");
      Walk(89,"UU");ListStock("helms",8);Tap("DAA");StoryShot("purchase");Tap("BBB");
      for(int hero=2;hero<4;hero++){
       Tap("SDDA"+new string('D',hero)+"ARAA");
       int head=Enumerable.Range(0,32).First(i=>PartyByte(192+i)==102);
       Tap("A"+new string('D',head/2)+(head%2==1?"R":"")+"ABB");
       Assert(PartyByte(512+64*hero)==102,"Ice helm "+Status());
       Snapshot("helm-"+hero);
      }
      Walk(89,"DDDD");Walk(86,"DDRRRDDDDDDRRRRUU");Snapshot("ice-bridge");
      Walk(85,"UURRRRRRRRRRRUU");Snapshot("embark");
      Walk(255,"DD");Snapshot("fire-ship");
      Walk(255,"LLLUUUUUUUURR");Snapshot("fire-coast");
      Walk(255,"U");Snapshot("volcano");
      void Loot(string label,char face){
       Snapshot(label+"-before");Speak(label,face);Snapshot(label+"-after");
      }
      Walk(107,"DDDLDDDDDLLLLLULLLLLLLLLLUUULUUU");Loot("wind1",'U');
      Walk(107,"DDDRDDDRRRRRRRDDDDDDRRRDDDDRRDDRRRUUUURRUU");Loot("wind2",'U');
      Walk(107,"DDLLDDDDLLLUULLUULLLLLLLLLDLLDDDDDDLDDLLLLLLUUULLDD");Snapshot("next-floor");
      Walk(108,"DDRRUUUUUUULLLLLLLLDDDLDDDDDDRDDDDDDDDRRRRDDDDDDLLLLD");Loot("blade",'D');
      Snapshot("ice-before");
      Tap("SDDADDAAA");
      int slot=Enumerable.Range(0,32).First(i=>PartyByte(192+i)==41);
      Tap("A"+new string('D',slot/2)+(slot%2==1?"R":"")+"ABB");
      Assert(PartyByte(643)==41&&PartyByte(645)==40,"Ice blade "+Status());Snapshot("ice-after");
      Walk(108,"URRRRUUUUUULLLLUUUUUUUULULLLLLLLUUUULLLLDDLLDDDDLLLLLDD");Snapshot("deeper");
      Walk(109,"DDLDLDLLLULLLLUUUUUUURRUUUUUUUUUURUUURUU");Snapshot("closed-rock");
      Passage();Snapshot("open-rock");Walk(109,"LLL");Snapshot("passage");
      FireRoom();Snapshot("fire-exit");
      CampaignSave();done=true;return;
     }
     if(dwarfJourney||miniRoute.TryGetProperty("dwarf",out _)){
      Snapshot("released");if(dwarfJourney)recover?.Invoke();Walk(255,"DDD");Snapshot("ship");
      Walk(255,"RURURRUUUUULLLLLLLLLLLLLLLLLLLDDDLDLDLLLLLLLLUUU");Snapshot("cavern");
      Walk(85,"DDLLLLLLLLLLLDD");Snapshot("hall");
      Walk(86,"DDLLLLUUUUUULLLLLLLLLLLLLUU");Snapshot("inn");
      Walk(87,"UUUU");MenuKey('U');Counter("dwarf-inn",2);
      Tap("A");MenuKey('A');Until(()=>Num("npc_active")!=0,"Dwarf rest",160);
      AltarEvent("dwarf-sleep");Snapshot("rested");
      Walk(87,"D");Snapshot("return");
      // Approach from the east after the dwarf passes the narrow stair.
      if(dwarfJourney){
       Walk(86,"DDRRRRRUU");Snapshot("smith");
       Walk(88,"U");MenuKey('U');ListStock("blade",7);
       Tap("A");StoryShot("purchase");Tap("BBB");
       Tap("SDDADDADAA");
       int slot=Enumerable.Range(0,32).First(i=>PartyByte(192+i)==40);
       Tap("A"+new string('D',slot/2)+(slot%2==1?"R":"")+"ABB");
       Assert(PartyByte(645)==40,"Dwarf weapon "+Status());Snapshot("equipped");
       Walk(88,"DDDD");Walk(86,"DDLLLLLDD");
      }else Walk(86,"DDDD");
      bool StairsFree(){
       for(uint i=0;i<192;i+=16){
        uint npc=Addr("object_part1")+i;
        if(Core.GetMemoryValue(7,npc)!=0&&Core.GetMemoryValue(7,npc+2)<=5&&
          Core.GetMemoryValue(7,npc+3) is 21 or 22)return false;
       }
       return true;
      }
      Keys("");Until(StairsFree,"Dwarf stair",4000);
      Walk(86,"LLLLLLDD");Snapshot("lake");
      Walk(90,"DDDDDDLLLLLLLLLUU");MenuKey('U');AltarEvent("hint");Snapshot("dry");
      Toad("frogs");MenuKey('U');AltarEvent("dive");Snapshot("deep");
      Toad("human");if(!dwarfJourney)recover=()=>Tend(80);
      Walk(116,"DDDDDRDRRDDDRDDDDDDDDLDDDDRRRRRRRRRRRRRRRRRRUUUURRRR");Snapshot("east");
      Walk(117,"RRRUUURRRRRDD");Snapshot("lower");
      if(dwarfJourney){
       Walk(118,"DDDDDDLDLLLLDR");Snapshot("bolt1-before");Speak("bolt1",'R');Snapshot("bolt1-after");
       Walk(118,"LDDDDDDDDDLLLLLLDD");Snapshot("bolt2-before");Speak("bolt2",'D');Snapshot("bolt2-after");
       Walk(118,"UURULULULUULULULLLLLUUUUUUUUUUUU");
       Snapshot("needle-before");Speak("needle",'L');Snapshot("needle-after");
       Walk(118,"RRRRDDRDD");
      }else Walk(118,"DDDDDDLDLLLLDDDDDDDDDDLLLLLULULULUULULULLLLLUUUUUUUUUUUURRRRDDRDD");
      Snapshot("den");
      Walk(119,"DDLLULLULLLLUUUUURURRRRURUUUUULLUUUUUUUUULLLLLLLLL");
      if(dwarfJourney)recover?.Invoke();else Tend(90);
      if(dwarfJourney)Assert(Enumerable.Range(0,4).All(i=>(PartyByte(258+64*i)&192)==0),"KO or petrified before Gutsco");
      Snapshot("boss");if(dwarfJourney)MaybeRest();MenuKey('U');Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
      Until(()=>F(19)!=0,"Gutsco contact",200);Keys("");
      for(int i=0;Num("scene_phase")==1;i++){
       Assert(i<1800,"Gutsco approach "+Status());
       if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){Idle(3);StoryShot("challenge");PageButton();}
       else JourneyFrame();
      }
      Assert(Num("scene_formation",2)==81,"F7 Gutsco");
      Battle(false);AltarEvent("after-gutsco");Snapshot("victory");
      Speak("pickup",'U');Snapshot("horn");
      if(dwarfJourney)recover?.Invoke();
      if(miniRoute.TryGetProperty("flame",out _)){
       // Heal immediately after Gutsco. Running first leaves low-HP
       // members exposed to the entire ambush before the next Cure.
       Tend(95);recover=()=>Tend(95);
      }
      Walk(119,"DRRRRRRRDRDDRDDDDDRDRDDDDLDLLLLDLDDDDDRRRRDRDRRRUU");Snapshot("back-lower");
      Walk(118,"UUUULLLLLDDDDDDDDDDDDDDDDRRRRRRRDRDDRRRRRRRUUUUUUUUUURRRRURUUUUUU");Snapshot("back-east");
      Walk(117,"UULLLLLDDDLLL");Snapshot("back-deep");
      Walk(116,"LLLLDDDDLLLLLLLLLLLLLLLLLLUUUURUUUUUUUUUUUUUULULLLUU");Snapshot("shore");
      Walk(90,"DDRRRRRRRRRUUUUUU");Snapshot("back-hall");
      Walk(86,"UURRRRRDDDDDDRRRRRR");Snapshot("shadow");
      Walk(86,"UUUUR");Snapshot("stand");
      MenuKey('U');MenuKey('B');Assert(Num("field_menu_phase")==6,"Horn presentation");
      int horn=Enumerable.Range(0,32).First(i=>PartyByte(192+i)==154&&PartyByte(224+i)>0);
      Tap(new string('D',horn/2)+((horn&1)==1?"R":""));
      MenuKey('A');AltarEvent("theft");Snapshot("stolen");
      if(dwarfJourney||miniRoute.TryGetProperty("flame",out _)){
       // 8E27 does not revive KO members. Use the actual spring in the
       // passage to the vault before paying for recovery in the inn.
       Walk(86,"LDDDDDRRRRRRRDRRRRRDD");Snapshot("vault");
       Walk(91,"DDDDDDDDDDD");Snapshot("before-spring");
       Speak("dwarf-spring",'L');Snapshot("after-spring");
       Walk(91,"UUUUUUUUUUU");
       Walk(86,"UULLLLLUUUUUUULUUULLLLLLLLLLLUU");Snapshot("second-inn");
       Walk(87,"UUUU");MenuKey('U');Counter("fire-inn",2);
       Tap("A");MenuKey('A');Until(()=>Num("npc_active")!=0,"Second rest",160);
       AltarEvent("fire-sleep");Snapshot("supplied");
       Walk(87,"D");Walk(86,"DDRRRRRRRRRRRRRDDDDDDRRRRUU");Snapshot("bridge");
       Walk(85,"UURRRRRRRRRRRUU");Snapshot("outside");
       if(dwarfJourney){CampaignSave();done=true;return;}
       Walk(255,"DD");Snapshot("fire-ship");
       Walk(255,"LLLUUUUUUUURR");Snapshot("fire-coast");
       Walk(255,"U");Snapshot("volcano");
       Walk(107,"DDDLDDDDDLLLLLULLLDDDDDDDDLLLLLLDLLDDDDDDLDDLLLLLLUUULLDD");Snapshot("next-floor");
       Walk(108,"DDRRUUUUUUULLLLLLLLDDDLDDDDDLLLLLLLUUUULLLLDDLLDDDDLLLLLDD");Snapshot("deeper");
       Walk(109,"DDLDLDLLLULLLLUUUUUUURRUUUUUUUUUURUUURUU");Snapshot("closed-rock");
       Passage();Snapshot("open-rock");Walk(109,"LLL");Snapshot("passage");
       Tend(95);FireRoom();Snapshot("fire-exit");
      }
      done=true;return;
     }
     if(owenJourney||miniRoute.TryGetProperty("owen",out _)){
      if(owenJourney){
       Snapshot("tower-sea");
       Walk(255,new string('D',39)+new string('R',16)+"DDDDDDRRRR");Snapshot("supply-port");
       Walk(161,"DDDDDDLDDDDLDLDDDDDLLLLLLLLLLLDDD");Snapshot("supply-hall");
       Walk(160,"DDRRRU");Walk(163,"UUURRRUR");MenuKey('U');ListStock("supply-items",9);
       Tap("BRRAA");StoryShot("supply-potions");Tap("BLLADD");
       Tap("AAA");StoryShot("supply-stock");Tap("BBB");
       Walk(163,"DLLLUL");MenuKey('U');Counter("supply-inn",2);
       Tap("A");MenuKey('A');Until(()=>Num("npc_active")!=0,"Supply rest",160);
       AltarEvent("supply-sleep");Snapshot("supply-rested");
       recover?.Invoke();
       Walk(163,"D");Walk(160,"DLLLUU");
       Walk(52,"UUURRRRRRRRRRRUUUUURURUUUURUUUUUU");Snapshot("supply-exit");
       Walk(255,"LLL");Snapshot("supply-ship");
       Walk(255,"L"+new string('U',6)+new string('L',16)+new string('U',39));
      }
      Snapshot("offshore");
      Walk(255,"LLLLLLLL");Snapshot("ashore");
      Walk(255,"LLLLLLLLLDDDDDDLDLLLLDLDLLDDDDLDLLLLLLU");Snapshot("valley");
      if(miniRoute.TryGetProperty("crowd",out _)){
       Walk(67,"DDDDDDDLLLLLLLLLLLDDDDDDDDDD");
       Idle(45);
       // The LCD has consumed the lower band by the end of the frame.
       // Sample both submitted pages as well as physical OAM.
       for(int i=0;i<8;i++){
        Idle(1);
        StoryShot("crowd"+i,new{first=Mem(7,0xc000,160),second=Mem(7,0xdc00,160)});
       }
       Walk(67,"D");
      }else Walk(67,"DDDDDDDLLLLLLLLLLLDDDDDDDDDDD");
      Snapshot("elder");
      Walk(68,"DDLDDDR");Speak("toad",'D');Snapshot("gift");Speak("again",'D');Snapshot("once");
      if(miniRoute.TryGetProperty("crowd",out _)){
       // This save's white mage already knows Toad. Teach the new
       // scroll to a member with an open slot using the bag directly.
       int bag=Enumerable.Range(0,32).First(i=>PartyByte(192+i)==246);
       Tap("SA"+new string('R',bag)+"AAABB");Snapshot("learn");
       done=true;return;
      }
      if(owenJourney){
       int bag=Enumerable.Range(0,32).First(i=>PartyByte(192+i)==246);
       Tap("SA"+new string('D',bag/2)+(bag%2==1?"R":"")+"AADDDABB");
       Snapshot("learn");
      }
      Walk(68,"ULUURUU");Walk(67,"UUUUUUUUUUURRRRRRRRRRRUUUUUUU");Snapshot("exit");
      Walk(255,"DRRRRRRURUUUURRURURRRRURUUUUUURRRRRRRRRR");Snapshot("board");
      Walk(255,"RRRRRRRUUU");Snapshot("tower");
      if(!owenJourney){
       Transform("full",true);
       recover=()=>Tend(miniRoute.TryGetProperty("rest",out _)?65:90);
      }
      Walk(124,"DLLDLLLLLLLLLLLLLLLDDDDDRRRRRRRDDRRRR");Snapshot("pool");
      MenuKey('R');AltarEvent("hint");Snapshot("dry");
      Toad("frogs");MenuKey('R');AltarEvent("dive");Snapshot("deep");
      Toad("human");
      Walk(125,"RDDDDL");Snapshot("voice");
      Walk(125,"LLLLLLLLLLLUUUUUURRRRRRUUU");Snapshot("floor126");
      Walk(126,"UULLLLLDDDDDDDLLLLUUUULLLUUUU");Snapshot("floor127");
      Walk(127,"UURRRRRRRRRRRDDDDDDDDDLLLLUU");Snapshot("floor128");
      Walk(128,"UULLLLLLLD");Walk(128,"DDDDDRDDDLLLLLLUUUU");Snapshot("floor129");
      Walk(129,"UU");Walk(129,"ULLLLL");Speak("switch",'U');
      Walk(129,"DDDDDRRDDDDLLLLUUUU");Snapshot("floor130");
      Walk(130,"UUULLLLLLLLLLLLDDDDDDDDDRRRRRRRRRRUUUU");Snapshot("floor131");
      Walk(131,"UULLULLLUUUUUURRRDDRRUU");Snapshot("floor132");
      Walk(132,"UULLDLLLLLLLUUUUUUUULLLLDDDDDDDDDRRUU");Snapshot("floor133");
      if(owenJourney){
       Walk(133,"UULLLLLLLLLLDDDDDRRURRR");
       Snapshot("sword-before");Speak("sword",'R');Snapshot("sword-after");
       Walk(133,"LLLDLLLLLDDDDRRRRRRRRR");
       Snapshot("thunder-before");Speak("thunder",'U');Snapshot("thunder-after");
       Walk(133,"RRUUUU");Snapshot("before-gear");
       // The Red Mage cannot equip the Salamand Sword. Use the real
       // inventory, job cost and Warrior equipment checks at the summit.
       Tap("SDDADDADDAABDDDADDARAAB");Snapshot("warrior");
       Assert(PartyByte(384)==1,"Refia Warrior "+Status());
       void WearRefia(string move,int part,int id){
        int slot=Enumerable.Range(0,32).First(j=>PartyByte(192+j)==id&&PartyByte(224+j)>0);
        Tap(move+"A"+new string('D',slot/2)+(slot%2==1?"R":"")+"A");
        Assert(PartyByte(640+part)==id,"Warrior gear "+id+" "+Status());
       }
       Tap("SDDADDA");
       WearRefia("",3,43);WearRefia("D",5,30);WearRefia("UR",0,98);WearRefia("D",1,115);
       Tap("BB");
      }else Walk(133,"UULLLLLLLLLLDDDDDLLLDDDDRRRRRRRRRRRUUUU");
      Snapshot("summit");
      if(owenJourney)MaybeRest();
      if(!owenJourney)Tend(85);
      Walk(134,"U");MenuKey('U');Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
      Until(()=>F(19)!=0,"Medusa contact",200);Keys("");
      for(int i=0;Num("scene_phase")==1;i++){
       Assert(i<1800,"Medusa approach "+Status());
       if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){Idle(3);StoryShot("challenge");PageButton();}
       else JourneyFrame();
      }
      Assert(Num("scene_formation",2)==80,"F7 Medusa");
      Battle(false);AltarEvent("after-medusa");Snapshot("victory");
      Walk(134,"UUU");Speak("desch",'U');Snapshot("released");
      if(owenJourney)CampaignSave();
      done=true;return;
     }
     if(miniRoute.TryGetProperty("enterprise",out _)){
      SailWest();
      Walk(255,"UUU");Snapshot("owen");
      Walk(124,"DLLDLLLLLLLLLLLLLLLDDDDDRRRRRRRDDRRRR");Snapshot("pool");
      MenuKey('R');AltarEvent("dive");Snapshot("hint");
      done=true;return;
     }
     void Shrine(){
      if(miniRoute.TryGetProperty("expedition",out _)){
       templeJourney=true;
       // South side. Revive at CE before paying the inn for four.
       Walk(51,"UUUUUUUUU");Snapshot("viking-hall");
       Walk(52,fromValley?"UUULLLLLLLLLDDDDDDLLDLDDLLD":"UUULLLLLLLLLDDDDDDLLDLDDLDL");Snapshot("viking-spring");
       Walk(53,"DDDDDDRRRRRRRRDDDRRRRR");Speak("arc-again",'R');Snapshot("viking-revived");
       Walk(53,"LLLLLUUULLLULLLLLUUUUU");Snapshot("viking-west");
       Walk(52,fromValley?"URRUURURRUUUUUURRRRRRRRRRRRRRRRRRRRUUUUU":"RURUURURRUUUUUURRRRRRRRRRRRRRRRRRRRUUUUU");Speak("viking-cannon",'L');Snapshot("viking-fired");
       Walk(52,"DDDDDLLLLLLLDDDDDRRRDDDDDDDDDLLLLL");
       Speak("bolt-book",'U');Walk(52,"L");Speak("flame-book",'U');Walk(52,"L");Speak("ice-book",'U');
       Snapshot("viking-books");
       Walk(52,"RRRRRRRUUUUUUUUULLLUUUUULLLLDDD");Snapshot("viking-south");
       Walk(160,"DDRRRU");Snapshot("viking-lodge");
       Walk(163,"UUURRRUR");MenuKey('U');ListStock("viking-items",9);
       // Keep two level-three books. Sell 236 and 9 individually,
       // then sell the stack of 36 from the quantity menu.
       Tap("BBRAA");
       int cursor=0;
       foreach(int id in new[]{236,9}){
        int slot=Enumerable.Range(0,32).First(k=>PartyByte(192+k)==id);
        Tap(new string(slot<cursor?'U':'D',Math.Abs(slot-cursor))+"AA");
        cursor=slot;StoryShot("viking-sold-"+id);
       }
       Tap("BRADDDDDDDAA");StoryShot("viking-sold-36");
       Tap("BBLARRAA");StoryShot("viking-stock");Tap("BBB");
       Walk(163,"D");MenuKey('R');ListStock("viking-magic",10);
       Tap("DDDA");StoryShot("viking-scrolls");Tap("BBB");
       {
        int slot=Enumerable.Range(0,32).First(k=>PartyByte(192+k)==242);
        Tap("SA"+new string('D',slot/2)+(slot%2==1?"R":"")+"AAABB");
        Snapshot("viking-study-0");
       }
       Walk(163,"LLLUL");MenuKey('U');Counter("viking-inn",2);
       Tap("A");MenuKey('A');Until(()=>Num("npc_active")!=0,"Rest",160);
       AltarEvent("viking-sleep");Snapshot("viking-rested");
        for(int i=0;i<3;i++){
         void Wear(string move,int part,int id){
          int slot=Enumerable.Range(0,32).First(j=>PartyByte(192+j)==id&&PartyByte(224+j)>0);
          Tap(move+"A"+new string('D',slot/2)+(slot%2==1?"R":"")+"A");
          Assert(PartyByte(512+64*i+part)==id,"Viking gear "+id+" "+Status());
         }
         Tap("SDDA"+new string('D',i)+"A");
         Wear("",3,30);Wear("D",5,30);Wear("UR",0,98);
         Wear("D",1,115);
         Tap("BB");Snapshot("viking-gear-"+i);
        }
       Walk(163,"D");Snapshot("viking-out");
       Walk(160,"DLLLUU");Snapshot("viking-harbor");
      }else{
      Snapshot("valley");
      Walk(255,"UUUUUULLLLU");Snapshot("hideout");
      Walk(51,"DDRRRRRRRRRDDDDDDDRRRRRRRRRRRRUUUUUUUUURUUUUUUURRU");Snapshot("lodge");
      Walk(54,"UUURRRUR");MenuKey('U');ListStock("remedies",9);Tap("BBB");
      Walk(54,"D");MenuKey('R');ListStock("spells",10);Tap("BBB");
      Walk(54,"LLLUL");MenuKey('U');Counter("viking-inn",2);
      Tap("A");MenuKey('A');Until(()=>Num("npc_active")!=0,"Rest",160);
      AltarEvent("viking-sleep");Snapshot("rested");
      Walk(54,"D");Snapshot("lodge-exit");
      Walk(51,"DLLLUU");Snapshot("harbor");
      if(miniRoute.TryGetProperty("facilities",out _)){
       Walk(52,"UUULLLLLLLLLDDDDDDLLDLDDLLD");Snapshot("spring");
       Walk(53,"DDDDDDRRRRRRRRDDDRRRRR");Speak("resurrection",'R');Snapshot("revived");
       Walk(53,"LLLLLUUULLLULLLLLUUUUU");Snapshot("hall");
       Walk(52,"URRUURURRUUUUUURRRRRRRRRRRRRRRRRRRRUUUUU");Speak("cannon",'L');Snapshot("fired");
       done=true;return;
      }
      }
      Walk(52,"UUURRRRRRRRRRRUUUUURURUUUURUUUUUU");Snapshot("north");
      if(miniRoute.TryGetProperty("sea",out _)){
       Walk(255,"LLL");Snapshot("enterprise");
       Walk(255,"LUUUU");
       Until(()=>Num("scene_phase")==3&&Num("party_ready")==165,"Nepto interception",1800);
       Until(()=>Num("menu_enabled")==1,"Sea encounter command",3000);
       StoryShot("intercepted");done=true;return;
      }
      if(practice){
       Transform("train-normal",true);
       Walk(255,"LL");Snapshot("train-grass");
       TrainCoast(false);return;
      }
      if(miniRoute.TryGetProperty("expedition",out _))throw new Exception("Unexpected coast");
      Walk(255,"LLUUUUUULUULLLLLLL");
      FinishTemple();
     }
     void TrainCoast(bool more){
       for(int k=0;;k++){
        Assert(k<3500&&entries.Count<80,"Coastal training encounters");
        int previous=entries.Count;
        bool initial=more&&k==0;
        if(!initial)Walk(255,"RL");
        if(initial||entries.Count!=previous){
         int n=entries.Count;
         File.AppendAllText(Text("output")+".progress",$"coast {n} {PartyByte(257)} {PartyByte(321)} {PartyByte(259)+PartyByte(260)*256} {PartyByte(323)+PartyByte(324)*256} {PartyByte(27)} {PartyByte(258)}/{PartyByte(322)}/{PartyByte(386)}/{PartyByte(450)}\n");
         bool loss=Enumerable.Range(0,4).Any(i=>(PartyByte(258+64*i)&128)!=0);
         bool ready=!loss&&PartyByte(27)>=32&&(volley?volleyFights==3:shrinePlan=="drill"?n>=16:more?PartyByte(257)>=8&&PartyByte(321)>=8:n>=32&&PartyByte(257)>=7&&PartyByte(321)>=7);
         if(!ready&&!loss&&n%(shrinePlan=="study"?3:4)!=0)continue;
         Snapshot("ashore-"+n);
         if(ready){CampaignSave();done=true;return;}
         if(n>0&&n%8==0)CampaignSave("rest-"+n+"-");
         Walk(255,"RR");
         Walk(161,"DDDDDDLDDDDLDLDDDDDLLLLLLLLLLLDDD");Snapshot("rest-south-"+n);
         if(loss){
          Walk(160,"DU");Walk(52,"UUULLLLLLLLLDDDDDDLLDLDDLLD");
          Walk(53,"DDDDDDRRRRRRRRDDDRRRRR");Snapshot("fallen-"+n);
          Speak("spring-"+n,'R');Snapshot("raised-"+n);
          Walk(53,"LLLLLUUULLLULLLLLUUUUU");
          Walk(52,"URRUURURRUUUUUURRRRRRRRRRRRRRRRRRRRUUUUU");
          Walk(52,"DDDDDLLLLLLLDDDDDRRRDDDDDDDDDLLLLL");
          Walk(52,"RRRRRUUUUUUUUULLLUUUUULLLLDDD");
         }
         Walk(160,"DDRRRU");Walk(163,"UUUU");
         MenuKey('U');Counter("sea-inn-"+n,2);
         Tap("A");MenuKey('A');Until(()=>Num("npc_active")!=0,"Sea inn",160);
         AltarEvent("sleep-"+n);Snapshot("sea-rested-"+n);
         Walk(163,"D");Walk(160,"DLLLUU");
         Walk(52,"UUURRRRRRRRRRRUUUUURURUUUURUUUUUU");Snapshot("sail-"+n);
         Walk(255,"LL");
        }
       }
     }
     void FinishTemple(){
      Snapshot("temple");
      Walk(96,"UUUUU");Snapshot("statue");MenuKey('U');AltarEvent("enter");Snapshot("cave");
      Walk(97,"UUURRRRRRRRUUULLLLUURRRRUUUUUULLLLLLLLLLUUULLUUUURR");Snapshot("east");
      Walk(99,"DDRRUUUURRRRR");Snapshot("nest");
      Walk(100,"DDRRRRRRRRRRRRRRUUUUUUUULLLLLLLUULLLLUUUUUUUUUUUUU");Snapshot("rat");
      MenuKey('U');Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
      Until(()=>F(19)!=0,"Rat contact",200);Keys("");
      int page=0;
      for(int i=0;Num("scene_phase")==1;i++){
       Assert(i<1800,"Rat approach "+Status());
       if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
        Idle(3);StoryShot("rat-line-"+page++);PageButton();
       }else JourneyFrame();
      }
      Assert(Num("scene_formation",2)==79,"F7 giant rat");
      Battle(false);AltarEvent("after-rat");Snapshot("victory");
      Speak("eye",'U');Snapshot("jewel");
      Walk(100,"DDDDDDDDDDDDDDRRRDRRRRRRRRDDDDDDDDLLLLLLLLLLLLLLUU");Snapshot("back-east");
      Walk(99,"LLLLLDDDDLLUU");Snapshot("back-cave");
      Walk(97,"LLDDDDDDDRRRRRRRRRRRRDDDDDDLLLLDDRRRRDDDLLLLLLLLDDD");Snapshot("back-statue");
      MenuKey('U');AltarEvent("prompt");Idle(32);Snapshot("offer");
      MenuKey('B');Assert(Num("field_menu_phase")==6,"Eye presentation");
      int eye=Enumerable.Range(0,32).First(i=>PartyByte(192+i)==155&&PartyByte(224+i)>0);
      Tap(new string('D',eye/2)+((eye&1)==1?"R":""));
      MenuKey('A');AltarEvent("restore-eye");Snapshot("fang");
      Walk(184,"DDDDDD");Snapshot("coast");
      Walk(255,"RRRRRRRDDRDDDDDDRR");Snapshot("return");
      Walk(161,"DDDDDDLDDDDLDLDDDDDDDDDDD");
      // Wait on the central aisle, facing south. E494 rounds the
      // patrol's physical position, not its reserved destination.
      uint captain=Addr("object_part1")+32;
      uint AtCaptain(uint i)=>Core.GetMemoryValue(7,captain+i);
      Assert(AtCaptain(0)==99,"Viking captain");
      Walk(161,"RU");Walk(161,"D");
      Keys("");
      for(int i=0;F(19)==0;i++){
       Assert(i<6000,"Captain patrol "+Status()+" "+Bytes("object_part1",80));
       bool contact=AtCaptain(4)+(AtCaptain(6)>>3)==27&&AtCaptain(5)+(AtCaptain(7)>>3)==24;
       Audit.SetInputOverrides(0,new Audit.Buttons{A=(byte)(contact&&i%6<3?1:0)});
       JourneyFrame();
      }
      AltarEvent("captain");Snapshot("granted");
      // A patrol can hold the one-tile northern exit indefinitely.
      // Loop through the south stairs and use the hall's north exit.
      Walk(161,"LUUUUUULLLLLLLLLLLDDD");Walk(160,"DU");
      Walk(52,"UUURRRRRRRRRRRUUUUURURUUUURUUUUUU");Snapshot("port");
      Walk(255,"LLL");Snapshot("enterprise");
      Walk(255,"LUUUUU");Snapshot("open-sea");
      if(shrinePlan=="launch")CampaignSave();
      done=true;
     }
     void CoastalParty(){
      templeJourney=true;
      for(int i=0;i<2;i++){
       string who=new string('D',i);
       Tap("SDDA"+who+"ADDAABDDDA"+who+"ADDAAB");
       Assert(PartyByte(256+64*i)==4,"Black Mage "+i+" "+Status());
       Snapshot("black-"+i);
       int id=i==0?235:237;
       int slot=Enumerable.Range(0,32).First(k=>PartyByte(192+k)==id);
       Tap("SA"+new string('D',slot/2)+(slot%2==1?"R":"")+"AA"+who+"ABB");
       Snapshot("learn-"+i);
       Tap("SDDA"+who+"AR");
       foreach(int gear in i==0?new[]{98,115,142}:new[]{98,115}){
        int j=Enumerable.Range(0,32).First(k=>PartyByte(192+k)==gear);
        Tap((gear==98?"":"D")+"A"+new string('D',j/2)+(j%2==1?"R":"")+"A");
       }
       Tap("BB");Snapshot("robe-"+i);
      }
      Walk(255,"RR");Snapshot("training-return");
      Walk(161,"DDDDDDLDDDDLDLDDDDDLLLLLLLLLLLDDD");Snapshot("training-south");
      Walk(160,"DDRRRU");Walk(163,"UUURRRR");
      MenuKey('R');ListStock("arc-thunder",10);
      Tap("DDDA");StoryShot("arc-purchase");Tap("BBB");
      int thunder=Enumerable.Range(0,32).First(k=>PartyByte(192+k)==242);
      Tap("SA"+new string('D',thunder/2)+(thunder%2==1?"R":"")+"AADABB");
      Snapshot("arc-study");
      Walk(163,"LLLUL");
      MenuKey('U');Counter("final-inn",2);
      Tap("A");MenuKey('A');Until(()=>Num("npc_active")!=0,"Final rest",160);
      AltarEvent("final-sleep");Snapshot("final-rested");
      Walk(163,"D");Walk(160,"DLLLUU");
      Walk(52,"UUURRRRRRRRRRRUUUUURURUUUURUUUUUU");Snapshot("north");
      Transform("train-mini",true);
      Walk(255,"LLUUUUUULUULLLLLLL");
      FinishTemple();
     }
     if(volley||shrinePlan is "drill" or "study"){templeJourney=true;TrainCoast(true);return;}
     if(coastal){CoastalParty();return;}
     if(shrinePlan=="enterprise"){
      Assert(F(24)==255&&F(79)==3,"Resume aboard Enterprise");
      Transform("crew-normal",true);
      SailWest();CampaignSave();done=true;return;
     }
     void FromValley(){
      Walk(255,"UUUUUULLLLU");Snapshot("hideout");
      Walk(51,"DDRRRRRRRRRDDDDDDDRRRRRRRRRRRRUUUUUUUUU");Snapshot("vikings");
      if(miniRoute.TryGetProperty("expedition",out _))Shrine();
      done=true;
     }
     if(fromValley){FromValley();return;}
     if(miniRoute.TryGetProperty("nepto",out _)){Shrine();return;}
     Snapshot("desch-start");Walk(255,"RR");Snapshot("grove");
     if(southbound){
      // E8 3F + DF first. D4/D5 skip dead members.
      Walk(185,"UULUURUUU");Spring("revive",'U');
      Walk(185,"DDDLLL");Spring("restore",'L');
      Walk(185,"RRRRRR");Spring("cleanse",'R');
     }else{
      Walk(185,"UULUULL");Spring("restore",'L');
      Walk(185,"RRRUUU");Spring("revive",'U');
      Walk(185,"DDDRRR");Spring("cleanse",'R');
     }
     Walk(185,"LLLDDDD");Snapshot("clearing");
     int student=miniRoute.GetProperty("student").GetInt32();
     if(student>=0){
      int bag=Enumerable.Range(0,32).First(i=>PartyByte(192+i)==247);
      Tap("SA"+new string('D',bag/2)+((bag&1)==1?"R":"")+"AA"+new string('D',student)+"A");
      StoryShot("learned");Tap("BB");
      if(student!=mage){
       ChooseMini(student);Assert(Num("field_menu_phase")==10,"Disallowed job");
       StoryShot("denied");Tap("BBB");
      }
     }
     // The campaign Red Mage has two charges. Keep one to test the
     // town restriction and use the other on all four together.
     if(!southbound)Transform("one",false);
     Walk(255,"RDDDDRRDDDDDDDDDDD");Snapshot("closed");
     Assert(F(24)==255,"Tozus requires all four members in Mini");
     Walk(255,"U");
     if(!southbound)Transform("normal",false);
     Transform("mini",true);
     int beforeMini=entries.Count;
     for(int i=0;entries.Count==beforeMini&&!done&&i<512;i++)Walk(255,"RL");
     Assert(!done&&entries.Count>beforeMini,"Natural encounter in Mini "+Status());
     Snapshot("mini-return");
     Walk(255,"D");Snapshot("tozus");Walk(43,"LL");Snapshot("advice");
     ChooseMini(mage);
     Assert(Num("field_menu_message")==119,"Map 43 form protection");
     StoryShot("restricted");Tap("ABB");Snapshot("protected");
     Walk(43,"LLLLLLLLLLLLDDLLDDDDDD");Snapshot("village");
     if(southbound&&!miniRoute.TryGetProperty("vikings",out _)){done=true;return;}
     if(miniRoute.TryGetProperty("vikings",out _)){
      if(southbound){
       // The inn never revives a fallen member. Return to 185 while
       // still in Mini, then let 9274/9319 reopen the same gate.
       Walk(43,"UUUUUURRUURRRRRRRRRRRRRR");Snapshot("arc-exit");
       Walk(255,"UUUUUUUUUUULLUUUUL");Snapshot("arc-grove");
       // B17C can walk DD into the one-tile dead end in front of CE.
       // Wait off the lane until both its current and target cell clear.
       Walk(185,"UULUU");
       uint walker=Addr("object_part1")+4*16;
       bool LaneClear(){
        int x=Core.GetMemoryValue(7,walker+2),next=Core.GetMemoryValue(7,walker+4);
        return x>=7&&next>=7||x<=3&&next<=3;
       }
       Keys("");Until(LaneClear,"Revival spring lane",7200);
       Walk(185,"RUUU");Spring("arc-revive",'U');
       Walk(185,"DDDLLL");Spring("arc-restore",'L');
       Walk(185,"RRRDDDD");Snapshot("arc-clearing");
       Walk(255,"RDDDDRRDDDDDDDDDDD");Snapshot("arc-reentry");
       Walk(43,"LLLLLLLLLLLLLLDDLLDDDDDD");Snapshot("arc-village");
       // Spend earned capacity before resting. Mini keeps the casters'
       // spell power but leaves the fighters vulnerable during Run.
       for(int i=0;i<3;i++){
        string who=new string('D',i);
        Tap("SDDA"+who+"ADDAABDDDA"+who+"ARDDAAB");
        Assert(PartyByte(256+i*64)==5,"Red Mage "+i+" "+Status());
        Snapshot("passage-mage-"+i);
       }
      }
      Walk(43,"DLDD");Snapshot(southbound?"tozus-lodge":"inn");
      Walk(46,"UUURRRRU");MenuKey('U');ListStock("remedies",9);
      Tap("DDA");StoryShot("purchase");
      if(southbound){
       if(stockUp){
        // Sell the spare Blind scroll and take the discounted ten-pack.
        Assert(PartyByte(192)==244&&PartyByte(224)==1,"Spare scroll");
        Tap("BBRAAAA");StoryShot("passage-sale");Tap("BBLARRAA");
       }else Tap("UUAAAA");
       StoryShot("passage-potions");
      }
      Tap("BBB");
      Walk(46,"DLLLLU");MenuKey('U');Counter("tozus-inn",2);
      Tap("A");MenuKey('A');Until(()=>Num("npc_active")!=0,"Rest",160);
      AltarEvent("tozus-sleep");Snapshot("tozus-rested");
      Walk(46,"D");Snapshot("inn-exit");
      Walk(43,"RRDRRRD");Snapshot("magic-store");
      Walk(47,"UUU");MenuKey('U');ListStock("spells",10);
      if(southbound){Tap("DAAAA");StoryShot("passage-books");}
      Tap("BBB");
      if(southbound)for(int i=0;i<4;i++){
       int slot=Enumerable.Range(0,32).First(k=>PartyByte(192+k)==250&&PartyByte(224+k)>0);
       Tap("SA"+new string('D',slot/2)+(slot%2==1?"R":"")+"AA"+new string('D',i)+"ABB");
       Assert((PartyByte(519+i*64)&2)!=0,"Blizzard "+i+" "+Status());
       Snapshot("passage-ice-"+i);
      }
      Walk(47,"DDDDD");
      Walk(43,"DLLLLDDLLLLUL");Snapshot("bread-store");
      Walk(50,"UUU");MenuKey('U');ListStock("bread",9);Tap("BBB");
      // Let both customers step aside before entering the single-file
      // exit. Following one into the doorway can trap them behind us.
      bool ClearAisle(int slot){
       uint obj=Addr("object_part1")+(uint)(16*slot);
       return Core.GetMemoryValue(7,obj+2)!=5&&Core.GetMemoryValue(7,obj+4)!=5;
      }
      Keys("");Until(()=>ClearAisle(2)&&ClearAisle(3),"Bakery aisle",1500);
      Walk(50,"DDDDD");
      Walk(43,"URRUUUUUULLLUUUUL");Snapshot("clinic");
      Walk(44,"UUUURRRRRRRRRR");Speak("doctor",'R');Snapshot("ill");
      MenuKey('B');Assert(Num("field_menu_phase")==6,"Doctor presentation");
      int remedy=Enumerable.Range(0,32).First(i=>PartyByte(192+i)==175&&PartyByte(224+i)>0);
      Tap(new string('D',remedy/2)+((remedy&1)==1?"R":""));
      MenuKey('A');AltarEvent("antidote");Snapshot("healed");
      Walk(44,"DD"+new string('R',14)+"DDD");Snapshot(southbound?"clinic-vault":"vault");
      Walk(45,"DDL");Speak("west-treasure",'D');Walk(45,"RR");Speak("east-treasure",'D');Walk(45,"L");
      Snapshot("treasures");Walk(45,"D");Snapshot("tunnel");
      Walk(123,"DDDDDLDLLDDLLLLLULLULULLLLLLDLDLLLLLLLUUUUU");Snapshot("tunnel-west");
      Walk(183,"UULLLLLLDLLLLLLLLLLLLLLDLLLLLLLUUUUUU");Snapshot("valley");
      if(c.TryGetProperty("valleySave",out _)){CampaignSave();done=true;return;}
      FromValley();return;
     }
     Walk(43,"UUUUUURRUURRRRRRRRRRRRRR");Snapshot("outside");
     Transform("restored",true);
     done=true;return;
    }
    if(opening){
     void WindPad(string key){
      Keys(key);Until(()=>Num("npc_active")!=0,"Wind tile "+Status(),120);Keys("");
     }
     void TalkWind(string name){
      Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
      Until(()=>F(19)!=0,"Crystal interaction "+Status(),120);
      AltarEvent(name);Snapshot(name+"-done");
     }
     if(campaignResume){
      // 8887 can already rotate the continent OAM on the first post-load frame.
      if(ariaJourney)recordingBoundary=true;
      // Select slot 1 on the real title screen. Leave its speed alone.
      StoryShot("resume-menu");Press(new Audit.Buttons{Down=1});StoryShot("resume-slot");
      Press(new Audit.Buttons{A=1});
      Until(()=>Num("scene_phase")==1&&Num("world_loaded")==1&&F(26)==165,"Campaign slot load "+Status(),800);
      Idle(24);Snapshot("resumed");
      if(!argusJourney&&!ariaJourney){
       if(djinn&&!training)SealedRoad();
       else if(!c.TryGetProperty("confirmSave",out _))CastleRoad();
      }
      if(c.TryGetProperty("grove",out var grove)){southbound=true;SouthRoad(grove);}
      done=true;return;
     }
     StoryShot("start-menu");
     if(startChoice.GetInt32()==1)Press(new Audit.Buttons{Down=1});
     Press(new Audit.Buttons{Right=1});
     StoryShot("speed");
     Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
     for(int i=0;Num("scene_phase")!=1;i++){
      Assert(i<640,"Opening load "+Status()+" scene="+Num("scene_phase")+" menu="+Num("defeat_error"));
      JourneyFrame();if(i==4)Keys("");
     }
     Keys("");
     Assert(Num("world_loaded")==0&&Num("npc_event")==48&&F(24)==0,"Spawn tile E890 "+Status());
     StoryShot("spawn");
     void ScriptUntil(bool after){
      uint pc=0;
      for(int i=0;Num("scene_phase")==1;i++){
       if(after&&Num("npc_active")==0&&F(19)==0)return;
       if(Num("npc_pc",2)!=pc){
        pc=Num("npc_pc",2);
        Console.WriteLine($"step {frames} {pc:X} {F(24)} {(F(0)+7)&63} {(F(1)+7)&63} {F(19)}");
        roundShots.Add(new{frames,pc,map=F(24),x=(F(0)+7)&63,y=(F(1)+7)&63,direction=F(4)});
       }
       if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
        Idle(3);StoryShot("line-"+Num("npc_text_id",2)+"-"+Num("text_page"));PageButton();continue;
       }
       Assert(i<2000,"Opening script "+Status());JourneyFrame();
      }
      Assert(!after,"Unexpected second encounter");
     }
     ScriptUntil(false);Battle(false);
     Assert(Num("scene_result")==64&&Num("scene_cycles")==1,"Opening victory");
     ScriptUntil(true);Snapshot("free");
     Assert(F(24)==181&&F(25)==6&&Num("story_world")==0,"Altar cave "+Status());
     Walk(181,"U");Snapshot("moved");
     if(c.TryGetProperty("altar",out var altar)){
      int leg=0;
      foreach(var target in altar.EnumerateArray()){
       string kind=target.GetProperty("kind").GetString()!,label="altar-"+leg++;
       Walk(target.GetProperty("map").GetByte(),target.GetProperty("path").GetString()!);
       if(kind=="stairs"){Snapshot(label+"-landing");continue;}
       string face=target.GetProperty("face").GetString()!;
       Keys(face);Until(()=>F(4)==(face switch{"L"=>2,"R"=>1,"U"=>8,_=>4}),"Face "+label,90);Idle();
       uint cell=Addr("map_workspace")+target.GetProperty("y").GetUInt32()*32+target.GetProperty("x").GetUInt32();
       if(kind=="box"||kind=="empty")Assert(Core.GetMemoryValue(7,cell)==(kind=="box"?124:125),"Chest "+label);
       Snapshot(label+"-before");
       Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
       if(kind!="empty")Until(()=>F(19)!=0,"Interact "+label+" "+Status(),120);
       else for(int i=0;i<6;i++)JourneyFrame();
       AltarEvent(label);Snapshot(label+"-after");
       if(kind=="box"||kind=="empty")Assert(Core.GetMemoryValue(7,cell)==125,"Opened "+label);
       if(kind=="rock")Assert(Core.GetMemoryValue(7,Addr("map_workspace")+71)==94,"B8A6 passage");
       if(kind=="box"){
        var once=Bytes("ff3_game_state",1024);Press(new Audit.Buttons{A=1});
        Assert(F(19)==0&&Bytes("ff3_game_state",1024)==once,"Duplicate chest "+label);
       }
      }
     }
     if(c.TryGetProperty("wind",out _)){
      Walk(148,"UUUU");Snapshot("wind-gate");
      WindPad("U");
      for(int i=0;Num("scene_phase")==1;i++){
       Assert(i<1200,"Wind approach "+Status());
       if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
        Idle(3);StoryShot("turtle-line");PageButton();
       }else JourneyFrame();
      }
      Assert(Num("scene_formation",2)==77,"B70F Land Turtle");
      Battle(false);AltarEvent("turtle");Snapshot("turtle-won");
      Assert(F(24)==148&&F(19)==0&&Num("scene_result")==64,"Land Turtle return "+Status());
      Walk(148,"UUUUU");Snapshot("crystal");
      TalkWind("wind");
      MenuKey('S');MenuKey('U');MenuKey('A');MenuKey('A');
      Assert(Num("field_menu_phase")==3,"First job list "+Status());StoryShot("wind-jobs");
      MenuKey('R');MenuKey('D');MenuKey('D');
      Assert(Num("field_menu_pick")==5,"Sixth job selectable");
      MenuKey('D');Assert(Num("field_menu_pick")<6,"Wind roster bounds");
      MenuKey('B');MenuKey('B');
      Assert(Num("field_menu_phase")==0,"Back to crystal "+Status());
      TalkWind("repeat");
      Walk(148,"RUUUL");Snapshot("warp-gate");WindPad("U");
      Until(()=>Num("story_world")==1&&Num("story_transition")==0&&F(24)==255,"Wind exit "+Status(),800);
      AltarEvent("exit");Snapshot("wind-exit");
      if(c.TryGetProperty("ur",out _)){
       // Start on the actual F2 exit. No warp, bag, money or RNG writes.
       void Shop(string kind,string keys,string label){
        foreach(char k in keys)MenuKey(k);
        Snapshot(kind+"-"+label);
       }
       void Counter(string kind){
        Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
        Until(()=>Num("field_menu_phase")==14,"Shop "+kind+" "+Status(),180);
        Keys("");Until(()=>Num("text_transfer_busy")==0,"Shop draw",400);
        Snapshot(kind+"-counter");
       }
       Walk(255,"DDDDDDD");Snapshot("ur-gate");
       Walk(114,"UUULLLLLL");MenuKey('D');TalkWind("ur-villager");
       MenuKey('B');Assert(Num("field_menu_phase")==6,"Ur B item");
       MenuKey('A');AltarEvent("ur-gift");Snapshot("ur-given");
       Walk(114,"RRUUUUUULLUU");Snapshot("ur-magic");
       Walk(3,"UUU");Counter("magic");Shop("magic","AA","list");Shop("magic","BBB","exit");Walk(3,"DDDDD");
       Walk(114,"DDRRRRU");Snapshot("ur-armor");
       Walk(4,"UU");Counter("armor");Shop("armor","A","list");Shop("armor","BB","exit");Walk(4,"DDDD");
       Walk(114,"DRRRRUU");Snapshot("ur-weapon");
       Walk(5,"UU");Counter("weapon");Shop("weapon","A","list");Shop("weapon","R","four");
       if(c.TryGetProperty("springProbe",out _)){
        // Observe both halves of the original $F0 bit-4 gesture.
        MenuKey('A');
        for(int i=0;i<2;i++){
         uint tile=i==0?192u:208u;
         Until(()=>Core.GetMemoryValue(44,18)==tile,"Weapon eligibility "+Status(),80);
         StoryShot("shop-eligible-"+i);
        }
        Shop("weapon","DDD","rod");Shop("weapon","UUU","dagger");
        Shop("weapon","A","bought");
       }else Shop("weapon","AA","bought");int bought=Array.IndexOf(Convert.FromHexString(Bytes("ff3_game_state",256)),(byte)30,192,32);
       Assert(bought>=192,"Dagger in inventory");
       Shop("weapon","BBRAA"+new string('D',bought-192)+"A","confirm");Shop("weapon","B","cancel");
       Shop("weapon","AA","sold");Shop("weapon","BBB","exit");Walk(5,"DDDD");
       Walk(114,"DDDDDDDDRRRU");Snapshot("ur-inn");
       Walk(8,"UUUURRRU");Counter("item");Shop("item","ARRAA","poor");Shop("item","BBB","exit");
       Walk(8,"DLLLUULLLLUUUUUURRRRRR");Snapshot("ur-bed");
       WindPad("U");AltarEvent("ur-sleep");Snapshot("ur-rested");
       Walk(8,"LLLLLLDDDDDDRRRRDDDDDD");Snapshot("ur-outside");
       Walk(114,"DLLLLLLLLLLLLU");Snapshot("ur-house");
       Walk(6,"UUULLLLUUULULLLLU");
       // Separate facility probe. The continuous campaign never sets this.
       if(c.TryGetProperty("springProbe",out _)){
        uint party=Addr("ff3_game_state")+256;
        Core.SetMemoryValue(7,party+12,2);
        Core.SetMemoryValue(7,party+48,0);Core.SetMemoryValue(7,party+49,3);
        Core.SetMemoryValue(7,party+66,130);
        Core.SetMemoryValue(7,party+76,0);Core.SetMemoryValue(7,party+77,0);
        Core.SetMemoryValue(7,party+130,64);
        StoryShot("spring-before");
       }
       TalkWind("ur-heal");
       Walk(6,"DRRRRDRDDDRRRRRRRRUUURURRRRU");TalkWind("ur-revive");
       if(c.TryGetProperty("springProbe",out _)){done=true;return;}
       Walk(6,"DLLLLDLDDDLLLLUU");Snapshot("ur-elder");
       Walk(7,"UUUUU");TalkWind("ur-topapa");
       Walk(7,"DDDDD");Walk(6,"DDDDD");Snapshot("ur-square");
       Walk(114,"DRRRRRRRDDDD");Snapshot("ur-return");
       if(c.TryGetProperty("kazus",out _)){
        Walk(255,new string('D',13)+"LLDDLDDLLD");Snapshot("desert-locked");
        Walk(255,"RRR");Snapshot("kazus-entry");
        Walk(10,"ULLLL");MenuKey('U');TalkWind("curse");
        if(c.TryGetProperty("sasune",out _)){
         Walk(10,"RRRRURRUUULLLUUUUUUUUUULLLLUUURRU");MenuKey('R');TalkWind("zeus");
         Walk(10,"DLLDDDRRRRDDDDDDDDDDRRRURRUURRRRRRU");
        }else Walk(10,"RRRRURRUURRUUUURRRRRRU");
        Snapshot("kazus-inn");
        Walk(12,"UUULLLLLLLUUULU");MenuKey('U');TalkWind("cid");
        TalkWind("cid-repeat");
        Walk(12,"DRDDDRRRRRRRDDD");Snapshot("kazus-square");
        Walk(10,"DLLLLLLDDLLU");Snapshot("kazus-spring");
        Walk(11,"UUUUU");TalkWind("well");Walk(11,"DDDDD");
        Walk(10,"DDDDDLLDDD");Snapshot("kazus-return");
        Walk(255,"LLL");Snapshot("kazus-deck");
        Walk(95,"DDDDDDDDDDRRRRRRRRRRR");Snapshot("kazus-helm");
        MenuKey('R');TalkWind("launch");Snapshot("flying");
        Assert(F(79)==5&&F(24)==255,"Cid's airship "+Status());
        Walk(255,"LU");Snapshot("flown");
        MenuKey('A');Snapshot("landed");Assert(F(79)==0,"Landing");
        MenuKey('A');Snapshot("reboarded");Assert(F(79)==5,"Board again");
        if(c.TryGetProperty("sasune",out _)){
         // Controller itinerary only. First park south of the castle, then
         // north of the lake so the post-battle canoe is needed to return.
         Walk(255,"ULUUUUUUUULLLLLLLLLLLL");MenuKey('A');Snapshot("sasune-park");
         if(c.TryGetProperty("campaignSave",out _)){
          CampaignSave();done=true;return;
         }
         CastleRoad();
        }
       }
      }
     }
     done=true;return;
     int ReadGear(int at)=>Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)at);
     void PressGear(string sequence){foreach(char key in sequence)MenuKey(key);}
     void LeaveCastle(){
      Walk(29,"DDDDDDD");Walk(191,"DDDD");Walk(189,"DDDD");
      Walk(188,"DDDDDDDDDD");Walk(186,"RDDDDLDDDDDDDD");
     }
     void CastleRoad(){
      Walk(255,"U");Snapshot("sasune-gate");
      Walk(18,"UUUUUUUUURUULU");Snapshot("sasune-hall");
      Walk(25,"UULLLLUULLL");WindPad("U");AltarEvent("castle-sleep");Snapshot("sasune-rested");
      Walk(25,"RRRDDRRUUUURRUU");Snapshot("sasune-passage");
      Walk(26,"ULLUUUUULLDDDDDDLLLLLDDDRRRRRRRRRRRRRRRRRRUUULLLUUUUUUU");
      Walk(27,"DDDRR");MenuKey('U');TalkWind("castle-gil-a");
      Walk(27,"R");MenuKey('U');TalkWind("castle-gil-b");
      Walk(27,"LLULUU");
      Walk(187,"DDDDDDDRRRDDDLLLLLLLLLLLLLLLLLLUUURRRRRUUUUUURRDDDDDRRUUU");
      Walk(28,"UUUU");Walk(29,"UUUUUUU");TalkWind("ghost-king");
      LeaveCastle();Snapshot("sasune-return");Walk(255,"D");MenuKey('A');
      Assert(F(79)==5,"Board at castle "+Status());
      if(campaignResume){
       // The first airship cannot cross the ridge on the direct
       // route. Go around the south end and land just north of Ur.
       Walk(255,"RRRRRRRRRRRRRRRDDDDRRRRUUUUUUUUUUUUU");MenuKey('A');Snapshot("ur-parked");
       Walk(255,"D");Walk(114,"UUULLLLLLRRUUUUUULLUU");Walk(3,"DD");
       Walk(114,"DDRRRRU");
       void Buy(string name,string keys){
        Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
        Until(()=>Num("field_menu_phase")==14,"Counter "+name+" "+Status(),180);
        Keys("");Until(()=>Num("text_transfer_busy")==0,"Shop draw",400);
        Idle(5);StoryShot("buy-"+name);
        foreach(char key in keys)MenuKey(key);
        Assert(Num("field_menu_phase")==0,"Shop closed "+name+" "+Status());
        Snapshot("bought-"+name);
       }
       Walk(4,"UU");Buy("armor","ARADABBB");Walk(4,"DDDD");
       Walk(114,"DRRRRUU");Walk(5,"UU");Buy("swords","ARRADDABBB");Walk(5,"DDDD");
       Walk(114,"DDDDDDDDRRRU");Walk(8,"UUUURRRU");Buy("potion","ARRAABBB");
       Walk(8,"DLLLDDDD");Walk(114,"DLLLLLDDDD");Walk(255,"U");Snapshot("supply");
       // B281 applies the quantity discounts. Equip the swords and
       // armour via 9D9B, AD85/AE23/AB8F and 9C3C after trading.
       void PrepareCastleParty(){
        void WearGear(string move,int part,int id,int at){
         int slot=Enumerable.Range(0,32).First(j=>ReadGear(192+j)==id&&ReadGear(224+j)>0);
         PressGear(move+"A"+new string('D',slot/2)+(slot%2==1?"R":"")+"A");
         Assert(Num("field_menu_phase")==4&&ReadGear(at+part)==id,"Castle gear "+id+" "+Status());
        }
        for(int i=0;i<4;i++){
         int actor=256+64*i,eq=actor+256,cp=ReadGear(27);
         string who=new string('D',i);
         Assert(ReadGear(actor)==0&&cp>=8&&(ReadGear(actor+2)&192)==0,"Castle party "+i+" "+Status());
         bool mage=training&&i==3;
         PressGear("SDDA"+who+"ADDAABDDDA"+who+(mage?"ARDDAAB":"ARAAB"));
         Assert(Num("field_menu_phase")==0&&ReadGear(actor)==(mage?5:1)&&ReadGear(27)==cp-8,"Castle Fighter "+i+" "+Status());
         PressGear("SDDA"+who+"A");
         WearGear("",3,mage?30:36,eq);
         WearGear("D",5,mage?88:36,eq);
         WearGear("UR",0,98,eq);
         WearGear("D",1,115,eq);
         PressGear("BB");
         Assert(Num("field_menu_phase")==0,"Castle inventory closed "+Status());
        }
        Snapshot("castle-fighters");
       }
       PrepareCastleParty();
       if(training){
        // Fight on the two grass cells directly north of Ur. Stop
        // on earned levels, never on an RNG byte or a frame count.
        void Rest(){
         Walk(255,"D");Walk(114,"UUURRRRRU");Walk(8,"UUUURRRU");
         Walk(8,"DLLLUULLLLUUUUUURRRRRR");Snapshot("rest-before-"+entries.Count);
         WindPad("U");AltarEvent("night-"+entries.Count);Snapshot("rested-"+entries.Count);
         Assert(ReadGear(496)>0,"Ur restored magic "+Status());
         Walk(8,"LLLLLLDDDDDDRRRRDDDDDD");Walk(114,"DLLLLLDDDD");Walk(255,"U");
        }
        for(int n=0;Enumerable.Range(0,4).Any(i=>ReadGear(257+64*i)+1<trainingGoal.GetInt32());n++){
         Assert(n<1200,"Ur training budget "+Status());
         int prior=entries.Count;
         Walk(255,"LR");
         if(entries.Count!=prior){
          // A victory confirmation over the parked ship can board it.
          // Land on the same square before walking south into Ur.
          if(F(79)==5)MenuKey('A');
          Assert(F(79)==0,"Enter Ur on foot "+Status());
          Snapshot("growth-"+entries.Count);
          if(Enumerable.Range(0,4).Any(i=>(ReadGear(258+64*i)&128)!=0)){
           Walk(255,"D");Walk(114,"UUULLLLLLLU");Walk(6,"UUUURRRURURURRRRU");
           Snapshot("spring-before-"+entries.Count);
           TalkWind("revival-"+entries.Count);
           Walk(6,"DLLLLDLDDDLLLLLLLLUUULULLLLU");TalkWind("recovery-"+entries.Count);
           Walk(6,"DRRRRDDDDRRRRRDDD");
           Walk(114,"DRRRRRRRDDDD");Walk(255,"U");
          }
          Rest();
          Assert(Enumerable.Range(0,4).All(i=>(ReadGear(258+64*i)&192)==0),"Training casualties "+Status());
         }
        }
       }
       MenuKey('A');Assert(F(79)==5,"Ur flight "+Status());
       Walk(255,"DDDDDDDDDDDDDLLLLUUUULLLLLLLLLLLLLLL");Snapshot("castle-flight");
      }
      Walk(255,"UUURURRRURRRURURUUUUUL");MenuKey('A');Snapshot("sealed-park");
      if(campaignResume&&!djinn&&!c.TryGetProperty("sealed",out _)){CampaignSave();return;}
      SealedRoad();
     }
     void SealedRoad(){
      string stop="";
      if(campaignResume){
       // Use Cure first if the Red Mage can act. Use a Potion for
       // any remaining wounds, leaving the dead out of the target list.
       recover=()=>{
        int Hp(int i)=>ReadGear(268+64*i)+256*ReadGear(269+64*i);
        int Max(int i)=>ReadGear(270+64*i)+256*ReadGear(271+64*i);
        if(dwarfJourney||fireJourney||heinJourney)for(int i=0;i<4;i++){
         if((ReadGear(258+64*i)&192)!=64)continue;
         int needle=Enumerable.Range(0,32).FirstOrDefault(k=>ReadGear(192+k)==170&&ReadGear(224+k)>0,-1);
         if(needle<0)break;
         Idle(12);Snapshot("stone-"+entries.Count+"-"+i);
         PressGear("SA"+new string('D',needle/2)+(needle%2==1?"R":"")+"AA"+new string('D',i)+"ABB");
         Assert((ReadGear(258+64*i)&64)==0,"Gold Needle "+Status());
         Snapshot("clear-"+entries.Count+"-"+i);
        }
        if(owenJourney||dwarfJourney||fireJourney||heinJourney)for(int i=0;i<4;i++){
         if((ReadGear(258+64*i)&194)!=2)continue;
         int herb=Enumerable.Range(0,32).FirstOrDefault(k=>ReadGear(192+k)==175,-1);
         if(herb<0)break;
         Idle(12);Snapshot("herb-"+entries.Count+"-"+i);
         PressGear("SA"+new string('D',herb/2)+(herb%2==1?"R":"")+"AA"+new string('D',i)+"ABB");
         Assert((ReadGear(258+64*i)&2)==0,"Antidote "+Status());
         Snapshot("clean-"+entries.Count+"-"+i);
        }
        for(int n=0;n<4;n++){
         int slot=Enumerable.Range(0,32).FirstOrDefault(k=>ReadGear(192+k)==166&&ReadGear(224+k)>0,-1);
         bool canCast=djinn&&(ReadGear(711)&8)!=0&&(ReadGear(450)&240)==0&&ReadGear(496)>0;
         bool tunnel=southbound&&(F(24) is 123 or 183);
         if(templeJourney&&!owenJourney&&!fireJourney&&slot>=0)canCast=false;
         if((owenJourney||dwarfJourney||fireJourney||heinJourney)&&slot>=0&&Enumerable.Range(0,4).Any(i=>Hp(i)>0&&Hp(i)+80<Max(i)))canCast=false;
         if(tunnel&&slot>=0&&(passagePlan is "supplies" or "reserve"))canCast=false;
         bool conserve=!owenJourney&&tactic!=""&&entries.Count==1||tunnel&&passagePlan=="careful"||templeJourney&&practice&&F(24)==255&&entries.Count<12;
         int who=Enumerable.Range(0,4).Where(i=>(ReadGear(258+64*i)&192)==0&&Hp(i)>0&&
          (dwarfJourney&&F(24)==119?Hp(i)<Max(i):owenJourney||dwarfJourney||fireJourney||heinJourney?4*Hp(i)<3*Max(i):conserve?5*Hp(i)<3*Max(i):djinn?Hp(i)<Max(i):4*Hp(i)<=3*Max(i)))
          .OrderBy(i=>Hp(i)).FirstOrDefault(-1);
         if(who<0)break;
         if(canCast){
          int hp=Hp(who),mp=ReadGear(496);
          Idle(12);Snapshot("cure-before-"+stop+entries.Count+"-"+n);
          PressGear("SDADDDAA"+((ReadGear(711)&7)!=0?"R":"")+"A"+new string('R',who)+"ABB");
          Assert(Num("field_menu_phase")==0&&ReadGear(496)==mp-1&&Hp(who)>hp,"Cave Cure "+Status());
          Snapshot("cure-after-"+stop+entries.Count+"-"+n);
          continue;
         }
         if(slot<0)break;
         int before=Hp(who),count=ReadGear(224+slot);
         Idle(12);Snapshot("medicine-"+stop+entries.Count+"-"+n);
         PressGear("SA"+new string('D',slot/2)+(slot%2==1?"R":"")+"AA"+new string('D',who)+"ABB");
         Assert(Num("field_menu_phase")==0&&ReadGear(224+slot)==count-1&&Hp(who)>before,"Cave Potion "+Status());
         Snapshot("treated-"+stop+entries.Count+"-"+n);
        }
       };
      }
      if(fromValley)return;
      Walk(255,"U");Snapshot("sealed-gate");
      if(djinn){
       Walk(103,"DDDDDDDDDDDLLLLDDDDRRRRRRRRRUURRUURRUUURRRRUUUUUR");
       MenuKey('U');Snapshot("book-before");TalkWind("cure-book");
       int slot=Enumerable.Range(0,32).First(i=>ReadGear(192+i)==252&&ReadGear(224+i)>0);
       PressGear("SA"+new string('D',slot/2)+(slot%2==1?"R":"")+"AADDDABB");
       Assert(Num("field_menu_phase")==0&&(ReadGear(711)&8)!=0,"Cure scroll "+Status());
       Snapshot("cure-learned");
       Walk(103,"LDDDDDRRRRDDDDDDDDLLLLLLDLDDDDRRRRRRRRRDD");
      }else Walk(103,"DDDDDDDDDDDLLLLDDDDRRRRRRRRRUURRUURRUUURRRRRRRRDDDDDDDDLLLLLLDLDDDDRRRRRRRRRDD");
      Walk(104,"DDRRRUURRRR");MenuKey('U');TalkWind("skull");
      Assert(Core.GetMemoryValue(7,Addr("map_workspace")+19*32+25)==94,"B8A6 skull passage");
      Walk(104,"RURR");Walk(105,"RR");TalkWind("sara");
      Walk(105,"DDD");Snapshot("sealed-deep");
      // EA56 picks 208..211 for Sara, 212..215 for Cid. Verify the
      // initial line, all replies and the first wrap on a real B press.
      void GuestAdvice(string guest,uint first){
       for(int i=0;i<5;i++){
        string label=guest+"-advice-"+i;
        Audit.SetInputOverrides(0,new Audit.Buttons{B=1});
        Until(()=>Num("npc_active")!=0,"Guest interaction "+label+" "+Status(),120);
        AltarEvent(label);Snapshot(label+"-done");
        Assert(Num("npc_text_id",2)==first+(uint)(i==4?1:i),"Guest reply "+label+" "+Status());
       }
      }
      Walk(106,"DDDD");GuestAdvice("sara",121);
      Walk(106,"LLDDDDDDLDDLLLLLDLLDDDDDRRRRRRRDRDDDR");MenuKey('R');TalkWind("cave-wind");
      if(campaignResume&&!djinn){recover=null;return;}
      if(djinn){stop="wind-";recover?.Invoke();stop="";}
      Walk(106,"ULUULULLLLLLLUUUUURUUUUUURUUUULULLLLLLLDDDDLLLLLLLLDDDDDDDLDDDDDDDDRRRR");
      if(!djinn)recover=null;Snapshot("djinn-gate");WindPad("R");
      int page=0;
      for(int i=0;Num("scene_phase")==1;i++){
       Assert(i<2000,"Djinn approach "+Status());
       if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
        Idle(3);StoryShot("djinn-line-"+page++);PageButton();
       }else JourneyFrame();
      }
      Assert(Num("scene_formation",2)==78,"B70F Djinn");
      Battle(false);AltarEvent("seal");Snapshot("seal-return");
      Assert(F(24)==29&&Num("scene_result")==64,"Sasune throne "+Status());
      Walk(29,"UUUUUUU");TalkWind("canoe");
      Assert((Core.GetMemoryValue(7,Addr("ff3_game_state")+46)&1)!=0,"Royal canoe");
      LeaveCastle();Snapshot("sasune-free");
      Walk(255,"DDDRRUUUUUURRURRRURURUUUUUL");Snapshot("sealed-bank");
      MenuKey('A');Assert(F(79)==5,"Recover the airship "+Status());
      Walk(255,"DDDRDDDDDDDDDDDDDDDRRRDDDDRRRR");MenuKey('A');Walk(255,"R");
      Snapshot("kazus-free");Walk(10,"UU");WindPad("R");AltarEvent("cid-join");Snapshot("cid-guest");GuestAdvice("cid",107);Walk(10,"RRUUU");Snapshot("cid-walk");
      if(c.TryGetProperty("canaan",out _)){
       // Controller-only continuation. The F0 pages for Taka and
       // F1 10 for Cid are read from the same live event interpreter.
       Walk(10,"URRUURRRRRRRRRUUUUULLLU");Snapshot("smith-gate");
       Walk(14,"UUUU");MenuKey('U');TalkWind("smith");
       MenuKey('U');TalkWind("smith-repeat");Walk(14,"DDDDDD");
       Walk(10,"DRRRDDDDDLLLLLLLLDDDDDLLDLLLDDD");Snapshot("kazus-upgraded");
       Walk(255,"L");Idle(50);MenuKey('A');Assert(F(79)==5,"Cid boarding "+Status());
       Walk(255,"UUUULLLLLLLLL");Snapshot("boulder-near");
       Walk(255,"L");
       bool blast=false;
       for(int i=0;i<1800;i++){
        if(Num("npc_active")!=0&&Num("npc_event")==17&&Core.GetMemoryValue(7,Addr("npc_execution")+1)==239){
         uint clock=Num("world_oam_clock");
         if(!blast&&clock is >=14 and <=26){StoryShot("boulder-burst");blast=true;}
        }
        if(F(79)==0&&F(19)==0&&Num("npc_active")==0&&(Core.GetMemoryValue(7,Addr("ff3_game_state")+47)&64)==0)break;
        JourneyFrame();
       }
       Assert(blast&&F(79)==0&&F(19)==0&&Num("npc_active")==0,"EF 01 return "+Status());
       Snapshot("boulder-gone");
       Walk(255,"UL");
       // B716 can defer the second-to-last step for half a clock
       // period. Wait for the walking guest to turn, then for a
       // complete LCD frame with the settled pose on both sides.
       string lastPage="";
       for(int i=0;i<64;i++){
        Idle(1);
        uint guest=Addr("field_guest");
        string guestPage=Mem(44,0,160);
        if(Core.GetMemoryValue(7,guest+6)==0&&Core.GetMemoryValue(7,guest+9)==0&&
           Core.GetMemoryValue(7,guest+4)==F(4)&&F(64)==0&&F(66)==0&&
           guestPage==lastPage&&guestPage==Mem(7,(uint)F(46)<<8,160))break;
        Assert(i<63,"B716 follower after boulder");lastPage=guestPage;
       }
       StoryShot("boulder-crossed");
       Walk(255,"LLDDDDDDDRDRDDRDRRDRR");Snapshot("canaan");
       WindPad("U");AltarEvent("cid-leave");Snapshot("cid-left");
       Assert(F(24)==31&&Core.GetMemoryValue(7,Addr("ff3_game_state")+11)==0,"EE 00 Cid "+Status());
       Walk(31,"D");Walk(255,"U");Walk(255,"D");Walk(31,"U");Snapshot("cid-absent");
       if(c.TryGetProperty("desch",out _)){
        Snapshot("arrival");
        void Desk(){
         Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
         Until(()=>Num("field_menu_phase")==14,"Canaan counter "+Status(),220);
         Keys("");Until(()=>Num("text_transfer_busy")==0,"Reception",400);Idle(16);
        }
        void Browse(string label,uint kind){
         Desk();Assert(Num("shop_type")==kind,"AF68 "+label);StoryShot("canaan-"+label+"-counter");
         MenuKey('A');Idle(12);MenuKey('A');Idle(12);StoryShot("canaan-"+label+"-list");
         Assert(Num("field_menu_phase")==16,"Wares "+label);
         foreach(char x in "BBB"){MenuKey(x);Idle(12);}
         Assert(Num("field_menu_phase")==0,"Close "+label);Snapshot("canaan-"+label+"-closed");
        }
        Walk(31,"UUULUULUUUUUUULLLLLLLU");Walk(36,"UU");Browse("armor",8);Walk(36,"DDDD");
        Walk(31,"DRRURRRRRRRRRRRRDDRRU");Walk(38,"UUU");Browse("magic",10);Walk(38,"DDDDD");
        Walk(31,"DLDDDDDRDRRU");Walk(39,"UU");Browse("weapon",7);Walk(39,"DDDD");
        Walk(31,"DLLLDLLULLLLLLDLLLLLLLLU");Snapshot("inn");Walk(41,"UUURRRUR");MenuKey('U');Browse("item",9);
        Walk(41,"DLLLLU");Desk();StoryShot("fee");MenuKey('A');Idle(12);MenuKey('A');
        Until(()=>Num("npc_active")!=0,"Inn script",160);
        AltarEvent("inn-sleep");Snapshot("rested");
        if(F(24)==41)Walk(41,"D");Snapshot("outside");
        Walk(31,"DRRRRRRRRUUUUUUUUURRRRUURRRRRURRUURRUUUURUUUULLLLDDDLLLLDLLLDDDDDDDDDDDLDDDDRRRRRDDDDDRRRRRRUURR");
        Snapshot("water");MenuKey('D');TalkWind("elixir");
        Walk(31,"LLDDLLLLLLUUUUULLLLULUUURUUUUUUUUUUURRRURRURRUURRRDRDDDDDDLDLLDDDLLLLDDLLLLLUUUULLUUULLLLLLLU");
        Snapshot("home");Walk(33,"UUULUUULLUULL");Snapshot("wife");
        MenuKey('U');TalkWind("before");
        MenuKey('B');Assert(Num("field_menu_phase")==6,"Wife item");
        int elixirSlot=Enumerable.Range(0,32).First(i=>Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)(192+i))==168);
        for(int i=0;i<elixirSlot/2;i++)MenuKey('D');
        if((elixirSlot&1)!=0)MenuKey('R');MenuKey('A');AltarEvent("cure");Snapshot("cured");
        Walk(33,"DL");MenuKey('U');TalkWind("cid-wall");

        Walk(33,"UU");TalkWind("candle");Walk(33,"DDDLLLLLLLLLLLLLLDDDDDD");Snapshot("vault");
        Walk(35,"DDLDLDDRR");MenuKey('D');TalkWind("vault-box");
        Walk(35,"LLUURURUU");Snapshot("return-cellar");
        Walk(33,"UUUUUURRRRRRRRRRRR");MenuKey('U');TalkWind("inside");
        Walk(33,"RRRRRRRDDDDDRDDD");Snapshot("back-town");
        Walk(31,"DRRDDDDDDDRRRRRDDDDDDDDRDDRDDDDD");Snapshot("outside-town");
        Walk(255,"LDDDRRR");Idle(4);AltarEvent("dragon");Snapshot("mountain");
        Walk(92,"UURRRRRRUUUUULLLLLLLLLDDLLLUUUUUURURRRRRRRRRRRRRRRUUUUULLLLLUULLLLLLLUUUUUUUUU");Snapshot("summit");
        Walk(255,"U");Idle(4);AltarEvent("lift");Snapshot("nest");
        Walk(94,"UUUULL");MenuKey('L');TalkWind("bush");
        Walk(94,"R");MenuKey('L');
        Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
        Until(()=>Num("npc_active")!=0,"Nest talk "+Status(),120);Keys("");
        int nestPage=0;
        for(int i=0;Num("scene_phase")==1;i++){
         Assert(i<3500,"Nest before F7 "+Status());
         if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
          Idle(3);StoryShot("nest-line-"+nestPage++);PageButton();
         }else JourneyFrame();
        }
        Assert(Num("scene_formation",2)==85,"F7 Bahamut "+Status());
        Battle(false,true);AltarEvent("escape");Snapshot("desch");
        Assert(F(24)==255&&Num("scene_result")==2&&Core.GetMemoryValue(7,Addr("ff3_game_state")+11)==3,"Desch "+Status());
       }
      }
     }
    }
    bool replacementSave=paired&&c.TryGetProperty("replace",out var replacementKey)&&replacementKey.ValueKind==JsonValueKind.Number;
    Assert(Num("world_loaded")== (replacementSave||crossing||c.TryGetProperty("jobRoute",out _)?1:Math.Min(pass,1))&&Num("story_world")==1,"Battery selection "+Status());
    Snapshot("start");
    if(c.TryGetProperty("resumeSlot",out _)){
     Walk(255,"U");Walk(137,string.Concat(Enumerable.Repeat("DU",64)));
     Assert(done&&entries.Count==1,"First encounter defeat");
     done=false;Walk(255,"D");Snapshot("moved");
     if(c.GetProperty("resumeSlot").GetInt32()==3){
      // Walk back to the gate from the resumed save. No reset, injection
      // or state copy between the two defeats.
      Walk(255,"UU");Walk(137,string.Concat(Enumerable.Repeat("DU",64)));
      Assert(done&&entries.Count>=2,"Re-entry after defeat");
      done=false;Walk(255,"D");Snapshot("moved");
     }
     done=true;return;
    }
    if(c.TryGetProperty("divisionRoute",out var divisionRoute)){
     foreach(var leg in divisionRoute.EnumerateArray()){
      var map=leg.GetProperty("map").GetByte();
      var path=leg.GetProperty("path").GetString()!;
      Walk(map,path);
      Snapshot("landing-"+commands.Count);
      Assert(F(24)==leg.GetProperty("to").GetByte()&&F(23)==3,"Wrong destination "+Status());
     }
     Assert(Num("story_world")==1&&Num("scene_cycles")==entries.Count,"Return via the same gate");
     done=true;return;
    }
    if(c.TryGetProperty("divisionMap",out var divisionMap)){
     // The gate test uses the regular overworld tile. Deeper floors
     // start at their transition, before any field RNG/BD4D selection.
     byte id=divisionMap.GetByte();
     if(id==137)Walk(255,"U");
     else{
      Assert(id is >=167 and <=175 or >=138 and <=147,"Division submap");
      Put("story_destination",id);Put("story_transition",128);
      Until(()=>Num("story_world")==0&&Num("story_transition")==0,"Division transition");
     }
     if(c.TryGetProperty("divisionCounter",out var counter))
      Core.SetMemoryValue(7,Addr("field")+76,counter.GetByte());
     Snapshot("dungeon");
     if(c.TryGetProperty("unusedDoor",out var door)){
      Assert(id==174,"Detached room");
      var startXY=Bytes("field",2);
      foreach(char key in "UDLR"){
       Keys(key.ToString());for(int j=0;j<8;j++)JourneyFrame();
       Idle();Assert(F(24)==id&&F(5)==0&&Bytes("field",2)==startXY,"Unexpected exit from isolated landing");
      }
      // Diagnostic position only. Exercise the actual step onto the
      // surviving staircase, including the destination resolver.
      Core.SetMemoryValue(7,Addr("field"),door[0].GetByte());
      Core.SetMemoryValue(7,Addr("field")+1,door[1].GetByte());
      // Align the diagnostic cache origin as in ff3_field_render.
      Core.SetMemoryValue(7,Addr("field")+44,(byte)((door[0].GetByte()*2+1)&127));
      Core.SetMemoryValue(7,Addr("field")+45,(byte)((door[1].GetByte()*2+2)&127));
      Walk(id,"U");Snapshot("unused-175");
      Assert(F(24)==175,"Detached stair");done=true;return;
     }
     if(c.TryGetProperty("divisionSeed",out var startSeed)){
      Put("scene_rng_seed",startSeed.GetByte());Put("scene_rng_ready",1);
     }
     Walk(id,c.GetProperty("inside").GetString()!);
     Assert(done&&entries.Count==1,"Division encounter "+Status());
     return;
    }
    if(c.TryGetProperty("jobSwitch",out var itinerary)){
     // Real controller actions only, from a previous victory battery.
     foreach(var step in itinerary.EnumerateArray()){
      string label=step.GetProperty("label").GetString()!;
      foreach(char key in step.GetProperty("keys").GetString()!)MenuKey(key);
      if(label=="ask"){
       // 96DA / A305 cannot dismiss until ALL keys have been released.
       Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
       Until(()=>Num("field_menu_message")==112,"Change-job confirmation",180);
       for(int j=0;j<96;j++)JourneyFrame();
       Audit.SetInputOverrides(0,new Audit.Buttons{Right=1});
       for(int j=0;j<8;j++)JourneyFrame();
       Idle();
      }
      uint phase=step.GetProperty("phase").GetUInt32(),msg=step.GetProperty("msg").GetUInt32();
      Assert(Num("field_menu_phase")==phase&&Num("field_menu_message")==msg&&
       (phase<3||Num("field_menu_pick")==step.GetProperty("pick").GetUInt32()),
       "Switch "+label+" phase="+Num("field_menu_phase")+" msg="+Num("field_menu_message")+" pick="+Num("field_menu_pick")+" "+Status());
      if(label=="changed"){
       // Measure OAM publication without injecting the pose or its clock.
       uint at=4*(4+6*Num("field_menu_actor"))+2,previous=Core.GetMemoryValue(44,at);
       for(int i=0,n=0;n<3;i++){
        Assert(i<90,"Menu pose did not alternate "+Status());
        Idle(1);uint tile=Core.GetMemoryValue(44,at);
        if(tile!=previous){
         previous=tile;Idle(3);StoryShot("job-pose-"+n++);
        }
       }
      }
      Snapshot("job-"+label);
     }
     if(c.TryGetProperty("afterChange",out var pathToBattle)){
      // Never save, reload, re-initialize the field or seed a battle here.
      // Only walk from the current overworld tile until the first encounter.
      Assert(c.GetProperty("roundOnly").GetBoolean()&&c.TryGetProperty("jobRoute",out _),"First encounter route");
      Walk(255,pathToBattle.GetString()!);
      if(!done){
       byte firstMap=hein?(byte)107:(byte)181;
       Assert(F(24)==firstMap&&Num("story_world")==0,"First gate "+Status());
       Snapshot("dungeon");
       Walk(firstMap,c.GetProperty("inside").GetString()!);
      }
      Assert(done&&entries.Count==1,"First battle did not complete "+Status());
      return;
     }
     if(itinerary.GetArrayLength()>0){
      Menu(1);MenuKey('A');Assert(Num("world_save")==2,"Changed party battery save");
      Snapshot("saved");MenuKey('B');
     }
     Idle(45);done=true;return;
    }
    if(crossing){
     if(pass==0&&passage.GetProperty("world").GetInt32()==2){
      Walk(255,"D");Idle();Assert(F(79)==3,"Board Enterprise "+Status());
      Enterprise(4);Snapshot("takeoff");
     }
     Assert(paired&&pass>=0&&pass<=2&&F(79)>=4,"Paired airborne travel "+Status());
     void Cross(string button,string arrival){
      uint revision=Num("story_revision"),world=F(23),vehicle=F(79);
      string key=passage.GetProperty(button).GetString()!;
      Assert(key.Length==1&&"RLUD".Contains(key),"Boundary direction");
      // C966 hides the party and can bypass the ordinary CA67 step.
      // Release as soon as the game accepts the move or arms the change.
      recordingBoundary=true;
      Keys(key);
      for(int i=0;Num("story_revision")==revision;i++){
       Assert(i<900,"World boundary "+Status());
       JourneyFrame();
       if(F(5)!=0||F(10)!=0||Num("story_transition")!=0)Keys("");
      }
      Keys("");
      Snapshot(arrival);recordingBoundary=false;
      Assert(F(23)!=world&&F(24)==255&&F(79)==vehicle&&Num("story_world")==1&&Num("story_revision")==revision+1,"Single airborne crossing "+Status());
     }
     if(pass==2){
      if(passage.TryGetProperty("loop",out var loop)&&loop.GetBoolean()){
       Walk(255,passage.GetProperty("unsaved")[1].GetString()!);
       Snapshot("loop-approach");
       Cross("through","loop-floating");
       Cross("exit","loop-surface");
      }
      Idle(30);done=true;return;
     }
     string path=passage.GetProperty(pass==0?"to":"back").GetString()!;
     if(path.Length!=0)Walk(255,path);
     Snapshot("approach");
     Cross(pass==0?"through":"exit","arrival");
     Menu(1);Press(new Audit.Buttons{A=1});Until(()=>Num("world_save")>=2,"Save across worlds",180);
     Assert(Num("world_save")==2,"Crossing save committed");
     Snapshot("saved");Press(new Audit.Buttons{B=1});
     Assert(Num("world_save")==0,"Close crossing save");
     Walk(255,passage.GetProperty("unsaved")[pass].GetString()!);
     Snapshot("unsaved");Idle(30);done=true;return;
    }
    uint Box(uint x)=>Core.GetMemoryValue(7,Addr("map_workspace")+16*32+x);
    void OpenBox(uint x,string direction,uint item){
     string key="box-"+x;
     Keys(direction);Until(()=>F(4)==(direction=="L"?2:1),"Face "+key,80);Idle();
     Assert(F(5)==0&&Box(x)==124,"Unopened "+key);
     Snapshot(key+"-before");
     Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
     Until(()=>F(19)==2&&Num("text_visible")==1,"Open "+key+" "+Status(),300);Idle();
     Assert(Box(x)==125&&Num("npc_text_id",2)==345&&Core.GetMemoryValue(7,Addr("text_context")+4)==item,"Treasure "+key);
     Note(key+"-notice");Press(new Audit.Buttons{A=1});
     Until(()=>F(19)==0&&Num("text_visible")==0,"Close "+key,180);Snapshot(key+"-after");
     var once=Bytes("ff3_game_state",1024);
     Press(new Audit.Buttons{A=1});
     Assert(Num("text_visible")==0&&F(19)==0&&Bytes("ff3_game_state",1024)==once,"No repeat "+key);
    }
    if(c.TryGetProperty("towerPath",out var tower)){
     var path=tower.GetString()!;
     void Input(string keys){foreach(char key in keys)MenuKey(key);}
      // Between encounters use the save's Phoenix Downs and Hi-Potions.
      // A033 owns consumption, including the field RNG advances.
      void Recover(){
       int Read(int offset)=>Core.GetMemoryValue(7,Addr("ff3_game_state")+(uint)offset);
       int Word(int offset)=>Read(offset)+256*Read(offset+1);
       for(int member=0;member<4;member++){
        int actor=256+64*member;
        bool fallen=(Read(actor+2)&128)!=0;
        bool stone=(Read(actor+2)&64)!=0;
        if(!fallen&&!stone&&Word(actor+12)>Word(actor+14)/2)continue;
        Idle(12);
        File.AppendAllText(Text("output")+".progress",$"heal {frames} {member} {Word(actor+12)}\n");
        Input("SADDDD"+(stone?"":"R"));
        void Use(int slot,int item){
         int left=Read(224+slot);
         Assert(Num("field_menu_pick")==slot&&Read(192+slot)==item&&left>0,"Medicine "+slot);
         Input("AA"+new string('D',member)+"A");
         Assert(Read(224+slot)==left-1,"Consumed medicine");
        }
        if(stone){Use(8,170);MenuKey('R');}
        if(fallen)Use(9,169);
        // Reviving at one HP otherwise costs six to eight Hi-Potions.
        // Use the save's three Elixirs first on the long fighting route.
        if((towerRoute||c.TryGetProperty("eurekaWalk",out _))&&fallen&&Read(202)==168&&Read(234)>0){
         MenuKey('L');MenuKey('D');Use(10,168);
        }else{
         MenuKey('D');
         while(Word(actor+14)-Word(actor+12)>=350)Use(11,167);
        }
        Input("BB");
        Assert(Num("field_menu_phase")==0,"Close items");
       }
      }
     void Mirror(int destination,params int[] maps){
      int next=0,prior=F(24),last=0;
      Keys("U");
      for(int i=0;i<12000;i++){
       JourneyFrame();
       if(i==5)Keys("");
       if(F(24)!=prior){
        prior=F(24);Assert(next<maps.Length&&maps[next++]==prior,"Mirror map "+prior);
        File.AppendAllText(Text("output")+".progress","mirror-map "+prior+" "+frames+"\n");
       }
       if(Num("text_visible")!=0){
        int id=(int)Num("npc_text_id",2);
        if(last!=id){Note("mirror-text-"+id);last=id;}
        Audit.SetInputOverrides(0,new Audit.Buttons{A=(byte)(i%24<4?1:0)});
       }else if(i>5)Keys("");
       if(F(24)==destination&&F(19)==0&&Num("npc_active")==0&&Num("story_transition")==0){
        Assert(next==maps.Length,"Mirror route");Idle(20);return;
       }
      }
      throw new Exception("Mirror did not complete "+Status());
     }
     Walk(255,"D");Snapshot("north-door");
     Walk(185,"U");Snapshot("north-exit");
     Walk(255,"U");Snapshot("tower-entrance");
     Assert(F(24)==187&&Core.GetMemoryValue(7,Addr("object_part1"))==4,"Sealed tower");
     // Slot 4 is the escape item in the unchanged surface save.
     if(c.GetProperty("eureka").GetBoolean()){
      Walk(187,"UUUUUUUUUU");Snapshot("eureka-gate");
      Walk(74,"UUUUU");Press(new Audit.Buttons{Up=1});
      Assert(F(24)==74&&((F(1)+7)&63)==13,"Eureka barrier");
      Press(new Audit.Buttons{A=1});Until(()=>Num("text_visible")!=0,"Gate text",180);
      Assert(Num("npc_text_id",2)==968,"Eureka text");Note("eureka-text");
      for(int page=0;Num("text_visible")!=0;page++){
       Assert(page<8,"Eureka pages");Press(new Audit.Buttons{A=1});
      }
      Until(()=>F(19)==0,"End gate dialogue",180);
      var beforeKey=Bytes("ff3_game_state",1024);
      Input("BBBDDDDDDRA"); // cancel, then offer the tower key
      Assert(Num("field_menu_phase")==0&&Bytes("ff3_game_state",1024)==beforeKey,"Wrong gate key");
      Input("BDDDDDDD");Assert(Num("field_menu_pick")==14,"Eureka key");Note("eureka-key");
      MenuKey('A');
      if(c.GetProperty("denied").GetBoolean()){
       Until(()=>Num("text_visible")!=0,"Rejected key text",600);
       Assert(Num("npc_text_id",2)==235&&Num("npc_event")==103,"F1 EB rejection");
       for(int page=0;Num("text_visible")!=0;page++){
        Assert(page<8,"Rejected pages");Press(new Audit.Buttons{A=1});
       }
       Until(()=>F(19)==0&&Num("npc_active")==0,"Rejected key end",600);
       Press(new Audit.Buttons{Up=1});Idle(20);Snapshot("eureka-denied");
       done=true;return;
      }
      Until(()=>F(19)==0&&Num("npc_active")==0,"Gate event",600);Snapshot("eureka-open");
      Walk(74,"UUU");Mirror(231,73,231);Snapshot("eureka-in");
      if(c.TryGetProperty("eurekaWalk",out var eurekaRoute)){
       Walk(231,eurekaRoute.GetProperty("down").GetString()!);Snapshot("eureka-lower");
       byte branch=eurekaRoute.GetProperty("branch").GetByte();
       if(branch>=235)recover=Recover;
       Walk(232,eurekaRoute.GetProperty("lower").GetString()!);
       if(branch!=0){
        Snapshot("branch-in");
        Walk(branch,eurekaRoute.GetProperty("explore").GetString()!);Snapshot("branch-turn");
        Walk(branch,eurekaRoute.GetProperty("leave").GetString()!);
       }
       Snapshot("eureka-turn");
       if(eurekaRoute.GetProperty("trap").GetBoolean()){
        // The chest at (2,19) issues F5A1 directly after item receipt.
        // Preserve the original chest switch and bag from the save.
        uint cell=Addr("map_workspace")+19*32+2,cycles=Num("scene_cycles");
        Assert(F(4)==2&&Core.GetMemoryValue(7,cell)==124,"Eureka chest before opening");
        Press(new Audit.Buttons{A=1});
        Until(()=>F(19)==2&&Num("text_visible")==1,"Eureka trap text",360);
        Assert(Num("npc_text_id",2)==258&&F(10)==32&&F(77)==238&&
         Core.GetMemoryValue(7,cell)==125,"F5A1 chest trigger before battle");
        Note("eureka-trap-text");
        for(int i=0;F(19)==2;i++){
         Assert(i<6,"Close trap text");Press(new Audit.Buttons{A=1});
        }
        Battle(false);Snapshot("eureka-trap-win");
        Assert(F(24)==232&&Core.GetMemoryValue(7,cell)==125&&Num("scene_cycles")==cycles+1,"Trap field return");
        var once=Bytes("ff3_game_state",1024);
        Press(new Audit.Buttons{A=1});
        Assert(Num("scene_phase")==1&&Num("text_visible")==0&&F(10)==0&&
         Num("scene_cycles")==cycles+1&&Bytes("ff3_game_state",1024)==once,"No duplicate chest battle or item");
       }
       Walk(232,eurekaRoute.GetProperty("back").GetString()!);Snapshot("eureka-parent");
       Walk(231,eurekaRoute.GetProperty("up").GetString()!);Snapshot("eureka-restored");
      }
      Mirror(75,73,75);Snapshot("eureka-back");
      Walk(75,"DDDDDDDDDD");Snapshot("eureka-tower");
      Walk(156,"U");Snapshot("eureka-again");
      Idle(45);done=true;return;
     }
     Input("SADDAA");Assert(Num("field_menu_message")==0x78,"Tower escape denied");
     Note("escape-denied");Input("ABBB");
     Assert(Num("field_menu_phase")==0,"Close escape prompt");
     if(c.TryGetProperty("ascent",out _)){
      // Use real party commands. Unequip and switch the first two members
      // to Thief at the entrance. The command still runs in initiative order.
      if(!c.GetProperty("towerBattles").GetBoolean())foreach(string member in new[]{"","D"}){
       Input("SDDA"+member+"ADDAABDDDA"+member+"ADDDDAAB");
       Assert(Num("field_menu_phase")==0,"Close Jobs");
      }
      Snapshot("expedition");
      recover=Recover;
     }
     if(c.GetProperty("towerCalls").GetBoolean()){
      if(replacementSave)Idle(c.GetProperty("wait").GetInt32());
      foreach(char step in path){Walk(187,step.ToString());if(entries.Count>0)break;}
      Idle(45);done=true;return;
     }
     Walk(187,path[..^1]);Snapshot("tower-lock");
     Press(new Audit.Buttons{Up=1});Assert(F(24)==187&&F(5)==0,"Closed gate collision");
     Press(new Audit.Buttons{A=1});
     Until(()=>Num("text_visible")!=0,"Door dialogue",180);
     Assert(Num("npc_text_id",2)==774,"Source seal text");
     Note("lock-text");
     for(int page=0;Num("text_visible")!=0;page++){
      Assert(page<4,"Seal pages");Press(new Audit.Buttons{A=1});
     }
     Until(()=>F(19)==0,"End dialogue",180);
     var locked=Bytes("ff3_game_state",1024);
     Input("BB");Input("BDDDDDDDA"); // cancel, then present the other key
     Assert(Num("field_menu_phase")==0&&Bytes("ff3_game_state",1024)==locked,"Rejected key");
     Input("BDDDDDDR");
     Assert(Num("field_menu_phase")==6&&Num("field_menu_pick")==13,"Tower key selected");
     Note("tower-key");MenuKey('A');
     Until(()=>F(19)==0&&Num("npc_active")==0,"Seal event",600);
     Snapshot("unlocked");
     Assert(Core.GetMemoryValue(7,Addr("object_part1"))==0,"Object 09");
     Walk(187,"U");Snapshot("tower-second");
     if(c.TryGetProperty("ascent",out var climb)){
      if(c.GetProperty("towerGuard").GetBoolean()){
       // Exercise the first natural 342 fight and its field cure on 188.
       int before=entries.Count;
       foreach(char step in climb[0].GetProperty("path").GetString()!){
        Walk(188,step.ToString());if(entries.Count>before)break;
       }
       Assert(entries.Count>before&&Num("scene_formation",2)==342,"Expected first 188 encounter");
       Snapshot("guard-end");Idle(45);done=true;return;
      }
      foreach(var floor in climb.EnumerateArray()){
       var map=floor.GetProperty("map").GetByte();
       Walk(map,floor.GetProperty("path").GetString()!);Snapshot("above-"+map);
      }
      Walk(203,"UUUUUULLUUUURRUU");Snapshot("mirror-front");
      Mirror(204,83,203,154,203,155,203,26,203,0,203,204);Snapshot("mirror-end");
      Idle(45);done=true;return;
     }
     Walk(188,"UD");Snapshot("tower-parent");
     Walk(187,c.GetProperty("towerReturn").GetString()!);Snapshot("tower-out");
     Idle(45);done=true;return;
    }
    if(c.TryGetProperty("northGate",out var northern)&&northern.GetBoolean()){
     var routeNorth=c.GetProperty("stairs");
     Walk(255,"D");Snapshot("northern-entry");
     Assert(F(24)==185&&Box(11)==(pass==0?124:125)&&Box(21)==(pass==0?124:125),"Saved flags at 185");
     if(pass==0){
      if(c.TryGetProperty("northJobs",out var changeLeader)&&changeLeader.GetBoolean()){
       // Slot 3 has the second member leading the party. Select that
       // member independently in each pane. No party or battle writes.
       string pathKeys=c.GetProperty("northKit").GetBoolean()
        ?"SDDADADDAABDDDADADDDDRAAUUUADAADDDDDDDDABB"
        :"SDDADADDAABDDDADARAAB";
       foreach(char key in pathKeys)MenuKey(key);
       Assert(Num("field_menu_phase")==0&&Num("world_save")==0,"Indoor job change");
       Snapshot("new-leader");
      }
      Walk(185,routeNorth[11].GetString()!);Snapshot("labyrinth-reverse");
      Walk(151,"U");Snapshot("labyrinth-last");
      Walk(186,routeNorth[8].GetString()!);OpenBox(11,"L",29);
      Walk(186,routeNorth[9].GetString()!);OpenBox(21,"R",5);
      Walk(186,routeNorth[10].GetString()!);Snapshot("labyrinth-exit");
      Menu(1);MenuKey('A');Assert(Num("world_save")==2,"Northern save");Snapshot("saved");
      MenuKey('B');Walk(255,"D");Snapshot("labyrinth-north");
      Assert(F(24)==185&&Box(11)==125&&Box(21)==125,"Re-enter shared treasure layout");
     }else{
      Walk(185,"U");Snapshot("labyrinth-exit");
     }
     Idle(45);done=true;return;
    }
    if(c.TryGetProperty("jobs",out var jobProbe)&&jobProbe.GetBoolean()){
     void Inputs(string keys,string label,uint phase,uint msg=0){
      foreach(char key in keys)MenuKey(key);
      Assert(Num("field_menu_phase")==phase&&Num("field_menu_message")==msg,"Menu "+label+" "+Num("field_menu_phase")+" msg="+Num("field_menu_message")+" item="+Num("field_menu_pick")+" "+Status());
      Snapshot("job-"+label);
     }
     if(c.TryGetProperty("spells",out var spells)&&spells.GetBoolean()){
      void TapRoom(bool right){
       Audit.SetInputOverrides(0,new Audit.Buttons{Left=(byte)(right?0:1),Right=(byte)(right?1:0)});
       JourneyFrame();JourneyFrame();Idle(5);
      }
      void Restore(string label){
       MenuKey('B');
       Until(()=>Num("story_transition")==0&&Num("field_menu_phase")==0,"Map return",480);
       Idle(10);Snapshot("job-"+label);
      }
      void Escape(string label){
       MenuKey('A');
       Until(()=>Num("story_transition")==0&&Num("story_world")==1,"Return "+label,480);
       Idle(10);Snapshot("job-"+label);
      }
      if(pass==1){
       Inputs("SDAA","loaded",9);Inputs("BB","restored",0);
      }else if(hein){
       Inputs("SDAAAA","sight",13);Restore("after-map");
       Walk(255,"DU");Snapshot("entry");
       Inputs("SDAAADDDDDA","rooms",9,0x67);
       TapRoom(false);Inputs("","maximum",9,0x67);
       TapRoom(true);Inputs("A","zero",9);
       Inputs("ADDDDDARB","cancel",9);
       Inputs("ADDDDDA","again",9,0x67);TapRoom(true);Inputs("","one",9,0x67);Escape("warp");
       Walk(255,"DU");Inputs("SDAAADDA","teleport",9,0x68);Escape("exit");
       Walk(255,"DU");Inputs("SAAA","mushroom",7,0x65);Escape("out");
      }else{
       Inputs("SAAA","scroll",8);Inputs("A","learn",6);
       Inputs("AAA","duplicate",8,0x75);Inputs("ABBBDAA","book",9);
       Inputs("AAL","all",11);Inputs("B","back",9);
       Inputs("AALA","heal",9);
       Inputs("RARA","swap",9);Inputs("ARA","undo",9);
       Inputs("RAA","return",9,0x6e);Inputs("ABB","field",0);
       Inputs("SDAAAA","sight",13);Idle(34);Snapshot("job-flash");Restore("after-map");
       Inputs("SADDDDDDAA","bread",13);Restore("after-bread");
       Menu(1);MenuKey('A');Assert(Num("world_save")==2,"Field magic save");Snapshot("job-saved");MenuKey('B');
       Walk(255,"U");Snapshot("entry");
       Inputs("SADDAA","forbidden",7,0x78);
       Inputs("BBBDAAADDA","blocked",9,0x78);
       Inputs("ABB","resume",0);
       Walk(181,"UUUUU");Snapshot("job-crystal");
       Inputs("SDAAADDDDDA","depth",9,0x67);TapRoom(true);MenuKey('A');
       Until(()=>F(24)==181&&Num("story_transition")==0,"Warp to parent",480);
       Idle(10);Snapshot("job-parent");
      }
      Idle(45);done=true;return;
     }
     if(c.TryGetProperty("kit",out var kit)&&kit.GetBoolean()){
      if(pass==0){
       Inputs("SDDAADDA","strip",4,0x6e);
       Inputs("AUUA","stock",5);
       Inputs("A","refused",5,0x6f);
       Inputs("ABBDDDAADDDDRAA","scholar",1);
       Inputs("UUUAAADDDDDDDD","book",5);
       Inputs("A","wear",4);
       Inputs("BUUA","items",6);
       Inputs("ARA","exchange",6);
       Inputs("ALA","undo",6);
       Inputs("DDDDDR","potion",6);
       Inputs("A","selected",7);
       Inputs("A","patient",8);
       Inputs("BB","cancelled",6);
       Inputs("AAA","used",6);
       if(c.GetProperty("injured").GetBoolean()){
        Inputs("AADA","blocked",8);
        Inputs("BBUAADA","revived",6);
        Inputs("UUAADA","cured",6);
        Inputs("AADA","absent",8);
        Inputs("BB","back",6);
       }
       Inputs("BB","resume",0);
       Menu(1);MenuKey('A');Assert(Num("world_save")==2,"Inventory save");
       Snapshot("job-saved");MenuKey('B');
      }else{
       Inputs("SDDAA","worn",4);
       Inputs("BUUADDDDDR","restored",6);
       Inputs("BB","resume",0);
      }
      Idle(45);done=true;return;
     }
     if(c.TryGetProperty("limits",out var limitProbe)&&limitProbe.GetBoolean()){
      Inputs("SUUAA","dead",1);
      Inputs("ADA","stone",1);
      Inputs("AUAL","last",3);
      Assert(Num("field_menu_actor")==3&&Num("field_menu_pick")==21,"Wrapped to last job");
      Inputs("A","capacity",3,0x72);
      Inputs("BR","wrap",3);
      Assert(Num("field_menu_pick")==0,"Wrapped to first job");
      Inputs("BB","field",0);
      Idle(45);done=true;return;
     }
     Inputs("SUU","main",1);
     Inputs("A","party",2);
     Inputs("A","list",3);
     if(c.TryGetProperty("single",out var onlyJob)&&onlyJob.GetBoolean()){
      foreach(char key in "UDLR"){
       MenuKey(key);
       Assert(Num("field_menu_pick")==0,"Single job cursor "+key);
      }
      Inputs("","singleton",3);
      Inputs("BB","field",0);
      Idle(45);done=true;return;
     }
     if(pass==0){
      Inputs("LA","equipped",3,0x71);
      Inputs("BB","exit",1);
      Inputs("UUUAA","equipment",4);
      Inputs("DDA","remove",4,0x6e);
      Inputs("A","empty",4);
      Inputs("BDDDAAR","warrior",3);
      Inputs("A","ask",3,0x70);
      Inputs("B","cancel",3);
      Inputs("AA","changed",1);
      Inputs("B","field",0);
      Menu(1);MenuKey('A');Assert(Num("world_save")==2,"Job save");
      Snapshot("job-saved");MenuKey('B');
     }else{
      Inputs("RA","same",3);
      Inputs("BB","field",0);
     }
     Idle(45);done=true;return;
    }
    if(c.TryGetProperty("vehicleProbe",out var probeId)){
     Assert(F(79)==probeId.GetInt32(),"Mounted NES slot");
     if(!hein){
      Press(new Audit.Buttons{B=1});
      Until(()=>F(24)==180&&Num("story_transition")==0,"Locked entrance",600);
      Idle();Walk(180,"L");Idle(90);
      Assert(Num("npc_active")==0&&Num("cabin_hidden")==0&&F(24)==180&&F(79)==7,"No ladder over forbidden terrain");
      Snapshot("locked");done=true;return;
     }
     Walk(255,"LR");Snapshot("roundtrip");
     Menu(1);Press(new Audit.Buttons{B=1});Idle(30);done=true;return;
    }
    if(pass==2){
     Menu(1);Press(new Audit.Buttons{B=1});Idle(30);done=true;return;
    }
    if(c.TryGetProperty("ride",out var ride)&&ride.GetBoolean()){
     if(pass==0){
      if(hein)Walk(255,"DL");else{
       Press(new Audit.Buttons{A=1});
       Until(()=>F(24)==180&&Num("story_transition")==0,"Gate zero",600);
       Snapshot("cabin");
       Walk(180,"RRR");Snapshot("helm");
       Press(new Audit.Buttons{A=1});
       Until(()=>Num("text_visible")!=0,"Helm message",360);
       Assert(Num("npc_event")==163&&Num("npc_text_id",2)==953,"Helm switch");
       Idle();Note("launch");
       Press(new Audit.Buttons{A=1});
       Until(()=>F(24)==255&&Num("story_transition")==0,"CB FD takeoff",600);
      }
      Snapshot("aboard");
      Assert(F(79)==(hein?3:7),"Board vehicle "+Status());
      Walk(255,string.Concat(Enumerable.Repeat("LR",hein?30:c.TryGetProperty("longFlight",out var more)&&more.GetBoolean()?17:8)));Snapshot("sailed");
      Menu(1);Press(new Audit.Buttons{A=1});Until(()=>Num("world_save")>=2,"Mounted save",180);
      Snapshot("saved");Press(new Audit.Buttons{B=1});
     }else Assert(F(79)==(hein?3:7),"Resume aboard");
     if(hein)Walk(255,"R");else{
      Press(new Audit.Buttons{B=1});
      Until(()=>F(24)==180&&Num("story_transition")==0,"Flying cabin",600);
      Snapshot("cabin-return");
      Keys("L");Until(()=>Num("npc_active")!=0,"Ladder",140);Keys("");
      Assert(Num("npc_event")==91,"5B ladder");
      Until(()=>Num("cabin_hidden")==1,"C9 hide",180);
      Until(()=>F(24)==255&&Num("story_transition")==0,"CE FD landing",600);
     }
     Snapshot("ashore");Assert(F(79)==0,"Disembark "+Status());
     if(pass==1){
      Menu(1);Press(new Audit.Buttons{A=1});Until(()=>Num("world_save")>=2,"Shore save",180);
      Snapshot("saved");Press(new Audit.Buttons{B=1});
     }
     Idle(30);done=true;return;
    }
    if(pass==0){
     Menu(1);Snapshot("cancel-prompt");Press(new Audit.Buttons{B=1});
     Assert(Num("world_save")==0,"Cancel save");Snapshot("cancelled");
     if(c.TryGetProperty("wait",out var idleFrames))Idle(idleFrames.GetInt32());
     if(c.TryGetProperty("outside",out var path)){
      Walk(255,path.GetString()!);Snapshot("post-battle");
      Walk(255,"U");
     }else if(!hein&&(!c.TryGetProperty("inside",out _)||c.GetProperty("reinforce").GetBoolean())){
      Walk(255,"RRRRRRRRRR");Snapshot("east");Walk(255,"LLLLLLLLLL");Snapshot("west");
      Walk(255,"LRU");
     }else Walk(255,hein?"DU":"U");
    }else Walk(255,hein?"U":"RU");
    byte dungeonId=hein?(byte)107:(byte)181;
    Assert(F(24)==dungeonId&&Num("story_world")==0,"Physical gate "+Status());
    Snapshot("dungeon");Menu(0);
    if(pass==0&&c.TryGetProperty("inside",out var inside))Walk(dungeonId,inside.GetString()!);
    if(done)return;
    void Passage(){
     Keys("U");IdleDirection();
     Assert(F(4)==8,"Facing passage switch "+Status());
     Press(new Audit.Buttons{A=1});
     Assert(Num("npc_event")==113,"Cave passage "+Status());
     Until(()=>F(19)==0&&Num("npc_active")==0,"B8A6 opens passage",450);
    }
    void IdleDirection(){for(int k=0;k<3;k++)JourneyFrame();Idle(6);}
    void CrystalTalk(bool first){
     Press(new Audit.Buttons{A=1});
     Until(()=>Num("text_visible")==1,"Crystal dialogue",360);
     Assert(Num("npc_event")== (first?(hein?76:93):197),"Crystal switch "+Status());
     for(int i=0;F(19)!=0||Num("npc_active")!=0;i++){
      Assert(i<1400,"Crystal completion "+Status());
      if(Num("text_visible")!=0){Idle(5);Note("crystal-"+Num("npc_text_id",2)+"-"+Num("text_page"));Press(new Audit.Buttons{A=1});}
      else JourneyFrame();
     }
     Idle(15);
    }
    void FireRoom(){
     Walk(110,"UUUUULLUUURURU");Snapshot("fire");
     Assert(F(24)==149,"Fire room entry "+Status());
     if(fireJourney)MaybeRest();
     Walk(149,"UUU");
     Keys("U");Until(()=>Num("npc_event")==71&&Num("text_visible")==1,"Fire trigger "+Status(),480);Keys("");
     Assert(Num("npc_text_id",2)==27,"Fire F1 1B");
     for(int page=0;Num("text_visible")!=0;page++){
      Assert(page<12,"Fire dialogue");Idle();if(fireJourney&&page==0)StoryShot("challenge");Note("fire-guard-"+page);Press(new Audit.Buttons{A=1});
     }
     Until(()=>Num("scene_phase")!=1,"Fire battle "+Status(),750);
     Assert(Num("scene_formation",2)==82&&Num("scene_event_id")==71&&Num("scene_event_index")==10,"Fire F7");
     Battle(false);
     if(done)return;
     Until(()=>Num("npc_active")==0&&F(19)==0,"Resume F5 after fire battle",400);Snapshot("fire-return");
     Walk(149,"UUUUU");Snapshot("crystal");CrystalTalk(true);Snapshot("jobs");
     CrystalTalk(false);Snapshot("restored");
     Walk(149,"LUUUR");Snapshot("warp-start");
     Keys("U");
     for(int t=0;Num("story_world")==0||Num("story_transition")!=0;t++){
      Assert(t<1300,"Fire warp "+Status());JourneyFrame();
      if(Num("npc_event")!=188)continue;
      Keys("");
      if(Core.GetMemoryValue(7,Addr("npc_execution")+1)!=239)continue;
      uint clock=Num("world_oam_clock");
      if(clock>=1&&clock<=112){
       warpTiles??=Mem(43,0x2400,1792);
       warpPages.Add(new{clock,frames,oam=Mem(44,0,160)});
      }
     }
     Keys("");Until(()=>Num("npc_active")==0&&F(19)==0,"Fire F9 return",120);
    }
    bool throughFire=pass==0&&c.TryGetProperty("fire",out var fireRoute)&&fireRoute.GetBoolean();
    if(c.TryGetProperty("earth",out var earth)&&earth.GetBoolean()){
     bool first=pass==0&&c.GetProperty("titan").GetBoolean();
     Walk(181,"UUUUU");Snapshot("earth");
     if(first){
      Keys("U");Until(()=>Num("npc_event")==92&&Num("text_visible")==1,"Earth trigger",450);Keys("");
      Assert(Num("npc_text_id",2)==66,"F1 42");
      for(int page=0;Num("text_visible")!=0;page++){
       Assert(page<12,"Earth message");Idle();Note("guardians-"+page);Press(new Audit.Buttons{A=1});
      }
      Until(()=>Num("scene_phase")!=1,"F7 Titan "+Status(),750);
      Assert(Num("scene_formation",2)==364&&Num("scene_event_id")==92&&Num("scene_event_index")==28,"Earth F7");
      Battle(false);
      Until(()=>Num("npc_active")==0&&F(19)==0,"Resume at F8",400);Snapshot("titan-return");
     }else Walk(219,"U");
     Walk(219,"UUUUU");Snapshot("crystal");
     CrystalTalk(first);
     if(first){Snapshot("jobs");CrystalTalk(false);}
     Snapshot("restored");
     Walk(219,"DDDDDDDDD");Snapshot("earth-exit");Walk(181,"DDDDD");
    }
    if(pass==0&&c.TryGetProperty("stairs",out var route)){
     byte next=hein?(byte)108:(byte)182;
     Walk(dungeonId,route[0].GetString()!);Snapshot("next-floor");
     if(c.TryGetProperty("deep",out var deep)&&deep.GetBoolean()){
      Walk(next,route[3].GetString()!);Snapshot("deeper");
      if(hein){
       Walk(109,route[4].GetString()!);Snapshot("closed-rock");
       Passage();Snapshot("open-rock");
       Walk(109,"LLL");Snapshot("passage");
       if(throughFire){FireRoom();if(done)return;}
       else{
        Walk(110,"UD");Snapshot("far-side");Passage();
        Walk(109,"RRR"+route[5].GetString()!);Snapshot("cave-back");
        if(c.TryGetProperty("passage",out var stop)&&stop.GetBoolean()){Idle(30);done=true;return;}
        Walk(108,route[6].GetString()!);
       }
      }else{
       if(c.TryGetProperty("maze",out var mazeRoute)&&mazeRoute.GetBoolean()){
        Walk(183,new string('R',30));Snapshot("maze-lower");
        Walk(184,route[7].GetString()!);
        if(c.TryGetProperty("labyrinth",out var full)&&full.GetBoolean()){
         bool chests=c.GetProperty("chests").GetBoolean();
         Snapshot("labyrinth-last");
         Assert(Box(11)==(chests?124:125)&&Box(21)==(chests?124:125),"Slot chest state");
         Walk(186,route[8].GetString()!);
         if(chests){OpenBox(11,"L",29);Walk(186,route[9].GetString()!);OpenBox(21,"R",5);}
         Walk(186,route[10].GetString()!);Snapshot("labyrinth-exit");
         Walk(255,"D");Snapshot("labyrinth-north");
         Assert(Box(11)==125&&Box(21)==125,"Re-enter shared chest plane");
         Walk(185,route[11].GetString()!);Snapshot("labyrinth-reverse");
         Walk(151,route[12].GetString()!);
        }
        Snapshot("maze-paired");
        Walk(150,new string('L',30));
       }else Walk(183,"RRRRLLLLL");
       Snapshot("maze-back");
       Walk(149,route[4].GetString()!);Snapshot("backstairs");
      }
     }
     if(deep.ValueKind!=JsonValueKind.True)Walk(next,route[1].GetString()!);
     if(!throughFire&&(hein||deep.ValueKind!=JsonValueKind.True))Snapshot("backstairs");
     dungeonId=hein?(byte)107:(byte)148;
     if(!throughFire)Walk(dungeonId,route[2].GetString()!);
     if(!hein&&deep.ValueKind==JsonValueKind.True){
      // Fifth explicit door. A type-zero exit must pop room 148,
      // never the visually similar entrance floor 181.
      Walk(148,"UUUUU");Snapshot("detour");
      Walk(219,"DDD");Snapshot("detour-return");Walk(148,"DDDDD");
     }
    }
    if(!throughFire)Walk(dungeonId,hein?"U":"D");
    Assert(F(24)==255&&Num("story_world")==1,"Return to overworld "+Status());Snapshot("returned");
    Walk(255,hein?"D":"L");Snapshot("moved");
    Menu(1);Snapshot("confirm");Press(new Audit.Buttons{A=1});
    Until(()=>Num("world_save")>=2,"Save acknowledgement "+Status(),180);
    Assert(Num("world_save")==2,"Battery verification "+Status());Snapshot("saved");
    Press(new Audit.Buttons{B=1});Snapshot("closed");
    Walk(255,hein?"R":"L");Snapshot("unsaved");
    Idle(48);done=true;return;
   }
   if(hein){Walk(142,"UURURRUUURRRRRRRRRRDDDDDRDDDDDDRRDDDRRUU");Walk(143,"UURRRUUUUULLLUU");Walk(139,"UUUUU");}
   else{Walk(236,floorRoute);StoryShot("stairs");Walk(237,bossRoute);}
   Note("approach");StoryShot("approach");int pages=0;
   for(int t=0;Num("scene_phase")==1;t++){
    if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){Frame();Frame();StoryShot("intro-"+pages++);PageButton();continue;}
    Assert(t<900,"Talk "+Status());Audit.SetInputOverrides(0,new Audit.Buttons{A=(byte)(t%12<6?1:0)});JourneyFrame();
    // The last one-pixel scroll can be latched at the very same VBlank
    // as approach. Record the first LCD scan of that state as A latches.
    if(t==0&&hein)StoryShot("castle-scan");
   }
   Keys("");Battle(true);
   Until(()=>Num("text_visible")!=0&&F(19)==2,"Event continuation "+Num("npc_pc",2),1100);
   Frame();Frame();VictoryShot("dialogue");
   FinishStory();
   if(hein){
    Assert(Num("story_world")==1&&Num("story_revision")==4&&F(24)==255,"World exit "+Status());
    Assert((Core.GetMemoryValue(7,Addr("ff3_game_state")+32)&8)==0&&(Core.GetMemoryValue(7,Addr("ff3_game_state")+47)&2)==0,"Castle inaccessible");
    // Walk back onto the F9 landing tile. The two moving objects are gone.
    Walk(255,"UD");
   }else{
    Assert(F(24)==237&&Num("object_part1")==0,"Amon hidden");
    Walk(237,ReverseRoute(bossRoute));Walk(236,"UD");Walk(237,bossRoute);
    Assert(Num("object_part1")==0,"Amon hidden on re-entry");
   }
   StoryShot("before-revisit");
   var savedState=Bytes("ff3_game_state",1024);uint finishedCycles=Num("scene_cycles");
   Audit.SetInputOverrides(0,new Audit.Buttons{A=1});Frame();Frame();Keys("");
   for(int m=0;m<30;m++)Frame();
   Assert(F(16)==0&&F(19)==0&&Num("npc_active")==0&&Num("scene_cycles")==finishedCycles&&savedState==Bytes("ff3_game_state",1024),"No duplicate reward");
   StoryShot("revisit");done=true;return;
  }
  for(int i=0;Num("state_ready")!=0xa5;i++){Assert(i<600,"Boot");Step();}Put("state_start",story?(castle?7u:8u):6u);Until(()=>Num("scene_phase")==1&&F(26)==0xa5,"Field boot");
  Assert((story?F(24)==(castle?139:236):F(24)==181&&F(25)==6)&&Num("scene_rng_ready")==2,"Source map/rate and live seed");audioBase=Bytes("native_consumed",12);var b=Convert.FromHexString(audioBase);int initialHash=b[10]|b[11]<<8;
  script=Audit.LoadScript("dungeon",Text("auditPath"),"local auditStartHash="+initialHash+"\nlocal dungeonAudit=true\n"+Text("audit")+"\nemu.log('dungeon-audit-ready')\nemu.addEventCallback(function() if emu.read(sym.scene_cycles,emu.memType.gameboyDebug)>=3 and emu.read(sym.scene_phase,emu.memType.gameboyDebug)==1 then emu.log('dungeon-detail-ready') end end,emu.eventType.codeBreak)\n",-1);Assert(script>=0,"Audit load");var initialAudit=new StringBuilder(65536);Audit.GetScriptLog(script,initialAudit,65536);Assert(initialAudit.ToString().Contains("dungeon-audit-ready"),"Audit initialized: "+initialAudit);FieldShot("boot");
  if(stockMode){byte[] right={74,79,65,0},left={79,74,0,65};for(uint k=0;k<4;k++){uint a=Addr("ff3_game_state")+256+k*64,e=a+256;Core.SetMemoryValue(7,a,21);Core.SetMemoryValue(7,e+3,right[k]);Core.SetMemoryValue(7,e+4,1);Core.SetMemoryValue(7,e+5,left[k]);Core.SetMemoryValue(7,e+6,1);}}
  if(sharedItem!=0)Core.SetMemoryValue(7,Addr("ff3_game_state")+320,21); // eligible job, before entry and AI
  if(itemStone)Core.SetMemoryValue(7,Addr("ff3_game_state")+450,64);
  // Distinct per-character/per-level maxima and depleted battle MP. These
  // diagnostic inputs do not replace the menu, target or calculation owners.
  if(itemElixir)for(uint k=0;k<4;k++)for(uint level=0;level<8;level++)Core.SetMemoryValue(7,Addr("ff3_game_state")+256+k*64+49+level*2,(byte)((k*17+level*7)%100));
  byte originalJob=Core.GetMemoryValue(7,Addr("ff3_game_state")+320);
  for(int cycle=0;cycle<3;cycle++){
   if(coverMode){Core.SetMemoryValue(7,Addr("ff3_game_state")+320,cycle==1?(byte)7:originalJob);for(uint k=0;k<4;k++){uint a=Addr("ff3_game_state")+256+k*64;Core.SetMemoryValue(7,a+12,(byte)(k==0?200:208));Core.SetMemoryValue(7,a+13,(byte)(k==0?0:7));Core.SetMemoryValue(7,a+14,208);Core.SetMemoryValue(7,a+15,7);}}
   if(denseMenu){
    uint game=Addr("ff3_game_state");
    if(victory)for(uint i=0;i<4;i++)Core.SetMemoryValue(7,game+273+i*64,99);
    Core.SetMemoryValue(7,game+320,21);Core.SetMemoryValue(7,game+384,21);Core.SetMemoryValue(7,game+192,179);Core.SetMemoryValue(7,game+224,3);
    if(group!=0&&!foe&&cycle==0){
     uint a=game+256+(uint)castSlot*64,level=family>=0?(uint)family/3:group==27?4u:group==35?2u:1u;
     if(family>=0)for(uint k=0;k<8;k++){
      Core.SetMemoryValue(7,a+48+k*2,0);Core.SetMemoryValue(7,a+49+k*2,0);Core.SetMemoryValue(7,a+263+k,0);
     }
     Core.SetMemoryValue(7,a,(byte)(summonJob!=0?summonJob:20));
     Core.SetMemoryValue(7,a+21,60);Core.SetMemoryValue(7,a+22,60);
     Core.SetMemoryValue(7,a+48+2*level,3);Core.SetMemoryValue(7,a+49+2*level,5);
     Core.SetMemoryValue(7,a+263+level,(byte)(group==27?64:group==35?7:11));
    }
    // Third actor learns a single-target opener. The next caster has
    // already selected all eight before the first spell can kill anyone.
    if(loss&&cycle==0){
     Core.SetMemoryValue(7,game+384,20);
     Core.SetMemoryValue(7,game+405,60);
     Core.SetMemoryValue(7,game+436,3);Core.SetMemoryValue(7,game+437,5);
     Core.SetMemoryValue(7,game+649,1);
    }
    if((learned!=0||!string.IsNullOrEmpty(queued))&&cycle==0){
     if(learned!=0){
      Core.SetMemoryValue(7,game+320,20);
      if(cure){
       Core.SetMemoryValue(7,game+342,60);
       // An exhausted row with both schools and a disabled middle cell.
       Core.SetMemoryValue(7,game+375,3);Core.SetMemoryValue(7,game+586,37);
      }
      Core.SetMemoryValue(7,game+372,3);Core.SetMemoryValue(7,game+373,5);
      Core.SetMemoryValue(7,game+381,1);Core.SetMemoryValue(7,game+585,36);
     }
     // Base agility, before entry recomputes equipment-adjusted stats.
     bool reverse=c.GetProperty("back").GetBoolean();
     Core.SetMemoryValue(7,game+339,(byte)(reverse?70:9));
     Core.SetMemoryValue(7,game+403,(byte)(reverse?1:3));
     if(queued=="spell"){
      Core.SetMemoryValue(7,game+384,20);
      Core.SetMemoryValue(7,game+436,3);Core.SetMemoryValue(7,game+437,5);
      Core.SetMemoryValue(7,game+649,4);
     }
    }
    for(uint i=0;i<4;i++){
     uint a=game+256+i*64;
     Core.SetMemoryValue(7,a+2,(byte)(cycle==2||i%2==0||(learned!=0||group!=0)&&i==castSlot?0:16));
     if(cure&&cycle==0&&i==0)Core.SetMemoryValue(7,a+2,4);
     if((lastHero&&i!=castSlot)||(filtered&&i==3)){
      Core.SetMemoryValue(7,a+2,128);Core.SetMemoryValue(7,a+12,0);Core.SetMemoryValue(7,a+13,0);continue;
     }
     if(lastHero)Core.SetMemoryValue(7,a+24,70);
     bool fragile=mixed&&(!loss||combined)&&cycle==0&&i==(casterKO?castSlot:2);
     for(uint j=12;j<=14;j+=2){
      Core.SetMemoryValue(7,a+j,(byte)(fragile&&j==12?(lastHero?22:casterKO&&!c.GetProperty("back").GetBoolean()?38:12):208));
      Core.SetMemoryValue(7,a+j+1,(byte)((fragile||cycle<2&&i%2==0)&&j==12?0:7));
     }
    }
   }
   if(stoneMode){byte[] statuses=denseMode?new byte[]{64,64,64,64}:cycle==0?new byte[]{64,0,96,72}:cycle==1?new byte[]{72,0,96,64}:new byte[]{0,0,0,0};for(uint k=0;k<4;k++)Core.SetMemoryValue(7,Addr("ff3_game_state")+256+k*64+2,statuses[k]);}
   var before=Bytes("ff3_game_state",1024);uint steps=(uint)(F(28)|F(29)<<8);string direction="D";var begin=Core.GetTimingInfo(7);
   if(story){
    if(castle)Travel("UUUUU");
    else {
     Travel(floorRoute);Assert(F(24)==237,"Eureka floor "+Status());
     StoryShot("stairs");Travel(bossRoute);
    }
    Keys(castle?"U":"D");Until(()=>F(4)==(castle?8:4)&&F(5)==0,"Face boss "+Status(),90);Keys("");Frame();Frame();
    StoryShot("approach");
    // An independent rejected interaction before the real one. Restore
    // the original bag only after the failure dialogue has ended.
    var inventory=Addr("ff3_game_state")+192;
    var bag=Mem(7,inventory,64);
    for(uint j=0;j<32;j++){
     Core.SetMemoryValue(7,inventory+j,(byte)(1+j));Core.SetMemoryValue(7,inventory+32+j,1);
    }
    var full=Bytes("ff3_game_state",1024);
    Audit.SetInputOverrides(0,new Audit.Buttons{A=1});Until(()=>F(19)!=0,"Full bag");Keys("");
    Until(()=>F(19)==2&&Num("text_visible")==1,"Inventory refusal");Frame();Frame();
    StoryShot("full");
    Assert(Num("npc_text_id",2)==144&&Num("npc_active")==0,"No F7 on refused reservation");
    while(F(19)==2)PageButton();
    Until(()=>F(19)==0,"End refusal");
    Assert(Num("scene_cycles")==0&&Bytes("ff3_game_state",1024)==full,"Rejected reservation is atomic");
    for(uint j=0;j<64;j++)Core.SetMemoryValue(7,inventory+j,Convert.FromHexString(bag)[j]);
    Frame();Frame();
    Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
    Until(()=>F(19)!=0,"Talk "+Status(),140);Keys("");
    Until(()=>F(19)==2,"Intro "+Status(),400);
    Assert(Num("npc_event")==eventId.GetByte()&&Num("npc_text_id",2)==(castle?744:969),"NPC branch "+Status());
    int intro=0;
    while(Num("scene_phase")==1){
     if(F(19)==2&&Num("text_visible")!=0&&Num("text_transfer_busy")==0){
      Frame();Frame();StoryShot("intro-"+intro++);PageButton();
     }else Frame();
     Assert(intro<40&&frames<6500,"F7 from dialogue "+Status());
    }
    steps=(uint)(F(28)|(F(29)<<8));
   }else if(eventBattle){
    Put("scene_event_id",eventId.GetByte());Put("scene_event_index",c.GetProperty("eventIndex").GetByte());Put("scene_event_world",c.GetProperty("eventWorld").GetByte());
    Put("scene_request",3);Until(()=>Num("scene_phase")!=1,"F7 event dispatch");
   }else{
    while(Num("scene_phase")==1){int y=(F(1)+7)&63;if(F(5)==0){if(y>=27)direction="U";if(y<=19)direction="D";}Keys(direction);Frame();}Keys("");
   }var dispatched=Core.GetTimingInfo(7);
   Until(()=>Num("scene_phase")==3&&Num("party_request")==0&&Num("party_ready")==0xa5,"Natural battle load");
   var loaded=Core.GetTimingInfo(7);uint saved=0x7000+c.GetProperty("fieldBytes").GetUInt32()+0xb70;string field=Mem(39,saved,79);var f=Convert.FromHexString(field);Assert((story?f[24]==(castle?139:237)&&f[78]==(castle?78:85):f[24]==181&&f[25]==6&&f[78]==8)&&f[2]==0&&f[3]==0&&f[5]==0,"Source dispatch after complete tile");
   while(Num("status_stage")!=2){Put("party_step",1);Until(()=>Num("party_step")==0,"Original entrance frame");}Frame();Frame();Audit.TakeScreenshot();
   var screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)};
   string party=Bytes("ff3_game_state",1024),map=Mem(39,0x7000+c.GetProperty("fieldBytes").GetUInt32(),2031);var ready=Core.GetTimingInfo(7);string returnParty=party;
   entries.Add(new{cycle,before,party,field,steps,seed=Num("scene_rng_seed"),formation=Num("scene_formation",2),monsters=Bytes("message_monsters",12),initialPlan=Mem(39,0x5000+1426,6),initialEnemy=Mem(39,0x5100,64),background=Num("scene_background"),counts=Bytes("encounter_counts",4),type=Num("encounter_type"),first=Num("encounter_first"),rng=Bytes("battle_rng_cursor",4),profile=Num("party_profile",profileBytes),screen,routeMs=(dispatched.clock-begin.clock)*1000.0/begin.rate,loadMs=(loaded.clock-dispatched.clock)*1000.0/dispatched.rate,entranceMs=(ready.clock-loaded.clock)*1000.0/loaded.rate});

   if(denseMenu&&cycle<(denseCast?1:2)){
    uint keyAddress=0x5000+1504+12;
    void Healthy(string label){
     Assert(Num("menu_error")+Num("turn_error")+Num("dense_error")==0,$"{label} menu={Num("menu_error")} mode={Num("menu_enabled")} turn={Num("turn_error")} dense={Num("dense_error")} LY={Core.GetMemoryValue(7,0xff44)}/{Core.GetMemoryValue(7,0xff45)} frame={frames} plan={Num("dense_index")}/{Num("dense_count")} state={Num("dense_state")} targets={Mem(39,0x5000+1504,14)}");
    }
    void Shot(string label){
     Healthy(label);
     Audit.TakeScreenshot();
     menuShots.Add(new{cycle,label,frames,bag=Mem(7,Addr("ff3_game_state")+192,64),mode=Num("menu_enabled"),menu=Mem(39,0x5000+1504,14),ui=Mem(39,0x5000+1440,55),records=Mem(39,0x5000,828),item=Mem(39,0x5000+1520,14),icons=Bytes("status_state",35),party=Bytes("party_state",26),plan=Bytes("dense_records",144),count=Num("dense_count"),state=Num("dense_state"),initial=Bytes("dense_initial",32),screen=ItemScreen()});
    }
    void Press(string key,string label){
     Audit.SetInputOverrides(0,new Audit.Buttons{A=(byte)(key=="A"?1:0),B=(byte)(key=="B"?1:0),Down=(byte)(key=="D"?1:0),Left=(byte)(key=="L"?1:0),Right=(byte)(key=="R"?1:0)});
     byte held=(byte)(key=="A"?1:key=="B"?2:key=="D"?32:key=="L"?64:128);
     Until(()=>{Healthy(label);return Core.GetMemoryValue(39,keyAddress)==held;},"Consume "+label,500);
     Keys("");
     Until(()=>{Healthy(label);return Num("menu_enabled")==3||Core.GetMemoryValue(39,keyAddress)==0;},"Release "+label,500);
     // READY is set before the HP redraw. Wait for the actual release
     // DMA, then capture a full scanout. The game keeps running throughout.
     if(label=="ready")Until(()=>{Healthy(label);return Num("menu_enabled")==3&&Num("party_work")==0&&Num("party_pending")==0&&Num("dense_state")==0;},"Final menu DMA",500);
     Frame();Frame();Frame();Shot(label);
    }
    if(denseCast){
     // Controlled party inputs, HP and initial Reflect flags. No changes to
     // target bits, turn order, damage, animation requests or RNG.
     if(victory&&eventBattle&&Num("scene_formation",2)==365){
      // Explicit prior damage fixture after verifying the original loader.
      Core.SetMemoryValue(39,0x5103,1);Core.SetMemoryValue(39,0x5104,0);
     }
     if(!eventBattle)for(uint i=0;i<8;i++){
      uint address=0x5000+64*(4+i);
      int reflect=loss?0x54:(!string.IsNullOrEmpty(queued)&&!c.GetProperty("back").GetBoolean()||group!=0&&casterKO&&c.GetProperty("back").GetBoolean()?0x27:0x55);
      if(mixed&&(reflect&(128>>(int)i))!=0)Core.SetMemoryValue(39,address+38,2);
      if(position&&Core.GetMemoryValue(39,0x5000+808+i)==255)continue;
      Core.SetMemoryValue(39,address+3,(byte)(victory||i==0||loss&&i==7?1:208));Core.SetMemoryValue(39,address+4,(byte)(victory||i==0||loss&&i==7?0:7));
      Core.SetMemoryValue(39,address+5,208);Core.SetMemoryValue(39,address+6,7);
     }
     if(foe){
      // Later turns can start at a different script cursor/barrier clock.
      // The first turn keeps both values initialized by the cartridge.
      if(c.GetProperty("clock").GetByte()!=255)Core.SetMemoryValue(39,0x5000+1426,c.GetProperty("clock").GetByte());
      if(c.GetProperty("cursor").GetByte()!=1)Core.SetMemoryValue(39,0x5000+1427,c.GetProperty("cursor").GetByte());
     }
     if(position&&!eventBattle&&c.TryGetProperty("boss",out var boss)&&boss.GetBoolean())
      Core.SetMemoryValue(39,0x5000+819,(byte)(Core.GetMemoryValue(39,0x5000+819)|128));
     Put("menu_request",1);
     Until(()=>{Healthy("start");return (Num("dense_state")==2||position&&Num("dense_state")==0)&&Num("menu_enabled")==1&&Core.GetMemoryValue(39,keyAddress+1)==8;},"Start turn",600);
     Shot("start");
     void Guard(){Press("D","guard-row");Press("A","guard");}
     if(!lastHero)for(int i=0;i<castSlot;i++)Guard();
     if(foe)Guard();
     else if(group==27){Press("D","magic");Press("A","book");Press("A","all");}
     else if(learned!=0){
      void Pick(string prefix){
       Press("A",prefix+"book");
       for(int k=1;k<=4;k++){
        Press("D",prefix+"down"+k);
        if(cure&&k==3&&prefix=="first-"){
         Press("R","disabled");Press("A","reject-disabled");
         Press("R","third-slot");Press("A","reject-zero");Press("L","middle");Press("L","leftmost");
        }
       }
       if(learned==40)Press("R",prefix+"white");
       Press("A",prefix+"target");
      }
      Press("D","spell-row");Press("A","list");Press("A","empty");Press("B","close");
      Pick("first-");Press("B","cancel-target");Press("D","magic-row");Pick("second-");Press("A","all");
     }else{
     if(group!=0){
      Press("D","magic");Press("A","book");
      if(group==45){Press("R","middle");Press("R","third");}
      Press("A","single");
     }else{
      Press("D","row1");Press("D","row2");Press("D","row3");Press("A","bag");Press("A","pin");Press("A","single");
     }
     if(!vanished)for(int k=0;k<5&&Core.GetMemoryValue(39,0x5000+1508)!=1;k++)Press(Num("encounter_type")==136?"R":"L","outward");
     Assert(Core.GetMemoryValue(39,0x5000+1504)==(vanished?1:255),"Initial target reservation");
     Press("A","all");
     }
     if(!lastHero)for(int i=castSlot+1;i<(filtered?3:4);i++){
      if(loss&&i==2){Press("D","opener-row");Press("A","opener-list");Press("A","opener-target");Press("A","opener");continue;}
      if(i!=2||string.IsNullOrEmpty(queued)){Guard();continue;}
      Press("D","pending-row");
      if(queued=="spell"){
       Press("A","pending-book");Press("A","pending-target");
      }else{
       Press("D","pending-row2");Press("D","pending-row3");Press("A","pending-bag");Press("A","pending-pin");Press("A","pending-target");
      }
      Press("A","pending");
     }
     Assert(Num("menu_enabled")==3,"Turn submitted "+Num("menu_enabled")+"/"+Num("turn_phase"));
     uint command=0,frame=0;int start=frames;bool casting=false;
     while(Num("menu_enabled")!=1||Num("turn_phase")!=1||Num("command_serial",2)==0||Num("party_pending")!=0||Num("party_work")!=0||Core.GetMemoryValue(39,keyAddress+1)!=8){
      Frame();Healthy("cast");
      if(family>=0&&casting&&(Num("command_serial",2)!=command||Num("command_phase")==0||Num("command_phase")==3)){
       Assert(Num("command_error")==0&&Num("action_blocked")==0,"Summon handoff");
       if(victory){
        Until(()=>Num("command_phase")==3,"Automatic victory dispatch",400);
        Assert(Core.GetMemoryValue(39,0x5000+816)==64,"Latched victory");
        FinishVictory(1);
        Assert(Num("scene_result")==64&&Num("scene_rng_ready")==2&&F(0)==f[0]&&F(1)==f[1]&&Mem(7,0xd000,2031)==map,"Victory map restore");
        VictoryShot("returned");
        if(eventBattle){
         Until(()=>Num("text_visible")!=0&&F(19)==2,"Event continuation "+Num("npc_pc",2),1100);
         Frame();Frame();VictoryShot("dialogue");
         if(story){
          FinishStory();
          var completed=Bytes("ff3_game_state",1024);
          if(castle){
           Assert(Num("story_world")==1&&Num("story_revision")==2&&F(24)==255,"World exit "+Status());
           Assert((Core.GetMemoryValue(7,Addr("ff3_game_state")+32)&8)==0&&(Core.GetMemoryValue(7,Addr("ff3_game_state")+47)&2)==0,"Castle inaccessible");
          }else{
           Assert(F(24)==237&&Num("object_part1")==0,"Amon hidden");
           Travel(ReverseRoute(bossRoute));
           Assert(F(24)==236,"Return to previous floor "+Status());
           Travel("UD");Assert(F(24)==237,"Return to room "+Status());Travel(bossRoute);
           Assert(Num("object_part1")==0,"Amon hidden on re-entry");
           Audit.SetInputOverrides(0,new Audit.Buttons{A=1});Frame();Frame();Keys("");
           for(int m=0;m<30;m++)Frame();
           Assert(F(19)==0&&Num("npc_active")==0&&Num("scene_cycles")==1&&completed==Bytes("ff3_game_state",1024),"No duplicate reward");
           StoryShot("revisit");
          }
         }else if(Num("scene_formation",2)==365){
          Audit.SetInputOverrides(0,new Audit.Buttons{A=1});Frame();Keys("");
          Until(()=>F(19)==0&&Num("npc_active")==0,"Event FF after reward",1200);
          VictoryShot("event-done");
         }
        }else FieldShot("victory");
       }
       if(escaped){
        Assert(Core.GetMemoryValue(39,0x5000+816)==2,"Chocobo escape result");
        Until(()=>Num("scene_phase")==1&&Num("scene_cycles")==1,"Automatic escape return",1400);
        Assert(F(0)==f[0]&&F(1)==f[1]&&Mem(7,0xd000,2031)==map&&Num("scene_rng_ready")==2,"Escape restores map and encounter owner");
        FieldShot("escape");
       }
       done=true;return;
      }
      if(lastHero&&Num("command_phase")==3)break;
      if(Num("command_error")+Num("action_blocked")!=0||Num("command_phase")==3||frames-start>9000)
       throw new Exception($"Cast blocked {frames} serial={command} phase={Num("command_phase")} cmd={Num("command_error")} block={Num("action_blocked")} message={Num("message_source",2)} owner={Num("animation_video_owner")} strike={Num("strike_error")} picture={Num("animation_video_frames",2)} dense={Num("dense_state")} magic={Num("magic_error")} freeze={Num("effect_freeze_error")} hit={Num("hit_error")} death={Num("death_video_error")} anim={Num("animation_video_error")} turn={Num("turn_phase")}");
      uint current=Num("command_serial",2);
      if(current!=command){
       command=current;frame=0;casting=Core.GetMemoryValue(39,0x5000+1009)==(foe?128:castSlot);
       commands.Add(new{cycle,command,frames,ai=Mem(39,0x5000+1426,6),call=Mem(39,0x5000+1008,11),records=Mem(39,0x5000,828),cast=Mem(39,0x5000+1280,69),rng=Bytes("battle_rng_cursor",4),order=Mem(39,0x5000+1408,18),canonical=Bytes("ff3_game_state",1024)});
      }
      uint owner=Num("animation_video_owner"),picture=Num("animation_video_frames",2);
      if(casting&&picture!=frame){
       frame=picture;
       // 34/8478 can enter party refresh before the debugger samples
       // the last enemy publication. Keep that physical frame as well.
       if(picture!=0&&(owner==30||owner==29||owner==28||owner==10||owner==13||
          (owner==7&&Num("death_video_picture")==36&&Num("resident_dead")!=0))){
        // A timer IRQ at LY144 can return after a wand DMA, while the
        // screenshot is still the preceding scanout. At each new wand
        // shape sample the same publication after a complete scanout.
        // Never skip a B050 publication or advance its audio timestamp.
        int published=frames;
        uint firstCharge=denseCast&&c.GetProperty("back").GetBoolean()?17u:9u;
        bool wand=position&&owner==30&&picture>=firstCharge&&picture<firstCharge+40&&(picture-firstCharge)%4==0;
        object Capture(bool repeated){
         Audit.TakeScreenshot();return new{cycle,command,owner,picture,repeated,scroll=Num("quake_scroll"),cursor=Bytes("battle_rng_cursor",4),frames=published,tall=Num("magic_tall"),death=Num("death_video_picture"),dead=Num("resident_dead"),source=Bytes("animation_source",160),state=Bytes("animation_state",88),dense=Num("dense_state"),plan=Bytes("dense_records",144),count=Num("dense_count"),initial=Bytes("dense_initial",32),screen=ItemScreen()};
        }
        bool held=false;
        if(wand||!foe&&group!=0&&(owner==30||owner==29)&&picture==firstCharge){
         // A short wait may already publish the NEXT picture. Preserve
         // both physical samples in that case with distinct timestamps.
         var first=wand?Capture(false):null;
         Frame();Healthy("charge scanout");
         uint advanced=Num("animation_video_frames",2);
         Assert(Num("animation_video_owner")==owner,"Charge owner");
         if(advanced!=picture){
          Assert(first!=null&&advanced==picture+1,"Contiguous wand publications");
          castRuns.Add(first!);frame=picture=advanced;published=frames;
         }else held=wand;
        }
        castRuns.Add(Capture(held));
       }
      }
     }
     if(lastHero){
      Assert(casting&&Num("turn_phase")==7&&Core.GetMemoryValue(39,0x5000+816)==128,"Defeat at the next order check");
      Until(()=>Num("defeat_phase")==2&&Num("message_source",2)==1596&&Core.GetMemoryValue(7,Addr("action_script")+23)==2&&Num("live_ui_transfer")==0,"Original defeat message");
      Frame();Frame();Shot("defeat");
      Until(()=>Num("defeat_phase")==3,"Requiem");
      for(int j=0;j<90;j++)Frame();
      Assert(Num("defeat_phase")==3&&Num("scene_phase")==3,"Wait for A");
      Shot("wait");
      Audit.SetInputOverrides(0,new Audit.Buttons{A=1});
      Until(()=>Num("defeat_phase")==4,"Start fade");Keys("");
      Until(()=>Num("scene_phase")==5,"Restart screen");
      for(int j=0;j<90;j++)Frame();
      Assert(Num("command_serial",2)==command&&Num("scene_cycles")==0&&Num("defeat_frames")==20&&Num("defeat_error")==0,"No following actions or field return");
      Shot("restart");done=true;return;
     }
     Frame();Frame();Until(()=>Num("menu_enabled")==1&&Enumerable.Range(0,40).Any(i=>Core.GetMemoryValue(44,(uint)(i*4))!=0&&Core.GetMemoryValue(44,(uint)(i*4+2))==89),"Restored command hand");
     Frame();Shot("next");Press("A","retarget");Press("B","cancel");
     Put("menu_request",3);
     for(int i=0;i<4&&Num("menu_enabled")!=3;i++){
      byte current=Core.GetMemoryValue(39,0x5000+1440);
      if(((learned!=0||group!=0)&&current==castSlot)||(loss&&current==2)){Press("A","fight");Press("A","confirm");}
      else Guard();
     }
     Until(()=>Num("menu_enabled")==3&&Num("party_pending")==0&&Num("dense_state")==0&&Num("party_work")==0,"Release next menu");
     returnParty=Bytes("ff3_game_state",1024);
    }else{
    // A prior hit can borrow $39..$3e. Poison the four glyphs on
    // re-entry so a test cannot pass from the first entry's resident CHR.
    if(cycle==1)for(uint k=0;k<64;k++)Core.SetMemoryValue(43,0x3a0+k,0);
    Put("menu_request",2);
    Until(()=>{Healthy("open");return Num("dense_state")==2&&Num("menu_enabled")==1&&Core.GetMemoryValue(39,keyAddress+1)==8;},"Dense command publication",500);
    Frame();Frame();Shot("open");
    Press("A","attack");Press("D","down");Press("B","cancel");Press("A","attack-again");Press("A","second");
    void Whole(string prefix){
     if(group!=0){
      Press("D","magic");Press("A","book");
      if(group==45){Press("R","middle");Press("R","third");}
      Press("A","single");
     }else{
      Press("D","row1");Press("D","row2");Press("D","row3");Press("A","bag");Press("A","pin");Press("A","single");
     }
     for(int k=0;k<5&&Core.GetMemoryValue(39,0x5000+1508)!=1;k++)Press(cycle==0?"L":"R","outward");
     Assert(Num("menu_enabled")==6&&Core.GetMemoryValue(39,0x5000+1504)==255,"All eight selected "+Mem(39,0x5000+1504,14));
     for(int k=0;k<24;k++){Frame();Shot(prefix);}
    }
    Whole("whole");Press("B","cancel-all");Whole("reselect");Press("A","third");
    Press("B","undo-second");Whole("again");Press("A","third");
    Whole("reserved");
    for(int k=0;k<112;k++){Frame();Shot("reserved");}
    Press("B","cancel-third");
    Press("A","attack3");Press("A","fourth");
    for(int k=0;k<112;k++){Frame();Shot("last");}
    Press("A","attack4");Press("A","ready");
    Until(()=>Num("party_pending")==0&&Num("dense_state")==0,"Release dense plan");
    Assert(Num("menu_enabled")==3&&Num("item_video_active")==0&&Bytes("ff3_game_state",1024)==returnParty,"Menu confirmation releases display and reservations");
    }
   }
   if(denseMode&&cycle<2){
    var update=c.GetProperty("denseRefresh");Write("animation_state",update.GetProperty("animation").GetString()!);Write("action_script",update.GetProperty("script").GetString()!);
    for(uint i=0;i<4;i++){Core.SetMemoryValue(7,Addr("animation_state")+16+i*2,Core.GetMemoryValue(7,Addr("status_tail")+5+i));Core.SetMemoryValue(7,Addr("animation_state")+17+i*2,Core.GetMemoryValue(7,Addr("status_tail")+39+i));}
    for(uint i=0;i<8;i++)Core.SetMemoryValue(7,Addr("animation_state")+40+i,Core.GetMemoryValue(39,0x5000+808+i));
    Put("action_request",1);Until(()=>Num("action_request")==0&&Num("action_enabled")==0||Num("action_blocked")!=0,"Confused stone refresh");Assert(Num("action_blocked")==0,"Confused stone refresh error="+Num("stone_error"));Frame();Frame();Audit.TakeScreenshot();
    var denseBase=new{poolPeak=Num("cell_pool_peak"),stoneState=Bytes("stone_state",4),tail=Bytes("status_tail",75),screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}};
    var probe=c.GetProperty("denseNumbers");Write("animation_state",probe.GetProperty("animation").GetString()!);Write("action_script",probe.GetProperty("script").GetString()!);
    for(uint i=0;i<8;i++)Core.SetMemoryValue(7,Addr("animation_state")+40+i,Core.GetMemoryValue(39,0x5000+808+i));
    var pics=new List<object>();Put("animation_video_probe",1);Put("action_request",1);int begun=frames;
    while(Num("action_request")!=0||Num("action_enabled")!=0){Assert(frames-begun<2500&&Num("action_blocked")+Num("dense_error")==0,"Dense numbers block="+Num("action_blocked")+" animation="+Num("animation_video_error")+" freeze="+Num("effect_freeze_error")+" dense="+Num("dense_error"));Frame();if(Num("animation_video_gate")!=0){Frame();Frame();Audit.TakeScreenshot();pics.Add(new{source=Bytes("animation_source",160),state=Num("dense_state"),count=Num("dense_count"),initial=Bytes("dense_initial",32),records=Bytes("dense_records",144),screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}});if(pics.Count%8==0&&pics.Count<32){Put("native_argument",49);Put("native_request",7);}Put("animation_video_gate",0);}}
    Put("animation_video_probe",0);Frame();Frame();Audit.TakeScreenshot();
    var restored=new{screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}};
    Write("animation_state",probe.GetProperty("animation").GetString()!);Write("action_script",probe.GetProperty("script").GetString()!);
    for(uint i=0;i<8;i++)Core.SetMemoryValue(7,Addr("animation_state")+40+i,Core.GetMemoryValue(39,0x5000+808+i));
    Put("action_request",1);
    Until(()=>Num("action_request")==0&&Num("action_enabled")==0||Num("action_blocked")!=0,"Automatic dense replay");
    Assert(Num("action_blocked")+Num("dense_error")==0&&Num("animation_video_frames",2)==32,"Automatic dense replay completes all source pictures");
    Frame();Frame();denseRuns.Add(new{cycle,denseBase,pics,restored,state=Num("dense_state"),error=Num("dense_error"),automaticPictures=Num("animation_video_frames",2)});
   }
   if(roundsMode&&cycle==0){
    // Controlled HP/poison boundary fixtures; selection and all execution
    // requests after menu entry are owned by the running cartridge.
    for(uint k=0;k<12;k++){Core.SetMemoryValue(39,0x5000+k*64+40,0);for(uint j=0;j<4;j++)Core.SetMemoryValue(39,0x5000+k*64+3+j,(byte)((j&1)==0?0xd0:7));}
    Core.SetMemoryValue(39,0x5001,2);Core.SetMemoryValue(39,0x5000+193,2);
    for(uint k=4;k<12;k++)if(Core.GetMemoryValue(39,0x5000+808+k-4)!=255)Core.SetMemoryValue(39,0x5000+k*64+1,2);
    if(stockMode)for(uint k=4;k<12;k++)for(uint j=0;j<4;j++)Core.SetMemoryValue(39,0x5000+k*64+3+j,(byte)((j&1)==0?0x60:0xea));
    if(roundsDeath){Core.SetMemoryValue(39,0x5000+818,1);uint target=4;while(Core.GetMemoryValue(39,0x5000+808+target-4)==255)target++;foreach(uint k in new uint[]{3,target}){Core.SetMemoryValue(39,0x5000+k*64+3,1);Core.SetMemoryValue(39,0x5000+k*64+4,0);Core.SetMemoryValue(39,0x5000+k*64+5,16);Core.SetMemoryValue(39,0x5000+k*64+6,0);}}
    if(roundsRetarget){
     Core.SetMemoryValue(39,0x5000+818,1);int mask=0;for(int j=0;j<8;j++)if(Core.GetMemoryValue(39,0x5000+808+(uint)j)!=255)mask|=128>>j;
     int layout=Core.GetMemoryValue(7,Addr("status_tail")+64),back=Num("encounter_type")==136?2560:0;
     int selected=c.GetProperty("retargetMasks")[back+layout*256+mask].GetInt32();Assert(selected!=0,"Original default enemy target");uint target=4;while((selected&(128>>(int)(target-4)))==0)target++;
     Core.SetMemoryValue(39,0x5000+target*64+3,1);Core.SetMemoryValue(39,0x5000+target*64+4,0);
     for(uint k=0;k<4;k++)foreach(uint j in new uint[]{24,29})Core.SetMemoryValue(39,0x5000+k*64+j,100);
     for(uint k=4;k<12;k++)Core.SetMemoryValue(39,0x5000+k*64+33,0);
    }
    void RoundShot(string label){Frame();Frame();Frame();Audit.TakeScreenshot();roundShots.Add(new{label,canonical=Bytes("ff3_game_state",1024),serial=Num("command_serial",2),records=Mem(39,0x5000,828),fight=Mem(39,0x5000+832,175),rng=Bytes("battle_rng_cursor",4),menu=Mem(39,0x5000+1440,55),motion=Bytes("party_motion",39),screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}});}
    void RoundReady(){Until(()=>Num("turn_error")+Num("menu_error")+Num("command_error")+Num("action_blocked")!=0||Num("menu_enabled")==1&&Num("turn_phase")==1&&Num("party_work")==0&&Num("party_pending")==0&&Core.GetMemoryValue(39,0x5000+1504+13)==8,"Automatic next selection",6000);Assert(Num("turn_error")+Num("menu_error")+Num("command_error")+Num("action_blocked")==0,"Automatic round owners turn="+Num("turn_error")+" menu="+Num("menu_error")+" command="+Num("command_error")+" block="+Num("action_blocked"));Until(()=>Num("party_pending")==0&&Num("party_work")==0&&Enumerable.Range(0,40).Any(i=>Core.GetMemoryValue(44,(uint)(i*4))!=0&&Core.GetMemoryValue(44,(uint)(i*4+2))==89),"Automatic selection hand published");}
    void RoundButton(bool down){Audit.SetInputOverrides(0,new Audit.Buttons{A=(byte)(down?0:1),Down=(byte)(down?1:0)});uint held=(uint)(down?32:1);Until(()=>Core.GetMemoryValue(39,0x5000+1504+12)==held||Num("menu_error")!=0,"Automatic round input");Keys("");Until(()=>Num("menu_enabled")==3||Core.GetMemoryValue(39,0x5000+1504+12)==0||Num("menu_error")!=0,"Automatic round release");Assert(Num("menu_error")==0,"Automatic round menu");}
    Put("menu_request",1);RoundReady();RoundShot("first-selection");
    for(int round=0;round<2;round++){
     int count=0;while(Num("menu_enabled")==1){Assert(count++<4,"Bounded actual selectable party");if(roundsRetarget||stockMode){RoundButton(false);Assert(Num("menu_enabled")==2,"Attack target selection");RoundButton(false);}else{RoundButton(true);RoundButton(false);}}
     Assert(Num("menu_enabled")==3,"All actual commands confirmed");RoundReady();RoundShot("next-selection-"+round);
    }
    Assert(Num("command_serial",2)>8,"Multiple turns actually executed");if(stockMode)returnParty=Bytes("ff3_game_state",1024);
   }
   if(turnMode&&cycle==0){
    Assert(Num("turn_phase")==0&&Num("turn_error")==0,"Fresh turn owner on entry");
    int target=0;while(target<8&&Core.GetMemoryValue(39,0x5000+808+(uint)target)==255)target++;Assert(target<8,"Turn living enemy");
    // Controlled nonlethal verification inputs, NOT a normal-play command UI.
    for(uint k=0;k<12;k++){Core.SetMemoryValue(39,0x5000+k*64+40,0);for(uint j=0;j<4;j++)Core.SetMemoryValue(39,0x5000+k*64+3+j,(byte)((j&1)==0?0xd0:7));}
    if(statusActions){byte[] states={136,80,136,0,72,136,80};for(uint k=0;k<7;k++){Core.SetMemoryValue(39,0x5000+k*64+2,states[k]);Core.SetMemoryValue(39,0x5000+k*64+(k<4?43u:0u),(byte)(k==2||k==5?206:205));}}
    if(itemMode){uint bag=Addr("ff3_game_state")+192;
     if(episodeSlot!=0)Assert(Core.GetMemoryValue(7,bag)==episodeSlot&&Core.GetMemoryValue(7,bag+32)==3,"Episode boot inventory before fixtures");
     else for(uint k=0;k<64;k++)Core.SetMemoryValue(7,bag+k,0);
     byte[] itemIds={(byte)(sharedItem!=0?sharedItem:itemElixir?168:166),31,(byte)(itemElixir?166:168),175,171};for(uint k=episodeSlot!=0?1u:0u;k<5;k++){Core.SetMemoryValue(7,bag+k,itemIds[k]);Core.SetMemoryValue(7,bag+32+k,(byte)(k==1?1:3));}Core.SetMemoryValue(39,0x5000+3,20);Core.SetMemoryValue(39,0x5000+4,0);
     // Keep both targets alive through the damage and numeral probes.
     if(sharedItem==22||sharedItem==26||(sharedItem>=177&&sharedItem<=183))
      for(uint k=4;k<6;k++)for(uint j=3;j<=5;j+=2){Core.SetMemoryValue(39,0x5000+k*64+j,208);Core.SetMemoryValue(39,0x5000+k*64+j+1,7);}
     if(sharedItem==187){
      // 31/B35E: level 4 yields cutoff 3. Select both first, let the
      // original eligibility check determine which enemies are removed.
      Core.SetMemoryValue(39,0x5000+64,4);
      for(uint k=4;k<6;k++){
       Core.SetMemoryValue(39,0x5000+k*64,(byte)(killCase=="immune"||(killCase=="partial"&&k==5)?3:1));
       Core.SetMemoryValue(39,0x5000+k*64+3,208);Core.SetMemoryValue(39,0x5000+k*64+4,7);
       Core.SetMemoryValue(39,0x5000+k*64+5,208);Core.SetMemoryValue(39,0x5000+k*64+6,7);
      }
     }
     if(sharedItem==20)for(uint k=0;k<4;k++){Core.SetMemoryValue(39,0x5000+k*64+3,5);Core.SetMemoryValue(39,0x5000+k*64+4,0);}
     if(itemElixir)for(uint k=0;k<4;k++)for(uint level=0;level<8;level++)Core.SetMemoryValue(39,0x5000+k*64+7+level,0);
    }
    if(menuAuto){if(menuStoneHead)Core.SetMemoryValue(39,0x5000+1,64);Core.SetMemoryValue(39,0x5000+66,(byte)(menuStoneHead?0:32));Core.SetMemoryValue(39,0x5000+129,(byte)(menuStone?64:0));Core.SetMemoryValue(39,0x5000+130,(byte)(menuStone?32:80));
     var refresh=c.GetProperty("menuAutoRefresh");Write("animation_state",refresh.GetProperty("animation").GetString()!);Write("action_script",refresh.GetProperty("script").GetString()!);for(uint k=0;k<8;k++){Core.SetMemoryValue(7,Addr("animation_state")+40+k,Core.GetMemoryValue(39,0x5000+808+k));Core.SetMemoryValue(7,Addr("animation_state")+32+k,Core.GetMemoryValue(39,0x5000+800+k));}
     Put("action_request",1);Until(()=>Num("action_request")==0&&Num("action_enabled")==0||Num("action_blocked")!=0,"Automatic selection status projection");Assert(Num("action_blocked")==0,"Automatic selection projection block="+Num("action_blocked")+" animation="+Num("animation_video_error"));
    }
    if(menuMode){Frame();Frame();menuBase=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)};}
    if(menuMode){byte[] savedDefense={10,0,30,40};for(uint k=0;k<4;k++){Core.SetMemoryValue(39,0x5000+k*64+35,99);Core.SetMemoryValue(39,0x5000+832+130+k,savedDefense[k]);}}
    var fightBefore=Mem(39,0x5000+832,175);var recordsBefore=Mem(39,0x5000,828);var rngBefore=Bytes("battle_rng_cursor",4);var prep=Core.GetTimingInfo(7);
    Put("turn_request",2);Until(()=>Num("turn_error")!=0,"Order before collection rejected");Assert(Num("turn_error")==2&&Mem(39,0x5000,828)==recordsBefore&&Bytes("battle_rng_cursor",4)==rngBefore,"Rejected stage is atomic");Put("turn_error",0);if(menuMode){Put("turn_request",0);Put("menu_request",2);}else Put("turn_request",1);
    Until(()=>Num("turn_phase")==1&&(!menuMode||Core.GetMemoryValue(39,0x5000+1504+13)==8)||Num("turn_error")!=0,"Enemy preparation");Assert(Num("turn_error")==0&&Num("turn_phase")==1,"Original ordinary enemy AI turn="+Num("turn_error")+" menu="+Num("menu_error"));
    if(menuMode)Until(()=>Num("menu_enabled")==3||Enumerable.Range(0,40).Any(i=>Core.GetMemoryValue(44,(uint)(i*4))!=0&&Core.GetMemoryValue(44,(uint)(i*4+2))==89)&&Num("party_pending")==0,"Initial menu hand published");
    var enemies=Mem(39,0x5000,828);var rngEnemies=Bytes("battle_rng_cursor",4);var prepared=Core.GetTimingInfo(7);
    if(menuMode){
     void MenuShot(string label,double inputMs=0){for(int z=0;z<3;z++)Frame();Until(()=>Num("party_work")==0&&Num("party_pending")==0&&Num("text_transfer_busy")==0,"Coherent menu capture");Assert(Num("menu_error")==0,"Live menu error "+Num("menu_error"));Audit.TakeScreenshot();menuShots.Add(new{label,inputMs,uiBytes=Num("live_ui_pattern_bytes",2),uiUpdates=Num("live_ui_updates",2),motion=Bytes("party_motion",39),mode=Num("menu_enabled"),item=Mem(39,0x5000+1520,14),canonical=Bytes("ff3_game_state",1024),menu=Mem(39,0x5000+1504,14),ui=Mem(39,0x5000+1440,55),records=Mem(39,0x5000,828),fight=Mem(39,0x5000+832,175),bag=Mem(7,Addr("ff3_game_state")+192,64),rng=Bytes("battle_rng_cursor",4),screen=ItemScreen()});}
     void Button(string key){var inputBegin=Core.GetTimingInfo(7);Audit.SetInputOverrides(0,new Audit.Buttons{A=(byte)(key.Contains("A")?1:0),B=(byte)(key.Contains("B")?1:0),Up=(byte)(key=="U"?1:0),Down=(byte)(key=="D"?1:0),Left=(byte)(key=="L"?1:0),Right=(byte)(key=="R"?1:0)});byte held=(byte)(key=="AB"?3:key=="A"?1:key=="B"?2:key=="U"?16:key=="D"?32:key=="L"?64:128);Until(()=>Core.GetMemoryValue(39,0x5000+1504+12)==held||Num("menu_error")!=0,"Menu consumes button");Keys("");Until(()=>(Num("menu_enabled")==3||Core.GetMemoryValue(39,0x5000+1504+12)==0)&&Num("party_pending")==0&&Num("party_work")==0||Num("menu_error")!=0,"Menu release and publication");var inputEnd=Core.GetTimingInfo(7);MenuShot(key,(inputEnd.clock-inputBegin.clock)*1000.0/inputBegin.rate);}
     if(itemMode){
      void ItemOpen(){Button("D");Button("D");Button("D");Button("A");Assert(Num("menu_enabled")==5,"Actual item command opens canonical bag");}
      MenuShot("open");ItemOpen();Button("R");Button("R");Button("L");for(int k=0;k<6;k++)Button("R");for(int k=0;k<8;k++)Button("L");for(int k=0;k<3;k++)Button("R");Button("L");Button("U");Until(()=>Core.GetMemoryValue(39,0x5000+1527)>0&&Num("party_work")==0,"Selected long-name marquee");MenuShot("marquee");Button("B");
      ItemOpen();Button("D");Button("A");Button("L");Button("A");Assert(Num("menu_enabled")==1&&Core.GetMemoryValue(7,Addr("ff3_game_state")+515)==31,"Actual equipment swap");
      Button("A");Button("A");Assert(Core.GetMemoryValue(39,0x5000+1440)==1,"Actor 1 after equipped attack reservation");
      bool automatic=sharedItem==183||sharedItem==187;
      void ChooseTargets(){
       ItemOpen();Button("A");Button("A");
       if(sharedItem==0||automatic)return;
       bool back=Num("encounter_type")==136;
       string direction=(sharedItem==20)^back?"R":"L";
       for(int move=0;move<5;move++){
        Button(direction);
        byte mode=Core.GetMemoryValue(39,0x5000+1504+4);
        if(mode==(sharedItem==20?5:1))return;
       }
       throw new Exception("Original direction did not reach whole side");
      }
      if(automatic){ItemOpen();Button("A");Button("B");Button("B");}
      else{ChooseTargets();Assert(Num("menu_enabled")==6,"Item targets from original property");Button("B");}
      ChooseTargets();if(!automatic)Button("A");Assert(Core.GetMemoryValue(39,0x5000+1440)==2,"Item reservation advances actor");Button("B");Assert(Core.GetMemoryValue(7,Addr("ff3_game_state")+224)==3,"Cancel returns reserved potion once");
      ChooseTargets();if(!automatic)Button("A");
      for(int k=0;k<(itemStone?1:2);k++){Button("A");Button("A");}
      Assert(Core.GetMemoryValue(7,Addr("ff3_game_state")+224)==3,"Confirmation returns before execution debit");returnParty=Bytes("ff3_game_state",1024);
     }else if(menuStoneHead){MenuShot("open");Button("A");Button("B");Button("A");Button("A");Button("A");Button("A");}
     else{MenuShot("open");Button("AB");Button("D");Button("B");Button("D");Button("A");if(!menuGuard)Button("B");
     for(int k=0;k<4&&Num("menu_enabled")!=3;k++){Button(menuGuard?"D":"A");Button("A");}
     }
     Assert(Num("menu_enabled")==3&&Core.GetMemoryValue(39,0x5000+1441)==5,"Buttons confirm four actions");
    }else if(collectionMode){
     // Explicit prior-reservation/guard fixture. Commands below go through
     // the original collector, never a direct write to +2E..30.
     Core.SetMemoryValue(39,0x5000+63,152);Core.SetMemoryValue(39,0x5000+35,99);Core.SetMemoryValue(39,0x5000+832+130,10);
     Core.SetMemoryValue(7,Addr("ff3_game_state")+192,152);Core.SetMemoryValue(7,Addr("ff3_game_state")+224,1);
     string CollectionState()=>Mem(39,0x5000,828)+Mem(39,0x5000+832,175)+Mem(39,0x5000+1440,55)+Mem(7,Addr("ff3_game_state")+192,64);
     void Collect(byte op,byte a=0,byte b=0,byte d=0){byte[] q={op,a,b,d};for(uint k=0;k<4;k++)Core.SetMemoryValue(39,0x5000+1496+k,q[k]);var before=CollectionState();var cursor=Bytes("battle_rng_cursor",4);var begin=Core.GetTimingInfo(7);Put("turn_request",4);Until(()=>Num("turn_request")==0||Num("turn_error")!=0,"Original collection request");Assert(Num("turn_error")==0,"Collection accepted");var end=Core.GetTimingInfo(7);collectionRuns.Add(new{before,after=CollectionState(),request=Convert.ToHexString(q).ToLowerInvariant(),rngBefore=cursor,rngAfter=Bytes("battle_rng_cursor",4),milliseconds=(end.clock-begin.clock)*1000.0/begin.rate});}
     Collect(0);
     var pending=CollectionState();Put("turn_request",2);Until(()=>Num("turn_error")!=0,"Order requires confirmed collection");Assert(Num("turn_error")==8&&CollectionState()==pending&&Bytes("battle_rng_cursor",4)==rngEnemies,"Unconfirmed order is atomic");Put("turn_error",0);
     Collect(3,0,4);Collect(4,4,(byte)(128>>target),128);Collect(2);
     for(int k=0;k<4;k++){Assert(Core.GetMemoryValue(39,0x5000+1440)==k,"Actual collector actor");Collect(3,0,4);Collect(4,4,(byte)(128>>target),128);}
     var expectedParty=Convert.FromHexString(party);expectedParty[192]=152;expectedParty[224]=2;returnParty=Convert.ToHexString(expectedParty).ToLowerInvariant();Collect(5);Assert(Core.GetMemoryValue(39,0x5000+1441)==5&&Core.GetMemoryValue(7,Addr("ff3_game_state")+224)==2,"Reservations returned once before order");
    }else for(uint k=0;k<4;k++){Core.SetMemoryValue(39,0x5000+k*64+46,4);Core.SetMemoryValue(39,0x5000+k*64+47,(byte)(128>>target));Core.SetMemoryValue(39,0x5000+k*64+48,128);}
    var selected=Mem(39,0x5000,828);var orderStart=Core.GetTimingInfo(7);Put("turn_request",2);Until(()=>Num("turn_request")==0||Num("turn_error")!=0,"Original order");Assert(Num("turn_error")==0&&Num("turn_phase")==2,"Order ready");
    var order=Mem(39,0x5000+1408,18);var rngOrdered=Bytes("battle_rng_cursor",4);var orderedAt=Core.GetTimingInfo(7);var ids=Convert.FromHexString(order);int count=0;
    if(statusActions){
     // Inject a stone after ordering to exercise execution-time precedence.
     Core.SetMemoryValue(39,0x5000+3*64+1,64);Core.SetMemoryValue(39,0x5000+3*64+44,19);Core.SetMemoryValue(39,0x5000+3*64+46,218);Core.SetMemoryValue(39,0x5000+3*64+9,5);
     var refresh=c.GetProperty("statusActionRefresh");Write("animation_state",refresh.GetProperty("animation").GetString()!);Write("action_script",refresh.GetProperty("script").GetString()!);for(uint k=0;k<8;k++){Core.SetMemoryValue(7,Addr("animation_state")+40+k,Core.GetMemoryValue(39,0x5000+808+k));Core.SetMemoryValue(7,Addr("animation_state")+32+k,Core.GetMemoryValue(39,0x5000+800+k));}
     Put("action_request",1);Until(()=>Num("action_request")==0&&Num("action_enabled")==0||Num("action_blocked")!=0,"Diagnostic status projection");Assert(Num("action_blocked")==0,"Status projection");Frame();Frame();Audit.TakeScreenshot();statusIntro=new{screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}};
    }
    for(;!menuStone&&count<12&&ids[count]!=255;count++){
     if(sharedItem==187&&killCase=="all"&&count>0)break;
     int actor=(ids[count]&128)!=0?(ids[count]&7)+4:ids[count];string records=Mem(39,0x5000,828),fight=Mem(39,0x5000+832,175),cursor=Bytes("battle_rng_cursor",4);string selectedCanonical=Bytes("ff3_game_state",1024);int beginFrame=frames;var beginCommand=Core.GetTimingInfo(7);
     bool capturedMessage=false,capturedSpecial=false;int stableSpecial=0;string priorSpecial="";uint scriptBefore=Num("action_serial",2);var itemPictures=new List<object>();var itemMotion=new List<object>();
     var episodeWindows=new List<object>();var itemNumbers=new List<object>();
     if(itemBodyProbe&&Core.GetMemoryValue(39,0x5000+(uint)actor*64+46)==(sharedItem!=0?sharedItem:episodeSlot!=0?episodeSlot:168))Put("animation_video_probe",1);
     Put("turn_request",3);Until(()=>Num("command_serial",2)==count+1||Num("turn_error")!=0,"Ordered action dispatch");Assert(Num("turn_error")==0&&Num("command_error")==0,"Ordered dispatch capability");
     while(Num("command_phase")!=0||Num("action_request")!=0||Num("action_enabled")!=0){Assert(Num("command_error")+Num("action_blocked")==0&&frames-beginFrame<3000,$"Ordered action completes actor={actor} message={Num("message_source",2):x4} input={Bytes("message_input",10)} blocked={Num("action_blocked")}");Frame();
      if((episodeSlot!=0||sharedItem!=0)&&episodeWindows.Count<28&&(Num("message_source",2)==0x400+(sharedItem!=0?sharedItem:episodeSlot)||episodeWindows.Count>0))episodeWindows.Add(ItemScreen());
      if(!capturedSpecial&&Num("animation_video_frames",2)>=9&&(Num("animation_video_owner")==21||(itemMode&&Num("animation_video_owner")==29&&Core.GetMemoryValue(7,Addr("party_state")+8+(uint)actor)==8)||(Num("animation_video_owner")==18&&Core.GetMemoryValue(7,Addr("animation_state")+100)!=0))){string picture=Mem(44,0,160)+Mem(43,0,16384)+Mem(46,0,64);stableSpecial=picture==priorSpecial?stableSpecial+1:0;priorSpecial=picture;if(stableSpecial>=2){capturedSpecial=true;Audit.TakeScreenshot();specialShots.Add(new{index=count,owner=Num("animation_video_owner"),screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}});}}
      if(itemBodyProbe&&Num("animation_video_gate")!=0){
       Frame();
       if(sharedItem==187&&Num("animation_video_owner")==29)
        itemMotion.Add(new{actorTile=Core.GetMemoryValue(44,34+(uint)actor*24),firstTile=Core.GetMemoryValue(44,2),oam=Mem(44,0,160),source=Bytes("animation_source",56)});
       if(sharedItem==187&&Num("animation_video_owner")==10)deathFrames.Add(new{picture=Num("death_video_picture"),screen=ItemScreen()});
       if(sharedItem!=0&&Num("animation_video_owner")==28)itemNumbers.Add(new{source=Bytes("animation_source",160),screen=ItemScreen()});
       if(Num("animation_video_owner")==29&&(Num("magic_tall")!=0||(sharedItem==183&&Core.GetMemoryValue(44,26)==57)||(sharedItem==187&&Core.GetMemoryValue(44,2)==67)))itemPictures.Add(new{shake=Num("quake_scroll"),step=itemPictures.Count+1,source=Bytes("animation_source",160),screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}});Put("animation_video_gate",0);}
      if(statusActions&&!capturedMessage&&Num("action_enabled")!=0&&Core.GetMemoryValue(7,Addr("action_script")+23)==2&&Core.GetMemoryValue(39,0x5000+1008)==1){capturedMessage=true;Audit.TakeScreenshot();statusMessages.Add(new{index=count,message=Core.GetMemoryValue(39,0x5000+1014),screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}});}
     }
     if(itemBodyProbe)Put("animation_video_probe",0);
     if(statusActions&&actor==3)Assert(Num("action_serial",2)==scriptBefore&&Core.GetMemoryValue(39,0x5000+3*64+9)==5,"Stone spell has no script or MP cost");
     Assert(Core.GetMemoryValue(39,0x5000+1425)==count+1,"Advance exactly once");Frame();Frame();Audit.TakeScreenshot();var endCommand=Core.GetTimingInfo(7);
     commands.Add(new{actor,credit=Mem(39,0x5000+1020,4),before=records,fightBefore=fight,rngBefore=cursor,after=Mem(39,0x5000,828),fight=Mem(39,0x5000+832,175),call=Mem(39,0x5000+1008,11),rngAfter=Bytes("battle_rng_cursor",4),canonical=selectedCanonical,canonicalAfter=Bytes("ff3_game_state",1024),cast=Mem(39,0x5000+1280,69),itemPictures,itemMotion,itemNumbers,episodeWindows,frames=frames-beginFrame,milliseconds=(endCommand.clock-beginCommand.clock)*1000.0/beginCommand.rate,screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}});
    }
    if(itemMode)returnParty=Bytes("ff3_game_state",1024);
   if(menuStone){
     if(!menuStoneHead){byte oldWeapon=Core.GetMemoryValue(7,Addr("ff3_game_state")+579);Core.SetMemoryValue(7,Addr("ff3_game_state")+579,255);
     var pending=Mem(39,0x5000,828);var beforeFight=Mem(39,0x5000+832,175);var beforeRng=Bytes("battle_rng_cursor",4);var serialBefore=Num("command_serial",2);
     Put("command_request",2);Until(()=>Num("command_error")!=0,"Unsupported confused weapon caller");Assert(Num("command_error")==8&&Mem(39,0x5000,828)==pending&&Mem(39,0x5000+832,175)==beforeFight&&Bytes("battle_rng_cursor",4)==beforeRng&&Num("command_serial",2)==serialBefore&&Num("action_request")==0,"Confused weapon rejects before calculation or animation");Put("command_request",0);Put("command_error",0);Core.SetMemoryValue(7,Addr("ff3_game_state")+579,oldWeapon);}
     while(count<12&&ids[count]!=255)count++; // order observed; no action is falsely counted as executed
    }else if(sharedItem==187&&killCase=="all"){
     while(count<12&&ids[count]!=255)count++;
     Put("turn_request",3);Until(()=>Num("turn_request")==0||Num("turn_error")!=0,"Victory after death animation");
     Assert(Num("turn_error")==0&&Num("turn_phase")==7&&Num("command_phase")==3&&Num("command_serial",2)==1,"Victory before next action");
    }else{Put("turn_request",3);Until(()=>Num("turn_request")==0||Num("turn_error")!=0,"Explicit turn-end boundary");Assert(Num("turn_phase")==4&&Num("turn_error")==0,"Poison/next selection not silently skipped");}
    turnRun=new{terminal=Mem(39,0x5000,828),fightBefore,recordsBefore,rngBefore,enemies,rngEnemies,selected,order,rngOrdered,count,executed=commands.Count,rejectedConfused=menuStone&&!menuStoneHead,enemyMs=menuMode?(double?)null:(prepared.clock-prep.clock)*1000.0/prep.rate,menuStartMs=menuMode?(prepared.clock-prep.clock)*1000.0/prep.rate:(double?)null,orderMs=(orderedAt.clock-orderStart.clock)*1000.0/orderStart.rate};
   }
   if(castMode&&cycle==0){
    // Unsupported party precast must reject before canonical cost or RNG.
    var original=Convert.FromHexString(Mem(39,0x5000,828));
    Core.SetMemoryValue(39,0x5000+46,218);Core.SetMemoryValue(39,0x5000+47,64);Core.SetMemoryValue(39,0x5000+48,0);
    string beforeReject=Mem(39,0x5000,828),bagReject=Bytes("ff3_game_state",1024),rngReject=Bytes("battle_rng_cursor",4);uint serialReject=Num("command_serial",2);
    Put("command_request",1);Until(()=>Num("command_error")!=0,"Unsupported precast rejection");
    Assert(Num("command_error")==8&&Num("command_phase")==0&&Num("command_serial",2)==serialReject&&Num("action_request")==0&&Num("action_enabled")==0,"Rejected before presentation");
    Assert(beforeReject==Mem(39,0x5000,828)&&bagReject==Bytes("ff3_game_state",1024)&&rngReject==Bytes("battle_rng_cursor",4),"Rejected before record/cost/RNG publication");
    rejectedCast=new{error=Num("command_error"),preserved=true};for(uint i=0;i<828;i++)Core.SetMemoryValue(39,0x5000+i,original[i]);Put("command_request",0);Put("command_error",0);
    int enemy=0;while(enemy<8&&Core.GetMemoryValue(39,0x5000+808+(uint)enemy)==255)enemy++;Assert(enemy<8,"Caster present");int caster=enemy+4;
    File.WriteAllText(Text("output")+".casts.log","");
    for(int castIndex=0;castIndex<14;castIndex++){
     int spell=castIndex==1?40:castIndex==2||castIndex==3?33:44,mask=castIndex>=3?128:240;bool gated=castIndex<2;
     // Direct command diagnostics. Keep target routing, status rolls,
     // both numeral pages and every presentation request in the engine.
     int weapon=castIndex==8?20:castIndex==9||castIndex==11?22:castIndex==10?18:0;
     if(castIndex>=5){
      caster=weapon==0?enemy+4:0;
      spell=new[]{28,43,37,52,37,28,37,37,37}[castIndex-5];
      mask=weapon!=0?128>>enemy:castIndex==5?64:castIndex==6?32:castIndex==13?240:128;
      gated=castIndex<=10||castIndex==13;
      for(uint i=0;i<12;i++){
       uint t=0x5000+i*64;
       if(i>=4&&Core.GetMemoryValue(39,0x5000+808+i-4)==255){
        Core.SetMemoryValue(39,t+1,128);continue;
       }
       Core.SetMemoryValue(39,t+3,15);Core.SetMemoryValue(39,t+4,39);
       Core.SetMemoryValue(39,t+5,15);Core.SetMemoryValue(39,t+6,39);
       Core.SetMemoryValue(39,t+19,0);Core.SetMemoryValue(39,t+36,0);
       Core.SetMemoryValue(39,t+38,(byte)(((castIndex==7||castIndex==12||castIndex==13)&&i==0)||((castIndex==9||castIndex==11)&&i==enemy+4)?2:0));
       if(i==enemy+4)Core.SetMemoryValue(39,t+18,(byte)(castIndex==8?128:0));
      }
     }
     uint r=0x5000+(uint)caster*64;
     Core.SetMemoryValue(39,r+44,(byte)(128+enemy+16));Core.SetMemoryValue(39,r+46,(byte)spell);Core.SetMemoryValue(39,r+47,(byte)mask);Core.SetMemoryValue(39,r+48,(byte)(mask==240?64:0));
     // Diagnostic guaranteed-hit boundary; equations and RNG are still original.
     Core.SetMemoryValue(39,r+16,200);Core.SetMemoryValue(39,r+17,200);Core.SetMemoryValue(39,r+1,(byte)(castIndex==2?16:0));
     for(uint i=0;i<4;i++)Core.SetMemoryValue(39,0x5000+i*64+19,0);
     if(weapon!=0){
      Core.SetMemoryValue(39,r+44,8);Core.SetMemoryValue(39,r+46,(byte)weapon);
      Core.SetMemoryValue(39,r+48,128);
     }
     var digits=new List<object>();int soundStart=requests.Count;
     File.AppendAllText(Text("output")+".casts.log",$"cast {castIndex} frame {frames}\n");
     string beforeCast=Mem(39,0x5000,828),cursorCast=Bytes("battle_rng_cursor",4),bagCast=Bytes("ff3_game_state",1024);uint serial=Num("command_serial",2);int startFrame=frames;var startTime=Core.GetTimingInfo(7);var pictures=new List<object>();
     Put("animation_video_probe",(uint)(gated?1:0));Put("command_request",(uint)caster+1);Until(()=>Num("command_serial",2)==serial+1||Num("command_error")!=0,"Status cast dispatch");
     Assert(Num("command_error")==0&&Num("command_phase")==1,"Calculation before status commit "+castIndex+" command="+Num("command_error"));string submitted=Bytes("animation_state",88),scriptInput=Bytes("action_script",19),calculated=Mem(39,0x5000,828),castInput=Mem(39,0x5000+1280,69),callInput=Mem(39,0x5000+1008,11);
     while(Num("command_phase")!=0||Num("action_request")!=0||Num("action_enabled")!=0){
      Assert(Num("command_error")+Num("action_blocked")==0&&frames-startFrame<4000,"Cast "+castIndex+" msg="+Num("message_source",2)+" command="+Num("command_error")+" block="+Num("action_blocked")+" owner="+Num("animation_video_owner")+" magic="+Num("magic_error")+" animation="+Num("animation_video_error"));Audit.SetInputOverrides(0,new Audit.Buttons{A=(byte)(Core.GetMemoryValue(7,Addr("action_script")+23)==3?1:0)});Frame();
      if(Num("animation_video_gate")!=0){Frame();if(Num("animation_video_owner")==28)digits.Add(new{source=Bytes("animation_source",160),screen=ItemScreen()});if(Num("animation_video_owner")==29&&(weapon==0||Num("magic_tall")!=0))pictures.Add(new{source=Bytes("animation_source",160),screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}});Put("animation_video_gate",0);}
     }
     Put("animation_video_probe",0);Keys("");Frame();Frame();Audit.TakeScreenshot();var endTime=Core.GetTimingInfo(7);
     Assert(Bytes("ff3_game_state",1024)==bagCast,"Enemy spell does not debit party inventory/MP");
     castRuns.Add(new{actor=caster,spell,mask,weapon,digits,gated,soundStart,soundEnd=requests.Count,before=beforeCast,rngBefore=cursorCast,calculated,castInput,callInput,submitted,scriptInput,after=Mem(39,0x5000,828),rngAfter=Bytes("battle_rng_cursor",4),icons=Bytes("status_state",35),tail=Bytes("status_tail",75),pictures,frames=frames-startFrame,milliseconds=(endTime.clock-startTime.clock)*1000.0/startTime.rate,screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}});
    }
   }
   if(commandMode&&(cycle==0||coverMode||confusedMode))for(int actionIndex=0;actionIndex<(confusedMode?4:coverMode||deathMode||ailmentMode?2:1);actionIndex++){
    bool coverShot=false;byte oldRight=0,oldLeft=0;JsonElement diagnostic=default;
    if(confusedMode){diagnostic=c.GetProperty("confusedCases")[cycle*4+actionIndex];partyActor=diagnostic.GetProperty("actor").GetInt32();oldRight=Core.GetMemoryValue(7,Addr("ff3_game_state")+512+(uint)partyActor*64+3);oldLeft=Core.GetMemoryValue(7,Addr("ff3_game_state")+512+(uint)partyActor*64+5);Core.SetMemoryValue(7,Addr("ff3_game_state")+512+(uint)partyActor*64+3,diagnostic.GetProperty("right").GetByte());Core.SetMemoryValue(7,Addr("ff3_game_state")+512+(uint)partyActor*64+5,diagnostic.GetProperty("left").GetByte());
     for(uint k=0;k<4;k++){uint a=0x5000+k*64;Core.SetMemoryValue(39,a+1,k==partyActor?diagnostic.GetProperty("form").GetByte():(byte)0);Core.SetMemoryValue(39,a+2,(byte)(k==partyActor&&diagnostic.GetProperty("confused").GetBoolean()?32:0));Core.SetMemoryValue(39,a+44,(byte)k);for(uint j=0;j<4;j++)Core.SetMemoryValue(39,a+3+j,(byte)((j&1)==0?0xd0:7));}
     var refresh=diagnostic.GetProperty("refresh");Write("animation_state",refresh.GetProperty("animation").GetString()!);Write("action_script",refresh.GetProperty("script").GetString()!);for(uint k=0;k<8;k++){Core.SetMemoryValue(7,Addr("animation_state")+40+k,Core.GetMemoryValue(39,0x5000+808+k));Core.SetMemoryValue(7,Addr("animation_state")+32+k,Core.GetMemoryValue(39,0x5000+800+k));}Put("action_request",1);Until(()=>Num("action_request")==0&&Num("action_enabled")==0||Num("action_blocked")!=0,"Diagnostic form/confusion projection");Assert(Num("action_blocked")==0,"Form projection");
    }
    if(deathMode&&!deathAutomatic)Put("animation_video_probe",1);
    Assert(Num("command_ready")==1,"Resident command records");int target=0;while(target<8&&Core.GetMemoryValue(39,0x5000+808+(uint)target)==255)target++;Assert(target<8,"Living enemy slot");int actor=confusedMode?partyActor:coverMode?target+4:ailmentMode||actionIndex==0?partyActor:target+4;
    if(confusedMode){Core.SetMemoryValue(39,0x5000+(uint)actor*64+24,100);Core.SetMemoryValue(39,0x5000+(uint)actor*64+29,100);}
    if(coverMode){partyActor=actionIndex==0?0:2;Core.SetMemoryValue(39,0x5000+(uint)actor*64+24,100);Core.SetMemoryValue(39,0x5000+(uint)actor*64+29,100);}
    // Status display intervention, not a simulated item or poison turn.
    if(ailmentMode)Core.SetMemoryValue(39,0x5000+2*64+1,(byte)(actionIndex==0?2:0));
    // Explicit diagnostic intervention: preserve source-derived stats and
    // visuals, choose 1 HP for death or 2000 HP for nonlethal coverage,
    // and disable random critical. These are diagnostic interventions.
    Core.SetMemoryValue(39,0x5000+(uint)actor*64+40,0);Core.SetMemoryValue(39,0x5000+(uint)actor*64+46,4);Core.SetMemoryValue(39,0x5000+(uint)actor*64+47,(byte)(actor<4?128>>target:128>>partyActor));Core.SetMemoryValue(39,0x5000+(uint)actor*64+48,(byte)(actor<4?128:0));
    if(confusedMode){Core.SetMemoryValue(39,0x5000+(uint)actor*64+47,(byte)(128>>((actor+1)%4)));Core.SetMemoryValue(39,0x5000+(uint)actor*64+48,0);}
    if(!coverMode&&!confusedMode)for(uint k=0;k<4;k++)Core.SetMemoryValue(39,0x5000+(uint)(actor<4?target+4:partyActor)*64+3+k,(byte)(deathMode&&actionIndex==0?((k&1)==0?1:0):((k&1)==0?0xd0:7)));
    string records=Mem(39,0x5000,828),fight=Mem(39,0x5000+832,175),cursor=Bytes("battle_rng_cursor",4),commandParty=Bytes("ff3_game_state",1024);bool confusedShot=false;int confusedStable=0;string confusedPicture="";int beginFrame=frames;var beginCommand=Core.GetTimingInfo(7);
    Put("command_request",(uint)actor+1);Until(()=>Num("command_serial",2)==actionIndex+1||Num("command_error")!=0,"Actual command dispatch");
    while(Num("command_phase")!=0||Num("action_request")!=0||Num("action_enabled")!=0){Assert(Num("command_error")+Num("action_blocked")==0,"Supported command/action consumer command="+Num("command_error")+" block="+Num("action_blocked")+" owner="+Num("animation_video_owner")+" animation="+Num("animation_video_error")+" strike="+Num("strike_error")+" phase="+Num("command_phase"));Assert(frames-beginFrame<3000,"Bounded complete command");Frame();
     if(confusedMode&&!confusedShot){string picture=Mem(44,0,160)+Mem(43,0,16384)+Mem(46,0,64)+Mem(45,0,64)+Core.GetMemoryValue(7,0xff40);confusedStable=picture==confusedPicture?confusedStable+1:0;confusedPicture=picture;if(confusedStable>=2&&Num("animation_video_owner")==18&&Num("strike_picture")!=0&&Num("party_pending")==0){confusedShot=true;Audit.TakeScreenshot();specialShots.Add(new{cycle,index=actionIndex,owner=18,screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}});}}
     if(coverMode&&!coverShot&&Num("hit_cover")!=0&&Num("animation_video_owner")==20&&Num("animation_video_frames",2)>=4&&Num("party_pending")==0&&Core.GetMemoryValue(44,56)>0&&Core.GetMemoryValue(44,56)<40){coverShot=true;Audit.TakeScreenshot();specialShots.Add(new{cycle,index=actionIndex,screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}});}
     if(deathMode&&Num("animation_video_gate")!=0){
      Assert(Num("death_video_error")==0,"Death renderer");int picture=(int)Num("death_video_picture");
      if(actionIndex==0&&Num("animation_video_owner")==10&&picture!=deathPicture&&picture<38){deathPicture=picture;Frame();bool shot=picture==0||picture==18||picture==36;if(shot)Audit.TakeScreenshot();deathFrames.Add(new{picture,shot,frame=frames,screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}});}
      if(actionIndex==1&&Num("animation_video_owner")==31){Frame();bool shot=postDeathFrames.Count==0||postDeathFrames.Count==7;if(shot)Audit.TakeScreenshot();postDeathFrames.Add(new{shot,screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}});}
      Put("animation_video_gate",0);
     }}
    Frame();Frame();Audit.TakeScreenshot();var endCommand=Core.GetTimingInfo(7);
    if(deathMode)Put("animation_video_probe",0);
    commands.Add(new{cycle,cover=Bytes("hit_cover",2),icons=Bytes("status_state",35),cellPool=new{error=Num("cell_pool_error"),written=Num("cell_pool_written",2),reused=Num("cell_pool_reused",2),peak=Num("cell_pool_peak")},preparations=Num("death_preparations",2),prepareTicks=Num("death_prepare_ticks",4),maxPrepareTicks=Num("death_prepare_max",2),actor,credit=Mem(39,0x5000+1020,4),before=records,fightBefore=fight,rngBefore=cursor,after=Mem(39,0x5000,828),fight=Mem(39,0x5000+832,175),call=Mem(39,0x5000+1008,11),rngAfter=Bytes("battle_rng_cursor",4),canonical=commandParty,frames=frames-beginFrame,milliseconds=(endCommand.clock-beginCommand.clock)*1000.0/beginCommand.rate,screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}});
    if(confusedMode){Core.SetMemoryValue(7,Addr("ff3_game_state")+512+(uint)partyActor*64+3,oldRight);Core.SetMemoryValue(7,Addr("ff3_game_state")+512+(uint)partyActor*64+5,oldLeft);}

   }
   if(deathMode&&cycle==0)magicAfter=PlayMagic(magicFrames);

   // Diagnostic display-state inputs exercise the original effect-22/B5B8
   // caller after a real removed enemy and magic. They do not invent a cure
   // item or commit synthetic statuses to the persistent game state.
   if(stoneMode&&!denseMode&&cycle==0)foreach(var update in c.GetProperty("stoneRefresh").EnumerateArray()){
    Write("animation_state",update.GetProperty("animation").GetString()!);Write("action_script",update.GetProperty("script").GetString()!);
    for(uint i=0;i<4;i++){Core.SetMemoryValue(7,Addr("animation_state")+16+i*2,Core.GetMemoryValue(7,Addr("status_tail")+5+i));Core.SetMemoryValue(7,Addr("animation_state")+17+i*2,Core.GetMemoryValue(7,Addr("status_tail")+39+i));}
    for(uint i=0;i<8;i++){byte type=Core.GetMemoryValue(39,0x5000+808+i);Core.SetMemoryValue(7,Addr("animation_state")+40+i,type);Core.SetMemoryValue(7,Addr("animation_state")+32+i,(byte)(type==255?128:0));}
    Put("action_request",1);int beginUpdate=frames;
    while(Num("action_request")!=0||Num("action_enabled")!=0){Assert(Num("action_blocked")==0&&frames-beginUpdate<2000,"Stone refresh block="+Num("action_blocked")+" error="+Num("stone_error")+" live="+Num("live_party_error"));Frame();}
    Frame();Frame();Audit.TakeScreenshot();stoneUpdates.Add(new{status=update.GetProperty("status").GetString(),stoneState=Bytes("stone_state",4),tail=Bytes("status_tail",75),screen=new{oam=Mem(44,0,160),vram=Mem(43,0,16384),objPalette=Mem(46,0,64),bgPalette=Mem(45,0,64),lcdc=Core.GetMemoryValue(7,0xff40)}});
    if(update.GetProperty("status").GetString()=="4000400044004100")stoneMagicAfter=PlayMagic(stoneMagicFrames);
   }
   if(cycle==0&&sharedItem==187&&killCase=="all"){
    // No reward owner yet. Check the terminal latch before the diagnostic
    // harness acknowledges it so the explicit field-return test can proceed.
    Frame();Frame();
    Assert(Num("command_phase")==3&&Num("turn_phase")==7&&Num("command_serial",2)==1&&Core.GetMemoryValue(39,0x5000+816)==0x40,"Latched victory without a second actor");
    Put("command_phase",0);
   }
   Put("scene_request",2);Until(()=>Num("scene_phase")==1&&Num("scene_cycles")==cycle+1,"Field return");
   Assert(F(0)==f[0]&&F(1)==f[1]&&F(2)==0&&F(3)==0&&F(10)==0&&F(16)==0&&Num("scene_rng_ready")==2,"Position and new encounter owner retained");Assert(Bytes("ff3_game_state",1024)==returnParty&&Mem(7,0xd000,2031)==map,"Canonical state and map retained");if(cycle==2&&(denseCast||roundsMode||menuMode||coverMode||confusedMode)){var detailed=new StringBuilder(8000000);Wait(()=>{detailed.Clear();Audit.GetScriptLog(script,detailed,8000000);return detailed.ToString().Contains("dungeon-detail-ready")&&(!(denseCast||roundsMode)||detailed.ToString().Contains("turn-cycle-count:"))&&(!coverMode||detailed.ToString().Contains("turn-attack-number-count:"));});File.WriteAllText(Text("output")+".detail.log",detailed.ToString());detailAuditCaptured=true;}FieldShot("return-"+cycle);
  }
  uint finalSteps=(uint)(F(28)|F(29)<<8);Keys("U");Until(()=>(uint)(F(28)|F(29)<<8)>finalSteps||Num("scene_phase")!=1,"Movement after third return");Keys("");Assert(Num("scene_phase")==1,"Bounded post-return step");FieldShot("moved");done=true;
 }finally{
  if(script>=0){var log=new StringBuilder(8000000);Audit.GetScriptLog(script,log,8000000);File.WriteAllText(Text("output")+".audit.log",log.ToString());}
  uint untouched=0;while(untouched<512&&Core.GetMemoryValue(39,0x1e00+untouched)==0x5a)untouched++;
  File.WriteAllText(Text("output"),JsonSerializer.Serialize(new{inputOnly=Core.InputOnly&&!Core.Rested,bossRest=Core.Rested,faults=new{turnPhase=Num("turn_phase"),commandPhase=Num("command_phase"),hit=Num("hit_error"),death=Num("death_video_error"),dense=Num("dense_error"),denseState=Num("dense_state"),denseCount=Num("dense_count"),stone=Num("stone_error"),stoneState=Bytes("stone_state",4),party=Num("party_error"),action=Num("action_blocked"),owner=Num("animation_video_owner"),animation=Num("animation_video_error"),magic=Num("magic_error"),freeze=Num("effect_freeze_error"),mapAttrs=Num("effect_freeze_error")==8?new{page=Num("resident_page"),a=Mem(43,0x3800,576),b=Mem(43,0x3c00,576),stage=Bytes("text_staging",256)}:null,keepHead=Num("effect_keep_head"),retained=Num("effect_retained"),baseOam=Bytes("animation_base",160),pixels=Bytes("effect_pixels",128),palettes=Bytes("effect_palettes",128)},stack=new{untouched,guard=Mem(39,0x1df0,16)},done,external,journeyTurns,crossingFrames,warpTiles,warpPages,finalTiles,finalPages,victories,storyShots,waterFrames,detailAuditCaptured,romSha256=Text("romSha256"),home=Text("home"),audioBase,audio,requests,shots,entries,commands,turnRun,specialShots,statusMessages,statusIntro,collectionRuns,roundShots,menuShots,itemScrollShots,menuBase,itemMode,menuGuard,menuAuto,menuStone,menuStoneHead,castRuns,rejectedCast,denseRuns,stoneUpdates,stoneMagicFrames,stoneMagicAfter,deathFrames,postDeathFrames,magicFrames,magicAfter,frames,boots=Num("scene_audio_boots")}));Core.Stop();Core.Release();
 }
 }
}

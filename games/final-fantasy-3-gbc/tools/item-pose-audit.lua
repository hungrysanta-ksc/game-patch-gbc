-- Read-only physical publications: 33/B0BC's item pose must last 32 waits.
local ipRows={}
local function ipRead(a)return emu.read(a,emu.memType.gameboyDebug)end
local function ipHex(a,n)local b={} for i=0,n-1 do b[#b+1]=string.format('%02x',ipRead(a+i)) end return table.concat(b) end
-- 44 is physical GameboySpriteRam in the pinned core ABI. Unlike a CPU
-- FE00 read, it remains readable during the PPU's OAM access lock.
local function ipOam()local b={} for i=0,159 do b[#b+1]=string.format('%02x',emu.read(i,44)) end return table.concat(b) end
-- Observe real SCX writes. Only the moving monster region may scroll.
local waveStart,waveEnd,waveBad=0,0,0
emu.addMemoryCallback(function(_,v)
 local scroll=ipRead(sym.quake_scroll)
 if scroll==0 then return end
 local ly=ipRead(0xff44)
 if ly>=144 then return end
 if ly==11 and v==scroll then waveStart=waveStart+1
 elseif ly==105 and v==0 then waveEnd=waveEnd+1
 else waveBad=waveBad+1;if waveBad<=8 then emu.log("quake-late:"..ly..":"..v..":"..scroll..":"..ipRead(0xff41)) end end
end,emu.callbackType.write,0xff43,0xff43,emu.cpuType.gameboy)
local ipHands=nil
local ipHandsCount,ipHandsBad=0,0
local itemSplitCount,itemSplitBad,itemMovingWrites=0,0,0
local itemSplitBadRows={}
local itemSplitPending=false
emu.addMemoryCallback(function()itemSplitPending=true end,emu.callbackType.exec,itemRasterLcd,itemRasterLcd,emu.cpuType.gameboy)
emu.addMemoryCallback(function(_,v)
 if not itemSplitPending then return end
 itemSplitPending=false
 local ly=ipRead(0xff44)
 itemSplitCount=itemSplitCount+1
 if ly~=105 or (ipRead(0xff41)&3)~=0 or v~=ipRead(sym.item_video) then itemSplitBad=itemSplitBad+1;if #itemSplitBadRows<32 then itemSplitBadRows[#itemSplitBadRows+1]=string.format("item-split-bad:%d:%d:%d:%d",ly,ipRead(0xff41),v,ipRead(sym.item_video)) end end
end,emu.callbackType.write,0xff43,0xff43,emu.cpuType.gameboy)
emu.addMemoryCallback(function()
 if ipRead(sym.scene_phase)==3 and ipRead(sym.item_video_active)==1 and ipRead(sym.item_video+5)~=0 then itemMovingWrites=itemMovingWrites+1 end
end,emu.callbackType.write,0x8000,0x9fff,emu.cpuType.gameboy)
emu.addMemoryCallback(function(_,v)
 if v==7 and ipRead(sym.menu_enabled)==5 then ipHands=ipOam()
 elseif v==5 and ipHands then ipHandsCount=ipHandsCount+1;if ipHands~=ipOam() then ipHandsBad=ipHandsBad+1 end;ipHands=nil end
end,emu.callbackType.write,sym.menu_enabled,sym.menu_enabled,emu.cpuType.gameboy)
emu.addMemoryCallback(function(_,v)
 if v~=0 or ipRead(sym.party_pending)==0 or ipRead(sym.animation_video_owner)~=29 or ipRead(sym.animation_state+15)==0 then return end
 local a=ipRead(sym.animation_state+90)
 if a<4 and ipRead(sym.party_state+8+a)==8 and ipRead(sym.magic_tall)==0 and emu.read(2,44)~=67 then
  ipRows[#ipRows+1]='item-pose:'..ipRead(sym.status_tail+47+a)..':'..ipHex(sym.party_state,26)..':'..ipHex(0xfe20,96)..':'..ipHex(0x8390,256)
 end
end,emu.callbackType.write,sym.party_pending,sym.party_pending,emu.cpuType.gameboy)
emu.addEventCallback(function()
 if ipRead(sym.scene_cycles)>=3 and ipRead(sym.scene_phase)==1 then emu.log('quake-scroll:'..waveStart..':'..waveEnd..':'..waveBad);for _,line in ipairs(itemSplitBadRows) do emu.log(line) end;emu.log('item-scroll-bus:'..itemSplitCount..':'..itemSplitBad..':'..itemMovingWrites..'\nitem-hand-retained:'..ipHandsCount..':'..ipHandsBad..'\nitem-pose-count:'..#ipRows..'\n'..table.concat(ipRows,'\n')) end
end,emu.eventType.codeBreak)

-- Bounded read-only scheduling trace retained only for a failed split.
local splitRecent,splitFailure={},nil
local function splitTrace(kind,value)
 if ipRead(sym.item_video_active)~=1 then return end
 local ly=ipRead(0xff44);if ly<103 or ly>108 then return end
 local st=emu.getState();splitRecent[#splitRecent+1]=string.format('%s:%d:%d:%x:%d:%d:%d:%s',kind,value or 0,st.masterClock,st['cpu.pc'],ly,ipRead(0xff41),ipRead(0xffff),tostring(st['cpu.ime']))
 if #splitRecent>80 then table.remove(splitRecent,1) end
end
emu.addMemoryCallback(function(_,v)splitTrace('IE',v)end,emu.callbackType.write,0xffff,0xffff,emu.cpuType.gameboy)
emu.addMemoryCallback(function(_,v)splitTrace('STAT',v)end,emu.callbackType.write,0xff41,0xff41,emu.cpuType.gameboy)
for _,a in ipairs({0x48,0x50}) do emu.addMemoryCallback(function()splitTrace('IRQ',a)end,emu.callbackType.exec,a,a,emu.cpuType.gameboy) end
emu.addMemoryCallback(function(_,v)if v~=0 then splitTrace('FAULT',v);splitFailure=table.concat(splitRecent,'\n') end end,emu.callbackType.write,sym.item_video+8,sym.item_video+8,emu.cpuType.gameboy)
emu.addEventCallback(function()if splitFailure then emu.log('item-split-failure:\n'..splitFailure) end end,emu.eventType.codeBreak)

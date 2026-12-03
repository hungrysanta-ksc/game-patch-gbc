-- Read-only physical publications: 33/B0BC's item pose must last 32 waits.
local ipRows={}
local function ipRead(a)return emu.read(a,emu.memType.gameboyDebug)end
local function ipHex(a,n)local b={} for i=0,n-1 do b[#b+1]=string.format('%02x',ipRead(a+i)) end return table.concat(b) end
-- 44 is physical GameboySpriteRam in the pinned core ABI. Unlike a CPU
-- FE00 read, it remains readable during the PPU's OAM access lock.
local function ipOam()local b={} for i=0,159 do b[#b+1]=string.format('%02x',emu.read(i,44)) end return table.concat(b) end
local ipHands=nil
local ipHandsCount,ipHandsBad=0,0
emu.addMemoryCallback(function(_,v)
 if v==7 and ipRead(sym.menu_enabled)==5 then ipHands=ipOam()
 elseif v==5 and ipHands then ipHandsCount=ipHandsCount+1;if ipHands~=ipOam() then ipHandsBad=ipHandsBad+1 end;ipHands=nil end
end,emu.callbackType.write,sym.menu_enabled,sym.menu_enabled,emu.cpuType.gameboy)
emu.addMemoryCallback(function(_,v)
 if v~=0 or ipRead(sym.party_pending)==0 or ipRead(sym.animation_video_owner)~=29 or ipRead(sym.animation_state+15)==0 then return end
 local a=ipRead(sym.animation_state+90)
 if a<4 and ipRead(sym.party_state+8+a)==8 and ipRead(sym.magic_tall)==0 then
  ipRows[#ipRows+1]='item-pose:'..ipRead(sym.status_tail+47+a)..':'..ipHex(sym.party_state,26)..':'..ipHex(0xfe20,96)..':'..ipHex(0x8390,256)
 end
end,emu.callbackType.write,sym.party_pending,sym.party_pending,emu.cpuType.gameboy)
emu.addEventCallback(function()
 if ipRead(sym.scene_cycles)>=3 and ipRead(sym.scene_phase)==1 then emu.log('item-hand-retained:'..ipHandsCount..':'..ipHandsBad..'\nitem-pose-count:'..#ipRows..'\n'..table.concat(ipRows,'\n')) end
end,emu.eventType.codeBreak)

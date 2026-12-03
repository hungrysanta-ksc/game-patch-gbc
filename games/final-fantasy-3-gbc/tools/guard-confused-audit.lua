-- Observe physical DMA completion, without changing the running cartridge.
local gcRows={}
local gcOwner=0
local gcMem=emu.memType.gameboyDebug
local function gcRead(a)return emu.read(a,gcMem)end
local function gcHex(a,n,t)local b={} for i=0,n-1 do b[#b+1]=string.format('%02x',emu.read(a+i,t or gcMem)) end return table.concat(b) end
emu.addMemoryCallback(function(_,v)
 local a=gcRead(sym.animation_state+90)
 local wanted=v==21 or (v==18 and gcRead(sym.animation_state+100)~=0) or
  (v==20 and (gcAllHits or gcRead(sym.animation_state+100)~=0 or (a<4 and gcRead(sym.party_motion+5+a)%16>=8)))
 if gcOwner~=0 and gcOwner~=v then gcRows[#gcRows+1]='guard-call:E:0';gcOwner=0 end
 if wanted and gcOwner==0 then
  gcOwner=v
  gcRows[#gcRows+1]='guard-call:S:'..v..':'..gcHex(sym.party_state,26)..':'..gcHex(sym.party_motion,39)..':'..gcHex(sym.status_tail+47,4)..':'..gcHex(sym.animation_state,109)..':'..gcHex(sym.strike_weapons,2)..':'..gcHex(sym.animation_base,160)..':'..gcHex(sym.hit_cover,2)..':'..gcHex(sym.status_tail+39,4)..':'..gcHex(sym.battle_rng_cursor,4)
 end
end,emu.callbackType.write,sym.animation_video_owner,sym.animation_video_owner,emu.cpuType.gameboy)
emu.addMemoryCallback(function(_,v)
 if v==0 and gcRead(sym.party_pending)~=0 and gcOwner~=0 then
  -- 46 = GameboySpritePaletteRam in the pinned MesenCore ABI (also used by VerifyDungeon).
  gcRows[#gcRows+1]='guard-call:F:'..gcHex(sym.animation_source,160)..':'..gcHex(sym.party_state,26)..':'..gcHex(0xfe00,160)..':'..gcHex(0x8390,512)..':'..gcHex(sym.native_clock,2)..':'..gcHex(24,8,46)..':'..gcHex(sym.battle_rng_cursor,4)
 end
end,emu.callbackType.write,sym.party_pending,sym.party_pending,emu.cpuType.gameboy)
emu.addMemoryCallback(function(_,v)
 if gcOwner~=0 and (v==7 or v==8) then gcRows[#gcRows+1]='guard-call:Q:'..(v==8 and 255 or gcRead(sym.native_argument)+128) end
end,emu.callbackType.write,sym.native_request,sym.native_request,emu.cpuType.gameboy)
-- Re-emit retained observations at the final paused boundary. Later log
-- traffic can evict an earlier dump; this does not advance emulated time.
emu.addEventCallback(function()
 if gcRead(sym.scene_cycles)>=3 and gcRead(sym.scene_phase)==1 then emu.log('guard-call-count:'..#gcRows..'\n'..table.concat(gcRows,'\n')) end
end,emu.eventType.codeBreak)

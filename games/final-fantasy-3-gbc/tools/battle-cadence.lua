-- Append only for the sewer continuation. A debugger Frame() can span
-- more than one display interrupt. Index the real LCD publications.
do
 local frame,last,at,steps,pictures=0,'',0,{},{}
 local seed,dead
 local function sewer()
  return read(sym.scene_phase)==3 and read(sym.scene_formation)==145 and read(sym.scene_formation+1)==1
 end
 local function hex(a,n)
  local s=''
  for i=0,n-1 do s=s..string.format('%02x',read(a+i)) end
  return s
 end
 local function finish()
  if last~='' then steps[#steps+1]=at..','..(frame-at)..','..last end
 end
 emu.addEventCallback(function()
  frame=frame+1
  local s=''
  if sewer() then
   local a=sym.action_script
   if read(sym.action_enabled)==1 and read(a+1)==20 and read(sym.animation_state+3)==50 then
    seed=hex(a,19)
   end
   s=table.concat({read(sym.turn_phase),read(sym.menu_enabled),read(sym.command_serial),
    read(sym.action_enabled),read(sym.action_serial),read(a+23),read(a+24),
    read(sym.animation_video_owner),read(sym.animation_state+102)},',')
  end
  if s~=last then finish();at=frame;last=s end
 end,emu.eventType.endFrame)
 emu.addMemoryCallback(function(_,v)
  if v~=0 or read(sym.party_pending)==0 or not sewer() or read(sym.action_enabled)~=1 or
     read(sym.animation_video_owner)~=10 or read(sym.animation_state+102)~=10 then return end
  -- Actual BG tile bitplanes, excluding the unrelated terrain and UI.
  dead=hex(sym.animation_state+32,8)
  local base=0x1840+read(sym.resident_page)*1024
  local h=0
  for y=0,10 do for x=0,19 do
   local p=base+y*32+x
   local tile=emu.read(p,43)
   local attr=emu.read(p+0x2000,43)
   h=(h*33+attr)&0xffffffff
   for j=0,15 do h=(h*33+emu.read(0x2000+tile*16+j,43))&0xffffffff end
  end end
  local function word(p) return read(p)+256*read(p+1) end
  pictures[#pictures+1]=table.concat({frame,read(sym.death_video_picture),hex(0xd841,13),h,
   word(sym.death_preparations),word(sym.text_transfer_bytes),word(sym.cell_pool_written)},',')
 end,emu.callbackType.write,sym.party_pending,sym.party_pending,emu.cpuType.gameboy)
 emu.addEventCallback(function()
  if #pictures~=74 or sewer() then return end
  emu.log('pace-input:'..seed..','..dead)
  for i=1,#steps,20 do emu.log('pace-step:'..table.concat(steps,';',i,math.min(i+19,#steps))) end
  for i=1,#pictures,10 do emu.log('pace-page:'..table.concat(pictures,';',i,math.min(i+9,#pictures))) end
 end,emu.eventType.codeBreak)
end

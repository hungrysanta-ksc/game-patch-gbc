-- Insert inside battle-cadence.lua. Only the debugger keeps statistics.
 local totals,packet,lastReg={},nil,{}
 local function mark(k,now)
  if not packet then return end
  now=now or emu.getState().masterClock
  local r=packet.row
  r[packet.phase]=r[packet.phase]+now-packet.at
  packet.phase=k
  packet.at=now
 end
 local function startPacket(name,now)
  local row={}
  for i=1,17 do row[i]=0 end
  packet={name=name,row=row,at=now,phase=1}
 end
 local function tracePacket(k,v,old,now)
  if k==1 then
   packet=nil
   if v~=0 and read(sym.turn_phase)==2 and read(sym.action_enabled)==1 then
    local owner=read(sym.animation_video_owner)
    local name=owner==10 and read(sym.animation_state+102)==10 and 'wipe' or owner==29 and 'spell'
    if name then lastReg={} startPacket(name,now) end
   end
  elseif packet and k==4 and old~=v then
   mark(1,now)
   local name=packet.name
   local row=packet.row
   local p=sym.native_queue+64*old
   row[12]=read(p+2)
   for i=0,row[12]-1 do
    local a,x=read(p+18+i*2),read(p+19+i*2)
    if sym.audio_pad and a==sym.audio_pad-0xff00 then row[12]=row[12]-1 end
    if (a==0x14 or a==0x19 or a==0x1e or a==0x23) and x>=128 then row[13]=row[13]+1 end
    if (a==0x12 or a==0x17 or a==0x21) and x<8 then row[14]=row[14]+1 end
    if a==0x13 or a==0x18 or a==0x1d or a==0x1c then
     if lastReg[a]==x then row[15]=row[15]+1 end
     lastReg[a]=x
    end
   end
   local list=totals[name] or {}
   list[#list+1]=table.concat(row,',')
   totals[name]=list
   startPacket(name,now)
  end
 end
 local function hook(a,fn,kind)
  emu.addMemoryCallback(function()
   if packet then fn() end
  end,kind or emu.callbackType.exec,a,a,emu.cpuType.gameboy)
 end
 -- 1 dispatch, 2 effect control, 3 music control, 4 script, 5 envelope,
 -- 6 source flush, 7 scheduling, 8 GB flush, 9 metadata + publish.
 -- Bank 8 is mapped by the engine call. Restrict subcalls to this span.
 for _,site in ipairs({SITES}) do
  local a,k=site[1],site[2]
  hook(a,function()
   local phase=packet.phase
   if k==2 and phase==1 then mark(k)
   elseif k==3 and phase==2 then mark(k)
   elseif k==6 and phase==3 then mark(k)
   elseif (k==4 or k==5) and (phase==2 or phase==3) then
    packet.parent=phase
    packet.row[k+6]=packet.row[k+6]+1
    mark(k)
   elseif k==0 and (phase==4 or phase==5) then mark(packet.parent)
   elseif k==8 then mark(k)
   elseif k==16 and phase>=2 and phase<=6 then packet.row[16]=packet.row[16]+1 end
  end)
 end
 hook(sym.native_ticks,function() packet.row[17]=1 mark(7) end,emu.callbackType.write)
 hook(sym.native_events,function() mark(9) end,emu.callbackType.write)
 local function dumpBudget()
  for name,list in pairs(totals) do
   for i=1,#list,8 do emu.log('apu-cost:'..name..','..rate..';'..table.concat(list,';',i,math.min(i+7,#list))) end
  end
 end

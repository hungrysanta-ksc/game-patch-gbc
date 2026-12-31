using System.Runtime.InteropServices;
static class Core {
 const string D="MesenCore.dll";
 [DllImport(D)]public static extern void InitDll();
 [DllImport(D)]public static extern void InitializeEmu([MarshalAs(UnmanagedType.LPUTF8Str)]string home,IntPtr w,IntPtr v,[MarshalAs(UnmanagedType.I1)]bool software,[MarshalAs(UnmanagedType.I1)]bool noAudio,[MarshalAs(UnmanagedType.I1)]bool noVideo,[MarshalAs(UnmanagedType.I1)]bool noInput);
 [DllImport(D)][return:MarshalAs(UnmanagedType.I1)]public static extern bool LoadRom([MarshalAs(UnmanagedType.LPUTF8Str)]string path,IntPtr patch);
 [DllImport(D)]public static extern void InitializeDebugger();
 [DllImport(D)]public static extern void Pause();
 [DllImport(D)][return:MarshalAs(UnmanagedType.I1)]public static extern bool IsExecutionStopped();
 [DllImport(D)][return:MarshalAs(UnmanagedType.I1)]public static extern bool IsPaused();
 [DllImport(D)]public static extern void Step(byte cpu,int count,int kind);
 [DllImport(D)]public static extern Timing GetTimingInfo(byte cpu);
 [DllImport(D)]public static extern byte GetMemoryValue(int type,uint address);
 // Campaign runs must stop on any attempt to use a diagnostic write,
 // including writes hidden inside shared battle or field helpers.
 public static bool InputOnly {get;private set;}
 public static void RequireInputOnly()=>InputOnly=true;
 // One narrowly scoped test intervention. General writes stay locked.
 public static bool Rested {get;private set;}
 public static void BossRest(uint party,bool revive=false){
  if(!InputOnly||Rested||party<0xc000||party>0xde00)throw new System.InvalidOperationException("Invalid boss test rest");
  for(uint row=party;row<party+256;row+=64)
   if((GetMemoryValue(7,row+2)&(revive?64:192))!=0)throw new System.InvalidOperationException("Incapacitated member needs a field cure");
  Rested=true;
  for(uint row=party;row<party+256;row+=64){
   WriteMemory(7,row+2,(byte)(GetMemoryValue(7,row+2)&~(revive?0x96:0x16)));
   WriteMemory(7,row+12,GetMemoryValue(7,row+14));
   WriteMemory(7,row+13,GetMemoryValue(7,row+15));
   for(uint j=48;j<64;j+=2)WriteMemory(7,row+j,GetMemoryValue(7,row+j+1));
  }
 }
 [DllImport(D,EntryPoint="SetMemoryValue")]static extern void WriteMemory(int type,uint address,byte value);
 public static void SetMemoryValue(int type,uint address,byte value){
  if(InputOnly)throw new System.InvalidOperationException("Debugger writes are disabled for the campaign");
  WriteMemory(type,address,value);
 }
 [DllImport(D)]public static extern void GetMemoryValues(int type,uint start,uint end,[Out]byte[] data);
 [DllImport(D)]public static extern void Stop();
 [DllImport(D)]public static extern void Release();
 [DllImport(D)]public static extern void SetEmulationConfig(Speed config);
 [StructLayout(LayoutKind.Sequential)]public struct Speed{public uint speed,turbo,rewind,runahead;}
 [StructLayout(LayoutKind.Sequential)]public struct Timing{public double fps;public ulong clock;public uint rate,frame,lines;public int first;public uint cycles;}
}

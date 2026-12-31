using System;
using System.Windows.Automation;
using System.Threading;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
class Picker {
 delegate bool EnumWindowsCallback(IntPtr hwnd,IntPtr lParam);
 [DllImport("user32.dll")]static extern bool EnumWindows(EnumWindowsCallback cb,IntPtr lParam);
 [DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
 [DllImport("user32.dll")]static extern IntPtr GetWindow(IntPtr hwnd,uint cmd);
 [DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr hwnd);
 [DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr hwnd);
 [DllImport("user32.dll")]static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")]static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetClassName(IntPtr hwnd,StringBuilder text,int max);
 static bool Owned(IntPtr hwnd,int pid){
  for(int i=0;i<12&&hwnd!=IntPtr.Zero;i++,hwnd=GetWindow(hwnd,4)){
   GetWindowThreadProcessId(hwnd,out uint owner);if(owner==(uint)pid)return true;
  }
  return false;
 }
 static AutomationElement OwnedDialog(int pid,out IntPtr actual){
  IntPtr found=IntPtr.Zero;
  EnumWindows((hwnd,_)=>{
   if(!IsWindowVisible(hwnd)||!Owned(hwnd,pid))return true;
   var name=new StringBuilder(128);GetClassName(hwnd,name,name.Capacity);
   if(name.ToString()=="#32770"){found=hwnd;return false;}
   return true;
  },IntPtr.Zero);
  actual=found;return found==IntPtr.Zero?null:AutomationElement.FromHandle(found);
 }
 static void Key(IntPtr hwnd,int pid,string key){
  if(hwnd==IntPtr.Zero||!Owned(hwnd,pid)||!IsWindowVisible(hwnd))throw new Exception("Owned dialog inactive");
  SetForegroundWindow(hwnd);Thread.Sleep(180);
  var fg=GetForegroundWindow();if(fg!=hwnd&&GetAncestor(fg,2)!=hwnd)throw new Exception("Owned dialog foreground unavailable");
  System.Windows.Forms.SendKeys.SendWait(key);
 }
 static AutomationElement Find(AutomationElement root,Condition condition) {return root.FindFirst(TreeScope.Descendants,condition);}
 static void Invoke(AutomationElement element) {if(element==null)throw new Exception("Native picker control absent");((InvokePattern)element.GetCurrentPattern(InvokePattern.Pattern)).Invoke();}
 [STAThread] static int Main(string[] args) {
  if(args.Length<2)return 2;
  try {
   int pid=int.Parse(args[0]); string kind=args[1]; var end=DateTime.UtcNow.AddSeconds(kind=="diagnose"?3:20);
   AutomationElement dialog=null;IntPtr dialogHandle=IntPtr.Zero;
   while(DateTime.UtcNow<end){
    try{dialog=OwnedDialog(pid,out dialogHandle);}catch(ElementNotAvailableException){}
    if(dialog!=null)break;Thread.Sleep(200);
   }
   if(kind=="diagnose"){
    if(dialog==null){Console.WriteLine("startupDialog=absent");return 0;}
    var texts=dialog.FindAll(TreeScope.Descendants,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Text));
    foreach(AutomationElement e in texts){string t=e.Current.Name??"";if(t.StartsWith("NEXUS needs the Microsoft Edge WebView2 Runtime")){Console.WriteLine("startupDialog=runtimeOrProfile");return 0;}if(t.StartsWith("NEXUS could not load its bundled interface")){Console.WriteLine("startupDialog=localNavigation");return 0;}}
    Console.WriteLine("startupDialog=unknown");return 0;
   }
   if(dialog==null)throw new Exception("Owned native dialog absent");
   if(kind=="cancel")Key(dialogHandle,pid,"{ESC}");
   else if((kind=="file"||kind=="save")&&args.Length==3){
    if(kind=="file"&&!System.IO.File.Exists(args[2]))throw new Exception("Native synthetic fixture missing");
    if(kind=="save"&&System.IO.File.Exists(args[2]))throw new Exception("Native synthetic recovery destination exists");
    var edit=Find(dialog,new PropertyCondition(AutomationElement.AutomationIdProperty,"1148"));
    if(edit==null||!edit.TryGetCurrentPattern(ValuePattern.Pattern,out object val)){
     var parent=edit??Find(dialog,new PropertyCondition(AutomationElement.AutomationIdProperty,"FileNameControlHost"));
     edit=parent==null?null:Find(parent,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Edit));
     if(edit==null)edit=Find(dialog,new AndCondition(new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Edit),new OrCondition(new PropertyCondition(AutomationElement.NameProperty,"File name:"),new PropertyCondition(AutomationElement.NameProperty,"File name"))));
     if(edit==null||!edit.TryGetCurrentPattern(ValuePattern.Pattern,out val))throw new Exception("Native filename field absent");
    }
    var filename=(ValuePattern)val;edit.SetFocus();filename.SetValue(args[2]);if(!String.Equals(filename.Current.Value,args[2],StringComparison.OrdinalIgnoreCase))throw new Exception("Native filename value mismatch");
    // Commit edited filename before invoking the default native action.
    if(kind=="save")Key(dialogHandle,pid,"{TAB}");
    var open=Find(dialog,new PropertyCondition(AutomationElement.AutomationIdProperty,"1"));if(open==null)throw new Exception("Native picker control absent");open.SetFocus();Key(dialogHandle,pid,"{ENTER}");
   } else throw new Exception("Unknown test operation");
   var closed=DateTime.UtcNow.AddSeconds(10);while(dialogHandle!=IntPtr.Zero&&IsWindowVisible(dialogHandle)&&DateTime.UtcNow<closed)Thread.Sleep(150);
   if(dialogHandle!=IntPtr.Zero&&IsWindowVisible(dialogHandle))throw new Exception("Native dialog remained visible");
   Console.WriteLine("Native dialog action completed");return 0;
  }catch(Exception ex){Console.Error.WriteLine(ex.Message);return 1;}
 }
}

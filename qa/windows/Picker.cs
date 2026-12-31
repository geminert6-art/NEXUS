using System;
using System.Windows.Automation;
using System.Threading;
using System.Diagnostics;
class Picker {
 static AutomationElement Find(AutomationElement root,Condition condition) {return root.FindFirst(TreeScope.Descendants,condition);}
 static void Invoke(AutomationElement element) {if(element==null)throw new Exception("Native picker control absent");((InvokePattern)element.GetCurrentPattern(InvokePattern.Pattern)).Invoke();}
 [STAThread] static int Main(string[] args) {
  if(args.Length<2)return 2;
  try {
   int pid=int.Parse(args[0]); string kind=args[1]; var end=DateTime.UtcNow.AddSeconds(kind=="diagnose"?3:20);
   AutomationElement dialog=null;
   while(DateTime.UtcNow<end){
    var all=AutomationElement.RootElement.FindAll(TreeScope.Children,new PropertyCondition(AutomationElement.ProcessIdProperty,pid));
    foreach(AutomationElement e in all)if(e.Current.ClassName=="#32770"){dialog=e;break;}
    if(dialog!=null)break;Thread.Sleep(200);
   }
   if(kind=="diagnose"){
    if(dialog==null){Console.WriteLine("startupDialog=absent");return 0;}
    var texts=dialog.FindAll(TreeScope.Descendants,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Text));
    foreach(AutomationElement e in texts){string t=e.Current.Name??"";if(t.StartsWith("NEXUS needs the Microsoft Edge WebView2 Runtime")){Console.WriteLine("startupDialog=runtimeOrProfile");return 0;}if(t.StartsWith("NEXUS could not load its bundled interface")){Console.WriteLine("startupDialog=localNavigation");return 0;}}
    Console.WriteLine("startupDialog=unknown");return 0;
   }
   if(dialog==null)throw new Exception("Owned native dialog absent");
   if(kind=="cancel")Invoke(Find(dialog,new PropertyCondition(AutomationElement.AutomationIdProperty,"2")));
   else if(kind=="file"&&args.Length==3){
    var edit=Find(dialog,new PropertyCondition(AutomationElement.AutomationIdProperty,"1148"));
    if(edit==null||!edit.TryGetCurrentPattern(ValuePattern.Pattern,out object val)){
     edit=Find(dialog,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Edit));
     if(edit==null||!edit.TryGetCurrentPattern(ValuePattern.Pattern,out val))throw new Exception("Native filename field absent");
    }
    ((ValuePattern)val).SetValue(args[2]);Invoke(Find(dialog,new PropertyCondition(AutomationElement.AutomationIdProperty,"1")));
   } else throw new Exception("Unknown test operation");
   Console.WriteLine("Native dialog action completed");return 0;
  }catch(Exception ex){Console.Error.WriteLine(ex.Message);return 1;}
 }
}

using System;
using System.IO;
using System.Linq;
using System.Diagnostics;
using System.Threading;
using System.Windows.Automation;
using System.Text;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using System.Runtime.InteropServices;

// Genuine UI Automation of the exact installed executable. No debug endpoint.
class InstalledQualification {
 static Process app; static string binary,picker,work; static readonly List<string> checks=new List<string>();
 static string phase="startup";
 static readonly string exchangePass="Synthetic native exchange fixture 123";
 [DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr hwnd);
 [DllImport("user32.dll")]static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")]static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
 static void Require(bool ok,string reason){if(!ok)throw new InvalidOperationException(reason);}
 static void Mark(string name){checks.Add(name);Console.WriteLine(name+" PASS");}
 static AutomationElement Root(){app.Refresh();var hwnd=app.MainWindowHandle;return hwnd==IntPtr.Zero?null:AutomationElement.FromHandle(hwnd);}
 static AutomationElement Wait(Func<AutomationElement,bool> predicate,int seconds=20){
  var end=DateTime.UtcNow.AddSeconds(seconds);
  while(DateTime.UtcNow<end){
   Require(app!=null&&!app.HasExited,"Owned app exited");
   try{var r=Root();if(r!=null){foreach(AutomationElement e in r.FindAll(TreeScope.Descendants,Condition.TrueCondition))if(predicate(e))return e;}}catch(ElementNotAvailableException){}catch(System.Runtime.InteropServices.COMException){}
   Thread.Sleep(200);
  }
  throw new InvalidOperationException("Expected owned accessible control not found");
 }
 static bool Name(AutomationElement e,string name,bool contains=false){var s=e.Current.Name??"";return contains?s.IndexOf(name,StringComparison.OrdinalIgnoreCase)>=0:String.Equals(s,name,StringComparison.OrdinalIgnoreCase);}
 static void Button(string name,bool contains=false){
  var e=Wait(x=>x.Current.ControlType==ControlType.Button&&x.Current.IsEnabled&&!x.Current.IsOffscreen&&Name(x,name,contains));
  Require(e.TryGetCurrentPattern(InvokePattern.Pattern,out object pattern),"Button not invokable via accessibility");((InvokePattern)pattern).Invoke();
 }
 static void Fill(string name,string value){
  var e=Wait(x=>x.Current.ControlType==ControlType.Edit&&x.Current.IsEnabled&&Name(x,name));
  Require(e.TryGetCurrentPattern(ValuePattern.Pattern,out object pattern),"Accessible editor value pattern unavailable");((ValuePattern)pattern).SetValue(value);
 }
 static void Password(){
  var e=Wait(x=>x.Current.ControlType==ControlType.Edit&&x.Current.IsEnabled&&x.Current.IsPassword);
  app.Refresh();var main=app.MainWindowHandle;Require(main!=IntPtr.Zero,"Owned app window missing");
  SetForegroundWindow(main);e.SetFocus();Thread.Sleep(150);
  var fg=GetForegroundWindow();Require(fg==main||GetAncestor(fg,2)==main,"Owned password field not foreground");
  System.Windows.Forms.SendKeys.SendWait(exchangePass);
 }
 static void WaitUntil(Func<bool> check,int seconds=20){var end=DateTime.UtcNow.AddSeconds(seconds);while(DateTime.UtcNow<end){if(check())return;Thread.Sleep(200);}throw new InvalidOperationException("Expected synthetic file state not observed");}
 static void WaitRecovery(string path){
  var end=DateTime.UtcNow.AddSeconds(20);
  while(DateTime.UtcNow<end){
   if(File.Exists(path))return;
   try{var root=Root();if(root!=null)foreach(AutomationElement e in root.FindAll(TreeScope.Descendants,Condition.TrueCondition)){
    var t=e.Current.Name??"";
    if(t.Contains("Access to the path")||t.Contains("Cannot write")){phase="native-v2-recovery-write-error";throw new InvalidOperationException("Native save reported access failure");}
    if(t.Contains("Could not find a part of the path")){phase="native-v2-recovery-path-error";throw new InvalidOperationException("Native save reported path error");}
   }}catch(ElementNotAvailableException){}catch(System.Runtime.InteropServices.COMException){}
   Thread.Sleep(200);
  }
  string fallback="Native exchange fixture-recovery.nexus";
  Console.WriteLine("recoveryDiagnostic="+(File.Exists(path+".nexus")?"extra-extension":File.Exists(Path.Combine(work,fallback))?"default-in-work":File.Exists(Path.Combine(Environment.CurrentDirectory,fallback))?"default-in-checkout":"expected-file-absent"));
  throw new InvalidOperationException("Expected synthetic recovery file not observed");
 }
 static void VisibleText(string s){Wait(x=>!x.Current.IsOffscreen&&Name(x,s,true));}
 static void Start(){app=Process.Start(new ProcessStartInfo(binary){UseShellExecute=false});Wait(x=>x.Current.ControlType==ControlType.Button&&Name(x,"Create a star"),35);}
 static void Stop(bool graceful){
  if(app==null)return;
  try{if(!app.HasExited){bool requested=app.CloseMainWindow();if(!requested||!app.WaitForExit(15000)){app.Kill();app.WaitForExit(10000);if(graceful)throw new InvalidOperationException("Owned application did not close gracefully");}}}finally{app.Dispose();app=null;}
 }
 static string Quote(string s){return "\""+s.Replace("\"","\\\"")+"\"";}
 static bool ExactGrant(string expected){
  string file=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"NEXUSAtlas","grants.json");
  try{
   if(!File.Exists(file))return expected==null;
   var rows=new JavaScriptSerializer().Deserialize<Dictionary<string,Dictionary<string,string>>>(File.ReadAllText(file));
   if(expected==null)return rows.Count==0;
   return rows.Count==1&&rows.Values.Any(v=>v.ContainsKey("kind")&&v["kind"]=="file"&&v.ContainsKey("path")&&String.Equals(v["path"],expected,StringComparison.OrdinalIgnoreCase));
  }catch(IOException){return false;}
 }
 static void WaitGrant(string expected){var end=DateTime.UtcNow.AddSeconds(15);while(DateTime.UtcNow<end){if(ExactGrant(expected))return;Thread.Sleep(200);}throw new InvalidOperationException("Expected exact native grant state absent");}
 static void Picker(string mode,string path=null){
  var proc=Process.Start(new ProcessStartInfo(picker,app.Id+" "+mode+(path==null?"":" "+Quote(path))){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true});
  try{
   var stdout=proc.StandardOutput.ReadToEndAsync();var stderr=proc.StandardError.ReadToEndAsync();
   Require(proc.WaitForExit(35000),"Actual native dialog action timed out");
   if(proc.ExitCode!=0){string reason=stderr.Result;Console.WriteLine("pickerDiagnostic="+(reason.Contains("Owned native dialog absent")?"owned-dialog-absent":reason.Contains("Native picker control absent")?"control-absent":reason.Contains("Native filename field absent")?"filename-absent":reason.Contains("Native filename value mismatch")?"filename-mismatch":reason.Contains("Native dialog remained visible")?"dialog-remained-visible":reason.Contains("foreground unavailable")?"dialog-not-foreground":"unknown"));}
   Require(proc.ExitCode==0,"Actual native dialog action failed");
  }finally{proc.Dispose();}
 }
 static int Main(string[] args){
  if(args.Length!=3)return 2;binary=args[0];picker=args[1];work=args[2];string fixture=Path.Combine(work,"Nexus UIA beacon.md"),original="## Native UIA preview beacon\nSynthetic exact fixture.\n";File.WriteAllText(fixture,original,new UTF8Encoding(false));
  try {
   Start();Mark("installed-accessible-startup");
   phase="note-create";Button("Create a star");Button("A Markdown page for your thoughts",true);Fill("Title","Native installed persistence");Fill("Markdown","Synthetic installed note body.");Button("Done");VisibleText("Native installed persistence");VisibleText("Synthetic installed note body.");Mark("installed-note-edit");
   phase="picker-cancel-close-note";Button("close");phase="picker-cancel-create-menu";Button("Create a star");phase="picker-cancel-link-file";Button("Link file",true);phase="picker-cancel-owned-dialog";Picker("cancel");phase="picker-cancel-return";VisibleText("Link file");WaitGrant(null);Mark("installed-native-cancel");
   phase="picker-select-link";Button("Link file",true);phase="picker-select-dialog";Picker("file",fixture);phase="picker-select-grant";WaitGrant(fixture);phase="picker-select-title";VisibleText("Nexus UIA beacon.md");phase="picker-select-preview";VisibleText("Native UIA preview beacon");Mark("installed-native-select-preview");
   phase="revoke-button";Button("Disconnect");phase="revoke-confirm";Button("Disconnect");phase="revoke-result";VisibleText("Local sources");WaitGrant(null);Require(File.ReadAllText(fixture)==original,"Original fixture changed");Mark("installed-native-revocation");
   phase="restart";Stop(true);Start();Button("Universal search");Fill("Search","Native installed persistence");Button("Native installed persistence",true);VisibleText("Synthetic installed note body.");Mark("installed-graceful-restart-persistence");
   // Verify the application's actual suggested recovery filename in the same
   // owned fixture folder (modern Save dialog may preserve its suggested name).
   string baseFile=Path.Combine(work,"Nexus QA base.nexus"),remoteFile=Path.Combine(work,"Nexus QA remote.nexus"),recovery=Path.Combine(work,"Native exchange fixture-recovery.nexus");
   Require(File.Exists(baseFile)&&File.Exists(remoteFile)&&!File.Exists(recovery),"Synthetic exchange fixtures absent or recovery exists");
   byte[] baseBytes=File.ReadAllBytes(baseFile),remoteBytes=File.ReadAllBytes(remoteFile);
   phase="native-v1-import-close";Button("close");phase="native-v1-import-sync";Button("Sync and backups");phase="native-v1-import-menu";Button("Import or merge",true);phase="native-v1-import-picker";Picker("file",baseFile);phase="native-v1-import-password";Password();phase="native-v1-import-unlock";Button("Unlock and review");phase="native-v1-import-review";Button("Import workspace");
   // The workspace label is intentionally hidden at narrower widths. Verify
   // actual imported note content through universal search, not a header label.
   phase="native-v1-import-applied";Button("Universal search");Fill("Search","Native branch fixture");Button("Native branch fixture",true);VisibleText("Synthetic base revision");Mark("installed-v1-import");
   phase="native-v2-divergent-edit";Button("Edit");Fill("Markdown","Native local divergent content");Button("Done");VisibleText("Native local divergent content");Button("close");
   phase="native-v2-upgrade";Button("Sync and backups");Button("Sync with file",true);Picker("file",remoteFile);Password();Button("Review sync");Button("Apply and upgrade file");WaitUntil(()=>File.ReadAllText(remoteFile).StartsWith("{\"format\":\"NEXUS/2\","));File.Copy(remoteFile,Path.Combine(work,"remote-result.nexus"));Mark("installed-v2-upgrade");
   phase="native-v2-recovery-open-sync";Button("Sync and backups");phase="native-v2-recovery-button";Button("Save recovery copy",true);phase="native-v2-recovery-dialog";Picker("save",recovery);phase="native-v2-recovery-file";WaitRecovery(recovery);phase="native-v2-recovery-bytes";Require(File.ReadAllBytes(recovery).SequenceEqual(remoteBytes),"Recovery bytes do not match original shared file");Require(File.ReadAllBytes(baseFile).SequenceEqual(baseBytes),"Read-only base fixture changed");Mark("installed-v2-recovery");
   phase="native-v2-reopen";byte[] upgraded=File.ReadAllBytes(remoteFile);Button("Sync with file",true);Picker("file",remoteFile);Password();Button("Review sync");VisibleText("Apply and update file");Button("cancel");Require(File.ReadAllBytes(remoteFile).SequenceEqual(upgraded),"V2 changed during canceled review");File.Copy(remoteFile,Path.Combine(work,"remote-result.nexus"),true);Mark("installed-v2-reopen");
   Stop(true);phase="complete";return 0;
  }catch(Exception ex){Console.WriteLine("installedUIFailure="+phase+":"+ex.GetType().Name);return 1;}
  finally{try{Stop(false);}catch{};File.WriteAllText(Path.Combine(work,"installed-ui-summary.json"),"{\"passed\":"+(phase=="complete"?"true":"false")+",\"phase\":\""+phase+"\",\"checks\":["+String.Join(",",checks.Select(n=>"\""+n+"\""))+"]}");}
 }
}

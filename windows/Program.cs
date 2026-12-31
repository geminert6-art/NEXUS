using System;
using System.IO;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.Diagnostics;
using System.Drawing;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Nexus {
 sealed class Host:Form {
  const string Home="https://nexus.invalid/index.html";
  readonly WebView2 view=new WebView2();
  readonly string data=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"NEXUSAtlas");
  readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=36*1024*1024};
  Catalog cat;
  readonly CreativePick creative=new CreativePick();
  readonly object gate=new object();
  volatile bool closing;
  bool pickerActive;
  public Host(){
   Text="NEXUS";Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
   Size=new Size(1360,880);MinimumSize=new Size(680,500);StartPosition=FormStartPosition.CenterScreen;
   BackColor=Color.FromArgb(7,8,10);
   view.Dock=DockStyle.Fill;view.DefaultBackgroundColor=BackColor;Controls.Add(view);
   Shown+=Start;
   FormClosing+=(s,e)=>closing=true;
   FormClosed+=(s,e)=>{lock(gate){if(cat!=null)cat.Dispose();creative.Dispose();}};
   Activated+=(s,e)=>{if(!closing&&view.CoreWebView2!=null)Send(new { @event="resume" });};
  }
  async void Start(object sender,EventArgs e){
   try{
    if(!File.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"app","index.html")))throw new IOException("Missing bundled application files.");
    cat=new Catalog(data,id=>{try{if(!closing&&IsHandleCreated&&!IsDisposed)BeginInvoke((Action)(()=>Send(new{@event="change",root=id})));}catch(InvalidOperationException){} });
    var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(data,"Profile"));
    await view.EnsureCoreWebView2Async(env);var c=view.CoreWebView2;
    c.SetVirtualHostNameToFolderMapping("nexus.invalid",Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"app"),CoreWebView2HostResourceAccessKind.DenyCors);
    c.Settings.AreDefaultContextMenusEnabled=false;c.Settings.AreDevToolsEnabled=false;c.Settings.IsZoomControlEnabled=false;c.Settings.IsStatusBarEnabled=false;
    c.NavigationStarting+=(s,a)=>{if(a.Uri!=Home)a.Cancel=true;};
    c.NewWindowRequested+=(s,a)=>a.Handled=true;
    c.PermissionRequested+=(s,a)=>a.State=CoreWebView2PermissionState.Deny;
    c.NavigationCompleted+=(s,a)=>{if(!closing&&!a.IsSuccess)MessageBox.Show("NEXUS could not load its bundled interface. Restart the application. ("+a.WebErrorStatus+")","NEXUS");};
    c.WebMessageReceived+=Receive;c.Navigate(Home);
   }catch(Exception ex){MessageBox.Show("NEXUS needs the Microsoft Edge WebView2 Runtime and a writable local profile.\n\n"+ex.Message,"NEXUS");Close();}
  }
  void Send(object result){if(!closing&&!IsDisposed&&view.CoreWebView2!=null&&view.CoreWebView2.Source==Home)view.CoreWebView2.PostWebMessageAsJson(json.Serialize(result));}
  string Pick(string op,string name){
   if(op=="pickFolder"){
    using(var d=new FolderBrowserDialog{Description="Select a folder to map",ShowNewFolderButton=false})return d.ShowDialog(this)==DialogResult.OK?d.SelectedPath:null;
   }
   using(FileDialog d=op=="save"?(FileDialog)new SaveFileDialog():new OpenFileDialog()){
    d.RestoreDirectory=true;
    d.Filter=op=="pickApp"?"Applications|*.exe":op=="pickFile"?"Files|*.*":op=="pickCreative"?"Creative project|*.g6project":op=="save"&&name.EndsWith(".md")?"Markdown|*.md":"NEXUS workspace|*.nexus";
    if(op=="save")d.FileName=Path.GetFileName(name);
    return d.ShowDialog(this)==DialogResult.OK?d.FileName:null;
   }
  }
  async void Receive(object sender,CoreWebView2WebMessageReceivedEventArgs e){
   if(closing||e.Source!=Home)return;string id="";
   try{
    var r=json.Deserialize<Dictionary<string,object>>(e.TryGetWebMessageAsString());
    Func<string,string> get=k=>r.ContainsKey(k)?Convert.ToString(r[k]):"";
    id=get("id");string op=get("op"),token=get("token"),path=null;
    if(op=="pickCreative"||op=="pickApp"||op=="pickFolder"||op=="pickFile"||op=="load"||op=="save"||op=="openExchange"){
     if(pickerActive)throw new IOException("Close the current picker first.");
     pickerActive=true;
     try{
      // WebView2 callbacks must return before opening modal UI on the STA.
      // Yield to the Windows Forms message pump rather than nest a modal loop
      // inside WebMessageReceived (Microsoft WebView2 threading model).
      await Task.Yield();
      if(closing||view.CoreWebView2==null||view.CoreWebView2.Source!=Home)return;
      path=Pick(op,get("name"));
     }finally{pickerActive=false;}
     if(closing)return;
     if(path==null){Send(new{id,ok=true,data=(object)null});return;}
    }
    object value=await Task.Run<object>(()=>{
     lock(gate){
      if(closing)throw new IOException("NEXUS is closing.");
      switch(op){
       case "pickCreative":return creative.Begin(path);
       case "creativeRange":return creative.Range(token,Int64.Parse(get("offset")),Int32.Parse(get("count")));
       case "creativeClose":creative.End(token);return true;
       case "creativeHandOff":creative.Show(token);return true;
       case "pickApp":return cat.Bind(path,"app");
       case "pickFolder":return cat.Bind(path,"folder");
       case "pickFile":return cat.Bind(path,"file");
       case "scan":return cat.Scan(token,get("excerpts")=="True");
       case "preview":return cat.Preview(token);
       case "forget":cat.Forget(token);return true;
       case "open":case "launch":
        string p=cat.Resolve(token,op=="launch",true);
        Process.Start(new ProcessStartInfo(p){UseShellExecute=true});return true;
       case "save":Catalog.Atomic(path,get("text"));return true;
       case "load":return Catalog.Load(path);
       case "openExchange":return cat.OpenExchange(path);
       case "commitExchange":cat.Commit(token,get("text"));return true;
       case "endExchange":cat.End(token);return true;
       default:throw new IOException("Unknown action.");
      }
     }
    });
    Send(new{id,ok=true,data=value});
   }catch(Exception ex){Send(new{id,ok=false,error=ex.Message});}
  }
  [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool SetProcessDpiAwarenessContext(IntPtr context);
  [STAThread]static void Main(){
   try{SetProcessDpiAwarenessContext(new IntPtr(-4));}catch(EntryPointNotFoundException){}
   using(var mutex=new System.Threading.Mutex(true,@"Local\NEXUSAtlas",out bool first)){
    if(!first){MessageBox.Show("NEXUS is already open.","NEXUS");return;}
    Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);Application.Run(new Host());
   }
  }
 }
}

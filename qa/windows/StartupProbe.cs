// Diagnostic-only entry point compiled with the exact production Host source.
// It is never placed in the installer or standard application payload.
using System;
using System.Linq;
using System.Windows.Forms;
using System.Diagnostics;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
namespace Nexus {
 static class StartupProbe {
  [STAThread] public static int Main() {
   Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
   Host host=new Host();var view=host.Controls.OfType<WebView2>().Single();
   bool ready=false,busy=false,nav=false;string phase="shown";int result=1;
   var watch=Stopwatch.StartNew();var timer=new Timer{Interval=250};
   view.CoreWebView2InitializationCompleted+=(s,e)=>{
    Console.WriteLine("initialization="+(e.IsSuccess?"success":"failure"));
    if(!e.IsSuccess){phase="initialization-error";Console.WriteLine("hresult="+(e.InitializationException?.HResult??0).ToString("X8"));return;}
    phase="navigation";var c=view.CoreWebView2;
    c.NavigationCompleted+=(a,b)=>{if(c.Source=="https://nexus.invalid/index.html"){nav=b.IsSuccess;Console.WriteLine("navigation="+(nav?"success":b.WebErrorStatus.ToString()));}};
    c.ProcessFailed+=(a,b)=>Console.WriteLine("processFailure="+b.ProcessFailedKind);
   };
   timer.Tick+=async(s,e)=>{
    if(watch.ElapsedMilliseconds>35000){timer.Stop();Console.WriteLine("startupProbe="+phase);Environment.Exit(1);return;}
    if(busy||!nav||view.CoreWebView2==null)return;
    busy=true;phase="await-dom";
    try{
     var x=await view.CoreWebView2.ExecuteScriptAsync("!!(document.body?.classList.contains('ready') && window.chrome?.webview && isSecureContext && window.NexusState?.nodes?.size>=24 && NexusState.scene.hit.some(h=>NexusState.scene.byId.get(h.id)?.n.title==='Atlas'))");
     if(x=="true"){ready=true;result=0;phase="rendered-dom-ready";timer.Stop();Console.WriteLine("startupProbe="+phase);host.Close();}
    }catch(Exception ex){Console.WriteLine("scriptHRESULT="+ex.HResult.ToString("X8"));}
    finally{busy=false;}
   };
   host.Shown+=(s,e)=>{phase="webview-initialization";timer.Start();};
   Application.Run(host);timer.Dispose();return ready?result:1;
  }
 }
}

using System;
using Microsoft.Web.WebView2.Core;
class RuntimeProbe {
 [STAThread] static int Main(){try{string version=CoreWebView2Environment.GetAvailableBrowserVersionString();if(String.IsNullOrEmpty(version))return 2;Console.WriteLine("WebView2 runtime: "+version);return 0;}catch(Exception e){Console.WriteLine("WebView2 runtime check failed: 0x"+e.HResult.ToString("X8"));return 2;}}
}

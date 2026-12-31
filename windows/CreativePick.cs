using System;
using System.IO;
using System.Diagnostics;

namespace Nexus {
 // One ephemeral read handle. No persistent path grants or access outside
 // the user's actual selection. This is not the normal file-indexing API.
 sealed class CreativePick:IDisposable {
  FileStream stream; string path,token;
  const long Limit=1L<<30;
  public object Begin(string selected){
   Dispose();
   if(!String.Equals(Path.GetExtension(selected),".g6project",StringComparison.OrdinalIgnoreCase))
    throw new IOException("Choose a .g6project file.");
   var f=new FileStream(selected,FileMode.Open,FileAccess.Read,FileShare.Read);
   try{
    if(f.Length<22||f.Length>Limit)throw new IOException("Choose a seekable project no larger than 1 GiB.");
    stream=f;path=selected;token=Guid.NewGuid().ToString("N");
    return new {token=token,size=f.Length};
   }catch{f.Dispose();throw;}
  }
  void Require(string t){if(stream==null||t!=token)throw new IOException("Select the project again.");}
  public string Range(string t,long offset,int count){
   Require(t);
   if(offset<0||count<0||count>1<<20||offset>stream.Length-count)throw new IOException("Invalid project metadata read.");
   var b=new byte[count];stream.Seek(offset,SeekOrigin.Begin);int p=0;
   while(p<count){int n=stream.Read(b,p,count-p);if(n==0)throw new IOException("Project file changed or is unavailable.");p+=n;}
   return Convert.ToBase64String(b);
  }
  public void Show(string t){
   Require(t);
   // Reveal the selected artifact in Explorer; don't execute that association.
   Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),"explorer.exe"),"/select,\""+path+"\""){UseShellExecute=false});
  }
  public void End(string t){if(t==token)Dispose();}
  public void Dispose(){if(stream!=null)stream.Dispose();stream=null;path=null;token=null;}
 }
}

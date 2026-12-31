using System;
using System.IO;
using System.Web.Script.Serialization;
using System.Threading;
using Nexus;
public class TestCatalog {
 static void Check(bool a,string reason){if(!a)throw new Exception(reason);}
 static void Denied(Action work){try{work();}catch(IOException){return;}throw new Exception("Access should have been rejected");}
 public static void Main(){
  string root=Path.Combine(Path.GetTempPath(),"atlas-"+Guid.NewGuid().ToString("N"));
  string dir=Path.Combine(root,"fixture"),profile=Path.Combine(root,"profile");
  Directory.CreateDirectory(Path.Combine(dir,"nested"));
  File.WriteAllText(Path.Combine(dir,"nested","North.md"),"Near the ocean.");
  File.WriteAllText(Path.Combine(dir,".private"),"excluded");
  File.WriteAllText(Path.Combine(dir,"fixture.exe"),"synthetic, never executed");
  var json=new JavaScriptSerializer();var evt=new ManualResetEvent(false);
  try{
   string id;
   using(var c=new Catalog(profile,x=>evt.Set())){
    id=c.Bind(dir,"folder")["id"];
    string first=json.Serialize(c.Scan(id,false));
    Check(!first.Contains("Near the ocean")&&!first.Contains(".private"),"privacy defaults");
    string indexed=json.Serialize(c.Scan(id,true));
    Check(indexed.Contains("Near the ocean"),"opt-in excerpt");
    var entries=(System.Collections.Generic.Dictionary<string,object>)json.DeserializeObject(indexed);
    foreach(System.Collections.Generic.Dictionary<string,object> item in (object[])entries["entries"]){
     string key=(string)item["id"];
     if((string)item["title"]=="North.md")Check(System.Text.Encoding.UTF8.GetString(Convert.FromBase64String(c.Preview(key)))=="Near the ocean.","preview");
     if((string)item["title"]=="fixture.exe")Denied(()=>c.Resolve(key,false,true));
    }
    Denied(()=>c.Preview(id+":unlisted"));
    File.WriteAllText(Path.Combine(dir,"Fresh.txt"),"Update");Check(evt.WaitOne(6000),"watcher");
    string path=Path.Combine(root,"sample.nexus"),s="{\"format\":\"NEXUS/1\",\"data\":\"sample\"}";
    File.WriteAllText(path,s);
    var o=json.Deserialize<System.Collections.Generic.Dictionary<string,string>>(json.Serialize(c.OpenExchange(path)));
    File.WriteAllText(path,s+" ");
    Denied(()=>c.Commit(o["token"],s));Check(File.ReadAllText(path)==s+" ","stale overwrite");
    o=json.Deserialize<System.Collections.Generic.Dictionary<string,string>>(json.Serialize(c.OpenExchange(path)));
    string v2="{\"format\":\"NEXUS/2\",\"data\":\"advanced\"}";
    c.Commit(o["token"],v2);Denied(()=>c.Commit(o["token"],v2));Check(File.ReadAllText(path)==v2,"explicit V1 to V2 exchange");
    o=json.Deserialize<System.Collections.Generic.Dictionary<string,string>>(json.Serialize(c.OpenExchange(path)));
    Check(o["text"]==v2,"V2 reopen");Denied(()=>c.Commit(o["token"],s));Check(File.ReadAllText(path)==v2,"V2 downgrade refused");
    o=json.Deserialize<System.Collections.Generic.Dictionary<string,string>>(json.Serialize(c.OpenExchange(path)));
    Denied(()=>c.Commit(o["token"],"{\"format\":\"NEXUS/3\",\"data\":\"unknown\"}"));Check(File.ReadAllText(path)==v2,"unknown version refused");
    string bounded=Path.Combine(root,"bounded.bin");using(var large=File.Create(bounded)){large.SetLength(8L*1024*1024+1);}Denied(()=>Catalog.Read(bounded,8));
    using(var small=File.Create(bounded)){small.SetLength(8L*1024*1024);}Check(Catalog.Read(bounded,8).Length==8*1024*1024,"exact read bound");
   }
   using(var c=new Catalog(profile,x=>{})){
    Check(json.Serialize(c.Scan(id,false)).Contains("Fresh.txt"),"grant persistence");
    c.Forget(id);Denied(()=>c.Scan(id,false));
   }
   Console.WriteLine("PASS grant, privacy defaults, opt-in excerpt, preview, app gating, watcher, stale file rejection, one-use write, persistence and revocation");
  }finally{Directory.Delete(root,true);}
 }
}

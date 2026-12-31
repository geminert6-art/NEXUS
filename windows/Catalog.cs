using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using System.Security.Cryptography;

namespace Nexus {
 // Native paths never come from the renderer. Only explicit picker decisions create grants.
 public sealed class Grant { public string path {get;set;} public string kind {get;set;} }
 public sealed class Catalog : IDisposable {
  Dictionary<string,Grant> grants=new Dictionary<string,Grant>();
  readonly Dictionary<string,string> paths=new Dictionary<string,string>();
  readonly Dictionary<string,FileSystemWatcher> watchers=new Dictionary<string,FileSystemWatcher>();
  readonly string index;
  readonly Action<string> changed;
  string exchange,stamp,nonce;
  readonly JavaScriptSerializer json=new JavaScriptSerializer();
  static string Id(){return "g"+Guid.NewGuid().ToString("N");}
  static string Hash(string s){using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(s))).Replace("-","");}
  public Catalog(string folder,Action<string> change){
   Directory.CreateDirectory(folder);index=Path.Combine(folder,"grants.json");changed=change;
   if(File.Exists(index))grants=json.Deserialize<Dictionary<string,Grant>>(File.ReadAllText(index));
  }
  public static void Atomic(string path,string text){
   string tmp=path+"."+Id()+".tmp";
   try{File.WriteAllText(tmp,text,new UTF8Encoding(false));if(File.Exists(path))File.Replace(tmp,path,null);else File.Move(tmp,path);}
   finally{if(File.Exists(tmp))File.Delete(tmp);}
  }
  static bool IsLink(string p){return (File.GetAttributes(p)&FileAttributes.ReparsePoint)!=0;}
  void Save(){Atomic(index,json.Serialize(grants));}
  public Dictionary<string,string> Bind(string path,string kind){
   path=Path.GetFullPath(path);
   if(IsLink(path))throw new IOException("Choose the original location instead of a link.");
   if(kind=="app"&&!path.EndsWith(".exe",StringComparison.OrdinalIgnoreCase))throw new IOException("Choose an executable.");
   string id=Id();grants[id]=new Grant{path=path,kind=kind};Save();
   string title=Path.GetFileName(path);if(title=="")title=path;
   return new Dictionary<string,string>{{"id",id},{"kind",kind},{"title",title}};
  }
  public void Forget(string id){
   grants.Remove(id);Save();
   if(watchers.ContainsKey(id)){watchers[id].Dispose();watchers.Remove(id);}
   Clear(id);
  }
  void Clear(string id){foreach(var k in paths.Keys.Where(k=>k.StartsWith(id+":",StringComparison.Ordinal)).ToArray())paths.Remove(k);}
  void Watch(string id,Grant g){
   if(watchers.ContainsKey(id))return;
   try{
    var w=new FileSystemWatcher(g.kind=="folder"?g.path:Path.GetDirectoryName(g.path));
    w.IncludeSubdirectories=g.kind=="folder";if(g.kind=="file")w.Filter=Path.GetFileName(g.path);
    w.Created+=(s,e)=>changed(id);w.Renamed+=(s,e)=>changed(id);w.Deleted+=(s,e)=>changed(id);w.Changed+=(s,e)=>changed(id);w.Error+=(s,e)=>changed(id);
    w.EnableRaisingEvents=true;watchers[id]=w;
   }catch(IOException){}catch(UnauthorizedAccessException){}
  }
  Grant Get(string id){if(!grants.ContainsKey(id))throw new IOException("Reconnect the source.");return grants[id];}
  public object Scan(string id,bool excerpts){
   Grant g=Get(id);if(g.kind=="app"||IsLink(g.path))throw new IOException("Source unavailable.");
   Watch(id,g);
   var rows=new List<object>();var next=new Dictionary<string,string>();var q=new Queue<Tuple<string,string,string>>();
   q.Enqueue(Tuple.Create(g.path,id,""));int skipped=0,budget=1000;bool partial=false;
   while(q.Count>0){
    var cur=q.Dequeue();
    try{
     var items=g.kind=="file"?new[]{g.path}:Directory.EnumerateFileSystemEntries(cur.Item1);
     foreach(string p in items){
      if(rows.Count>=6000){q.Clear();partial=true;break;}
      try{
       string name=Path.GetFileName(p);var a=File.GetAttributes(p);
       if(name.StartsWith(".")||name=="node_modules"||(a&(FileAttributes.Hidden|FileAttributes.System|FileAttributes.ReparsePoint))!=0){skipped++;continue;}
       bool dir=(a&FileAttributes.Directory)!=0;
       string path=cur.Item3+name,key=id+":"+Hash(path.ToUpperInvariant()).Substring(0,32),snippet="";
       if(dir)q.Enqueue(Tuple.Create(p,key,path+"/"));
       else if(excerpts&&budget>0&&System.Text.RegularExpressions.Regex.IsMatch(name,@"\.(md|txt|json|csv|ts|js|py|cs|rs|java|kt|css|yaml|yml)$",System.Text.RegularExpressions.RegexOptions.IgnoreCase)){
        budget--;
        try{using(var stream=new StreamReader(p)){char[] b=new char[480];snippet=new string(b,0,stream.Read(b,0,480));if(snippet.Contains("\0"))snippet="";}}catch(IOException){}
       }
       long size=dir?0:new FileInfo(p).Length;
       long mtime=new DateTimeOffset(File.GetLastWriteTimeUtc(p)).ToUnixTimeMilliseconds();
       rows.Add(new{id=key,parent=cur.Item2,title=name,path,type=dir?"folder":"file",size,mtime,snippet});next[key]=p;
      }catch(IOException){skipped++;}catch(UnauthorizedAccessException){skipped++;}
     }
    }catch(Exception){if(cur.Item2==id)throw;skipped++;}
   }
   Clear(id);foreach(var kv in next)paths[kv.Key]=kv.Value;
   return new {entries=rows,partial,skipped};
  }
  public string Resolve(string token,bool app,bool launch=false){
   string id=token.Split(':')[0];Grant g=Get(id);
   if((g.kind=="app")!=app)throw new IOException("Select an application explicitly.");
   string p=g.path;
   if(token!=id&&!paths.TryGetValue(token,out p))throw new IOException("Refresh this folder.");
   string check=p;
   while(true){
    if(IsLink(check))throw new IOException("Links cannot be opened.");
    if(String.Equals(check,g.path,StringComparison.OrdinalIgnoreCase))break;
    check=Path.GetDirectoryName(check);
    if(String.IsNullOrEmpty(check))throw new IOException("Source changed.");
   }
   if(launch&&!app&&File.Exists(p)&&!System.Text.RegularExpressions.Regex.IsMatch(Path.GetExtension(p),@"^\.(txt|md|csv|pdf|png|jpe?g|webp|gif|bmp|tiff?|mp3|wav|flac|mp4|mkv|mov|ogg|docx|xlsx|pptx|odt|rtf|json|log)$",System.Text.RegularExpressions.RegexOptions.IgnoreCase))
    throw new IOException("This file type is restricted. Open its folder instead.");
   return p;
  }
  public static byte[] Read(string path,int mb){
   using(var stream=File.OpenRead(path)){
    long length=stream.Length;
    if(length>mb*1024L*1024L)throw new IOException("File exceeds the "+mb+" MB limit.");
    using(var br=new BinaryReader(stream)){
     byte[] bytes=br.ReadBytes((int)length);
     if(bytes.LongLength!=length||stream.Length!=length)throw new IOException("File size changed during read. Reopen it.");
     return bytes;
    }
   }
  }
  public string Preview(string token){return Convert.ToBase64String(Read(Resolve(token,false),8));}
  public static string Load(string p){return Encoding.UTF8.GetString(Read(p,24));}
  static int ExchangeVersion(string s){
   if(s==null||Encoding.UTF8.GetByteCount(s)>24*1024*1024)return 0;
   if(s.StartsWith("{\"format\":\"NEXUS/1\",",StringComparison.Ordinal))return 1;
   if(s.StartsWith("{\"format\":\"NEXUS/2\",",StringComparison.Ordinal))return 2;
   return 0;
  }
  public object OpenExchange(string p){
   string s=Load(p);
   if(ExchangeVersion(s)==0)throw new IOException("Select a NEXUS workspace.");
   exchange=p;stamp=Hash(s);nonce=Id();
   return new{token=nonce,text=s,title=Path.GetFileName(p)};
  }
  public void End(string token){if(token==nonce)nonce=stamp=exchange=null;}
  public void Commit(string token,string text){
   if(nonce==null||token!=nonce)throw new IOException("Reopen the workspace file.");
   try{
    string existing=Load(exchange);
    if(Hash(existing)!=stamp)throw new IOException("The file changed during review. Reopen it.");
    if(ExchangeVersion(text)==0||ExchangeVersion(text)<ExchangeVersion(existing))throw new IOException("Invalid workspace format or downgrade. Reopen the file.");
    Atomic(exchange,text);
    if(Load(exchange)!=text)throw new IOException("Could not verify the saved file.");
   }finally{End(token);}
  }
  public void Dispose(){foreach(var w in watchers.Values)w.Dispose();}
 }
}

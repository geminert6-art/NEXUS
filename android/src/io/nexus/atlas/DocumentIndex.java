package io.nexus.atlas;
import android.content.*;
import android.content.pm.*;
import android.database.*;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.provider.OpenableColumns;
import android.util.Base64;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.json.*;

/** Maps renderer tokens to Storage Access Framework grants and chosen launcher packages. */
final class DocumentIndex {
    interface Listener {void changed(String id);}
    private final ContentResolver resolver;
    private final PackageManager packages;
    private final SharedPreferences grants;
    private final Listener listener;
    private final Map<String,Map<String,Uri>> maps=new ConcurrentHashMap<>();
    private final Map<String,ContentObserver> observers=new HashMap<>();
    private boolean closed;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final Set<String> selectable=new HashSet<>();
    private Uri exchangeUri;
    private String exchangeToken,exchangeDigest;
    private final String[] cols={Document.COLUMN_DOCUMENT_ID,Document.COLUMN_DISPLAY_NAME,Document.COLUMN_MIME_TYPE,Document.COLUMN_SIZE,Document.COLUMN_LAST_MODIFIED};
    private static String token(){return "g"+UUID.randomUUID().toString().replace("-","");}
    DocumentIndex(Context ctx,Listener l){
        resolver=ctx.getContentResolver();packages=ctx.getPackageManager();listener=l;
        grants=ctx.getSharedPreferences("nexus.grants",Context.MODE_PRIVATE);
    }
    private Uri root(String id)throws IOException{
        String s=grants.getString("uri."+id,null);
        if(s==null)throw new IOException("Access expired. Select the document again.");
        return Uri.parse(s);
    }
    private String title(Uri uri){
        try(Cursor c=resolver.query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){
            if(c!=null&&c.moveToFirst()&&c.getString(0)!=null)return c.getString(0);
        }catch(Exception ignored){}
        return "Documents";
    }
    JSONObject grant(Uri uri,boolean tree)throws Exception{
        if(!"content".equals(uri.getScheme()))throw new IOException("Select an Android document provider.");
        resolver.takePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);
        String id=token();
        Uri doc=tree?DocumentsContract.buildDocumentUriUsingTree(uri,DocumentsContract.getTreeDocumentId(uri)):uri;
        grants.edit().putString("uri."+id,uri.toString()).putBoolean("tree."+id,tree).apply();
        return new JSONObject().put("id",id).put("title",title(doc)).put("kind",tree?"folder":"file");
    }
    JSONArray applications()throws Exception{
        Intent launcher=new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> apps=new ArrayList<>(packages.queryIntentActivities(launcher,0));
        Collections.sort(apps,new ResolveInfo.DisplayNameComparator(packages));
        JSONArray result=new JSONArray();selectable.clear();
        for(ResolveInfo app:apps){
            String pkg=app.activityInfo.packageName;
            if(!pkg.equals("io.nexus.atlas")&&selectable.add(pkg))
                result.put(new JSONObject().put("title",app.loadLabel(packages).toString()).put("package",pkg));
        }
        return result;
    }
    JSONObject bind(String pkg)throws Exception{
        if(!selectable.contains(pkg))throw new IOException("Select an installed app.");
        String id=token();String title=packages.getApplicationLabel(packages.getApplicationInfo(pkg,0)).toString();
        grants.edit().putString("app."+id,pkg).apply();
        return new JSONObject().put("id",id).put("title",title).put("kind","app");
    }
    Intent open(String id,boolean app)throws IOException{
        if(app){
            String pkg=grants.getString("app."+id,null);
            Intent launch=pkg==null?null:packages.getLaunchIntentForPackage(pkg);
            if(launch==null)throw new IOException("This app is no longer installed.");
            return launch;
        }
        Uri uri=resolve(id);String type=resolver.getType(uri);
        if("application/vnd.android.package-archive".equals(type))throw new IOException("Package installation is not supported.");
        return new Intent(Intent.ACTION_VIEW).setDataAndType(uri,type==null?"*/*":type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
    }
    private synchronized void observe(String id,Uri uri){
        if(closed||observers.containsKey(id))return;
        ContentObserver observer=new ContentObserver(main){
            final Runnable notifyChange=()->listener.changed(id);
            @Override public void onChange(boolean self){main.removeCallbacks(notifyChange);main.postDelayed(notifyChange,600);}
        };
        try{resolver.registerContentObserver(uri,true,observer);observers.put(id,observer);}catch(RuntimeException ignored){}
    }
    synchronized void close(){
        closed=true;
        for(ContentObserver o:observers.values())resolver.unregisterContentObserver(o);
        observers.clear();main.removeCallbacksAndMessages(null);
    }
    synchronized void forget(String id){
        ContentObserver o=observers.remove(id);if(o!=null)resolver.unregisterContentObserver(o);
        String raw=grants.getString("uri."+id,null);maps.remove(id);
        grants.edit().remove("uri."+id).remove("tree."+id).remove("app."+id).apply();
        if(raw!=null&&!grants.getAll().containsValue(raw))try{resolver.releasePersistableUriPermission(Uri.parse(raw),Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(Exception ignored){}
    }
    private Uri resolve(String token)throws IOException{
        String id=token.split(":")[0];Uri grant=root(id);
        if(id.equals(token))return grants.getBoolean("tree."+id,false)?DocumentsContract.buildDocumentUriUsingTree(grant,DocumentsContract.getTreeDocumentId(grant)):grant;
        Map<String,Uri> index=maps.get(id);Uri item=index==null?null:index.get(token);
        if(item==null)throw new IOException("File is no longer indexed. Refresh the folder.");
        return item;
    }
    private String excerpt(Uri doc){
        try(InputStream stream=resolver.openInputStream(doc)){
            byte[] b=new byte[480];int len=stream.read(b);if(len<=0)return "";
            String text=new String(b,0,len,StandardCharsets.UTF_8);return text.indexOf('\0')<0?text:"";
        }catch(Exception e){return "";}
    }
    private static String hash(String s)throws Exception{
        return Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP|Base64.NO_PADDING|Base64.URL_SAFE);
    }
    JSONObject scan(String id,boolean excerpts)throws Exception{
        Uri base=root(id);boolean tree=grants.getBoolean("tree."+id,false);
        String start=tree?DocumentsContract.getTreeDocumentId(base):"";
        JSONArray entries=new JSONArray();Map<String,Uri> index=new HashMap<>();
        Deque<String[]> queue=new ArrayDeque<>();queue.add(new String[]{start,id,""});observe(id,base);
        int skipped=0,budget=400;boolean partial=false;
        while(!queue.isEmpty()){
            String[] next=queue.removeFirst();
            Uri query=tree?DocumentsContract.buildChildDocumentsUriUsingTree(base,next[0]):base;
            try(Cursor c=resolver.query(query,cols,null,null,null)){
                if(c==null)throw new IOException("The document provider is unavailable.");
                while(c.moveToNext()){
                    if(entries.length()>=4000){partial=true;queue.clear();break;}
                    String docId=c.getString(0),name=c.getString(1),mime=c.getString(2);
                    if(name==null||name.startsWith(".")||name.equals("node_modules")){skipped++;continue;}
                    if(!tree)docId=base.toString();
                    if(docId==null){skipped++;continue;}
                    boolean dir=Document.MIME_TYPE_DIR.equals(mime);
                    Uri uri=tree?DocumentsContract.buildDocumentUriUsingTree(base,docId):base;
                    String key=id+":"+hash(docId),path=next[2]+name;
                    if(index.containsKey(key))continue;
                    index.put(key,uri);String snippet="";
                    if(dir&&tree)queue.add(new String[]{docId,key,path+"/"});
                    else if(excerpts&&budget>0&&((mime!=null&&mime.startsWith("text/"))||name.toLowerCase(Locale.ROOT).matches(".*\\.(md|txt|csv|json|yml|js|ts|py|java|kt|rs|css)$"))){
                        snippet=excerpt(uri);budget--;
                    }
                    entries.put(new JSONObject().put("id",key).put("title",name).put("parent",next[1]).put("type",dir?"folder":"file").put("path",path)
                        .put("size",c.isNull(3)?0:c.getLong(3)).put("mtime",c.isNull(4)?0:c.getLong(4)).put("snippet",snippet));
                }
            }catch(Exception ex){if(next[1].equals(id))throw ex;skipped++;}
        }
        root(id);maps.put(id,index);
        return new JSONObject().put("entries",entries).put("partial",partial).put("skipped",skipped);
    }
    private byte[] bytes(Uri uri,int limit)throws IOException{
        try(InputStream in=resolver.openInputStream(uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            if(in==null)throw new IOException("Could not read the selected file.");
            byte[] buf=new byte[32768];int n;
            while((n=in.read(buf))!=-1){if(out.size()+n>limit*1024*1024)throw new IOException("File exceeds the "+limit+" MB limit.");out.write(buf,0,n);}
            return out.toByteArray();
        }
    }
    String preview(String id)throws IOException{return Base64.encodeToString(bytes(resolve(id),8),Base64.NO_WRAP);}
    String load(Uri uri)throws IOException{return new String(bytes(uri,24),StandardCharsets.UTF_8);}
    static int exchangeVersion(String s){
        if(s==null||s.getBytes(StandardCharsets.UTF_8).length>24*1024*1024)return 0;
        if(s.startsWith("{\"format\":\"NEXUS/1\","))return 1;
        if(s.startsWith("{\"format\":\"NEXUS/2\","))return 2;
        return 0;
    }
    JSONObject openExchange(Uri uri)throws Exception{
        if(!"content".equals(uri.getScheme()))throw new IOException("Choose a document provider.");
        String s=load(uri);
        if(exchangeVersion(s)==0)throw new IOException("Select an exported NEXUS workspace.");
        exchangeUri=uri;exchangeToken=token();exchangeDigest=hash(s);
        return new JSONObject().put("token",exchangeToken).put("text",s).put("title",title(uri));
    }
    void endExchange(String token){
        if(token.equals(exchangeToken)){exchangeUri=null;exchangeToken=null;exchangeDigest=null;}
    }
    void commitExchange(String token,String content)throws Exception{
        if(exchangeUri==null||!token.equals(exchangeToken))throw new IOException("Reopen the workspace file.");
        try{
            String existing=load(exchangeUri);
            if(!exchangeDigest.equals(hash(existing)))throw new IOException("The file changed during review. Open it again.");
            if(exchangeVersion(content)==0||exchangeVersion(content)<exchangeVersion(existing))throw new IOException("Invalid workspace format or downgrade. Reopen the file.");
            save(exchangeUri,content);
            if(!content.equals(load(exchangeUri)))throw new IOException("Could not verify the saved file. Check the recovery copy.");
        }finally{endExchange(token);}
    }
    void save(Uri uri,String data)throws IOException{
        try(OutputStream out=resolver.openOutputStream(uri,"wt")){
            if(out==null)throw new IOException("Cannot write to this location.");
            out.write(data.getBytes(StandardCharsets.UTF_8));
        }
    }
}

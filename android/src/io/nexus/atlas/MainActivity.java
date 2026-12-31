package io.nexus.atlas;
import android.app.*;
import android.content.Intent;
import android.graphics.*;
import android.net.Uri;
import android.os.*;
import android.util.Base64;
import android.view.*;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import org.json.JSONObject;

/** Only our bundled origin can issue renderer requests. No network or raw filesystem access. */
public final class MainActivity extends Activity {
    static final String HOME="https://nexus.invalid/index.html";
    private volatile WebView web;
    private DocumentIndex index;
    private CreativePick creative;
    private final ExecutorService io=Executors.newSingleThreadExecutor();
    private JSONObject pending;
    private volatile boolean ready=false;
    private boolean recovering=false;
    private boolean compatible=false;
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        FrameLayout content=new FrameLayout(this);
        content.setBackgroundColor(Color.rgb(7,8,10));
        if(Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            content.setOnApplyWindowInsetsListener((v,wi)->{
                Insets b=wi.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(b.left,b.top,b.right,b.bottom);return WindowInsets.CONSUMED;
            });
        }
        setContentView(content);
        compatible=getIntent().getBooleanExtra("compatibility",false);
        try{web=new WebView(this);}catch(RuntimeException e){recovery();return;}
        if(compatible)web.setLayerType(View.LAYER_TYPE_SOFTWARE,null);
        content.addView(web,new FrameLayout.LayoutParams(-1,-1));
        web.setBackgroundColor(Color.rgb(7,8,10)); web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s=web.getSettings();
        s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);s.setAllowContentAccess(false);
        s.setSupportMultipleWindows(false);s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setGeolocationEnabled(false);s.setSupportZoom(false);
        index=new DocumentIndex(this,root->event("change",root));
        creative=new CreativePick(this);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return w!=web||!r.isForMainFrame()||!HOME.equals(r.getUrl().toString());}
            @Override public boolean shouldOverrideUrlLoading(WebView w,String url){return w!=web||!HOME.equals(url);}
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
                Uri u=r.getUrl();String path=u.getPath();
                if("GET".equals(r.getMethod()) && "https".equals(u.getScheme()) && "nexus.invalid".equals(u.getAuthority()) && path!=null && path.matches("/[a-zA-Z0-9./_-]+")&&!path.contains("..")){
                    String file=path.substring(1);String mime;
                    switch(file.substring(file.lastIndexOf('.')+1)){
                        case "html":mime="text/html";break;
                        case "js":mime="text/javascript";break;
                        case "css":mime="text/css";break;
                        case "woff2":mime="font/woff2";break;
                        case "png":mime="image/png";break;
                        case "webp":mime="image/webp";break;
                        case "svg":mime="image/svg+xml";break;
                        case "wasm":mime="application/wasm";break;
                        case "json":mime="application/json";break;
                        case "txt":mime="text/plain";break;
                        default:mime="application/octet-stream";
                    }
                    try{
                        Map<String,String> headers=new HashMap<>();
                        headers.put("Cache-Control","no-cache");headers.put("X-Content-Type-Options","nosniff");
                        return new WebResourceResponse(mime,mime.startsWith("text/")?"UTF-8":null,200,"OK",headers,getAssets().open(file));
                    }catch(IOException ignored){}
                }
                return new WebResourceResponse("text/plain","UTF-8",404,"Unavailable",null,new ByteArrayInputStream(new byte[0]));
            }
            @Override public void onPageStarted(WebView w,String url,Bitmap icon){if(w==web){ready=false;pending=null;}}
            @Override public void onPageFinished(WebView w,String url){if(w==web){ready=HOME.equals(url);if(ready)android.util.Log.i("NexusQA","Local page loaded");}}
            @Override public boolean onRenderProcessGone(WebView w,RenderProcessGoneDetail d){
                boolean current=w==web;
                if(current){ready=false;pending=null;web=null;
                    if(creative!=null)try{io.execute(creative::close);}catch(RejectedExecutionException ignored){}
                }
                try{w.removeJavascriptInterface("NexusAndroid");if(w.getParent() instanceof ViewGroup)((ViewGroup)w.getParent()).removeView(w);w.destroy();}catch(RuntimeException ignored){}
                android.util.Log.w("NexusQA",d.didCrash()?"Renderer crashed":"Renderer killed");
                if(current&&!isFinishing()&&!isDestroyed())recovery();return true;
            }
        });
        web.addJavascriptInterface(new Bridge(web),"NexusAndroid");web.loadUrl(HOME);
    }
    private void recovery(){
        if(recovering||isFinishing()||isDestroyed())return;
        recovering=true;
        new AlertDialog.Builder(this).setTitle("Android WebView stopped")
          .setMessage("Try reduced graphics. If this continues, update Android System WebView and restart NEXUS.")
          .setPositiveButton("Retry reduced graphics",(d,i)->{getIntent().putExtra("compatibility",true);recreate();})
          .setNegativeButton("Close",(d,i)->finish()).setCancelable(false).show();
    }
    private void script(String js){runOnUiThread(()->{if(!isFinishing()&&web!=null&&HOME.equals(web.getUrl()))web.evaluateJavascript(js,null);});}
    private void event(String name,String root){
        script("window.nexusReceive && window.nexusReceive({event:"+JSONObject.quote(name)+",root:"+JSONObject.quote(root)+"})");
    }
    private void reply(JSONObject req,Object data,Exception failure){
        try{
            JSONObject msg=new JSONObject().put("id",req.getString("id")).put("ok",failure==null);
            if(failure!=null)msg.put("error",failure.getMessage()==null?"Operation unavailable.":failure.getMessage());
            else msg.put("data",data==null?JSONObject.NULL:data);
            String json=msg.toString();
            if(json.length()<60000){script("window.nexusReceive(JSON.parse("+JSONObject.quote(json)+"))");return;}
            String key=UUID.randomUUID().toString();
            byte[] bytes=json.getBytes(StandardCharsets.UTF_8);
            for(int pos=0;pos<bytes.length;pos+=98304){
                int len=Math.min(98304,bytes.length-pos);
                String part=Base64.encodeToString(bytes,pos,len,Base64.NO_WRAP);
                script("window.nexusChunk('"+key+"','"+part+"',"+(pos+len==bytes.length)+")");
            }
        }catch(Exception ignored){}
    }
    public final class Bridge {
        private final WebView owner;
        Bridge(WebView owner){this.owner=owner;}
        @JavascriptInterface public boolean reducedGraphics(){return compatible;}
        @JavascriptInterface public void postMessage(String raw){
            if(owner!=web||raw==null||raw.length()>28*1024*1024||io.isShutdown())return;
            try{io.execute(()->{
                if(owner!=web)return;
                JSONObject r;
                try{r=new JSONObject(raw);if(!r.has("id"))return;}catch(Exception e){return;}
                try{
                    String token=r.optString("token"),op=r.getString("op");Object data;
                    switch(op){
                        case "creativeRange":data=creative.range(token,r.getLong("offset"),r.getInt("count"));break;
                        case "creativeClose":creative.end(token);data=true;break;
                        case "creativeHandOff":
                            Intent share=creative.handoff(token);
                            runOnUiThread(()->{try{startActivity(share);reply(r,true,null);}catch(Exception e){reply(r,null,e);}});
                            return;
                        case "scan":data=index.scan(token,r.optBoolean("excerpts"));break;
                        case "preview":data=index.preview(token);break;
                        case "forget":index.forget(token);data=true;break;
                        case "commitExchange":index.commitExchange(token,r.getString("text"));data=true;break;
                        case "endExchange":index.endExchange(token);data=true;break;
                        case "apps":data=index.applications();break;
                        case "bindApp":data=index.bind(token);break;
                        case "open":case "launch":
                            Intent launch=index.open(token,op.equals("launch"));
                            runOnUiThread(()->{try{startActivity(launch);reply(r,true,null);}catch(Exception e){reply(r,null,new IOException("No compatible app is available."));}});
                            return;
                        case "pickCreative":case "pickFile":case "pickFolder":case "load":case "save":case "openExchange":
                            runOnUiThread(()->pick(r));return;
                        case "exit":runOnUiThread(()->moveTaskToBack(true));data=true;break;
                        default:throw new IOException("Unknown action.");
                    }
                    reply(r,data,null);
                }catch(Exception ex){reply(r,null,ex);}
            });}catch(RejectedExecutionException ignored){}
        }
    }
    private void pick(JSONObject r){
        if(web==null||!HOME.equals(web.getUrl()))return;
        if(pending!=null){reply(r,null,new IOException("Close the current picker first."));return;}
        String op=r.optString("op");Intent i;
        if(op.equals("pickFolder"))i=new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        else if(op.equals("save")){
            String name=r.optString("name","Workspace.nexus");
            i=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(name.endsWith(".md")?"text/markdown":"application/octet-stream").putExtra(Intent.EXTRA_TITLE,name);
        }else i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        if(op.equals("pickFolder")||op.equals("pickFile"))i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        if(op.equals("pickCreative"))i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if(op.equals("openExchange"))i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        pending=r;
        try{startActivityForResult(i,201);}catch(Exception e){pending=null;reply(r,null,e);}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request!=201||pending==null)return;
        JSONObject req=pending;pending=null;
        if(result!=RESULT_OK||data==null||data.getData()==null){reply(req,null,null);return;}
        Uri uri=data.getData();
        io.execute(()->{
            try{
                switch(req.optString("op")){
                    case "pickCreative":reply(req,creative.begin(uri),null);break;
                    case "save":index.save(uri,req.getString("text"));reply(req,true,null);break;
                    case "load":reply(req,index.load(uri),null);break;
                    case "openExchange":reply(req,index.openExchange(uri),null);break;
                    default:reply(req,index.grant(uri,"pickFolder".equals(req.optString("op"))),null);
                }
            }catch(Exception e){reply(req,null,e);}
        });
    }
    @Override public void onBackPressed(){if(!ready)super.onBackPressed();else script("window.nexusBack ? window.nexusBack() : NexusAndroid.postMessage(JSON.stringify({id:'exit',op:'exit'}))");}
    @Override protected void onResume(){super.onResume();if(web!=null){web.onResume();if(ready)event("resume","");}}
    @Override protected void onPause(){if(web!=null)web.onPause();super.onPause();}
    @Override protected void onDestroy(){
        io.shutdownNow();if(index!=null)index.close();if(creative!=null)creative.close();
        if(web!=null){
            web.removeJavascriptInterface("NexusAndroid");
            if(web.getParent() instanceof ViewGroup)((ViewGroup)web.getParent()).removeView(web);
            web.destroy();web=null;
        }
        super.onDestroy();
    }
}

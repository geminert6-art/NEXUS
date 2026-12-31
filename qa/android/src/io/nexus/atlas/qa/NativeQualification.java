package io.nexus.atlas.qa;
import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.content.*;
import android.graphics.Bitmap;
import android.os.*;
import android.view.*;
import android.view.accessibility.AccessibilityNodeInfo;
import android.webkit.WebView;
import java.util.concurrent.*;
import org.json.*;

/** Synthetic test APK; never bundled in the production app. */
public final class NativeQualification extends Instrumentation {
    private Activity activity;
    private WebView web;
    private String phase="launch";
    private String recoverySha;
    private static final String exchangePass="Synthetic native exchange fixture 123";
    private final String home="https://nexus.invalid/index.html";
    private static final String title="Native Android QA note",body="Synthetic persisted Android note.";
    @Override public void onCreate(Bundle args){super.onCreate(args);recoverySha=args.getString("recoverySha","");start();}
    void mark(String name){Bundle r=new Bundle();r.putString("nexus_check",name);sendStatus(0,r);}
    void require(boolean pass,String reason){if(!pass)throw new IllegalStateException(reason);}
    WebView find(View v){if(v instanceof WebView)return (WebView)v;if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v;for(int i=0;i<g.getChildCount();i++){WebView w=find(g.getChildAt(i));if(w!=null)return w;}}return null;}
    void launch(boolean compat)throws Exception {launch(compat,"Atlas",24);}
    void launch(boolean compat,String expectedStar,int count)throws Exception {
        Intent i=new Intent().setClassName("io.nexus.atlas","io.nexus.atlas.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("compatibility",compat);
        activity=startActivitySync(i);
        long end=SystemClock.elapsedRealtime()+40000;
        while(SystemClock.elapsedRealtime()<end){
          runOnMainSync(()->web=find(activity.getWindow().getDecorView()));
          if(web!=null)try{if("true".equals(js("location.href==="+JSONObject.quote(home)+"&&document.body.classList.contains('ready')&&NexusState.nodes.size>="+count+"&&!!window.NexusAndroid&&NexusState.scene.hit.some(h=>NexusState.scene.byId.get(h.id)?.n.title==="+JSONObject.quote(expectedStar)+")")))return;}catch(Exception ignored){}
          SystemClock.sleep(350);
        }
        throw new IllegalStateException("Actual native page did not become ready");
    }
    String js(String script)throws Exception{
        final CompletableFuture<String> f=new CompletableFuture<>();
        runOnMainSync(()->{if(web==null)f.completeExceptionally(new IllegalStateException("WebView missing"));else web.evaluateJavascript(script,f::complete);});
        return f.get(6,TimeUnit.SECONDS);
    }
    void until(String expression)throws Exception{
        long end=SystemClock.elapsedRealtime()+20000;
        while(SystemClock.elapsedRealtime()<end){if("true".equals(js(expression)))return;SystemClock.sleep(300);}
        throw new IllegalStateException("Expected rendered state did not arrive");
    }
    void tap(float x,float y){long n=SystemClock.uptimeMillis();UiAutomation u=getUiAutomation();MotionEvent down=MotionEvent.obtain(n,n,MotionEvent.ACTION_DOWN,x,y,0),up=MotionEvent.obtain(n,n+80,MotionEvent.ACTION_UP,x,y,0);down.setSource(InputDevice.SOURCE_TOUCHSCREEN);up.setSource(InputDevice.SOURCE_TOUCHSCREEN);try{require(u.injectInputEvent(down,true)&&u.injectInputEvent(up,true),"Owned UI touch failed");}finally{down.recycle();up.recycle();}}
    void tapCss(JSONArray box)throws Exception{
        int[] p=new int[4];runOnMainSync(()->{web.getLocationOnScreen(p);p[2]=web.getWidth();});
        double ratio=p[2]/box.getDouble(2);tap((float)(p[0]+box.getDouble(0)*ratio),(float)(p[1]+box.getDouble(1)*ratio));
    }
    void button(String selector)throws Exception{
        String q=JSONObject.quote(selector);until("!!document.querySelector("+q+")");
        js("(()=>{document.querySelector("+q+").scrollIntoView({block:'center'});return true})()");
        // Wait through panel transitions: hitting an animated moving button is not a valid input test.
        String previous=null;int stable=0;long end=SystemClock.elapsedRealtime()+10000;
        while(SystemClock.elapsedRealtime()<end){
            String r=js("(()=>{let el=document.querySelector("+q+");if(!el)return null;let b=el.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2,h=document.elementFromPoint(x,y);if(!h||!el.contains(h)||b.width<1||b.height<1)return null;return [Math.round(x),Math.round(y),innerWidth]})()");
            if(!"null".equals(r)&&r.equals(previous)){if(++stable>=3){tapCss(new JSONArray(r));return;}}else stable=0;
            previous=r;SystemClock.sleep(120);
        }
        throw new IllegalStateException("Rendered touch target did not stabilize");
    }
    void fill(String selector,String text)throws Exception{
        String q=JSONObject.quote(selector),t=JSONObject.quote(text);
        until("!!document.querySelector("+q+")");js("(()=>{let el=document.querySelector("+q+");el.value="+t+";el.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
    }
    boolean clickLabel(AccessibilityNodeInfo n,String label){
        if(n==null)return false;
        CharSequence t=n.getText(),d=n.getContentDescription();
        if(label.contentEquals(t==null?"":t)||label.contentEquals(d==null?"":d)){
            for(AccessibilityNodeInfo e=n;e!=null;e=e.getParent())if(e.isClickable())return e.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        }
        for(int i=0;i<n.getChildCount();i++)if(clickLabel(n.getChild(i),label))return true;return false;
    }
    boolean choose(String label,int seconds){
        long end=SystemClock.elapsedRealtime()+seconds*1000;
        while(SystemClock.elapsedRealtime()<end){if(clickLabel(getUiAutomation().getRootInActiveWindow(),label))return true;SystemClock.sleep(300);}return false;
    }
    void actualFile(String name){
        SystemClock.sleep(500);
        if(!choose(name,2)){
            require(choose("Show roots",4)||choose("Open from",2),"DocumentsUI roots control unavailable");
            require(choose("Downloads",5),"Downloads provider unavailable");
            require(choose(name,10),"Synthetic document not found in actual chooser");
        }
    }
    void openTransfer(String kind,String file)throws Exception{
        String prefix=phase;
        phase=prefix+"-open-sync";button("header [data-a=sync]");phase=prefix+"-open-picker";button("#panel [data-a=transfer][data-k="+kind+"]");phase=prefix+"-choose";actualFile(file);
        phase=prefix+"-password";fill("#password",exchangePass);require("true".equals(js("document.querySelector('#password')?.value==="+JSONObject.quote(exchangePass))),"Synthetic password value mismatch");
        if(kind.equals("exchange"))require("true".equals(js("document.querySelector('#modal')?.textContent.includes("+JSONObject.quote(file)+")")),"Unexpected selected exchange document");
        phase=prefix+"-unlock";button("#modal [data-a=unlock]");phase=prefix+"-review";
        // Actual encrypted review may take longer under emulated rendering.
        // Observe the real UI and report only bounded error categories.
        long end=SystemClock.elapsedRealtime()+45000;boolean working=false;
        while(SystemClock.elapsedRealtime()<end){
            String state=js("(()=>{if(document.querySelector('#modal [data-a=applySync]'))return 'ready';const x=document.querySelector('#toast');const t=x&&!x.hidden?x.textContent:'';if(t.includes('Cannot unlock'))return 'wrong-pass';if(t.includes('Switch to this workspace'))return 'wrong-workspace';if(t.includes('Invalid conflict lineage'))return 'lineage';if(t.includes('workspace changed during review'))return 'stale-local';if(t.includes('Invalid workspace'))return 'invalid-workspace';if(t.includes('Use at least'))return 'short-pass';if(t.includes('Too many concurrent'))return 'head-limit';if(t.includes('Error')||t.includes('failed')||t.includes('unavailable'))return 'other-error';return document.querySelector('#transferMessage')?.textContent.includes('Working locally')?'working':'idle'})()");
            if("\"ready\"".equals(state))return;
            if("\"working\"".equals(state))working=true;
            else if(!"\"idle\"".equals(state)){
                String detail=state.replace("\"","");if(detail.matches("[a-z-]{1,25}"))phase=prefix+"-review-"+detail;
                throw new IllegalStateException("Actual encrypted review refused");
            }
            SystemClock.sleep(250);
        }
        phase=prefix+"-review-"+(working?"timed-out":"not-started");throw new IllegalStateException("Actual encrypted review did not arrive");
    }
    void finishActivity(){if(activity!=null){Activity old=activity;runOnMainSync(old::finish);waitForIdleSync();activity=null;web=null;SystemClock.sleep(700);}}
    @Override public void onStart(){
        Bundle out=new Bundle();try{
            launch(false);mark("real-webview-ready");
            Bitmap shot=getUiAutomation().takeScreenshot();require(shot!=null,"Screenshot unavailable");int[] bounds=new int[4];runOnMainSync(()->{web.getLocationOnScreen(bounds);bounds[2]=web.getWidth();bounds[3]=web.getHeight();});int min=255,max=0;for(int y=Math.max(0,bounds[1]);y<Math.min(shot.getHeight(),bounds[1]+bounds[3]);y+=7)for(int x=Math.max(0,bounds[0]);x<Math.min(shot.getWidth(),bounds[0]+bounds[2]);x+=7){int v=shot.getPixel(x,y)&255;min=Math.min(min,v);max=Math.max(max,v);}shot.recycle();require(max-min>40,"Blank native rendered WebView");mark("rendered-pixels");
            tapCss(new JSONArray(js("(()=>{let s=NexusState.scene,h=s.hit.find(h=>s.byId.get(h.id).n.title==='Atlas');return [h.x,h.y,innerWidth]})()")));until("document.querySelector('#panel h1')?.textContent==='Atlas'");mark("atlas-touch");
            phase="note-close";button("#panel [data-a=close]");phase="note-create";button("#create");phase="note-editor";button("#modal [data-a=new][data-k=note]");phase="note-fill";fill("#title",title);fill("#editor",body);phase="note-save";button("#panel [data-a=doneEditing]");phase="note-verify";until("document.querySelector('#panel')?.textContent.includes("+JSONObject.quote(body)+")");mark("note-edit");
            phase="relaunch";
            finishActivity();launch(false);until("NexusState.ws.items.some(n=>n.title==="+JSONObject.quote(title)+"&&n.body==="+JSONObject.quote(body)+")");mark("activity-relaunch-persistence");
            phase="picker-cancel";require(getTargetContext().getContentResolver().getPersistedUriPermissions().isEmpty(),"Unexpected pre-existing native grants");button("#create");button("#modal [data-a=connect][data-k=file]");SystemClock.sleep(900);
            UiAutomation automation=getUiAutomation();AccessibilityNodeInfo root=automation.getRootInActiveWindow();require(root!=null&&root.getPackageName()!=null&&root.getPackageName().toString().contains("documentsui"),"Actual DocumentsUI picker not observed");
            automation.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK);
            long backDeadline=SystemClock.elapsedRealtime()+8000;boolean returned=false;while(SystemClock.elapsedRealtime()<backDeadline){AccessibilityNodeInfo active=automation.getRootInActiveWindow();if(active!=null&&"io.nexus.atlas".contentEquals(active.getPackageName())){returned=true;break;}SystemClock.sleep(250);}require(returned,"Actual picker did not return to NEXUS");until("NexusState.ws.sources.length===0");mark("real-saf-cancel");
            phase="picker-select";
            // Select only a synthetic fixture on this owned fresh guest.
            if(!"true".equals(js("!!document.querySelector('#modal [data-a=connect][data-k=file]')")))button("#create");
            button("#modal [data-a=connect][data-k=file]");SystemClock.sleep(500);
            if(!choose("Nexus native QA beacon.md",2)){
                require(choose("Show roots",4)||choose("Open from",2),"DocumentsUI roots control unavailable");
                require(choose("Downloads",5),"Downloads provider unavailable");
                require(choose("Nexus native QA beacon.md",10),"Synthetic document not found in actual chooser");
            }
            until("NexusState.ws.sources.length===1&&document.querySelector('#preview')?.textContent.includes('Native preview beacon')");
            java.util.List<UriPermission> grants=getTargetContext().getContentResolver().getPersistedUriPermissions();require(grants.size()==1&&grants.get(0).isReadPermission()&&!grants.get(0).isWritePermission(),"Expected exactly one read-only native grant");mark("real-saf-select-preview");
            phase="revoke";button("#panel [data-a=disconnect]");button("#modal [data-a=confirm]");until("NexusState.ws.sources.length===0");require(getTargetContext().getContentResolver().getPersistedUriPermissions().isEmpty(),"Native grant not revoked");mark("native-revocation");
            phase="native-v1-import-close-sources";until("document.querySelector('#panel h1')?.textContent==='Local sources'");button("#panel [data-a=close]");
            phase="native-v1-import";openTransfer("load","Nexus QA base.nexus");phase="native-v1-import-apply";button("#modal [data-a=applySync]");until("NexusState.ws.title==='Native exchange fixture'&&NexusState.ws.items.length===1&&!document.querySelector('header').inert");mark("native-v1-import");
            phase="native-divergent-edit";until("NexusState.scene.hit.some(h=>NexusState.scene.byId.get(h.id)?.n.title==='Native branch fixture')");
            tapCss(new JSONArray(js("(()=>{let s=NexusState.scene,h=s.hit.find(h=>s.byId.get(h.id).n.title==='Native branch fixture');return [h.x,h.y,innerWidth]})()")));until("document.querySelector('#panel h1')?.textContent==='Native branch fixture'");button("#panel [data-a=edit]");fill("#editor","Native local divergent content");button("#panel .bar [data-a=doneEditing]");until("NexusState.ws.items.some(n=>n.body==='Native local divergent content')");button("#panel [data-a=close]");
            phase="native-v2-upgrade";openTransfer("exchange","Nexus QA remote.nexus");
            phase="native-v2-plan";
            if(!"true".equals(js("document.querySelector('#modal [data-a=applySync]')?.textContent.includes('Apply and upgrade file')"))){
                String label=js("(()=>{let t=document.querySelector('#modal [data-a=applySync]')?.textContent||'';return t.includes('Apply and update file')?'update':t.includes('Merge changes')?'merge':t.includes('Import workspace')?'import':'absent'})()");
                phase="native-v2-plan-"+label.replace("\"","");throw new IllegalStateException("Expected explicit V2 upgrade review");
            }
            phase="native-v2-apply-touch";button("#modal [data-a=applySync]");phase="native-v2-apply-result";
            long mergeEnd=SystemClock.elapsedRealtime()+45000;boolean merged=false;
            while(SystemClock.elapsedRealtime()<mergeEnd){
                String state=js("(()=>{let w=NexusState.ws;if(w.items.length===2&&w.items.some(n=>n.body==='Native local divergent content')&&w.items.some(n=>n.body==='Native remote divergent content')&&!document.querySelector('header').inert)return 'merged';let x=document.querySelector('#toast'),t=x&&!x.hidden?x.textContent:'';if(t.includes('Local workspace changed'))return 'stale-local';if(t.includes('file changed during review'))return 'stale-file';if(t.includes('shared file was updated'))return 'local-save';if(t.includes('Reopen the workspace file'))return 'exchange-token';if(t.includes('Cannot write')||t.includes('Permission')||t.includes('permission'))return 'write-permission';if(t.includes('verify the saved file'))return 'write-verification';if(t.includes('Invalid workspace format'))return 'version';if(t.includes('failed')||t.includes('unavailable'))return 'other-error';return 'waiting'})()");
                if("\"merged\"".equals(state)){merged=true;break;}
                if(!"\"waiting\"".equals(state)){phase="native-v2-apply-"+state.replace("\"","");throw new IllegalStateException("Actual encrypted apply refused");}
                SystemClock.sleep(250);
            }
            require(merged,"Actual encrypted merge did not complete");mark("native-v2-apply");
            phase="native-v2-recovery-read";
            // Read the already-committed actual IndexedDB recovery independently;
            // avoid relative module import resolution from evaluateJavascript.
            js("window.qaRecovery=null;(()=>{const r=indexedDB.open('nexus-atlas',1);r.onerror=()=>window.qaRecovery={state:'db-error'};r.onsuccess=()=>{const d=r.result;try{const t=d.transaction('local','readonly'),q=t.objectStore('local').get('recovery:'+NexusState.ws.id);q.onsuccess=()=>window.qaRecovery=typeof q.result==='string'?{state:'ready',text:q.result}:{state:'missing'};q.onerror=()=>window.qaRecovery={state:'read-error'};t.oncomplete=()=>d.close();t.onabort=()=>d.close()}catch(e){d.close();window.qaRecovery={state:'read-error'}}}})()");
            until("window.qaRecovery!==null");JSONObject recovery=new JSONObject(js("window.qaRecovery"));
            String rs=recovery.optString("state","unknown");if(!"ready".equals(rs)){phase="native-v2-recovery-"+(rs.matches("[a-z-]{1,20}")?rs:"unknown");throw new IllegalStateException("Durable recovery record unavailable");}
            phase="native-v2-recovery-hash";String expected=recoverySha;require(expected!=null&&expected.matches("[a-f0-9]{64}"),"Synthetic expected recovery digest missing");
            byte[] digest=java.security.MessageDigest.getInstance("SHA-256").digest(recovery.getString("text").getBytes(java.nio.charset.StandardCharsets.UTF_8));StringBuilder hx=new StringBuilder();for(byte v:digest)hx.append(String.format(java.util.Locale.ROOT,"%02x",v&255));
            js("window.qaRecovery=null");require(hx.toString().equals(expected),"Recovery digest mismatch");mark("native-v2-upgrade-recovery");
            phase="native-v2-reopen";openTransfer("exchange","Nexus QA remote.nexus");until("document.querySelector('#modal [data-a=applySync]')?.textContent.includes('Apply and update file')");button("#modal [data-a=cancel]");mark("native-v2-reopen");
            phase="compatibility";finishActivity();launch(true,"Native branch fixture",2);int[] layer={0};runOnMainSync(()->layer[0]=web.getLayerType());require(layer[0]==View.LAYER_TYPE_SOFTWARE,"Compatibility layer not installed");until("NexusState.scene.stats.renderer==='Canvas 2D'");mark("compatibility-canvas");
            out.putString("result","NEXUS native qualification passed");finishActivity();finish(Activity.RESULT_OK,out);
        }catch(Throwable e){out.putString("failure",phase+":"+e.getClass().getSimpleName());try{finishActivity();}catch(Throwable ignored){}finish(Activity.RESULT_CANCELED,out);}
    }
}

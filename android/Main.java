package app.together.call;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.json.JSONObject;

public final class Main extends Activity {
    static final String ORIGIN="https://together.invalid/";
    WebView view;
    MovieView movie;
    final class MovieView extends WebView {
        final android.graphics.Path outline=new android.graphics.Path();
        final android.graphics.Rect camera=new android.graphics.Rect();
        MovieView(){super(Main.this);}
        @Override public void draw(android.graphics.Canvas canvas){
            int saved=canvas.save();
            if(!camera.isEmpty())canvas.clipOutPath(outline);
            super.draw(canvas);
            canvas.restoreToCount(saved);
        }
        @Override public boolean dispatchTouchEvent(android.view.MotionEvent e){
            if(e.getActionMasked()==android.view.MotionEvent.ACTION_DOWN &&
                camera.contains((int)e.getX(),(int)e.getY()))return false;
            return super.dispatchTouchEvent(e);
        }
    }
    android.widget.FrameLayout root;
    String controls;
    void closeMovie(){
        if(movie==null)return;
        root.removeView(movie);
        movie.stopLoading();movie.destroy();movie=null;
    }
    final BiliAccount account=new BiliAccount(this);
    boolean isAllowedVideo(Uri u,String target,boolean signed){
        if(!signed)return target.equals(u.toString());
        if(!"https".equals(u.getScheme())||(u.getPort()!=-1&&u.getPort()!=443))return false;
        if(!"www.bilibili.com".equals(u.getHost()))return false;
        String actualPath=u.getPath();
        String targetPath=Uri.parse(target).getPath();
        if(actualPath==null||targetPath==null)return false;
        return actualPath.replaceAll("/$","").equals(targetPath.replaceAll("/$",""));
    }
    void player(int id,String command)throws IOException{
        if(command.length()>(command.startsWith("import-auth:")?3072:100)){reply(id,"error");return;}
        if(command.equals("account")||command.equals("login")||command.equals("logout")||command.equals("export-auth")||command.startsWith("import-auth:")){account.run(id,command);return;}
        if(command.equals("close")){closeMovie();reply(id,"ok");return;}
        if(command.matches("open:BV[A-Za-z0-9]{10}:[1-9][0-9]{0,3}:[0-9]{1,6}")){
            closeMovie();
            String[] p=command.split(":");
            boolean signed=account.isSigned();
            String url=signed
                ? "https://www.bilibili.com/video/"+p[1]+"/?p="+p[2]+"&t="+p[3]
                : "https://www.bilibili.com/blackboard/webplayer/mbplayer.html?bvid="+p[1]+"&p="+p[2]+"&t="+p[3]+"&autoplay=1&muted=0&danmaku=0";
            try(InputStream file=getAssets().open("control.js");ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] block=new byte[2048];
                for(int n;(n=file.read(block))!=-1;)out.write(block,0,n);
                controls=out.toString("UTF-8");
            }
            movie=new MovieView();
            WebSettings prefs=movie.getSettings();
            prefs.setAllowFileAccess(false);prefs.setAllowContentAccess(false);
            prefs.setJavaScriptEnabled(true);prefs.setDomStorageEnabled(true);
            prefs.setMediaPlaybackRequiresUserGesture(false);
            prefs.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            if(signed)prefs.setUserAgentString("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");
            movie.setWebViewClient(new WebViewClient(){
                @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){
                    return r.isForMainFrame()?!isAllowedVideo(r.getUrl(),url,signed):true;
                }
                @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
                    Uri u=r.getUrl();
                    if(!"https".equals(u.getScheme())||"together.invalid".equals(u.getHost())||(r.isForMainFrame()&&!isAllowedVideo(u,url,signed)))return new WebResourceResponse("text/plain","UTF-8",null);
                    return null;
                }
            });
            movie.setWebChromeClient(new WebChromeClient(){
                @Override public void onPermissionRequest(PermissionRequest r){r.deny();}
            });
            movie.setDownloadListener((u,a,c,m,l)->{});
            movie.setVisibility(View.INVISIBLE);
            root.addView(movie);
            movie.loadUrl(url);
            reply(id,"ok");return;
        }
        if(movie==null){reply(id,"closed");return;}
        if(command.matches("rect:[0-9]{1,5}(,[0-9]{1,5}){3}((,[0-9]{1,5}){4})?")){
            String[] r=command.substring(5).split(",");
            int w=Integer.parseInt(r[2]),h=Integer.parseInt(r[3]);
            movie.setVisibility(w*h==0?View.INVISIBLE:View.VISIBLE);
            if(w*h>0){
                android.widget.FrameLayout.LayoutParams lp=new android.widget.FrameLayout.LayoutParams(w,h);
                lp.leftMargin=Integer.parseInt(r[0]);lp.topMargin=Integer.parseInt(r[1]);
                if(movie.getLeft()!=lp.leftMargin||movie.getTop()!=lp.topMargin||
                   movie.getWidth()!=w||movie.getHeight()!=h)movie.setLayoutParams(lp);
                if(r.length==8){
                    int x=Integer.parseInt(r[4]),y=Integer.parseInt(r[5]);
                    movie.camera.set(x,y,x+Integer.parseInt(r[6]),y+Integer.parseInt(r[7]));
                    float radius=12*getResources().getDisplayMetrics().density;
                    movie.outline.reset();
                    movie.outline.addRoundRect(new android.graphics.RectF(movie.camera),radius,radius,android.graphics.Path.Direction.CW);
                }else movie.camera.setEmpty();
                movie.invalidate();
            }
            reply(id,"ok");return;
        }
        if(!command.matches("read|play|pause|sync:[0-9.]+,[0-9.]+,[01]")){reply(id,"error");return;}
        movie.evaluateJavascript(controls+"("+JSONObject.quote(command)+")",value->reply(id,value==null?"null":value));
    }
    final Direct direct=new Direct();
    PermissionRequest device;
    ValueCallback<Uri[]> upload;
    String export;
    int exportId,screenId;
    boolean alive;
    static final String AUDIO=Manifest.permission.RECORD_AUDIO;
    static final String CAMERA=Manifest.permission.CAMERA;
    boolean allowed(String permission){return checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED;}
    void reply(int id,String result){
        if(alive)view.evaluateJavascript("window.nativeResult("+id+","+JSONObject.quote(result)+")",null);
    }
    void requestScreen(){
        startActivityForResult(getSystemService(MediaProjectionManager.class).createScreenCaptureIntent(),3);
    }
    void failScreen(){reply(screenId,"cancel");screenId=0;}
    final ReleaseUpdate update=new ReleaseUpdate();
    final class Bridge {
        @JavascriptInterface public void send(int id,String op,String value){
            if(id<=0||value==null||value.length()>16000000)return;
            runOnUiThread(()->{
                if(!alive||!ORIGIN.concat("index.html").equals(view.getUrl()))return;
                try{
                    if("update".equals(op)){update.run(Main.this,id,value);return;}
                    if("player".equals(op)){player(id,value);return;}
                    if("close".equals(op)){direct.close();reply(id,"ok");return;}
                    if(("listen".equals(op)||"standby".equals(op)||"reply".equals(op)||"exchange".equals(op))&&value.length()<=196608&&!value.contains("\n")){
                        if(op.equals("reply")){
                            direct.reply(value);
                            reply(id,"ok");
                        }else if(op.equals("standby")){
                            direct.standby(value,answer->runOnUiThread(()->reply(0,answer)));
                            reply(id,"ok");
                        }else if(op.equals("listen")){
                            direct.listen(value,answer->runOnUiThread(()->reply(0,answer)));
                            reply(id,"ok");
                        }else new Thread(()->{
                            try{String result=Direct.exchange(value);runOnUiThread(()->reply(id,result));}
                            catch(Exception e){runOnUiThread(()->reply(id,"error"));}
                        },"Together join").start();
                        return;
                    }
                    if("copy".equals(op)&&value.length()<=131072){
                        ClipData clip=ClipData.newPlainText("Together",value);
                        PersistableBundle flags=new PersistableBundle();
                        flags.putBoolean("android.content.extra.IS_SENSITIVE",true);
                        clip.getDescription().setExtras(flags);
                        getSystemService(ClipboardManager.class).setPrimaryClip(clip);
                        reply(id,"ok");return;
                    }
                    if(("signal".equals(op)||"diagnostics".equals(op))&&export==null){
                        export=value;exportId=id;
                        startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                            .setType("application/json").addCategory(Intent.CATEGORY_OPENABLE)
                            .putExtra(Intent.EXTRA_TITLE,"Together-"+System.currentTimeMillis()+"."+op+".json"),2);
                        return;
                    }
                    if("screen".equals(op)&&screenId==0&&Projection.current==null){
                        screenId=id;wantAudio="audio".equals(value);
                        if("audio".equals(value)&&!allowed(AUDIO))requestPermissions(new String[]{AUDIO},4);
                        else requestScreen();
                        return;
                    }
                    reply(id,"error");
                }catch(Exception e){export=null;screenId=0;reply(id,"error");}
            });
        }
        @JavascriptInterface public void stop(){runOnUiThread(()->stopService(new Intent(Main.this,Projection.class)));}
        @JavascriptInterface public String frame(){Projection p=Projection.current;return p==null?"":p.image.getAndSet("");}
        @JavascriptInterface public String sound(){Projection p=Projection.current;return p==null?"":p.readAudio();}
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        alive=true;
        view=new WebView(this);
        view.setKeepScreenOn(true);
        root=new android.widget.FrameLayout(this);
        root.addView(view);root.setBackgroundColor(0xff37345a);setContentView(root);
        root.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i;
        });
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags&ApplicationInfo.FLAG_DEBUGGABLE)!=0);
        WebSettings prefs=view.getSettings();
        prefs.setJavaScriptEnabled(true);
        prefs.setDomStorageEnabled(true);
        prefs.setAllowFileAccess(false);
        prefs.setAllowContentAccess(false);
        prefs.setMediaPlaybackRequiresUserGesture(false);
        prefs.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        view.addJavascriptInterface(new Bridge(),"Phone");
        view.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
                String url=r.getUrl().toString();
                if(url.startsWith(ORIGIN)){
                    String key=url.substring(ORIGIN.length());
                    if(key.equals("index.html")||key.matches("assets/[A-Za-z0-9_-]+[.](css|js)")){
                        String type=key.endsWith(".html")?"text/html":key.endsWith(".js")?"text/javascript":"text/css";
                        try{return new WebResourceResponse(type,"UTF-8",getAssets().open(key));}
                        catch(IOException ignored){}
                    }
                }
                return new WebResourceResponse("text/plain","UTF-8",404,"Missing",null,null);
            }
        });
        view.setWebChromeClient(new WebChromeClient(){
            @Override public void onPermissionRequest(PermissionRequest r){
                if(!ORIGIN.equals(r.getOrigin().toString())||device!=null){r.deny();return;}
                ArrayList<String> ask=new ArrayList<>();
                for(String item:r.getResources()){
                    String perm=PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(item)?AUDIO:
                        PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(item)?CAMERA:null;
                    if(perm==null){r.deny();return;}
                    if(!allowed(perm))ask.add(perm);
                }
                if(ask.isEmpty())r.grant(r.getResources());
                else{device=r;requestPermissions(ask.toArray(new String[0]),1);}
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest r){if(device==r)device=null;}
            @Override public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> cb,FileChooserParams params){
                if(upload!=null)return false;
                upload=cb;
                startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),1);
                return true;
            }
        });
        view.loadUrl(ORIGIN+"index.html");
    }
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] grants){
        if(code==4){requestScreen();return;}
        if(device==null)return;
        boolean ok=grants.length>0;
        for(int g:grants)ok &= g==PackageManager.PERMISSION_GRANTED;
        if(ok)device.grant(device.getResources());else device.deny();
        device=null;
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        Uri uri=result==RESULT_OK&&data!=null?data.getData():null;
        if(code==1&&upload!=null){
            upload.onReceiveValue(uri==null?null:new Uri[]{uri});upload=null;
        }else if(code==2&&export!=null){
            final String text=export;final int id=exportId;export=null;
            if(uri==null){reply(id,"cancel");return;}
            new Thread(()->{
                try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")){
                    out.write(text.getBytes(StandardCharsets.UTF_8));
                }catch(Exception e){runOnUiThread(()->reply(id,"error"));return;}
                runOnUiThread(()->reply(id,"ok"));
            }).start();
        }else if(code==3&&screenId!=0){
            if(result!=RESULT_OK||data==null){failScreen();return;}
            ResultReceiver callback=new ResultReceiver(new Handler(Looper.getMainLooper())){
                protected void onReceiveResult(int status,Bundle extra){
                    if(status==0){
                        if(screenId!=0)failScreen();
                        else if(alive)view.evaluateJavascript("window.screenEnded()",null);
                    }else{reply(screenId,status==2?"audio":"video");screenId=0;}
                }
            };
            try{startForegroundService(new Intent(this,Projection.class)
                .putExtra("grant",data).putExtra("cb",callback)
                .putExtra("audio",allowed(AUDIO)&&wantAudio));}
            catch(Exception e){failScreen();}
        }
    }
    boolean wantAudio;
    @Override protected void onDestroy(){
        alive=false;account.close();closeMovie();direct.close();stopService(new Intent(this,Projection.class));
        view.removeJavascriptInterface("Phone");view.destroy();super.onDestroy();
    }
}

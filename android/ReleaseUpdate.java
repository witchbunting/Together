package app.together.call;

import android.content.*;
import android.net.Uri;
import android.provider.MediaStore;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import org.json.*;

// Only the local app can request a check. The web player has no Java bridge.
final class ReleaseUpdate {
    private static final String REPO="witchbunting/Together";
    private static final String APK="application/vnd.android.package-archive";
    private String next,hash,name;
    private int size;
    private boolean busy;

    void run(Main host,int id,String command){
        if(busy){host.reply(id,"error");return;}
        busy=true;
        new Thread(()->{
            try{
                if(command.equals("check")){
                    String result=check(host);
                    host.runOnUiThread(()->finish(host,id,result));
                }else{
                    if(hash==null||!command.equals("install:"+next))throw new IOException();
                    Uri file=download(host.getContentResolver());
                    host.runOnUiThread(()->{
                        if(!host.alive)return;
                        try{
                            host.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(file,APK)
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                            finish(host,id,"started");
                        }catch(RuntimeException unavailable){finish(host,id,"saved");}
                    });
                }
            }catch(Exception e){host.runOnUiThread(()->finish(host,id,"error"));}
        },"Together-update").start();
    }
    private void finish(Main host,int id,String result){
        busy=false;
        host.reply(id,result);
    }
    private static InputStream open(String url)throws IOException{
        URLConnection c=new URL(url).openConnection();
        c.setUseCaches(false);
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setRequestProperty("User-Agent","Together-Android");
        return c.getInputStream();
    }
    private String check(Main host)throws Exception{
        hash=null;
        ByteArrayOutputStream metadata=new ByteArrayOutputStream();
        try(InputStream in=open("https://github.com/"+REPO+"/releases/latest/download/update.json")){
            byte[] buf=new byte[8192];
            for(int n;(n=in.read(buf))!=-1;){
                if(metadata.size()+n>1024*1024)throw new IOException();
                metadata.write(buf,0,n);
            }
        }
        JSONObject data=new JSONObject(new String(metadata.toByteArray(),StandardCharsets.UTF_8));
        String tag=data.getString("tag_name");
        if(data.getBoolean("draft")||data.getBoolean("prerelease")||
            !tag.matches("v(0|[1-9][0-9]{0,4})(\\.(0|[1-9][0-9]{0,4})){2}")) throw new IOException();
        next=tag.substring(1);
        String current=host.getPackageManager().getPackageInfo(host.getPackageName(),0).versionName;
        String[] a=current.split("\\."),b=next.split("\\.");
        for(int i=0;i<3;i++){
            int diff=Integer.parseInt(b[i])-Integer.parseInt(a[i]);
            if(diff>0)break;
            if(diff<0||i==2)return "current";
        }
        name="Together-"+next+"-android.apk";
        JSONArray assets=data.getJSONArray("assets");
        for(int i=0;i<assets.length();i++){
            JSONObject file=assets.getJSONObject(i);
            if(!name.equals(file.getString("name")))continue;
            size=file.getInt("size");
            String digest=file.getString("digest");
            if(size<=0||size>67108864||!digest.matches("sha256:[0-9a-f]{64}"))throw new IOException();
            hash=digest.substring(7);
            return next;
        }
        throw new IOException();
    }
    private Uri download(ContentResolver files)throws Exception{
        ContentValues props=new ContentValues();
        props.put(MediaStore.MediaColumns.DISPLAY_NAME,name);
        props.put(MediaStore.MediaColumns.MIME_TYPE,APK);
        props.put(MediaStore.MediaColumns.IS_PENDING,1);
        Uri file=files.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,props);
        if(file==null)throw new IOException();
        try{
            MessageDigest sha=MessageDigest.getInstance("SHA-256");
            int total=0;
            try(InputStream in=open("https://github.com/"+REPO+"/releases/download/v"+next+"/"+name);
                OutputStream out=files.openOutputStream(file)){
                byte[] buf=new byte[32768];
                for(int n;(n=in.read(buf))!=-1;){
                    if((total+=n)>size)throw new IOException();
                    sha.update(buf,0,n);
                    out.write(buf,0,n);
                }
            }
            StringBuilder actual=new StringBuilder();
            for(byte b:sha.digest())actual.append(String.format(Locale.ROOT,"%02x",b&255));
            if(total!=size||!actual.toString().equals(hash))throw new IOException();
            props.clear();
            props.put(MediaStore.MediaColumns.IS_PENDING,0);
            if(files.update(file,props,null,null)!=1)throw new IOException();
            return file;
        }catch(Exception e){files.delete(file,null,null);throw e;}
    }
}

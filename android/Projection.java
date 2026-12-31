package app.together.call;

import android.app.*;
import android.content.*;
import android.graphics.*;
import android.hardware.display.*;
import android.media.*;
import android.media.projection.*;
import android.os.*;
import android.util.*;
import java.io.ByteArrayOutputStream;
import java.util.concurrent.atomic.AtomicReference;

public final class Projection extends Service {
    static volatile Projection current;
    final AtomicReference<String> image=new AtomicReference<>("");
    private final ByteArrayOutputStream samples=new ByteArrayOutputStream();
    private MediaProjection session;
    private VirtualDisplay display;
    private ImageReader reader;
    private AudioRecord audio;
    private HandlerThread encoder;
    private ResultReceiver cb;
    private long lastFrame;
    private Bitmap pixels;
    public IBinder onBind(Intent i){return null;}
    @Override public int onStartCommand(Intent i,int flags,int startId){
        cb=i.getParcelableExtra("cb");
        try{
            NotificationManager manager=getSystemService(NotificationManager.class);
            manager.createNotificationChannel(new NotificationChannel("share","屏幕共享",NotificationManager.IMPORTANCE_LOW));
            PendingIntent launch=PendingIntent.getActivity(this,0,new Intent(this,Main.class),PendingIntent.FLAG_IMMUTABLE);
            startForeground(7,new Notification.Builder(this,"share").setSmallIcon(getApplicationInfo().icon)
                .setContentTitle("Together 正在共享屏幕").setContentText("点按返回通话并停止共享")
                .setContentIntent(launch).setOngoing(true).build());
            Intent consent=i.getParcelableExtra("grant");
            session=getSystemService(MediaProjectionManager.class).getMediaProjection(Activity.RESULT_OK,consent);
            session.registerCallback(new MediaProjection.Callback(){
                @Override public void onStop(){stopSelf();}
            },new Handler(getMainLooper()));
            DisplayMetrics m=getResources().getDisplayMetrics();
            float scale=Math.min(1f,1280f/Math.max(m.widthPixels,m.heightPixels));
            int w=Math.max(2,(int)(m.widthPixels*scale)&~1),h=Math.max(2,(int)(m.heightPixels*scale)&~1);
            encoder=new HandlerThread("Together screen");encoder.start();
            reader=ImageReader.newInstance(w,h,PixelFormat.RGBA_8888,2);
            reader.setOnImageAvailableListener(this::encode,new Handler(encoder.getLooper()));
            display=session.createVirtualDisplay("Together",w,h,m.densityDpi,DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                reader.getSurface(),null,null);
            current=this;
            if(i.getBooleanExtra("audio",false))startAudio();
            cb.send(audio==null?1:2,null);
        }catch(Exception e){stopSelf();}
        return START_NOT_STICKY;
    }
    private void encode(ImageReader input){
        try(Image frame=input.acquireLatestImage()){
            long now=SystemClock.elapsedRealtime();
            if(frame==null||now-lastFrame<90||!image.get().isEmpty())return;
            lastFrame=now;
            Image.Plane p=frame.getPlanes()[0];
            int padded=p.getRowStride()/p.getPixelStride();
            if(pixels==null)pixels=Bitmap.createBitmap(padded,frame.getHeight(),Bitmap.Config.ARGB_8888);
            pixels.copyPixelsFromBuffer(p.getBuffer());
            Bitmap crop=Bitmap.createBitmap(pixels,0,0,frame.getWidth(),frame.getHeight());
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            crop.compress(Bitmap.CompressFormat.JPEG,78,bytes);
            if(crop!=pixels)crop.recycle();
            image.set(Base64.encodeToString(bytes.toByteArray(),Base64.NO_WRAP));
        }catch(RuntimeException e){if(current==this)stopSelf();}
    }
    private void startAudio(){
        try{
            AudioPlaybackCaptureConfiguration config=new AudioPlaybackCaptureConfiguration.Builder(session)
                .addMatchingUsage(AudioAttributes.USAGE_MEDIA).addMatchingUsage(AudioAttributes.USAGE_GAME)
                .excludeUid(android.os.Process.myUid()).build();
            AudioFormat format=new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setSampleRate(48000).setChannelMask(AudioFormat.CHANNEL_IN_MONO).build();
            audio=new AudioRecord.Builder().setAudioFormat(format).setBufferSizeInBytes(19200)
                .setAudioPlaybackCaptureConfig(config).build();
            audio.startRecording();
            AudioRecord source=audio;
            new Thread(()->{
                byte[] buffer=new byte[1920];
                while(current==this){
                    int count=source.read(buffer,0,buffer.length);
                    if(count<=0)break;
                    synchronized(samples){
                        if(samples.size()>14400)samples.reset();
                        samples.write(buffer,0,count);
                    }
                }
            },"Together audio").start();
        }catch(Exception e){if(audio!=null)audio.release();audio=null;}
    }
    String readAudio(){
        synchronized(samples){
            String s=Base64.encodeToString(samples.toByteArray(),Base64.NO_WRAP);
            samples.reset();return s;
        }
    }
    @Override public void onDestroy(){
        current=null;
        if(audio!=null){try{audio.stop();}catch(Exception ignored){}audio.release();}
        if(display!=null)display.release();
        if(reader!=null)reader.close();
        if(encoder!=null)encoder.quitSafely();
        if(session!=null)session.stop();
        if(cb!=null)cb.send(0,null);
        super.onDestroy();
    }
}

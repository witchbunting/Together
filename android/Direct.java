package app.together.call;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import java.util.function.Consumer;

final class Direct {
    static final int PORT=47683,LIMIT=196608;
    private volatile ServerSocket listener;
    private final Semaphore slots=new Semaphore(8);
    static String read(Socket socket)throws IOException{
        socket.setSoTimeout(4500);
        InputStream input=socket.getInputStream();
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] buf=new byte[4096];
        long until=android.os.SystemClock.elapsedRealtime()+6000;
        while(out.size()<LIMIT&&android.os.SystemClock.elapsedRealtime()<until){
            int n=input.read(buf);if(n<0)break;
            for(int i=0;i<n;i++)if(buf[i]==10){
                out.write(buf,0,i);if(out.size()>LIMIT)throw new IOException();
                return out.toString("US-ASCII");
            }
            out.write(buf,0,n);
        }
        throw new IOException();
    }
    static void write(Socket s,String msg)throws IOException{
        s.getOutputStream().write((msg+"\n").getBytes(StandardCharsets.US_ASCII));
    }
    static String exchange(String packet)throws IOException{
        int i=packet.indexOf(' ');
        if(i<1||i>45)throw new IOException();
        InetAddress ip=android.net.InetAddresses.parseNumericAddress(packet.substring(0,i));
        if(ip.isLoopbackAddress())throw new IOException();
        try(Socket s=new Socket()){
            s.connect(new InetSocketAddress(ip,PORT),4500);
            write(s,packet.substring(i+1));
            return read(s);
        }
    }
    synchronized void close(){
        if(listener!=null)try{listener.close();}catch(IOException ignored){}
        listener=null;
    }
    synchronized void listen(String packet,Consumer<String> emit)throws IOException{
        if(packet.indexOf('.')!=46)throw new IOException();
        close();
        String token=packet.substring(0,46),offer=packet.substring(47);
        ServerSocket server=new ServerSocket();
        server.setReuseAddress(true);
        try{server.bind(new InetSocketAddress(PORT),8);}catch(IOException e){server.close();throw e;}
        listener=server;
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(()->{
            synchronized(this){if(listener==server)close();}
        },600000);
        new Thread(()->{
            try{
                while(!server.isClosed()){
                    Socket socket=server.accept();
                    if(!slots.tryAcquire()){socket.close();continue;}
                    new Thread(()->{
                        try(Socket s=socket){
                            String msg=read(s);
                            if(server!=listener)return;
                            if(token.equals(msg))write(s,offer);
                            else if(msg.startsWith(token+".")){write(s,"ok");emit.accept(msg.substring(47));}
                        }catch(Exception ignored){}finally{slots.release();}
                    },"Together exchange").start();
                }
            }catch(IOException ignored){}finally{synchronized(this){if(listener==server)close();}}
        },"Together invitation").start();
    }
}

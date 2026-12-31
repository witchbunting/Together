using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

// One short, bounded line per connection. All SDP is encrypted in the renderer.
sealed class Direct : IDisposable {
    const int Port=47683, Limit=196608;
    TcpListener listener;
    System.Threading.Timer expiry;
    readonly object gate=new object();
    readonly SemaphoreSlim slots=new SemaphoreSlim(8);
    static void Write(TcpClient socket,string text){
        byte[] data=Encoding.ASCII.GetBytes(text+"\n");
        socket.GetStream().Write(data,0,data.Length);
    }
    static string Read(TcpClient client){
        byte[] data=new byte[4096];
        StringBuilder result=new StringBuilder();
        var start=System.Diagnostics.Stopwatch.StartNew();
        while(result.Length<Limit && start.ElapsedMilliseconds<6000){
            int n=client.GetStream().Read(data,0,data.Length);
            if(n<=0)break;
            int end=Array.IndexOf(data,(byte)10,0,n);
            result.Append(Encoding.ASCII.GetString(data,0,end<0?n:end));
            if(end>=0 && result.Length<=Limit)return result.ToString();
        }
        throw new IOException();
    }
    public string Exchange(string text){
        int i=text.IndexOf(' ');
        IPAddress ip;
        if(i<1||i>45||!IPAddress.TryParse(text.Substring(0,i),out ip)||IPAddress.IsLoopback(ip))throw new IOException();
        using(var c=new TcpClient(ip.AddressFamily)){
            c.SendTimeout=4000;c.ReceiveTimeout=5000;
            var pending=c.ConnectAsync(ip,Port);
            if(!pending.Wait(4500))throw new IOException();
            Write(c,text.Substring(i+1));
            return Read(c);
        }
    }
    public void Listen(string packet,Action<string> emit){
        if(packet.IndexOf('.')!=46)throw new IOException();
        lock(gate){
            Dispose();
            TcpListener l;
            if(Socket.OSSupportsIPv6){
                l=new TcpListener(IPAddress.IPv6Any,Port);
                l.Server.DualMode=true;
            }else l=new TcpListener(IPAddress.Any,Port);
            l.ExclusiveAddressUse=true;
            try{l.Start(8);}catch{l.Stop();throw;}
            listener=l;
            expiry=new System.Threading.Timer(_=>{lock(gate){if(listener==l)Dispose();}},null,600000,Timeout.Infinite);
            Accept(l,packet.Substring(0,46),packet.Substring(47),emit);
        }
    }
    async void Accept(TcpListener l,string token,string offer,Action<string> emit){
        try{
            while(true){
                var client=await l.AcceptTcpClientAsync().ConfigureAwait(false);
                if(!slots.Wait(0)){client.Close();continue;}
                ThreadPool.QueueUserWorkItem(_=>{
                    using(client){
                        try{
                            client.ReceiveTimeout=4000;client.SendTimeout=4000;
                            var msg=Read(client);
                            lock(gate){if(l!=listener)return;}
                            if(msg==token)Write(client,offer);
                            else if(msg.StartsWith(token+".",StringComparison.Ordinal)){
                                Write(client,"ok");
                                emit(msg.Substring(47));
                            }
                        }catch(Exception){}finally{slots.Release();}
                    }
                });
            }
        }catch(Exception){lock(gate){if(listener==l)Dispose();}}
    }
    public void Dispose(){
        lock(gate){
            if(expiry!=null)expiry.Dispose();
            if(listener!=null)listener.Stop();
            listener=null;expiry=null;
        }
    }
}

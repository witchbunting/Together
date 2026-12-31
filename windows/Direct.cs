using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

// One short, bounded line per connection. All SDP is encrypted in the renderer.
sealed class Direct : IDisposable {
    const int Port=47683, Limit=196608;
    static readonly Regex TokenRe=new Regex(@"^TG1[A-Za-z0-9_-]{43}\z");
    sealed class PendingReply {
        public string State;
        public long Until;
    }
    TcpListener listener;
    System.Threading.Timer expiry;
    readonly object gate=new object();
    readonly SemaphoreSlim slots=new SemaphoreSlim(8);
    readonly HashSet<string> tokens=new HashSet<string>();
    readonly Dictionary<string,PendingReply> pending=new Dictionary<string,PendingReply>();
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
    static TcpListener Bind(){
        TcpListener l;
        if(Socket.OSSupportsIPv6){
            l=new TcpListener(IPAddress.IPv6Any,Port);
            l.Server.DualMode=true;
        }else l=new TcpListener(IPAddress.Any,Port);
        l.ExclusiveAddressUse=true;
        try{l.Start(8);}catch{l.Stop();throw;}
        return l;
    }
    static long NowMs(){
        return DateTime.UtcNow.Ticks/TimeSpan.TicksPerMillisecond;
    }
    public string Exchange(string text){
        int i=text.IndexOf(' ');
        IPAddress ip;
        if(i<1||i>45||!IPAddress.TryParse(text.Substring(0,i),out ip)||IPAddress.IsLoopback(ip))throw new IOException();
        using(var c=new TcpClient(ip.AddressFamily)){
            c.SendTimeout=4000;c.ReceiveTimeout=5000;
            var pendingConnect=c.ConnectAsync(ip,Port);
            if(!pendingConnect.Wait(4500))throw new IOException();
            Write(c,text.Substring(i+1));
            return Read(c);
        }
    }
    public void Reply(string data){
        if(data.Length<49||data[46]!='.')throw new IOException();
        string token=data.Substring(0,46),rest=data.Substring(47);
        if(rest!="NO"&&!rest.StartsWith("ANS.",StringComparison.Ordinal))throw new IOException();
        lock(gate){
            if(!tokens.Contains(token))throw new IOException();
            pending[token]=new PendingReply{State=rest,Until=NowMs()+90000};
        }
    }
    public void Standby(string list,Action<string> emit){
        string[] parts=list.Split(',');
        if(parts.Length<1||parts.Length>12)throw new IOException();
        foreach(var t in parts)if(!TokenRe.IsMatch(t))throw new IOException();
        lock(gate){
            Dispose();
            var l=Bind();
            listener=l;
            foreach(var t in parts)tokens.Add(t);
            AcceptStandby(l,emit);
        }
    }
    async void AcceptStandby(TcpListener l,Action<string> emit){
        try{
            while(true){
                var client=await l.AcceptTcpClientAsync().ConfigureAwait(false);
                if(!slots.Wait(0)){client.Close();continue;}
                ThreadPool.QueueUserWorkItem(_=>{
                    using(client){
                        try{
                            client.ReceiveTimeout=4000;client.SendTimeout=4000;
                            var msg=Read(client);
                            if(msg.StartsWith("REQ.",StringComparison.Ordinal)&&msg.Length>51&&msg[50]=='.'){
                                string token=msg.Substring(4,46);
                                lock(gate){
                                    if(l!=listener||!tokens.Contains(token))return;
                                    pending[token]=new PendingReply{State="WAIT",Until=NowMs()+90000};
                                }
                                Write(client,"RING");
                                emit(msg);
                            }else if(msg.StartsWith("POLL.",StringComparison.Ordinal)&&msg.Length==51){
                                string token=msg.Substring(5);
                                string reply="NONE";
                                lock(gate){
                                    if(l!=listener||!tokens.Contains(token))return;
                                    PendingReply entry;
                                    if(pending.TryGetValue(token,out entry)){
                                        if(entry.Until<NowMs())pending.Remove(token);
                                        else{
                                            reply=entry.State;
                                            if(reply=="NO"||reply.StartsWith("ANS.",StringComparison.Ordinal))pending.Remove(token);
                                        }
                                    }
                                }
                                Write(client,reply);
                            }
                        }catch(Exception){}finally{slots.Release();}
                    }
                });
            }
        }catch(Exception){lock(gate){if(listener==l)Dispose();}}
    }
    public void Listen(string packet,Action<string> emit){
        if(packet.IndexOf('.')!=46)throw new IOException();
        lock(gate){
            Dispose();
            var l=Bind();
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
            tokens.Clear();pending.Clear();
        }
    }
}

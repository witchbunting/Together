using System;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Diagnostics;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

// Only the native host selects GitHub assets. The page supplies a version, never a URL.
sealed class ReleaseUpdate {
    const string Repo="witchbunting/Together";
    sealed class Release {
        public string tag_name {get;set;}
        public bool draft {get;set;}
        public bool prerelease {get;set;}
        public Asset[] assets {get;set;}
    }
    sealed class Asset {
        public string name {get;set;}
        public string digest {get;set;}
        public int size {get;set;}
    }
    sealed class Client:WebClient {
        protected override WebRequest GetWebRequest(Uri uri){
            var request=(HttpWebRequest)base.GetWebRequest(uri);
            request.Timeout=30000;
            request.ReadWriteTimeout=30000;
            return request;
        }
    }
    bool busy;
    Asset selected;
    string next;
    public async Task<string> Run(string command){
        if(busy)throw new InvalidOperationException();
        busy=true;
        try{
            return await Task.Run(()=>Fetch(command));
        }finally{busy=false;}
    }
    string Fetch(string command){
        // The standalone .NET Framework compiler may target legacy TLS defaults.
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        using(var client=new Client()){
            client.CachePolicy=new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
            client.Headers["User-Agent"]="Together-Windows";
            if(command=="check"){
                selected=null;
                var data=client.DownloadString("https://github.com/"+Repo+"/releases/latest/download/update.json");
                var release=new JavaScriptSerializer().Deserialize<Release>(data);
                if(release.draft||release.prerelease||!Regex.IsMatch(release.tag_name,@"^v(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){2}\z"))throw new InvalidDataException();
                next=release.tag_name.Substring(1);
                if(new Version(next)<=Program.Self.GetName().Version)return "current";
                var name="Together-"+next+"-x64.exe";
                var candidate=Array.Find(release.assets,a=>a.name==name);
                if(candidate==null||candidate.size<=0||candidate.size>32*1024*1024||
                    !Regex.IsMatch(candidate.digest,@"^sha256:[0-9a-f]{64}\z"))throw new InvalidDataException();
                selected=candidate;
                return next;
            }
            if(selected==null||command!="install:"+next)throw new InvalidOperationException();
            var target=Path.Combine(Path.GetDirectoryName(Program.Self.Location),selected.name);
            var tmp=target+"."+Guid.NewGuid().ToString("N")+".tmp";
            try{
                if(!File.Exists(target)){
                    client.DownloadFile("https://github.com/"+Repo+"/releases/download/v"+next+"/"+selected.name,tmp);
                    Verify(tmp);
                    File.Move(tmp,target);
                }
                using(var stream=File.Open(target,FileMode.Open,FileAccess.Read,FileShare.Read)){
                    Verify(target);
                    Process.Start(new ProcessStartInfo(target){UseShellExecute=false});
                }
                return "started";
            }finally{if(File.Exists(tmp))File.Delete(tmp);}
        }
    }
    void Verify(string file){
        using(var stream=File.OpenRead(file))
        using(var hash=SHA256.Create()){
            if(stream.Length!=selected.size||"sha256:"+BitConverter.ToString(hash.ComputeHash(stream)).Replace("-","").ToLowerInvariant()!=selected.digest)
                throw new InvalidDataException();
        }
    }
}

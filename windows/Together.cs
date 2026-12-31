using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyProduct("Together")]
[assembly: AssemblyTitle("Together")]
[assembly: AssemblyVersion("0.5.3.0")]

static class Program {
    internal static readonly Assembly Self = Assembly.GetExecutingAssembly();
    internal static readonly string Home = Path.Combine(Environment.GetFolderPath(
        Environment.SpecialFolder.LocalApplicationData), "Together", "Lite");
    internal static byte[] Resource(string name) {
        using (var stream = Self.GetManifestResourceStream(name))
        using (var output = new MemoryStream()) {
            stream.CopyTo(output);
            return output.ToArray();
        }
    }

    [STAThread]
    static void Main() {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        AppDomain.CurrentDomain.AssemblyResolve += (sender, args) => {
            var name = new AssemblyName(args.Name).Name;
            if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms")
                return null;
            return Assembly.Load(Resource(name+".dll"));
        };
        try {
            Directory.CreateDirectory(Home);
            Application.Run(new TogetherWindow());
        } catch (Exception e) { Failure(e); }
    }
    internal static void Failure(Exception e) {
        MessageBox.Show("启动失败，请检查 Microsoft Edge WebView2 运行时，或使用自带运行环境的 Together 版。\n"+e.Message,
            "Together", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }
}

sealed class TogetherWindow : Form {
    const string Origin = "https://together.invalid/";
    const string Entry = Origin+"index.html";
    readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength=20000000 };

    public TogetherWindow() {
        Text = "Together";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.White;
        AutoScaleMode = AutoScaleMode.Dpi;
        var scale = CreateGraphics();
        var factor = scale.DpiX/96f;
        scale.Dispose();
        var bounds = Screen.PrimaryScreen.WorkingArea;
        MinimumSize = new Size((int)(640*factor),(int)(510*factor));
        ClientSize = new Size(Math.Min(bounds.Width-40,(int)(1030*factor)),Math.Min(bounds.Height-80,(int)(690*factor)));
        Controls.Add(view);
        Shown += Initialize;
    }
    // Only the signed native loader needs a file. Managed libraries and UI stay embedded.
    static void PrepareLoader() {
        byte[] bytes=Program.Resource("WebView2Loader.dll");
        string hash;
        using (var sha=SHA256.Create()) hash=BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-","");
        var folder=Path.Combine(Program.Home,hash);
        Directory.CreateDirectory(folder);
        var file=Path.Combine(folder,"WebView2Loader.dll");
        if(!File.Exists(file)){
            var temp=Path.Combine(folder,Guid.NewGuid().ToString("N")+".tmp");
            File.WriteAllBytes(temp,bytes);
            try { File.Move(temp,file); }
            catch(IOException){ if(!File.Exists(file))throw; File.Delete(temp); }
        }
        using(var sha=SHA256.Create()) if(BitConverter.ToString(sha.ComputeHash(File.ReadAllBytes(file))).Replace("-","")!=hash)
            throw new IOException("WebView2 加载器校验失败。");
        CoreWebView2Environment.SetLoaderDllFolderPath(folder);
    }

    async void Initialize(object sender, EventArgs args) {
        try {
            PrepareLoader();
            var options = new CoreWebView2EnvironmentOptions(
                "--disable-features=WebRtcHideLocalIpsWithMdns --disable-background-networking --disable-sync --autoplay-policy=no-user-gesture-required --disable-backgrounding-occluded-windows");
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Program.Home,"Profile"),options);
            await view.EnsureCoreWebView2Async(env);
            var core=view.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.AreHostObjectsAllowed=false;
            core.Settings.IsStatusBarEnabled=false;
            core.Settings.IsZoomControlEnabled=false;
            core.Settings.IsPasswordAutosaveEnabled=false;
            core.Settings.IsGeneralAutofillEnabled=false;
            core.NewWindowRequested+=(s,e)=>e.Handled=true;
            core.NavigationStarting+=(s,e)=>{e.Cancel=e.Uri!=Entry;if(!e.Cancel){direct.Dispose();CloseMovie();}};
            core.DownloadStarting+=(s,e)=>e.Cancel=true;
            core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
            core.WebResourceRequested+=(s,e)=>{
                var uri=e.Request.Uri;
                string key=uri.StartsWith(Origin,StringComparison.Ordinal)?uri.Substring(Origin.Length):"";
                string mime=key=="index.html"?"text/html":key.EndsWith(".js")?"text/javascript":key.EndsWith(".css")?"text/css":null;
                var stream=mime==null?null:Program.Self.GetManifestResourceStream("ui/"+key);
                e.Response=stream==null?env.CreateWebResourceResponse(null,404,"Missing",""):
                    env.CreateWebResourceResponse(stream,200,"OK","Content-Type: "+mime+"; charset=utf-8\r\nCache-Control: no-store");
            };
            core.PermissionRequested+=(s,e)=>{
                var p=e.PermissionKind;
                bool allowed=e.Uri.StartsWith(Origin,StringComparison.Ordinal) && core.Source==Entry &&
                   (p==CoreWebView2PermissionKind.Camera||p==CoreWebView2PermissionKind.Microphone||
                    p.ToString()=="LocalNetworkAccess"||p.ToString()=="LocalNetwork");
                e.SavesInProfile=false;
                e.State=allowed?CoreWebView2PermissionState.Allow:CoreWebView2PermissionState.Deny;
            };
            core.WebMessageReceived+=(s,e)=>{
                if(e.Source!=Entry||core.Source!=Entry)return;
                var message=e.WebMessageAsJson;
                BeginInvoke((Action)(()=>HandleRequest(message)));
            };
            core.Navigate(Entry);
        } catch(Exception e){ if(!IsDisposed){Program.Failure(e);Close();} }
    }

    WebView2 web;
    void CloseMovie(){
        var old=web;web=null;
        if(old!=null){Controls.Remove(old);old.Dispose();}
    }
    async System.Threading.Tasks.Task<string> Player(string command){
        if(command.Length>100)throw new ArgumentException();
        if(command=="close"){CloseMovie();return "ok";}
        var match=System.Text.RegularExpressions.Regex.Match(command,@"^open:(BV[A-Za-z0-9]{10}):([1-9][0-9]{0,3}):([0-9]{1,6})\z");
        if(match.Success){
            CloseMovie();
            var pane=web=new WebView2{Visible=false,Size=new Size(1,1),DefaultBackgroundColor=Color.Black};
            Controls.Add(pane);
            pane.BringToFront();
            pane.KeyDown+=(s,e)=>{
                if(e.KeyCode==Keys.Escape)BeginInvoke((Action)(()=>Post(new{escape=true})));
            };
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Program.Home,"VideoProfile"),new CoreWebView2EnvironmentOptions("--disable-features=WebRtcHideLocalIpsWithMdns --disable-background-networking --disable-sync --autoplay-policy=no-user-gesture-required --disable-backgrounding-occluded-windows"));
            if(pane!=web)return "closed";
            await pane.EnsureCoreWebView2Async(env);
            if(pane!=web)return "closed";
            var core=pane.CoreWebView2;
            core.Settings.AreHostObjectsAllowed=false;
            core.Settings.IsWebMessageEnabled=false;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.IsPasswordAutosaveEnabled=false;
            core.Settings.IsGeneralAutofillEnabled=false;
            core.NewWindowRequested+=(s,e)=>e.Handled=true;
            core.PermissionRequested+=(s,e)=>{e.SavesInProfile=false;e.State=CoreWebView2PermissionState.Deny;};
            core.DownloadStarting+=(s,e)=>e.Cancel=true;
            string url="https://player.bilibili.com/player.html?bvid="+match.Groups[1].Value+"&p="+match.Groups[2].Value+"&t="+match.Groups[3].Value+"&autoplay=1&muted=0&danmaku=0";
            core.NavigationStarting+=(s,e)=>e.Cancel=e.Uri!=url;
            core.Navigate(url);
            return "ok";
        }
        if(web==null||web.IsDisposed)return "closed";
        var rect=System.Text.RegularExpressions.Regex.Match(command,@"^rect:([0-9]{1,5}),([0-9]{1,5}),([0-9]{1,5}),([0-9]{1,5})(?:,([0-9]{1,5}),([0-9]{1,5}),([0-9]{1,5}),([0-9]{1,5}))?\z");
        if(rect.Success){
            var box=new Rectangle(int.Parse(rect.Groups[1].Value),int.Parse(rect.Groups[2].Value),
                int.Parse(rect.Groups[3].Value),int.Parse(rect.Groups[4].Value));
            var show=box.Width>0&&box.Height>0&&box.Right<=ClientSize.Width+1&&box.Bottom<=ClientSize.Height+1;
            if(show){
                if(web.Bounds!=box)web.Bounds=box;
                // Leave the camera and pointer input with the call WebView.
                if(rect.Groups[5].Success){
                    var region=new Region(new Rectangle(Point.Empty,box.Size));
                    int x=int.Parse(rect.Groups[5].Value),y=int.Parse(rect.Groups[6].Value);
                    int w=int.Parse(rect.Groups[7].Value),h=int.Parse(rect.Groups[8].Value);
                    int d=Math.Min(Math.Min(w,h),(int)Math.Round(24*web.ZoomFactor*web.DeviceDpi/96.0));
                    if(d>0)using(var path=new System.Drawing.Drawing2D.GraphicsPath()){
                        path.AddArc(x,y,d,d,180,90);path.AddArc(x+w-d,y,d,d,270,90);
                        path.AddArc(x+w-d,y+h-d,d,d,0,90);path.AddArc(x,y+h-d,d,d,90,90);
                        path.CloseFigure();
                        using(var hole=new Region(path))region.Exclude(hole);
                    }
                    web.Region=region;
                }else web.Region=null;
            }
            web.Visible=show;
            return "ok";
        }
        if(!System.Text.RegularExpressions.Regex.IsMatch(command,@"^(read|play|pause|sync:[0-9.]+,[0-9.]+,[01])\z"))throw new ArgumentException();
        if(web.CoreWebView2==null)return "null";
        return await web.CoreWebView2.ExecuteScriptAsync(System.Text.Encoding.UTF8.GetString(Program.Resource("control.js"))+"("+json.Serialize(command)+")");
    }
    readonly ReleaseUpdate update=new ReleaseUpdate();
    readonly Direct direct=new Direct();
    protected override void OnFormClosed(FormClosedEventArgs args){
        direct.Dispose();CloseMovie();base.OnFormClosed(args);
    }
    void Post(object payload){
        if(!view.IsDisposed && !IsDisposed && view.CoreWebView2!=null && view.CoreWebView2.Source==Entry)
            view.CoreWebView2.PostWebMessageAsJson(json.Serialize(payload));
    }
    async void HandleRequest(string message) {
        if(view.IsDisposed||view.CoreWebView2.Source!=Entry)return;
        int id=0;
        bool ok=false, saved=false;
        try{
            var data=json.Deserialize<Dictionary<string,object>>(message);
            id=(int)data["id"];
            var kind=(string)data["kind"];
            var value=(string)data["value"];
            if(kind=="update"){
                var result=await update.Run(value);
                Post(new{id,ok=true,result});
                if(result=="started")Close();
                return;
            }
            if(kind=="player"){
                string state=await Player(value);
                Post(new{id,ok=true,result=state});return;
            }
            if(kind=="listen"||kind=="close"||kind=="exchange"){
                if(value.Length>196608||value.Contains("\n")||value.Contains("\r"))throw new ArgumentException();
                string result="ok";
                if(kind=="close")direct.Dispose();
                else if(kind=="listen")direct.Listen(value,answer=>{
                    if(!IsDisposed)BeginInvoke((Action)(()=>Post(new{answer})));
                });
                else result=await System.Threading.Tasks.Task.Run(()=>direct.Exchange(value));
                Post(new{id,ok=true,result});return;
            }
            if(value.Length>(kind=="diagnostics"?16000000:131072))throw new ArgumentException();
            if(kind=="copy"){ Clipboard.SetText(value);ok=true; }
            else if(kind=="signal"||kind=="diagnostics"){
                using(var save=new SaveFileDialog()){
                    save.DefaultExt="json";
                    save.Filter="JSON (*.json)|*.json";
                    save.FileName="Together-"+DateTime.Now.ToString("yyyyMMdd-HHmmss")+"."+kind+".json";
                    if(save.ShowDialog(this)==DialogResult.OK){
                        if(!save.FileName.EndsWith(".json",StringComparison.OrdinalIgnoreCase))throw new ArgumentException();
                        File.WriteAllText(save.FileName,value,new System.Text.UTF8Encoding(false));
                        saved=true;
                    }
                    ok=true;
                }
            }
        } catch(Exception) { ok=false; }
        Post(new{id,ok,saved});
    }
}

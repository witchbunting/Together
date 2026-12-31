using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

static class BiliAccount {
    const string Login = "https://passport.bilibili.com/login";
    const string Site = "https://www.bilibili.com/";
    static readonly string[] AuthKeys = new[] { "SESSDATA", "DedeUserID", "DedeUserID__ckMd5", "bili_jct", "buvid3" };
    static readonly Regex CookieValue = new Regex(@"^[\x21-\x3a\x3c-\x7e]{1,512}\z");
    static readonly Regex VideoPath = new Regex(@"^/video/BV[A-Za-z0-9]{10}/?\z");
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 8192 };
    static readonly SemaphoreSlim Gate = new SemaphoreSlim(1, 1);
    static bool interactiveBusy;

    internal static async Task<CoreWebView2> Prepare(WebView2 pane) {
        var env = await CoreWebView2Environment.CreateAsync(
            null,
            Path.Combine(Program.Home, "VideoProfile"),
            new CoreWebView2EnvironmentOptions("--disable-features=WebRtcHideLocalIpsWithMdns --disable-background-networking --disable-sync --autoplay-policy=no-user-gesture-required --disable-backgrounding-occluded-windows"));
        if (pane.IsDisposed) throw new ObjectDisposedException("player");
        await pane.EnsureCoreWebView2Async(env);
        var core = pane.CoreWebView2;
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.IsWebMessageEnabled = false;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.IsPasswordAutosaveEnabled = false;
        core.Settings.IsGeneralAutofillEnabled = false;
        core.NewWindowRequested += (s, e) => e.Handled = true;
        core.PermissionRequested += (s, e) => { e.SavesInProfile = false; e.State = CoreWebView2PermissionState.Deny; };
        core.DownloadStarting += (s, e) => e.Cancel = true;
        return core;
    }

    internal static bool IsVideoUrl(string actual, string target) {
        if (string.IsNullOrEmpty(actual) || string.IsNullOrEmpty(target)) return false;
        if (actual == target) return true;
        Uri a, t;
        if (!Uri.TryCreate(actual, UriKind.Absolute, out a) || !Uri.TryCreate(target, UriKind.Absolute, out t))
            return false;
        if (t.Scheme == "https" && t.IsDefaultPort && t.Host == "www.bilibili.com" && VideoPath.IsMatch(t.AbsolutePath))
            return a.Scheme == "https" && a.IsDefaultPort && a.Host == "www.bilibili.com" &&
                a.AbsolutePath.TrimEnd('/') == t.AbsolutePath.TrimEnd('/');
        return false;
    }

    static bool IsAllowedKey(string key) {
        foreach (var k in AuthKeys) if (k == key) return true;
        return false;
    }

    internal static async Task<bool> IsSigned(CoreWebView2 core) {
        var list = await core.CookieManager.GetCookiesAsync(Site);
        return list.Exists(c => c.Name == "SESSDATA");
    }

    static async Task<string> State(CoreWebView2 core) {
        return (await IsSigned(core)) ? "signed" : "guest";
    }

    static async Task<string> ExportAuth(CoreWebView2 core) {
        var list = await core.CookieManager.GetCookiesAsync(Site);
        var dict = new Dictionary<string, string>();
        foreach (var c in list) {
            if (IsAllowedKey(c.Name) && CookieValue.IsMatch(c.Value)) dict[c.Name] = c.Value;
        }
        return dict.ContainsKey("SESSDATA") ? Json.Serialize(dict) : "";
    }

    static async Task<string> ImportAuth(CoreWebView2 core, string raw) {
        var parsed = Json.Deserialize<Dictionary<string, object>>(raw);
        if (parsed == null) throw new ArgumentException();
        var clean = new Dictionary<string, string>();
        foreach (var pair in parsed) {
            var val = pair.Value as string;
            if (!IsAllowedKey(pair.Key) || val == null || !CookieValue.IsMatch(val))
                throw new ArgumentException();
            clean[pair.Key] = val;
        }
        if (!clean.ContainsKey("SESSDATA")) throw new ArgumentException();
        var expires = DateTime.UtcNow.AddDays(180);
        foreach (var pair in clean) {
            var cookie = core.CookieManager.CreateCookie(pair.Key, pair.Value, ".bilibili.com", "/");
            cookie.IsSecure = true;
            cookie.IsHttpOnly = pair.Key == "SESSDATA";
            cookie.Expires = expires;
            core.CookieManager.AddOrUpdateCookie(cookie);
        }
        return await State(core);
    }

    static async Task<string> ExecuteCookieOp(CoreWebView2 core, string command) {
        if (command == "logout") {
            await core.Profile.ClearBrowsingDataAsync(
                CoreWebView2BrowsingDataKinds.Cookies |
                CoreWebView2BrowsingDataKinds.LocalStorage |
                CoreWebView2BrowsingDataKinds.IndexedDb);
            return await State(core);
        }
        if (command == "export-auth") return await ExportAuth(core);
        if (command.StartsWith("import-auth:")) return await ImportAuth(core, command.Substring(12));
        return await State(core);
    }

    internal static async Task<string> Run(Form owner, string command, CoreWebView2 existing) {
        if (command == "login") {
            if (interactiveBusy) throw new InvalidOperationException();
            interactiveBusy = true;
            string result = null;
            bool failed = false;
            try {
                using (var dialog = new Form { Text = "哔哩哔哩官方登录 · passport.bilibili.com", StartPosition = FormStartPosition.CenterParent, ShowInTaskbar = false, Size = new Size(1050, 720) })
                using (var pane = new WebView2 { Dock = DockStyle.Fill })
                using (var timer = new System.Windows.Forms.Timer { Interval = 900 }) {
                    dialog.Controls.Add(pane);
                    CoreWebView2 core = null;
                    timer.Tick += async (s, e) => {
                        timer.Stop();
                        try {
                            if (core != null && !pane.IsDisposed && !dialog.IsDisposed) {
                                string st = await State(core);
                                if (st == "signed" && !dialog.IsDisposed) { result = st; dialog.Close(); }
                                else if (dialog.Visible) timer.Start();
                            }
                        } catch { if (dialog.Visible) timer.Start(); }
                    };
                    dialog.Shown += async (s, e) => {
                        try {
                            core = await Prepare(pane);
                            if (dialog.IsDisposed || pane.IsDisposed) return;
                            core.NavigationStarting += (ns, ne) => {
                                Uri u;
                                ne.Cancel = !Uri.TryCreate(ne.Uri, UriKind.Absolute, out u) || u.Scheme != "https" || !u.IsDefaultPort ||
                                    (u.Host != "passport.bilibili.com" && u.Host != "www.bilibili.com");
                            };
                            core.NavigationCompleted += (ns, ne) => {
                                if (!ne.IsSuccess && ne.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) {
                                    failed = true;
                                    if (!dialog.IsDisposed) dialog.Close();
                                }
                            };
                            core.Navigate(Login);
                            timer.Start();
                        } catch {
                            failed = true;
                            if (!dialog.IsDisposed) dialog.Close();
                        }
                    };
                    dialog.ShowDialog(owner);
                    timer.Stop();
                    if (!failed && result == null && core != null && !pane.IsDisposed) {
                        try { result = await State(core); } catch {}
                    }
                }
            } finally {
                interactiveBusy = false;
            }
            if (failed) throw new IOException();
            return result != null ? result : await Run(owner, "account", existing);
        }
        await Gate.WaitAsync();
        try {
            if (existing != null) return await ExecuteCookieOp(existing, command);
            using (var dialog = new Form { ShowInTaskbar = false })
            using (var pane = new WebView2 { Dock = DockStyle.Fill }) {
                dialog.Controls.Add(pane);
                var handle = dialog.Handle;
                var core = await Prepare(pane);
                return await ExecuteCookieOp(core, command);
            }
        } finally {
            Gate.Release();
        }
    }
}

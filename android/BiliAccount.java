package app.together.call;

import android.app.Dialog;
import android.net.Uri;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.util.*;
import java.util.regex.Pattern;
import org.json.JSONObject;

final class BiliAccount {
    private static final String LOGIN = "https://passport.bilibili.com/login";
    private static final String SITE = "https://www.bilibili.com/";
    private static final Pattern SESSDATA = Pattern.compile("(?:^|;\\s*)SESSDATA=");
    private static final Pattern COOKIE_VAL = Pattern.compile("^[\\x21-\\x3a\\x3c-\\x7e]{1,512}$");
    private static final List<String> AUTH_KEYS = Arrays.asList("SESSDATA", "DedeUserID", "DedeUserID__ckMd5", "bili_jct", "buvid3");
    private final Main host;
    private Dialog login;

    BiliAccount(Main activity) { host = activity; }

    boolean isSigned() {
        String local = CookieManager.getInstance().getCookie(SITE);
        return local != null && SESSDATA.matcher(local).find();
    }

    private String state() {
        return isSigned() ? "signed" : "guest";
    }

    private String exportAuth() {
        String local = CookieManager.getInstance().getCookie(SITE);
        if (local == null) return "";
        JSONObject out = new JSONObject();
        try {
            for (String part : local.split(";")) {
                int eq = part.indexOf('=');
                if (eq <= 0) continue;
                String k = part.substring(0, eq).trim();
                String v = part.substring(eq + 1).trim();
                if (AUTH_KEYS.contains(k) && COOKIE_VAL.matcher(v).matches()) out.put(k, v);
            }
            return out.has("SESSDATA") ? out.toString() : "";
        } catch (Exception e) {
            return "";
        }
    }

    private String importAuth(String raw) {
        try {
            JSONObject obj = new JSONObject(raw);
            Iterator<String> keys = obj.keys();
            Map<String, String> clean = new LinkedHashMap<>();
            while (keys.hasNext()) {
                String k = keys.next();
                Object v = obj.get(k);
                if (!AUTH_KEYS.contains(k) || !(v instanceof String) || !COOKIE_VAL.matcher((String) v).matches())
                    return "error";
                clean.put(k, (String) v);
            }
            if (!clean.containsKey("SESSDATA")) return "error";
            CookieManager cm = CookieManager.getInstance();
            cm.setAcceptCookie(true);
            for (Map.Entry<String, String> entry : clean.entrySet()) {
                String header = entry.getKey() + "=" + entry.getValue()
                    + "; Domain=.bilibili.com; Path=/; Max-Age=15552000; Secure"
                    + (entry.getKey().equals("SESSDATA") ? "; HttpOnly" : "");
                cm.setCookie(SITE, header);
            }
            cm.flush();
            return state();
        } catch (Exception e) {
            return "error";
        }
    }

    private boolean allowed(Uri uri) {
        if (!"https".equals(uri.getScheme()) || (uri.getPort() != -1 && uri.getPort() != 443)) return false;
        String name = uri.getHost();
        return "passport.bilibili.com".equals(name) || "www.bilibili.com".equals(name) || "m.bilibili.com".equals(name);
    }

    void close() { if (login != null) login.dismiss(); }

    void run(int id, String command) {
        if (command.equals("account")) { host.reply(id, state()); return; }
        if (command.equals("export-auth")) { host.reply(id, exportAuth()); return; }
        if (command.startsWith("import-auth:")) { host.reply(id, importAuth(command.substring(12))); return; }
        if (login != null) { host.reply(id, "error"); return; }
        if (command.equals("logout")) {
            // The app UI uses local storage, not cookies. Only this app's WebViews are affected.
            CookieManager.getInstance().removeAllCookies(done -> {
                CookieManager.getInstance().flush();
                WebStorage.getInstance().deleteOrigin("https://www.bilibili.com");
                WebStorage.getInstance().deleteOrigin("https://passport.bilibili.com");
                host.reply(id, state());
            });
            return;
        }
        Dialog dialog = login = new Dialog(host, android.R.style.Theme_Material_Light_NoActionBar);
        LinearLayout panel = new LinearLayout(host);
        panel.setOrientation(LinearLayout.VERTICAL);
        Button back = new Button(host);
        back.setText("返回 Together   ·   哔哩哔哩官方登录");
        back.setOnClickListener(v -> dialog.dismiss());
        panel.addView(back);
        WebView page = new WebView(host);
        panel.addView(page, new LinearLayout.LayoutParams(-1, 0, 1));
        panel.setOnApplyWindowInsetsListener((v, i) -> {
            v.setPadding(i.getSystemWindowInsetLeft(), i.getSystemWindowInsetTop(), i.getSystemWindowInsetRight(), i.getSystemWindowInsetBottom());
            return i;
        });
        dialog.setContentView(panel);
        WebSettings prefs = page.getSettings();
        prefs.setJavaScriptEnabled(true);
        prefs.setDomStorageEnabled(true);
        prefs.setAllowFileAccess(false);
        prefs.setAllowContentAccess(false);
        prefs.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        page.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        page.setDownloadListener((u, a, c, m, l) -> {});
        boolean[] failed = {false};
        page.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest r) { r.deny(); }
        });
        page.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) {
                return r.isForMainFrame() ? !allowed(r.getUrl()) : !"https".equals(r.getUrl().getScheme());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!"https".equals(u.getScheme()) || "together.invalid".equals(u.getHost()) || (r.isForMainFrame() && !allowed(u)))
                    return new WebResourceResponse("text/plain", "UTF-8", null);
                return null;
            }
            @Override public void onReceivedError(WebView w, WebResourceRequest r, WebResourceError err) {
                if (r.isForMainFrame() && login == dialog && allowed(r.getUrl())) { failed[0] = true; dialog.dismiss(); }
            }
        });
        Runnable poll = new Runnable() {
            public void run() {
                if (login != dialog || !host.alive) return;
                if (isSigned()) dialog.dismiss();
                else page.postDelayed(this, 1000);
            }
        };
        dialog.setOnDismissListener(d -> {
            login = null;
            page.removeCallbacks(poll);
            panel.removeView(page);
            page.stopLoading();
            page.destroy();
            CookieManager.getInstance().flush();
            host.reply(id, failed[0] ? "error" : state());
        });
        dialog.show();
        page.loadUrl(LOGIN);
        page.postDelayed(poll, 1000);
    }
}

package app.raya;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Map;

/**
 * Two pages, one per tab: Home, from Raya's small online part, and Raya, from the Mac.
 * The pages themselves are inside this app; only what they say and hear goes over the network.
 */
public class Main extends Activity {
    static final int GROUND = 0xFF10181C, MIC = 1, FILES = 2;
    static final String NOWHERE = "https://raya.invalid";      // never looked up: its one page is in the app

    private FrameLayout frame;
    private WebView home, raya, shown;
    private PermissionRequest micAsk;
    private ValueCallback<Uri[]> files;

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("raya", MODE_PRIVATE); }

    /** https anywhere, or http to this phone itself (the cable). */
    static boolean address(String s) {
        return s != null && s.matches("https://[A-Za-z0-9.-]+(:\\d+)?|http://localhost(:\\d+)?");
    }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        var engine = WebView.getCurrentWebViewPackage();
        boolean knowsBars = engine != null && engine.versionName.matches("(14[4-9]|1[5-9]\\d|[2-9]\\d\\d)\\..*");   // older ones don't tell the page
        frame = new FrameLayout(this);
        frame.setBackgroundColor(GROUND);
        setContentView(frame);
        getWindow().setDecorFitsSystemWindows(false);
        frame.setOnApplyWindowInsetsListener((v, in) -> {
            // The wall fills the whole screen and the page keeps its text clear of the bars (env(safe-area-inset-*)).
            int edges = WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout();
            Insets bars = in.getInsets(edges), keys = in.getInsets(WindowInsets.Type.ime());
            if (!knowsBars) {
                v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, keys.bottom));
                return WindowInsets.CONSUMED;
            }
            v.setPadding(0, 0, 0, keys.bottom);
            if (keys.bottom == 0) return in;
            Insets top = Insets.of(bars.left, bars.top, bars.right, 0);
            return new WindowInsets.Builder().setInsets(WindowInsets.Type.systemBars(), top).build();
        });
        open(prefs(this).getString("tab", "home"));
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (!i.getBooleanExtra("changed", false)) return;
        drop(home); drop(raya);
        home = raya = shown = null;
        open(i.hasExtra("tab") ? i.getStringExtra("tab") : "home");
    }

    private void open(String tab) {
        boolean isHome = !"raya".equals(tab);
        WebView w = isHome ? home : raya;
        if (w == null) {
            String at = prefs(this).getString(isHome ? "home" : "mac", null);
            w = page(address(at) ? at : NOWHERE);
            if (isHome) home = w; else raya = w;
            String key = isHome ? Pair.once : null;
            Pair.once = isHome ? null : Pair.once;
            w.loadUrl(address(at) ? at + "/" + (key == null ? "" : "#k=" + key) : NOWHERE + "/" + (isHome ? "home" : "raya"));
        }
        if (shown != null && shown != w) {
            if (shown == raya) shown.evaluateJavascript("window.stopTalking && stopTalking()", null);   // never listen out of sight
            shown.setVisibility(View.GONE);
        }
        shown = w;
        w.setVisibility(View.VISIBLE);
        w.requestFocus();
        prefs(this).edit().putString("tab", isHome ? "home" : "raya").apply();
    }

    private void drop(WebView w) {
        if (w == null) return;
        frame.removeView(w);
        w.destroy();
    }

    private WebView page(String origin) {
        WebView w = new WebView(this);
        w.setBackgroundColor(GROUND);
        w.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(s.getUserAgentString() + " RayaApp/1");
        w.addJavascriptInterface(new Object() {
            @JavascriptInterface public void show(String tab) { runOnUiThread(() -> open(tab)); }
        }, "RayaApp");
        w.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return own(origin, r); }

            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (origin.equals(originOf(r.getUrl()))) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (ActivityNotFoundException ignored) {}
                return true;                             // anything else belongs in the browser
            }

            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                boolean wasHome = v == home, visible = v == shown;
                drop(v);
                if (wasHome) home = null; else raya = null;
                if (visible) { shown = null; open(wasHome ? "home" : "raya"); }
                return true;
            }
        });
        w.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest r) {
                boolean mic = r.getResources().length == 1 && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r.getResources()[0]);
                if (!mic || w != raya || w != shown || !origin.equals(originOf(r.getOrigin()))) { r.deny(); return; }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { r.grant(r.getResources()); return; }
                if (micAsk != null) micAsk.deny();
                micAsk = r;
                requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, MIC);
            }

            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
                if (files != null) files.onReceiveValue(null);
                files = done;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE)
                        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true), FILES);
                } catch (ActivityNotFoundException e) { files = null; return false; }
                return true;
            }
        });
        w.setDownloadListener((url, agent, disposition, type, length) -> {
            Uri u = Uri.parse(url);
            if (!origin.equals(originOf(u)) || u.getLastPathSegment() == null) return;
            getSystemService(DownloadManager.class).enqueue(new DownloadManager.Request(u).setTitle(u.getLastPathSegment())
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, u.getLastPathSegment()));
        });
        frame.addView(w, new FrameLayout.LayoutParams(-1, -1));
        return w;
    }

    private static String originOf(Uri u) { return u.getScheme() + "://" + u.getAuthority(); }

    /** The app's own copy of a page or one of its files. Anything else (null) goes to the network. */
    private WebResourceResponse own(String origin, WebResourceRequest r) {
        Uri u = r.getUrl();
        String path = u.getPath();
        if (!"GET".equals(r.getMethod()) || path == null || path.contains("..") || !origin.equals(originOf(u))) return null;
        boolean isHome = origin.equals(prefs(this).getString("home", null)), nowhere = origin.equals(NOWHERE);
        String file = nowhere && (path.equals("/home") || path.equals("/raya")) ? "setup.html"
            : path.startsWith("/static/app/") || path.startsWith("/static/img/") ? path.substring(1)
            : isHome ? (path.equals("/") ? "home/index.html" : path.equals("/page.js") || path.equals("/page.css") || path.equals("/manifest.webmanifest") ? "home" + path : null)
            : path.equals("/") ? "raya/app.html" : path.equals("/login") ? "raya/login.html"
            : path.equals("/static/crypto.js") ? "raya/crypto.js" : path.equals("/manifest.webmanifest") ? "raya/manifest.webmanifest" : null;
        if (file == null) return nowhere ? new WebResourceResponse("text/plain", "utf-8", 404, "Not found", Map.of(), new ByteArrayInputStream(new byte[0])) : null;
        String type = file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css"
            : file.endsWith(".png") ? "image/png" : file.endsWith(".ttf") ? "font/ttf" : "application/json";
        String policy = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'";
        try {
            return new WebResourceResponse(type, "utf-8", 200, "OK",
                isHome || nowhere ? Map.of("Content-Security-Policy", policy, "Referrer-Policy", "no-referrer", "Cache-Control", "no-store") : Map.of("Cache-Control", "no-store"),
                getAssets().open(file));
        } catch (IOException e) { return null; }
    }

    @Override public void onRequestPermissionsResult(int code, String[] what, int[] got) {
        if (code != MIC || micAsk == null) return;
        if (got.length > 0 && got[0] == PackageManager.PERMISSION_GRANTED) micAsk.grant(micAsk.getResources()); else micAsk.deny();
        micAsk = null;
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (code != FILES || files == null) return;
        Uri[] picked = null;
        if (result == RESULT_OK && data != null) {
            var many = data.getClipData();
            if (many != null) { picked = new Uri[many.getItemCount()]; for (int i = 0; i < picked.length; i++) picked[i] = many.getItemAt(i).getUri(); }
            else if (data.getData() != null) picked = new Uri[] { data.getData() };
        }
        files.onReceiveValue(picked);
        files = null;
    }

    @Override public void onBackPressed() {
        if (shown == raya && raya != null) open("home"); else moveTaskToBack(true);
    }

    @Override protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();             // the sign-in survives a restart of the phone
        for (WebView w : new WebView[] { home, raya }) if (w != null) w.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        for (WebView w : new WebView[] { home, raya }) if (w != null) w.onResume();
    }
    @Override protected void onDestroy() { drop(home); drop(raya); super.onDestroy(); }
}

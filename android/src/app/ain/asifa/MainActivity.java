package app.ain.asifa;

import android.app.Activity;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;

import java.io.IOException;
import java.util.Collections;
import java.util.Locale;

/** Full-screen shell around the bundled game. The page is served from the APK, never from the network. */
public final class MainActivity extends Activity {
  /** Reserved by Google for in-app content, so it can never resolve to a real site. */
  private static final String HOST = "appassets.androidplatform.net";
  private static final int MIN_WEBVIEW = 94;
  /** Renderer losses in this process; a device whose WebView keeps dying gets a message, not an endless restart. */
  private static int losses;
  private WebView web;
  private Updater updater;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    if (Build.VERSION.SDK_INT >= 28) {
      WindowManager.LayoutParams p = getWindow().getAttributes();
      p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
      getWindow().setAttributes(p);
    }
    updater = new Updater(this, this::tell);
    if (webViewMajor() < MIN_WEBVIEW) { explain("تحتاج اللعبة إلى إصدار أحدث من «Android System WebView». حدّثه من متجر Play، ثم افتح اللعبة من جديد."); return; }
    open();
  }

  private void open() {
    web = new WebView(this);
    web.setBackgroundColor(Color.rgb(0x1a, 0x10, 0x0a));
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    web.setOnLongClickListener(v -> true);
    web.setHapticFeedbackEnabled(false);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setTextZoom(100); // The game has its own text size setting.
    web.setWebViewClient(new Client());
    web.addJavascriptInterface(new Bridge(), "AndroidApp");
    setContentView(web);
    web.requestFocus();
    immersive();
    web.loadUrl("https://" + HOST + "/index.html");
  }

  private int webViewMajor() {
    PackageInfo p = WebView.getCurrentWebViewPackage();
    try { return p == null ? 0 : Integer.parseInt(p.versionName.split("\\.")[0]); } catch (NumberFormatException e) { return MIN_WEBVIEW; }
  }
  private void explain(String text) {
    TextView t = new TextView(this);
    t.setText(text);
    t.setTextSize(20); t.setTextColor(Color.WHITE); t.setGravity(Gravity.CENTER); t.setPadding(60, 60, 60, 60);
    setContentView(t);
  }

  /** Reports updater progress to the page. */
  private void tell(String state, String text) {
    runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.appEvent&&appEvent('" + state + "','" + text.replaceAll("[^0-9A-Za-z.]", "") + "')", null); });
  }

  private final class Bridge {
    @JavascriptInterface public String version() { return updater.versionName(); }
    @JavascriptInterface public void check() { updater.check(); }
    @JavascriptInterface public void install() { runOnUiThread(updater::install); }
  }

  private final class Client extends WebViewClient {
    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
      Uri u = r.getUrl();
      if (!HOST.equals(u.getHost())) return missing();
      String path = u.getPath();
      try { return new WebResourceResponse(mime(path), "utf-8", getAssets().open("www" + path)); } catch (IOException e) { return missing(); }
    }
    private WebResourceResponse missing() {
      return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Collections.emptyMap(), new java.io.ByteArrayInputStream(new byte[0]));
    }
    @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
    /** The system may reclaim the renderer in the background; start again from the last checkpoint. */
    @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { web = null; setContentView(new View(MainActivity.this)); v.destroy();
      if (++losses > 3) explain("توقف محرك العرض في جهازك أكثر من مرة. حدّث «Android System WebView» من متجر Play، ثم افتح اللعبة من جديد."); else recreate();
      return true;
    }
  }
  private static String mime(String path) {
    String e = path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
    switch (e) {
      case "html": return "text/html";
      case "js": return "text/javascript";
      case "css": return "text/css";
      case "png": return "image/png";
      case "woff2": return "font/woff2";
      case "webmanifest": return "application/manifest+json";
      default: return "text/plain";
    }
  }

  @SuppressWarnings("deprecation")
  private void immersive() {
    if (Build.VERSION.SDK_INT >= 30) {
      getWindow().setDecorFitsSystemWindows(false);
      WindowInsetsController c = getWindow().getInsetsController();
      if (c != null) { c.hide(WindowInsets.Type.systemBars()); c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); }
    } else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
  }
  @Override public void onWindowFocusChanged(boolean on) { super.onWindowFocusChanged(on); if (on && web != null) immersive(); }
  @Override protected void onPause() { if (web != null) web.onPause(); super.onPause(); }
  @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); updater.resumed(); }
  @Override protected void onDestroy() { updater.close(); if (web != null) { setContentView(new View(this)); web.destroy(); web = null; } super.onDestroy(); }
  @Override public void onBackPressed() {
    if (web == null) { super.onBackPressed(); return; }
    web.evaluateJavascript("!!(window.appBack&&appBack())", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
  }
}

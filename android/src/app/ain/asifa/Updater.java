package app.ain.asifa;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Finds a newer APK, downloads it and hands it to the system installer.
 * Android itself refuses any package that is not signed with this app's key, and saves survive the update.
 */
final class Updater {
  interface Listener { void on(String state, String text); }
  private static final String ACTION = "app.ain.asifa.INSTALLED";
  private static final long MAX_APK = 100L << 20;

  private final Activity app;
  private final Listener out;
  private final ExecutorService work = Executors.newSingleThreadExecutor();
  private volatile JSONObject offer;
  private boolean awaitingPermission;

  private final BroadcastReceiver result = new BroadcastReceiver() {
    @Override public void onReceive(Context c, Intent i) {
      int status = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
      if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
        Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT);
        if (ask != null) app.startActivity(ask);
      } else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) offerAgain();
      else if (status != PackageInstaller.STATUS_SUCCESS) out.on("failed", "");
    }
  };

  Updater(Activity app, Listener out) {
    this.app = app; this.out = out;
    IntentFilter f = new IntentFilter(ACTION);
    if (Build.VERSION.SDK_INT >= 33) app.registerReceiver(result, f, Context.RECEIVER_NOT_EXPORTED); else app.registerReceiver(result, f);
  }
  void close() { app.unregisterReceiver(result); work.shutdownNow(); }

  private PackageInfo self() {
    try { return app.getPackageManager().getPackageInfo(app.getPackageName(), 0); } catch (PackageManager.NameNotFoundException e) { throw new IllegalStateException(e); }
  }
  String versionName() { return self().versionName; }

  void check() {
    work.execute(() -> {
      try {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        fetch("version.json", b, 1 << 16, null);
        JSONObject v = new JSONObject(new String(b.toByteArray(), StandardCharsets.UTF_8));
        boolean newer = v.getInt("code") > self().versionCode;
        offer = newer ? v : null;
        out.on(newer ? "available" : "latest", newer ? v.getString("name") : "");
      } catch (Exception e) { offer = null; out.on("offline", ""); }
    });
  }
  private void offerAgain() { JSONObject v = offer; if (v != null) out.on("available", v.optString("name")); }

  /** Main thread. Android asks once for permission to install from this app. */
  void install() {
    JSONObject v = offer;
    if (v == null) { check(); return; }
    if (!app.getPackageManager().canRequestPackageInstalls()) {
      awaitingPermission = true; out.on("permission", "");
      app.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + app.getPackageName())));
      return;
    }
    out.on("downloading", "0");
    work.execute(() -> download(v));
  }
  void resumed() {
    if (!awaitingPermission) return;
    awaitingPermission = false;
    if (app.getPackageManager().canRequestPackageInstalls()) install(); else offerAgain();
  }

  private void download(JSONObject v) {
    File apk = new File(app.getCacheDir(), "update.apk");
    try {
      MessageDigest sha = MessageDigest.getInstance("SHA-256");
      try (OutputStream o = new FileOutputStream(apk)) { fetch(v.getString("file"), o, MAX_APK, sha); }
      StringBuilder hex = new StringBuilder();
      for (byte b : sha.digest()) hex.append(String.format("%02x", b));
      if (!hex.toString().equals(v.getString("sha256"))) throw new IOException("checksum");
      out.on("installing", "");
      commit(apk);
    } catch (Exception e) { out.on("failed", ""); } finally { apk.delete(); }
  }

  private void commit(File apk) throws IOException {
    PackageInstaller pi = app.getPackageManager().getPackageInstaller();
    PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
    p.setAppPackageName(app.getPackageName());
    int id = pi.createSession(p);
    try (PackageInstaller.Session s = pi.openSession(id)) {
      try (InputStream in = new FileInputStream(apk); OutputStream o = s.openWrite("game", 0, apk.length())) { copy(in, o, MAX_APK, null, 0); s.fsync(o); }
      int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
      s.commit(PendingIntent.getBroadcast(app, id, new Intent(ACTION).setPackage(app.getPackageName()), flags).getIntentSender());
    }
  }

  private void fetch(String name, OutputStream o, long max, MessageDigest sha) throws IOException {
    HttpURLConnection c = (HttpURLConnection) new URL(app.getString(R.string.update_url) + name).openConnection();
    c.setConnectTimeout(10_000); c.setReadTimeout(20_000); c.setUseCaches(false);
    try {
      if (c.getResponseCode() != 200) throw new IOException("http " + c.getResponseCode());
      try (InputStream in = c.getInputStream()) { copy(in, sha == null ? o : new java.security.DigestOutputStream(o, sha), max, sha == null ? null : out, c.getContentLength()); }
    } finally { c.disconnect(); }
  }
  private static void copy(InputStream in, OutputStream o, long max, Listener progress, long total) throws IOException {
    byte[] b = new byte[1 << 15];
    long sum = 0; int last = 0;
    for (int n; (n = in.read(b)) > 0; ) {
      sum += n;
      if (sum > max) throw new IOException("too large");
      o.write(b, 0, n);
      int pct = total > 0 ? (int) (sum * 100 / total) : 0;
      if (progress != null && pct != last) { last = pct; progress.on("downloading", String.valueOf(pct)); }
    }
  }
}

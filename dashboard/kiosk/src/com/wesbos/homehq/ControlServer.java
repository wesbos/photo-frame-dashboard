package com.wesbos.homehq;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Log;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

/**
 * LAN control API for the kiosk — the "control the whole frame without adb" piece. A single
 * ServerSocket thread answers one request at a time (admin calls are rare); each call delegates
 * to FrameControl, which degrades cleanly when a grant or Device Owner is missing.
 *
 * Started from MainActivity.onCreate and BootReceiver (idempotent — one server per process).
 * The kiosk is the Home/persistent app, so its process staying alive keeps the API up.
 *
 * Endpoints (JSON replies; params may be query args or an application/x-www-form-urlencoded
 * or flat {"k":v} JSON body):
 *   GET  /status            -> app version, ip, ssid, brightness/volume, uptime, caps
 *   GET  /caps              -> which grants are live {deviceOwner, secureSettings, writeSettings, wifiScan}
 *   GET|POST /brightness?pct=0..100
 *   GET|POST /volume?pct=0..100
 *   GET  /wifi/scan         -> [{ssid,rssi,freq,secure}] (needs scan grant)
 *   POST /wifi/add          ?ssid=&pass=&security=wpa2|wpa3|open
 *   POST /wifi/remove       ?ssid=
 *   POST /wifi/enabled?on=1|0        (device owner)
 *   GET|POST /settings      ?table=global|secure|system&key=&value=
 *   POST /private-dns       ?specifier=host|off   (WRITE_SECURE_SETTINGS or DO)
 *   POST /packages/suspend  ?pkg=&suspend=1|0     (device owner)
 *   POST /reboot                                 (device owner)
 *   POST /kiosk/url?url=    -> save + load a new dashboard URL
 *   GET  /kiosk/url
 *
 * Auth: if the "ctrl_token" pref is set (adb shell am start --es ctrl_token <t>), every request
 * must carry header "X-Homehq-Token: <t>". Default is open on the LAN.
 */
final class ControlServer {
  static final String TAG = FrameControl.TAG;
  static final int PORT = 8377;
  private static Thread thread;

  static synchronized void start(Context c) {
    if (thread != null) return;
    final Context app = c.getApplicationContext();
    thread = new Thread(() -> serve(app), "homehq-ctl");
    thread.setDaemon(true);
    thread.start();
    Log.i(TAG, "Control API listening on :" + PORT);
  }

  private static void serve(Context app) {
    try (ServerSocket ss = new ServerSocket(PORT)) {
      while (true) {
        Socket s = ss.accept();
        try {
          handle(app, s);
        } catch (Throwable t) {
          Log.w(TAG, "request error: " + t);
        } finally {
          try { s.close(); } catch (IOException ignored) {}
        }
      }
    } catch (IOException e) {
      Log.w(TAG, "control server stopped: " + e);
      synchronized (ControlServer.class) { thread = null; }
    }
  }

  private static void handle(Context app, Socket s) throws IOException {
    s.setSoTimeout(5000);
    BufferedReader r = new BufferedReader(new InputStreamReader(s.getInputStream()));
    String line = r.readLine();
    if (line == null) return;
    String[] parts = line.split(" ");
    if (parts.length < 2) return;
    String method = parts[0];
    Uri uri = Uri.parse(parts[1]);
    Map<String, String> headers = new HashMap<>();
    int len = 0;
    while ((line = r.readLine()) != null && !line.isEmpty()) {
      int i = line.indexOf(':');
      if (i <= 0) continue;
      String name = line.substring(0, i).trim().toLowerCase();
      String value = line.substring(i + 1).trim();
      headers.put(name, value);
      if ("content-length".equals(name)) {
        try { len = Math.min(65536, Integer.parseInt(value)); } catch (NumberFormatException ignored) {}
      }
    }
    Map<String, String> params = query(uri.getEncodedQuery());
    if (len > 0) {
      char[] buf = new char[len];
      int got = 0, n;
      while (got < len && (n = r.read(buf, got, len - got)) > 0) got += n;
      String body = got > 0 ? new String(buf, 0, got) : "";
      params.putAll(body.trim().startsWith("{") ? flatJson(body) : query(body));
    }

    String want = headers.get("x-homehq-token");
    String token = prefs(app).getString("ctrl_token", "");
    if (!token.isEmpty() && !token.equals(want)) {
      write(s, 401, "{\"ok\":false,\"error\":\"bad token\"}");
      return;
    }

    String body = route(app, method, uri.getPath() == null ? "/" : uri.getPath(), params);
    write(s, 200, body);
  }

  private static String route(Context app, String method, String path, Map<String, String> p) {
    try {
      switch (path) {
        case "/":
        case "/status":
          return "{\"ok\":true,\"version\":\"" + APP_VERSION
              + "\",\"ip\":" + FrameControl.json(ipv4())
              + ",\"ssid\":" + FrameControl.json(FrameControl.currentSsid(app))
              + ",\"volumePct\":" + FrameControl.volumePct(app)
              + ",\"uptimeMs\":" + android.os.SystemClock.elapsedRealtime()
              + "," + capsFields(app) + "}";
        case "/caps":
          return "{\"ok\":true," + capsFields(app) + "}";
        case "/brightness": {
          int pct = p.containsKey("pct") ? Integer.parseInt(p.get("pct")) : -1;
          if (pct < 0) return "{\"ok\":true,\"pct\":-1,\"note\":\"window-level only\"}";
          Activity a = activity();
          return "{\"ok\":" + (a != null) + ",\"result\":"
              + FrameControl.json(a != null ? FrameControl.setBrightness(a, pct) : "kiosk not running") + "}";
        }
        case "/volume":
          if (p.containsKey("pct")) FrameControl.setVolumePct(app, Integer.parseInt(p.get("pct")));
          return "{\"ok\":true,\"pct\":" + FrameControl.volumePct(app) + "}";
        case "/wifi/scan":
          return "{\"ok\":" + FrameControl.canScanWifi(app)
              + ",\"scan\":" + FrameControl.wifiScanJson(app)
              + ",\"ssid\":" + FrameControl.json(FrameControl.currentSsid(app)) + "}";
        case "/wifi/add":
          return "{\"ok\":true,\"result\":" + FrameControl.json(FrameControl.addWifi(
              app, p.get("ssid"), p.get("pass"), p.getOrDefault("security", "wpa2"))) + "}";
        case "/wifi/remove":
          return "{\"ok\":true,\"result\":" + FrameControl.json(
              FrameControl.removeWifi(app, p.get("ssid"))) + "}";
        case "/wifi/enabled":
          return "{\"ok\":true,\"result\":" + FrameControl.json(
              FrameControl.setWifiEnabled(app, "1".equals(p.get("on")) || "true".equals(p.get("on")))) + "}";
        case "/settings": {
          String table = p.getOrDefault("table", "global"), key = p.get("key");
          if (key == null) return err("key required");
          if (!p.containsKey("value"))
            return "{\"ok\":true,\"value\":" + FrameControl.json(FrameControl.getSetting(app, table, key)) + "}";
          boolean ok = FrameControl.putSetting(app, table, key, p.get("value"));
          return "{\"ok\":" + ok + "}";
        }
        case "/private-dns":
          return "{\"ok\":true,\"result\":" + FrameControl.json(
              FrameControl.setPrivateDns(app, p.get("specifier"))) + "}";
        case "/packages/suspend":
          return "{\"ok\":true,\"result\":" + FrameControl.json(FrameControl.suspendPackage(
              app, p.get("pkg"), !("0".equals(p.get("suspend")) || "false".equals(p.get("suspend"))))) + "}";
        case "/reboot":
          return "{\"ok\":true,\"result\":" + FrameControl.json(FrameControl.reboot(app)) + "}";
        case "/kiosk/url": {
          if (!p.containsKey("url"))
            return "{\"ok\":true,\"url\":" + FrameControl.json(
                prefs(app).getString(MainActivity.PREF_URL, MainActivity.DEFAULT_URL)) + "}";
          String url = p.get("url");
          Intent in = new Intent(app, MainActivity.class)
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(MainActivity.PREF_URL, url);
          app.startActivity(in);
          return "{\"ok\":true,\"url\":" + FrameControl.json(url) + "}";
        }
        default:
          return err("unknown path " + path);
      }
    } catch (Throwable t) {
      return err(String.valueOf(t));
    }
  }

  private static String capsFields(Context app) {
    return "\"deviceOwner\":" + FrameControl.isDeviceOwner(app)
        + ",\"secureSettings\":" + FrameControl.hasSecureSettings(app)
        + ",\"writeSettings\":" + FrameControl.canWriteSystemSettings(app)
        + ",\"wifiScan\":" + FrameControl.canScanWifi(app);
  }

  private static String err(String msg) {
    return "{\"ok\":false,\"error\":" + FrameControl.json(msg) + "}";
  }

  private static final String APP_VERSION = "1.3";

  private static Activity activity() {
    return MainActivity.current;
  }

  private static SharedPreferences prefs(Context app) {
    return app.getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE);
  }

  private static String ipv4() {
    try {
      for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
        for (InetAddress a : Collections.list(ni.getInetAddresses())) {
          if (!a.isLoopbackAddress() && a.getHostAddress() != null
              && !a.getHostAddress().contains(":")) return a.getHostAddress();
        }
      }
    } catch (Exception ignored) {}
    return "";
  }

  private static Map<String, String> query(String q) {
    Map<String, String> out = new HashMap<>();
    if (q == null) return out;
    for (String kv : q.split("&")) {
      int i = kv.indexOf('=');
      try {
        if (i > 0) out.put(URLDecoder.decode(kv.substring(0, i), "UTF-8"),
            URLDecoder.decode(kv.substring(i + 1), "UTF-8"));
      } catch (Exception ignored) {}
    }
    return out;
  }

  /** Flat {"k":"v"|num|bool} object parser — strings/numbers/bools only, no nesting. */
  private static Map<String, String> flatJson(String body) {
    Map<String, String> out = new HashMap<>();
    java.util.regex.Matcher m = java.util.regex.Pattern
        .compile("\"([^\"\\\\]+)\"\\s*:\\s*(\"((?:[^\"\\\\]|\\\\.)*)\"|[-0-9.]+|true|false|null)")
        .matcher(body);
    while (m.find()) {
      String v = m.group(2);
      if (v.startsWith("\"") && v.endsWith("\"")) v = v.substring(1, v.length() - 1);
      out.put(m.group(1), v);
    }
    return out;
  }

  private static void write(Socket s, int code, String body) throws IOException {
    byte[] b = body.getBytes("UTF-8");
    String head = "HTTP/1.1 " + code + " " + (code == 200 ? "OK" : "ERR")
        + "\r\nContent-Type: application/json\r\nContent-Length: " + b.length
        + "\r\nConnection: close\r\n\r\n";
    OutputStream o = s.getOutputStream();
    o.write(head.getBytes("UTF-8"));
    o.write(b);
    o.flush();
  }
}

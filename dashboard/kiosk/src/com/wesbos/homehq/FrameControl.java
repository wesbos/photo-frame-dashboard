package com.wesbos.homehq;

import android.app.Activity;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.net.wifi.ScanResult;
import android.net.wifi.WifiManager;
import android.net.wifi.WifiNetworkSuggestion;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import java.util.List;

/**
 * Frame control plane for the kiosk: everything the app can do to manage the device itself.
 * Three capability tiers, each verified per-call so an ungranted call degrades to a logged
 * "not available" instead of a crash:
 *
 *  - Always available: window brightness, music volume, Wi-Fi network suggestions, scan
 *    (with the NEARBY_WIFI_DEVICES / location grant).
 *  - adb-granted permissions: WRITE_SETTINGS appop (global brightness/timeout) and
 *    WRITE_SECURE_SETTINGS (Private DNS sink, arbitrary Settings.Global/Secure writes —
 *    proven grantable on the CA151/PF1508 builds).
 *  - Device Owner (`adb shell dpm set-device-owner com.wesbos.homehq/.AdminReceiver`):
 *    reboot, package suspend, Wi-Fi radio toggle, lock-task kiosk, status bar disable.
 */
final class FrameControl {
  static final String TAG = "HomeHQ/ctl";

  private FrameControl() {}

  /* ---------- capability probes ---------- */

  static boolean isDeviceOwner(Context c) {
    DevicePolicyManager dpm = (DevicePolicyManager) c.getSystemService(Context.DEVICE_POLICY_SERVICE);
    return dpm != null && dpm.isDeviceOwnerApp(c.getPackageName());
  }

  static DevicePolicyManager dpm(Context c) {
    return (DevicePolicyManager) c.getSystemService(Context.DEVICE_POLICY_SERVICE);
  }

  static ComponentName admin(Context c) {
    return new ComponentName(c.getPackageName(), AdminReceiver.class.getName());
  }

  static boolean hasSecureSettings(Context c) {
    return c.checkSelfPermission("android.permission.WRITE_SECURE_SETTINGS")
        == PackageManager.PERMISSION_GRANTED;
  }

  static boolean canWriteSystemSettings(Context c) {
    return Settings.System.canWrite(c);
  }

  /** NEARBY_WIFI_DEVICES on API 33+, ACCESS_FINE_LOCATION below that. */
  static boolean canScanWifi(Context c) {
    String perm = Build.VERSION.SDK_INT >= 33
        ? "android.permission.NEARBY_WIFI_DEVICES" : "android.permission.ACCESS_FINE_LOCATION";
    return c.checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED;
  }

  /* ---------- brightness ---------- */

  /** 0-100. Always adjusts this window; also the system default if WRITE_SETTINGS is granted. */
  static String setBrightness(Activity a, int pct) {
    pct = clampPct(pct);
    boolean system = false;
    if (a != null) {
      if (a.getWindow() != null) {
        android.view.WindowManager.LayoutParams lp = a.getWindow().getAttributes();
        lp.screenBrightness = pct <= 0 ? 0.01f : pct / 100f;
        a.getWindow().setAttributes(lp);
      }
      system = canWriteSystemSettings(a);
      if (system) {
        try {
          android.provider.Settings.System.putInt(
              a.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, pct * 255 / 100);
        } catch (SecurityException e) {
          system = false;
          Log.w(TAG, "SCREEN_BRIGHTNESS write refused: " + e);
        }
      }
    }
    return "window=ok" + (system ? ",system=ok" : ",system=no-grant");
  }

  /* ---------- volume ---------- */

  /** 0-100 of STREAM_MUSIC's max. No permission needed. */
  static void setVolumePct(Context c, int pct) {
    AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
    int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
    am.setStreamVolume(AudioManager.STREAM_MUSIC, clampPct(pct) * max / 100, 0);
  }

  static int volumePct(Context c) {
    AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
    return am.getStreamVolume(AudioManager.STREAM_MUSIC) * 100
        / Math.max(1, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC));
  }

  /* ---------- Wi-Fi ---------- */

  /**
   * Adds a network the system may join whenever in range — the modern non-owner replacement for
   * the deprecated connect API. Needs only CHANGE_WIFI_STATE (normal permission), API 29+.
   * security: "wpa2" (default), "wpa3", "open".
   */
  static String addWifi(Context c, String ssid, String pass, String security) {
    if (Build.VERSION.SDK_INT < 29) return "needs Android 10+";
    WifiNetworkSuggestion.Builder b = new WifiNetworkSuggestion.Builder().setSsid(ssid);
    if ("open".equalsIgnoreCase(security)) {
      // no passphrase
    } else if ("wpa3".equalsIgnoreCase(security)) {
      if (Build.VERSION.SDK_INT >= 30) b.setWpa3Passphrase(pass);
      else return "wpa3 needs Android 11+";
    } else {
      b.setWpa2Passphrase(pass);
    }
    WifiManager wm = (WifiManager) c.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
    List<WifiNetworkSuggestion> one = java.util.Collections.singletonList(b.build());
    int status = wm.addNetworkSuggestions(one);
    if (status == WifiManager.STATUS_NETWORK_SUGGESTIONS_SUCCESS) return "suggested";
    return "addNetworkSuggestions=" + status;
  }

  static String removeWifi(Context c, String ssid) {
    if (Build.VERSION.SDK_INT < 29) return "needs Android 10+";
    WifiNetworkSuggestion.Builder b = new WifiNetworkSuggestion.Builder().setSsid(ssid);
    WifiManager wm = (WifiManager) c.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
    int status = wm.removeNetworkSuggestions(java.util.Collections.singletonList(b.build()));
    return "removeNetworkSuggestions=" + status;
  }

  /** JSON array of last scan results: [{ssid,rssi,freq,secure}] — needs the scan permission. */
  static String wifiScanJson(Context c) {
    if (!canScanWifi(c)) return "[]";
    WifiManager wm = (WifiManager) c.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
    try {
      wm.startScan(); // results lag ~1s; callers usually hit this endpoint twice
      List<ScanResult> rs = wm.getScanResults();
      StringBuilder sb = new StringBuilder("[");
      for (ScanResult r : rs) {
        if (r == null || r.SSID == null || r.SSID.isEmpty()) continue;
        if (sb.length() > 1) sb.append(',');
        sb.append("{\"ssid\":").append(json(r.SSID))
          .append(",\"rssi\":").append(r.level)
          .append(",\"freq\":").append(r.frequency)
          .append(",\"secure\":").append(r.capabilities != null
              && !r.capabilities.contains("[ESS]") && !r.capabilities.equals("[IBSS]"))
          .append('}');
      }
      return sb.append(']').toString();
    } catch (SecurityException e) {
      return "[]";
    }
  }

  static String currentSsid(Context c) {
    WifiManager wm = (WifiManager) c.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
    try {
      String s = wm.getConnectionInfo() != null ? wm.getConnectionInfo().getSSID() : null;
      return s == null ? "" : s.replace("\"", "");
    } catch (SecurityException e) {
      return "";
    }
  }

  /**
   * Device Owner only. DevicePolicyManager.setWifiEnabled was added in API 35, above the
   * android-34 jar this project compiles against, so it goes through reflection; older
   * Androids report unavailable instead of crashing.
   */
  static String setWifiEnabled(Context c, boolean on) {
    if (!isDeviceOwner(c)) return "needs device owner";
    try {
      dpm(c).getClass()
          .getMethod("setWifiEnabled", ComponentName.class, boolean.class)
          .invoke(dpm(c), admin(c), on);
      return on ? "wifi on" : "wifi off";
    } catch (NoSuchMethodException e) {
      return "needs Android 15+";
    } catch (Exception e) {
      return "failed: " + e;
    }
  }

  /* ---------- settings + Private DNS ---------- */

  /**
   * Settings.Global/Secure writes need WRITE_SECURE_SETTINGS (adb: pm grant); System writes need
   * the WRITE_SETTINGS appop (adb: appops set <pkg> WRITE_SETTINGS allow). Returns true on write.
   */
  static boolean putSetting(Context c, String table, String key, String value) {
    try {
      if ("global".equals(table)) return Settings.Global.putString(c.getContentResolver(), key, value);
      if ("secure".equals(table)) return Settings.Secure.putString(c.getContentResolver(), key, value);
      if ("system".equals(table)) return Settings.System.putString(c.getContentResolver(), key, value);
      return false;
    } catch (SecurityException e) {
      Log.w(TAG, "settings." + table + " write refused for " + key + ": " + e);
      return false;
    }
  }

  static String getSetting(Context c, String table, String key) {
    String v = "global".equals(table) ? Settings.Global.getString(c.getContentResolver(), key)
        : "secure".equals(table) ? Settings.Secure.getString(c.getContentResolver(), key)
        : "system".equals(table) ? Settings.System.getString(c.getContentResolver(), key) : null;
    return v == null ? "" : v;
  }

  /**
   * Strict-mode Private DNS (DoT). specifier="hostname" → all lookups via that resolver;
   * "off" → back to plaintext resolver. Needs WRITE_SECURE_SETTINGS (or device owner).
   * Point it at a filtering DoT (e.g. a NextDNS profile that drops *.efercro.com) to sink the
   * vendor cloud on-device on any network.
   */
  static String setPrivateDns(Context c, String specifier) {
    if (!hasSecureSettings(c) && !isDeviceOwner(c)) {
      return "needs WRITE_SECURE_SETTINGS grant or device owner";
    }
    boolean off = specifier == null || specifier.isEmpty() || "off".equalsIgnoreCase(specifier);
    boolean ok = putSetting(c, "global", "private_dns_mode", off ? "off" : "hostname");
    if (!off) ok &= putSetting(c, "global", "private_dns_specifier", specifier);
    return ok ? (off ? "private dns off" : "private dns=" + specifier) : "write failed";
  }

  /* ---------- device-owner-only actions ---------- */

  static String reboot(Context c) {
    if (!isDeviceOwner(c)) return "needs device owner";
    dpm(c).reboot(admin(c));
    return "rebooting";
  }

  /** Suspend/restore a package entirely from inside the app — Device Owner's pm-disable. */
  static String suspendPackage(Context c, String pkg, boolean suspend) {
    if (!isDeviceOwner(c)) return "needs device owner";
    try {
      String[] out = dpm(c).setPackagesSuspended(admin(c), new String[] {pkg}, suspend);
      return out.length == 0 ? (suspend ? "suspended " : "restored ") + pkg
          : "not suspended: " + java.util.Arrays.toString(out);
    } catch (Exception e) {
      return "failed: " + e;
    }
  }

  /** True kiosk lock-task (no screen-pin prompt) once the app is whitelisted — DO only. */
  static String lockTask(Activity a, boolean enter) {
    if (!isDeviceOwner(a)) return "needs device owner";
    DevicePolicyManager dpm = dpm(a);
    dpm.setLockTaskPackages(admin(a), new String[] {a.getPackageName()});
    if (enter) {
      if (Build.VERSION.SDK_INT >= 23 && dpm.isLockTaskPermitted(a.getPackageName())) {
        a.startLockTask();
        return "lock-task on";
      }
      return "not permitted";
    }
    a.stopLockTask();
    return "lock-task off";
  }

  /** Hide the status bar system-wide — DO only (the kiosk's immersive mode hides it otherwise). */
  static String statusBar(Context c, boolean show) {
    if (!isDeviceOwner(c)) return "needs device owner";
    if (Build.VERSION.SDK_INT >= 23) dpm(c).setStatusBarDisabled(admin(c), !show);
    return show ? "status bar shown" : "status bar hidden";
  }

  static String setKeyguardDisabled(Context c, boolean disabled) {
    if (!isDeviceOwner(c)) return "needs device owner";
    dpm(c).setKeyguardDisabled(admin(c), disabled);
    return disabled ? "keyguard off" : "keyguard on";
  }

  /* ---------- misc ---------- */

  static int clampPct(int pct) {
    return Math.max(0, Math.min(100, pct));
  }

  static String json(String s) {
    StringBuilder sb = new StringBuilder("\"");
    for (int i = 0; i < s.length(); i++) {
      char ch = s.charAt(i);
      switch (ch) {
        case '"': sb.append("\\\""); break;
        case '\\': sb.append("\\\\"); break;
        case '\n': sb.append("\\n"); break;
        case '\r': sb.append("\\r"); break;
        case '\t': sb.append("\\t"); break;
        default:
          sb.append(ch < 0x20 ? String.format("\\u%04x", (int) ch) : ch);
      }
    }
    return sb.append('"').toString();
  }
}

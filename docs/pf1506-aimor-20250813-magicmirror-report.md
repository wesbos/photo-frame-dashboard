# PF1506 V45 on macOS: MagicMirror with AiMOR retained as Home

Tested on one Anna Bella PF1506 with an Intel MacBook Pro in December 2026.
The frame ran AiMOR 6.0.70 on firmware
`YHK.F-null-A133-1506-D2048-PF1506-V45-OS-KXW.0.20250813`.
It reported an Allwinner A133, Android 10 (API 29), 2 GB RAM, and the
`armeabi-v7a` app ABI. The build fingerprint started with `AEEZO/`.
AiMOR remained the default Home app throughout. This setup used no root,
firmware flash, or network ADB.

## USB on macOS

A direct USB-C-to-C connection did not enumerate. The working connection was
**Mac USB-C → passive USB hub → USB-A-to-USB-C data cable → frame USB-C**.
The frame was on its normal power supply. The frame's USB-A socket is a host port.

macOS first showed Allwinner `1f3a:1006` with an MTP interface in the I/O
Registry. **Enable transfer from computer** was on at that point, and
`adb devices -l` was still empty. We did not isolate whether that setting,
the hub, or the cable was necessary for enumeration.

With AiMOR running, the owner used the SD-card route in [issue #104](https://github.com/wesbos/photo-frame-dashboard/issues/104)
and enabled USB debugging in the factory test app. With the same cable path,
`adb devices -l` then listed the frame as `device`, and `adb shell id`
reported UID 2000. On this unit `sys.usb.config` read `adb` at that point.
See the [PF1506 access and recovery notes](pf1506-a133.md) for the stock
access routes and the unresolved Home lockout on this firmware.

## Display the dashboard

The stock WebView, `com.android.webview` 74.0.3729.186, raised a syntax error
at optional chaining in MagicMirror's `js/main.js` when tested in Fully
Kiosk. Firefox for Android (162.0.2, ARMv7, `org.mozilla.firefox`) used its
own rendering engine and displayed the same page. This was tested with
MagicMirror already running on a Raspberry Pi. Join the frame to Wi-Fi and
open your server's LAN URL in Firefox, for example
`http://192.168.1.50:8080/` with your own server address.

Firefox's dark theme with **Show tab bar** disabled left a single toolbar
row, which was usable as a fallback outside fullscreen. The
[Fullscreen Toggle Button add-on](https://addons.mozilla.org/en-US/firefox/addon/fullscreen-toggle-button/)
provides a corner control for entering and leaving page fullscreen.
Android Back via USB ADB also exited fullscreen on this unit. Reloading the
page exited fullscreen too. MagicMirror's `/reload` endpoint reloads
connected clients.

## Start Firefox after reboot

Fully Kiosk Browser 62 (`de.ozerov.fully`) was used for the boot handoff.
In [Device Management](https://www.fully-kiosk.com/docs/en/configuration/device-management),
enable **Launch on Boot**. In [Universal Launcher](https://www.fully-kiosk.com/docs/en/configuration/universal-launcher),
set **Application to Run on Start in Foreground** to Firefox. Leave Kiosk
Mode off and keep AiMOR as Home. Fully labels the foreground launch setting
an experimental PLUS feature. Long-term operation without a license was
not tested.

On this unit, Android initially blocked Fully's background activity launch.
Granting Fully **Display over other apps** allowed it to bring Firefox to
the foreground. The owner-approved USB ADB change targeted Fully alone:

```sh
adb shell cmd appops get de.ozerov.fully SYSTEM_ALERT_WINDOW
adb shell cmd appops set de.ozerov.fully SYSTEM_ALERT_WINDOW allow
adb shell cmd appops write-settings
```

Record the previous mode before granting this permission. To undo the
handoff, turn off **Launch on Boot** and restore the app operation's previous
mode. After a full restart we verified that Fully started Firefox and
Firefox restored the open MagicMirror tab. Fullscreen was selected manually.

For MagicMirror users with video wallpapers, the browser-side video fix was
submitted separately in [MMM-Wallpaper PR #128](https://github.com/kolbyjack/MMM-Wallpaper/pull/128).

## Tested APKs

| App | Official build tested | SHA-256 |
| --- | --- | --- |
| Firefox | [162.0.2 for ARMv7](https://archive.mozilla.org/pub/fenix/releases/162.0.2/android/fenix-162.0.2-android-armeabi-v7a/fenix-162.0.2.multi.android-armeabi-v7a.apk) | `27ca3b5f4ddca8d66561736bd0787cee01c50da3bcdf8960c5331b4b88dd816c` |
| Fully Kiosk Browser | [62](https://www.fully-kiosk.com/files/2026/12/Fully-Kiosk-Browser-v62.apk) | `dd47a8056fd3c8c7dc476189f599df90e94de89c4bfe6fa29aa8bca8a7be7ec4` |

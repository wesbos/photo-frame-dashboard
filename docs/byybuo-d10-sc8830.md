# BYYBUO D10 Frameo frame (Spreadtrum sc8830, Android 6.0, firmware `D10_Tibuta_Frameo1.27`)

One 10.1" Frameo frame, tested from Linux on 2026-12-03. **Root USB ADB that survives
reboots, a verified backup, WebView 106 and the Home HQ kiosk are working.** The frame was kept
offline the whole time. This is a record of one unit, not a setup script.

**Read [Security findings](#security-findings) before this frame goes online.** The firmware
shipped a privileged adware loader, a root command socket open to every app, and SuperSU that
grants root to any app without asking.

The board is Spreadtrum `sc8830` like the [Uhale SI006](si006-uhale.md) family, but it is **not**
the `si006asb` product: different fingerprint, board files and USB behaviour. Brand strings on
this one unit: **BYYBUO** (Frameo About screen), **Tibuta** (build ID; not the same board as the
RK3126 [Tibuta TID10](tibuta-tid10.md)) and **SICCOO S10** (USB interface name).

Three things cost most of the time, and each differs from the sibling reports:

1. **ADB is stripped from the USB configuration by a vendor "lock" check**, because the
   firmware ships with SystemUI (and so the lock screen) disabled
   ([below](#why-adb-keeps-disappearing)).
2. **A Spreadtrum USB-mode popup opens on every USB connection** and swallows keyboard input.
3. **libmtp's command-line tools reset the device when a session fails**, which re-enumerates USB.

## Confirmed identity

| Field | Observed value | Source |
| --- | --- | --- |
| Frameo About | "Hardware brand and model number: BYYBUO D10", Frameo `v1.27.4 (54790)` | Frameo Settings → About |
| Model / brand / device | `D10` / `D10` / `D10`, manufacturer `SPRD` | `getprop` |
| Firmware | `D10_Tibuta_Frameo1.27_202508211723_V1` (`ro.build.display.id`) | `getprop` |
| Build fingerprint | `4G/sp7731g_z1_32v4_b18_gt_gt028g_4g_x` (truncated; not a normal fingerprint) | `getprop` |
| Board / platform | `init.f10_v11_bl_f10_tbd_wifi_1280x800_37v_1v8.rc`, `sc8830` | ramdisk, `getprop` |
| Android | 6.0, `user` build, security patch `2016-05-01`, kernel 3.10.65 built 2025-08-21 | `getprop`, `/proc/version` |
| Security properties | `ro.secure=1`, `ro.debuggable=1`, `ro.adb.secure=1`, SELinux `Permissive` | `getprop`, `getenforce` |
| RAM | `MemTotal: 972912 kB` | `/proc/meminfo` |
| eMMC | 30,535,680 sectors of 512 bytes; `userdata` is `mmcblk0p23` | sysfs |
| Display | 800 × 1280 panel shown as 1280 × 800 landscape, density 160 | `wm size`, `wm density` |
| WebView | `com.android.webview` 44.0.2403.119, `/system/app/webview`, vendor-signed; `config_webViewPackageName` is `com.android.webview` | `dumpsys package`, `framework-res.apk` |
| Frameo | `net.frameo.frame`, **a `/system/priv-app`** | `pm list packages -f` |
| SystemUI | `com.android.systemui` disabled from the factory (no status or navigation bar, no lock screen) | `pm list packages -d` |
| Root | SuperSU `daemonsu` started from `init.rc` and `/system/bin/install-recovery.sh`; `/system/xbin/su` | ramdisk, `/system` |
| Tools | busybox 1.17.1 in `/system/xbin` (toolbox `dd` has no `conv=`) | |
| USB IDs | `1782:4d00` "Gadget Serial" (boot ROM, ~3 s) → `18d1:4ee7` (ADB only, ~13 s, early boot) → `1782:4001` MTP only (interface name `SICCOO S10`, MTP model `D10`) → `1782:4002` MTP + ADB once fixed | Linux `lsusb`, `mtp-detect` |
| Cable | USB-A (PC) to USB-C (frame). USB-C to USB-C not tried | |
| `boot` image SHA-256 | `ea894c06d8c4d813b58b352397767a6aab9039029cc6a6f5c145e891f1bad578` | backup |
| `recovery` image SHA-256 | `43408781dde3495d64151eb94408d883bcb3607898788669377c6b81a477bb98` | backup |

## Starting state

- The frame had never been on Wi-Fi with this owner (setup skipped Wi-Fi).
- Frameo **Settings → About → Beta Program → ADB Access** showed only Frameo's own confirmation.
  No "Allow USB debugging?" prompt appeared at any point.
- During each boot, ADB was visible for about 13 seconds as `18d1:4ee7` and stayed
  `unauthorized`. Android then switched to `1782:4001`, MTP only.
- Before the fixes below, USB disappeared completely about 2 minutes after boot, and only a power
  cycle brought it back. Replugging the cable did nothing. The cause was not established.
- `com.android.settings/com.sprd.settings.SprdUsbSettings`, a USB mode chooser, opened on every
  USB connection.

## What did not work

- **libmtp CLI tools** (`mtp-sendfile`, `mtp-files`): when a session failed to open, libmtp
  reset the device (`LIBMTP libusb: Attempt to reset device`), which re-enumerated USB and broke
  any AOA keyboard registered at that moment. Sessions also alternated between failing and
  working. Sending all files in **one** libmtp session (a small `ctypes` wrapper around
  `LIBMTP_Send_File_From_File`) worked every time. The remote path `/Download/x` was not
  accepted by `mtp-sendfile`; `Download/x` was.
- **Files created on the frame were not visible over MTP**, and a root
  `MEDIA_SCANNER_SCAN_FILE` broadcast did not change that. Workaround for reading output back
  without ADB: send a 512 KiB placeholder file over MTP, then on the frame write the output
  followed by the old contents into it (`cat out padding > out.txt`). MTP serves the size it
  recorded, so the start of the file comes back.
- **Typed commands lost to the USB popup**: each USB re-enumeration opened `SprdUsbSettings` and
  the AOA keystrokes went to it. Pressing **Esc** first (handled as Back) closed it.
- **Forcing `sys.usb.config=mtp,adb` from a root loop** made the frame re-enumerate every few
  seconds, opening the popup each time; see the next section for why and what works instead.

## Why ADB keeps disappearing

From `services.odex` (`com.android.server.usb.UsbDeviceManager`, decompiled from the backup), the
vendor added a check to `applyAdbFunction`:

```java
if (isUsbShouldActived() || (isLock && isUserVersion)) {
    return UsbManager.removeFunction(functions, "adb");
}
```

`isUserVersion` is `ro.build.type == "user"`. `isLock` starts as `true`, is set to `true` on
`SCREEN_OFF`, and is cleared only by `USER_PRESENT`, which the lock screen sends after unlock.
**SystemUI is disabled on this firmware, so `USER_PRESENT` never arrives and ADB is always
removed**, whatever `adb_enabled` or `persist.sys.usb.config` say. Logcat showed it directly:
`setAdbEnabled: true` followed by `Trying to setting USB config to mtp`.

As root, sending the broadcast fixes it until the next screen-off:

```sh
am broadcast -a android.intent.action.USER_PRESENT
```

USB then switched to `mtp,adb` (`1782:4002`) and stayed there.

## Working entry route

This is the order that worked. The frame stayed offline.

### 1. Open the browser with an AOA USB keyboard

Same protocol as the [HSB / F10 report](uhale-hsb-f10.md#1-open-the-browser-through-usb-hid)
(`GET_PROTOCOL` returned `2`), registered on `1782:4001` with the host's ADB server stopped.
**Meta+B** opened the stock browser, **Ctrl+L** the address bar. The first key after focusing
was sometimes lost; a throwaway `x` then Backspace fixed it. The host helper is not included.

### 2. Copy the APK and the host's public key over MTP

Terminal Emulator 1.0.70 (hash in [Downloads used](#downloads-used)) and `adbkey.pub` into
`Download`, in one libmtp session.

### 3. Install Terminal Emulator

`file:///storage/emulated/0/Download/androidterm.apk` → **OK** on "Connection problem" →
**Open** → **Install** → **Open**, as on the [VTimes](vtimes-vt01001.md#2-copy-the-apk-over-mtp-not-over-the-network).

### 4. Root, the host key and USB

In Terminal Emulator, `su -c id` returned root with no prompt (SuperSU; see the
[security findings](#security-findings)). The key went into `/data/misc/adb/adb_keys`:

```sh
su -c 'cp -p /data/misc/adb/adb_keys /data/misc/adb/adb_keys.orig; (echo; cat /data/media/0/Download/adbkey.pub) >> /data/misc/adb/adb_keys'
```

Unlike the `si006asb` frames, **there is no `/system/etc/security/adb_keys` and no init rule that
copies it**, so the key survived every reboot. `/data/misc/adb/adb_keys` already held one key
from the factory (735 bytes); it was kept.

Then `su -c 'am broadcast -a android.intent.action.USER_PRESENT'` brought ADB up. `adb shell` is
root by itself (`uid=0`, context `u:r:su:s0`), independent of SuperSU.

## Boot hook that keeps ADB

`/system/bin/install-recovery.sh` is started by `init` as root at every boot (service
`flash_recovery`). The vendor's copy only launched SuperSU. It was replaced with this
(`root:shell 0750`, original kept):

```sh
#!/system/bin/sh
stop daemonsu
(
  until [ "$(getprop sys.boot_completed)" = 1 ]; do sleep 2; done
  setprop persist.sys.usb.config mtp,adb
  [ "$(settings get global adb_enabled)" = 1 ] || settings put global adb_enabled 1
  last=0; t=0
  while true; do
    case "$(getprop sys.usb.config)" in
      *adb*) ;;
      *) if [ $((t - last)) -ge 30 ] || [ $last = 0 ]; then
           am broadcast -a android.intent.action.USER_PRESENT >/dev/null 2>&1; last=$t
         fi;;
    esac
    if [ "$(cat /sys/class/android_usb/android0/state 2>/dev/null)" = CONFIGURED ]; then
      dumpsys window windows | grep -q "mCurrentFocus.*SprdUsbSettings" && input keyevent 4
    fi
    sleep 3; t=$((t + 3))
  done
) </dev/null >/dev/null 2>&1 &
```

It lets Android's own `UsbDeviceManager` add ADB instead of fighting it, and backs out of the USB
popup only while a computer is connected. The same loop ran from a SuperSU `su.d` script for
three reboots and a screen off/on cycle, then from `install-recovery.sh` for two more reboots.
ADB came back each time, with a few re-enumerations during boot and none after.

Undo: restore the original `install-recovery.sh` and reboot.

## Verified backup

Taken over root ADB before any `/system` change, with `busybox dd` via `adb exec-out`, about
5 MB/s:

- All 22 `by-name` partitions except `userdata`, both 4 MiB boot areas, the first 34 and last 33
  sectors (GPT). Each image's MD5 on the host matched an MD5 computed on the frame. Independent
  re-reads of `boot`, `recovery`, `persist` and `wmodem` matched. No `0xCC` filler.
- **`system` differed**, as on the [HRF102](https://github.com/wesbos/photo-frame-dashboard/pull/323):
  in 64 MiB chunks, chunks 0 and 12 differed, and two reads of chunk 12 on the frame a second
  apart also differed from each other. The bytes that change are 2- and 4-byte inode fields.
  Treat `system` as "matches apart from inode metadata".
- `userdata` (13.5 GB, 139 MB used): a raw image was skipped (about 50 minutes at this speed);
  a file-level `busybox tar` of `/data` was kept instead (669 files; 5 sockets skipped).

No restore was tested.

## Security findings

These were present on the unit as received. Evidence is kept privately; no vendor
binaries are attached.

### Preinstalled adware loader `com.android.system.tracelog`

A privileged app disguised as a system component, found running on the first ADB connection.
Static analysis of the APK and the files it unpacked (jadx; nothing was executed). **Confirmed**
means seen in the decompiled code; the rest is marked as inference. Unclassified: the code names
no malware family.

| Field | Value |
| --- | --- |
| Package / path | `com.android.system.tracelog` v2.0, `/system/priv-app/nonpoisonous/nonpoisonous.apk`, signed with the public AOSP test platform key |
| APK SHA-256 | `e61bd68801277c4b8260dcd4bea54cb34aef5bb6009aaae564f73c41bcd52622` |
| Processes | `com.android.system.tracelog`, `com.android.system.tracelog:remote`, `com.android.onego.w`, `com.android.lep.gojia` |
| Decoy components | `com.travesty.Scumble`, `cn.Giorgetto.Priestess`, `cn.swashbuckler.metten.Ziziphus`, `com.android.lep.gojia.client.*`, `com.android.onego.w.apclient.*` |
| Identifiers | manifest `PYChannelId=8400057`; broadcasts `com.bingo.*`, `com.fjriememgy.*`, `android.intent.action.hw.{INSTALL,PADDED,FAILED,REPLY}` |
| Permissions | `INSTALL_PACKAGES`, `DELETE_PACKAGES`, `WRITE_SECURE_SETTINGS`, `FORCE_STOP_PACKAGES`, `READ_LOGS`, location, `READ_PHONE_STATE`, `SYSTEM_ALERT_WINDOW`, `RECEIVE_BOOT_COMPLETED`, among others |

It unpacks three payloads from its own assets into its data folder and loads them with
`DexClassLoader` (confirmed in code). On this unit all three were byte-identical to the APK's
assets; inference: none had been replaced by a download.

| Payload | SHA-256 | Behaviour (confirmed in code) |
| --- | --- | --- |
| `app_dex/g10.jar` (asset `g10.jar`) | `c4d5a50d96f312f3d389b9b8693badb0bb248d2050a89893e1ee2c1442706579` | "MarketCenter": fetches a list of apps from its server, downloads and installs them silently (hidden `PackageManager.installPackage`, falling back to `pm install` through `sh`/`su`), launches them while the screen is off, uninstalls apps the server names, runs a server-supplied shell command (`<startcmd>`), and replaces itself with a newer jar. Reports IMEI/IMSI/ICCID, Wi-Fi MAC, cell IDs, model, whether `su` exists and **the list of installed apps** |
| `app_dex/f6.jar` (asset `f6.jar`) | `153bfb72504ecd8abed5976fc8807a86bc819eeb3608bc0dd3f3b95daf75dd37` | Ad SDK 3.0.0.0: notification and full-screen overlay ads, opens URLs, offers ad APKs through the normal installer. Sends IMEI, MAC (turns Wi-Fi on briefly to read it), model and GPS location |
| `files/eelworm.zip` (asset XORed with `0x50`) | `f617dc5f553f60f931f3afbd3c8b83e6a5704a87d8d6ee656b45db4c8a7ff916` | Plugin loader: every 8 hours asks a server for a component, saves it under `files/.data/` and runs the entry point the server names. Sends a device profile (IMEIs, IMSIs, MACs, `Build` fields, chipset, IP location) |

**Any app can make it install an APK (confirmed in code, not exercised).** g10 registers a receiver for
`android.intent.action.hw.INSTALL` with no permission; an intent with `function=install` and
`path=<apk>` is installed with g10's system privileges. It did not reference `srtd`.

Servers (decoded from obfuscated strings; all on port 9080 except eelworm's). Not contacted from
this side; listed so others can block or look for them:

```text
jar1.android51.net      payload download fallback (/8400057/{f6,g10}.jar)
p151125.android51.net   g10: upgrade, QuietSetupListServlet, QuietSetupReportServlet, statistic
p151125.haiwai51.net    g10 fallback
i151125.infourl.net     f6: /ads/requestAds.do, /ads/reportAds.do
www.mzeibiyr.com        eelworm: /7ve5.do (device report)
www.ywupscsff.com       eelworm: /fud.do (plugin scheduler)
```

What happened on this unit, from its saved state:

- g10 wrote `request_last` = **2025-08-28 08:54 UTC** before a `QuietSetupList` request: it
  tried to reach its server then (by the device clock at that time, seven days after the
  firmware build date). No value a server reply
  would leave was present, and every table in `market_center.db` and `fgdatabase.db`
  (`soft_list_tb`, `downloads`, `installpackages`, `popads`) was empty. Inference: no reply
  arrived, or nothing was installed.
- eelworm stays dormant until an hourly counter reaches 150 (`org.b.a.p.a()`, threshold in
  `org.b.a.b`). A saved `TIMES=13` is probably that counter. Inference: it never activated.
- No emulator, debugger, country or SIM checks were found in the decompiled payloads.

**Checks without root:** `pm path com.android.system.tracelog`; `ps` for the process names
above; `dumpsys alarm | grep -E 'bingo|fjriememgy|tracelog'`; unexpected APKs in
`/sdcard/Downloads/`. With root: `app_dex/`, `files/eelworm.*` and `files/.data/` under
`/data/data/com.android.system.tracelog/`.

**Removal used here:** `am force-stop`, `pm clear`, `pm disable-user`, then the
`/system/priv-app/nonpoisonous` folder deleted and a reboot. After the reboot the package was
gone, its data folder was gone, and no process loaded code from `/data`. It lives in `/system`,
so a factory reset would not remove it. Untested: whether the vendor's OTA would put it back
(the Adups updater was removed too).

### `srtd`: likely a root command socket open to every app

`init.sc8830.rc` starts `/system/xbin/srtd` ("SRT Server 1.3.12") as root with
`socket srtserver stream 0777 system system`. `/dev/socket/srtserver` was `srwxrwxrwx`. The
binary's imports are `accept`, `read`, `popen`, `fread`, `write`: it runs what it reads as a
shell command and returns the output, which would let any app run commands as root. Inferred
from the imports and strings; the protocol was not exercised. Removed (`stop srtd`,
binary deleted). It is a oneshot service, so init does not retry.

### SuperSU grants root to every app

`daemonsu` was started by `init.rc` and by `install-recovery.sh`, with no SuperSU manager app
installed. Terminal Emulator, an ordinary app, got `uid=0` from `su` with no prompt. Making
`/system/xbin/su` `0750 root:shell` did not last: after a reboot it was `0755` again. SuperSU
was removed (`su`, `daemonsu`, and the hook moved as above); `adb shell` stayed root.

### Persistent apps ignore `disable-user`

`com.adups.fota`, `com.android.modemassert` and `com.spreadst.validator` are `persistent` system
apps. After `pm disable-user` and a reboot, all three were running again. They were removed from
`/system` instead (copies kept). `com.adups.fota` is the Adups updater; nothing was observed
from it because the frame stayed offline.

### Changes and undo

| Change | Undo |
| --- | --- |
| Removed `/system/priv-app/nonpoisonous`, `/system/xbin/srtd`, `/system/xbin/su`, `/system/xbin/daemonsu`, `/system/app/FotaUpdate`, `/system/app/modemassert`, `/system/app/SprdSlt` | Copy back from the backup with owner, mode and context; reboot |
| `pm disable-user`: `net.frameo.frame`, `com.sprd.systemupdate`, `com.DeviceTest`, `com.sprd.aganisttest`, `com.sprd.validationtools`, `com.sprd.engineermode`, `se.nena.nenamark2`, `com.spreadst.validdate`, `com.android.cellbroadcastreceiver`, `com.sprd.heartbeatsynchronization`, `com.xzy.ic.shutdown` | `pm enable <package>` |
| `install-recovery.sh` replaced | Restore the original |

Not checked: the rest of the framework and SystemUI code. A firmware that shipped these three
may carry more; package absence is not a clean bill of health.

## WebView 106

The framework already names `com.android.webview`, but the stock v44 is vendor-signed, so the
LineageOS build cannot install as an update. The system copy was removed
(`/system/app/webview`, kept in the backup), the frame rebooted, and WebView 106 was installed
with `adb install` as a normal app. No overlay was needed. Logcat then showed
`Loading com.android.webview version 106.0.5249.126`.

Undo: uninstall the data app, copy `/system/app/webview` back, reboot.

## CA roots

GTS Root R1, GTS Root R4 and ISRG Root X1 were added as `f013ecaf.0`, `5acf816d.0` and
`6187b673.0`, the same files and DER hashes as the [SI006 report](si006-uhale.md#fonts-and-https-photos).
None existed before (158 files, no collisions). HTTPS was not tested: the frame was still offline.

## Home HQ kiosk

The upstream kiosk was built with `KIOSK_SITE` (the demo dashboard bundled, served at
`http://127.0.0.1:8765/`), installed with the `WRITE_SECURE_SETTINGS` grant and the navigation
service, and opened with `--ez home true --ez menu_button true`. Rootless Launcher was installed
as the second Home app.

- Settings → Home listed Frameo, Home HQ and Rootless Launcher. Frameo was disabled first; then
  tapping Home HQ in **Settings → Home** saved `always="true"`.
- The floating **Back / Dashboard** buttons appear in other apps (this firmware has no
  navigation bar).
- The owner checked by hand: **Menu → Android settings → Dashboard** works.
- After each reboot the frame opened the dashboard.

## Downloads used

| Item | Source | SHA-256 |
| --- | --- | --- |
| Terminal Emulator 1.0.70 | [F-Droid archive](https://f-droid.org/archive/jackpal.androidterm_72.apk) | `95095176ca3fa421102352ecaea0fffb6d13527db023967a7cfa280f7bc05cb5` |
| Rootless Launcher 3.9.1 | [F-Droid](https://f-droid.org/repo/amirz.rootless.nexuslauncher_30911.apk) | `7fa44d560dc4577374d45176220de2c0b00a71e09d6d148cdea4e0a52d38404a` |
| WebView 106 ARMv7 | [LineageOS prebuilt at 4b0ae494a7dd](https://raw.githubusercontent.com/LineageOS/android_external_chromium-webview_prebuilt_arm/4b0ae494a7dd/webview.apk) | `e2edc1f89ec1608b169da9e7ffc037190b70c7825f0be29694f4cae719980580` |
| CA roots | GTS Root R1, GTS Root R4, ISRG Root X1 from the URLs in the [SI006 report](si006-uhale.md#fonts-and-https-photos) | DER hashes matched it |

## Limits

- One unit, one firmware, never online. Wi-Fi, HTTPS, NTP and the kiosk's online behaviour are
  untested.
- Cold boot without a computer attached, and the boot hook's behaviour when the screen sleeps for
  hours, are untested.
- The cause of the early "USB gone after 2 minutes" state was not established.
- The listing and purchase source were not recorded.

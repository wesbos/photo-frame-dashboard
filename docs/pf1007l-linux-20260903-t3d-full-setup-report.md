# PF1007L September 2026 firmware (20260903, AiMOR 6.2.14) on Linux: Test App ADB, full kiosk setup

One PF1007L on the new `20260903` firmware with **AiMOR 6.2.14** — the first AiMOR 6.2.x in this
repository (every earlier report is 6.0.78). Unlike the unit in
[issue #351](https://github.com/wesbos/photo-frame-dashboard/issues/351), which shipped with root
USB ADB on, this one did not: [T3d](pf1007l-start-here.md#t3d-adb-with-no-additional-tools-required)
(the Test App switch) gave persistent root USB ADB, and everything after that went over USB from an
Arch Linux host. It became a Home Assistant kiosk with no SD card, no boot patch and no time online
under AiMOR, running on a VLAN with no internet access.

Observed on 2026-12-16 with Arch Linux (kernel 7.3.7), `android-tools` 37.0.1 (`adb` 1.0.41),
compared against repository main at `346b712`. This is one unit. Serials, MAC addresses, Wi-Fi and
LAN details, the full About string and the whole-eMMC hash are withheld.

## Unit report

```text
About model / firmware: PF1007 printed on the screen; firmware string read by the owner from the
  About overlay as ...PF1007L-V10-1680.0.2026093 (the overlay dropped a digit); the build props
  give the full date 20260903:
  ro.build.display.id:  astar_m86_8723cs-eng 6.0.1 MOB30R 20260903 test-keys.1
  ro.build.fingerprint: AEEZO/astar_m86_8723cs/astar-m86_8723cs:6.0.1/MOB30R/20260903:eng/test-keys
AiMOR version: 6.2.14
Ports (DC jack, or USB-C only): USB-C only, plus a microSD slot labelled TF (not used)
Cable and port that gave USB data: USB-A to USB-C data cable, direct USB-A port on the Linux host
T3 USB IDs seen / adb devices output: 1f3a:1000 (product "Android", mass storage), adb devices empty
T3d: password YHK88888888 accepted, IS CLOSED -> is open, replug: 1f3a:1002,
  adb shell id = uid=0(root), persist.sys.usb.config=mass_storage,adb, adb_enabled=1;
  all still true after a power cycle
T3b network ADB result (port 5555): skipped (T3d passed)
T4 sunxi-fel version output: skipped
T5 check-dump stage / chunks: skipped
eMMC size in sectors: 30,777,344
Boot partition start sector: 172032 (mmcblk0p6)
Boot image SHA-256 (sector 172032, 31,028 sectors): e7948698ceed44b57591f5b6366293374896cb826695822a6b03924816d177f5
Route used and result: T3d, then T8, WebView 106, CA roots, kiosk, boot fixes; all passed
Host OS: Arch Linux
First failed step and its exact output: none
```

The eMMC size and boot image SHA-256 are identical to the `20260903` unit in
[#351](https://github.com/wesbos/photo-frame-dashboard/issues/351) (same hash
`e7948698…`, computed there on macOS over the same 31,028 sectors at sector 172032). So on this
firmware, as on earlier ones, whether stock ADB ships on varies per unit while the boot image is
the same.

The frame had one factory network saved in `wpa_supplicant.conf`: SSID withheld, PSK `aaaaaaaa`,
not the owner's. It had not joined it. It was removed with `wpa_cli remove_network` and
`save_config`, and was still gone after a reboot.

## Backup over USB ADB

The same method as the [January marker-file report](pf1007l-20260113-marker-file-report.md#a-full-backup-over-usb-adb-no-truncation):
`/sbin/busybox dd` (BusyBox v1.18.3) in 256 MiB chunks through `adb exec-out`. For each chunk the
host checked the exact byte count and rejected runs of `0xCC`, then compared its SHA-256 with a
second read hashed on the frame by `busybox sha256sum`.

This run used [`scripts/adb-emmc-backup.py`](../scripts/adb-emmc-backup.py), which scripts exactly
that method: it auto-detects the eMMC size, reads each chunk, checks the byte count, rejects `0xCC`
runs, compares the host SHA-256 with a second read hashed on the frame, and streams the whole device
into one gzip with a per-chunk manifest.

**Note for anyone scripting this:** the device-side `dd` must have its stderr silenced
(`... 2>/dev/null`). Otherwise BusyBox `dd`'s "N+0 records in/out" lines are merged into the
`exec-out` stdout and add ~31 bytes to each chunk, corrupting the image. A first boot-partition
read came back 4,194,335 bytes instead of 4,194,304 until stderr was redirected.

| Capture | Chunks | Result |
| --- | --- | --- |
| `mmcblk0boot0`, `mmcblk0boot1` | 1 x 4 MiB each | Matched on the first try |
| `mmcblk0`, 15,758,000,128 bytes | 58 x 256 MiB + 180 MiB | All 59 matched on the first try, about 43 s each, ~43 min in all |

The joined image gzipped and read back to the same SHA-256. The boot region at sector 172032 inside
it hashed to `e7948698…`. The frame was offline and AiMOR was still running during the read.

## Lockdown (T8) on AiMOR 6.2.14

As written in [T8](pf1007l-start-here.md#t8-lock-it-down-before-the-frame-stays-online):
Rootless Launcher 3.9.1 installed and set as Home (confirmed on the panel), then
`com.efercro.os.aimor`, `com.yhk.qeota` and `com.DeviceTest` disabled, plus the leftover demo
`com.android.gl2jni`. All showed `enabled="2"` in `package-restrictions.xml`. `su` was then set to
`06750`: an app uid (10035) running `su` was denied, while `su 10035 id` still returned `uid=10035`.
The vendor updater `com.yhk.qeota` on this build reports `versionName=API_10-usaFrame-P-L_Yes-20240603`.

After a power cycle: root USB ADB was still on with `persist.sys.usb.config=mass_storage,adb`, the
packages were still disabled, there was no `:7806` connection, and the panel showed Rootless
Launcher. The disable and lockdown behaved the same as on the 6.0.78 units.

## WebView 106: reboot before the first WebView app starts

The swap followed [section 6 of the PF1007L guide](allwinner-a33-pf1007l.md#6-upgrade-webview-before-using-the-kiosk):
whole stock tree to `/system/homehq-stock-webview`, new tree with `lib/arm/*.so` extracted on the
host, every file read back and SHA-256-compared against the host at staging, in the new tree before
the swap, and live after it. `/system` had 395,536 KiB free before.

The kiosk was **not** started before the reboot, so the stock-WebView crash some units hit when a
WebView app runs before the post-swap reboot did not occur. After the
reboot, `dumpsys package com.android.webview` reported `versionName=106.0.5249.126`, logcat showed
`Loading com.android.webview version 106.0.5249.126` from
`/system/app/webview/lib/arm/libwebviewchromium.so` with no `dlopen` failure, and the kiosk
rendered.

## Certificates: Let's Encrypt's ISRG roots

The owner's Home Assistant uses a Let's Encrypt certificate whose chain anchors on ISRG Root X1/X2
(neither was in the trust store). Both were downloaded from letsencrypt.org, verified by DER
SHA-256, built in the stock format (PEM plus `openssl x509 -text`) and installed 0644 root:root. The
installed DER on the frame re-hashed to the same values. WebView 106 then loaded the dashboard over
TLS with no certificate error.

| Certificate | Android filename | SHA-256 of DER certificate |
| --- | --- | --- |
| [ISRG Root X1](https://letsencrypt.org/certs/isrgrootx1.pem) | `6187b673.0` | `96bcec06264976f37460779acf28c5a7cfe8a3c0aae11a8ffcee05c0bddf08c6` |
| [ISRG Root X2](https://letsencrypt.org/certs/isrg-root-x2.pem) | `8794b4e3.0` | `69729b8e15a86efc177a57afb7171dfc64add28c2fca8cf1507e34453ccb1470` |

## Building the kiosk with JDK 27

The host had only OpenJDK 27. Build-tools 34's `d8` crashes with a `NullPointerException` on classes
from JDK 27; the build passed with build-tools 34's `aapt2`/`apksigner` and the newer `d8` from the
command-line tools (`D8 9.6.0-alpha15`), via a folder of symlinks:

```sh
BT=/tmp/bt; mkdir -p $BT
for f in ~/Android/Sdk/build-tools/34.0.0/*; do ln -s $f $BT/; done
rm $BT/d8; ln -s ~/Android/Sdk/cmdline-tools/latest/bin/d8 $BT/d8
ANDROID_HOME=~/Android/Sdk BUILD_TOOLS=$BT bash dashboard/kiosk/build.sh
```

## Auto-start: the kiosk as the Home app on Android 6

`com.wesbos.homehq`'s `.Home` activity-alias (HOME category) was enabled with
`am start -n com.wesbos.homehq/.MainActivity --ez home true`. `cmd package set-home-activity`
needs API 24, so on this Android 6 build the default was set through the UI instead: Settings →
Home app listed "Home HQ" once the alias was enabled, and the "Select a Home app" chooser's
**Always** button made it the default. `--ez boot true` auto-open was **not** used: `BOOT_COMPLETED`
is gated by a whitelist on these units (logcat `BackgroundManagerService: package not in whitelist:
com.wesbos.homehq`), so the Home-app route is the one that auto-starts.

## Running on a VLAN with no internet

Before joining, `captive_portal_detection_enabled` and `captive_portal_mode` were set to 0,
`ntp_server` to the LAN NTP server and `auto_time` to 1 (all previously unset). The long Wi-Fi
password was typed into the Settings dialog from a second terminal with
`adb shell input text "$(printf %q "${pw// /%s}")"`, which kept it out of the session and shell
history. The frame joined, blocked from the internet by the router; the clock did not set and
Home Assistant was unreachable until the owner added the router rule for this frame's MAC, after
which NTP synced and the dashboard loaded.

## Boot fixes

[`install.sh`](pf1007l-boot-fixes.md) `check`, `apply` and `verify` passed with `MAC` empty
(derived from the serial, a different address from the owner's first frame), `NTP_SERVER` the LAN
NTP server, `WIFI_DEFER=1`, `POWER_FIX=0` and `KIOSK=com.wesbos.homehq/.MainActivity`.
`check` reported SELinux already Disabled on this build. On the first boot after `apply`:
`frame-wifidefer` started Wi-Fi at about 39 s, the wrapper changed the driver's random MAC to the
configured one, the frame had a DHCP address, and the clock was set from the LAN NTP server.
`adb reboot` did not hang on this unit.

## Home Assistant

- The kiosk URL is the Home Assistant dashboard path with `?kiosk`
  ([kiosk-mode](https://github.com/NemesisRE/kiosk-mode) from HACS).
- The frame reuses the owner's existing non-admin Home Assistant user. Login is a web form in the
  WebView; the password was typed privately from a second terminal as above, into the focused field.
- At cold boot the kiosk logs `ERR_INTERNET_DISCONNECTED` and retries every 5 s until the deferred
  Wi-Fi is up (~39 s), then logs `Wi-Fi connected or clock changed, retrying now` and loads. It did
  not stick on the "Connect to Wi-Fi?" screen (that earlier edge case needed Settings in the
  foreground when Wi-Fi connected).

# PF1007L May 2026 firmware (20260529) on Linux: Test App ADB, Home Assistant on a no-internet VLAN

One PF1007 with the smaller 30,535,680-sector eMMC. It became a Home Assistant kiosk with
no SD card, no boot patch and no time online under AiMOR. [T3d](pf1007l-start-here.md#t3d-adb-with-no-additional-tools-required)
(the Test App switch) gave persistent root USB ADB, and everything after that went over USB from
an Arch Linux host. The frame now runs on a VLAN with no internet access.

Observed on 2026-12-14 with Arch Linux (kernel 7.3.7), `android-tools` 37.0.1 (`adb` 1.0.41),
compared against repository main at `346b712`. This is one unit. Serials, MAC addresses, network
details, the full About string and the whole-eMMC hash are withheld.

## Unit report

```text
About model / firmware: PF1007 printed on the screen overlay; firmware string read by the owner as
  YHK.F-null-A33-...-PF1007L-V10-1680.0.20260529 (middle not transcribed)
  ro.build.display.id:  astar_m86_8723cs-eng 6.0.1 MOB30R 20260529 test-keys.1
  ro.build.fingerprint: AEEZO/astar_m86_8723cs/astar-m86_8723cs:6.0.1/MOB30R/20260529:eng/test-keys
AiMOR version: 6.0.78
Ports (DC jack, or USB-C only): USB-C only, plus a microSD slot labelled TF (not used)
Cable and port that gave USB data: USB-A to USB-C data cable, direct USB-A port on the Linux host
T3 USB IDs seen / adb devices output: 1f3a:1000, adb devices empty
T3d: password YHK88888888 accepted, IS CLOSED -> is open, replug: 1f3a:1002,
  adb shell id = uid=0(root), persist.sys.usb.config=mass_storage,adb, adb_enabled=1;
  all still true after a power cycle
T3b network ADB result (port 5555): skipped (T3d passed)
T4 sunxi-fel version output: skipped
T5 check-dump stage / chunks: skipped
eMMC size in sectors: 30,535,680
Boot partition start sector: 172032 (mmcblk0p6)
Boot image SHA-256 (sector 172032, 31,028 sectors): 6c118dc1...
Route used and result: T3d, then T8, WebView 106, CA roots, kiosk, boot fixes; all passed
Host OS: Arch Linux
First failed step and its exact output: none
```

The frame had one factory network saved in `wpa_supplicant.conf`: SSID `B2`, not the owner's.
It had not joined it: no address and no `:7806` connection before T8. It was removed with
`wpa_cli remove_network 0` and `save_config`, and was still gone after a reboot.

## Backup over USB ADB

The same method as the [January marker-file report](pf1007l-20260113-marker-file-report.md#a-full-backup-over-usb-adb-no-truncation):
`/sbin/busybox dd` (BusyBox v1.18.3) in 256 MiB chunks through `adb exec-out`. For each chunk the
host checked the exact byte count and rejected runs of `0xCC`. It then compared its SHA-256 with
a second read hashed on the frame by `busybox sha256sum`.

| Capture | Chunks | Result |
| --- | --- | --- |
| `mmcblk0boot0`, `mmcblk0boot1` | 1 x 4 MiB each | Matched on the first try |
| `mmcblk0`, 15,634,268,160 bytes | 58 x 256 MiB + 62 MiB | All 59 matched on the first try, about 42 s each, 41 min in all |

The joined image was gzipped and read back to the same SHA-256. The boot region at sector 172032
inside it hashed to `6c118dc1`. The frame was offline and AiMOR was still running during the read.

## Lockdown (T8)

As written in T8: Rootless Launcher 3.9.1 installed and started, then `com.efercro.os.aimor`,
`com.yhk.qeota` and `com.DeviceTest` disabled. All three showed `enabled="2"` in
`package-restrictions.xml` within about 3 s. `su` was then set to `06750`: `su 10035 id` still
returned `uid=10035`, and the nested `su 0` was denied.

After a power cycle:
- root USB ADB was still on, and `persist.sys.usb.config` was still `mass_storage,adb`
- the three packages were still disabled and not running
- there was no `:7806` connection
- the panel showed Rootless Launcher

As in the [test-app password report](pf1007l-20260113-test-app-password-report.md), disabling
`com.DeviceTest` did not turn off the ADB it had enabled.

## WebView 106: reboot before the first WebView app starts

The swap followed [section 6 of the PF1007L guide](allwinner-a33-pf1007l.md#6-upgrade-webview-before-using-the-kiosk):
whole stock tree to `/system/homehq-stock-webview`, new tree with `lib/arm/*.so`, every file read
back. `/system` had 405,824 KiB free before.

The kiosk was installed and started **before** the reboot, and it crashed at once:

```text
AndroidRuntime: Caused by: java.lang.NullPointerException: Attempt to invoke virtual method
  'java.lang.String java.lang.String.toLowerCase(java.util.Locale)' on a null object reference
AndroidRuntime:   at org.chromium.android_webview.AwBrowserProcess.g(chromium-SystemWebView.apk-default-524912600:192)
AndroidRuntime:   at com.android.webview.chromium.WebViewChromiumFactoryProvider.<init>(...)
WebViewFactory: Loading com.android.webview version 44.0.2403.119 (code 246011900)
```

Package Manager still had version 44 registered while the 106 code loaded. After a power cycle it
reported `versionName=106.0.5249.126`, logcat showed `Loading com.android.webview version
106.0.5249.126`, and the kiosk ran. Its saved URL had not been stored because of the crash, so it
had to be set again.

## Certificates: Let's Encrypt's YE1 / Root YE chain

The owner's Home Assistant uses a Let's Encrypt ECDSA certificate from the newer hierarchy. The
server sent:

```text
0 s: CN=<Home Assistant host>          i: Let's Encrypt YE1
1 s: Let's Encrypt YE1                 i: ISRG Root YE
2 s: ISRG Root YE                      i: ISRG Root X2   (cross-sign)
3 s: ISRG Root X2                      i: ISRG Root X1   (cross-sign)
```

The frame had neither ISRG root. Both were downloaded from letsencrypt.org, matched against the
host's `/etc/ssl/certs`, and added with mode 0644, owner root, label `unlabeled` (same as the
stock files). There were no filename collisions.

| Certificate | Android filename | SHA-256 of DER certificate |
| --- | --- | --- |
| [ISRG Root X1](https://letsencrypt.org/certs/isrgrootx1.pem) | `6187b673.0` | `96bcec06264976f37460779acf28c5a7cfe8a3c0aae11a8ffcee05c0bddf08c6` |
| [ISRG Root X2](https://letsencrypt.org/certs/isrg-root-x2.pem) | `8794b4e3.0` | `69729b8e15a86efc177a57afb7171dfc64add28c2fca8cf1507e34453ccb1470` |

WebView 106 then loaded the Home Assistant login page and dashboard. Which root it anchored on
was not determined.

## Building the kiosk with JDK 27

The host had only OpenJDK 27.0.1. `javac -source 8 -target 8` still worked, but build-tools
34.0.0's `d8` (R8 8.2.2-dev) crashed in `dashboard/kiosk/build.sh`:

```text
Caused by: com.android.tools.r8.utils.T0: java.lang.NullPointerException:
  Cannot invoke "String.length()" because "<parameter1>" is null
```

The build passed with build-tools 34 and the newer `d8` from the command-line tools
(`D8 9.6.0-alpha15`), using a folder of symlinks:

```sh
BT=/tmp/bt; mkdir -p $BT
for f in ~/Android/Sdk/build-tools/34.0.0/*; do ln -s $f $BT/; done
rm $BT/d8; ln -s ~/Android/Sdk/cmdline-tools/latest/bin/d8 $BT/d8
ANDROID_HOME=~/Android/Sdk BUILD_TOOLS=$BT bash dashboard/kiosk/build.sh
```

The current `commandlinetools-linux_latest.zip` replaced `sdkmanager` with a wrapper around the
new "Android CLI". On first run the wrapper downloads that CLI, and usage metrics are on by
default. `sdkmanager --no-metrics` is refused (`Unknown option`). This worked:

```sh
~/Android/Sdk/cmdline-tools/latest/bin/android --no-metrics --sdk=$HOME/Android/Sdk \
  sdk install build-tools/34.0.0 platforms/android-34
```

## Running on a VLAN with no internet

The frame joined a VLAN that blocks the internet. It reaches only Home Assistant (TCP 443), the
LAN DNS server and a LAN NTP server. Before joining:

```sh
adb shell settings put global captive_portal_detection_enabled 0   # the Android 6 name
adb shell settings put global captive_portal_mode 0                # Android 7+ name, harmless here
adb shell settings put global ntp_server <LAN NTP IPv4>
adb shell settings put global auto_time 1
```

All three were unset before. `settings delete global <name>` undoes each one. Wi-Fi stayed
connected and default (`CONNECTED/CONNECTED`) with no internet. The long Wi-Fi password was typed
into the Settings dialog from a second terminal with
`adb shell input text "$(printf %q "${pw// /%s}")"`, which kept it out of the session and shell
history.

**A misleading offline screen:** before the router allowed TCP 443 to Home Assistant, the kiosk
showed **"Connect to Wi-Fi?"** although Wi-Fi was connected. Packets were dropped, so the page
load hung without an error: the log showed only `Retry still pending after 15000 ms`. From the
source, not tested: the text comes from the last failed load (`ERR_INTERNET_DISCONNECTED`, before
Wi-Fi joined). The network-change receiver that would correct it returns early while the kiosk
is paused, and Settings was in front when Wi-Fi connected. Testing with `busybox wget -O /dev/null http://<ip>:443/` under
`toybox timeout` showed the timeouts. BusyBox 1.18.3's `nslookup` ignores Android's DNS (it asks
127.0.0.1); `ping <name>` uses Android's resolver.

## Boot fixes

[`install.sh`](pf1007l-boot-fixes.md) `check`, `apply` and `verify` passed with `MAC` empty
(derived from the serial), `NTP_SERVER` set to the LAN NTP server's IPv4 address, `WIFI_DEFER=1`,
`POWER_FIX=0` and `KIOSK=com.wesbos.homehq/.MainActivity`.

On the first boot after `apply`:
- `frame-wifidefer` started Wi-Fi at 43.02 s
- the wrapper changed the driver's random `88:00:33:77:...` MAC address to the configured one
- the frame had a DHCP address at about 53 s
- the clock was set from the LAN NTP server, and `frame-lasttime` was written

The frame booted straight into the kiosk. Only one boot was tested.

## Home Assistant

- The kiosk URL is the Home Assistant dashboard path with `?kiosk`
  ([kiosk-mode](https://github.com/NemesisRE/kiosk-mode) from HACS), which hides the header and
  sidebar.
- The frame logs in as a non-admin Home Assistant user.
- With the dashboard loaded, `com.wesbos.homehq` used about 169 MB PSS of 1,026,980 kB RAM, with
  about 9 MB of the 256 MB zram swap in use.
- The dashboard was nearly empty at that point.

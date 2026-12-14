# Sencor SDF1092 10.1" Frameo frame (RK3126, Android 6.0.1, firmware `F6010T_ZhiHeXing_1001`)

Record of one unit, 2026-12-13/14, **Windows 11** host (USB, Android platform-tools, Git Bash). Observations are kept separate from guesses. Unique identifiers (serial, MAC, Wi-Fi, server addresses, key comments) are left out, and so are whole-disk hashes.

## Summary

Sold in Central Europe as the **Sencor SDF1092**. Inside is a Rockchip **RK3126** with **Android 6.0.1** (patch 2016-07-05), 1 GB RAM and 16 GB eMMC. **WebView 107** and Let's Encrypt's **ISRG Root X1** ship in the image, so a web kiosk needs no WebView swap or CA certificate. Its closest documented relative is the [Rollei Smart Frame WiFi 100](rollei-smartframe-100.md). Both run Harmony / ZhiHeXing **`F6010T_ZhiHeXing_1001`** firmware (the older `1001` board revision); this unit's build is newer (2026-05-27 vs 2025-11-07) and has a 16 GB eMMC instead of 32 GB. Shared with the WiFi 100 and the [WiFi 107](rollei-smartframe-107.md) (`_1010`): the RK915 Wi-Fi, Adups 5.24, the same layout up to `userdata` (start sector 2,842,624), and the same 735-byte factory `adb_keys` with no key check. It's also related to the [Veidoo F10](veidoo-f10.md) and the [Runxion ZN-DP1002 (RK3126)](runxion-zn-dp1002-rk3126.md). This build has **no `iotv`**. It **confirms** what the Rollei pages only suspect: there's no RTC, and a boot timeline is recorded below.

- **ADB:** USB ADB worked out of the box. `adbd` doesn't appear to enforce key authorization (see [ADB](#adb)).
- **Root:** a factory **SuperSU 2.45 daemon with no manager app** granted root to **any app UID** without a prompt (tested).
- **Vendor apps:** **Adups FOTA 5.24** registered with its server as soon as the frame was online.
- **Wi-Fi:** the RK915 couldn't join any network on a Wi-Fi 7 router while **MLO** was on.
- **Clock:** there's no RTC chip, so the clock starts at 1970 on every boot.

This unit was set up as an **[ImmichFrame](https://immichframe.dev)** photo display (Immich), not this repo's Home HQ kiosk. The full guide for this model is at <https://github.com/yghrt/sencor-sdf1092-immichframe>.

## How it relates to the known RK3126 frames

| | This unit | [Rollei WiFi 100](rollei-smartframe-100.md) | [Rollei WiFi 107](rollei-smartframe-107.md) | [Veidoo F10](veidoo-f10.md) | [Runxion (RK3126)](runxion-zn-dp1002-rk3126.md) |
| --- | --- | --- | --- | --- | --- |
| Firmware | `F6010T_ZhiHeXing_1001-V1.0.1202605271619` | `F6010T_ZhiHeXing_1001-V1.0.1202511071115` | `F6010T_ZhiHeXing_1010-V1.0.1202603121415` | `F606C_WeiDu_Frameo-V1.0.1202603071359` | `SSA-ZN-DP1002-V1.0.1202509261611` |
| Fingerprint build | `user.wanghy.20260527.161832` | `user.wanghy.20251107.111414` | `user.wanghy.20260312.141337` | `user.wanghy.20260307.135729` | `user.wanghy.20250926.161043` |
| eMMC | 16 GB | 32 GB | 32 GB | — | 32 GB |
| `userdata` start | sector 2,842,624 | 2,842,624 | 2,842,624 | — | 2,842,624 |
| Wi-Fi / WebView | RK915 / 107 | RK915 / 107 | RK915 / 107 | RK915 / 107 | RK915 / 107 |
| `adb_keys` | factory, 735 B, 2021-05-15; host not in it, no prompt | same 735 B, 2021-05-15 | one vendor key, no prompt | — | — |
| `boot` SHA-256 | `025cd9c6…7fd4f` | `b0705d2f…851a1` | `f3ed5ede…4d1a2` | — | — |
| Hidden `iotv` | **not present** | — | — | — | present |

(— = not recorded on that page.) The boot, recovery and kernel hashes differ from both Rollei units, so this is a different, newer build of the same `ZhiHeXing_1001` board line.

**Exterior:** compared only against the Rollei Smart Frame WiFi 100's **product photos**, not a unit in hand and not a teardown, the Sencor SDF1092 looks physically identical. Together with the shared board ID, `adb_keys` and layout, it's probably the same Harmony/ZhiHeXing frame sold under two brands (see Guesses).

`scripts/biuframe-setup.sh` wasn't run. Its profile detection only accepts the BIUFRAME and Akimart fingerprints, so it would stop with `unrecognized build fingerprint`, as it does on the Rollei and the Runxion. Its checks were done by hand instead (below).

## Observations

### Identity

| | |
| --- | --- |
| Sold as | Sencor SDF1092 (Central Europe). Shop and box not recorded |
| About screen | Frameo v1.33.3 (system image v1.30.13, updated) |
| Brand / model | `ro.product.brand=SENCOR`, manufacturer `Harmony`, model `Frame`, device/product `SDF1092` |
| Firmware | `F6010T_ZhiHeXing_1001-V1.0.1202605271619.release-keys`, built 2026-05-27 |
| Fingerprint | `rockchip/rk312x/rk312x:6.0.1/MXC89K/user.wanghy.20260527.161832:user/release-keys` |
| Adups tags | `ro.fota.oem=chiptrip3126_6.0`, `ro.fota.platform=RK3126_6.0`, `ro.fota.device=Frame`, `ro.fota.id=mac` |
| SoC | Rockchip RK3126 (`ro.board.platform=rk312x`, `ro.hardware=rk30board`), 32-bit (`armeabi-v7a`) |
| Kernel | Linux 3.10.0, built 2026-05-27 |
| Android | 6.0.1, API 23, security patch 2016-07-05, `user` build, `ro.debuggable=0`, `ro.secure=1`, `ro.adb.secure=1` |
| SELinux | Permissive |
| Display | 1280x800, 160 dpi, `ro.sf.hwrotation=270` |
| RAM / storage | 1 GB (`MemTotal: 1023552 kB`), zram 128 MiB; eMMC 30,785,536 sectors of 512 B; `ro.config.low_ram` not set |
| Wi-Fi | RK915 (SDIO), 2.4 GHz only, driver `2022-09-19-15:58:35.0f5bc386.Wei` |
| WebView | `com.google.android.webview` **107.0.5304.36** in `/system/app/webview` |
| CA roots | ISRG Root X1 (`6187b673.0`, valid to 2035) present. It's the only ISRG root in `/system/etc/security/cacerts`; ISRG Root X2 is not present |
| RTC | `hctosys: unable to open rtc device (rtc0)`. See [Clock and boot timing](#clock-and-boot-timing) |
| USB | `2207:0006` (Rockchip) as an ADB device, over a **USB-A (PC) to USB-C (frame)** data cable. USB-C to USB-C not tried |

### Partition layout

| Name | Device | Start (sector) | Size (KiB) |
| --- | --- | --- | --- |
| `uboot` | `mmcblk0p1` | | 4,096 |
| `misc` | `mmcblk0p2` | | 4,096 |
| `resource` | `mmcblk0p3` | | 16,384 |
| `kernel` | `mmcblk0p4` | | 12,288 |
| `boot` | `mmcblk0p5` | 90,112 | 12,288 |
| `recovery` | `mmcblk0p6` | 114,688 | 32,768 |
| `backup` | `mmcblk0p7` | | 65,536 |
| `cache` | `mmcblk0p8` | | 131,072 |
| `metadata` | `mmcblk0p9` | | 16,384 |
| `kpanic` | `mmcblk0p10` | | 4,096 |
| `system` | `mmcblk0p11` | 614,400 | 1,048,576 |
| `radical_update` | `mmcblk0p12` | | 65,536 |
| `userdata` | `mmcblk0p13` | **2,842,624** | 13,971,456 |

Whole-partition hashes (read with `su`, nothing written; SHA-256 computed from the verified backup):

| Partition | Header | SHA-256 | MD5 |
| --- | --- | --- | --- |
| `kernel` (p4) | `KRNL` | `190c1d6768860cb8dd827718bcf77debfc54584294ae287102870e5ae759adea` | |
| `boot` (p5) | `ANDROID!` | `025cd9c645afbe187ed0ee07b630540ed41bf717a53626966dcd9e6703a7fd4f` | `63f159f7d177765919d54e1c7173d871` |
| `recovery` (p6) | `ANDROID!` | `40dab1f07d10496c069fbe5da56e7bb2cf5a63e44433e852fc7aabdbd542f0e3` | `d36913050cf8a174b3a1dcdf7d886310` |

### ADB

- USB ADB worked out of the box. `adb devices` showed `device`, and no authorization prompt was ever seen. SystemUI is disabled from the factory, so a prompt couldn't appear anyway.
- `/data/misc/adb/adb_keys` (dated 2021-05-15, from the factory image) holds **one factory key** whose comment is a developer's `user@laptop` name (not reproduced here). **The host's key is in neither `/data/misc/adb/adb_keys` nor `/adb_keys`** (the latter doesn't exist), yet the host connects. So `adbd` doesn't appear to enforce key authorization despite `ro.adb.secure=1`. Anyone with USB access gets a shell.
- `adbd` runs as `shell`. No network ADB (`service.adb.tcp.port` not set). The Frameo route (Settings → About → Beta program → ADB access) wasn't needed.

### Root

- `/system/xbin/su` and `/system/xbin/daemonsu` are Chainfire **SuperSU 2.45** (`su -v` → `2.45:SUPERSU`). `/init.rk30board.rc` has `service daemonsu /system/xbin/daemonsu --auto-daemon` and runs `chmod 06755` on both. `/system/bin/install-recovery.sh` also starts `daemonsu`.
- **No manager app (`eu.chainfire.supersu`) is installed.** The daemon listens on `@eu.chainfire.supersu`. Running `su 10044 /system/xbin/su 0 id` (the kiosk app's UID) returned `uid=0`, so **any app gets root without a prompt**. With SELinux permissive, a compromised app, or a WebView exploit in the kiosk, gets the whole device.
- `adb exec-out "su -c 'dd …'"` is byte-exact through SuperSU **2.82**. It was checked against `boot`: same MD5 and same byte count. This check was done before the backup.

### Vendor apps and services

| Package | Path | Notes |
| --- | --- | --- |
| `net.frameo.frame` | `/system/priv-app/Frameo.apk` | Preferred HOME |
| `com.adups.fota` 5.24 | `/system/app/FotaUpdate` | Granted only `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `CHANGE_NETWORK_STATE`, `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`. Bundles Firebase Analytics. It registered (`mid` set) the first time the frame was online, and checked again at each boot (`check_freq=2940`). Its Firebase database held only the factory first-open events, the advertising-ID hash was empty, and the upload queue was empty. |
| `com.adups.fota.sysoper` | `/system/app/FotaUpdateReboot` | Adups helper |
| `android.rockchip.update.service` | `/system/app/RKUpdateService` | `ro.product.ota.host=www.rockchip.com:2300` |
| `com.cghs.stresstest` 2.3.1 | `/system/priv-app/StressTest` | System UID, **persistent**: the process starts at boot even when the package is disabled, then stays empty |
| `com.DeviceTest` | `/system/priv-app/DeviceTest` | Factory test |
| `com.android.systemui` | | Disabled from the factory |

- **Not found:**
  - `/system/bin/iotv`, `/system/xbin/iotv`, or a `run_iotv` service in the init `.rc` files.
  - UPX-packed binaries in `/system/bin` or `/system/xbin`.
  - `init.d`/`su.d`, device admins, accessibility services, notification listeners or accounts.
- Running init services of note: `p2p_supp_rtl`, and `ril-daemon` (with no modem). `getbootmode` (marked `#stresstest`) is disabled.

### Network

- After the setup below, the frame's connection tables (`/proc/net/tcp*`, `udp*`) were sampled every 5 s for 3 minutes. The only traffic was the kiosk → its LAN server, and DHCP.
- ImmichFrame Android listens on **TCP 53287 on all interfaces, without authentication**. It's its `RpcHttpServer`: `/next`, `/previous`, `/pause`, `/on`, `/off`, `/brightness`, `/settings`.

### Wi-Fi and Wi-Fi 7 routers

On a TP-Link Archer BE3600 (dual-band Wi-Fi 7) with **MLO enabled**, the frame couldn't join *any* of the router's 2.4 GHz networks: open, WPA2, guest or IoT.
- `dmesg` showed `direct probe to <bssid> (try 1/3 … 3/3)` then `authentication with <bssid> timed out`. No probe response was received, and the router's system log showed nothing.
- The MLO network's 2.4 GHz part appeared on the frame as a hidden BSS with `[WPA2--CCMP]`.
- **Turning MLO off fixed it immediately**: `send auth` → `authenticated` → `associated`.

### Clock and boot timing

One `adb reboot`, with the kiosk (ImmichFrame) as the only HOME app, on 2.4 GHz WPA2 Wi-Fi. Times are from the frame's `logcat`, counted from kernel start:

| Time | Event |
| --- | --- |
| ~24 s | `NetworkTimeUpdateService` starts; the clock still reads 1970-01-01 |
| **~25.5 s** | Kiosk started as HOME (`START u0 … cat=[android.intent.category.HOME] … immichframe`) |
| 25.6 s | `AlarmManagerService: Setting time of day to sec=1621036800`: a **2021-05-15** default date |
| ~32.5 s | `wpa_supplicant: CTRL-EVENT-CONNECTED` |
| **~35.7 s** | Network time set (`Setting time of day to sec=…`), about 3 s after Wi-Fi |
| 31–38 s | SurfaceFlinger "Boot is finished (31044 ms)", then `BOOT_COMPLETED` |

So for about the first 10 s, the kiosk runs with a 2021 date, and HTTPS requests can fail in that window (compare the Runxion's "kiosk learned to wait for the clock"). ImmichFrame's photos come over HTTP from the LAN server. Its weather icons (HTTPS) may miss the first load. Time until the first photo appeared wasn't measured: the server was only reachable at the destination.

Also logged at `BOOT_COMPLETED`: `Unable to launch app eu.chainfire.supersu … process is bad`. Root still worked as configured afterwards: adb gets root, and the app UID is denied.

## Backup (read-only, verified)

Following the [biuframe backup](biuframe-setup-guide.md) checks by hand. The script itself refuses this fingerprint.

- Command: `adb exec-out "su -c 'dd if=/dev/block/mmcblk0 bs=1048576 count=1388 2>/dev/null'"`. That's 2,842,624 sectors = everything before `userdata`, streamed through `sha256sum` and `gzip -1`. It took 215 s over USB.
- Byte count matched exactly: 1,455,423,488 bytes; 423 MB gzipped.
- The SHA-256 of the stream matched the SHA-256 of the gzip read back.
- `boot`, `recovery` and the first 16 MiB of `system`, re-read from the frame, matched the image (MD5).
- Not filler: `0xCC` makes up 0.09% of the image, and all 256 byte values appear in the first MiB.
- **State captured:** after the SuperSU 2.82 update (see below), so `/system/xbin` isn't factory. Everything else in `/system` is stock. Kept private by the owner. **Restore not tested.**

## What was done (owner-approved, in order; record, not a procedure)

| # | Command | Result | Undo |
| --- | --- | --- | --- |
| 1 | `adb install ImmichFrame_v52.apk` (ImmichFrame Android, `minSdk` 23) | Installed; WebView mode works on the stock WebView 107 | `adb uninstall com.immichframe.immichframe` |
| 2 | `su -c 'pm disable net.frameo.frame'`, **wait 20 s**, reboot | ImmichFrame is the only HOME and starts at boot. The first try, rebooted at once, lost the change, because `package-restrictions.xml` is written with a delay. Check with `su -c 'grep enabledCaller /data/system/users/0/package-restrictions.xml'` | `su -c 'pm enable net.frameo.frame'` |
| 3 | `adb install` SuperSU **2.82** manager (signer `CN=Chainfire`, cert SHA-256 `E9:85:1F:C1:78:F6:C0:13:B1:82:F0:F3:FA:BE:34:DC:BC:BC:F5:06:7E:F9:3E:79:89:CF:DA:D9:E8:BC:57:C2`), then **Start → update binary → Normal**, tapped by hand on the panel | `su -v` → `2.82:SUPERSU` (`/system/xbin/su`, `daemonsu`, `supolicy`, `.tmpsu`, `daemonsu_old`) | Binaries: restore from a backup. Manager: `adb uninstall eu.chainfire.supersu` |
| 3a | (Mistake, recorded) The first, remotely driven attempt took SuperSU's **TWRP/CWM** path and wrote `/cache/recovery/command` (`--update_package=/cache/recovery/update.zip`) plus installer files | Deleted before any reboot. This frame has stock Rockchip recovery | `rm -f /cache/recovery/*` |
| 4 | SuperSU settings: Default access **Deny**, notifications off; "ADB shell" allowed | App UID (`su 10044 /system/xbin/su 0 id`) exits 1; `adb shell su` works | Change it in SuperSU (opening it doesn't need root) |
| 5 | `su -c 'pm disable <pkg>'` for 23 packages: both Adups packages, the Rockchip updater, both test apps, browser, HTML viewer, gallery, music, MusicFX, RockVideoPlayer, sound recorder, MediaFloat, 5 live wallpapers, Pico TTS, OpenWnn, print spooler, BT MIDI, Downloads UI. Waited 20 s | 25 disabled (with Frameo and SystemUI). The kiosk, WebView, Settings, LatinIME and SuperSU still work after reboots | `su -c 'pm enable <pkg>'` |
| 6 | `settings put secure install_non_market_apps 0` | `adb install` still works | set it back to `1` |

Shell notes:
- The frame's toolbox has no `awk`, `sed` or `cut`, and `pidof` ignores its argument.
- Pushing a script and running `su -c 'sh /data/local/tmp/x.sh'` avoids quoting problems. Nested quotes between PowerShell, adb and `su -c` often broke.
- In Git Bash, set `MSYS2_ARG_CONV_EXCL="/dev;/sys;/data;/system;/proc"` so device paths aren't rewritten.

## Kiosk: ImmichFrame

- **[ImmichFrame](https://immichframe.dev)** Android v52, as HOME, pointing at an ImmichFrame server (HTTP) next to Immich on the LAN, with ImmichFrame's authentication secret.
- WebView mode on, with the stock WebView 107. SplitView, weather and clock rendered.
- Remote testing before the move used Tailscale's Linux ARM build in userspace mode, plus Android's global HTTP proxy, because the Tailscale app needs Android 8+. Details are in the linked guide. Removed before deployment.

## Guesses, not confirmed

- The Sencor SDF1092 and the Rollei Smart Frame WiFi 100 are probably the same product under two brands: same exterior in product photos, same `F6010T_ZhiHeXing_1001` board ID. Internals weren't compared beyond firmware, partitions and `adb_keys`.
- Harmony / ZhiHeXing seems to build the same `F6010T` board for several brands (Rollei, Sencor), with `_1001` and `_1010` marking board revisions, as the Rollei WiFi 100 page notes. Adups' `chiptrip3126` tag and the Veidoo's `ChipTrip` suggest the same vendor chain. Partition tables were only compared at the `userdata` start.
- `adbd` probably ships with key checking compiled out. That's inferred from a connection with no matching key and no possible prompt, matching the Rollei's observation, but it hasn't been confirmed in the binary.
- `biuframe-setup.sh` would probably work after adding this fingerprint as a profile, but that wasn't tried.

## Not tested

- This repo's **Home HQ** kiosk, Firefox kiosk, `apply` steps (WebView 106 swap, certificates, nav bar, zram), and `su.d` under SuperSU 2.82.
- Restoring the backup (loader mode / `rkdeveloptool`). The reset pinhole and stock recovery weren't tried.
- Long-term stability (24 h+), recovery after a router outage, and time from power-on to the first photo at the destination.
- Other Sencor SDF1092 units or firmware versions.

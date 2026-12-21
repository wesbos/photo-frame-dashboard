# SOMY M10R5 10.1" (Frameo, Rockchip rk312x, Android 6.0.1)

Record of one unit, tested on 2026-12-20 from a Linux host (CachyOS). Observations are kept
separate from guesses. The serial, MAC addresses, IP addresses and whole-disk hashes are left out.

**This is not the M10R5 in [somy-m10r5.md](somy-m10r5.md).** That one is an Allwinner A33. This
unit has the same brand and model name, but it's a Rockchip rk312x board with a different build.
Don't use the A33 tools, offsets or boot patch on it. Check the fingerprint first.

**Short version:** root ADB came from the [Frameo SD-card route](../scripts/frameo-adb-setup/README.md),
with two Android 6 fixes to `adb_setup`. Home HQ now runs as Home with Frameo disabled. That needed
one `/system` edit, because Rockchip's low-RAM mode killed the kiosk whenever another app opened.

## Identity

| Item | Value |
| --- | --- |
| About screen | `SOMY.M10R5.v2026091120` |
| Fingerprint | `rockchip/rk312x/rk312x:6.0.1/MXC89K/user.llm.20260911.201816:user/release-keys` |
| Brand, model, manufacturer | `SOMY`, `M10R5`, `rockchip` |
| Board | `ro.board.platform=rk312x`, `ro.hardware=rk30board`, `RK30_ANDROID6.0.1-SDK-v1.00.00` |
| Build | `user`, `ro.secure=1`, `ro.debuggable=0`, SELinux permissive |
| Security patch | 2018-11-05 |
| RAM | 1 GB, `ro.config.low_ram=true` |
| Display | 1280×800, 160 dpi |
| WebView | `com.android.webview` 106.0.5249.126 |
| Frameo | `v1.33.3_-_OTA_test` (versionCode 82111), updated system app over `/system/priv-app/DP_Frameo` |
| Vendor updaters | `android.rockchip.update.service` 1.8.1, `com.muxintu.app.mxota` 1.2.6 |
| USB IDs seen | `2232:0006` (ADB) and `2232:0011` (MTP + ADB) |
| Time zone as shipped | `Europe/London` |
| eMMC | 31,268,536,320 bytes |

### Partitions

From `mtdparts` on the kernel command line (`rk29xxnand`, 512-byte sectors). It boots from eMMC
(`storagemedia=emmc`).

| Partition | Start sector | Size |
| --- | --- | --- |
| `uboot` | 0x2000 | 4 MiB |
| `misc` | 0x4000 | 4 MiB |
| `resource` | 0x6000 | 16 MiB |
| `kernel` | 0xE000 | 12 MiB |
| `boot` | 0x14000 | 16 MiB |
| `recovery` | 0x1C000 | 36 MiB |
| `backup` | 0x2E000 | 64 MiB |
| `cache` | 0x4E000 | 128 MiB |
| `metadata` | 0x8E000 | 16 MiB |
| `kpanic` | 0x96000 | 4 MiB |
| `system` | 0x98000 | 1 GiB |
| `radical_update` | 0x298000 | 64 MiB |
| `userdata` | 0x2B8000 | rest |

| Image | SHA-256 |
| --- | --- |
| `uboot` | `1ef51058f1d7014ab5b8c84d7fd7d8813fb2e4d8de8a6e896e4302c433513db9` |
| `kernel` | `aeab2cb76ed472ac2d7b7f69801c3fc679dfaed05e45fd9fdef49789423f4d4e` |
| `boot` | `1f57c7a6c72ae60738d5410143f0f32db515d96e72932d7a2b4a09b58fa91239` |
| `recovery` | `eafe778fb063d63bc21346b2b69391a373e6f11c355329950d67600ad1656f41` |

### Closest relatives in this repo

- [Wozinsky WRC-32 (#339)](https://github.com/wesbos/photo-frame-dashboard/pull/339) and the
  Frameo 105K in [#313](https://github.com/wesbos/photo-frame-dashboard/issues/313): also `rk312x`
  on Android 6, but different builds.
- [Denver PFF-1015](denver-pff-1015.md#low-ram-mode-kills-every-app-you-leave): the same low-RAM
  app kill, fixed the same way.

## Root ADB with the Frameo SD-card route

Before this, TCP 5555 was closed. The reset button only rebooted the frame and never reached
Rockchip maskrom.

`scripts/frameo-adb-setup` worked once two things were fixed for this frame:

1. **No `base64` command.** This build has no standalone `base64` and no busybox, only
   `toybox base64`. Stock `adb_setup` fails at `invalid supplied public key`. The fix probes for a
   working `base64` first. The card's `result.txt` then reports `Base64 implementation: toybox`.
2. **Only a malformed vendor key.** `/data/misc/adb/adb_keys` held just the vendor's `,QAAAA…` line,
   the same case as the Frameo 159K in
   [#342](https://github.com/wesbos/photo-frame-dashboard/pull/342) and
   [#343](https://github.com/wesbos/photo-frame-dashboard/pull/343). It cleans to nothing, so stock
   `adb_setup` stops at `invalid current key snapshot`. A local fix for this was used. It isn't part
   of this page's PR, because those two PRs already cover it.

The installed Frameo is newer than the builder's default version code, so the package was built
with `--version-code 99999999`. A failed run shows a red "Failed to install APK" screen. The
successful run showed green, and the card's `result.txt` ended in `done`.

After that, `adb shell su 0 id` returns `uid=0(root) … context=u:r:toolbox:s0` over USB and over
Wi-Fi on port 5555. The shipped `su` gives root with no prompt.

ADB access doesn't depend on Frameo. It comes from `persist.sys.usb.config=mtp,adb`,
`persist.adb.tcp.port=5555`, `adb_enabled=1` and the key in `adb_keys`. All of these were still in
place after Frameo was disabled and the frame rebooted.

## Backup

Raw images of the first 4 MiB of `mmcblk0` and every partition except `userdata`, read with `dd`
over `adb exec-out` and checked against an on-frame `md5sum`. Every image matched except `system`
(see the next section).

## Vendor bug: `daemonsu` restarts every 5 seconds

`/init.rockchip.rc` starts `service daemonsu /system/xbin/daemonsu --auto-daemon` in `class main`,
with no `oneshot`. The real daemon forks away and the launched process exits, so init restarts the
service every 5 seconds for as long as the frame is on. `init.svc.daemonsu` reads `restarting`.

Each restart remounts `/system` read-write and back. `dmesg` shows
`EXT4-fs (mmcblk0p11): re-mounted` about four times every 5 seconds, with no `su` calls running.
The superblock mount count was about 2,000.

What this means:

- A raw read of `system` is never byte-stable. Two reads differed in the superblock and around the
  journal. The image passes `e2fsck` after a journal replay on a copy. The only other complaint,
  inode 7's size, is a known `make_ext4fs` quirk.
- `/system` is briefly writable all the time, and the eMMC sees steady small writes.
- A script that remounts `/system` can lose the race and find it read-only again. Remount, write and
  check in one quick on-frame script, and retry if the check fails.

Not fixed here. A real fix would need a `boot.img` ramdisk edit.

## Updaters disabled

```sh
adb shell su 0 pm disable-user --user 0 android.rockchip.update.service
adb shell su 0 pm disable-user --user 0 com.muxintu.app.mxota
```

Undo with `pm enable`.

## Kiosk as Home

Stock Launcher3 and SystemUI are both disabled by the vendor (`enabled="2"`), so Frameo was the
only Home app.

Home HQ installed and rendered fine on WebView 106. This unit runs the dashboard bundled in the APK
([`KIOSK_SITE`](../dashboard/kiosk/README.md#a-page-bundled-in-the-apk-no-server)) at
`http://127.0.0.1:8765/`.

Android 6 has no `set-home-activity`, so the plan was the Home chooser. The chooser opened, but the
kiosk was killed within a second (`Killing … com.wesbos.homehq … user request after error`), Frameo
restarted itself, and the chooser closed. The same kill happened later when the kiosk's menu opened
Android Settings. The floating Back and Dashboard buttons died with the kiosk process and didn't
come back.

### Low-RAM mode kills the kiosk

This is the Rockchip patch described on the
[Denver PFF-1015](denver-pff-1015.md#low-ram-mode-kills-every-app-you-leave). With
`ro.config.low_ram=true`, switching tasks kills the app you left unless it's on the `<prev>` list in
`/system/etc/lowmem_package_filter.xml`. On this frame that list doesn't include Frameo or Home HQ.

Fix, one `/system` write, original kept as `.bak` next to it:

```xml
<prev package="com.wesbos.homehq"/>
...
<empty package="com.wesbos.homehq"/>
```

Each line goes after the last existing entry of its kind. ActivityManager reads the file at boot,
so reboot after. Undo: remount `/system` read-write, copy the `.bak` back, reboot. Mind the
`daemonsu` remount race above.

After the reboot, opening Settings from the kiosk menu no longer kills the kiosk, and the floating
buttons show over Settings.

### Steps, in order

```sh
adb shell am start -n com.wesbos.homehq/.MainActivity --es url 'http://127.0.0.1:8765/'
adb shell am start -n com.wesbos.homehq/.MainActivity --ez home true
adb shell pm grant com.wesbos.homehq android.permission.WRITE_SECURE_SETTINGS
adb shell settings put secure enabled_accessibility_services com.wesbos.homehq/com.wesbos.homehq.NavigationService
adb shell settings put secure accessibility_enabled 1
adb shell am start -n com.wesbos.homehq/.MainActivity --ez bootanim_exit true
adb shell su 0 pm disable-user --user 0 net.frameo.frame
# then the lowmem_package_filter.xml edit above, then wait for
# package-restrictions.xml to show enabled="3" for net.frameo.frame, then reboot
```

With Frameo disabled, Home HQ is the only Home app, so Android picks it without a chooser. After the
reboot: the frame booted straight to `com.wesbos.homehq/.Home`, Frameo and both updaters stayed
off, Wi-Fi reconnected, USB and Wi-Fi ADB both worked, and the navigation service was bound. No boot
logo stayed on screen, but `bootanim_exit` was already on, so it's not known whether it's needed.

Undo: `pm enable net.frameo.frame`, then `--ez home false`.

## ADB tips for this build

- `adb shell su 0 sh <<EOF … EOF` hangs. This `adb shell` never passes end-of-input. Push the script
  to `/data/local/tmp` and run `adb shell su 0 sh /data/local/tmp/script.sh`.
- A pipe inside `adb shell "su 0 sh -c '… | …'"` hung once. The pushed-script form didn't.
- `toybox tar` on `/data` blocks forever on Frameo's Realm named pipes under
  `/data/data/net.frameo.frame`. Exclude FIFOs and sockets.
- `adb exec-out su 0 dd if=… bs=1048576` streams partitions fine.

## Guesses (unverified)

- The Frameo restart after the chooser may have been Frameo noticing it was no longer in front,
  not part of the low-RAM kill.
- Other rk312x Frameo builds may ship the same `daemonsu` init service. Check
  `getprop init.svc.daemonsu` and `dmesg` for repeated remounts.

## Not tested

- A full eMMC backup, or any restore.
- The hosted demo or any HTTPS dashboard. Android 6 may need the
  [Let's Encrypt root step](somy-m10r7.md#https-to-workersdev-isrg-root-x1-in-the-user-store).
- Whether the boot logo stays without `bootanim_exit`.
- Stopping the `daemonsu` restart loop.

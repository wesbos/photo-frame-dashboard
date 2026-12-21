# Pastigio 15-inch Frameo frame (`FRAME157`, RK3326, Android 8.1)

Report from one unit tested on 2026-10-12 using an Apple silicon Mac running
macOS. Original ADB findings: [issue #39](https://github.com/wesbos/photo-frame-dashboard/issues/39).
The related [FRAME156 report](pastigio-frame156.md) covers a different model.
Mainline Linux and Omarchy on a third unit: [pastigio-frame157-linux.md](pastigio-frame157-linux.md).

**Verified result:** holding the power button while connecting power and USB
opened Rockchip Loader. After a verified backup, adding the host's public ADB
key gave authorized USB ADB and access to the shipped `su`. CPU `interactive`
scaling at 408–1,008 MHz matched fixed-maximum press performance while spending
most measured idle time at 408 MHz.

## Identity

| Item | Observed value |
| --- | --- |
| Brand / size | Pastigio / 15-inch |
| About model / Android model | `DPF Frame 157` / `FRAME157` |
| Firmware | `FrameO.DP105F.v2026051219` |
| SoC / userspace | Rockchip RK3326 / `armeabi-v7a` |
| Android / security patch | 8.1.0, API 27 / 2020-11-05 |
| Display | 1920×1080, 170 dpi |
| WebView | `com.android.webview` 106.0.5249.126 |
| Storage | 61,071,360 × 512-byte sectors, 31,268,536,320 bytes |
| USB IDs | ADB `2222:0006`; Rockchip Loader/BootROM `2207:330d` |

Frameo initially showed v1.30.19 (69880). After joining the beta program it
updated to v1.32.12_-_OTA_test (78071). The firmware string above was recorded
after that app update.

## USB and Loader access

A USB-A to USB-C data cable through a hub enumerated on the Mac. Direct C-to-C
failed to enumerate with the tested connection. A keyboard worked in the
frame's USB-A host port.

Frameo **Settings → About → Beta Program → ADB Access** was enabled and computer
photo transfer was off. ADB stayed `unauthorized` through replugging and reboot,
without an authorization popup. The saved userdata showed SystemUI installed
but disabled; that is a possible explanation for the missing popup.

The sole power button was the useful boot control. The frame normally starts
as soon as wall power is connected; holding power after shutdown did not start
this unit.

1. Disconnect both wall power and USB.
2. Hold the power button before reconnecting wall power and USB.
3. Confirm USB `2207:330d` and a responding Loader with `rkdeveloptool ld`.
   The display stayed black while Loader was available.

Chip and flash queries confirmed RK3326 and the storage size above. USB/query
results distinguish Loader entry from a blank screen during ordinary startup.

## Verified backup and ADB authorization

> **This is a record of one unit, not a step-by-step procedure.** The patch and write tooling used
> for the userdata `adb_keys` write is not in this repo, and `xrock` was not pinned to a release.
> Before any flash write, try the simpler routes other Frameo owners used: accept Frameo's own ADB
> warning on screen ([FRAME156](pastigio-frame156.md)), and toggle ADB Access off and on with USB
> connected (see the Runxion row in the [device index](devices.md)).

### Reader needed for the full backup

Stock Loader reads returned `0xCC` filler at and beyond sector `0x10000`
(32 MiB), despite reporting success. The official RK3326 USB helper had the
same limit. We used the pairing in `RKBOOT/RK3326MINIALL.ini` from Rockchip rkbin
commit [`89047911f4a630293bb11d4375c0245e138c95d6`](https://github.com/rockchip-linux/rkbin/tree/89047911f4a630293bb11d4375c0245e138c95d6):

| Binary | SHA-256 |
| --- | --- |
| `rk3326_ddr_333MHz_v2.06.bin` | `42df91c81530560ee42940f7fcee2e50847357d8ffc61376dd1d49d1bc5b04ca` |
| `rk3326_miniloader_v1.35.bin` | `a759a5add0db60e5a4dc99cea04cd84be704d07a1e708bda9006ec2e7e06abbc` |
| `rk3326_usbplug_v1.36.bin` | `886b3ff055df92411ceddb9f851cbee753a93203bab55f5711f7c69fd1874f71` |

DDR and miniloader contents matched the stock capture. In this exact USB
helper, changing four bytes at file offset `0x908c` from `ee031032`
(`mov w14, #0x10000`) to `0e008012` (`mov w14, #-1`) raised the shared read limit.
The patched helper's SHA-256 was
`3f27fc0e248d8f1a96c1b5356449b333feafb16caa2b854e5354083cf8649090`.
These bytes and offsets are specific to the pinned helper.

`rkdeveloptool rd 3` entered fresh BootROM, then
`xrock maskrom <DDR binary> <patched USB helper>` uploaded the reader into RAM.
USB transport used RC4 enabled, as described in [xrock's PX30 notes](https://github.com/xboot/xrock#px30).
The reader identified itself as `USB-MSC`; `rkdeveloptool ld` still labeled it
Maskrom. Flash queries and repeated reads established readiness.

The complete addressable-flash capture passed exact byte count, SHA-256/gzip
readback, GPT CRC checks and ten independent device rereads. Boot, recovery,
uboot, system samples and userdata samples were among the matching reads.
Stock boot partition SHA-256:
`434afd333333e3fbb027baa43ebdf1954bf23f840272748f9246d040cb4ceb68`.

### Adding the host's public key

The saved userdata had no `/data/misc/adb/adb_keys`. On a local copy of its ext4
filesystem, we added the host's public ADB key at `/misc/adb/adb_keys`, which
becomes `/data/misc/adb/adb_keys` on Android. Existing trusted keys should be
preserved. File metadata was uid 1000, gid 2000, mode 0640, with SELinux context
`u:object_r:adb_keys_file:s0`.

Filesystem checks and key-file readback passed. Comparing original and edited
userdata produced 14 changed ranges totaling 61,440 bytes. Each range's live
bytes matched the backup before writing; original bytes were retained for undo,
and each write passed device readback. Derive these ranges from the individual
unit's GPT and filesystem: another frame needs its own offsets and original bytes.

After `rkdeveloptool rd 0`, Frameo started normally and these checks passed:

```text
adb get-state        → device
adb shell su -c id   → uid=0(root)
```

Ordinary `adb shell` runs as uid 2000. `/system/xbin/su` supplies root when
requested. Authorized USB ADB also returned after later reboots and a full
power removal.

## CPU scaling

The starting policy for the CPU tests was `userspace` at 600 MHz, with
408–1,008 MHz limits. A matched speed test gave these native-press browser
paint medians, with 36 presses per setting:

| Fixed CPU speed | Median |
| --- | --- |
| 600 MHz | 160 ms |
| 816 MHz | 136 ms |
| 1,008 MHz | 120 ms |

A separate governor comparison kept those limits and the same warm six-row
Solid 2 page on the stock 50 Hz display. Three shuffled rounds measured 36
repeated presses, 12 presses after five seconds quiet, and 90 seconds of idle
residency per condition:

| Policy | Repeated median | After-quiet median | Idle residency at 408 MHz |
| --- | --- | --- | --- |
| Fixed 1,008 MHz (`userspace`) | 112 ms | 144 ms | 0% |
| `interactive` | 112 ms | 144 ms | 97.1% |
| `ondemand` | 112 ms | 144 ms | 92.9% |

We selected **`interactive`, minimum 408000 / maximum 1008000 kHz**, using
frequencies already available on this unit. Peak sampled SoC temperature in the
governor comparison was 58.6°C. Press results are browser Event Timing from
native Android input; idle percentages are `time_in_state` counters. Longer
thermal/power behavior still needs a soak test.

### Apply and undo

First check the unit's identity, supported governors/frequencies, and save its
current governor, limits and `scaling_setspeed` for undo. The CPU files on this
unit are under `/sys/devices/system/cpu/cpu0/cpufreq/`.

The selected live policy was applied with:

```sh
adb shell "su -c 'echo 408000 > /sys/devices/system/cpu/cpu0/cpufreq/scaling_min_freq'"
adb shell "su -c 'echo 1008000 > /sys/devices/system/cpu/cpu0/cpufreq/scaling_max_freq'"
adb shell "su -c 'echo interactive > /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor'"
```

Read those three files back to confirm the selection. To restore this unit's
recorded starting policy, retain the same limits and switch back to fixed
600 MHz:

```sh
adb shell "su -c 'echo userspace > /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor'"
adb shell "su -c 'echo 600000 > /sys/devices/system/cpu/cpu0/cpufreq/scaling_setspeed'"
```

### Wake and startup

Android's sleep/wake path raised `scaling_max_freq` to 1512000 on this unit.
Our local startup service reapplies the selected CPU policy after boot and
display initialization. An `inotify` watch restores the 1008000 ceiling when a
write raises it, while leaving lower restrictions alone. A temporary 816000
ceiling stayed in place during verification.

The final policy passed normal reboot, subsequent sleep/wake and full
power-removal checks: `interactive`, minimum 408000, maximum 1008000.
A persistent setup also needs its CPU startup writes/watch removed when
restoring the original policy.

## Recovery notes

The ADB repair retained the original bytes for each userdata range as its undo
record. Live rollback of those key-file edits was not exercised. Backups,
original ranges and device identifiers remain in private recovery storage.

## Additional unit: FRAME157 with `2211:0006` USB ID (Windows, 2026-10-17)

A second owner's FRAME157 differed from the unit above in USB IDs and firmware,
but matched its platform, layout and route. Tested from Windows 10 with
platform-tools 37.0.1 over a USB-A to USB-C data cable. Observations only;
identifiers (serial, MAC, IP) are omitted.

| Item | Observed value |
| --- | --- |
| About model / Android model | `DPF Frame 157` / `FRAME157` |
| Firmware | `FrameO.DP105F.v2025122915` (older than the `v2026051219` above: built 2025-12-29) |
| Fingerprint | `rockchip/rk3326_32bit/rk3326_32bit:8.1.0/OC/150203:user/release-keys` |
| SoC / Android / patch | Rockchip RK3326 / 8.1.0 / 2020-11-05 |
| Display | 1920x1080, 170 dpi |
| WebView | `com.android.webview` 106.0.5249.126 |
| Storage | `mmcblk2`, 61,063,168 x 512-byte sectors; userdata starts at sector 5612544 (same layout as the FRAME156 table) |
| USB IDs | ADB `2211:0006` named `FRAME157` (the unit above reports `2222:0006`; `2211:0006` matches the FRAME156 report) |
| SELinux / boot | Permissive, `ro.boot.veritymode=enforcing`, `ro.boot.flash.locked=1` |
| Frameo | v1.29.13 system app and HOME activity; `com.android.launcher3` already disabled |
| Root | Shipped `su` returns uid 0 with no prompt; shell is uid 2000 |

ADB authorized without a loader: Frameo **Settings -> About -> Beta Program ->
ADB Access** ON, computer photo transfer OFF, then Accept on Frameo's own ADB
warning and one OFF -> ON toggle with USB connected. The first `adb devices`
showed `unauthorized`; after the toggle it showed `device` and the key
persisted across reboots.

Backup over ADB as root (no flash writes): eMMC sectors 0-5612544
(2,873,622,528 bytes raw, ~585 MB gzipped). Exact byte count, gzip readback,
no `0xCC` 1 MiB blocks, and 11 independent partition re-reads
(uboot, trust, misc, resource, kernel, boot, recovery, security, system,
vendor, frp) all MATCH. Two Windows-specific traps: PowerShell `>` redirection
writes UTF-16LE (BOM `FF FE`), which corrupts a base64 capture; and an
unquoted `su -c dd ... | base64` reads the wrong bytes. Capturing `adb
exec-out` bytes directly from Python, stripping `\r`, and quoting as `su -c
'dd ... | base64'` gave byte-exact results (1 MiB and 4 MiB probes matched
device SHA-256 before the full run).

Kiosk from this repo (`com.wesbos.homehq`) installed, set as Home with `cmd
package set-home-activity`, verified by HOME key focus and a reboot that
returned to the kiosk with ADB. `com.muxintu.app.mxota`,
`android.rockchip.update.service` and `net.frameo.frame` disabled with `pm
disable-user` (each reversible with `pm enable`); Frameo needed one
`force-stop` after the reboot and did not restart within 20 s. The kiosk's
two-finger hold to Android Settings was confirmed by hand on the panel before
Frameo was disabled.

Stability note (unexplained): the frame left the USB bus four times in one
day, each time with a black screen; each recovered via wall power + power
button and showed a fresh `uptime`, i.e. reboots, not sleep. Cables were
untouched for the later events. No crash log was found in pstore/last_kmsg.
This does not block the route above, but a unit that reboots on its own
should be watched before being relied on.

## Fourth unit: Android model `M15R4`, WebView 61 (macOS, 2026-12-21)

Same About name and brand as the units above, but a different Android model name and an older
WebView. Bought from [Amazon US B0DTQ4LLDJ](https://www.amazon.com/dp/B0DTQ4LLDJ). Host: Apple
silicon Mac, platform-tools 37.0.3. Observations from one unit; identifiers are omitted.

| Item | Observed value |
| --- | --- |
| About model / Android model | `DPF Frame 157` / `M15R4` (`ro.product.brand` `Pastigio`) |
| Firmware | `FrameO.DP105F.v2025052119` |
| Fingerprint | `rockchip/rk3326_32bit/rk3326_32bit:8.1.0/OC/195458:user/release-keys` |
| SoC / Android / patch | Rockchip RK3326 / 8.1.0 / 2020-11-05 |
| RAM / display | about 1 GB / 1920x1080, 170 dpi |
| WebView as shipped | `com.android.webview` **61.0.3163.98** at `/system/app/webview` (APK plus `oat/arm` odex/vdex) |
| Storage | `mmcblk2`, 61,194,240 x 512-byte sectors; userdata starts at sector 5612544 (same layout as above) |
| USB IDs | ADB `2211:0006`, product `M15R4` |
| SELinux / boot | Permissive, `ro.boot.veritymode=enforcing`, `ro.boot.flash.locked=1` |
| Frameo | system copy v1.25.7 at `/system/priv-app/DP_Frameo`; v1.33.3 after joining the beta |
| Root | Shipped `su -c` returns uid 0 with no prompt |

### ADB

- Frameo v1.25.7 had no ADB entry. Joining **Settings -> About -> Beta Program** updated Frameo to
  v1.33.3, which added **ADB access** to the same About page.
- With ADB access on, nothing enumerated (no device at all in `ioreg -p IOUSB`) for a long time.
  The cause was the cables: two USB-A to USB-C cables were **charge-only**. A Samsung tablet on the
  same cables charged but did not enumerate either; on a known data cable it enumerated at once.
  Test a cable on a phone or tablet before concluding that a frame's USB-C port has no data.
- Working setup: wall power connected, a **USB-A to USB-C data cable** in the frame's USB-C port, its
  USB-A end in a USB-C to USB-A adapter on the Mac. A USB-C to USB-C data cable never enumerated, as on
  the other units. Bus power alone (no wall power) did not enumerate either.
- Turning ADB access off and on with the cable in gave `device` straight away: no `unauthorized`
  state, no prompt and no key injection.
- After every reboot, ADB came back only after unplugging and replugging the cable at the frame end.
- `persist.sys.usb.config=adb`. USB ADB kept working after Frameo was disabled (unlike
  [`SSA_Frame_20260721`](akimart-zn-dp1002.md)).

### WebView 106 in place of the stock WebView 61

On WebView 61, a Vite-built dashboard stayed blank (`Uncaught SyntaxError: Unexpected token ?` from
optional chaining). `dumpsys webviewupdate` lists only `com.android.webview`, so the WebView had to be
replaced in `/system`, as on the [FRAME156 third unit](pastigio-frame156.md#webview-138-in-place-of-the-vendor-webview-106)
and [Uhale RAM_S101](uhale-ram-s101.md#webview-106-in-place-of-the-stock-webview-61).

1. Backed up sectors 0-5,612,543 with the base64 method from the
   [FRAME156 fourth unit](pastigio-frame156.md#backup-of-everything-before-userdata-verified):
   exact byte count (2,873,622,528), gzip test, and a SHA-256 on the host that matched
   `su -c 'dd ... | sha256sum'` on the frame.
2. Pulled `/system/app/webview` with `adb pull` and compared each file's MD5 with `md5sum` on the frame.
   A `tar` streamed through `su` with `adb exec-out` came out larger than its contents and failed
   `tar -t` on the host (`Damaged tar archive`), so don't use that route for binary files on this firmware.
3. Used the pinned LineageOS WebView 106.0.5249.126 ARM APK (SHA-256
   `e2edc1f89ec1608b169da9e7ffc037190b70c7825f0be29694f4cae719980580`, see
   [allwinner-a33-pf1007l.md](allwinner-a33-pf1007l.md#5-install-a-launcher-and-optional-firefox-fallback)),
   extracted its three `lib/armeabi-v7a/*.so` files, and staged the APK and `lib/arm/` under
   `/data/local/tmp` with an MD5 check.
4. A root script refused existing `/system/homehq-new-webview` or `/system/homehq-stock-webview`,
   checked the staged MD5s, remounted `/system` read-write, built the new tree (root:root, 0755/0644,
   `u:object_r:system_file:s0`), checked it, moved the stock tree to `/system/homehq-stock-webview`,
   moved the new tree into `/system/app/webview`, checked it again, ran `sync` and remounted read-only.
   This firmware has no `awk`; use `sed` in on-device scripts.
5. After `adb reboot`: `dumpsys webviewupdate` reported `com.android.webview, 106.0.5249.126`, logcat
   had no `dlopen` errors, and the dashboard rendered.

Undo: remount `/system` read-write, move `/system/app/webview` aside, move
`/system/homehq-stock-webview` back to `/system/app/webview`, remount read-only and reboot.

### Kiosk and Frameo

Home HQ was set as Home with `cmd package set-home-activity`. After confirming the two-finger hold
reached Android Settings, `net.frameo.frame`, `com.muxintu.app.mxota` and
`android.rockchip.update.service` were disabled with `pm disable-user --user 0`. All three showed
`enabled="3"` in `package-restrictions.xml` about 10 seconds later. After a reboot they stayed disabled
and not running, and the kiosk was in front. Frameo's boot splash still shows briefly before the kiosk.

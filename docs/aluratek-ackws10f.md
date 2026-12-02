# Aluratek 10.1" frame (`ACKWS10F`, Allwinner A33, Android 6.0.1)

Record of one unit, started 2026-12-01. Observations are kept separate from guesses. Unique
identifiers (serial, MAC, IP, Wi-Fi name, eMMC CID) are left out; they live in a private
`backups/` folder. Host: Windows 10 (platform-tools `adb`, WSL Ubuntu with `sunxi-tools` and
`usbipd-win` for FEL).

**Short version:** this frame ships with **root ADB over USB and no key check**
(`ro.adb.secure=0`, `persist.sys.usb.config=mtp,adb`), and a TCP 5555 listener in
`/system/build.prop`. No boot patch, SD card or FEL step is needed to get a root shell. The
firmware is the same `astar_ococci` platform as the [Joyhong JT101F-I02](joyhong-jt101f-i02.md),
but this unit has the stock WebView 44 and a different vendor app.

## Observations (read-only unless noted)

### Identity

| | |
| --- | --- |
| Label / model | `ACKWS10F` (`ro.product.device=ACKWS10F`, `ro.product.model=ACKWS10F`) |
| Manufacturer / brand | `joyhong` / `Frameo1` (the stock app is **not** Frameo; see below) |
| Firmware | `ACKWS10F_A33M_20260324-1856_V02` |
| Fingerprint | `joy/astar_ococci/astar-ococci:6.0.1/MOB30R/20260324:user/test-keys` |
| SoC | Allwinner A33 (`ro.board.platform=astar`, `ro.hardware=sun8i`; `sunxi-fel` reported soc=00001667) |
| Android | 6.0.1 (SDK 23), security patch 2016-07-05 |
| Display | 1280x800, 160 dpi |
| RAM / storage | about 1 GB RAM, eMMC of 30,535,680 sectors, `/data` (`UDISK`) about 27 GB |
| WebView | stock WebView 44 (Chrome 44): ES5 and flexbox only, no CSS grid or variables, no pointer events |
| Root | SuperSU-style `su` and `daemonsu` present |
| Stock apps | `com.idwell.cloudframe` (home and photo app, uid 1000 with INSTALL_PACKAGES, REBOOT, WRITE_SECURE_SETTINGS and INTERNET), `com.waophoto.fota` (updater), `com.joyhong.test` |

### FEL

The A33 was put into FEL on purpose at the start (`1f3a:efe8`), to take a full read-only
partition backup before changing anything. A normal power-up boots Android with ADB. Backed up:
bootloader, env, boot, misc, recovery, metadata, private, frp, empty and system. The
`system` image matched on the device by md5 except the first 64 MiB (ext4 metadata that changes
on every read); the other 1.9 GB matched in three reads. `UDISK` was not imaged.

### ADB and root

- `adb shell id` over USB gives `uid=0` with no prompt on the frame and no key check
  (`ro.adb.secure=0`, `ro.secure=1`, `ro.debuggable=1`).
- `/system/build.prop` has `service.adb.tcp.port=5555`, so `adbd` listens on TCP 5555. Wi-Fi was
  kept off until the vendor apps were disabled, so a keyless connection over Wi-Fi was not
  tried on the stock setup. By the listener and the USB result, it should accept one.
- `com.idwell.cloudframe` can install packages and reboot the frame, and the sibling firmware
  documents vendor servers running root commands. We disabled it before turning Wi-Fi on.

## What we did (one unit, writes were each approved by the owner)

1. Disabled the vendor apps: `pm disable-user --user 0 <package>` for all three. Undo:
   `pm enable <package>`.
2. Installed a kiosk build of this repo's app (`com.wesbos.homehq`) and made it Home
   (`--ez home true`). The Menu button opens Android Settings, so Wi-Fi can still be changed.
3. Turned on key authentication for ADB: set `ro.adb.secure=1` by editing `/system/build.prop`
   (remount `/system` read-write as root), after copying this PC's `adbkey.pub` line into
   `/data/misc/adb/adb_keys`. The TCP 5555 listener was left on and now needs the key.
4. Added swap at app start through `su`: zram 256 MB plus a 512 MB file on `/data`. After the
   dashboard was running, memory stayed at about 205 MB for the app (about 270 to 300 MB with
   the camera grid, Rooms or a full-screen MJPEG camera), free RAM 420 to 530 MB, and the swap
   file was never used.

### Things that went wrong or are worth knowing

- **The frame's toolbox `sed` corrupts files.** An in-place `sed` on `/system/build.prop`
  wrote a NUL byte and a duplicated line. Write the whole file on the PC and `adb push` it.
  The result was verified as a one-character diff against the saved original.
- **`d8` from build-tools 34 crashed on JDK 22** when building the kiosk. Build-tools 35.0.0
  works. `build.ps1` in a derived copy only needed that version number changed.
- **Stock WebView 44** needs ES5 and `XMLHttpRequest`: no `fetch`, grid, CSS variables, `inset`
  or pointer events (use touch events). MJPEG in a plain `<img>` works and used about 40% CPU.
- **Never disable `com.idwell.cloudframe` before Settings is reachable** from the kiosk; the
  owner's rule was to keep a way to Settings first.

## Not tested

- Whether an unknown key is refused on TCP 5555 after step 3 (only the installed key was used).
- The stock trust store (Let's Encrypt roots) and a WebView update; neither was needed because
  the dashboard talks to the LAN over plain http.
- Whether other `ACKWS10F` units share this board and firmware string: only one unit was seen.
- USB on a Mac, other cables, and the recovery partition's behaviour.

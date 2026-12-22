# Wanmine `S104` (`astar_wanmine`, Allwinner A33): hidden Wanmine menu to root ADB and WebView 106

One 10.1" Wanmine-based wall calendar (Android model `S104`) tested on macOS (Apple Silicon) on
2026-12-22. Although it runs the same **Wanmine** vendor app (`com.hxzl.wanminedev`) as the
Spreadtrum `SC103` units ([PR #364](https://github.com/wesbos/photo-frame-dashboard/pull/364),
[PR #368](https://github.com/wesbos/photo-frame-dashboard/pull/368),
[PR #380](https://github.com/wesbos/photo-frame-dashboard/pull/380)), this unit is a completely
different **Allwinner A33** (`sun8i` / `astar`) board running Android 6.0.1 with stock WebView
`44.0.2403.119`.

Updating Wanmine to `1.2.22` exposed the hidden ADB menu, which gave authenticated root USB ADB
(`1f3a:1007`) without an AOA keyboard or FEL/SD-card flashing. Stock WebView 44 was upgraded to
LineageOS ARM WebView `106.0.5249.126` on `/system` (preserving the original tree for rollback),
and Rootless Launcher + Fully Kiosk Browser were installed in `/data`. No firmware partitions were
flashed and no vendor packages were disabled. This is a record of one unit, not a general flashing
guide.

## Match the unit first

| Field | Observed value |
| --- | --- |
| Android model / brand | `S104` / `Allwinner` |
| Product name / device | `astar_wanmine` / `astar-wanmine` |
| Board / platform / hardware | `exdroid` / `astar` / `sun8i` (Allwinner A33) |
| Firmware (`ro.build.display.id`) | `MOB30R.20260416 test-keys` |
| Build fingerprint (`ro.build.fingerprint`) | `Allwinner/astar_wanmine/astar-wanmine:6.0.1/MOB30R/20260416:user/test-keys` |
| Android / SDK / ABI | `6.0.1` / `23` / `armeabi-v7a` |
| SELinux | `Permissive` |
| Vendor app | Wanmine (`com.hxzl.wanminedev`), stock `1.1.16` in `/system/priv-app/Wanmine`, updated to `1.2.22` in `/data` |
| Stock WebView | `com.android.webview` `44.0.2403.119` (`/system/app/webview`) |
| Display | Physical `1280×800`, physical density `160`, override density `190` |
| RAM | `1,026,980 kB` (~1 GiB) |
| Storage layout | Allwinner NAND (`nanda`–`nandn`: `bootloader`, `env`, `boot`, `system`, `misc`, `recovery`, `cache`, `UDISK`) |
| Initial USB (before ADB + MTP) | None (shipped `persist.sys.usb.config=charging,adb` with ADB off) |
| USB with ADB + MTP enabled | Allwinner `1f3a:1007` (`mtp,adb`) |
| `bootloader` (`nanda`) | `33,554,432` bytes, SHA-256 `24c058611216fa01d238149b8fffb3e9520073227af4edcadf86fdc278c4b8e3` |
| `env` (`nandb`) | `16,777,216` bytes, SHA-256 `366149211f37b103851131b8064d3bde238c2eab4beedc8367783061cd04d92a` |
| `boot` (`nandc`) | `16,777,216` bytes, SHA-256 `4f6207bd0834aac173a3fda4c4749e141a0e295552b2456106a0ad1c50060498` |
| `recovery` (`nandf`) | `33,554,432` bytes, SHA-256 `2777f94c59bfae13c0ddc2aee4d1a6e7daeddf77da59608a5fea4549742c80d5` |
| Stock `webview.apk` | `38,439,489` bytes, SHA-256 `a4e64fea3215817749702a63d02471a9e7e6322991967197389f242eb73b6a32` |

Because this unit is Allwinner `sun8i`/`astar` rather than Spreadtrum `sp7731gea`/`sc8830`, check
`ro.board.platform` and `ro.product.model` before assuming another Wanmine guide applies—in
particular, this unit ships with WebView 44 instead of WebView 107.

## What did not work

- **Physical USB keyboard `Win+B` / `Cmd+B` on first-run setup:** Arrow keys and Enter navigated
  the onboarding UI, so the keyboard was recognized, but neither `Win+B` nor `Cmd+B` launched the
  browser.
- **On-screen keyboard settings escape:** Long-pressing `,` on the Wi-Fi password screen opened
  **Android Keyboard Settings (AOSP)** rather than Gboard. Selecting text in Personal Dictionary
  showed **Share** with no target apps, and **Advanced** had no web links or feedback options.
- **USB before switching off Charging mode:** Nothing enumerated on macOS until **Select USB
  configuration** was changed from `Charging` to `MTP`.
- **First USB attach after toggling MTP:** macOS enumerated `1f3a:1007`, but `adb` initially logged
  `Could not clear pipe stall both ends: device not responding` (and `LIBUSB_ERROR_IO` under
  `ADB_LIBUSB=1`). Unplugging and replugging the USB-A to USB-C data cable (while keeping barrel DC
  power connected) cleared the stall immediately and brought up the RSA authorization prompt.

## Working entry route (macOS)

1. **Activate and update Wanmine:** Connect Wi-Fi, pair/activate the calendar in the Wanmine
   companion app, and update Wanmine from `1.1.16` to `1.2.22`.
2. **Open the hidden Wanmine menu:** In **Wanmine Settings → About**, tap **Wanmine version** 5
   times, then tap **Peer ID** 5 times (the same sequence reported on `SC103` with Wanmine `1.2.22`
   in PR #364).
3. **Enable ADB and MTP:**
   - Turn on **ADB** in the hidden menu, then tap **App** to open Android Settings.
   - Go to **About tablet**, tap **Build number** 7 times to unlock **Developer options**.
   - In **Developer options**, confirm **USB debugging** is enabled and change **Select USB
     configuration** from `Charging` to **MTP**.
4. **Connect over USB-A to USB-C:** With barrel DC power connected, plug a USB-A to USB-C data
   cable into the Mac (unplug and replug once if `adb` reports a pipe stall). Accept the RSA
   authorization prompt (`ro.adb.secure=1`).
   - `adb shell id` connected directly as `uid=0(root)` (`context=u:r:shell:s0`), and
     `/system/xbin/su -c id` also returned `uid=0(root)` (`context=u:r:toolbox:s0`).
5. **Persist USB mode:** Running `adb shell setprop persist.sys.usb.config mtp,adb` kept USB ADB
   (`1f3a:1007`) working across reboots. Network ADB (`5555`) was never enabled.

## Security check and backup

- Checked installed packages and `/system/priv-app/SystemUI/`: no `libunionnn.so`, no `xk*`
  packages, and no `com.adups.fota`, `com.sprd.systemupdate`, or `com.DeviceTest` packages were
  present.
- Captured read-only backups of `bootloader` (`nanda`), `env` (`nandb`), `boot` (`nandc`),
  `recovery` (`nandf`), and `/system/app/webview/webview.apk` over USB ADB, and verified every file
  against device `md5sum` digests.

## WebView 106 upgrade (`/system`)

Stock WebView `44.0.2403.119` could not render a modern Home Assistant dashboard. `/system` had
`352.8 MB` free (`1007.9M` total, `655.1M` used), enough to follow the verified LineageOS WebView
`106.0.5249.126` swap from [allwinner-a33-pf1007l.md](allwinner-a33-pf1007l.md#6-upgrade-webview-before-using-the-kiosk):

1. Downloaded official LineageOS ARM WebView `106.0.5249.126` from
   `https://raw.githubusercontent.com/LineageOS/android_external_chromium-webview_prebuilt_arm/4b0ae494a7dd/webview.apk`
   and verified SHA-256 `e2edc1f89ec1608b169da9e7ffc037190b70c7825f0be29694f4cae719980580`.
2. Extracted all `lib/armeabi-v7a/*.so` (`libchromium_android_linker.so`,
   `libcrashpad_handler_trampoline.so`, `libwebviewchromium.so`) on the host.
3. Staged the APK and libraries into `/system/homehq-new-webview` (`root:root`, `0755` dirs, `0644`
   files) and read back every file via `adb exec-out` to verify SHA-256 matches before modifying
   `/system/app/webview`.
4. Moved the original `/system/app/webview` tree intact to `/system/homehq-stock-webview`, moved
   `/system/homehq-new-webview` to `/system/app/webview`, re-verified all live file SHA-256 digests,
   ran `sync`, and remounted `/system` read-only.
5. After reboot, `dumpsys package com.android.webview` reported `versionName=106.0.5249.126` and
   `logcat` confirmed `WebViewFactory: Loading com.android.webview version 106.0.5249.126` with
   `/system/app/webview/lib/arm/libwebviewchromium.so` and no `dlopen` errors.

## Dashboard setup and reboot result

- Installed **Rootless Launcher** (F-Droid version `30911`, SHA-256
  `7fa44d560dc4577374d45176220de2c0b00a71e09d6d148cdea4e0a52d38404a`) and **Fully Kiosk Browser**
  (`v1.61.4`, official APK from `fully-kiosk.com`, SHA-256
  `42df2da1ef35074611159e1b07c7d16a442ba72079b652d1dd7d5168aa43dec7`) into `/data`.
- Disabled Wanmine's two background wake receivers without disabling the package itself:
  ```sh
  adb shell pm disable com.hxzl.wanminedev/.StorageDeviceReceiver
  adb shell pm disable com.hxzl.wanminedev/.sleepandwake.WakeUpAlarmReceiver
  ```
- Opened `am start -a android.settings.HOME_SETTINGS`, selected **Rootless Pixel Launcher**, and
  verified both the `always="true"` Home entry and the disabled components persisted in
  `/data/system/users/0/package-restrictions.xml` before rebooting.
- Configured Fully Kiosk Browser with a local HTTP Home Assistant Start URL and **Launch on Boot**
  enabled.
- **Cable-free reboot test passed:** after unplugging USB and power-cycling, the calendar booted
  into Rootless Launcher, launched Fully Kiosk Browser automatically, and rendered the Home
  Assistant dashboard on WebView `106.0.5249.126`.

## Undo

- **Restore stock WebView:**
  ```sh
  adb shell 'mount -o remount,rw /system && mv /system/app/webview /system/homehq-new-webview && mv /system/homehq-stock-webview /system/app/webview && sync && mount -o remount,ro /system'
  adb reboot
  ```
- **Re-enable Wanmine receivers:**
  ```sh
  adb shell pm enable com.hxzl.wanminedev/.StorageDeviceReceiver
  adb shell pm enable com.hxzl.wanminedev/.sleepandwake.WakeUpAlarmReceiver
  ```
- **Remove installed apps and restore Home:**
  ```sh
  adb uninstall de.ozerov.fully
  adb uninstall amirz.rootless.nexuslauncher
  ```
  Then select **Wanmine** in Android Settings → Home (and disable USB debugging in Developer
  options if desired).

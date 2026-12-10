# LOVCUBE AW101 B (`SC103`, Wanmine): AOA USB keyboard to root ADB

One LOVCUBE AW101 B 10.1" calendar/photo frame (Android model `SC103`) tested on macOS (Apple
Silicon) on 2026-12-10. It shares the `f10_v11_bl_f10_tbd_wifi_1280x800_37v_1v8` Spreadtrum board
with the [Uhale HSB / F10](uhale-hsb-f10.md), runs the **Wanmine** vendor app instead of Uhale, and
used the same **Android Open Accessory (AOA v2) USB HID keyboard** route to open the stock browser,
install Terminal Emulator, and enable authenticated root USB ADB.

Android 6.0 and the stock WebView 107 remain installed. `/system` was not modified, no firmware was
flashed, and no vendor packages were disabled. This is a record of one unit, not a general flashing
guide.

## Match the unit first

| Field | Observed value |
| --- | --- |
| Box / listing name | LOVCUBE AW101 B |
| Android model / brand / name | `SC103` |
| Device | `f10_v11_bl_f10_tbd_wifi_1280x800_37v_1v8` |
| Board / platform | `sp7731gea` / `sc8830` (Spreadtrum) |
| Firmware (`ro.build.display.id`) | `F10_V1.01_20260807_100443` |
| Build fingerprint (`ro.build.fingerprint`) | `4G/sp7731g_z1_32v4_b18_gt_gt028g_4g_x` |
| Android / SDK / ABI | `6.0` / `23` / `armeabi-v7a` |
| Vendor app | Wanmine v 1.2.1 (`com.hxzl.wanminedev`) |
| Stock WebView | `com.google.android.webview` `107.0.5304.36` (`/system/app/webview`) |
| Display | Physical `800×1280`, physical density `160`, override density `190` |
| RAM | `972884 kB` (~1 GiB) |
| eMMC | `30,535,680` sectors (512 bytes) |
| Ports / buttons | Power button, Reset pinhole, USB-C, microSD slot, DC barrel power jack |
| Initial USB (before Computer Transfer) | None (nothing enumerated over USB-C to USB-C or USB-A to USB-C) |
| USB with Computer Transfer enabled | Spreadtrum `1782:4011` (`ptp`, no ADB interface) |
| USB with ADB enabled | Spreadtrum `1782:4012` (`ptp,adb`) |
| `boot` (`mmcblk0p16`) | `19,922,944` bytes, SHA-256 `b044e858c3a335ee23e87b7920fe1dc0a91f66f293e47f7cf02afc510f0073ff` |
| `recovery` (`mmcblk0p21`) | `18,874,368` bytes, SHA-256 `0eac8556b83b2e18d23274324d605e0daa9c2e2ef0909d523e58c83ce2a311d3` |

Neither the Allwinner A33 SD-card/FEL routes nor the Rockchip loaders apply to this Spreadtrum
board.

## What did not work

- **USB-C to USB-C cable:** No USB enumeration on macOS. A **USB-A to USB-C data cable** (via a
  USB-A hub/adapter on the Mac) was required.
- **USB before enabling Computer Transfer:** Even with a verified USB-A to USB-C data cable and
  across a full power-cycle boot, nothing enumerated on macOS until **Computer Transfer** was
  enabled inside Wanmine.
- **Reset pinhole during power-on:** Holding the reset pinhole while plugging in DC power held the
  device in hardware reset (screen stayed black while held, booted normally as soon as released); it
  did not enter a USB loader mode.
- **Network ADB (TCP 5555):** Closed (`Connection refused`) out of the box.
- **Skipping onboarding:** The Wanmine setup screen gated access behind Wi-Fi setup and companion
  app pairing.

## Working entry route (macOS)

1. **Activate and expose USB PTP (`1782:4011`):** Wanmine's setup wizard requires Wi-Fi and
   activating/pairing the frame with the Wanmine companion app before Settings can be reached.
   Once paired and in Settings, connect a **USB-A to USB-C** data cable (with DC power connected)
   and turn on **Computer Transfer**. macOS does not mount PTP/MTP in Finder, so no storage volume
   appears, but `system_profiler SPUSBHostDataType` reports `Spreadtrum` `0x1782:0x4011`.
2. **Open the stock Android browser via AOA v2 HID keyboard:** Follow the
   [Uhale HSB / F10 AOA HID sequence](uhale-hsb-f10.md#1-open-the-browser-through-usb-hid) using
   Python `ctypes` and Homebrew `libusb-1.0`. `GET_PROTOCOL` (request `51`) returned version `2`.
   Registering the standard boot-keyboard descriptor (requests `54` and `56`), sending **Meta+B**
   (`08 00 05 00 00 00 00 00` followed by 8 zero bytes via request `57`), and unregistering the HID
   (request `55`) opened the stock Android 6 browser over Wanmine.
3. **Install Terminal Emulator:** Serve the verified F-Droid APK (`jackpal.androidterm_72.apk`,
   SHA-256 `95095176ca3fa421102352ecaea0fffb6d13527db023967a7cfa280f7bc05cb5`) from a temporary local
   HTTP server restricted to the frame's LAN IP. Download it in the frame's browser, launch the
   installer via `file:///storage/emulated/0/Download/androidterm.apk`, install it, and tap **Open**.
4. **Verify shipped root and enable USB ADB:**
   - In Terminal Emulator, `su -c id` returned
     `uid=0(root) gid=0(root) groups=0(root) context=u:r:toolbox:s0`.
   - Running `su` followed by `settings put global adb_enabled 1` switched USB to `1782:4012`
     (`ptp,adb`). After accepting the RSA authorization prompt (`ro.adb.secure=1`), `adb shell`
     connected directly as `uid=0(root)` (`context=u:r:su:s0`).

## Security check and backup

- Checked `/system/priv-app/SystemUI/lib/arm/` and installed packages for the loader reported on
  other Spreadtrum builds ([sammix-aw105-uhale.md](sammix-aw105-uhale.md)): no `libunionnn.so` and
  no `com.mobile.applock.xk*` / `com.rainbow.xk4` packages were present. Stock OTA packages
  (`com.adups.fota`, `com.sprd.systemupdate`) and `com.hxzl.wanminedev` are installed.
- Verified read-only backups of `gpt_start`, `boot` (`mmcblk0p16`), `recovery` (`mmcblk0p21`),
  `mmcblk0boot0`, and `mmcblk0boot1` were captured over USB ADB and matched device `md5sum` digests
  with no `0xCC` filler. Network ADB (`5555`) was never enabled.

## Dashboard setup and reboot result

- Installed **Rootless Launcher** (F-Droid version `30911`, SHA-256
  `7fa44d560dc4577374d45176220de2c0b00a71e09d6d148cdea4e0a52d38404a`) and **Fully Kiosk Browser**
  (`v1.61.4`, official APK from `fully-kiosk.com`, SHA-256
  `42df2da1ef35074611159e1b07c7d16a442ba72079b652d1dd7d5168aa43dec7`) into `/data`.
- Stock WebView `107.0.5304.36` rendered a local HTTP Home Assistant dashboard directly with no
  WebView swap or CA changes.
- Opened Android's Home picker via `adb shell am start -a android.settings.HOME_SETTINGS` and
  selected **Rootless Pixel Launcher** (verified `always="true"` in
  `/data/system/users/0/package-restrictions.xml`). Enabled **Launch on Boot** in Fully Kiosk
  Browser, and confirmed the left-edge swipe menu provides a physical escape route to Fully Settings,
  Rootless Launcher, and Android Settings.
- Unplugged USB and power-cycled the frame: it booted cable-free into Rootless Launcher, launched
  Fully Kiosk Browser automatically, and displayed the Home Assistant dashboard.

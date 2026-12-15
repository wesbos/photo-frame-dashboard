# NovaRHome 10.1" calendar, model 10K1 (FotoCube, Allwinner A133, Android 11)

A record of **one unit**, bought from Amazon US
([B0FGCSYKWK](https://www.amazon.com/dp/B0FGCSYKWK)), tested on 2026-12-15 from a Linux host
(Arch, x86_64). Issue: #375.
Frames sold under the same name can use different boards and firmware. Check the identity values below
before you copy anything from this page.

The vendor app is "FotoCube calendar" (`com.housebrain.album`), the same app as the Rockchip
FotoCube DPF1501 in #360. This unit has an Allwinner A133 board, so the #360 results do not apply.

Closest relatives in this repo: the [C-2](joyhong-c2-a133.md) and the
[ZN-DP1002C](ssza-zn-dp1002c-a133.md) (also A133 `ceres`, USB `1f3a:1007`). This unit has a different
fingerprint, Android 11, a locked bootloader and different ADB behavior. Do not run the C-2 or
ZN-DP1002C steps on it without a check.

End result: root ADB over USB with no flash write, a verified partition backup, the vendor app off, Wi-Fi
off, and the repo's [kiosk](../dashboard/kiosk/README.md) as HOME.

## Identity

| Field | Observed |
| --- | --- |
| About screen | Device name and model `10K1`, Android 11, build number `DF-15T_V01_20250902` |
| Fingerprint | `Allwinner/ceres_b3/ceres-b3:11/RP1A.201005.006/eng.mid249.20250902.095821:user/release-keys` |
| SoC | Allwinner A133 (`ro.hardware=sun50iw10p1`, platform `ceres`) |
| Kernel / ABI | 5.4.99, 64-bit kernel, `armeabi-v7a` userspace, `ro.vndk.version=30` |
| RAM / storage | About 2.1 GB / eMMC 61341696 sectors (about 31.4 GB) |
| Display | 1280x800 panel. The vendor app holds it in portrait |
| USB | Android: `1f3a:1007`, manufacturer `Allwinner`, product `10K1`, interfaces ADB and MTP. U-Boot fastboot: `1f3a:1010` |
| Build flags | `user` build, `ro.debuggable=1`, `ro.secure=1`, `ro.adb.secure=1`, SELinux Permissive |
| Boot state | `ro.boot.flash.locked=1`, `ro.boot.vbmeta.device_state=locked`, verified boot `green`. A/B slots, dynamic partitions |
| Root | `adbd` runs as uid 0 (`u:r:su:s0`). Setuid `/system/xbin/su` (`-rwsr-sr-x root shell`) |
| WebView | `com.android.webview` 83.0.4103.120 |
| Vendor app | `com.housebrain.album` v2.1.0, an update in `/data/app` over `/system/app/yijing`. Runs as `android.uid.system`. HOME activity `com.qiuzhimeng.photoframespad.SplashActivity` |
| Updaters | `com.rmx.update` (`/product/app/FotaUpdate`, v5.28, persistent), `com.softwinner.update` (`/system/app/Update`, v1.0) |
| Google | No Google Play services |
| Factory state | Developer options on, USB debugging on, Stay awake on, Automatic system updates on |
| Notification | "Serial console enabled. Performance is impacted. To disable, check bootloader." |

### Partitions

Start sector and size in 512-byte sectors, from `/sys/class/block/mmcblk0p*`.

| # | Name | Start | Sectors |
| --- | --- | --- | --- |
| 1, 2 | `bootloader_a`, `bootloader_b` | 73728, 139264 | 65536 |
| 3, 4 | `env_a`, `env_b` | 204800, 205312 | 512 |
| 5, 6 | `boot_a`, `boot_b` | 205824, 336896 | 131072 |
| 7, 8 | `vendor_boot_a`, `vendor_boot_b` | 467968, 533504 | 65536 |
| 9 | `super` | 599040 | 4194304 |
| 10 | `misc` | 4793344 | 32768 |
| 11, 12 | `vbmeta_a`, `vbmeta_b` | 4826112, 4826368 | 256 |
| 13, 14 | `vbmeta_system_a`, `vbmeta_system_b` | 4826624, 4826752 | 128 |
| 15, 16 | `vbmeta_vendor_a`, `vbmeta_vendor_b` | 4826880, 4827008 | 128 |
| 17 | `frp` | 4827136 | 1024 |
| 18 | `empty` | 4828160 | 30720 |
| 19 | `metadata` | 4858880 | 32768 |
| 20 | `private` | 4891648 | 32768 |
| 21, 22 | `dtbo_a`, `dtbo_b` | 4924416, 4928512 | 4096 |
| 23 | `media_data` | 4932608 | 32768 |
| 24 | `userdata` | 4965376 | 56376287 |

Slot `_a` whole-partition SHA-256:

| Partition | SHA-256 |
| --- | --- |
| `boot_a` | `d313ae4459fc2335233adf2080362a843799c9da766408d2bbaaac26892ca2c8` |
| `vendor_boot_a` | `1449e172ab3790c6d829cd06cb236749627b182089dd722be1beed375b60f700` |
| `vbmeta_a` | `692b369bae49de3113b1178e63e30554398897b8c01d55192d37d8007d7caa5c` |
| `dtbo_a` | `e44e3f60db6607d5643519c502732a3ca826c9eb087f7458303bdeabea9215c7` |

`boot_a` and `boot_b` are different.

## Cable

- **USB-C to USB-C:** no enumeration. Two cables tested, with no USB kernel events.
- **USB-A to USB-C:** the frame enumerates. The test used a USB-C hub with a USB-A port. Test the cable
  and the hub port with a phone first: one hub port and cable passed no data.
- The frame gets power from its barrel jack.

## Access out of the box

- USB ADB is on from the factory, but it stays `unauthorized`.
- The "Allow USB debugging?" RSA prompt does not appear. Tested: a replug, and USB debugging off then on with
  the adb server running.
- TCP 5555 is closed. `adbd` listens on TCP `:::5037`. Not tested further.
- The vendor app listens on a TCP port (38895 in one session). Not tested further.

## Getting root ADB (no flash write)

### 1. A keyboard over USB (AOA2)

The frame reports AOA protocol 2. Register a keyboard with control transfers 54, 56 and 57, the method in
[uhale-hsb-f10.md](uhale-hsb-f10.md#1-open-the-browser-through-usb-hid), with the same boot-keyboard
descriptor. This unit used Python `ctypes` and `libusb-1.0`.

- The registration is lost after each MTP session and after a USB re-enumeration. Register again.
- `Meta+B` played a sound and did nothing. `Alt+Tab` did nothing. `Meta+N` opened the notification shade.

### 2. Screenshots without ADB

Send Print Screen (HID usage `0x46`) and release it. Then copy the newest `Screenshot_*.png` over MTP:

```sh
mtp-files > files.txt
mtp-getfile <file-id> screen.png
```

The MTP list is not in time order. Sort by filename to find the newest file.

### 3. Into Android Settings

When the keyboard registers, Android posts **Configure physical keyboard**. Open the shade (`Meta+N`) and
tap the notification on the panel. It opens Settings → Physical keyboard. Its search icon opens Settings
search, and the AOA keyboard can type into it. Search **usb debugging** to open Developer options.

### 4. Wireless debugging

1. In Developer options, turn on **Wireless debugging**, then open it and tap **Pair device with pairing code**.
2. Put the host and the frame on a network where clients can reach each other. A guest SSID with client
   isolation blocked this step. A phone hotspot worked.
3. Pair, then connect:

   ```sh
   adb pair <frame-ip>:<pair-port> <code>
   adb mdns services     # _adb-tls-connect._tcp gives the connect port
   adb devices -l        # the frame connected without adb connect
   ```

The shell was root (`uid=0`).

### 5. USB ADB after pairing

Pairing wrote the host key to `/data/misc/adb/adb_keys`. After `adb kill-server` and `adb start-server`, USB
ADB showed `device` with a root shell. It stayed authorized after reboots. Wireless debugging was off after
each reboot (`adb_wifi_enabled=0`), so use USB from this point.

This route can help other Android 11+ frames that show `unauthorized` with no prompt.

## Backup

Root `adb exec-out dd` from `/dev/block/mmcblk0`, piece by piece: sectors 0-73727 (GPT and the boot0 area),
`p1`-`p23`, and the last 33 sectors (backup GPT). `userdata` was not copied. About 2.4 GB in about 3 minutes
over USB 2. Each piece has an exact byte count, and the host SHA-256 matches a second read on the frame.
A restore was not tested.

```sh
adb -d exec-out "dd if=/dev/block/mmcblk0 bs=1048576 skip=<start/2048> count=<sectors/2048> 2>/dev/null" > piece.img
adb -d shell "dd if=/dev/block/mmcblk0 bs=1048576 skip=<start/2048> count=<sectors/2048> 2>/dev/null | sha256sum"
```

Use `bs=512` with sector values for pieces that do not align to 1 MiB.

## Fastboot and DSU

- `adb reboot bootloader` gives U-Boot fastboot (`1f3a:1010`, "USB Developer").
- Each `getvar` tried, and `getvar all`, fails with `FAILED (remote: ':secure mode,fastboot limited used')`.
  `flashing get_unlock_ability` and `oem device-info` give `unknown cmd`. `fastboot reboot` works.
- OEM unlocking is greyed out: "Connect to the internet or contact your carrier".
- `gsi_tool`, `gsid` and `com.android.dynsystem` are present. The boot and vendor_boot ramdisks hold only
  `avb/q-gsi.avbpubkey`. DSU was not tried. Guess: with the locked bootloader, DSU accepts only a
  Google-signed Android 10 GSI, which is older than this Android 11 vendor.
- No reset pinhole was checked for FEL.

## The vendor app turns Wi-Fi on

About 60 s after `svc wifi disable`, the log shows:

```text
WifiService: setWifiEnabled package=com.housebrain.album uid=1000 enable=true
```

After a reboot, the frame joined its saved network again. `svc wifi disable` alone does not keep this frame
offline. What kept it offline:

```sh
adb -d shell cmd wifi list-networks
adb -d shell cmd wifi forget-network <id>      # for each saved network
adb -d shell pm disable-user --user 0 com.housebrain.album
# undo: adb -d shell pm enable com.housebrain.album, and join the networks again
```

After a `pm` change, check that `/data/system/users/0/package-restrictions.xml` shows `enabled="3"` before a
reboot. One reboot about 25 s after `pm disable-user` lost the change. With FotoCube disabled, HOME is
`com.android.settings/.FallbackHome`, and Wi-Fi stayed off after boot.

## `com.rmx.update`: do not disable it with `pm`

The FOTA app holds INTERNET, REBOOT and RECOVERY. It has Firebase messaging components, but the frame has no
Google Play services.

- `pm disable-user --user 0 com.rmx.update`: after a reboot the app ran again (it is `*PERS*`).
- `pm uninstall -k --user 0 com.rmx.update`: after a reboot it was installed for user 0 again and ran.
  Guess: the reboot came before PackageManager saved the change. Not tested again.
- `pm disable` of its 7 components: the change stayed after a reboot, but the app went into a crash loop,
  with restarts at intervals of about 3 s. Its runtime receiver gets `CONNECTIVITY_CHANGE` and starts
  `SystemActionService`, which fails with "No such service" while the app or its parts are disabled.
- `pm enable com.rmx.update` and `pm enable` of each component stopped the loop.

This unit keeps the app enabled, with no network. Not tried: removing the APK from `/product/app/FotaUpdate`.

The `bms: add to list ...` log lines come from Allwinner's background manager whitelist
(`/vendor/etc/awbms_config`). They do not re-enable apps.

Other changes on this unit:

```sh
adb -d shell settings put global ota_disable_automatic_update 1   # undo: settings delete global ota_disable_automatic_update
adb -d shell pm disable-user --user 0 com.softwinner.update       # stayed disabled after reboots; undo: pm enable
```

## Kiosk

The repo's [kiosk](../dashboard/kiosk/README.md), built on Linux with JDK 17, build-tools 34 and platform 34,
runs on WebView 83.

- `--ez home true` and `cmd package set-home-activity com.wesbos.homehq/.Home` worked. After 30 s,
  `package-restrictions.xml` showed `always="true"`. After a reboot the kiosk was the resumed activity.
- The two-finger hold opens the menu, and **Android settings** opens Settings. Checked by hand on the panel.
- With FotoCube disabled, the display uses its natural landscape (1280x800). To lock it:
  `screenOrientation="landscape"` in the manifest, plus
  `settings put system accelerometer_rotation 0` and `settings put system user_rotation 0`.
- For a frame with no internet, this unit's copy of the kiosk uses a bundled page as the default URL, turns
  off the captive portal probe, and sets `android.webkit.WebView.EnableSafeBrowsing` to `false`.

## Security notes

- Any app can get root through the setuid `su`. The vendor app runs as the system uid and can turn Wi-Fi on.
- The vendor app reaches the internet when Wi-Fi is on. Keep the frame on an isolated network, or offline.

## Guesses, not confirmed

- The C-to-C failure is the USB-C port role, as on other frames in this repo.
- The missing RSA prompt is a vendor change to SystemUI or to `UsbDebuggingActivity`.
- Other NovaRHome units can ship a different board. Match the fingerprint and the build number.

## Open

- What the vendor app's TCP port does.
- A FEL route (reset pinhole), and a restore test of the backup.
- A way to stop `com.rmx.update` that does not cause a crash loop.

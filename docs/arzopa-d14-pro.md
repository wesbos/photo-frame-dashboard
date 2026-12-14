# ARZOPA D14 Pro (RK3566, Android 11)

One unit tested from Windows 11 with PowerShell and Android Platform Tools in December 2026.
The stock Arzopa app exposed USB debugging. The first USB shell already ran as root.
Sideloaded apps survived a reboot, but the frame opened Arzopa again and USB returned to
media transfer. Check all three things separately before relying on an unattended setup.

## Identify the unit

| Item | Observed |
| --- | --- |
| Build display ID | `ArzopaFrame_D14Pro03A_20260413` |
| Device tree compatible | `rockchip,rk3566-gworld-d14pro`, `rockchip,rk3566` |
| Android | 11, API 30, `user` build, security patch 2021-10-01 |
| Display and memory | 2160 × 1440 at 52 Hz, about 2 GB RAM |
| Arzopa Frame | `com.arzopa.frame.server` 5.6.7 |
| Updater | `com.arzopa.ota` 1.0.16 |
| Stock WebView | `com.android.webview` 83.0.4103.120 |

The [D10](arzopa-frame.md) shares the Arzopa menu convention. Its board and Android version
differ. The [P156W](arzopa-p156w.md) runs Frameo. Match the build before following a guide.

## First USB connection

Keep the frame powered and use a USB data cable. **Isolate the frame from untrusted networks
before enabling debugging.** On this unit the toggle also opened network listeners and the
stock daemon did not require host authentication.

1. In Arzopa settings, open **About** and tap the **About title** five times. On 5.6.7 this
   revealed **Test mode**. Use the same fixed code documented in the
   [D10 USB instructions](arzopa-frame.md#getting-adb).
2. Verify the USB connection and compare the build with the table above. These checks assume
   one USB Android device.

```powershell
adb -d shell id
adb -d shell getprop ro.build.display.id
adb -d shell getprop ro.build.version.release
adb -d shell wm size
adb -d shell dumpsys webviewupdate
```

The first command returned `uid=0(root)` without a separate root step. On this unit
`adb -d usb` closed the TCP 5555 listener and kept USB working. TCP 5037 was still listening.
Keep network isolation in place. Turn off Test mode when finished. After a stock reboot we
had to repeat the menu step to get USB debugging back.

Before installing apps we backed up and verified the eMMC prefix through `super`, both eMMC
boot areas and the backup GPT. This excluded `userdata`. We have not tested an offline restore
or an OTA. Keep backups private and specific to the unit.

## Getting a launcher to stay up

Fossify Launcher and Home Assistant Companion installed successfully. Android reported setup
complete, but the Home intent initially went to the provisioning activity. Check the actual
handler as well as the selected Home app.

```powershell
adb -d shell cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME
```

On this unit disabling only `com.android.provision/.DefaultActivity` for user 0 let the selected
launcher handle Home. Even then, Arzopa opened first at boot with KISS selected. A local
extension of the [Frame Home button](../scripts/home-button/README.md) opened the selected
Home app once after boot. This worked with KISS and later Kiosk Satellite. The extension and
our local long-press app switcher are outside this contribution.

**Keep the Arzopa app enabled until you have a working replacement Home and an independent
way back in after a reboot.** It contains the USB toggle. We used a separate local boot
receiver to restore USB debugging and verified it after a reboot. Only then did we disable
`com.arzopa.frame.server` for user 0. Its data remained intact and the separate updater stayed
enabled. To undo those two component/package changes over an independent USB connection,
restore the stock app first, then the provisioning activity if you changed it.

```powershell
adb -d shell pm default-state --user 0 com.arzopa.frame.server
adb -d shell pm default-state --user 0 com.android.provision/.DefaultActivity
```

If the display wakes at **07:00**, check the Arzopa Sleep mode schedule before changing
Android or Home Assistant. Our unit had a daily 23:00–07:00 schedule. Android recorded a
display wake at 07:00 on two mornings with the wake-lock name used by the stock app.

## Home Assistant and WebView

The same dashboard had clipped cards and configuration errors in the stock embedded browser
and worked in Fennec. This was a useful check before making any firmware changes.

The stock framework listed just one provider. Its APK was vendor-signed. Installing Google
WebView as an ordinary app alone did not make it selectable in Developer options.

On our unit a locally built resource overlay added a certificate-pinned Google provider to
`config_webview_packages` and retained the stock default. We tested the mapping temporarily
before installing the overlay under `/vendor/overlay`. After a full reboot, Android listed
both providers as valid, selected `com.google.android.webview` 158.0.8127.93 and completed
both RELRO jobs. The dashboard rendered correctly in Kiosk Satellite.

This was a firmware modification on a nearly full vendor filesystem. We kept a verified
stock vendor image. An incremental OTA may require the original bytes and a full update may
remove the overlay. To switch rendering back to stock when both providers are valid:

```powershell
adb -d shell cmd webviewupdate set-webview-implementation com.android.webview
adb -d shell dumpsys webviewupdate
```

This changes the active provider only. It leaves the vendor modification in place.

## Other observations

- **Wireless debugging:** The Android 11 toggle immediately switched back off. The expected
  SystemUI Wi-Fi debugging confirmation activity was missing. A local boot customization
  enforced host authentication and restored wireless debugging on one approved access point.
  We verified paired TLS access and rejection of an unknown key. The port changed across
  reboots and one move and reboot required pairing again. Keep USB recovery available.
- **Clock:** The system clock and hardware RTC fell back near the firmware build date.
  A trusted HTTPS photo service then showed a black screen because its certificate was
  not yet valid. Correcting both clocks restored photos. Local NTP worked on an isolated LAN.
- **Battery:** The kernel exposed `test_battery`, `test_ac` and `test_usb`. The 50% battery
  reading reported to Home Assistant came from the Linux test supply.
- **Photo display:** Kiosk Satellite worked as Home with Immich Frame Controller in either
  Website or Image URL mode. With controller 0.1.127 and Kiosk Satellite 2026.12.17,
  Image URL with cross-fade kept GPU activity low and tapping the edges stepped forward
  and back. Continuous pan and zoom increased GPU activity in both modes.

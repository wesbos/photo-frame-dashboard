# Winnovo CA151 / AiMOR (Allwinner A537, Android 15)

Two units of a Winnovo CA151 15.6" digital calendar frame, tested 2025-12 from macOS
(Apple silicon). Observations are separate from guesses, and guesses are marked. The first
unit died during PCB pad probing (UART hunting) — the notes below are from the replacement;
unit-to-unit differences are marked where seen.

This is the same `sun65iw1p1` platform as the [PF1508](allwinner-a333-pf1508.md) (Android 15,
64-bit, `a537_pro_arm64` fingerprint family), on a different board (`K789`, 3 GB RAM). Don't
run the A33 (PF1007L) or A133 (PF1506) routes on it.

## Identify it

AiMOR Settings → About showed:

- Firmware version `YHK.C-haoqin-A333-1506-D3072-K789-CA151-Calendar.0.20260731`
- Model `CA151`

Over ADB:

| Property | Value |
| --- | --- |
| `ro.build.fingerprint` | `Allwinner/a537_pro_arm64/a537-pro:15/AP3A.241105.008/…:user/release-keys` |
| `ro.hardware` / `ro.board.platform` | `sun65iw1p1` / `earth` |
| Android | 15 (SDK 35), `user` build, `ro.debuggable=0`, `ro.adb.secure=1`, verified boot `green` |
| ABI / kernel | `arm64-v8a` only / Linux 6.6.102 |
| RAM / storage | 3 GB / 32 GB eMMC |
| Display | 1920×1080 |
| Ports | DC barrel jack for power, one USB-C port. No SD slot |
| USB IDs | `1f3a:4ee1` (MTP, adb off) → `1f3a:4ee7` (adb on); FEL = `1f3a:efe8` |
| Extras | Built-in mic and speaker, LTR-C216R ambient light sensor (auto-brightness works), accelerometer, three top-edge GPIO keys |

## Get ADB

No on-device enable path is known. The hidden-dialog guesses from the A33/A133 notes all
failed, and this firmware's factory-test-app route was not found. What worked on both units
is the **vendor-cloud MITM `12006` injection** in
[`scripts/aimor-network-adb/`](../scripts/aimor-network-adb): pair the frame in the AiMOR
app on a host-managed network, redirect its `:7806` cloud connection through `server.py`,
and inject `inner 12006 'open'` via the inject port. The gadget re-enumerates as
`1f3a:4ee7` and adb answers.

- This needs one paired, online session — the one step that briefly talks to the vendor
  cloud. Capture showed it carries login JWT, a status message (screen size, version ints),
  and heartbeats only.
- **Unit variance:** the first unit answered adb with no prompt (`ro.adb.secure=1` but no
  RSA enforcement seen); the replacement enumerated `unauthorized` until Allow was tapped
  on screen. Assume the prompt may appear.
- Then persist: `settings put global adb_allowed_connection_time 0` (vendor default expires
  the paired key after 7 days idle).
- Wireless ADB: `settings put global adb_wifi_enabled 1` pops a **timed (~15 s)** "Allow
  wireless debugging on this network?" dialog per SSID. The kiosk's opt-in re-arm
  (`--ez adb_wifi true`) keeps rewriting it at boot; the dialog still needs one tap per
  network (scriptable via `uiautomator dump` + `input tap` on the ALLOW bounds).

## Kiosk + Device Owner

Install `homehq.apk` ([`dashboard/kiosk/`](../dashboard/kiosk)) — it targets SDK 28 and
installs fine on Android 15. Then:

```sh
adb shell dpm set-device-owner com.wesbos.homehq/.AdminReceiver
```

landed on the first try on the fresh replacement unit (no Android accounts present). It
gives `/reboot`, `/wifi/enabled`, and `/packages/suspend` on the kiosk's `:8377` control API
— enough to neuter the vendor apps from inside the kiosk. Removing it later needs the app
to call `clearDeviceOwnerApp` or a factory reset, so it is the one sticky step in an
otherwise userdata-only setup.

Set homehq as Home (`am start --ez home true` + `cmd package set-home-activity`), *then*
`pm disable-user com.efercro.calendar` and `com.yhk.qeota`. With both disabled, a socket
audit showed zero remaining vendor-cloud connections — the only outbound traffic was the
kiosk WebView fetching its own configured page.

## Wi-Fi credentials: suggestions are ephemeral

`com.efercro.calendar` owns the Wi-Fi configs as `WifiNetworkSuggestion`s. Disabling it
deletes them from the radio instantly — Wi-Fi drops. Re-pushable suggestions (from the
kiosk's `/wifi/add`) also got torn down ~20 min later with `locallyGenerated` disconnects
on this build.

The durable fix is shell-owned saved networks, which no app owns and nothing purges:

```sh
adb shell cmd wifi add-network '<ssid>' wpa2|wpa3 '<passphrase>'
```

Do this *before* disabling the vendor apps.

## Vendor app exposure (port 8086)

`com.efercro.calendar` runs an HTTP file service on `:8086` for the AiMOR app's LAN upload.
Its `DirectUploadFile` handler joins a client-supplied path under its external-files dir —
`../` survives, giving an **auth-free arbitrary file write anywhere in `/sdcard` as uid
1000** over plain HTTP. FUSE clamps `..` at the media-volume edge (writes targeting
`/data/system` fail), so it cannot escape app storage. Another reason to keep the app
disabled, or to isolate the frame's network.

## Root status: no path known

- `user` build, verified boot green, no `su`, `sys.oem_unlock_allowed=0`, locked
  bootloader with no unlock commands.
- **FEL** (`adb reboot efex`, SoC `0x1919`): non-secure EL1 session. `xfel ddr` fails to
  init DDR on this SoC. SRAM below `0x6c000` is readable/writable but the secure-monitor
  vector table (MVBAR, the prerequisite for the H616/A133 smc-spray trick now in
  sunxi-tools) is not reachable from non-secure state on this silicon — every writable
  region sprayed wedged the session without effect. Dead end short of a BROM/firmware
  leak to disassemble.
- No public firmware images for this board are known; the vendor OTA (`com.yhk.qeota`)
  was disabled before any image URL was captured.

Device Owner + `pm disable-user` covers the management needs a kiosk frame has without root.

# Dragon Touch Classic10: USB root ADB and a WebView 106 dashboard

Report from **one unit**, inspected on **14–15 October 2026** using an Apple silicon Mac.
The purchase listing was not recorded. These observations describe this unit, not every
frame sold under the Classic10 name.

**Verified result:** USB ADB with a root shell, an upgrade from WebView 44 to 106, and
the Home HQ kiosk displaying a working web dashboard. Android remains at 6.0.1.

## Identify this variant

| Property | Observed value |
| --- | --- |
| Model / product | `Classic10` / `astar_ococci` |
| Firmware / display ID | `Classic10_A33M187_20250910-1617_V09` |
| Hardware | `sun8i` |
| Android / SDK | `6.0.1` / `23` |
| CPU ABI | `armeabi-v7a` |
| Display / density | `1280x800` / `160` |
| Stock photo app package | `com.waophoto.smartframe` |
| Stock WebView | `com.android.webview`, `44.0.2403.119` |
| WebView after upgrade | `com.android.webview`, `106.0.5249.126` |
| ADB access obtained | USB, root shell |

The firmware's `A33` marker and `sun8i` hardware suggest an **Allwinner A33-family**
board. The chip was not physically inspected.

This is distinct from both:

- The [Modern10 Charm](dragontouch-modern10-charm.md), which shares the platform and
  stock photo app package but has a different model and firmware.
- The [Classic10 Charm / Frameo](dragontouch-classic10-charm.md) unit:
  model `Classic10 charm`, firmware `Classic10 charm_A33M_20260323-1608_V01`, stock
  Frameo and WebView 106, with root ADB obtained over Wi-Fi. That report's access method
  and setup steps are not evidence for this unit.

No Rockchip setup script or PF1007L boot patch was applied to this Classic10.

## USB ADB observations

The Mac obtained a working USB ADB connection and a root shell. The initial USB cable
type, authorization prompt behavior and factory-reset state were not recorded, so this
report does **not** establish that USB debugging is enabled on every factory unit or
that authorization is bypassed. Network ADB was not part of the verified access path.

With Android platform-tools installed and the frame connected, these are read-only
identity checks. With multiple devices, use `adb -s` to select the intended frame:

```sh
adb devices -l
adb shell id
adb shell getprop ro.product.model
adb shell getprop ro.product.name
adb shell getprop ro.build.display.id
adb shell getprop ro.hardware
adb shell getprop ro.build.version.release
adb shell getprop ro.build.version.sdk
adb shell getprop ro.product.cpu.abi
adb shell wm size
adb shell wm density
```

Match the firmware and board before considering any system changes. A working root
shell gives broad access; this report does not establish the state of ADB authentication.

### Second unit: Windows USB and Home key checks

On a second `Classic10` with the same `astar_ococci` product and
`Classic10_A33M187_20250910-1617_V09` build, Windows reported USB VID `1f3a`,
PID `1007` and ADB interface `MI_01`. The existing driver worked on that PC.
Platform Tools 35.0.2 over USB gave a root shell and completed sustained reads.
This unit used Firefox. The WebView upgrade below was tested on the Mac unit.

ADB over Wi-Fi repeatedly went offline on the Windows unit while touch still
worked. This happened with both 37.0.1 and 35.0.2. One read returned only
221,184 of the expected 4,194,304 bytes despite a zero host exit code.
Check the byte count before trusting a capture. The cause was not isolated.

If selecting a Home app appears to do nothing, check Android's setup state.
After matching the unit above, replace `SERIAL` with its local ADB serial.
These commands only read settings:

```sh
adb -s SERIAL shell settings get global device_provisioned
adb -s SERIAL shell settings get secure user_setup_complete
```

On the Windows unit, both returned `0` and Home did not open the selected
Rootless Launcher. After the owner recorded the original values and changed
both to `1`, Home opened Rootless. The settings survived a restart. The two
flags were not tested separately. They affect Android setup beyond launcher
selection, so don't change them routinely. Restoring this unit's original
values could also bring back the Home key problem.

## Backup scope and WebView upgrade

Private live backups were captured for eMMC boot0/boot1 and the bootloader, env, boot,
recovery and system partitions. The capture records report exact byte counts, SHA-256
checks against full gzip readback and no detected `0xCC` filler. Independent re-reads
matched boot0/boot1, bootloader, env, boot and recovery; system was checked with
independent samples, not a second complete partition read. A separate live data archive
and the original WebView directory were retained privately.

These are **not** a verified whole-disk image or an atomic offline snapshot.
**Restore has not been tested.** No backup files, hashes, vendor APKs or identifiers
are included here, and this report supplies no partition offsets or flashing commands.

The system WebView was replaced with a LineageOS ARMv7 build of **106.0.5249.126**,
compatible with API 23. The APK signature and checksum were checked, and the APK and
three native libraries were read back after copying. The original WebView directory,
including its compiled artifacts, was saved first; `/system` was returned to read-only.
After reboot, WebViewFactory reported version 106 and Home HQ displayed the dashboard.

This is a **record, not an installation recipe**: the precise download and its pinned
checksum were not recorded, and the rollback was never run. The PF1007L guide's
[WebView step](allwinner-a33-pf1007l.md#6-upgrade-webview-before-using-the-kiosk) pins a
LineageOS 106 build by SHA-256. Do not replace WebView using an arbitrary APK
or another device's system layout. The prepared WebView rollback was not exercised.

## Kiosk and reboot behavior

Home HQ (`com.wesbos.homehq`) was installed and used with this unit's upgraded WebView.
The dashboard was checked at 1280x800, including weather, calendars and interactive tasks.
The two-finger hold opens the native menu for the launcher, Android settings, Wi-Fi
and dashboard reload. See the [kiosk guide](../dashboard/kiosk/README.md).

The frame initially reset its clock to January 1970 after reboot. The original NTP
server, `2.android.pool.ntp.org`, did not restore the time during the first trial.
With automatic time enabled, `time.google.com` configured as the NTP server and the
local time zone selected, a second reboot restored the time in about 38 seconds
and opened Home HQ automatically. HTTPS certificate checks were not bypassed.

Those are results from this unit and network, not a guarantee of boot timing. Incorrect
system time can prevent HTTPS from loading even when Wi-Fi is connected. A factory-reset
setup, prolonged offline boot and full backup restoration remain untested.

## Separate unit follow-up, 18 October 2026: Firefox cookies after cold power

Another owner-operated Classic10 on a macOS host reported the same firmware string,
`Classic10_A33M187_20250910-1617_V09`, Android 6.0.1/API 23, ARMv7 and 1280x800 display.
Its shipped WebView `44.0.2403.119` was retained; this trial used **Firefox 143.0.4
ARMv7**, build `20251003115653`, and a fullscreen web-app shortcut. Root ADB was available
on Wi-Fi; USB access was not verified on this unit. A verified private backup preceded
the app trials; firmware restoration remains untested. This is a separate report, not
additional verification of the USB/WebView-replacement procedure above.

### A loaded page did not mean authentication survived

The dashboard used a read-only display credential in a persistent Secure/HttpOnly cookie.
A correct-clock Firefox restart retained private-photo access. After cold power removal,
fullscreen navigation returned, but the owner had to reconnect the display to see photos.
Read-only cookie metadata showed that a previously future expiry in 2027 had become a date
in February 1971. Creation/access timestamps were near January 1970; the cookie's path and
security flags were retained. Cookie values were not extracted for this comparison.

Retained early-boot logs showed Firefox starting near the Unix epoch through
`androidx.work.impl.background.systemalarm.RescheduleReceiver`, before Android corrected
the clock. Thus waiting to tap the fullscreen shortcut would not, by itself, prevent the
already-observed background browser startup. The first live observer sample was after
time correction; the retained logs, rather than that late sample, established the ordering.

### Version-specific explanation and tested workaround

The installed Firefox build identifies Mozilla release revision
`08388fb6b18c61dbb3d0baa9bee4e7440b85f671`. In that revision:

- [CookieValidation.cpp](https://hg.mozilla.org/releases/mozilla-release/raw-file/08388fb6b18c61dbb3d0baa9bee4e7440b85f671/netwerk/cookie/CookieValidation.cpp)
  checks expiry against current wall time and the configured client lifetime cap.
- [CookiePersistentStorage.cpp](https://hg.mozilla.org/releases/mozilla-release/raw-file/08388fb6b18c61dbb3d0baa9bee4e7440b85f671/netwerk/cookie/CookiePersistentStorage.cpp)
  repairs an oversized persisted expiry using
  [CookieCommons.cpp's `MaybeCapExpiry`](https://hg.mozilla.org/releases/mozilla-release/raw-file/08388fb6b18c61dbb3d0baa9bee4e7440b85f671/netwerk/cookie/CookieCommons.cpp).
- [StaticPrefList.yaml](https://hg.mozilla.org/releases/mozilla-release/raw-file/08388fb6b18c61dbb3d0baa9bee4e7440b85f671/modules/libpref/init/StaticPrefList.yaml)
  sets `network.cookie.maxageCap` to 34,560,000 seconds (400 days); `0` disables the cap.

This gives a mechanism consistent with a future expiry being clamped relative to a 1970
clock. The exact cookie-rewrite call path was not traced on the device, so this is not a
proven diagnosis of every Firefox authentication loss after reboot.

In an owner-approved trial, Firefox was stopped and the dedicated profile received only
`user_pref("network.cookie.maxageCap", 0);` in `user.js`, with its original app ownership
and private permissions preserved. After normal relaunch, the same display credential
worked. One further owner-operated cold cycle again logged early Firefox startup before
time correction, but retained the future cookie expiry unchanged to the millisecond.
The owner then returned through the launcher/fullscreen shortcut and confirmed private
photos worked **without entering the key again**. No server credential lifetime, cookie
database, certificate validation, system WebView, clock setting or firmware was changed.

This is a **profile-wide policy tradeoff**, not a general setup recommendation: it removes
Firefox's client lifetime cap for every cookie in that profile. Server-side credential
expiry, revocation and authorization still apply. The separate
`network.cookie.fixup_on_db_load` preference was left unchanged. Undo requires restoring
the previous cap setting in both `user.js` and any override Firefox persisted in `prefs.js`,
with Firefox stopped and unrelated settings/ownership preserved. If neither contained an
override originally, remove only the added cap entries and relaunch to restore the default.
Deleting `user.js` alone can leave the persisted override active. Undo does not repair a
cookie already clamped into the past; ordinary reauthentication may still be necessary.

### What to check on a similar unit

Check browser/profile initialization as well as page navigation when investigating the
boot clock. A custom browser shell can wait for a plausible, stable clock before opening
its persistent profile; delaying only a web request does not establish that the profile
was untouched earlier. Do not bypass certificate validation or assume that disabling one
background receiver permanently prevents browser startup.

After a cold cycle, verify time correction, fullscreen return, authenticated content
without credential re-entry, and a physical maintenance/Settings return separately.
A successful HTTPS load proves neither cookie persistence nor unattended startup. This
Firefox trial passed one post-change cold cycle and manual fullscreen return; it does not
establish a controlled causal comparison, automatic startup, extended stability, another
firmware's behavior, or firmware recovery. No new device experiment was performed while
preparing this contribution.

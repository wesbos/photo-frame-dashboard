# Dragon Touch eCalendar 21.5" (Joyhong TM21, Allwinner A133): backup, Home HQ kiosk, WebView 74

A record of **one unit**, worked on from macOS between 2026-12-20 and 2026-12-23. **Everything was done
over ADB with the case closed: no teardown, no flashing, no root exploit.** The factory firmware was not
modified: the dashboard is an ordinary user app, and the vendor calendar is still installed and one command
away. It is a record, not a procedure. Check every identity value below before you copy anything from this page.

End result: the frame boots straight into the Home HQ dashboard, bundled inside the APK so it runs
offline, and it renders correctly on the frame's stock **WebView 74**. Switching Home back to the vendor
calendar was also tested.

Closest relatives in this repo: the [ZN-DP1002C](ssza-zn-dp1002c-a133.md) (same A133 platform and fingerprint
family, same vendor calendar app, same hidden-Settings trick) and the [Joyhong C-2](joyhong-c2-a133.md). The
[kiosk README](../dashboard/kiosk/README.md) covers the app itself.

## Identity

| Property | Observed value |
| --- | --- |
| Model / manufacturer | `TM21` / `joyhong` |
| Firmware / display ID | `TM21_A133082325_V01` |
| Product / device | `ceres_aw` / `ceres-aw` |
| Board platform / hardware | `ceres` / `sun50iw10p1` (Allwinner A133) |
| Android / SDK | `10` / `29`, 32-bit userland (`armeabi-v7a`) |
| Build | `eng` / `test-keys`, `ro.secure=0`, `ro.debuggable=1`, `ro.adb.secure=0` |
| Storage / RAM | about 62.5 GB eMMC (`mmcblk0`, 62,528,684,032 bytes), about 2 GB |
| Kernel | 4.9.170 |
| Panel | 1080×1920 native, run landscape (1920×1080), 230 dpi, about 1335×726 CSS px |
| Home app | `com.fujia.calendar/.ui.DeviceMainActivity` |
| Updater | `com.waophoto.fota` |
| WebView | `com.android.webview` **74.0.3729.186** |
| Preinstalled test browser | `org.chromium.webview_shell` ("WebView Browser Tester") |

The case was not opened. Physical features seen from outside: a sticker over a USB-C port with a pinhole
beside it (see [Recovery](#recovery-not-tested)).

## Access out of the box

- **Wi-Fi ADB** on TCP 5555, root (`uid=0`), no authorization prompt.
- **USB ADB** over the USB-C port, root, enumerates as `1f3a:1001` (Joyhong TM21).
- **Android Settings is hidden.** The route documented for the sibling ZN-DP1002C is calendar Settings →
  About → tap **Model** 10 times within 5 s. It was **not** confirmed on this unit; Settings appeared on screen
  once on its own.

Use `adb -s <serial>` if more than one device is connected.

## Backup first

Done before anything else, over ADB, to a git-ignored `backups/` folder (the script is not in this repo):

- Whole `mmcblk0` plus `mmcblk0boot0` and `mmcblk0boot1`, in 1 GiB chunks.
- Each chunk hashed on the Mac and on the device and compared, then the gzip was read back and checked.
  59 chunks, 0 mismatches. The device hash was taken after the transfer, so a live filesystem could differ;
  none did here.
- Plus `getprop`, partition map, mounts and per-partition SHA-256 for the small partitions.
- The partition names (`bootloader`, `env`, `boot`, `recovery`, `super`, `vbmeta*`, `UDISK`, …) are
  available from `/dev/block/by-name`.

**Wi-Fi was not good enough for this.** The transfer died about 610 MB into chunk 0 (adb went `offline`, the
frame stopped answering ping). The same script finished over USB at roughly 9 MB/s.

**Restore has not been tested.** Treat the backup as the best available record, not a proven way back.

## Do not do this

- **Never `pm disable` or `pm disable-user` the whole `com.waophoto.fota` package.** A boot hook then crashes
  every activity at boot. Wait about 30 s after any `pm` change before rebooting.
- Don't touch the vendor Home app's package. The kiosk goes in beside it.

## Why the dashboard needed changes: Chromium 74

The stock WebView is Chromium 74, older than anything the dashboard was written for. Missing or broken there:

| Feature | First in Chromium | Effect |
| --- | --- | --- |
| Flex `gap` | 84 | Everything collapsed together |
| `aspect-ratio` | 88 | Camera tiles had no height |
| `:has()` | 105 | Toast padding rule ignored |
| Individual `translate:` | 104 | Polaroids misplaced |
| `content-visibility` | 85 | Hidden views still painted |
| `<button>` as a flex container | about 83 | **Children laid out wrongly, see below** |

The `<button>` bug is the unusual one. In 74 a flex `<button>` puts its content in an anonymous inner box
that is only as tall as the content and is vertically centered. Cross-axis stretch, `align-items` and
`margin-top: auto` on children do nothing useful, and CSS alone can't fix it. It showed up as the hero's
"Leave in 15 min" button jammed under the time, chore rings bunched on the left, and clipped event titles.
Small experiments on the frame ruled out the first theory (that flex buttons were unsupported at all).

### What was done about it

The dashboard was built for this unit with these compatibility changes. They are not part of this page's
change, so a stock build of the dashboard will show the problems above.

- Build target `chrome74`, with margin-based fallbacks for flex `gap` generated at build time and switched
  on when a feature check finds gap unsupported.
- A small runtime shim so the margin fallback matches native gap for bare text nodes and out-of-flow
  siblings.
- Fallbacks for `aspect-ratio` and `content-visibility`, and explicit centering for segmented pills.
- On old WebViews only, `<button>` is rewritten to `<div role="button">` as HTML is set, with every `button`
  CSS selector mirrored to `[role=button]`. Modern browsers keep real buttons.
- `:has()` and `translate:` replaced with plain equivalents.

Verification was done on the frame itself over the DevTools socket and by real `input tap`s: all six views
rendered like desktop, taps on the converted buttons changed the route, and the console showed no errors.
Pages still load Google Fonts, so fonts fall back when offline.

## Installing the kiosk

Needs a JDK 17 and the Android SDK (`build-tools;34.0.0`, `platforms;android-34`). On the Mac used here:
`brew install openjdk@17` and `brew install --cask android-commandlinetools`, then accept the SDK licenses
yourself.

```sh
cd dashboard
npm ci && npm run build
export JAVA_HOME=/opt/homebrew/opt/openjdk@17 PATH=/opt/homebrew/opt/openjdk@17/bin:$PATH
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
KIOSK_SITE=$PWD/dist bash kiosk/build.sh
adb install -r kiosk/build/homehq.apk
adb shell am start -n com.wesbos.homehq/.MainActivity --es url "http://127.0.0.1:8765/"
```

`KIOSK_SITE` bundles the built site into the APK and serves it from `http://127.0.0.1:8765/`, so no server
is needed. The result is a user app (`com.wesbos.homehq`, about 83 KB) and the only third-party package on
the frame. Its Home alias is off until you ask for it.

## Making the kiosk Home, and reverting

```sh
adb shell am start -n com.wesbos.homehq/.MainActivity --ez home true
adb shell cmd package set-home-activity com.wesbos.homehq/.Home
```

Wait about 30 s before rebooting. Tested: the Home key lands on the kiosk, and after a reboot the frame came
up on `com.wesbos.homehq/.Home` with the dashboard drawn.

To go back to the vendor calendar:

```sh
adb shell am start -n com.wesbos.homehq/.MainActivity --ez home false
```

Tested: Home then resolves to `com.fujia.calendar/.ui.DeviceMainActivity` and the Home key opens it. A reboot
into the vendor app after reverting was not run. Without making it Home, open the vendor app with
`adb shell am start -n com.fujia.calendar/.ui.DeviceMainActivity`. On the kiosk itself, hold two fingers still
for 1.5 s to open its controls, which include **Open launcher**.

## Gotchas

- **A white screenshot can just be a sleeping display.** `screencap` returned pure white while
  `mWakefulness=Asleep`, even though `screen_off_timeout` is huge. Check `dumpsys power | grep mWakefulness`
  and send `KEYCODE_WAKEUP`.
- **Waking returns to the Home app.** While the vendor app is still Home, a sleep/wake puts it in front,
  not the kiosk.
- **`webview_shell` piles up tabs.** Repeated `am start` creates extra activities and you can end up looking
  at `about:blank`, or at the vendor app. `am force-stop org.chromium.webview_shell`, then one clean
  `am start -a android.intent.action.VIEW -d <url>`.
- **Debugging the kiosk:** its WebView has no debug socket unless launched with `--ez debug true`. A normal
  launch turns it back off. The `webview_shell` socket is `localabstract:webview_devtools_remote_<pid>`; use
  `adb forward` and [`scripts/a133/cdp-eval.mjs`](../scripts/a133/README.md), which picks the first `page`
  target.
- **Wi-Fi ADB is flaky for big transfers.** Use USB for anything long.

## Recovery (not tested)

- **FEL** is Allwinner's boot-ROM USB mode (`1f3a:efe8`), reached with the pinhole beside the USB-C port
  while powering up. It needs `sunxi-tools`. It was **not** tried on this frame, and nothing here flashes it.
- [`scripts/a133/`](../scripts/a133/README.md) holds fel-to-U-Boot and rollback tooling written for the
  [LOOFII C-3](allwinner-a133-loofii-c3.md); it has not been run against this unit.

## Not done

- No Android Settings access confirmed, no GSI/DSU, no change to any partition.
- No restore from the backup, no FEL test, no reboot into the vendor app after reverting Home.
- No photo-library or Wi-Fi-reconnect testing of the kiosk beyond the dashboard views.

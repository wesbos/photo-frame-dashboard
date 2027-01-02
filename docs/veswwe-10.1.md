# VESWWE 10.1-inch Wi-Fi photo frame

> Another frame with the same `VESWWE DP100` About screen reports `ro.product.model` `DP101`,
> Android 10 and WebView 113. It needs none of the steps below; see [veswwe-dp101.md](veswwe-dp101.md).

Investigation started 2026-10-12. This is a record of one owner's unit, not a
flashing guide. Hardware identity is established through stock USB ADB.

Original stock-firmware setup (October 12): owner-controlled launcher and Firefox, a working floating Home
button, and Frameo plus the two vendor updaters disabled. Normal reboots were
verified. A Mac-served webpage rendered with JavaScript through USB while the
frame's internet access remained blocked. No firmware flash or system APK edit
was needed. Account-connected dashboards and standalone kiosk startup have not
been configured.

## Confirmed stock-firmware observations

- Owner describes the frame as a VESWWE 10.1-inch Wi-Fi digital photo frame.
- Owner's About-screen photo confirms hardware brand/model `VESWWE DP100` and
  Frameo version `v1.27.3 (54680)`. This is the app version, not an Android or
  firmware build identifier. No Android version or SoC is visible on this screen.
- The frame boots and displays its settings with the supplied PSU.
- Owner reports one USB-C port and one microSD slot, with no other ports.
- A second Mac connection using a USB-C-to-A adapter and A-to-C cable powered
  the frame on (owner observation). After a delay, macOS enumerated `DP100`,
  USB vendor string `rockchip`, VID:PID `2207:0001`. This confirms USB data on
  that connection. ADB later identified the platform as RK3326.
- Official Android platform-tools 37.0.1 were downloaded from Google into
  ignored diagnostics. Archive SHA-256 matched Homebrew's package metadata:
  `ee39ad5967e95c2a07f04dbcbde96b1a0c916ba376096db5d2f498b7727a5d1d`.
  Initial `adb devices -l` returned an empty device list after USB enumeration.
- macOS exposes one interface named `MTP`, class/subclass/protocol
  `255/255/0`; no ADB interface was seen. A subsequent `adb devices -l` was
  also empty. This was before enabling debugging in Frameo's menu.
- Owner connected the frame to Wi-Fi and applied a router block. Initial
  network ADB port test timed out; ping failed with `Host is down` and macOS
  had no ARP entry for the supplied address. Local reachability must be resolved
  before interpreting this as an ADB result. The private address is omitted.
- After the router adjustment, both the TCP test and `adb connect` returned
  `Connection refused`; ping still received no replies and ARP had no entry.
  ADB was not established. A router rejection remains possible, so this alone
  does not prove the frame's port is closed.
- The About screen shows anonymous analytics sharing enabled. Its peer ID is
  omitted from these public notes; the original photo must not be published
  without redacting it.
- Following the suggested Frameo beta-menu route, owner reported USB ADB
  available. Host confirmed an authorized `DP100` connection; the exact toggles and
  authorization prompts used were not recorded.
- `adb shell` is UID 2000; `su -c id` returns UID 0. SELinux is permissive.
  No boot patch or system APK modification was needed; approved app changes
  and their verification are recorded below.
- Initial attempt to power the frame from a Mac USB port did not power it on
  (owner observation). Cable type and data capability have not been confirmed.
  The Mac USB watcher detected no device during that attempt. This does not
  establish whether the frame supports USB data; the second connection did.

### Identity from ADB

| Field | Observation |
| --- | --- |
| Model / manufacturer | `DP100` / `rockchip` |
| Platform / hardware | `rk3326` / `rk30board` |
| Android / API | 8.1.0 / 27 |
| Security patch | 2020-06-05 |
| Firmware | `DP100_S101_20250705` |
| Fingerprint | `rockchip/rk3326_go/rk3326_go:8.1.0/OC/020325:user/release-keys` |
| ABI | `armeabi-v7a` |
| Display | 1280×800, 160 dpi |
| RAM | 976,548 KiB total |
| WebView | `com.android.webview` 61.0.3163.98 |
| Frameo | `/system/priv-app/Frameo`, v1.27.3, version code 54680 |
| USB configuration after ADB | `mtp,adb` |
| Root | shipped `/system/xbin/su`; `adb root` also works |
| Storage | logical NAND `rknand0`, 60,555,264 sectors |
| Userdata | sector 6,538,240; mounted via `dm-0` as F2FS |
| System / vendor / OEM | ext4, mounted read-only |

Kernel command line reports `storagemedia=nand`, verified-boot state `orange`,
`oem_unlocked=0`, and `veritymode=enforcing`. Do not substitute existing eMMC
device guides or assume a logical NAND image contains physical NAND/OOB data.

### Boot-format preflight

A read-only backup preflight verified a 4 KiB transport hash, then stopped on
the expectation of `ANDROID!` boot magic. No backup was captured at that stage.
Independent reads showed `KRNL` wrappers for boot, kernel and recovery, and
`LOADER  ` for uboot. Boot starts with `4b524e4c28e71400` followed by gzip magic
`1f8b`; its wrapper advertises 1,369,896 payload bytes. The capture preflight was
corrected to check this unit's observed format. No boot modification is planned.

### Root ADB and backup transport

`adb exec-out` through shipped SuperSU translates LF bytes to CRLF: a 4,096-byte
boot probe arrived as 4,106 bytes. Base64 inside `su -c` preserves the payload;
the decoded probe matched the on-device hash. Compression before base64 improved
transfer speed, but this route was still slow.

`adb root` reported `restarting adbd as root`. USB authorization was required
again; owner accepted with "Always allow". A fresh `adb shell id` confirmed UID 0.
This allows direct binary reads without `su` or base64; the 4 KiB probe matched
the on-device hash. Restarting ADB interrupted the running capture, which was
retained privately with an `INCOMPLETE` filename. The direct-root capture starts
from sector zero. This restarts only adbd; no boot or system partition was edited.

A private live archive of `/data/system`, `/data/misc`, `/data/property` and
`/data/data/net.frameo.frame` passed gzip/tar checks (538 entries, 1,604,065 bytes
compressed). This is not an atomic userdata snapshot, excludes photos and most
app data, and skips tar warnings for live special files. Firmware verification
is tracked separately.

The first complete direct-root capture passed byte count, gzip readback and
`0xCC` checks, plus fresh hashes for uboot, trust, resource, kernel, boot,
recovery, system and vendor. Verification stopped on an OEM mismatch. Two
fresh 128 MiB OEM reads were identical; each differed from the capture in just
one byte, partition offset `0x1702b`, changing `0x00` to `0x02`. The containing
page starts with JBD journal magic `c03b3998`. This closely matches the journal
flag change described in [PR #21](https://github.com/wesbos/photo-frame-dashboard/pull/21).
Its cause on this unit is unproven; the first verification used `su -c` even
though adbd was root. The mismatched capture is retained as `INCOMPLETE`.
A fresh capture uses direct root commands throughout, including hashes, and
must pass all comparisons before any setup changes.

The subsequent whole-disk stream stalled while USB ADB stayed responsive; its
cause is unproven. It was stopped and retained as `INCOMPLETE`. A separate
whole-disk seek test at `bs=65536 skip=40000` (2,621,440,000 bytes) returned
`Invalid argument`, matching the >2 GiB seek issue in PR #21. The next capture
reads the initial 8 MiB from `rknand0`, then each contiguous partition node up
to userdata in chunks of at most 64 MiB. Every partition's start and size is
checked against sysfs, and every chunk must return its exact expected length.
All seeks within these individual nodes remain below 2 GiB. This changes the
read method, not the expected backup region or validation criteria.

### Verified firmware backup (2026-10-12)

The bounded capture completed and passed every comparison, including OEM.
Private file: `backups/veswwe-dp100/nand-firmware-0-6538240.img.gz`.

- Scope: logical NAND sectors 0–6,538,239, everything before userdata.
- Exact raw size: 3,347,578,880 bytes; compressed size: 733,397,709 bytes.
- Stream SHA-256 matched the decompressed gzip readback SHA-256. Full-region
  hashes remain private in `firmware-validation.json`.
- No aligned 4 KiB block consisted entirely of `0xCC` filler.
- Independent full-partition SHA-256 re-reads matched uboot, trust, resource,
  kernel, boot, recovery, system, vendor, OEM and FRP.
- Entire 32 MiB boot partition SHA-256:
  `ed20bcc018f068d9057a9b8fcc5f6ab6b090c8fc8eec0bf5bfda3b649e58031b`.

This is a verified logical firmware capture, not a complete physical NAND/OOB
backup or a full userdata snapshot. Loader/recovery restoration remains untested.
All interrupted or mismatched captures remain privately named `INCOMPLETE` and
must not be used as restoration sources.

### Logical NAND partition map

Read from sysfs and `/dev/block/by-name`; all values are 512-byte sectors.

| Node | Name | Start | Size |
| --- | --- | --- | --- |
| rknand0p1 | uboot | 16384 | 8192 |
| rknand0p2 | trust | 24576 | 8192 |
| rknand0p3 | misc | 32768 | 8192 |
| rknand0p4 | resource | 40960 | 32768 |
| rknand0p5 | kernel | 73728 | 65536 |
| rknand0p6 | boot | 139264 | 65536 |
| rknand0p7 | recovery | 204800 | 131072 |
| rknand0p8 | backup | 335872 | 393216 |
| rknand0p9 | security | 729088 | 8192 |
| rknand0p10 | cache | 737280 | 786432 |
| rknand0p11 | system | 1523712 | 3932160 |
| rknand0p12 | metadata | 5455872 | 32768 |
| rknand0p13 | vendor | 5488640 | 786432 |
| rknand0p14 | oem | 6275072 | 262144 |
| rknand0p15 | frp | 6537216 | 1024 |
| rknand0p16 | userdata | 6538240 | 54016991 |

### Installed apps

Rootless Pixel Launcher 3.9.1 from F-Droid: SHA-256
`7fa44d560dc4577374d45176220de2c0b00a71e09d6d148cdea4e0a52d38404a`,
matching the repo's pin. Its APK signature verifies and minimum API is 21.

Firefox 157.0.1 from Mozilla's official Fenix archive
(`https://archive.mozilla.org/pub/fenix/releases/157.0.1/android/`, `armeabi-v7a` build): SHA-256
`a7682f654e0573413fbc0049267b7b2b483eb3406a7e4372a8ddad829c00f51c`.
Its APK signature verifies, minimum API is 26, and ABI is `armeabi-v7a`.
Signing certificate SHA-256 is
`a78b62a5165b4494b2fead9e76a280d22d937fee6251aece599446b2ea319b04`,
matching the repo's hash-verified Firefox 143.0.4 reference APK. Both APKs were
subsequently installed successfully. Firefox provides its own engine, avoiding
a system WebView swap.

### Approved reversible setup

Owner explicitly approved installing Firefox and Rootless Pixel Launcher,
setting the launcher as HOME, disabling Frameo and both vendor updaters, and
reboot verification on 2026-10-12. Implementation results follow below.

Before setup, the vendor updaters `com.adups.fota` 5.26 and
`android.rockchip.update.service` 1.8.1 were enabled, and Frameo was HOME.
Setup installed the launcher and Firefox, switched HOME to the launcher, and
disabled Frameo and both updaters for user 0, after verifying the replacement HOME.

Undo the package disables with `pm default-state --user 0 <package>` (their
original state is default, `enabled=0`), restore Frameo as HOME, then uninstall
the replacement apps. No boot flash, system remount or vendor APK deletion is
needed.

### Setup performed (2026-10-12)

USB ADB commands below use the official platform-tools prepared locally. All
changes were approved by the owner after firmware backup verification.

| Change | Command | Undo |
| --- | --- | --- |
| Install launcher | `adb -d install rootless-pixel-launcher-3.9.1.apk` | After restoring Frameo HOME: `adb -d uninstall amirz.rootless.nexuslauncher` |
| Set launcher as HOME | `adb -d shell cmd package set-home-activity --user 0 amirz.rootless.nexuslauncher/com.google.android.apps.nexuslauncher.NexusLauncherActivity` | Re-enable Frameo, then set HOME to `net.frameo.frame/.ui.activities.AWaitForDeferredInitCompleted` |
| Install browser | `adb -d install firefox-157.0.1-armeabi-v7a.apk` | `adb -d uninstall org.mozilla.firefox` |
| Disable FOTA | `adb -d shell pm disable-user --user 0 com.adups.fota` | `adb -d shell pm default-state --user 0 com.adups.fota` |
| Disable Rockchip updater | `adb -d shell pm disable-user --user 0 android.rockchip.update.service` | `adb -d shell pm default-state --user 0 android.rockchip.update.service` |
| Disable Frameo | `adb -d shell pm disable-user --user 0 net.frameo.frame` | `adb -d shell pm default-state --user 0 net.frameo.frame` |

Both installs reported `Success`, and installed versions read back as 3.9.1 and
157.0.1. Before disabling Frameo, HOME resolved to the new launcher; an explicit
launch completed with `Status: ok` and it was the resumed activity. The three
disabled packages each read back as `enabled=3` (`disabled-user`). Launching
HOME still worked afterward, with no running process for those three packages.
`persist.sys.usb.config` and `sys.usb.config` both read `mtp,adb` before reboot.
After a normal reboot, `sys.boot_completed=1`, authorized USB ADB returned
without another prompt as UID 2000, and the new launcher was both the resolved
HOME and resumed activity. All three vendor packages remained `enabled=3`,
with no running process for them. A Mac-served page through `adb reverse` was
visually verified in Firefox, including a JavaScript-generated result, with
the owner's router internet block retained.

An ADB package-only `MAIN`/`LAUNCHER` start could not resolve Firefox. Explicit
starts of `org.mozilla.firefox/org.mozilla.fenix.HomeActivity` and its launcher
alias `org.mozilla.firefox/.App` succeeded. The latter also worked after reboot.
No component was manually enabled. This shell invocation failure should not be
treated as evidence that the launcher shortcut is broken.

### Home button

The owner found there was no way to return from an app to HOME. Stock framework
resources set `navigation_bar_height`, `navigation_bar_height_landscape` and
`status_bar_height` to 0dp. The native NavigationBar window exists but has zero
height; immersive settings and status-bar disable flags were clear. A removable
framework resource-overlay APK installed, but this firmware did not register it
with OverlayManager and the bar stayed zero-height. That test APK was uninstalled;
the existing vendor overlay was left intact.

The [Frame Home helper](../scripts/home-button/README.md) was built and installed
instead. Its draggable floating house launches the default HOME activity without
root, accessibility services or key injection. Its manifest has no internet
permission. Special access was granted with:

```sh
adb -d shell appops set com.photoframe.homebutton SYSTEM_ALERT_WINDOW allow
adb -d shell am start -n com.photoframe.homebutton/.HomeSettingsActivity
```

After tapping **Show Home button**, the foreground service and overlay were
visually verified. A tap from Firefox returned to Rootless Pixel Launcher; a
drag moved the button without launching HOME. Following a further normal reboot,
its service started automatically, with the overlay permission preserved and
the saved position restored within the bounds of the current orientation.
The service may not be present at the first instant `sys.boot_completed=1`:
wait for delivery of the boot broadcast before judging startup.

Undo: tap **Hide Home button** in Frame Home, or
`adb -d uninstall com.photoframe.homebutton`. The original zero-height framework
resources and all system APKs remain unchanged.

## Source-built Android 11: December 31–January 1 results

These later tests use owner-built Android 11 and Linux, rather than the October
community-image experiment below. They describe this unit's bring-up results;
there is no general-purpose upgrade image or installation recipe in this PR.

| Area | Verified result |
| --- | --- |
| Normal boot | Source Android 11 / API 30 cold-boots with system, vendor and userdata on microSD. Original internal U-Boot loads the installed source `kernel`, `boot` and `resource` components. This still depends on the internal boot chain; it is not SD-first boot with untouched factory firmware. |
| Display and touch | The owner confirmed Settings, calibrated taps and scrolling on the physical panel. The source multitouch driver retains this unit's exact original touchscreen-controller firmware/config, with owner approval and recorded hashes. |
| GPU rendering | Source-built Mesa/Panfork reports `Mali-G31 (Panfork)`, OpenGL ES 3.1. A normal Android GLSurfaceView app, using its default 16-bit depth configuration, passed 300 alternating-color frames with center/corner pixel readbacks. Two concurrent native GPU processes also passed 300 frames each. |
| Android canvas | A public `HardwareRenderer`/`RenderNode` test passed ten image readbacks; graphics diagnostics reported `Pipeline=Skia (OpenGL)`. A subsequent full boot with `ro.hardware.egl=mesa` also rendered ordinary Settings with that pipeline, and a camera check showed Settings on the panel. |
| Presentation | The source DRM composer now imports minigbm DMA-BUFs for direct KMS scanout of the GPU-composed image. After a normal reboot, its descriptors included DRM card/render nodes and DMA-BUFs, with no fbdev descriptor or temporary mount. A 300-frame pixel-checking app measured 22.7 fps, compared with about 6 fps through the earlier CPU-copy path. After the switch, the owner reported that the physical display was a lot more responsive; a detailed touch-grid retest was not performed. |
| Speaker | An output-only source TinyALSA HAL played normal Android AudioTrack tests at 48 kHz stereo and 44.1 kHz mono. Playback heads reached 16,800 and 15,435 frames respectively. An independent microphone recording detected both expected original 1 kHz diagnostic tones, including the resampled mono test. The owner later isolated the two labelled speaker connections: with SPKL disconnected, left-only playback was silent and right-only audible; the opposite connection test also passed. This confirms independent stereo through the same HAL. Test volume was restored after the checks; the HAL input path supplies silence. |
| Boot selection | Source graphics/audio files are installed on SD alongside the original source-built software-rendering modules. Standard Android property imports select Mesa when the kernel supplies `androidboot.dp100.graphics=mesa`; absent that flag, a tested normal boot retains SwiftShader. After the timed USB RAM test, the resource-only update passed full readback and byte comparison, and the Mesa rendering/audio profile cold-booted using the initial fbdev bridge. The cold boot repeated the 300-frame GLES test, ten HWUI image checks and both AudioTrack formats; a fresh independent microphone recording confirmed both speaker tones. |
| Enforcement | Source Android tests retain authenticated ADB (`ro.adb.secure=1`) and enforcing SELinux. No permissive-mode GPU workaround was used. |

### Graphics integration and limits

The tested kernel is `4.4.194-dp100-src-wifi5`, built from the public
[Rockchip 4.4 tree](https://github.com/rockchip-linux/kernel/tree/9ead5f3cbd6e0abd0ac70002205993c953c227ea).
Its ARM kbase GPU interface differs from upstream Panfrost DRM. GPU userspace was
built from [Mesa/Panfork's Android Bifrost fork](https://github.com/Mateus2022/mesa-Panfork-android/tree/e07c802a0cdc29682b7f2fb971bab257ee06b234)
with local compatibility changes. No opaque factory GPU userspace library was
loaded in these tests.

The local changes include a bounded ARM32 executable allocation, reservation of
atom zero, completion-watermark handling, Bifrost tiler-state corrections, and an
Android fallback for a `kcmp` call forbidden by app seccomp. Most importantly,
the older job-manager submission path needed to honor the existing batch
`needs_sync` setting before cleanup could recycle GPU descriptors/pools. Before
that change, broader readbacks returned stale pixels and disabling the buffer
cache exposed GPU translation faults. After it, 300-frame tests passed with
normal settings, CPU caching disabled, and buffer caching disabled, as well as
the concurrent-process and Android-app tests above. These checks are narrower
than GLES conformance or long-duration application testing.

Android's combined `libGLES_<variant>.so` provider interface was needed for normal
EGL/GLES dispatch. Source AOSP minigbm provides linear Rockchip buffers. The
initial framebuffer bridge used a CPU color conversion/copy, measured at about
190 ms per frame. A later source
[DRM hardware composer](https://android.googlesource.com/platform/external/drm_hwcomposer/+/e6aedbde1d66fb03c078726fcb8eda55983bdb75/)
port removes that presentation copy: SurfaceFlinger composes on the GPU and KMS
scans out the shared buffer on the primary display plane. Per-layer overlay
optimization is disabled in this first profile.

The existing kernel already provides atomic modesetting, PRIME buffer sharing
and the required linear RGBA format, but lacks `IN_FENCE_FD`/`OUT_FENCE_PTR`.
The local composer waits for rendering before a blocking atomic commit. It uses
DRM events for the permanently attached DSI panel and omits the global hotplug
socket that the stock composer domain cannot create. libdrm is linked statically;
the minigbm importer accepts only the tested single-plane linear buffers. This
work did not change the kernel, internal firmware or SELinux policy rules.

Two temporary trials passed 300 color readbacks at 23.3 and 22.7 fps. Their
on-frame rollback guards restored all eleven original hardware-library hashes.
The persistent SD profile then passed a normal reboot and repeated 300 checks
at 22.7 fps, ten HWUI image checks and 44.1 kHz mono AudioTrack playback. The
panel mode is about 46.6 Hz; the app benchmark is not a full-refresh or GLES
conformance result. Its readbacks also mean this does not claim that every
operation in the test avoids CPU access: the eliminated copy is the full-screen
presentation copy.

Composer startup statistics reported 28 failed validation tests and 27 failed
presentations. This version counts an empty-layer no-op as a failed presentation
before returning success, so the startup figures need further classification.
The following 681 observed frames added no failed validation/commit counters.
Long-duration UI, suspend/resume and full conformance testing remain open.

DRM discovery needed read-only device-directory metadata access and a dedicated
SELinux label/read rule for the exact
`/sys/devices/platform/display-subsystem/uevent` file. Source host compilation
passed neverallow checks; the frame's normal boot compiler produced the same
policy binary. Standard GPU character-device labels and permissions then allowed
the ordinary app tests. RAM trials automatically restored the original graphics
and audio libraries, with complete hash comparisons after each trial.

### Boot appearance and controls: January 1 follow-up

A source-built Android boot animation now draws the official Android head and
an indeterminate moving bar. A normal, untimed reboot completed with this
animation, and the animation service exited normally. Captures during a
separate timed RAM boot confirmed changes confined to the moving bar. The logo
uses Google's [Android robot artwork](https://developer.android.com/distribute/marketing-tools/brand-guidelines)
with attribution; it is not a percentage estimate of boot completion.

The panel's native mode is 800×1280. A later source animation-layer rotation
provided the owner's landscape layout; the owner confirmed it in a preview and
in a photo after a normal reboot. A later owner-performed cold power-cycle
completed with the landscape revision as part of the permanent controls test
below. The earlier unrotated version also completed an owner cold power-cycle.

This test leaves the source system image unchanged. Its ext4 shared-blocks
feature prevents a normal read-write remount. A read-only vendor copy of the
source-built animation library is bound over the existing system library by
init; the added policy passed the complete neverallow checks, with SELinux
remaining enforcing. Removing the init action and restoring the saved SD
configuration exposed the exact original library hash. The previous
configuration also passed a normal reboot. A later resource-partition update
replaced the initial Frameo bitmap with the attributed Android head, rotated
for landscape. The owner observed the new initial splash during the cold boot
below. This changes the resource artwork; the bootloader itself is unchanged.

An optional owner-built welcome app plays one short original sound after the
normal boot broadcast. It has no network or storage permission, respects system
sound volume/mute, and exposes a disable switch. Normal boot delivery and the
full 72,000-frame AudioTrack playback completed. This is application-level
playback evidence; the independent physical-speaker tests above used separate
diagnostic tones.

A separate landscape-touch issue was traced to Android's saved calibration:
only rotation 0 contained the measured sensor-to-panel affine mapping;
rotations 1–3 used identity. Source inspection confirms the affine mapping is
applied before display rotation. Through Android's existing calibration API,
the same measured mapping was copied to rotations 1–3, leaving rotation 0
unchanged. The owner subsequently confirmed correct touch in all four display
orientations, including after another boot. The original state was backed up;
API readbacks and the saved state were checked. This correction required no
kernel or system-image change.

An owner board photo shows separate wired `SPKL` and `SPKR` connections and an
unpopulated `MIC` connection footprint. The codec's advertised capture endpoint
and factory mic routing do not establish that a microphone is fitted. The
installed source HAL's `in_read` returns zero-filled buffers; no working frame
microphone capture has been demonstrated.

Brightness was a separate Android integration gap: direct writes changed the
backlight, but Android settings did not, and no lights HIDL service/module was
installed. A small source backlight HAL plus AOSP's light 2.0 bridge/service
connected Android to the existing kernel backlight. With SELinux enforcing,
settings values 180 → 10 → 180 produced matching hardware readbacks; an
independent camera recording visibly confirmed dimming and brightening. This
used the normal Android settings service rather than direct backlight writes;
it does not establish a physical slider-touch test or calibrated luminance.
Policy uses the existing `sysfs_leds` type for this backlight only, and ueventd
grants the service access to its brightness attribute. The kernel and internal
boot components were unchanged. Restoring the previous vendor configuration
and rebooting verified every previous hash and the absence of the additions;
reinstallation and another normal reboot repeated the brightness readbacks.
The original selected brightness was restored afterward.

Two control paths were investigated in a timed RAM kernel/DT test:

- The factory DT contains `gs_sc7a30` at I2C1 address `0x18`, disabled in the
  earlier source port. A read-only WHO_AM_I query returned `0x11`. A minimal
  source SC7A30 driver, using the existing Rockchip sensor framework and only
  volatile control-register writes, initialized it. A source legacy sensors
  HAL plus AOSP's HIDL 1.0 service exposed it to Android under enforcing policy.
  A normal app received 100 acceleration samples in approximately five seconds;
  Android's orientation listener also subscribed after enabling auto-rotation.
  Stationary magnitude was about 10.8 m/s². Physical testing exposed a mounting
  matrix error: layout 1 was 90 degrees off, and layout 2 corrected the axis
  but was 180 degrees out. With layout 4, the owner confirmed correct tilt
  orientation. This is a physical orientation check, not precision sensor
  calibration; no calibration/NVM writes were made.
- Enabling the factory RK8xx `pwrkey` child registered an input device
  advertising `KEY_POWER`. A physical rear-button press has not yet been
  correlated with this input; registration alone does not establish that the
  owner's button now works.

The tested source kernel and layout-4 resource were subsequently installed in
this unit's normal internal kernel/resource partitions. Each write passed a
complete SHA-256 readback and byte comparison, with a verified pre-write RAM
backup. A final audit confirmed the coherent pair and unchanged boot ramdisk,
U-Boot, trust and complete recovery image. No partition-table, environment or
userdata writes were made.

The owner then removed UART signal connections, inserted the prepared SD and
cold-started the frame. Android 11 booted without a host RAM-boot command. The
ordinary app again received 100 accelerometer samples; 300 GLES pixel checks,
ten HWUI image checks, 44.1 kHz mono AudioTrack playback, connected Wi-Fi and
Android brightness readbacks all passed under enforcing SELinux. The owner
confirmed that rotation, taps and scrolling work after this permanent cold
boot. The earlier RAM run had also passed the ordinary graphics/audio/Wi-Fi
checks. Rear-button correlation, precision sensor calibration and general
upgrade-package validation remain outstanding; these results cover this unit.
The source OS still requires its prepared SD card.

### Bluetooth: BLE-only bring-up, January 1–2

Bluetooth hardware is present on this unit. The AIC SDIO IDs identify a family
that includes DC/DW/DL variants; they do not establish the exact chip suffix.
With UART1 enabled at 1.5 Mbaud with RTS/CTS, standard HCI queries returned a
controller identity and reported both **LE Supported** and **BR/EDR Not
Supported**. LE buffer-size queries succeeded; Classic buffer and extended
feature queries returned an error. This establishes a BLE-only controller with
the tested firmware, not support for Classic Bluetooth or Bluetooth audio.

A native passive scan received advertisements from 15 distinct devices. A
source vendor HAL, the AOSP Bluetooth 1.0 service/bridge and a source host-stack
adaptation subsequently delivered BLE scan results through an ordinary Android
app: 26 distinct advertisers in one run and 29 with the final UART-only device
tree. A final repeat received results from 24 advertisers and also passed the
existing GLES/HWUI, sensor, app-audio, connected-Wi-Fi and brightness checks.
The latter configuration enables UART1 and its RTS/CTS pinmux while leaving the unused
factory Bluetooth GPIO node disabled. UART1 is separate from the UART2 pins
that conflict with SD access. The HAL relies on the existing SDIO BSP's
controller initialization; it does not download additional firmware or toggle
the shared Wi-Fi/Bluetooth power GPIOs.

The Android 11 host originally assumed Classic buffers during startup and
failed against this controller. The adaptation queries the controller's actual
transport features before choosing BLE-only initialization. The original
BR/EDR initialization remains unchanged, and BLE encryption capability remains
required. The replacement source library is bound read-only from SD vendor
storage; the original system image remains unchanged. A locally generated,
persistent per-frame controller address is configured through the standard
Android property rather than programmed into controller nonvolatile storage.
These are functional bring-up results, not Bluetooth qualification or a pairing
security audit. Nearby device addresses and names are excluded from this report.

The earlier Settings crash had a separate cause: the previously connected
devices updater dereferenced a null Bluetooth adapter when no implementation
was available. A one-condition null guard, built from Settings source and
installed as an update with the matching platform signature, passed three
open/close cycles on the normal build with no Bluetooth feature. With an active
BLE adapter, the same page also passed three cycles without restarting the
Settings process. No signature bypass was used.

The initial UART-enabled tests used USB-loaded RAM images with a timed return
to the installed controls build. The SD software changes were removed, the
underlying original host library and previous configuration hashes were
verified, and normal boot was tested again.

On January 2, the resource-only device-tree update was installed in this unit's
normal internal resource partition. Its complete SHA-256 readback and byte
comparison passed, with a verified pre-write RAM rollback copy. A final audit
confirmed unchanged U-Boot, trust, full recovery, kernel and boot ramdisk. After
the owner disconnected UART signal wires and inserted SD, a physical cold start
reached source Android 11 with UART1 present, without a host RAM-boot command.
The matching SD software was then reinstalled. After a normal reboot, the BLE
app received results from 22 advertisers. The previously connected devices
page and the Pair new device scanning page each passed three cycles with a
stable Settings process and no crash. No peer was selected or paired.
The owner then found a separate crash when opening Connection preferences.
Its stack identified the printing controller calling a null PrintManager on
this build without a print service. Null handling and availability checks were
added to Settings before a print service was enabled. The matching-signature APK
update passed three cycles each of Connection preferences, Connected devices,
Previously connected devices and Pair new device with a stable Settings process.

An overnight automatic-enable test exposed a second controller issue: scan
parameter/enable commands returned HCI status `0x0c` while a preceding scan-disable
command was still pending. The controller advertised five command credits. A
source host change limits outstanding commands to one only for its exact
reported version tuple; advertised zero credits remain zero and other controller
identities keep the original behavior. A scan-format-only workaround was tried
and removed; the final build retains the original extended-scanning path.
With command serialization, two three-scan runs received 24/21/22 and 23/24/19
advertisers respectively. Captures showed at most one outstanding scan command
and no scan-control errors. Automatic enable and scanning also passed following
warm RAM-probe and normal-boot returns. These observations establish functional
compatibility of this controller/firmware, not a general explanation for every
Bluetooth failure on AIC variants.

Physical cold-start validation of the final serialized-command software is still
pending. Connections, pairing, GATT service exchange and reconnection have not
been verified; Classic audio is not supported by the tested controller firmware.

### LAN printing, January 2

The source image already contained AOSP's built-in print service and spooler,
but lacked the `android.software.print` feature declaration. Adding the standard
feature XML in SD vendor storage and rebooting started Android PrintManager.
The Default Print Service was enabled and discovered the owner's Epson printer
on the LAN, both in the Android printer list and PrintManager's diagnostic state.
No printer was selected and no print job was submitted: discovery is verified,
printed output is not.

The single-file feature addition was removed and a normal reboot confirmed that
the feature and service were absent, with Settings still stable. Reinstallation
and another normal reboot restored discovery. Connection preferences and Connected
devices also remained stable with printing enabled. These changes do not replace
the immutable system image or require an Epson cloud account.

### Internal NAND assessment, January 2

The installed source kernel still disables NAND storage. A separate RAM-only
identification driver queried bank 0 without registering MTD, block devices or
an FTL. Its command gate allowed only reset, identification, status and ONFI
parameter reads; it contains no NAND array-page, program or erase path. Host
checks exercised the exact register-access implementation and refusal paths.
Both the identification run and the later extended-parameter run returned to
the installed untimed Android build with NAND disabled, Wi-Fi connected and
BLE automatic-enable scanning working.

The chip returned ID `2c a4 08 32 a1 00 00 00`, ONFI manufacturer `SPECTEK`
and model-family string `FxxB16A256G1KTBAFJ4`. Three base parameter copies had
valid CRCs and identical contents: 16,384 data bytes plus 2,208 spare bytes per
page, 2,304 pages per block, 1,008 blocks per LUN, one LUN and three bits per
cell. The extended parameter page also passed its CRC and advertised 155
correctable bits per 1,024-byte codeword. These are identification parameters,
not a measurement of usable logical capacity or media health.

A later fixed-address RAM probe read bank 0, row 0 twice by PIO, including all
18,592 data/spare bytes; both reads produced the same CRC32. It had no dynamic
page interface, FTL or program/erase commands and returned to the installed build.
This was an uncorrected single-page access test, not a full-media backup or a
validated restore.

The generic v9 NAND driver in this kernel supports at most 70-bit correction
per 1,024 bytes, so it does not meet that advertised extended-page requirement.
This comparison does not establish how the original translation layer configured
or used the chip. Its separate `CONFIG_RK_NAND` implementation includes C glue
and rebuildable GPL-labelled ARM64 assembly; an offline build linked successfully.
That full driver has not been enabled on the frame: initialization, garbage
collection and writeback can change NAND even with a read-only filesystem mount.
A raw NAND/OOB backup/restore and a compatible, recovery-preserving storage path
remain prerequisites for migration. No internal system/vendor/userdata migration
or NAND program/erase operation was performed during these overnight probes.

A read-only capture of the current 512 MiB SD vendor partition was subsequently
shrunk to 384 MiB on a regular host file, matching the existing internal vendor
partition's size. The smaller copy passed `e2fsck`; all 202 paths matched for
file contents, symlink targets, modes and ownership, and their extended attributes
matched. This proves file-system fit only. The copy still has SD-specific mount
configuration and has not been installed or booted from internal storage.

### Offline comparison with the shipping NAND driver

The owner's saved kernel retains recoverable function symbols. An offline
comparison found that its complete 1,568-byte ZFTL chip table and 128-byte option
table exactly match the source-linked driver. The measured NAND ID matches a
six-byte table entry whose default ECC field is 70 bits per KiB.

A bounded host model of identification, stopped before reading saved NAND
metadata, selected the same entry, 70-bit ECC defaults, Micron B16A handling,
Micron read-retry handler and enabled randomization in both implementations.
Allocation, ID responses and interface transitions were substituted; this is
not a live measurement of the saved media configuration. Separate host emulation
produced identical BCH register writes for 70/60/40/16-bit modes and matching
randomizer register writes in all 256 index/enable cases. The generic C driver
uses the same BCH register encodings but leaves randomization disabled and does
not implement the vendor's logical-sector translation layer.

Consequently, the advertised ONFI 155-bit value alone does not establish a
compatibility barrier: the shipping driver has an explicit 70-bit default path.
It remains necessary to reproduce the existing media's mapping, metadata,
randomization and retry behavior. Whole-driver equivalence and saved-mode
compatibility have not been proved.

The write risk is concrete: a recovery branch in shipping `flash_info_blk_init`
calls `flash_info_flush`, which calls erase and page-program routines. No such
initialization was executed on hardware in this comparison. The next limited
probe should read corrected information pages without registering an FTL or
exposing any program/erase path. The earlier component-recovery limits remain.

### Storage, recovery and hardware constraints

The source system can use local SD without a host-served root filesystem. The
owner's player opened there, and a real Mac uploader test over USB forwarding
passed pinned TLS, upload/list/removal of synthetic photos, and rejection of an
unauthenticated request. Cloud-photo/calendar integration is separate work.
The final SD graphics profile initially lacked Wi-Fi driver initialization:
the built-in AIC8800 driver remained in its deferred-start state, so Android
could not create `wlan0`. A source vendor init action now starts the driver at
boot. After a normal reboot, Android enabled Wi-Fi without a manual driver
command and returned eight scan rows, with Mesa and enforcing SELinux retained.
The owner subsequently connected Wi-Fi, and the final DRM profile reconnected
automatically after reboot. Bidirectional 16 MiB LAN transfers were proved on an
earlier USB-backed-storage variant and have not been repeated on this final
profile.
The temporary on-frame LAN firewall guard was removed at the owner's request;
router configuration was not changed.

Independent Mac and Linux backups contain the original 3,347,578,880-byte logical
firmware prefix, SHA-256
`26d6e9806bc4e4fe35792bc599237ff4164ff9dc3cca35338bcbbcb28060020a`.
It excludes userdata and physical NAND/OOB. Original U-Boot `rknand` restored the
complete 64 MiB recovery partition after a one-byte change in unused trailing
padding; full readback matched the backup. This proves that component restore
route, not full-device brick recovery or recovery-OS boot.

The source `kernel`, `boot` and `resource` installation passed complete readback
checks and subsequently cold-booted. U-Boot and trust were retained. Original
Android 8 is available through restoration of its saved components; it is no
longer the automatic reboot fallback. The later GPU/audio update wrote only
the 16 MiB `resource` partition, followed by complete readback/hash/byte comparisons. Fresh hashes of U-Boot, trust,
recovery, kernel and boot were unchanged. The owner then removed both UART
signal wires, inserted SD and power-cycled; Android completed boot with Mesa,
authenticated ADB and enforcing SELinux. The previous known-good software
resource image and bounded readback/rollback tooling remain available.
Restoring that previous resource after this update has not been physically
retested; its guarded rollback path has host tests.

The subsequent DRM composer installation changed only three SD vendor files:
a new composer library, its file-context mapping and the Mesa profile property
selecting it. It passed readback checks and a normal reboot; a cold power-cycle
of this last update has not yet been repeated. The previous Mesa/fbdev property
file is retained on both hosts and on the frame, with a restore-and-reboot tool.
The permanent restore script was exercised: after restoring that property
file, a normal reboot returned to Mesa rendering with the fbdev presentation
bridge and enforcing SELinux. The DRM profile was then selected again and passed a second normal reboot,
including the GLES/HWUI, audio and Wi-Fi checks.

Removable SD uses `ff370000.dwmmc`; SDIO Wi-Fi uses `ff380000.dwmmc`.
**UART2M0 shares removable-SD signal pins. Both UART signal wires were disconnected
for SD operation; SD was removed before UART bootloader work.** Resolve storage
by controller and geometry, since removable GPT labels can replace global
`by-name` aliases as described below.

The main CPU OS and GPU stack now have pinned public-source provenance, with
local modifications. This does not make every retained firmware component
source-built: original DDR/early loader, U-Boot/trust, the approved touchscreen
payload, and opaque Wi-Fi MCU firmware remain separate trust boundaries.
Android's reported patch level is 2021-10-01 and Linux 4.4 is old; this development
port and its public development signing keys do not establish current security
maintenance or a production verified-boot chain. Firmware backups, pairing
material, private captures and network credentials are excluded from this PR.

## Earlier Android 11 and SD compatibility tests (2026-10-21)

The following community-image tests and limits are historical. The December
source-built port above supersedes their current-status conclusions.


Follow-up on the same `DP100_S101_20250705` unit, using an Apple silicon Mac
running macOS. This is a one-unit research report, not a portable SD image or
flashing guide. The experimental host tools are not included in this repository.

| Question | Evidence and limit |
| --- | --- |
| Can newer Android run? | Android 11 / API 30 reached `sys.boot_completed=1`; live mounts placed `/system`, `/vendor` and `/data` on microSD. The Mac supplied the kernel and ramdisk over USB. |
| Does the physical display work? | Owner saw Android Display settings. Earlier screenshots and DRM scanout checks independently showed a rendered landscape UI; those checks alone were not treated as physical proof. |
| Does physical touch work? | Owner confirmed the bottom Back button and top-right Settings search responded correctly. Full-panel calibration, multitouch and long-term responsiveness were not established. |
| Does it boot independently from SD? | Not demonstrated. Cold-start probes returned to stock Android 8.1 without an observed diagnostic USB identity. |
| Can the experiment return to stock? | A source-built timed guard returned the USB-assisted Android 11 tests to original Android. Fresh internal `uboot`, `trust`, `resource`, `kernel` and `boot` hashes matched the verified backup afterward. This is not a firmware restore. |
| Is this a fully trusted replacement OS? | No. The test retained the original opaque kernel and vendor components, and used an old community system image. |

### What was actually tested

The system image was PHH's [AOSP 11 v313 ARM A-only vanilla release](https://github.com/phhusson/treble_experimentations/releases/tag/v313),
asset `system-roar-arm-aonly-vanilla.img.xz`. Image inspection reported Android 11,
API 30, security patch `2021-10-01`, and `userdebug` / `test-keys`. This is an old
compatibility target, not a maintained security upgrade. The release API had no
asset digest; a locally recorded download hash is not independent authentication
or a reproducible-build verification.

The boot image combined the original ARM64 4.4.138 kernel with a modified test
ramdisk and device tree. The running test had NAND, serial-flash and eMMC
controllers disabled, no internal NAND block devices, and module loading locked.
System and vendor were mounted read-only from SD; userdata was writable on SD.
These checks establish the tested runtime isolation, not removal of NAND code
from the factory kernel or protection against every possible failure.

Display work required more than reaching Android boot completion. Earlier tests
left the panel black or showing the old splash, even when Android reported the
display as awake. The successful configuration used delayed client composition
after boot completion and an early-init property:
`ro.surface_flinger.primary_display_orientation=ORIENTATION_90`.
The physical panel mode was 800×1280, with a 1280×800 logical landscape viewport.
After this change, the owner confirmed the visible UI and the two touch targets
above. This does not establish a universally applicable display fix. In the
watched repeat, USB ADB dropped before the final independent display collection;
the owner's physical observations and the earlier software collection are
distinct evidence, not two collector passes.

### Standalone boot and recovery limits

Host-only execution of two routines from the saved installed U-Boot showed that
an accepted NAND boot-device tag with an available device bypasses its conditional
SD scan. Missing or unavailable tags can reach the scan. The model substituted
device availability and command results; it did not execute the real storage
drivers or observe the live cold-boot branch. The presence of an SD script or
`Boot from SDcard` string is therefore insufficient to establish SD priority.

A further cold-start probe used the unit's recovered original DDR/init stage
followed by a source-built eight-byte return stub, not its NAND-capable full
miniloader. Only 28 SD sectors were changed. USB absence was observed, followed
by the original Android 8.1 build; no non-Android USB mode was observed. This
does not distinguish SD being skipped from rejection or failure of the image.
The probe was subsequently removed: the entire saved 8 MiB SD prefix and physical
card tail matched their pre-test bytes. Internal boot-component hashes and five
recovered early-loader-copy hashes also matched before and after the undo.

Stock `/proc/config.gz` confirms `CONFIG_KEXEC`, `CONFIG_CRASH_DUMP` and
`CONFIG_DEVMEM` are unset. Kernel modules are enabled, but no kernel-module
handoff was implemented or tested. No retained bootloader selection log has
been recovered. Serial-pad location, voltage and active boot-time routing have
not been verified; UART capture is a possible diagnostic, not a known connection
procedure or a proven requirement for SD boot.

No internal firmware partition, bootloader environment or unlock state was
deliberately changed by these boot experiments. Original Android remains
bootable. The private logical firmware backup is verified, but physical NAND/OOB
coverage and an actual firmware write-and-restore test remain unproven. Removing
an SD probe or returning from RAM to stock must not be described as testing that
restore path. Full hardware compatibility and autonomous SD boot remain open.

## Earlier SD and RAM experiments (2026-10-18–20; not a flashing guide)

The following records the investigation leading to the results above. Initial
failures are historical observations, not the current Android 11 compatibility
result. Firmware restoration remains untested.

The saved U-Boot identifies itself as `2017.09`, built July 4, 2025. Its compiled
default environment contains an SD check (`mmc dev 1 && rkimgtest mmc 1`) before
internal storage and a `Boot from SDcard` message. It also contains extlinux/script
scanning. Compiled defaults do not establish the active environment or boot-ROM
priority.

The complete saved 4 MiB `uboot` partition has SHA-256
`05f35bff4a2d60727038833170c284f7ecac6571b7186fe89095f82d3fda5b4b`.
Parser and selection findings below concern this binary, not all RK3326 loaders.

A disposable microSD was prepared with a readback-verified diagnostic: the stock
kernel, a minimal source-built ARM64 RAM-only init, and a device tree disabling the
NAND, serial-flash and eMMC controllers. It has no Android init, kernel modules,
block-backed mounts or recovery installer. A USB CDC identity would announce
successful init/NAND-isolation checks. A normal ADB reboot instead returned to
the original Android 8.1 build with authorized USB ADB. The owner's subsequent
power-on test also returned to the original build, with `ro.boot.storagemedia=nand`,
no `dp100_sd_probe=1` kernel argument, and the NAND controller still `okay`.
Neither test demonstrated execution of the prepared SD diagnostic. This rejects
the marker-only
card as a sufficient boot solution on this unit; it does not establish that a
proper standalone SD loader cannot work. No internal partition was written.

On October 19, a separate source-built SRAM probe with a reviewed Rockchip SD boot
header was written to only eight SD sectors and independently read back. Its
two executable ARM64 instructions were intended to return to the boot ROM
requesting USB download mode, without DDR initialization or flash access.
Their execution on the frame was not observed. A normal ADB reboot still
returned to stock Android; the exact SD probe and all five explicit internal
NAND boot-component hashes remained unchanged afterwards. Cold-power-cycle
tests, including one with a replacement USB cable and a freshly verified card,
also returned to stock Android without an observed USB recovery connection.
This is not evidence of newer Android or
a tested restore path. The normal Android USB descriptor observed in this test
was `2207:0011`, product `DP100`; Rockchip VID alone does not identify recovery.

The stock 32-bit `toolbox dd` seek limitation also applies to whole-card SD I/O,
not only NAND. A read just below 2 GiB succeeded while one at 2 GiB returned
`Invalid argument`. Do not treat a successful byte count or matching write/read
hash at a much larger requested offset as proof of correct positioning: both
operations can share the same offset error. Earlier secondary-GPT checks made
through this tool are not reliable evidence of the card's physical tail.
The firmware backup avoided this limitation by using independently validated
partition nodes with all within-node seeks below 2 GiB.

### Temporary fastboot and a macOS USB enumeration issue

On this unit, both the saved and running device trees map reboot target
`fastboot` to `0x5242c309`, while `bootloader` and `loader` map to
`0x5242c301` (Rockusb). Do not assume another Rockchip device's reboot labels
mean the same thing here.

One `adb reboot fastboot` produced `18d1:d00d`, product `USB download gadget`.
The macOS host's standard fastboot tool initially listed no devices. Native
USB inspection found an active but unregistered/unmatched device, valid cached
fastboot descriptors (`ff:42:03`, two bulk endpoints), and USB configuration 0.
Selecting the advertised configuration 1 through the ordinary native USB API
created an `Android Fastboot` interface. The standard tool still could not
enumerate the parent; a bounded native interface client then obtained responding
fastboot queries:

| Query | Response |
| --- | --- |
| `product` | `evb_px30` |
| `version-bootloader` | `U-Boot 2017.09` |
| `max-download-size` | `0x04000000` (64 MiB) |
| `secure` | `yes` |
| `unlocked` | `no` |

In this initial query-only session, the native client sent only these queries
and normal `reboot`; authorized ADB
returned on the original NAND Android build. No image was downloaded, no
partition was flashed, and no unlock was attempted. This proves a responding
temporary fastboot route and return to Android, **not** RAM-image execution,
SD boot, newer Android compatibility, or a firmware restore. The exact cause
of macOS leaving the gadget unconfigured remains undetermined.

A later **RAM-only** diagnostic used the verified stock kernel, a source-built
minimal init, and the captured live device tree with NAND/SFC/eMMC disabled.
It was a 25,580,836-byte legacy ARM64 multi-image, not an Android upgrade or SD
write. The exact raw transfer and `boot` command both received `OKAY`, but no
diagnostic USB identity or automatic Android return was observed within 150
seconds. The panel retained the Frameo splash. A subsequent fresh native USB
configuration query timed out despite cached fastboot descriptors remaining
visible; ADB was absent. Unplugging the single power/data cable, removing the
SD card and reconnecting restored the original Android and authorized ADB.
All five explicit internal boot-component hashes still matched the backup.
`/sys/fs/pstore` was empty and `/proc/last_kmsg` absent. The failed
execution stage is unknown. This does not establish RAM boot, SD boot, newer
Android, or firmware restoration; boot acknowledgments alone are insufficient.

### Vendor-specific multi-image terminator and verified RAM entry

Further inspection of this unit's installed U-Boot found a nonstandard legacy
multi-image rule: its component-count routine terminates on `0xffffffff`, not
the usual zero word. Offline execution of the installed parser reproduced a
failure with the original packaging: it counted into component data, selected
the wrong device-tree address, and rejected it. Changing only the terminator
and recomputing the header/data CRCs made that parser select the correct tree
and return success. Do not assume this format applies to other frames or that
an image accepted by standard host tools will match this bootloader.

A subsequent small, source-built ARM64 RAM diagnostic using the corrected
packaging wrote a unique message into the unit's verified reserved console RAM
and requested a normal firmware restart. After authorized ADB returned to the
original Android build, the saved console record contained exactly that message.
All five checked internal boot-component hashes still matched the backup.
No internal flash or SD-card write was part of this test.

That message establishes execution of our ARM64 code from a USB-loaded RAM image
and automatic return to original Android. The message alone does not establish
Linux kernel boot, newer Android compatibility, SD boot, or firmware restoration.

Applying the same packaging correction to the stock-kernel diagnostic subsequently
booted Linux and the source-built minimal init. Its exact diagnostic USB identity
confirmed that init had checked the disabled NAND/SFC controllers and absence of
NAND block devices. A retained kernel log contained the diagnostic command line
and its timed restart. Original Android returned automatically, and all five
checked internal boot-component hashes still matched the backup.

The factory kernel still includes Rockchip NAND base code; this test demonstrates
controller isolation and block-device absence, **not** removal of that code. Its
inherited `storagemedia=nand` command-line label also remains present during the
RAM boot, so that label alone is not proof of where the tested kernel came from.
These RAM tests are not an Android upgrade, standalone SD boot, a firmware restore,
or a general-purpose flashing recipe.

### Removable GPT names can replace global partition aliases

After that reboot, `/dev/block/by-name/resource` pointed at the SD card's
`/dev/block/mmcblk0p2`, not internal `/dev/block/rknand0p4`. Other inspected
boot-component aliases still pointed at NAND. A hash check through the global
`resource` alias therefore reported a mismatch even though the internal partition
was unchanged. Explicit reads of the internal `uboot`, `trust`, `resource`,
`kernel` and `boot` partition nodes all matched the original verified backup.

Do not identify a backup or restore target by `/dev/block/by-name/...` alone when
removable media carries duplicate partition names. Resolve the actual block
device and verify its controller, geometry and intended partition before every
read or write. A failed comparison is a reason to stop and investigate, not to
overwrite whatever the alias currently names.

### October platform-compatibility constraints

The stock build has an ARM64 4.4.138 kernel but 32-bit userspace and Binder,
blank `ro.vndk.version`, and a vendor matrix declaring VNDK `0.0.0`. The Treble
property alone does not establish compatibility. PHH's Android 11
[ARM A-only configuration](https://github.com/phhusson/device_phh_treble/blob/a4f61cfcbb4109e1a74fffa23a91704b6ccdac7a/phhgsi_arm_a/BoardConfig.mk)
explicitly disables 64-bit Binder. The later USB-assisted test above established
limited Android 11 compatibility, not a drop-in or autonomous SD image.
Reusing the existing kernel or vendor binaries would
not establish fully source-built firmware or current security maintenance.

## Identification still needed

- Label model, to compare with the app's `DP100` designation.
- Buttons, supplied PSU rating, and cable type used in the Mac power test.
- Exact beta-menu and authorization steps used to enable USB ADB.
- Stock network ADB availability, if needed; USB access now works.

Do not infer the SoC, partition layout or a compatible boot image from the
retail brand or screen size.

## Upstream research (not observations of this unit)

Rechecked GitHub issues, PRs and current device docs on 2026-10-21, searching
`VESWWE`, `DP100`, `DP100_S101`, `S101`, `RK3326`, and SD/Android combinations.
No report of autonomous SD boot on this exact DP100 build was found in those
results. This is a search result, not proof that no such report exists.

- [PR #37](https://github.com/wesbos/photo-frame-dashboard/pull/37) merged this
  unit's original stock-Android access and launcher findings.
- [PR #82](https://github.com/wesbos/photo-frame-dashboard/pull/82) and merged
  [PR #180](https://github.com/wesbos/photo-frame-dashboard/pull/180) concern the
  differently built **DP101** sold with the same VESWWE DP100 About label.
  Android 10, an Allwinner USB ID and WebView 113 are reported there; this does
  not establish an upgrade image for the RK3326 DP100.
- The [KJM S101 report](frameo-rk3326-s101.md) records stock Android 11 and kernel
  4.19.193 on another RK3326/NAND unit. Merged
  [PR #181](https://github.com/wesbos/photo-frame-dashboard/pull/181) adds a second
  matching KJM unit. Neither supplies a tested DP100 upgrade or SD boot route.
- Open [PR #213](https://github.com/wesbos/photo-frame-dashboard/pull/213) reports
  a stock Android 8.1 boot-ramdisk modification for TCP ADB on a Frameo 159K,
  including a boot-partition write. It is not a newer-Android or SD-boot report.
- Open [PR #219](https://github.com/wesbos/photo-frame-dashboard/pull/219) and
  [PR #220](https://github.com/wesbos/photo-frame-dashboard/pull/220) report other
  RK3326/NAND variants, including SuperSU binary-stream corruption. Their
  partition maps and firmware are not substitutes for this unit's verified map.

- [A Frameo owner's report](https://gist.github.com/Shoggomo/a0fb96ae8acf78d3192e25a082881a26)
  describes Settings → About → Beta Program revealing an ADB Access toggle.
  [ImmichFrame's app documentation](https://github.com/immichFrame/ImmichFrame/blob/main/docs/docs/getting-started/apps.md)
  also describes enabling the Frameo Beta Program as a route to ADB.
  Owner subsequently reported working USB ADB after this suggestion.


### Network hand-off

Retain the router's WAN block and allow only the local access needed for an
owner-controlled page. Disabling Frameo and the two updaters does not constitute
an audit of the rest of this Android 8.1 build (security patch 2020-06-05).
For example, factory `com.cross.browser.info` (`/system/app/HardInfo`, version
5.4.0) remains enabled and declares internet and boot permissions; its network
behavior has not been investigated. Do not describe this setup as safe for
unrestricted internet access. Network ADB was never established or enabled.

A local dashboard server can retrieve external photos/calendar/weather data
while the frame accesses only that server. Such an integration is future work;
the completed test used a local page over USB, not those account integrations.


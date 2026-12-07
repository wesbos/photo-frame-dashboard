# SOMY / DPF M10R7 10.1" (Frameo, Allwinner A33 `astar_xr819`, Android 6.0.1)

Two firmware variants are recorded here. The original `M10R7_20260313` unit needed an
SD-card boot patch; the [second unit on `M10R7_20251110`](#second-unit-usb-adb-without-a-boot-patch)
had working USB ADB and shipped `su`, without a boot patch. Match the build before choosing a route.

Unless stated in the second-unit section, the observations below describe the original unit,
tested on 2026-10-21. Host: macOS on a personal Mac (a managed work Mac
blocked unknown USB devices and was not used for the frame). Observations are kept separate from
guesses. The serial, MAC addresses, eMMC CID and the patched boot hash (it contains the owner's
ADB key) are left out.

**Short version:** the USB-C port gave no USB device at all, and network ADB was closed, so no
stock ADB route was found. The repository's [SD-card route](allwinner-a33-sdcard-adb-wifi.md)
worked from the TF slot after one change: U-Boot had to run the eMMC at **4-bit, 26 MHz**. A
boot ramdisk patch then gave key-only ADB over Wi-Fi, and the shipped `su 0` gives UID 0. The
[kiosk](../dashboard/kiosk/README.md) runs as Home with WebView 106.

## Identity

| Item | Observed value |
| --- | --- |
| Box / About screen | Box says FLYRUIT. Frameo About shows `DPF M10R7` |
| Listing | [Amazon US B0F33714J4](https://www.amazon.com/dp/B0F33714J4?tag=webo080-20). Listings may change hardware |
| Brand / model | `ro.product.brand=SOMY`, `ro.product.model=M10R7` |
| Firmware | `ro.build.display.id=M10R7_20260313` |
| Fingerprint | `Allwinner/astar_xr819/astar-xr819:6.0.1/MOB30R/20260313:eng/test-keys`. `ro.build.type` is `user` |
| Properties | `ro.secure=1`, `ro.config.low_ram=true` |
| SELinux | Permissive |
| WebView | 106.0.5249.126 |
| Frameo | Updated itself to `v1.32.16_-_OTA_test` (80321) after the owner joined the beta program |
| SystemUI | `com.android.systemui` disabled (listed by `pm list packages -d`); no navigation bar |

### Closest relatives in this repo

- [Pastigio / SOMY ZC002](pastigio-zc002.md): same brand, platform and firmware date
  (`ZC002_20260313`). The boot image length (14,911,488 bytes), kernel size (10,165,848 bytes),
  ramdisk slot and recovery length (15,583,232 bytes) match the ZC002 values, and so do the
  partition starts below. The boot image hash does not.
- [SOMY M10R5](https://github.com/wesbos/photo-frame-dashboard/issues/177): same brand and
  naming, `astar_xr819`. That unit enumerated over USB but stayed `unauthorized`.
- The [second Pastigio unit](pastigio-zc002.md#route-u-needed-4-bit-26-mhz-emmc) also needed
  4-bit 26 MHz eMMC.

## No stock ADB route found

| Test | Result |
| --- | --- |
| Frameo Settings → About → Beta Program → ADB access | Turned on |
| macOS, known-good USB-A to USB-C cable | No new device in `system_profiler SPUSBDataType`; the listing before and after plugging in was identical. `adb devices -l` empty |
| Toggling ADB access with the cable in | No change |
| TCP 5555 on the frame's LAN address | Closed (the frame answered ping) |

Guess, not verified: the USB-C port is wired for power only, as suspected on the
[Joyhong JT101F-I02](joyhong-jt101f-i02.md). USB was not tested from Windows or Linux, and FEL
over USB was not tried.

## SD-card route

The [macOS steps](allwinner-a33-sdcard-adb-wifi.md#macos) were followed with a 16 GB card.
The screen stays dark while the card's U-Boot runs.

### The stock build could not read the eMMC

With the unchanged `scripts/a33-sdboot/` build (8-bit eMMC), `a33-status.txt` read:

```
a33_stage=finished
emmc_dev=ok
p1_size=35d6000
p1_start=412000
st_00=FAIL first read
```

U-Boot found the eMMC and read the partition table, but the first 64 MiB read failed.

### 4-bit 26 MHz worked

Rebuilt from the same pinned source with one device-tree change in
`arch/arm/dts/sun8i-a33-sinlinx-sina33.dts`, `&mmc2`:

```diff
-	bus-width = <8>;
+	bus-width = <4>;
+	max-frequency = <26000000>;
```

The compiled DTB showed `bus-width = <0x04>` and `max-frequency = <0x18cba80>`. With that card,
the dump finished in under 45 minutes and `card-macos.py backup` verified all 32 chunks.

Note for macOS: `card-macos.py clean` only accepts the build that is on the card. Run it before
rebuilding, or put the old build back first. Copying files to the card failed with
`Operation not permitted` until the terminal app was given access to removable volumes (Privacy
& Security).

### Partitions

| | Start (sectors) | Size (sectors) | Notes |
| --- | --- | --- | --- |
| p1 | 4268032 | 56451072 | Type `0x0b` in the MBR. `/data` starts here on the ZC002 and 102K too |
| p2 | 73728 | 65536 | |
| p3 | 1 | 4128768 | Extended |
| p5 | 139264 | 32768 | |
| p6 | 172032 | 32768 | boot (`ANDROID!` image) |
| p7 | 204800 | 2097152 | |
| p8 | 2301952 | 32768 | |
| p9 | 2334720 | 65536 | recovery (`ANDROID!` image) |
| p10 | 2400256 | 1572864 | |
| p11–p16 | 3973120–4235264 | | small partitions, not examined |

### Boot and recovery images

| | Boot (p6) | Recovery (p9) |
| --- | --- | --- |
| Length | 14,911,488 B | 15,583,232 B |
| SHA-256 | `529ef1ee32e546e847f532c640922800d05edff986bb819f6dd9fa38c3c650be` | `7c65f521a048b35fbcfe80b6328baad71ee91d9f60147674462ead12d7de32f5` |
| Kernel / ramdisk | 10,165,848 / 4,741,147 B, page 2048, no second or dt | 10,165,848 / 5,413,571 B |
| Command line | `vmalloc=384M` | `vmalloc=384M` |
| `default.prop` | `ro.secure=1`, `ro.debuggable=0`, `persist.sys.usb.config=none` | also `ro.adb.secure=1`, `persist.sys.usb.config=adb` |

`patch-boot.py`'s cpio writer reproduced the stock ramdisk byte for byte, and the header's boot
id matched.

### Patch and write

The patch is the one in [section 2 of the SD-card guide](allwinner-a33-sdcard-adb-wifi.md#2-what-the-patch-changes):
`ro.adb.secure=1`, `service.adb.tcp.port=5555`, `on boot` → `start adbd`, and one `/adb_keys`
line. At the time, copies of `patch-boot.py` and `build-write.sh` were edited with this unit's
length (14,911,488 bytes, 29,124 sectors) and hash (`529ef1ee…`). Don't do that: `build-write.sh`
now lists this image as tested, and `patch-boot.py` takes
`--boot-len 14911488 --expect-sha256 529ef1ee32e546e847f532c640922800d05edff986bb819f6dd9fa38c3c650be`.

p6 starts at sector 172032 (`0x2a000`), as on the PF1007L, so `boot-write.cmd.in` is unchanged.
The new ramdisk compressed to 4,727,586 bytes, smaller than the stock 4,741,147, so it fits the
existing slot. The report showed `kernel region identical: True` and
`header identical except size/id: True`.

The write was run with the 4-bit card: `result=OK_WRITTEN_AND_VERIFIED`, `h_before` the stock
hash above. The restore files were kept.

## After the patch

- `adb connect <ip>:5555` with the owner's key: `adb shell id` is UID 2000,
  `context=u:r:shell:s0`. Still works after a reboot.
- `su 0 id` gives UID 0, `context=u:r:shell:s0`, no prompt (shipped setuid-root `su`).
- `su 0` can't read `/data/system/users/0/package-restrictions.xml` (`Permission denied`). Guess,
  not verified: it keeps only `CAP_SETUID`/`CAP_SETGID`, as on the
  [second Pastigio unit](pastigio-zc002.md#su-0-from-adb-has-no-capabilities).
  `su 1000` (the `system` user, which owns the file) can read it, and can write
  `/data/misc/user/0/`. `dumpsys package preferred` shows the preferred Home without root.
- At runtime `persist.sys.usb.config=mtp,adb`, `sys.usb.config=adb`, `init.svc.adbd` running.

## Vendor software

| Package / process | Notes |
| --- | --- |
| `com.adups.fota` (`/system/app/FotaUpdate`) | Adups OTA client, running at boot. **Disabled** with `su 0 pm disable com.adups.fota` so an update can't replace the patched boot image |
| `net.frameo.frame` (`/data/app`) | **Disabled** after the kiosk was Home (see below). HOME before the kiosk. Its process was the parent of two root `/system/bin/sh` processes, as on the [Skyrhyme 168](skyrhyme-168.md). All established internet connections belonged to its UID (HTTPS to Cloudflare, DigitalOcean and Google addresses, one plain HTTP connection) |
| `com.along.factorytest`, `com.along.table`, `com.softwinner.dragon*` | Factory test apps in `/system/app`; not running |
| `com.softwinner.fireplayer` | User-installed media player |
| `sayeye` | Running init service; not examined |

No AiMOR app and no `iotv`-style daemon were found.

## Kiosk

- Built with `dashboard/kiosk/build.sh` and installed over Wi-Fi ADB.
- Navigation service enabled with `settings put secure enabled_accessibility_services
  com.wesbos.homehq/.NavigationService` and `accessibility_enabled 1`, after granting
  `WRITE_SECURE_SETTINGS`. Checked by hand on the panel: the two-finger menu opens, **Android
  settings** opens Settings, and the floating **Dashboard** button returns to the kiosk.
- With `ro.config.low_ram=true`, one visit to Settings left no `am_kill` or `am_proc_died` events
  for the kiosk. Not tested over longer use.
- Home set with the Android 6 chooser (`--ez home true`, then **Home HQ** → **Always**). After a
  reboot, `mFocusedActivity` was `com.wesbos.homehq/.Home`; Frameo did not take Home back.

## HTTPS to `workers.dev`: ISRG Root X1 in the user store

A dashboard on the owner's own `*.workers.dev` address showed "Can't reach the dashboard". That
address's certificate chain was YE1 → Root YE → ISRG Root X2, and Android 6's store has no ISRG
root, so WebView rejected it. The repo's hosted demo (`wesbos.workers.dev`) loaded fine because
its chain goes through GTS Root R4 to GlobalSign Root CA, which the frame trusts. Cloudflare's
Access login page (`*.cloudflareaccess.com`) also chains to GlobalSign.

Fixed as on the [Frameo 114K](frameo-114k-a33.md#https-lets-encrypt-root-in-the-user-store), in
the **user** store, no `/system` write:

| Item | Value |
| --- | --- |
| Source | <https://letsencrypt.org/certs/isrgrootx1.pem>, SHA-256 fingerprint checked against the 114K page |
| File | `/data/misc/user/0/cacerts-added/6187b673.0`, written with `su 1000` (folder created), mode 0644 |
| Result | After a kiosk force-stop the dashboard loaded. ISRG Root X2 was not needed |
| Undo | `su 1000 rm` the file, force-stop the kiosk |

## Frameo disabled

`su 0 pm disable net.frameo.frame`, after the owner had checked by hand that the kiosk's
two-finger menu reaches Android Settings and its floating Dashboard button returns. As the
[Skyrhyme 168](skyrhyme-168.md) page warns, the change reaches
`package-restrictions.xml` some seconds later; the reboot waited until
`su 1000 grep` showed `enabled="2"` for `net.frameo.frame`. After the reboot:
`mFocusedActivity` was `com.wesbos.homehq/.Home`, no Frameo process was running, and Wi-Fi ADB
still worked (it comes from the boot patch, not from Frameo's ADB toggle). Undo:
`su 0 pm enable net.frameo.frame`.

## Network notes

- After one power cycle the frame's Wi-Fi details listed only IPv6 addresses. The dashboard kept
  loading over IPv6, but nothing answered at the old IPv4 address. A little later the frame
  answered ping and ADB at that address again; the cause was not found. Give the frame a fixed
  address (DHCP reservation, or a static IP in Android's Wi-Fi settings).
- With the boot patch, `adbd` accepts only the key in `/adb_keys`, and with SystemUI disabled
  there is no prompt for others. Observed once, not retested: after a second computer (whose key
  was not authorised) ran `adb connect`, the owner's computer got a bare `failed to connect` until
  the second computer ran `adb disconnect` and `adb kill-server`; that computer's ADB server had
  kept the refused connection as `unauthorized` and kept retrying it.

## Not tested

- USB from Windows or Linux, FEL over USB, a full-eMMC backup (only the first 2 GiB was dumped).
- The restore script on this unit.
- Long-term low-RAM behaviour, screen density.


## Second unit: USB ADB without a boot patch

Tested on 2026-12-06/07, from macOS. This unit was bought from the owner-reported
[Amazon US listing B0BYHJ1NXT](https://www.amazon.com/dp/B0BYHJ1NXT), a different listing from
the first unit. A listing is purchase provenance, not a guarantee that another order will have
the same board or firmware. No boot patch, SD-card boot or `/system` change was needed.

### Identity and access

| Item | Observed value |
| --- | --- |
| Frameo About | `DPF M10R7`; Android 6.0.1 (API 23); Frameo v1.28.14 (58400) |
| Firmware | `M10R7_20251110` |
| Fingerprint | `Allwinner/astar_xr819/astar-xr819:6.0.1/MOB30R/20251110:eng/test-keys` |
| Manufacturer / brand / model | `Allwinner` / `SOMY` / `M10R7` |
| CPU / platform | `ro.sys.cputype=QuadCore-A33`; `ro.board.platform=astar` |
| Display / WebView | 1280x800; stock WebView 106.0.5249.126 |
| Low-RAM mode | `ro.config.low_ram=true` |
| Working USB connection | USB-C at the frame, USB-A at a USB-C hub connected to the Mac |
| ADB | Frameo Settings → About → Beta Program → ADB access enabled; authorized USB `adb shell` was UID 2000 |
| Shipped root | `adb -d shell su 0 id` returned UID 0; `CapEff`/`CapBnd` were `ffffffe0000000c0`, lacking `CAP_DAC_OVERRIDE` and `CAP_SYS_ADMIN` |

Start with the stock ADB toggle and a known data cable. The tested connection used a
USB-A-to-USB-C cable through a USB-C hub. Direct USB-C-to-USB-C compatibility was not
established. The same Mac reconnected over USB after a later `adb reboot`.
No ADB key or boot image was patched. Whether the key check rejects a second computer was not
tested; an authorized first connection alone does not prove that authentication is disabled.

Read-only identity checks used on this build:

```sh
adb devices -l
adb -d shell getprop ro.build.display.id
adb -d shell getprop ro.build.fingerprint
adb -d shell id
adb -d shell su 0 id
adb -d shell su 0 cat /proc/self/status
```

UID 0 does not imply unrestricted root on this build. In particular, the capability mask does
not grant a normal `/system` remount or bypass every file's ownership checks. The earlier
unit's boot patch, image lengths and hashes are not interchangeable with this record.

### Verified private backup

Before installing apps, a binary USB `adb exec-out` stream read the complete eMMC user area,
plus its separate boot areas. Compression used the frame's shipped `gzip -1`; compressed files
were saved only on the host. A separate boot-partition read matched an on-device MD5 before
the full capture, checking that the transport was binary-clean.

| Captured area | Decoded bytes |
| --- | ---: |
| `mmcblk0` | 31,037,849,600 |
| `mmcblk0boot0` | 4,194,304 |
| `mmcblk0boot1` | 4,194,304 |

All three archives passed gzip CRC/readback, exact decoded byte counts, and SHA-256 comparison
between the acquisition stream and the saved archive's decoded contents. No 4 KiB `0xCC`
filler blocks were found. Independent reads of `bootloader`, `env`, `boot`, `recovery`,
`system`, `boot0` and `boot1` matched their saved ranges. Whole-disk hashes and dumps remain private.

| Stock firmware partition | Size | SHA-256, including partition padding |
| --- | ---: | --- |
| `boot` (`mmcblk0p6`) | 16,777,216 B | `bb7870be0db95000f4093b347ce36cfe77346ce379052e1f4ac6649ca893369f` |
| `recovery` (`mmcblk0p9`) | 33,554,432 B | `c4537819e17d4d1774e0b9c64cfe98267be2bbc6155a61a3ef14f1afc26870e8` |

The user area has 60,620,800 sectors of 512 bytes. `/data` (`UDISK`, p1) starts at sector
4,268,032 and spans 56,352,768 sectors, ending at the end of the user area. `boot` starts at
172,032 and `recovery` at 2,334,720. Do not reuse the first unit's userdata size.

This was a live Android capture: userdata and cache could change during acquisition. RPMB was
not captured, and restoration has not been exercised. This is not a tested recovery procedure.

### Launcher, browser and navigation

| App | Version tested | Observation |
| --- | --- | --- |
| KISS (`fr.neamar.kiss`) | 3.30.0 | Home opened Android Settings and installed apps; KISS resumed as Home after reboot |
| Firefox (`org.mozilla.firefox`) | 143.0.4, ARMv7 | Installed, opened and rendered web pages; this Firefox branch no longer receives security updates |
| VirtualSoftKeys (`tw.com.daxia.virtualsoftkeys`) | 0.2.0.180212.1 | Overlay navigation over Firefox and Settings; Home returned to KISS in ADB-driven touch tests |
| Automate (`com.llamalab.automate`) | 1.54.0-play | Installed and opened; scheduled screen-off/wake was not configured or validated |

The navigation overlay needs display-over-other-apps permission and its Accessibility service.
With a 3-second disappearance delay, swipe up from the bottom edge to reveal Back, Home and
Recents without permanently covering KISS's bottom search field. These were ADB-driven UI
checks, not an independently recorded by-hand recovery check on the panel. Frameo was not
disabled, and the repository kiosk was not installed on this unit.

The added apps can be removed with `adb -d uninstall <package>` using their package names above;
uninstalling KISS removes the selected Home app, so choose and verify another Home first.

### VirtualSoftKeys service error after boot

VirtualSoftKeys initially worked, then showed a service error after a restart. Its component
remained in `enabled_accessibility_services`, but `dumpsys accessibility` and `dumpsys activity
services tw.com.daxia.virtualsoftkeys` showed that it was not bound. Boot logs recorded:

```text
BackgroundManagerService: package not in whitelist: tw.com.daxia.virtualsoftkeys
BackgroundManagerService: skipService Intent { cmp=tw.com.daxia.virtualsoftkeys/.service.ServiceFloating (has extras) } because of activity not started!
```

The firmware's `BackgroundManagerService` and Binder interface were inspected read-only from
this unit. As in the [January PF1007L background-service finding](allwinner-a33-pf1007l.md#vendor-background-cleanup-the-list-is-an-exception-list-on-this-build),
`Settings.System.kill_background_services_list` is a comma-separated **exception** list when
all-app cleanup is enabled, despite its internal `Blacklist` name. A settings observer reloads
it live; `allowBackgroundTask` and `skipService` consult it. This interpretation was confirmed
on this firmware, not inferred only from the setting name.

The repair saved the exact original setting (absent here), then added only
`tw.com.daxia.virtualsoftkeys`, preserving any existing entries. The live allow query changed
from false to true for VirtualSoftKeys while an unlisted probe stayed false. Cleanup for other
apps remained enabled (`kill_background_services=1`). Its Accessibility component was then
removed and re-added to trigger binding, preserving KISS's existing accessibility component.

After an actual reboot, the exception persisted and Android bound the service automatically,
before the VirtualSoftKeys activity was opened. The overlay appeared over Settings and its
Home button returned to KISS. No firmware file or partition was changed by the repair.

Undo plan, not exercised: restore the exact prior exception list, only if the current value
still matches the value written during repair. When the original key was absent, this
firmware's reload method ignores null/empty strings: deleting the key alone leaves the live
in-memory exception. A single comma makes Java's split produce an empty list and reloads it;
then remove the key. Do not clear someone else's entries or apply this firmware-specific
behavior without checking the implementation and current value. Uninstalling VirtualSoftKeys
also removes the overlay.

### Limits and unsuccessful checks

- No Windows/Linux USB test, second-computer ADB authentication test, network ADB test, FEL,
  boot patch or firmware-restore test was performed on this unit.
- The owner reported that Frameo's Sleep mode did not provide the requested scheduled display
  off/on behavior while using the Android setup. The cause was not isolated. Automate was
  installed as an alternative, but its scheduled sleep/wake behavior is unverified.
- No Android upgrade, Play Store installation, WebView replacement or long-term stability
  validation was performed.

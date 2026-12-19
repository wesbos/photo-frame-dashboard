# Wanmine AW101 10.1" smart calendar (Spreadtrum SC7731G, Android 6.0)

Record of two units with the same firmware, December 2026, Windows host. Both are set up as Home HQ
kiosks on a network without internet. Unique identifiers (serial, MAC, dashboard key, addresses) are
left out.

See also the LOVCUBE AW101 B report ([PR #364](https://github.com/wesbos/photo-frame-dashboard/pull/364)): the same `SC103`
board and firmware sold under another name, opened on macOS through a USB keyboard over AOA.

**Short version:** root ADB comes with the firmware once USB debugging is on, but two boot-time
receivers switch ADB off again at every boot. The factory test app `com.DeviceTest` was the main
culprit. **Don't disable vendor packages:** disabling Wanmine's app, Adups FOTA and the Spreadtrum
updater left the unit stuck at the boot logo. It was recovered with no firmware and no tools beyond
pyusb, by sending a factory reset over USB to the calibration-mode `engpc` daemon
([Recovery without firmware](#recovery-without-firmware)). Disabling three *components* instead of
packages is enough. The clock battery doesn't hold the time, and the vendor time service only asks
`www.baidu.com` over HTTP, so after a power cut HTTPS fails until the time is fixed. The kiosk now
sets the clock itself as root ([Clock after a power cut](#clock-after-a-power-cut)).

## Identity

| | |
| --- | --- |
| Sold as | Wanmine AW101 10.1" smart calendar (Wanmine app, Flutter, `com.hxzl.wanminedev`) |
| Model / board | `SC103`, board `sp7731gea` (`shark`), product `f10_v11_bl_f10_tbd_wifi` |
| Firmware | `F10_V1.01_20260807` |
| SoC | Spreadtrum SC7731G, 32-bit |
| Android | 6.0, `ro.secure=1`, `ro.debuggable=1`; the ADB shell is root (`uid=0`, context `su`) |
| SELinux | Permissive |
| Root for apps | SuperSU 2.76 `/system/xbin/su` with `daemonsu` running; apps get root **with no prompt** |
| busybox | `/system/xbin/busybox` 1.17.1 (has `ntpd`; its `wget` has no `-S`) |
| Display | 1280x800, physical density 160 (the vendor set 190; the dashboard needs 160) |
| Buttons | Power only, plus a pinhole (it triggers a RAM dump to the SD card, not a loader mode). No volume buttons |
| Audio | Speaker works (checked with the ringtone-picker preview); volume is set in software |
| Battery | Internal battery; charges over USB |
| RTC | Doesn't keep time: `hwclock -w` fails and it reads Jan 1 2012 after a power cut |

## Getting ADB

On first boot the Wanmine app sits on its own screens. Ways out found on these units:

- **Several taps in the top-left corner** of the Wanmine screen open the factory test tool
  (设备测试工具).
- **A USB keyboard: Win+B opens the browser**, which can install an APK from a `file://` address.
  Activity Launcher installed this way reaches Settings → Developer options → USB debugging. Two
  places for the APK both worked; a short file name helps:
  - **SD card** (used on both units' first setup): copy it to a FAT32 card and open
    `file:///storage/XXXX-XXXX/AL.apk`, where `XXXX-XXXX` is the card's volume serial (`vol E:` on
    Windows shows it). The plain `/sdcard/` path is internal storage, not the card.
  - **Internal storage** (used after the factory reset): unplug the SD card and the calendar's
    storage shows up on the PC over MTP; copy the APK there and open `file:///sdcard/<name>.apk`.
- Don't keep the keyboard plugged in while using USB ADB: the calendar has a single port.

**USB mode:** the second unit came with `persist.sys.usb.config=charging,adb`. In that mode this
firmware brings up **no USB device at all after boot**, even with USB debugging on (the PC sees
nothing, not even MTP). Picking **Developer options → Select USB configuration → MTP** brings it
back until the next boot; `setprop persist.sys.usb.config mtp,adb` makes it stick. The first unit
already had `mtp,adb`. During boot, and whenever the mode changes, the connection restarts several
times (the PC chimes repeatedly); it settles within seconds.

USB debugging then gives a **root** shell with no prompt. `setprop persist.adb.tcp.port 5555` adds
ADB over Wi-Fi. That `adbd` serves **only one network client at a time**: a second
`adb connect` hangs until the first disconnects.

## Why ADB turned itself off at every boot

| Component | What it does at boot |
| --- | --- |
| `com.DeviceTest/.BootReceive` (factory test app, `/system/app/DeviceTest`, runs as `system`) | On `BOOT_COMPLETED` it starts `SdcardDeviceTestService`, which sets `adb_enabled 0` (logged about 130 ms before `setAdbEnabled false`). **The main culprit.** |
| `com.hxzl.wanminedev/.StorageDeviceReceiver` | Starts the Wanmine app on `MEDIA_MOUNTED`; the app runs `settings put global adb_enabled 0` and `svc usb setFunctions none` |
| `com.hxzl.wanminedev/.sleepandwake.WakeUpAlarmReceiver` | Wakes the Wanmine app on an alarm |

Disabling those **three components** (not packages) keeps ADB on across reboots, and the Wanmine app
never runs:

```
pm disable com.DeviceTest/.BootReceive
pm disable com.hxzl.wanminedev/.StorageDeviceReceiver
pm disable com.hxzl.wanminedev/.sleepandwake.WakeUpAlarmReceiver
```

**Gotcha:** `pm disable` reaches `/data/system/users/0/package-restrictions.xml` about 10 seconds
later. A reboot straight away loses the change; wait, or check the file, before rebooting. Undo with
`pm enable` and the same names.

## Don't disable these packages

`pm disable-user` on `com.adups.fota`, `com.sprd.systemupdate` and `com.hxzl.wanminedev` left the
unit **stuck at the boot logo** with no ADB. A RAM dump (pinhole → `slog/` on the SD card) showed
the screen on, only the keyguard scrim focused and no Home activity ever started; FOTA, a persistent
app, was started despite being disabled. Wanmine's support suspected an eMMC fault and sent a
replacement, but the timing points to the disables. On a network without internet the updaters
can't reach their servers anyway, so leaving them enabled costs nothing.

Other notes from the bricked state, for anyone trying the same:

- Pinhole held while plugging in USB gives the same u-boot boot_diag stage, not a ROM loader.
- u-boot's code for `.bak.misc` / `.bak.recovery` images on the SD card is never called;
  `get_mode_from_file` reads only the eMMC `misc` partition.
- No public SC7731 `.pac` for this board was found, and the vendor sent none.

## Recovery without firmware

[`scripts/wanmine-aw101/aw101-unbrick.py`](../scripts/wanmine-aw101/aw101-unbrick.py) does this.
It **wipes userdata**.

1. With the frame off and USB connected to the computer, power it on. u-boot's boot_diag stage
   appears as `1782:4d00` (endpoints `0x06`/`0x85`, 512-byte packets) for a moment.
2. Send `7e 00000000 0800 fe 81 7e`. Every mode byte leads to a calibration boot; `81` (mode 1)
   works.
3. About 9 seconds later the calibration kernel re-enumerates as `1782:4d00` with 64-byte
   endpoints (`0x01`/`0x81`). `engpc` accepts data from roughly 10–11 seconds.
4. Send AT commands in diag frames: `7e`, four zero bytes, a little-endian 16-bit length
   (`8 + len(cmd)`), `68 00`, the command with `\r\n`, `7e`. **Without the `00` after `68` the
   command is ignored.**
5. `AT+ETSRESET` answers `OK`, writes `--wipe_data` for recovery and reboots. Recovery wipes `/data`,
   and the frame boots to its first-run state. (`AT+SPREF="AUTODLOADER"` also answers `OK`, but
   the resulting device never accepts data.)

After the wipe:

- The Wanmine app shows "Wait for License Key / Please Insert SD Card" (its licence was in
  `/data`). That doesn't matter for a kiosk.
- The wipe regenerates the Wi-Fi MAC in `/data/misc/wifi/wifimac.txt`. Writing the original MAC
  back (and rebooting) keeps an existing DHCP reservation.

## Backup

Every partition except `userdata` and `cache` (21 named partitions plus `mmcblk0boot0`/`boot1`,
about 1 GB) was read with `adb exec-out "dd if=/dev/block/<dev> bs=1048576"` and checked against
`md5sum` on the device. Names map to `mmcblk0p1`..`p23` through `/dev/block/platform/*/by-name/`
(the shell has no `sed`; use `readlink` in a loop).

- **`system` never matches twice:** its md5 changes with every ADB session, on the device too.
  This `adbd` remounts `/system`, which rewrites the ext4 superblock and journal. Two pulls differed
  only in blocks 0, 174, 176 and the journal (inode 8, blocks 197097–200499), so the files are
  identical. The two units' `system` partitions hold the same files; the other differences are past
  the end of the filesystem (217,825 of 230,400 blocks).
- `prodnv` is mounted read-write at `/productinfo` and may change on its own.
- On the second unit USB dropped once mid-pull (`UsbDeviceManager` restarted `mtp,adb` with
  `forceRestart`) and came back by itself; re-pull anything short and compare sizes and md5.
- Unit-specific partitions differ between the two units (`miscdata`, `prodnv`); the rest matched.

## Kiosk setup (in this order, with a reboot test after each change)

1. Back up first ([Backup](#backup)).
2. Install Home HQ (`dashboard/kiosk`), then
   `pm enable com.wesbos.homehq/.Home` (it ships disabled) and pick it in
   `am start -a android.settings.HOME_SETTINGS`.
3. Set the dashboard address, and any per-frame options, with the kiosk's `url` extra. To copy a
   working frame's settings instead, start Home HQ once, stop it, and copy its
   `/data/data/com.wesbos.homehq/shared_prefs/kiosk.xml` over (then `chown` it to the app's uid and
   `chmod 660`). Keys used here: `url` (with `&night=off&saver=photos`), `night` = `01:00-09:00`,
   `night_level` = `0.2`, `bootanim_exit` = `true`. (`night` and `night_level`, the clock fix and the
   Wi-Fi sign-in fix below are Home HQ changes made for these units that aren't in this repo yet.)
4. `settings put system accelerometer_rotation 0` and `settings put system user_rotation 1`
   (landscape). **The factory image overrides the density to 190**; the dashboard needs the physical
   160: `wm density reset`.
5. **Boot logo:** the vendor `bootanimation` only exits on `sys.bootanim.exit` (it ignores
   `service.bootanim.exit`), so the Wanmine logo stays over the dashboard after boot. Turn on the
   kiosk's opt-in: `am start -n com.wesbos.homehq/.MainActivity --ez bootanim_exit true` (it works
   because SELinux is permissive).
6. Grant `WRITE_SECURE_SETTINGS` to Home HQ, so it can nudge network time:
   `pm grant com.wesbos.homehq android.permission.WRITE_SECURE_SETTINGS`.
7. `setprop persist.sys.usb.config mtp,adb` if it isn't already (see [Getting ADB](#getting-adb)),
   and optionally `setprop persist.adb.tcp.port 5555` for ADB over Wi-Fi.
8. Disable the three components above. Wait about 10 seconds, reboot, and check that ADB stays on.
9. Network, before joining Wi-Fi: a DHCP reservation for the frame's Wi-Fi MAC, a rule that lets it
   reach only the dashboard server, NTP from the router
   (`settings put global ntp_server <router>`), and the time port forward in
   [Clock after a power cut](#clock-after-a-power-cut). These rules match the frame's address, so a
   second frame needs its own copies (or takes over the first one's address).
   Moving a frame to another network (for example, an outbuilding Wi-Fi on a VLAN that does have
   internet): copy all of these to that network before it joins. That means a reservation, allow
   rules for DNS and NTP to the router and for the dashboard port, then a block-everything rule for
   the frame's address, placed above the VLAN's default allow. Add the port 80 forward too, and set
   `ntp_server` to the new router. If it is already there, reserve its current lease so no
   reconnect is needed. Check from `adb shell`: a ping to a public IP and a connection to a public
   IP on 443 both fail; the dashboard port connects; `busybox ntpd -n -q -p <router>` returns 0.
10. After joining Wi-Fi, test a power cut without pulling the plug: `date -u 123100002011.00`, then
    restart Home HQ. On the second unit the kiosk set the time from the router about 50 seconds
    later and the dashboard reloaded with no sign-in page.

Reboot-tested on both units: it boots to the dashboard, USB and Wi-Fi ADB stay on, and no Wanmine
or DeviceTest process runs.

## Clock after a power cut

The RTC doesn't hold the time, so every power cut restarts the clock at about 2011-12-31. Every
HTTPS certificate then fails, and Home HQ shows "Setting the clock…".

- The vendor-patched `NetworkTimeUpdateService` gets the time over **HTTP from `www.baidu.com` or
  `google.cn`** (the `Date` header). With no internet that fails.
- Its NTP path never sent a request to the configured `ntp_server`: its cached "NTP" time was taken
  while the clock was wrong (2012), so it decides the time is "close enough". Turning automatic time
  off and on first applies that 2012 value.

Two fixes are in place, and each works on its own:

1. **Home HQ (the kiosk)**, with a change not in this repo yet: when a certificate date error appears, it nudges
   automatic time, and 5 seconds later runs, as root,
   `busybox ntpd -n -q -p <default gateway>`. `dhcp.wlan0.gateway` is empty on this firmware, so the
   gateway comes from `ip route show table all`. It needs a router that serves NTP to the frame's
   network. Frames without `su` or busybox skip this.
2. **Network side:** a port forward sends the frame's outgoing TCP port 80 to a local web server.
   Any HTTP answer with a `Date` header satisfies the vendor's time check.

Side effect of the second fix: the kiosk's Wi-Fi sign-in check (`http://connectivitycheck.gstatic.com/generate_204`)
then gets the web server's redirect to the same address over https, which looked like a captive
portal. A second kiosk change (also not in this repo yet) treats a same-URL https redirect as "no internet" instead.

Tested by rebooting and by setting the date to 2011 by hand: the clock was correct within seconds and
the dashboard loaded on its own.

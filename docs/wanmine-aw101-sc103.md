# LOVCUBE / Wanmine AW101 (SC103): Spreadtrum F10 calendar

Single-unit report, tested December 11–12, 2026, using a Debian 13 Linux host. A roughly US$40 10.1-inch calendar was converted to a local home-automation touchscreen with Fully Kiosk Browser. The board identifier matches the [Uhale HSB/F10 report](uhale-hsb-f10.md), but the model, firmware build and vendor app differ. The USB HID route worked without flashing firmware. Restricted wireless root ADB and Fully startup were verified after a reboot.

This is a record of one owner's unit, not a universal installation or recovery guide. Android 6 and WebView 107 are obsolete; isolate the frame from untrusted networks and avoid sensitive accounts. Obtain owner approval and a verified backup before any system write. Do not use Rockchip or Allwinner flash tools on this board.

## Match the unit first

| Field | Observed value |
| --- | --- |
| Retail branding / rear label | LOVCUBE / Wanmine AW101 |
| Android model | `SC103` |
| Device and hardware | `f10_v11_bl_f10_tbd_wifi_1280x800_37v_1v8` |
| Board / platform | `sp7731gea` / `sc8830` (exact chip variant not independently confirmed) |
| Build display ID | `F10_V1.01_20260807_100443` |
| Fingerprint | `4G/sp7731g_z1_32v4_b18_gt_gt028g_4g_x` |
| Android / SDK / ABI | `6.0` / `23` / `armeabi-v7a` |
| Vendor app | `com.hxzl.wanminedev`, updated version `1.2.22`; system version `1.2.1` |
| WebView | `107.0.5304.36` |
| Display | Physical `800x1280`, landscape `1280x800`, base density 160 |
| RAM | `972888 kB` reported by `/proc/meminfo` (~1 GiB) |
| Storage | Sold as 16 GB |
| Initial USB | `1782:4011`, PTP/imaging only |
| Working USB | `1782:4012`, `ptp,adb` |
| Security properties | `ro.adb.secure=1`, `ro.secure=1`, `ro.debuggable=1`, SELinux Permissive |

## Getting into Android

The stock onboarding required Wi-Fi and installed an application update. Hidden tap combinations did not expose a useful settings menu. Initial USB enumeration failed outside the vendor transfer page; network port 5555 was closed. On the tested build, open **Photos → Computer Transfer**, leave that screen open and reconnect the data cable. Linux then enumerated `1782:4011`.

The [HSB/F10 AOA HID method](uhale-hsb-f10.md#1-open-the-browser-through-usb-hid) worked: register a standard keyboard through Android Open Accessory v2 using libusb, allow the registration to settle, then press and release Meta+B. The stock browser opened. Slow typing and explicit address-bar focus were important; fast reports sometimes dropped characters. USB re-enumeration clears the HID registration.

The Terminal Emulator APK was downloaded from the official F-Droid archive (`jackpal.androidterm_72.apk`), temporarily served from a local setup host, and saved as `androidterm.apk`. Opening the exact local file URL `file:///storage/emulated/0/Download/androidterm.apk` launched the installer. Approve installation on the panel and open the app. The related HSB report lists the expected APK SHA-256; this report does not retain a separate terminal APK digest. Check the downloaded artifact independently before use.

The shipped `su` worked. After the owner enabled Android's global USB debugging setting, the device re-enumerated as `1782:4012`, and `adb shell id` reported UID 0. Use the matching device serial in ADB commands if other devices are attached. The factory app and recovery were not removed. The local APK remained a useful recovery route after reboot: the browser could reopen the installer and the already-installed terminal.

## Backup before system changes

The following images were retained privately before modifying `/system`. Partition numbers are observations for this exact unit, not offsets to reuse on another frame.

| Image | Bytes |
| --- | ---: |
| Boot (`mmcblk0p16`) | 19,922,944 |
| Recovery (`mmcblk0p21`) | 18,874,368 |
| System (`mmcblk0p17`) | 943,718,400 |

The partition map, original installed Wanmine APK, and Fully installer were also saved. The five saved image/APK SHA-256 checks passed again on December 12. This verifies retained host files against the saved manifest, not independent rereads of every partition. No complete eMMC capture, userdata backup, offline restoration, or filler/independent-read verification is claimed. The backups, vendor APK, and unique identifiers remain private.

## Kiosk

Fully Kiosk Browser 1.61.4 was installed as a separate user app. Its homepage was set to a locally hosted dashboard, with a separate local screensaver URL and 60-second timeout. Fullscreen, keep-screen-on and launch-on-boot worked; the local remote administration interface was enabled with a unique password. The factory WebView rendered the dashboard without replacement, added certificates or TLS bypass. Fully returned to the foreground on reboot; its screensaver and local management interface worked. Private URLs and credentials are omitted.

Wanmine is a privileged system application and is registered as Android device owner. Its main, shell and watchdog processes remained running. No owner removal or persistent package disablement was attempted. Keep the original app and a physical recovery path until an alternative has been verified on the panel.

## USB behavior and failed persistence attempts

Immediately after enabling debugging, `sys.usb.config` was `ptp,adb`, but `persist.sys.usb.config` was `charging,adb`. Changing the saved property to `ptp,adb` brought ADB up in early boot, but USB re-enumerated as PTP without ADB and then disconnected later in startup. After manual recovery, the saved property was again `charging,adb`.

This is consistent with a factory USB override; the exact responsible component was not proven. Wanmine has `MANAGE_USB` and `WRITE_SECURE_SETTINGS` permissions. The vendor init scripts explicitly support `ptp,adb`. Saving that mode alone was insufficient. Persistent USB access after full boot was not verified.

## Restricted wireless ADB: successful reboot observation

Legacy ADB over TCP is unencrypted and this daemon runs as root. Prefer USB or a segregated management network. Do not expose the port to the internet or a general/untrusted LAN. `ro.adb.secure=1` was retained; independent rejection of an unknown host key was not tested, so the property alone is not proof of effective authentication. Source-IP filters are not a substitute for network isolation or authentication.

During setup, two trusted management host IPv4 addresses were allowed to the ADB port (5555); other IPv4 sources were dropped and IPv6 access to that port was blocked. With these runtime firewall rules installed first, normal `adb tcpip 5555` from USB worked. The connection remained usable when the USB data cable was unplugged. These runtime settings did not survive reboot on their own.

The factory SuperSU startup script `/system/bin/install-recovery.sh` already invokes `/system/etc/install-recovery-2.sh`, which did not exist on this unit. The original script was backed up and left unchanged. A separately reviewed secondary helper was added after owner approval and backup. `/system` was remounted read-only after installation and the installed file was read back and compared to the host copy.

The first helper waited for Android boot completion, installed port-specific IPv4 allowlist and IPv6 drop rules, then set the **runtime** TCP port and started/restarted the daemon. After reboot, TCP connections were accepted but ADB remained offline; even a direct ADB connection handshake received no protocol response. No authorization prompt appeared. The firewall rules survived and Fully was reachable. Re-entering the local terminal via the USB HID route and enabling Android's global debugging setting restored both USB and wireless ADB.

The second helper kept the same boot wait and firewall-first ordering but also enabled Android's global debugging setting, paused briefly and checked that the setting read back as enabled **before** starting/restarting the listener. The successful boot sequence was:

1. Wait for `sys.boot_completed=1` (bounded wait), then allow 15 seconds for services to settle.
2. Check `ro.adb.secure=1` and that `persist.adb.tcp.port` is empty. Abort on failure.
3. Establish the port-specific IPv6 deny rule and IPv4 allowlist followed by a default drop for the port. Check that both rules are installed; abort if any firewall command fails.
4. Enable Android's global debugging setting, wait three seconds and verify the readback.
5. Set the runtime `service.adb.tcp.port` to 5555 and start or restart `adbd` through init. Do not persist the TCP port property independently of the firewall-first startup helper.

After reboot, the existing authorized Linux client automatically reconnected without manual terminal or USB intervention. The frame reported completed boot, UID 0, global debugging enabled, `ro.adb.secure=1`, runtime TCP port 5555, an empty persistent TCP port property, and both firewall rules. Fully was in the foreground and its remote administration page returned HTTP 200. The system mount was read-only. A separate Home Assistant host outside the allowlist was unable to reach port 5555 while it could reach Fully during the first boot test. The final boot verified the rules directly; a separate negative network test and unknown-key rejection were not repeated on that boot.

This result is one reboot on one unit, not a guarantee against later vendor changes, firewall flushes, spoofed source IPs or future updates. Persistent network debugging should be disabled when it is no longer needed. The proposed helper is deliberately described as an observed sequence rather than a drop-in script: another unit needs its own trusted-host policy, independent authentication test, isolation and recovery checks. Do not install it merely because the board name matches.

Rollback for the added helper is to remove only `/system/etc/install-recovery-2.sh` using an independently verified, owner-authorized local recovery route, restore the system mount read-only and reboot; leave the original SuperSU script intact. This rollback has not been exercised. No boot or recovery image was flashed.

## Remaining work

- Verify cold-power-cycle behavior, unauthorized-key rejection, and firewall behavior after network-service restarts.
- Verify a physical launcher/Settings escape path independent of Fully and the vendor transfer page.
- Evaluate whether vendor background processes can be disabled safely without losing recovery access or device-owner functionality.
- Verify a second retail unit separately; visually identical listings may contain different boards.

Related report: [Uhale HSB/F10](uhale-hsb-f10.md). The hardware identification and AOA method overlap; the Wanmine device-owner behavior and restricted wireless ADB reboot observation are the new findings here.

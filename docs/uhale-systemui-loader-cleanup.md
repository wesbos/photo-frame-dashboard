# Uhale si006asb frames: removing the SystemUI malware loader

**Read this whole guide before you start. It writes to `/system`. A mistake can stop the frame
from booting, and the way back may need a serial adapter or Spreadtrum download mode.** Make a
[verified backup](../README.md#rules-we-learned-the-hard-way) first, ask the owner before each
write, and stop at the first mismatch in a fingerprint, hash or size.

Some `si006asb` firmware (Spreadtrum SC7731, Android 6.0) ships a malware loader inside
SystemUI. Disabling the apps it downloads does not remove it. This guide replaces the loader's
library with an empty one, clears what the loader left behind, and adds an outbound firewall
that survives a factory reset. It also covers a boot guard that undoes a bad `/system` change
by itself.

The whole sequence was done on **one unit**, a Uhale PF103 (below), with earlier versions of
the scripts in [`scripts/uhale-loader-cleanup/`](../scripts/uhale-loader-cleanup/). The versions
here add SHA-256 checks, a root-only staging directory, metadata checks and typed confirmations.
They were tested offline, not yet on a frame. The same empty-library fix was reported on three
Sammix AW105 units in [issue #279](https://github.com/wesbos/photo-frame-dashboard/issues/279),
applied by hand. See [the AW105 notes](sammix-aw105-uhale.md).

## Which frames this is for

All of these must be true:

- `ro.build.fingerprint` contains `si006asb/sp7731g_1h10:6.0`.
- `adb shell id` prints `uid=0(root)` (root ADB). See [SI006](si006-uhale.md) for one way to get it.
- SystemUI's compiled code names the loader class `org.b.c.lib.MainLib`, and one library in
  `/system/priv-app/SystemUI/lib/arm/` matches a row below.

| Frame | Fingerprint | Library | Size | SHA-256 | Reported in |
| --- | --- | --- | --- | --- | --- |
| Sammix AW105 | `S0645/si006asb/sp7731g_1h10:6.0/MRA58K/W26.17.6-11:user/release-keys` | `libunionnn.so` | 363,532 | `1ea86e2a09d34114df45a801850425b535166f6d42d57a62370e1ffb1b98c522` | [#279](https://github.com/wesbos/photo-frame-dashboard/issues/279), 3 units |
| Uhale PF103 | `SPRD/si006asb/sp7731g_1h10:6.0/MRA58K/W25.21.2-15:user/release-keys` | `libeasy.so` | 322,056 | `5e2c110f9fcdac7de7d6e7539e74e631cf9b039d53b0f17d055d2b18a90cf1dc` | this guide, 1 unit |

If your library is not in the table, stop. Another name or hash means another build of the
loader, and the fix depends on how SystemUI calls it (see
[why replace it](#why-replace-the-library-instead-of-deleting-it)). Check that in a decompiler
and run the [ART test](#2-optional-test-the-stub-on-the-frame-without-touching-system), then
report your fingerprint and hashes in #279. A clean result is not proof either: other firmware
may load something else from somewhere else.

`stage` enforces this. It refuses a fingerprint without `si006asb/sp7731g_1h10:6.0`, and a
library name and SHA-256 that are not a row of the table. `--allow-unlisted-at-own-risk` after
the hash overrides both checks. Use it at your own risk, only after the checks above: on an
unlisted build the swap can stop SystemUI from starting.

## The tested unit

| Field | Observed value |
| --- | --- |
| Model | `PF103` (About screen and `ro.product.model`), Uhale app 4.2.1 |
| Fingerprint | `SPRD/si006asb/sp7731g_1h10:6.0/MRA58K/W25.21.2-15:user/release-keys` |
| Build | `si006asb_cuser_20250520`, `eng.zfc.20250520.153025`; security patch 2017-04-05 |
| Root | `adbd` runs as root. A SuperSU 2.76 daemon started from `init.rc`, with no manager app, gives root to any app without a prompt |
| Host | A computer, ADB over the LAN (key authentication on; USB data was unreliable on this unit) |
| Dates | Cleanup 2026-11-27 and 28, about 30 reboots; in normal use since |
| Backup | **Does not meet the repo's backup rule.** An image of the whole `/system` partition kept on the frame's `/data` (MD5 recorded, loop-mounted to check it), copies of every changed or removed file, and an MD5 list of every `/system` file. No full eMMC backup |

The build user `zfc` is the same as in the AW105 build description.

## What the loader did on this unit

Observed:

- `SystemUIApplication.onCreate` calls `org.b.c.lib.MainLib.initialize()`. `MainLib`'s static
  initializer calls `System.loadLibrary("easy")` with no `try`/`catch`. The native call runs
  on a thread inside `catch (Throwable)`.
- At every boot and every hour it asked `api.weatherlive[.]world` for modules. Its own log is
  SystemUI's `databases/mmt.db`, table `hex`.
- It loaded two hidden dex files from SystemUI's `app_e_kw_cache/` (deleted from disk after
  loading, still mapped in the SystemUI process) and opened a hidden WebView.
- The log held 78 requests between a factory reset and the cleanup, none successful: a DNS
  filter on the network blocked the name. **Eight requests got out** during two windows without
  that filter (right after the reset, and during a router change). They went to public addresses
  and timed out. DNS blocking alone is not containment.
- SystemUI holds `INSTALL_PACKAGES`, `DELETE_PACKAGES`, `WRITE_SECURE_SETTINGS` and
  `MASTER_CLEAR`. A loader that reaches a live server could install anything or wipe the frame.
- No payload apps and no `files/plg` folder were present. The first AW105 unit had both; two
  other AW105 units had loader files but no apps.

Issue #279 notes that Bitdefender's "Midnight Mimosa" report describes a `libeasy.so` and the
same `MainLib` class on phones. We did not compare hashes with that report.

## Why replace the library instead of deleting it

The library is loaded in `MainLib`'s static initializer. A missing file throws
`UnsatisfiedLinkError` there, which is not caught (on the PF103 there is no `catch` at all; on
the AW105 only `Exception` is caught). SystemUI would then crash at every start. The later
native call is inside `catch (Throwable)`. So a library that **loads but contains nothing**
keeps SystemUI running, and the loader stops at one ignored error:

```text
No implementation found for int org.b.c.lib.MainLib.nativeInit()
```

`make-stub-so.py` writes that library: an ELF header, program headers, an empty symbol table
and the library's name, with no code. It needs no compiler. For `libeasy.so` it writes the same
4,436 bytes (MD5 `a6a04bf1aeba7f1e5faf98d08c3f0269`) that ran on the PF103.

## Before you start

1. **Read-only check.** This changes nothing:

   ```sh
   scripts/uhale-loader-cleanup/uhale-cleanup.sh check
   ```

   It prints the identity, the SHA-256 of every SystemUI library (computed on the computer)
   and whether it is a known loader, loader files in SystemUI's data, apps installed by
   SystemUI, and the state of the boot hooks and firewall.
2. **Back up the firmware** as the repo rules require: exact byte counts, SHA-256, readback and
   re-reads. The [SI006 backup notes](si006-uhale.md#verified-backup-before-system-changes)
   cover this board. The scripts below back up only the one library, which is not enough.
3. **Keep the frame contained.** Use router or access-point isolation and keep it off the
   internet while you work. See [frame security](security.md).
4. **Prove a way back.** Keep USB ADB working, and know the
   [recovery options](#if-the-frame-no-longer-boots) before the first write.
5. **Know the remount trap.** On the PF103, init restarts the firmware's `daemonsu` launcher
   every 5 s, and each run remounts `/system` read-only. A `/system` job longer than a few
   seconds then fails half way with "Read-only file system". The device scripts keep a file
   open for writing on `/system` while they work, which makes that remount fail. Copy this
   pattern (`rw_begin` and `rw_end` in `device/common.sh`) for any other `/system` change.

All commands below run from the repo root. Set your frame's exact fingerprint once:

```sh
FP="$(adb -d shell getprop ro.build.fingerprint | tr -d '\r')"
U=scripts/uhale-loader-cleanup/uhale-cleanup.sh
```

Compare `$FP` with the table above by eye before you go on.

## 1. Stage the files on the frame

```sh
$U -f "$FP" stage /system/priv-app/SystemUI/lib/arm/libeasy.so \
  5e2c110f9fcdac7de7d6e7539e74e631cf9b039d53b0f17d055d2b18a90cf1dc
```

Use your library's path and the SHA-256 from the table. `stage`:

- refuses a fingerprint or library that is not in [the table](#which-frames-this-is-for),
  unless you add `--allow-unlisted-at-own-risk` after the hash (at your own risk);
- reads the library twice, checks both reads match and have the SHA-256 you gave, and saves it
  in `backups/uhale-loader/` (ignored by git; keep it private, it is malware);
- builds the stub;
- after you type `write`, creates `/data/local/uhale-cleanup` (owner root, mode `0700`) and copies
  the device scripts, the stub, the original library and a small `stub.conf` into it;
- reads every copy back and compares it on the computer.

Writes to this directory are to `/data`, not `/system`. Remove it only after you no longer
need the [undo](#undo).

## 2. Optional: test the stub on the frame without touching /system

```sh
python3 scripts/uhale-loader-cleanup/art-stub-test.py libeasy.so
```

This runs a [test double](../scripts/uhale-loader-cleanup/art-test/org/b/c/lib/MainLib.java)
of the loader class on the frame's own ART and linker, as the shell user, from a new folder in
`/data/local/tmp`. It needs a JDK and the Android build-tools (`d8`). Expected:

```text
--- case stub: PASS
CAUGHT java.lang.UnsatisfiedLinkError: No implementation found for int org.b.c.lib.MainLib.nativeInit() (tried Java_org_b_c_lib_MainLib_nativeInit and Java_org_b_c_lib_MainLib_nativeInit__)
RESULT_OK
--- case missing: PASS
RESULT_CRASH java.lang.UnsatisfiedLinkError: dlopen failed: library "/data/local/tmp/stubtest/no_such_lib.so" not found
STUB TEST PASSED
```

That is the output recorded on the PF103 (from the earlier runner, so the folder name differs).
It proves the frame's linker loads the stub. It does not prove your firmware's `MainLib` has
the same shape as the double; check that in a decompiler.

## 3. Optional: install the boot guard

The guard undoes a `/system` change by itself if the next boot does not finish. It is a
safety net for this and later `/system` work, and it is the reason the PF103 cleanup could go
ahead without a proven USB route.

`device/50-boot-guard.sh` goes into `/system/su.d`. On the PF103, the shipped SuperSU daemon
runs every script there as root at each boot, before the Android framework starts. The guard
does nothing unless armed. When armed, and `sys.boot_completed` is not `1` within the limit, it
runs the prepared undo once and reboots. A power cut during the undo means it tries again at
the next boot; after two tries it disarms. **It only watches boot completion.** A SystemUI
crash loop, a broken Home app or lost Wi-Fi do not trigger it.

```sh
$U -f "$FP" guard install
$U guard status
```

Prove it works on your frame before relying on it. This test stops the framework 10 s into
one boot, on purpose:

```sh
$U -f "$FP" guard sim on
$U -f "$FP" guard arm guard-test 90 sh /data/local/uhale-cleanup/guard-test-undo.sh
$U -f "$FP" guard simfail
adb -d reboot
# The frame stops booting. About 90 s later the guard runs the test undo and reboots.
# adbd may answer during the failed boot too: wait for the second boot to finish.
adb -d shell getprop sys.boot_completed           # repeat until it prints 1
$U guard status          # expect FIRED: guard-test, and "running the undo (try 1)" in the log
adb -d shell cat /data/local/guard/undo_ran     # expect "/system wrote"
$U -f "$FP" guard sim off
```

On the PF103: a normal armed boot logged `boot completed after 30s: nothing to do`. The
simulated failure logged `boot NOT completed after 90s: running the undo`, the test undo wrote
to `/system`, the frame rebooted itself and came back healthy. If your frame has no
`daemonsu` service, or the log stays empty after an armed boot, su.d scripts do not run there.
Do not rely on the guard; run `guard uninstall`.

To protect the library swap in the next step:

```sh
$U -f "$FP" guard arm stub-swap 420 sh /data/local/uhale-cleanup/stub-swap.sh undo
```

Run `$U -f "$FP" guard disarm` after two good reboots.

## 4. Replace the library

```sh
$U -f "$FP" stub apply
```

On the frame, as root, `device/stub-swap.sh`:

1. checks that the staged stub has the expected hash, and that the live library is exactly the
   original you staged (it refuses anything else);
2. writes `libeasy.so.new`, gives it owner `root:root`, mode `0644` and label
   `u:object_r:system_file:s0`, and checks its hash and that owner, mode and label match the
   original's;
3. renames it over the live file (the folder never lacks the library), and checks the hash again.

Hashes on the frame use `sha256sum` if a working one exists, otherwise `md5sum`. The computer
then reads the live file back and compares its SHA-256. Then it restarts SystemUI, checks that
it stays up for 30 s, and looks for the `No implementation found ... nativeInit()` line.

`/system` cannot go read-only again until the old SystemUI process, which still maps the old
file, has gone. The script remounts it read-only after the restart. If that still fails, the
next reboot does it.

On the PF103: SystemUI came back and stayed up, logcat showed the expected line, the hidden
dex files were no longer mapped, and the next boot made no request to the loader's server.

## 5. Remove what the loader left

Copy SystemUI's data folder to your private backups first, as evidence. Never publish it:

```sh
adb -d pull /data/data/com.android.systemui backups/uhale-loader/systemui-data
adb -d shell 'ls -la /data/data/com.android.systemui /data/data/com.android.systemui/cache /data/data/com.android.systemui/shared_prefs'
```

PF103: these were deleted, and `shared_prefs/com.android.systemui.xml` was kept. None came back
after reboots.

```sh
adb -d shell 'cd /data/data/com.android.systemui && rm -rf app_e_kw_lib app_e_kw_cache cache/kwlib app_webview cache/WebView databases/mmt.db databases/mmt.db-journal shared_prefs/kv_utils.xml shared_prefs/kwlib_times_cache_pref.xml shared_prefs/WebViewChromiumPrefs.xml'
```

AW105 (from #279): the loader files were `files/plg/`, `app_e_kw_lib/` and `cache/p_xk1` to
`p_xk4`. The reporter ran `am force-stop com.android.systemui` and then
`pm clear com.android.systemui`, which also resets SystemUI's own settings.

Then remove every app that SystemUI installed. Do not reinstall them later.

```sh
adb -d shell 'pm list packages -3 -i' | grep installer=com.android.systemui
adb -d shell pm uninstall com.mobile.applock.xk1     # one line per package listed above
```

Restart SystemUI (Android starts it again by itself), then reboot:

```sh
adb -d shell ps | grep com.android.systemui     # the second column is its process ID
adb -d shell kill PID
```

## 6. Add the outbound firewall

A rooted frame can change its own firewall, so keep router isolation as the main containment.
This is an extra layer that stays when the network around the frame changes, which is exactly
when the PF103's loader got out.

On Android 6, netd runs `/system/bin/oem-iptables-init.sh` once at startup if it exists. The
chain `oem_out` is the first rule of `OUTPUT` for IPv4 and IPv6. `device/oem-iptables-init.sh`
fills it:

| Allowed out | Rule |
| --- | --- |
| Loopback | `-o lo` |
| Private IPv4 ranges | `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16` |
| Link-local, multicast, broadcast | `169.254.0.0/16`, `224.0.0.0/4`, `255.255.255.255`; IPv6 `fe80::/10`, `ff00::/8` |
| IPv6 unique local | `fc00::/7` |
| NTP anywhere | UDP port 123 (the frame has no clock battery) |
| Everything else | `REJECT` (fails fast instead of waiting for timeouts) |

It fails open: the `REJECT` rules go in only after every allow rule did, and each call is
limited to 20 s, so the hook cannot hold up the boot. Global IPv6 addresses on your LAN are
rejected too; add them if the frame must reach them.

1. **Turn off Android's connectivity check first.** With the firewall, the check fails, and
   Android 6 then stops joining the Wi-Fi by itself:

   ```sh
   adb -d shell settings put global captive_portal_detection_enabled 0
   ```

2. **Try the rules live** (gone at the next reboot), then check them against a TCP service on
   your own LAN that answers. `192.0.2.10 8123` is only an example:

   ```sh
   $U -f "$FP" firewall live
   $U egress 192.0.2.10 8123
   ```

   `egress` needs the LAN service to answer (the positive control), then checks that ping and
   TCP to `1.1.1.1` and `8.8.8.8` fail, that the `REJECT` rule counted those packets, the rule
   counts, and the connectivity-check setting. Last line `EGRESS_OK`. Without the firewall it
   prints `EGRESS_FAIL`, which is the expected red run.
3. **Install the boot hook and reboot:**

   ```sh
   $U -f "$FP" firewall on
   adb -d reboot
   adb -d shell logcat -d -s OemIptablesHook     # expect "OEM iptable hook installed"
   $U egress 192.0.2.10 8123
   ```

   Reboot once more and check that the Wi-Fi joins by itself.

On the PF103: the hook installed at boot with 9 IPv4 and 5 IPv6 rules, `EGRESS_OK` after every
reboot, and NTP still set the clock. Its SELinux state was not recorded; `check` prints yours.

To allow one more destination until the next reboot (for example, to activate an app):

```sh
adb -d shell iptables -w -I oem_out 1 -p tcp --dport 443 -j RETURN
```

## 7. Verify

After two more reboots:

- `$U stub status` says the live library is the stub.
- `adb -d shell logcat -d | grep nativeInit` shows the `No implementation found` line once per
  SystemUI start, and SystemUI's process ID stays the same for a minute.
- None of the files from step 5 came back, and no app lists `installer=com.android.systemui`.
- `$U egress LAN_HOST LAN_PORT` prints `EGRESS_OK`.
- Your router or DNS log shows no requests to the loader's server. On the PF103, after the
  stub, the DNS log showed only NTP and reverse lookups.

No observed traffic for a while is not proof that a frame is clean. Keep it isolated.

## Undo

| Step | Undo |
| --- | --- |
| Library swap | `$U -f "$FP" stub undo` (needs the staging folder), then reboot. If the staging folder is gone, run `stage` again: it uses the copy in `backups/uhale-loader/`. Not recommended: it brings the loader back |
| Loader files, payload apps | Not undone. The private copy is evidence, not something to restore |
| Firewall | `$U -f "$FP" firewall off`, then `adb -d shell settings delete global captive_portal_detection_enabled`, reboot |
| Boot guard | `$U -f "$FP" guard disarm`, then `$U -f "$FP" guard uninstall` |
| Staging folder | `adb -d shell rm -r /data/local/uhale-cleanup`, only after you no longer need any undo above |

A factory reset clears `/data`: the loader's files, the payload apps and the connectivity-check
setting. The stub, the firewall hook and the guard are in `/system` and stay. **Set
`captive_portal_detection_enabled` to 0 again after a reset**, or the frame may not join the
Wi-Fi by itself. A firmware update from the vendor could put the original library back; run
`check` after any update.

## Other things found on the PF103

- **A no-ADB way to open a launcher.** The framework's `PhoneWindowManager` has vendor code
  that runs on every storage mount: if the mounted card or USB stick has an empty
  `zedlauncher.txt` in its root, it starts Launcher3. It needs a FAT32 volume and Launcher3
  left enabled. Tested with a real USB stick. A stick left plugged in opens Launcher3 at every
  boot.
- **Any app can switch ADB on.** The same class registers a receiver for the broadcast
  `zed.adb.root` with no permission check. It sets `sys.adb.debug=1` and turns ADB on. Key
  authentication still applied: a client without a key got an `AUTH` request.
- `/system/bin/cmd_services` is a root command socket, turned off by
  `persist.sys.cmdservice.enable=disable`. Leave it off.

## If the frame no longer boots

1. If the guard is armed, wait: it undoes the change and reboots.
2. If `adb devices` still shows the frame, run the matching undo.
3. The board has a 3.3 V serial console with a root shell; see
   [sc7731g-frame-linux](https://github.com/whybutter/sc7731g-frame-linux/blob/main/docs/bring-up.md)
   (VTimes VT10101, same `si006asb` / `sp7731g_1h10` board). Not tried on the PF103.
4. [Spreadtrum download mode](sp7731g-download-mode-recovery.md): how a PF103 that no longer
   booted was factory-reset over USB. A last resort; it erases all user data.

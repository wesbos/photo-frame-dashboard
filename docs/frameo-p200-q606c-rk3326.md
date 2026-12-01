# Frameo `P200` on firmware `Q606C` (RK3326, Android 11): root ADB, `iotv`, and two ways to brick it

Record of one unit, macOS host (Apple silicon), November 2026. Observations are kept separate from
guesses. Unique identifiers (serial, MAC, Frameo PeerID, IP addresses) are left out.

**This is not the [MQQC AST01 P200](mqqc-ast01-p200.md).** That frame is an RK3126 on Android 6
(`F606C_RK915_SciShion_Frameo_P200`). This one is an RK3326 on Android 11 with the same
`P200` model string. The name is reused across different boards, so match the fingerprint.

**Short version:** Frameo Beta Program gives USB ADB with no prompt and a shipped setuid `su`. The
hidden root agent [`iotv`](runxion-zn-dp1002-rk3126.md#hidden-root-agent-iotv) is present, started
by a differently named init service. The kernel panics at boot after an incremental `adb install`,
and a 1 A power adapter causes silent resets once the USB cable is removed. After both are
avoided it runs as a LAN-only kiosk (this repo's [kiosk](../dashboard/kiosk/README.md) tested at
`346b712`) with Wi-Fi ADB limited to the home LAN.

## Observations

### Identity

| | |
| --- | --- |
| Settings → About | Brand `Frame`, model `P200`, Android 11 (API 30), Frameo app 1.32.9, 1280×800 |
| Firmware | `Q606C_Frameo-202608241724.release-keys` |
| Fingerprint | `Q606C/Q606C/Q606C:11/RD2A.211001.002/eng.yuys.20260824.172323:user/release-keys` |
| SoC | Rockchip RK3326 (`ro.board.platform=rk3326`, `ro.hardware=rk30board`), manufacturer `ChipTrip` |
| Android | 11, security patch 2022-11-05, `user` build, `ro.secure=0`, `adb.root=1`, `ro.adb.secure=1` |
| Memory | `ro.config.low_ram=true`, 160 dpi, eMMC `mmcblk2` |
| SELinux | Permissive |
| WebView | Android System WebView 136 |
| Partitions | Dynamic (`super`); `/system` and `/vendor` are read-only mounts (`dm-0`...) |
| Updaters | `com.adups.fota`, `android.rockchip.update.service` |

### ADB and root

- Settings → About → **Beta Program**, then the **ADB access** switch. USB ADB, no prompt.
- `ro.adb.secure=1` but there is no `adb_keys` file and no RSA dialog ever appeared: the first host
  to connect gets a shell. Same behaviour as the RK3126 P200.
- `/system/xbin/su` is `-rwsr-sr-x root shell`. `su 0 <cmd>` works from `adb shell` with no prompt.
- With network ADB enabled (`persist.adb.tcp.port=5555`) **anyone who can reach 5555 gets a root
  shell**. See [the boot hook](#boot-hook-lan-only-adb-and-neutralizing-iotv).
- **TCP 5037 listens on all interfaces** and answers the adb host protocol (`FAIL… no
  devices/emulators found`). Not shown to be exploitable. Guess: a stock adb server left running.
- **The Apple USB-C Digital AV Multiport Adapter did not pass the frame through**: it never
  enumerated. A direct cable worked.

### `iotv` on this unit

The same hidden root agent as on the [Runxion RK3126](runxion-zn-dp1002-rk3126.md#hidden-root-agent-iotv)
and the [MQQC P200](mqqc-ast01-p200.md#iotv-on-this-unit), under a **different init service name**,
so searching for `run_iotv` on the Android 11 builds finds only half of it.

- `/system/bin/iotv`: 902,948 bytes, UPX-packed, SHA-256
  `540ec7223a5332bdde6070936621f5a315e30f9517e552202930a248012d8943`, MD5
  `ba42a279f6acc002328938d89d99b58c`. A different build from both earlier records.
- `/system/bin/run_iotv.sh`: SHA-256 `f2adb1e0939c351cf4c284e644b55fa21c23ca893e8ef512451d2a65718cc3a8`.
  **Identical** to the Runxion RK3126 and the MQQC P200 copy.
- **Launcher:** `/vendor/etc/init/hw/init.rk30board.rc` has a oneshot service `preinstall_czur`,
  `on property:sys.boot_completed=1`, running `/vendor/bin/preinstall_czur.sh` (SHA-256
  `f666d9f128f1a99ae163d8dbfdbb44c5ee2b1e718cc88651d8e1f94ce743c3cd`), which runs
  `iotv -MAC <wlan0 address>`. `run_iotv.sh` does the same thing. Both live in read-only
  partitions here, unlike the Android 6 builds.
- **Behaviour once on Wi-Fi (observed from the router):** the frame tried to reach
  Cloudflare-fronted hosts on TCP 80 and 443. A router rule was already dropping them, so no
  session was established. Not observed: what it sends. The cypher2001 analysis in
  [#205](https://github.com/wesbos/photo-frame-dashboard/issues/205) (public-resolver DNS,
  `nodedance.io`) describes an older build; **we did not confirm that this build does the same**.
- **DNS filtering would not be enough if #205 holds for this build**, because it reportedly uses
  hard-coded public resolvers. Blocking the frame at the router worked here.
- To hash the real file once a stub covers it, mount the system image read-only elsewhere
  (`mount -t ext4 -o ro /dev/block/dm-0 <dir>`).

### Two ways to brick it

**1. Incremental install kernel-panics at boot.** Android 11's `adb install` defaults to incremental
install (`Performing Incremental Install`). On this firmware the kernel panics about 15 s into the
next boot (`incfs_mount_fs` → `incfs_kill_sb`, `Kernel panic - not syncing: Fatal exception`) and
loops on the Frameo logo. **Always `adb install --no-incremental -r app.apk`.**

Recovery, observed to work: USB ADB comes up a few seconds before the panic. Catch it:

```sh
adb wait-for-device
adb shell 'su 0 sh -c "rm -rf /data/app/*/<package>-* /data/incremental/*; sync"'
```

The next boot is clean. Reinstall with `--no-incremental`. Other Android 11 frames in this repo
([IQUAL 10X1](iqual-10x1-rk3326.md), [VESWWE DP100](veswwe-10.1.md)) are not
reported to do this; not tested whether it depends on the firmware or the app.

**2. A 1 A power adapter.** With the USB cable plugged in the frame ran fine; the moment it was
unplugged it reset with **no log line at all** (no panic, no shutdown, reboot reason only
`reboot`). Powered from 1 A it then boot-looped, dying about 28 s into every boot when the Wi-Fi
radio powers up. The supplied adapter (5 V / 2 A or more) fixed it. A connected computer hides the
problem by helping power the board; out of the box with Wi-Fi off it ran on 1 A. Guess, not
measured: supply sag from the Wi-Fi current spike.

## Changes made (one unit, one step at a time, owner-approved)

### Backup first

Every partition except `userdata` and `cache`, via root `dd` to the host, SHA-256 compared on both
ends: about 2.9 GB, mostly `super`. Also the first 16 MB of the raw disk (Rockchip loader and GPT),
`mmcblk2boot0` and `mmcblk2boot1`, `getprop`, `by-name`, `/proc/partitions` and `pm list packages -f`.
A partial backup (no `userdata`), so it does not meet the README's complete-backup rule. Restore
untested.

```sh
adb exec-out "su 0 dd if=/dev/block/by-name/<part> bs=1048576 2>/dev/null" > <part>.img
adb shell "su 0 sh -c 'dd if=/dev/block/by-name/<part> bs=1048576 2>/dev/null | sha256sum'"
```

### Updaters

```sh
adb shell su 0 pm disable-user --user 0 com.adups.fota
adb shell su 0 pm disable-user --user 0 android.rockchip.update.service
```

The Adups process kept running after `am force-stop`; killed by PID. Both stay disabled after
reboot. Undo with `pm enable <pkg>`.

### Network

Frame joined Wi-Fi with **Privacy → Use device MAC**. Router (MikroTik): static lease, allow UDP 123
from the frame, drop everything else from it, both above fasttrack. The frame still reaches a host
on its own subnet, since that never crosses the router.

### Kiosk

This repo's kiosk at `346b712`, with a local patch that points `DEFAULT_URL` elsewhere and runs a
boot script as root on every start. Home app set with
`cmd package set-home-activity`, then `pm disable-user --user 0 net.frameo.frame`. Disabling
Frameo did **not** erase the saved Wi-Fi on this unit (it did on other frames), but back up
`WifiConfigStore.xml` first.

### Boot hook: LAN-only ADB and neutralizing `iotv`

`/system` and `/vendor` are read-only dynamic partitions and there is no `init.d`, so the script
sits in `/data/local/` (root, `0700`) and the kiosk runs it at each start. It is idempotent:

- **ADB firewall.** A chain on `wlan0`: accept 5555 from the home `/24`, drop 5555 from everything
  else (no IPv6), drop 5037, set `persist.adb.tcp.port=5555`. The router cannot do this for hosts
  on the same subnet.
- **`iotv`.** Bind-mounts a `exit 0` stub over `/system/bin/iotv`, `/system/bin/run_iotv.sh` and
  `/vendor/bin/preinstall_czur.sh`, then `setprop ctl.stop preinstall_czur` and kills any `iotv`.
  **The mounts must be made in init's namespace** (`nsenter -t 1 -m mount …`): the kiosk's `su`
  runs in the app's mount namespace, so a plain `mount` there is invisible to init.
- **Wi-Fi after a cold boot.** The first scans are often aborted (`wificond: Scan is not started`)
  and the frame sits disconnected until someone opens Wi-Fi settings. The script runs
  `cmd wifi start-scan` every 10 s until `wlan0` has an address (up to 3 min). Observed connecting
  about 37 s after reboot.
- **Remaining gap:** init starts `preinstall_czur` at `sys.boot_completed`, about 3 s before the
  kiosk can run the script, so `iotv` runs for about 3 s per boot (with no route out). Closing it
  means editing `/vendor`; not done.

Verified after a reboot **and** after pulling the power: kiosk is the HOME app, log reports
`iotv gone` with 3 stub mounts in init's namespace, no `iotv` process or connections, 5555/5037
unreachable from other LAN hosts. Not verified: stability over days.

Undo: delete the script, reboot (mounts and iptables rules do not persist), clear
`persist.adb.tcp.port`.

### Screen sleep from Home Assistant

HA's Android Debug Bridge integration (device type Android TV, port 5555) connects with no key
prompt, because of the missing authorization above.

```yaml
action: androidtv.adb_command
target: {entity_id: media_player.android_tv_<ip>}
data: {command: "input keyevent KEYCODE_SLEEP"}   # KEYCODE_WAKEUP to wake
```

`dumpsys power` showed `Display Power: state=OFF` then `ON`. This turns the backlight off.

## Status against the README phase map

| Phase | State |
| --- | --- |
| 1 Identify | Done. RK3326, Android 11, fingerprint above. |
| 2 ADB | Done: Beta Program switch, USB, no prompt. |
| 3 Loader mode | Not needed. |
| 4 Back up | Done and hash-checked, partial (no `userdata`). Restore untested. |
| 5 Root | Shipped setuid `su`. |
| 6 Make it useful | Done: kiosk as HOME, Frameo and updaters disabled, router isolation. |
| 8 Vendor updates | Updaters disabled before first going online. Never connected to the internet. |

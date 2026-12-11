# PF1508 (Allwinner A333): USB Bootloader Unlock and LineageOS GSI

Tested on **two PF1508 units** (Anna Bella 15.6", firmware
`YHK.F-null-A333-1506-D2048-C2-V10-PF1508-OS.0.20260725`, fingerprint
`Allwinner/a537_pro_arm64/a537-pro:15/AP3A.241105.008/26072516:user/release-keys`, `ro.boot.dramfreq=936`,
`ro.boot.dramsize=2048`, `ro.boot.dram_para_select=4`), from a macOS (Apple silicon) host,
2026-12-06 to 2026-12-11. Observations are separate from guesses, and guesses are marked.

This replaces the stock AiMOR/YHK Android 15 system (WebView 124, no Play Store, no navigation bar,
Allwinner `awbms` blocking service binds) with an unlocked bootloader and **LineageOS 22.2 (Android
15 QPR2)** or **LineageOS 23.2 (Android 16 QPR2)** via Project Treble GSI. The entire procedure runs
**100% over USB**—opening the frame and soldering a UART adapter are not required.

Follow the [repository's approval and privacy rules](../README.md#rules-we-learned-the-hard-way).

> **Backup-rule disclosure:** This procedure does **not** meet README rule 2 for a full-eMMC backup.
> No full-eMMC dump was taken before running `oem unlock` or flashing `vbmeta_a`, `vbmeta_system_a`,
> and `system_a`. The `frp` write is guarded by live read-before-write and readback checks and has a
> guarded undo (`revert-frp`), and `oem unlock` wipes `userdata`. Stop if your unit does not match
> every identity check below.

Scripts and assembly sources are in [`scripts/a333-pf1508/`](../scripts/a333-pf1508).

---

## 1. Identity Check (Stop at First Mismatch)

First enable USB ADB as described in [allwinner-a333-pf1508.md](allwinner-a333-pf1508.md#get-adb),
then verify your unit matches the exact hardware and firmware family tested here:

```sh
adb devices -l
export DEV=<serial>
adb -s "$DEV" shell 'for p in ro.build.fingerprint ro.build.display.id ro.build.yhk.id ro.hardware ro.board.platform ro.boot.dramfreq ro.boot.dramsize ro.boot.dram_para_select ro.boot.slot_suffix ro.boot.flash.locked; do echo "$p=$(getprop $p)"; done'
```

Expected values (all must match before proceeding):

| Property | Required Value |
| --- | --- |
| `ro.build.fingerprint` | `Allwinner/a537_pro_arm64/a537-pro:15/AP3A.241105.008/26072516:user/release-keys` |
| `ro.build.display.id` | `PF1508_20260725` |
| `ro.build.yhk.id` | `YHK.F-null-A333-1506-D2048-C2-V10-PF1508-OS.0.20260725` |
| `ro.hardware` / `ro.board.platform` | `sun65iw1p1` / `earth` |
| `ro.boot.dramfreq` / `ro.boot.dramsize` | `936` / `2048` |
| `ro.boot.dram_para_select` | `4` |
| `ro.boot.slot_suffix` | `_a` |

If `ro.boot.dramfreq`, `ro.boot.dramsize`, or `ro.boot.dram_para_select` differ, **stop**—your board
uses a different DRAM configuration than slot 4 (936 MHz LPDDR3, package #5).

---

## 2. How the Unlock Works

On this firmware, Android does not expose an OEM Unlock toggle (`ro.oem_unlock_supported` is empty;
`oem_lock` and `persistent_data_block` Binder services are absent). Stock `fastboot oem unlock`
reads **byte 511 of the last sector of the eMMC `frp` partition (`mmcblk0p19`)**:

- `frp[last_sector][511] == 0x00` → stock fastboot rejects `oem unlock` (`ability is 0`).
- `frp[last_sector][511] != 0x00` → stock fastboot erases `userdata`, writes `"unlocked"` to OP-TEE
  `secure_storage` (`fastboot_status_flag` and `device_unlock` via `smc tee`), and permanently
  unlocks the bootloader.

Although `SID_SECURE_MODE = 1` enforces Secure Boot on normal eMMC boot (`toc0` → `toc1` → `monitor`
→ `optee` → `u-boot`), stock locked fastboot (`1f3a:1010`) still accepts Allwinner's `oem efex`
command, which drops into Allwinner BROM FEL (`1f3a:efe8`), and BROM FEL executes unsigned ARM code
in SRAM.

The unlock chain uses that path without forging OP-TEE secure storage:

1. Enter BROM FEL (`1f3a:efe8`) over USB via `adb reboot bootloader` → `oem efex`.
2. Run stock PF1508 `boot0_sdcard.fex` (`V0.72900`, slot 4) `init_DRAM` in RAM via a returning ARM
   trampoline (`nodst` mode), bringing up 2048 MiB LPDDR3 @ 936 MHz while returning cleanly to FEL.
3. Stage the stock PF1508 inner U-Boot into DRAM (`0x4A000000`) with 7 RAM-only Thumb-2 patches
   (forces `SUNXI_NORMAL_MODE`, NOPs all automatic eMMC-writing init functions, jumps straight to
   USB fastboot, and hooks `getvar:partition-type:<name>` to report live
   `<start_hex>:<size_hex>:<byte511_hex>:<nonzero_hex>:<read_ret>`).
4. Verify live `frp` geometry (`798800:400:00:0:1` — LBA `0x798800`, 512 KiB, last sector all
   zeros), flash `frp-unlock.bin` (byte `0x7FFFF` = `0x01`), and verify readback
   (`798800:400:01:1:1`).
5. Reboot into the **100% unmodified stock bootloader** and run official `oem unlock` so stock
   OP-TEE updates `secure_storage` natively.

### USB IDs observed

| Mode | USB VID:PID | Notes |
| --- | --- | --- |
| Stock Android (MTP before ADB) | `1f3a:4ee1` | Also used by LineageOS 23.2 before USB debugging is enabled |
| Android (USB ADB) | `1f3a:4ee7` | Stock Android with ADB enabled, LineageOS 22.2/23.2 with ADB enabled |
| Bootloader fastboot | `1f3a:1010` | Both unmodified stock fastboot and RAM-staged fastboot |
| BROM FEL | `1f3a:efe8` | Chip ID `0x00191900`, scratchpad `0x00069000` (enumerates at 12 Mbps full-speed) |
| Userspace `fastbootd` | `18d1:4ee0` | Used for dynamic `super` / `system_a` flashing |

---

## 3. Prerequisites and Local Build (Host)

### Host software (macOS / Linux)
- `adb` and `fastboot` (Android Platform Tools; tested with `fastboot` 37.0.3 on macOS Apple silicon)
- `python3` with `pyusb` and `libusb` (`pip3 install pyusb`; on macOS `brew install libusb`)
- ARM bare-metal binutils to assemble the four `.S` helpers (`arm-none-eabi-as`, `arm-none-eabi-ld`,
  `arm-none-eabi-objcopy`; on macOS `brew install arm-none-eabi-gcc`)
- Frame connected to its **DC barrel power supply** and a **data-capable USB cable**

### Obtain stock `boot0_sdcard.fex` and `u-boot.fex` locally (not committed)

The repo does not include vendor binaries. Download the matching PF1508 vendor July-to-November A/B
OTA archive into the ignored `diagnostics/` folder, verify its SHA-256, and extract `boot0_sdcard.fex`
and `u-boot.fex` with `extract-ota-boot.py`:

```sh
mkdir -p diagnostics/pf1508/stock
curl -fSL -o diagnostics/pf1508/0725-to-1117_update.zip \
  "https://backotadown.efercro.com/backstage/ota/ZC98hFDZ47F8MavY/0725-to-1117_update.zip"
python3 scripts/a333-pf1508/extract-ota-boot.py diagnostics/pf1508/0725-to-1117_update.zip
```

`extract-ota-boot.py` refuses to extract unless every SHA-256 matches:

| File | Size | Expected SHA-256 |
| --- | --- | --- |
| `0725-to-1117_update.zip` | 85,231,148 B | `fe5c8c84b6fba33d48dca355f22d0eb759a3c58f72c1a25ed0c9d40ff29dc801` |
| Reconstructed `custom.img` | 2,723,840 B | `c00ba8ebe2f9b2fc16394007c36beec32d0e7a18a9a0226cfae521b1d7fa409c` |
| `boot0_sdcard.fex` | 98,304 B | `79c814c4c579bdf3b3d9f7b84b73b83bd554ba9c363a391b2e875508ab6ee38f` |
| `u-boot.fex` | 1,212,416 B | `7f7279e01af42ee76d9f1307b61372d0da18fdd40130eb18957d1830450d2382` |

*(Note: HTTPS download and source/target build fingerprints `26072516` → `26111713` match the
device's firmware family; the OTA archive's X.509 signature was not independently verified.)*

### Build the assembly helpers and deterministic images locally

```sh
bash scripts/a333-pf1508/build-helpers.sh
python3 scripts/a333-pf1508/test_pf1508_unlock.py -v
```

This writes all outputs into the ignored `diagnostics/pf1508/build/` folder and prints each SHA-256:

| Output | Size | Reference SHA-256 |
| --- | --- | --- |
| `boot0-v729-trampoline.bin` | 500 B | `9edfdd8df1af67e9b8fcfe00f76a918dd2ad52a890d366c4adb2a9d7464a8268` |
| `boot0-log-hook.bin` | 32 B | `4eb763fb392644eef5b792800b3e9268d392651a5b49d0c9533314c1d0144bb1` |
| `fel-jump-uboot.bin` | 44 B | `0bb4e362d082f97bd53bca4bb7797ad6bb16faa3533894d508858a2e8faac79f` |
| `frp-probe-hook.bin` | 100 B | `e198dba01a52d174d20c44ea1221e66c333448d8f393f99c26ed5902123406ad` |
| `frp-unlock.bin` | 524,288 B | `40f5b680536bd76753b2d919793e6366955fb4380efebfa541ded2d229a4f50f` |
| `frp-zero.bin` | 524,288 B | `07854d2fef297a06ba81685e660c332de36d5d18d546927d30daad6d7fda1541` |
| `vbmeta-disabled.img` | 4,096 B | `3e679bb0b8b2e6fb5d94d8316846b7459eead2209cee8f038cbbdda8c6483750` |

---

## 4. Bootloader Unlock Procedure (Steps 1–4 Are RAM-Only)

### Step 1 — Enter BROM FEL (`1f3a:efe8`) over USB
```sh
adb -s "$DEV" reboot bootloader
sleep 6
python3 scripts/a333-pf1508/fb.py raw "oem efex"
sleep 2
python3 scripts/a333-pf1508/pyfel.py version
```

Expected: `oem efex` prints `OKAY ''`, and `pyfel.py version` reports `id: 0x00191900`,
`scratchpad: 0x00069000`. *(If `fb.py` prints `NO-DEVICE`, wait another 2–3 seconds or disconnect and
reconnect USB-C while keeping DC power plugged in.)*

### Step 2 — Initialize 2 GiB LPDDR3 in FEL (RAM-only)
```sh
python3 scripts/a333-pf1508/run-boot0-v729-dram.py nodst
```

Expected output includes:
- `FEL ALIVE post-exec: id=0x191900 scratchpad=0x69000`
- `DRAM RW checks: {'0x40000000': True, '0x4a000000': True, '0x4b000000': True}`
- `DRAM_SIZE_MB=2048` and captured `V0.72900` log ending in `DRAM simple test OK.`

Zero eMMC writes have occurred.

### Step 3 — Stage and boot read-only stock U-Boot into fastboot (RAM-only)
```sh
python3 scripts/a333-pf1508/stage-stock-fastboot.py stage
python3 scripts/a333-pf1508/stage-stock-fastboot.py exec
```

Expected:
- `stage` verifies all 8 patch sites, uploads `1,064,960` B to `0x4A000000`, prints
  `DRAM readback SHA-256 MATCH`, and stages the jump stub at `0x69000`.
- `exec` boots USB fastboot (`1f3a:1010`) with zero eMMC writes and prints:
  - `getvar:version -> OKAY: 0.5`
  - `getvar:partition-type:frp -> OKAY: 798800:400:00:0:1`

Confirm `getvar:partition-type:frp` returns `798800:400:00:0:1` (start LBA `0x798800`, size `0x400`
sectors = 512 KiB, byte 511 = `0x00`, zero nonzero bytes in last sector, read ok = `1`). If it
differs, stop.

### Step 4 — Flash `frp-unlock.bin` and verify readback (first eMMC write)
```sh
python3 scripts/a333-pf1508/flash-frp.py flash-frp
```

Expected:
- `Before write: getvar:partition-type:frp -> OKAY: 798800:400:00:0:1`
- `flash:frp -> OKAY`
- `After write:  getvar:partition-type:frp -> OKAY: 798800:400:01:1:1`

### Step 5 — Reboot into unmodified stock bootloader and run `oem unlock`

> **Warning:** `oem unlock` performs a **factory reset (wipes `userdata`)**.

```sh
python3 scripts/a333-pf1508/flash-frp.py reboot-and-unlock
```

Expected:
- `Stock fastboot check getvar:version -> FAIL: :secure mode,fastboot limited used`
- `oem unlock -> OKAY: Unlock device successfully!`
- `Post-unlock check getvar:version -> OKAY: 0.5`

Verify persistence across a second reboot of the unmodified stock bootloader:

```sh
python3 scripts/a333-pf1508/fb.py raw "reboot-bootloader"
sleep 7
python3 scripts/a333-pf1508/fb.py raw "getvar:version"              # expect: OKAY '0.5'
python3 scripts/a333-pf1508/fb.py raw "getvar:partition-type:frp"   # expect: OKAY 'U-Boot'
```

### Recovery and Undo
- **Hang in FEL:** Unplug both DC power and USB-C for ~10 seconds, reconnect DC + USB-C, let
  Android boot, and restart from Step 1. Steps 1–3 make zero eMMC writes.
- **Undo `frp` write (before or after unlock):** Repeat Steps 1–3 to enter RAM-staged fastboot, then
  run `python3 scripts/a333-pf1508/flash-frp.py revert-frp` (verifies `798800:400:01:1:1` before
  writing 512 KiB of zeros and `798800:400:00:0:1` afterwards).
- **Re-lock the bootloader:** Only on unmodified stock signed OS partitions, run
  `python3 scripts/a333-pf1508/fb.py raw "oem lock"` in stock fastboot. Do **not** re-lock while a
  custom GSI or disabled `vbmeta` is flashed.

---

## 5. Install LineageOS GSI (22.2 Android 15 or 23.2 Android 16)

Both **LineageOS 22.2** (tested on two units) and **LineageOS 23.2** (tested on one unit) from
[`MisterZtr/LineageOS_gsi`](https://github.com/MisterZtr/LineageOS_gsi/releases) booted cleanly on
the stock Linux `6.6.102` kernel and Android 15 vendor (`ro.vendor.api_level=202404`, `super` size
`0xE0000000` / 3.50 GiB, EROFS `/system`).

### Choosing between LineageOS 22.2 and 23.2

| Aspect | LineageOS 22.2 (Android 15 QPR2) | LineageOS 23.2 (Android 16 QPR2) |
| --- | --- | --- |
| **Tested on** | Two PF1508 units | One PF1508 unit |
| **Security patch / WebView** | `2025-12-01` / Chromium 142 (`142.0.7444.138`) | `2026-05-01` / Chromium 148 (`148.0.7778.120`) |
| **First-boot USB ADB** | Enabled automatically (`1f3a:4ee7`, `ro.debuggable=1`) | **OFF by default** (`1f3a:4ee1` MTP-only, `ro.debuggable=0`). Enable manually in Developer options after Setup Wizard. |
| **`adb root` / persistent TCP 5555 ADB** | Works (`Developer options → Rooted debugging` → `adb root` → `setprop persist.adb.tcp.port 5555`) | **Broken / unsupported** (`No inbuilt root` + `ro.debuggable=0`). Running `adb root` wedges `adbd` and the USB gadget until the frame is rebooted. Use Android's built-in **Wireless debugging** instead. |

### Pinned GSI downloads (SourceForge, official MisterZtr mirror)

Use default `curl` User-Agent (SourceForge returned HTTP 403 for a browser User-Agent) and extract
`.7z` on macOS with `bsdtar -xvf` (or `7z x` on Linux):

- **LineageOS 22.2 (`v2026.01.05-lineage22.2`):**
  - URL: `https://sourceforge.net/projects/misterztr-gsi/files/LineageOS/Android%2015/LineageOS-22.2-20260105-GAPPS-EROFS-GSI.7z/download`
  - `.7z` SHA-256: `3cc8d510126b11c9e86577851fa36a3e1aa06c6c25c3df6c4aa3825fcc87c7e7`
  - Extracted `.img` (`2,147,291,136` B) SHA-256: `d8926b9d4fd1daf0e0dec5882f11edc8dad75c360f9eafd652dbf857ea696c5a`
- **LineageOS 23.2 (`v2026.05.24-lineage23.2`):**
  - URL: `https://sourceforge.net/projects/misterztr-gsi/files/LineageOS/Android%2016/LineageOS-23.2-20260524-GAPPS-EROFS-GSI.7z/download`
  - `.7z` SHA-256: `a6aa08e589b6e0022c5c63aa8f449af5261d3b8310e5016ad7845ac4a81ae7a4`
  - Extracted `.img` (`2,255,372,288` B) SHA-256: `26cde4242d9b92fb917b8235c4908e88c5fa6b60db1c56e0c53561db61d333bd`

Verify both the downloaded `.7z` hash and extracted `.img` hash (plus EROFS magic `0xe0f5e1e2` at
offset 1024) before flashing.

### Flash in userspace `fastbootd`

From unlocked stock bootloader fastboot (`1f3a:1010`), reboot straight into userspace `fastbootd`
(`18d1:4ee0`)—no need to boot stock Android first:

```sh
python3 scripts/a333-pf1508/fb.py raw "reboot-fastboot"
# Wait ~15s for fastbootd (18d1:4ee0) to enumerate
fastboot devices -l
```

*(If already booted into Android with ADB, use `adb -s "$DEV" reboot fastboot` instead.)*

Verify `fastbootd` state before any write:

```sh
fastboot -s "$DEV" getvar is-userspace   # expect: yes
fastboot -s "$DEV" getvar unlocked       # expect: yes
fastboot -s "$DEV" getvar current-slot   # expect: a
```

Flash `vbmeta_a`, `vbmeta_system_a`, and `system_a` (replace `<GSI.img>` with your verified 22.2 or
23.2 `.img` path), then wipe `userdata` and `metadata` and reboot:

```sh
fastboot -s "$DEV" --disable-verity --disable-verification flash vbmeta_a diagnostics/pf1508/build/vbmeta-disabled.img
fastboot -s "$DEV" --disable-verity --disable-verification flash vbmeta_system_a diagnostics/pf1508/build/vbmeta-disabled.img
fastboot -s "$DEV" flash system_a diagnostics/pf1508/<GSI.img>
fastboot -s "$DEV" erase userdata
fastboot -s "$DEV" erase metadata
fastboot -s "$DEV" reboot
```

Observed flash time for `system_a` (`8/8` sparse chunks): ~80 s on Unit 1, ~220–230 s on Unit 2.
First boot reached `sys.boot_completed=1` in ~85–90 s. Subsequent boots took ~28 s.

### Verified working on both LineageOS 22.2 and 23.2
- Display: `1920×1080 @ 60 Hz` (physical 180° panel mount handled transparently by Android)
- Capacitive multi-touch: `gslX680` (`TOUCH | TOUCH_MT`)
- Sensors: `lis7a20` accelerometer (`1–100 Hz`) and `LTR-C216R-14` ambient light sensor
- Wi-Fi (2.4 GHz and 5 GHz), Google Play Services (`com.google.android.gms`), and USB-C host mode
  (verified with USB-C audio on stock Android; kernel includes `snd-usb-audio`, `usbhid`,
  `usb-storage`)

---

## 6. Post-Install Setup (Manual Steps, OS Tuning, and Kiosk)

### 6.1 Required manual on-device steps
1. Complete the **Setup Wizard** (language, Wi-Fi, optional Google sign-in; skip PIN/password).
2. Disable the swipe lock screen: **Settings → Security & privacy → Device unlock → Screen lock →
   None**. *(On both Android 15 and 16, `adb shell locksettings set-disabled true` did not clear
   the interactive swipe lock—set it in Settings and verify `locksettings get-disabled` returns
   `true`.)*
3. Enable **Developer options** (**Settings → About tablet → tap Build number 7 times**) and turn
   on **USB debugging** (check **Always allow from this computer**).
   - On **LineageOS 22.2 only**, also turn on **Rooted debugging** if you want persistent TCP 5555
     ADB.
   - On **LineageOS 23.2**, do **not** run `adb root`; enable **Wireless debugging** if you want
     Wi-Fi ADB.

### 6.2 Photo-frame OS tuning (ADB)
Each change is reversible:

```sh
adb -s "$DEV" shell '
wm density 200                                              # undo: wm density reset
cmd uimode night yes                                        # undo: cmd uimode night no
settings put global window_animation_scale 0.5              # undo: 1.0
settings put global transition_animation_scale 0.5          # undo: 1.0
settings put global animator_duration_scale 0.5             # undo: 1.0
settings put system accelerometer_rotation 1                # undo: 0
settings put system screen_off_timeout 2147483647           # undo: 60000
settings put secure screensaver_enabled 0                   # undo: 1
settings put global stay_on_while_plugged_in 7              # undo: 0
settings put global adb_allowed_connection_time 0           # undo: settings delete global adb_allowed_connection_time
settings put system sound_effects_enabled 0                 # undo: 1
settings put system haptic_feedback_enabled 0               # undo: 1
settings put global bluetooth_on 0                          # undo: 1
cmd sensor_privacy enable 0 microphone                      # undo: cmd sensor_privacy disable 0 microphone
cmd sensor_privacy enable 0 camera                          # undo: cmd sensor_privacy disable 0 camera
settings put secure icon_blacklist battery,mobile           # undo: settings delete secure icon_blacklist
content insert --uri content://lineagesettings/system --bind name:s:status_bar_battery_style --bind value:s:2
content insert --uri content://lineagesettings/system --bind name:s:navigation_bar_hint --bind value:s:0
cmd statusbar set-tiles internet,bt,dnd,alarm,rotation,cast,controls
'
```

Notes:
- On Android 15/16, `cmd statusbar set-tiles ...` must be used for Quick Settings tiles; writing
  `settings put secure sysui_qs_tiles` directly was immediately overwritten by SystemUI.
- If you want hardware ambient-light auto-brightness handled by Android, set
  `settings put system screen_brightness_mode 1`; for fixed/manual or app-controlled brightness,
  use `0` and `settings put system screen_brightness 128`.

### 6.3 Optional debloat for 2 GB RAM
On this 2 GB RAM (`1,799 MB` usable + `1,349 MB` zRAM) board, disabling unused phone, camera,
print, and Google background packages reduced zRAM swap from `639 MB` to `431 MB` on LineageOS 23.2
with no observed errors in Settings, Play Store, or WebView:

```sh
adb -s "$DEV" shell '
for pkg in \
  org.lineageos.aperture org.lineageos.recorder org.lineageos.etar org.lineageos.glimpse org.lineageos.twelve \
  com.android.calculator2 com.android.dialer com.android.messaging com.android.stk com.android.simappdialog \
  com.android.carrierdefaultapp com.android.cellbroadcastreceiver com.android.cellbroadcastreceiver.module \
  com.android.cellbroadcastservice com.android.printservice.recommendation com.android.printspooler \
  com.android.wallpaper.livepicker com.android.contacts com.android.gallery3d com.android.emergency \
  com.android.mms.service com.android.smspush com.android.telephony.qns \
  com.google.android.googlequicksearchbox com.google.android.apps.wellbeing com.google.android.tts \
  com.google.android.feedback com.google.android.syncadapters.calendar com.google.android.syncadapters.contacts \
  org.calyxos.backup.contacts
do
  pm disable-user --user 0 "$pkg"
done
# undo: adb -s "$DEV" shell pm enable <package>
'
```

Leave `com.android.providers.contacts`, `com.android.providers.calendar`, and
`com.android.photopicker` enabled.

### 6.4 Installing the repository's kiosk app (`dashboard/kiosk`)
On LineageOS, Allwinner's `awbms` background killer and AiMOR are gone and full Android gesture/bar
navigation is built in, so `dashboard/kiosk` does **not** need `NavigationService` or
`WRITE_SECURE_SETTINGS`. Build and install normally per
[dashboard/kiosk/README.md](../dashboard/kiosk/README.md):

```sh
bash dashboard/kiosk/build.sh
adb -s "$DEV" install -r dashboard/kiosk/build/kiosk.apk
adb -s "$DEV" shell dumpsys deviceidle whitelist +com.wesbos.homehq
# Point at your dashboard URL, then opt in to Home:
adb -s "$DEV" shell am start -n com.wesbos.homehq/.MainActivity --es url 'https://example.com/' --ez home true
adb -s "$DEV" shell cmd package set-home-activity com.wesbos.homehq/.Home
# Wait ~30s before rebooting. Undo:
# adb -s "$DEV" shell cmd package set-home-activity com.android.launcher3/.uioverrides.QuickstepLauncher
# adb -s "$DEV" shell dumpsys deviceidle whitelist -com.wesbos.homehq
```

Per README rule 9, test the two-finger hold → **Android settings** and **Open launcher** by hand on
the panel before finishing.

### 6.5 Optional persistent Wi-Fi ADB (LineageOS 22.2 only)
With **Rooted debugging** enabled on LineageOS 22.2:

```sh
adb -s "$DEV" root
sleep 2
adb -s "$DEV" wait-for-device
adb -s "$DEV" shell 'setprop persist.adb.tcp.port 5555 && setprop service.adb.tcp.port 5555'
# undo: adb -s "$DEV" root && adb -s "$DEV" shell 'setprop persist.adb.tcp.port "" && setprop service.adb.tcp.port ""'
```

`ro.adb.secure=1` remains enforced (only hosts with an accepted RSA key can connect), but any device
on the LAN can reach TCP port 5555; keep the frame on a trusted local network and turn off **Rooted
debugging** in Developer options once setup is complete so network ADB runs as `shell`, not `root`.

### 6.6 Boot splash (`bootloader_a`) note
The boot splash lives in `/dev/block/by-name/bootloader_a` (`/dev/block/mmcblk0p1`, 32 MiB FAT16),
containing 180°-rotated `1920×1080` 24-bit BMPs (`bootlogo.bmp`, `bootlogo-go.bmp`,
`orange_warning.bmp`). On Unit 1, replacing those three BMPs inside a backed-up copy of
`bootloader_a` and flashing it in unlocked fastboot (`fastboot flash bootloader_a ...`) replaced the
vendor logo and orange warning screen, and survived subsequent GSI upgrades untouched. No vendor
`bootloader_a` image is included here.

---

## 7. Technical Notes and Failed Approaches (To Save Time)

Documented from the Unit 1 investigation (2026-12-05 to 2026-12-06):

- **Upstream SyterKit (`sun65iw1` commit `61ac087b`) had four blockers on this board:**
  1. `arch/arm/efex.S` `.Lclear_bss` branched back to reload `_sbss`, causing a pre-main infinite
     loop whenever BSS was nonempty.
  2. `arch/arm/Makefile` omitted `-mno-unaligned-access` for `CONFIG_CPU_ARMV8`, causing Alignment
     Fault Data Aborts on `.rodata` copies with MMU disabled in BROM FEL.
  3. SyterKit's `set_ddr_voltage` targeted the secondary PMU (`AXP1530/AXP323` `dcdc3`, reg `0x15`,
     GPU rail) instead of stock's `AXP2202` `dcdc3` (reg `0x85`).
  4. SyterKit's older `V0.67` `libdram.a` failed `read_calibration error time = 5` even with the
     exact slot-4 table and 1200 mV DDR rail because PF1508 slot-4 (`tpr13 = 0x00506050`) selects
     LPDDR3 package #5, which relies on 7 package-5 calibration/remapping paths present only in
     stock `V0.72900`.
- **Undocumented A333 BROM FEL constraints observed:**
  - Single USB `0x101` writes > 64 KiB hung bulk-OUT (16 KiB chunks worked reliably).
  - USB `0x101` writes below `0x4c000` hung bulk-OUT, and `0x66000..0x68fff` read back zeros; the
    proven FEL-writable SRAM window is `0x4c000..0x65fff` (104 KiB) plus scratchpad `0x69000`.
  - BROM FEL runs with IRQ+FIQ enabled (`CPSR = 0x60000113`) and `sp_irq` at `0x45c00` descending,
    8 bytes above `boot0`'s `__aeabi_uidiv` (`0x45be8`). Masking IRQs (`cpsid if`) and backing up
    `0x45800..0x46000` to `0x65000` fixed in-flight corruption.
  - Stock `boot0`'s `dst_test` (`tpr14` bit 31 = `0x810712f5`) executed `CPACR` + `vmsr fpexc`
    without an `ISB`; enabling CP10/CP11 + `ISB` in the trampoline and clearing `tpr14` bit 31
    (`nodst`) brought up 2048 MiB cleanly and returned to FEL.
- **LineageOS 23.2 `adb root` hang:** On Unit 2 (`23.2-20260524-GAPPS-EROFS-GSI`), running
  `adb root` printed `restarting adbd as root` and left `adbd` offline and the USB gadget
  unresponsive until a full reboot.

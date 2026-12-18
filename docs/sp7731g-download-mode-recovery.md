# SP7731G frames: factory reset through Spreadtrum download mode (a record)

**This is a record of one recovery, not a procedure. It erases all user data. Loading the
wrong loader (FDL) can mis-set the hardware; the flashing tool's own README warns about this.**
No FDLs, firmware, PAC files or vendor tools are hosted or linked here. Try everything else
first: the [boot guard](uhale-systemui-loader-cleanup.md#3-optional-install-the-boot-guard), ADB,
and the serial console described in
[sc7731g-frame-linux](https://github.com/whybutter/sc7731g-frame-linux/blob/main/docs/bring-up.md).

Unit: the Uhale PF103 from the [loader cleanup guide](uhale-systemui-loader-cleanup.md#the-tested-unit)
(`si006asb` / `sp7731g_1h10`, Android 6.0), Windows host, 2026-11-25.

## What went wrong

`pm disable-user com.zeasn.frame` disabled the Uhale app, the only Home app on this firmware.
Android 6 has no fallback Home, so the frame stopped at boot. USB MTP still answered, so the
framework was running, but ADB stayed `offline`. The frame has no volume keys, so the recovery
menu could not be used either.

**Never disable the stock Home app until another Home app is the default and stays the
default across a reboot.** See [the launcher notes](android-launcher.md).

## 1. Enter download mode

Unplug everything. Hold the Reset pin, then plug USB into the computer. The boot ROM shows up
as USB `1782:4d00` ("Gadget Serial"). Without a host tool it times out and the frame boots
normally: about 3 s on a cold plug, about 18 s with Reset held while plugging in. Once a host
tool has finished its handshake, the frame stays in download mode.

Use a known data cable in a USB port on the computer itself. On this PC, ports behind an
internal hub gave stalls and "Device Descriptor Request Failed".

## 2. The host tool

[`spd_dump` from ilyakurdyukov/spreadtrum_flash](https://github.com/ilyakurdyukov/spreadtrum_flash),
a generic open-source Spreadtrum tool (libusb). On Windows it needs a WinUSB driver for
`1782:4d00` (installed with Zadig). Its destructive commands ask for a typed `yes`.

The boot ROM answered the handshake (`SPRD3`; no secure boot). On Windows the tool also
needed local changes to retry after USB stalls and to reopen the device after FDL1. Those
changes are not published here.

## 3. FDL1 and FDL2 must match the board

The tool first uploads FDL1, which sets up the clocks and the RAM, and then FDL2, which talks to
the eMMC. Both come from a firmware package (PAC) for the same board. No public stock PAC for
the PF103 was found.

| Attempt | Result |
| --- | --- |
| FDLs from a PAC for a different SC77xx board | FDL1 uploaded and started, then the frame dropped off USB. About 23 s later it came back as the boot ROM: FDL1 had crashed and the watchdog reset it. Reproduced twice |
| FDLs from a PAC for the iCherry C229 phone (product `SP7731GEA_HDR`, the same `sp7731g_1h10` board, Android 6.0) | Worked. FDL1 (loaded at `0x50000000`, 20,864 bytes) re-enumerated at high speed and answered `Spreadtrum Boot Block version 1.1`. FDL2 (at `0x9f000000`) loaded |

Why the first one failed (a guess from public loader sources, not proven): FDL1's RAM setup and
USB re-enumeration are board-specific. With the wrong RAM table it hangs, the frame never
re-enumerates, and the watchdog resets it.

The working PAC came from an unofficial file-sharing mirror; its hashes were not recorded. Other
unofficial PACs for this board were password-locked and bundled with remote-access tools and
key generators; they were deleted. Ask the frame's vendor for the official package.

Quirks of the working FDL2 on this frame:

- It reported `FDL2: incompatible partition` on start. That is a fixed reply, not an error.
- `partition_list` is not supported (it returns `0xffffffff`). Do not chain commands after it.
- It stopped answering about 1 s after it started. Only one small job fit in a session, so a
  full partition backup through it was not possible.
- A crashed FDL1 left the screen black until a full power cut. After that the frame booted as
  before.

## 4. Ask stock recovery to wipe /data

With no volume keys, the way into a factory reset was the bootloader control block (BCB) in
the `misc` partition. When `misc` says `boot-recovery`, the bootloader starts the `recovery`
partition, and stock recovery runs the command it finds there. The layout is AOSP's
[`struct bootloader_message`](https://android.googlesource.com/platform/bootable/recovery/+/refs/tags/android-6.0.1_r81/bootloader.h)
for Android 6: `command[32]`, `status[32]`, `recovery[768]`, `stage[32]`, `reserved[224]`.

1. Read `misc` first and keep the copy (`read_part misc 0 1M`). On this frame it was all zeros:
   nothing pending.
2. Check that the `recovery` partition starts with the Android boot-image magic `ANDROID!`.
3. Write a 4 KiB block to the start of `misc`: `boot-recovery` in `command` (offset 0) and
   `recovery\n--wipe_data\n` in `recovery` (offset 64), zeros everywhere else.
4. Read it back and compare it byte for byte with the file you wrote.
5. Reset the frame. Stock recovery wiped `/data` and the frame booted to the Uhale app, as from
   the factory. It then booted normally, so recovery had cleared the BCB, as AOSP recovery does
   when it finishes.

## After the reset

- USB data was off again (the factory default), and the Wi-Fi was forgotten.
- Developer options said "not available for this user" until `device_provisioned` was set again.
- ADB came back with the [SI006 route](si006-uhale.md#what-worked): a terminal app with the
  shipped `su`, the host's public key added to `/system/etc/security/adb_keys`, then USB set to
  `mtp,adb`.
- Everything in `/system` stayed as it was. Changes in `/data` were gone.

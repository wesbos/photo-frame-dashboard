#!/usr/bin/env python3
"""Factory-reset a Wanmine AW101 (Spreadtrum SC7731G, Android 6) that no longer boots, over USB.

DESTRUCTIVE: this wipes userdata (apps, settings, Wi-Fi). /system is not touched.

How it works (see docs/wanmine-aw101.md, "Recovery without firmware"):
  1. At power-on, u-boot's boot_diag stage shows up as USB 1782:4d00 for a moment. Sending
     7e 00000000 0800 fe 81 7e there selects calibration mode.
  2. About 9 s later the calibration kernel re-enumerates as 1782:4d00 with 64-byte endpoints, and
     the engpc daemon answers AT commands in diag frames:
       7e | 00000000 | LE16 length (8 + len(cmd)) | 68 00 | "AT+...\r\n" | 7e
  3. AT+ETSRESET writes --wipe_data for recovery and reboots; recovery wipes /data and the frame
     boots to its first-run state.

Needs pyusb and a WinUSB/libusb driver for 1782:4d00 (Zadig on Windows). Set LIBUSB_DLL to the
libusb-1.0 library if pyusb can't find one.

Usage: run with --yes, then power the frame off, plug it into the computer, and power it on.
"""
import os
import sys
import time

import usb.core
import usb.util

if "--yes" not in sys.argv:
    sys.exit("This wipes the frame's userdata. Run again with --yes to continue.")

backend = None
if os.environ.get("LIBUSB_DLL"):
    import usb.backend.libusb1 as libusb1
    backend = libusb1.get_backend(find_library=lambda _: os.environ["LIBUSB_DLL"])


def find():
    return usb.core.find(idVendor=0x1782, idProduct=0x4D00, backend=backend)


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def open_dev(d):
    try:
        d.set_configuration()
    except usb.core.USBError:
        pass
    intf = d.get_active_configuration()[(0, 0)]
    ep_out = [e.bEndpointAddress for e in intf if not e.bEndpointAddress & 0x80][0]
    ep_in = [e.bEndpointAddress for e in intf if e.bEndpointAddress & 0x80][0]
    usb.util.claim_interface(d, 0)
    for value in (0x601, 1):  # CDC set-control-line-state; harmless where unsupported
        try:
            d.ctrl_transfer(0x21, 34, value, 0, None, 500)
        except usb.core.USBError:
            pass
    return ep_out, ep_in


start = time.time()
while find() is not None and time.time() - start < 600:
    time.sleep(0.2)
log("Waiting for the frame to be powered on with USB connected...")
d = None
while d is None and time.time() - start < 900:
    d = find()
    time.sleep(0.02)
if d is None:
    sys.exit("No device seen.")

ep_out, ep_in = open_dev(d)
d.write(ep_out, bytes.fromhex("7e000000000800fe817e"), 600)  # boot_diag: mode 1 (calibration)
try:
    log("boot_diag reply", bytes(d.read(ep_in, 1024, 800)).hex())
except usb.core.USBError as e:
    log("boot_diag read:", e)
usb.util.dispose_resources(d)

t = time.time()
while find() is not None and time.time() - t < 5:
    time.sleep(0.02)
d = None
while d is None and time.time() - t < 40:
    d = find()
    time.sleep(0.05)
if d is None:
    sys.exit("The calibration-mode device never appeared.")
ep_out, ep_in = open_dev(d)
log(f"Calibration device after {time.time() - t:.1f} s, endpoints {ep_out:#x}/{ep_in:#x}")

cmd = b"AT+ETSRESET\r\n"
frame = bytes.fromhex("7e00000000") + (8 + len(cmd)).to_bytes(2, "little") + b"\x68\x00" + cmd + b"\x7e"
sent = False
while time.time() - t < 120:  # engpc starts accepting data roughly 10-11 s after the boot_diag packet
    try:
        d.write(ep_out, frame, 800)
        sent = True
        log(f"AT+ETSRESET sent after {time.time() - t:.1f} s")
        break
    except usb.core.USBTimeoutError:
        time.sleep(1.5)
if not sent:
    sys.exit("The calibration port never accepted data.")

r = time.time()
while time.time() - r < 15:
    try:
        log("reply", bytes(d.read(ep_in, 1024, 1500)))
    except usb.core.USBTimeoutError:
        pass
    except usb.core.USBError as e:
        log("Device went away (expected: it reboots to recovery):", e)
        break
usb.util.dispose_resources(d)
log("Done. The frame wipes userdata in recovery and boots to first-run setup in a few minutes.")

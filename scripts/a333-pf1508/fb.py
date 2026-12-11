#!/usr/bin/env python3
"""Minimal fastboot-over-USB client (pyusb) for the Allwinner VID gadget (1f3a:1010).

Usage:
  fb.py devices
  fb.py getvar VAR
  fb.py raw "CMD"
"""
import sys
import usb.core
import usb.util

VID, PID = 0x1F3A, 0x1010
TIMEOUT_MS = 5000


def open_dev():
    dev = usb.core.find(idVendor=VID, idProduct=PID)
    if dev is None:
        return None
    try:
        dev.set_configuration()
    except Exception:
        pass  # already configured
    cfg = dev.get_active_configuration()
    itf = usb.util.find_descriptor(
        cfg, custom_match=lambda i: i.bInterfaceClass == 0xFF and i.bInterfaceSubClass == 0x42
    )
    if itf is None:
        raise RuntimeError("fastboot interface not found")
    try:
        if dev.is_kernel_driver_active(itf.bInterfaceNumber):
            dev.detach_kernel_driver(itf.bInterfaceNumber)
    except usb.core.USBError:
        pass  # normal on macOS
    usb.util.claim_interface(dev, itf.bInterfaceNumber)
    ep_out = next(
        e for e in itf
        if usb.util.endpoint_direction(e.bEndpointAddress) == usb.util.ENDPOINT_OUT
    )
    ep_in = next(
        e for e in itf
        if usb.util.endpoint_direction(e.bEndpointAddress) == usb.util.ENDPOINT_IN
    )
    return dev, itf, ep_out, ep_in


def read_response(ep_in, timeout_ms=TIMEOUT_MS):
    """Returns (status_header, payload_text_or_data)."""
    hdr = ep_in.read(64, timeout_ms)
    status = bytes(hdr[:4]).decode("ascii", "replace")
    data = bytes(hdr[4:])
    if status == "DATA":
        total = int(data.decode("ascii", "replace").strip(), 16)
        blob = bytearray()
        while len(blob) < total:
            blob += bytes(ep_in.read(min(total - len(blob), 512 * 64), timeout_ms))
        return status, bytes(blob)
    while True:
        try:  # drain trailing INFO packets
            more = ep_in.read(64, 100)
            data += bytes(more)
        except usb.core.USBError:
            break
    return status, data.decode("utf-8", "replace").rstrip("\x00\n\r")


def cmd(dev_eps, text, timeout_ms=TIMEOUT_MS):
    dev, itf, ep_out, ep_in = dev_eps
    payload = text.encode()
    for off in range(0, len(payload), 512):
        ep_out.write(payload[off:off + 512], timeout_ms)
    return read_response(ep_in, timeout_ms=timeout_ms)


def main():
    if len(sys.argv) < 2:
        print("Usage: fb.py <devices | getvar VAR | raw CMD>", file=sys.stderr)
        return 2
    dev_eps = open_dev()
    if dev_eps is None:
        print("NO-DEVICE")
        return 1
    action = sys.argv[1]
    if action == "devices":
        sn = usb.util.get_string(dev_eps[0], dev_eps[0].iSerialNumber or 0)
        print("present, serial:", sn)
        return 0
    if action == "getvar":
        st, data = cmd(dev_eps, f"getvar:{sys.argv[2]}")
        print(f"{st} {data}")
        return 0 if st == "OKAY" else 1
    if action == "raw":
        st, data = cmd(dev_eps, sys.argv[2])
        print(f"{st} {data[:400]!r}")
        return 0 if st == "OKAY" else 1
    print("unknown action", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())

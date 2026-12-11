#!/usr/bin/env python3
"""FEL-over-USB client (pyusb) for Allwinner BROM — protocol port of xfel fel.c.

Device: VID 0x1F3A PID 0xEFE8 (BROM FEL), vendor-class, bulk EP OUT/IN.

Usage:
  pyfel.py version
  pyfel.py r32 ADDR [ADDR ...]
  pyfel.py w32 ADDR VAL          (MMIO write - deliberate use only)
  pyfel.py exec ADDR
  pyfel.py read ADDR LEN [OUTFILE]
  pyfel.py write ADDR INFILE
"""
import struct
import sys
import usb.core
import usb.util

VID, PID = 0x1F3A, 0xEFE8
TIMEOUT_MS = 10000

# A537/A333 32-bit MMIO helpers (from xfel chips/a537_a333.c)
READ32_PAYLOAD = bytes([
    0x00, 0x00, 0xa0, 0xe3, 0x17, 0x0f, 0x08, 0xee,
    0x15, 0x0f, 0x07, 0xee, 0xd5, 0x0f, 0x07, 0xee,
    0x9a, 0x0f, 0x07, 0xee, 0x95, 0x0f, 0x07, 0xee,
    0xff, 0xff, 0xff, 0xea,
    0x0c, 0x00, 0x9f, 0xe5, 0x0c, 0x10, 0x8f, 0xe2,
    0x00, 0x20, 0x90, 0xe5, 0x00, 0x20, 0x81, 0xe5,
    0x1e, 0xff, 0x2f, 0xe1,
])  # 48 bytes; params at +48: u32 addr; result at +52

WRITE32_PAYLOAD = bytes([
    0x00, 0x00, 0xa0, 0xe3, 0x17, 0x0f, 0x08, 0xee,
    0x15, 0x0f, 0x07, 0xee, 0xd5, 0x0f, 0x07, 0xee,
    0x9a, 0x0f, 0x07, 0xee, 0x95, 0x0f, 0x07, 0xee,
    0xff, 0xff, 0xff, 0xea,
    0x08, 0x00, 0x9f, 0xe5, 0x08, 0x10, 0x9f, 0xe5,
    0x00, 0x10, 0x80, 0xe5, 0x1e, 0xff, 0x2f, 0xe1,
])  # 44 bytes; params at +44: u32 addr, u32 val


class Fel:
    def __init__(self):
        dev = usb.core.find(idVendor=VID, idProduct=PID)
        if dev is None:
            raise RuntimeError("NO-FEL-DEVICE (1f3a:efe8 not found)")
        self.dev = dev
        try:
            dev.set_configuration()
        except Exception:
            pass  # already configured
        cfg = dev.get_active_configuration()
        self.itf = cfg[(0, 0)]
        try:
            if dev.is_kernel_driver_active(self.itf.bInterfaceNumber):
                dev.detach_kernel_driver(self.itf.bInterfaceNumber)
        except usb.core.USBError:
            pass  # normal on macOS
        usb.util.claim_interface(dev, self.itf.bInterfaceNumber)
        self.epout = next(
            e for e in self.itf
            if usb.util.endpoint_direction(e.bEndpointAddress) == usb.util.ENDPOINT_OUT
        )
        self.epin = next(
            e for e in self.itf
            if usb.util.endpoint_direction(e.bEndpointAddress) == usb.util.ENDPOINT_IN
        )
        self.scratchpad = 0
        self.chip_id = 0
        self.version()

    def _send(self, ep, data):
        view = memoryview(data)
        while view:
            n = ep.write(view[:128 * 1024], TIMEOUT_MS)
            if not n:
                raise usb.core.USBError("bulk send stalled")
            view = view[n:]

    def _recv(self, ep, length):
        out = bytearray()
        while len(out) < length:
            out += bytes(ep.read(length - len(out), TIMEOUT_MS))
        return bytes(out)

    def _send_usb_request(self, rtype, length):
        req = struct.pack("<8sIIHI10x", b"AWUC", length, 0x0C000000, rtype, length)
        self._send(self.epout, req)

    def _read_usb_response(self):
        buf = self._recv(self.epin, 13)
        if buf[:4] != b"AWUS":
            raise RuntimeError(f"bad AWUS ack: {buf[:8]!r}")

    def usb_write(self, data):
        self._send_usb_request(0x12, len(data))
        self._send(self.epout, data)
        self._read_usb_response()

    def usb_read(self, length):
        self._send_usb_request(0x11, length)
        data = self._recv(self.epin, length)
        self._read_usb_response()
        return data

    def _send_fel_request(self, op, addr=0, length=0):
        self.usb_write(struct.pack("<IIII", op, addr, length, 0))

    def _read_fel_status(self):
        self.usb_read(8)

    def version(self):
        self._send_fel_request(0x001, 0, 0)
        raw = self.usb_read(32)
        self._read_fel_status()
        self.chip_id = struct.unpack_from("<I", raw, 8)[0]
        self.scratchpad = struct.unpack_from("<I", raw, 20)[0]
        return {
            "magic": raw[:8],
            "id": self.chip_id,
            "firmware": struct.unpack_from("<I", raw, 12)[0],
            "protocol": struct.unpack_from("<H", raw, 16)[0],
            "dflag": raw[18],
            "dlength": raw[19],
            "scratchpad": self.scratchpad,
        }

    def exec(self, addr):
        self._send_fel_request(0x102, addr, 0)
        self._read_fel_status()

    def read(self, addr, length):
        self._send_fel_request(0x103, addr, length)
        data = self.usb_read(length)
        self._read_fel_status()
        return data

    def write(self, addr, data):
        self._send_fel_request(0x101, addr, len(data))
        self.usb_write(bytes(data))
        self._read_fel_status()

    def read32(self, addr):
        adr = struct.pack("<I", addr)
        self.write(self.scratchpad, READ32_PAYLOAD)
        self.write(self.scratchpad + len(READ32_PAYLOAD), adr)
        self.exec(self.scratchpad)
        val = self.read(self.scratchpad + len(READ32_PAYLOAD) + 4, 4)
        return struct.unpack("<I", val)[0]

    def write32(self, addr, val):
        params = struct.pack("<II", addr, val)
        self.write(self.scratchpad, WRITE32_PAYLOAD)
        self.write(self.scratchpad + len(WRITE32_PAYLOAD), params)
        self.exec(self.scratchpad)


def main():
    a = sys.argv[1:]
    f = Fel()
    if not a or a[0] == "version":
        v = f.version()
        for k, val in v.items():
            if isinstance(val, bytes):
                print(f"{k}: {val!r}")
            elif isinstance(val, int) and k != "protocol":
                print(f"{k}: 0x{val:08x}")
            else:
                print(f"{k}: {val}")
        return 0
    if a[0] == "r32":
        for arg in a[1:]:
            addr = int(arg, 0)
            print(f"{addr:08x}: {f.read32(addr):08x}")
        return 0
    if a[0] == "w32":
        f.write32(int(a[1], 0), int(a[2], 0))
        print("ok")
        return 0
    if a[0] == "exec":
        f.exec(int(a[1], 0))
        print("exec done")
        return 0
    if a[0] == "read":
        addr, length = int(a[1], 0), int(a[2], 0)
        data = f.read(addr, length)
        if len(a) > 3:
            with open(a[3], "wb") as fp:
                fp.write(data)
            print(f"saved {len(data)} bytes -> {a[3]}")
        else:
            for off in range(0, len(data), 16):
                row = data[off:off + 16]
                print(f"{addr + off:08x}: " + " ".join(f"{b:02x}" for b in row))
        return 0
    if a[0] == "write":
        with open(a[2], "rb") as fp:
            data = fp.read()
        f.write(int(a[1], 0), data)
        print(f"wrote {len(data)} bytes")
        return 0
    print("unknown action", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""Build, stage (RAM-only), and boot stock PF1508 U-Boot into read-only USB fastboot.

Usage:
  python3 scripts/a333-pf1508/stage-stock-fastboot.py stage
  python3 scripts/a333-pf1508/stage-stock-fastboot.py exec

Modes:
  stage - Reads live trained dram_para from SRAM 0x63800, verifies stock u-boot.fex
          by SHA-256, applies 7 audited Thumb-2 patches (NOPs all automatic eMMC
          writes, forces SUNXI_NORMAL_MODE, jumps straight to boot_fastboot, hooks
          getvar:partition-type to inspect frp read-only), uploads to DRAM 0x4A000000,
          SHA-256 verifies readback, and stages the jump stub at 0x69000.
  exec  - Executes the staged jump stub at 0x69000, waits for USB fastboot (1f3a:1010),
          and runs read-only getvar queries. Zero eMMC writes.
"""
import hashlib
import json
import os
import struct
import sys
import time

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(os.path.dirname(SCRIPT_DIR))
sys.path.insert(0, SCRIPT_DIR)

EXPECTED_UBOOT_PKG_SHA256 = "7f7279e01af42ee76d9f1307b61372d0da18fdd40130eb18957d1830450d2382"
EXPECTED_CHIP_ID = 0x00191900
EXPECTED_SCRATCHPAD = 0x00069000
UBOOT_BASE = 0x4A000000
INNER_OFF = 0x800
INNER_LEN = 0x104000
DRAM_PARA_SRAM = 0x63800
CHUNK = 0x4000  # 16 KiB safe FEL USB chunk

# Verified surgical Thumb-2 patches on stock PF1508 inner u-boot (base 0x4A000000)
PATCHES = [
    # 0. sunxi_get_secureboard: and.w r0, r0, #1 -> movs r0, #0; nop
    (0x002BA2, bytes.fromhex("00f00100"), bytes.fromhex("002000bf"), "sunxi_get_secureboard -> 0"),
    # 1. sunxi_probe_securemode: and.w r4, r4, #1 -> movs r4, #0; nop (SUNXI_NORMAL_MODE)
    (0x002BBA, bytes.fromhex("04f00104"), bytes.fromhex("002400bf"), "sunxi_probe_securemode -> r4=0 (NORMAL)"),
    # 2. board_late_init: NOP bl sunxi_bootparam_down (prevent bootparam write)
    (0x002F54, bytes.fromhex("6af04afd"), bytes.fromhex("00bf00bf"), "NOP sunxi_bootparam_down"),
    # 3. board_late_init: NOP bl sunxi_fastboot_status_read (skip OP-TEE secure storage read)
    (0x002F58, bytes.fromhex("50f014f8"), bytes.fromhex("00bf00bf"), "NOP sunxi_fastboot_status_read"),
    # 4. board_late_init: bl rotpk_check -> movs r0, #0; nop (skip SMC rotpk check)
    (0x002F64, bytes.fromhex("01f024f9"), bytes.fromhex("002000bf"), "bypass rotpk check (r0=0)"),
    # 5. board_late_init: NOP bl ir_factory_set_misc (prevent misc write)
    (0x002F70, bytes.fromhex("00f022fc"), bytes.fromhex("00bf00bf"), "NOP ir_factory_set_misc"),
    # 6. sunxi_set_bootcmd: ldmia r4!, {r0..r3} -> b.n 0x4a0039a8 (skip adckey/rtc/misc -> boot_fastboot)
    (0x003852, bytes.fromhex("0fcc"), bytes.fromhex("a9e0"), "sunxi_set_bootcmd -> boot_fastboot"),
]


def encode_thumb2_bl(pc: int, target: int) -> bytes:
    """Encode Thumb-2 BL instruction from pc to Thumb target."""
    delta = target - (pc + 4)
    if not (-(1 << 24) <= delta < (1 << 24) and (delta & 1) == 0):
        raise ValueError(f"Thumb-2 BL out of range or unaligned: pc={pc:#x} target={target:#x}")
    s = (delta >> 24) & 1
    i1 = (delta >> 23) & 1
    i2 = (delta >> 22) & 1
    j1 = (~i1 ^ s) & 1
    j2 = (~i2 ^ s) & 1
    imm10 = (delta >> 12) & 0x3FF
    imm11 = (delta >> 1) & 0x7FF
    hw1 = 0xF000 | (s << 10) | imm10
    hw2 = 0xD000 | (j1 << 13) | (1 << 12) | (j2 << 11) | imm11
    return struct.pack("<HH", hw1, hw2)


def egon_checksum(buf: bytearray, length: int) -> int:
    nwords = length // 4
    words = struct.unpack_from(f"<{nwords}I", buf, 0)
    old = words[3]  # offset 0x0c
    return (sum(words) - old + 0x5F0A6C39) & 0xFFFFFFFF


def build_image_from_bytes(pkg: bytes, hook_bytes: bytes, dram_para_128: bytes) -> bytes:
    """Validate stock u-boot.fex package and produce the patched RAM-only inner U-Boot."""
    got_sha = hashlib.sha256(pkg).hexdigest()
    if got_sha != EXPECTED_UBOOT_PKG_SHA256:
        raise ValueError(
            f"u-boot.fex SHA-256 mismatch: got {got_sha}, expected {EXPECTED_UBOOT_PKG_SHA256}"
        )
    if len(dram_para_128) != 128:
        raise ValueError(f"Expected 128-byte dram_para, got {len(dram_para_128)}")
    if len(hook_bytes) > 0x150:
        raise ValueError(f"frp-probe-hook too large: {len(hook_bytes)}")

    buf = bytearray(pkg[INNER_OFF:INNER_OFF + INNER_LEN])
    if buf[4:9] != b"uboot":
        raise ValueError(f"Bad inner u-boot magic: {buf[4:12]!r}")
    hdr_len = struct.unpack_from("<I", buf, 0x14)[0]
    if hdr_len != INNER_LEN:
        raise ValueError(f"Unexpected inner u-boot length: {hdr_len:#x}")
    orig_csum = struct.unpack_from("<I", buf, 0x0C)[0]
    if egon_checksum(buf, INNER_LEN) != orig_csum:
        raise ValueError("Stock inner u-boot eGON checksum mismatch")

    # Header updates
    buf[0x030:0x0B0] = dram_para_128            # trained dram_para[32]
    struct.pack_into("<I", buf, 0x0E0, 0)       # work_mode = WORK_MODE_BOOT (0)
    struct.pack_into("<I", buf, 0x0E4, 2)       # storage_type = STORAGE_EMMC (2)
    buf[0x4E8] = 0                              # secureos_exist = 0
    buf[0x4E9] = 0                              # monitor_exist = 0
    struct.pack_into("<I", buf, 0x4F8, 2048)    # dram_scan_size = 2048 MiB
    buf[0x506] = 0                              # secure_mode = 0

    # Code patches
    for off, expect, repl, desc in PATCHES:
        cur = bytes(buf[off:off + len(expect)])
        if cur != expect:
            raise ValueError(f"Patch '{desc}' @ 0x{off:x}: expected {expect.hex()}, got {cur.hex()}")
        buf[off:off + len(repl)] = repl
        print(f"  patched +0x{off:06x}: {expect.hex()} -> {repl.hex()} ({desc})")

    # Install read-only frp-probe-hook at +0x003854 (dead code inside sunxi_set_bootcmd)
    hook = bytearray(hook_bytes)
    hook[0x18:0x1C] = encode_thumb2_bl(0x4A00386C, 0x4A04C6EC)  # sunxi_flash_read
    hook[0x44:0x48] = encode_thumb2_bl(0x4A003898, 0x4A066C7C)  # sprintf
    buf[0x003854:0x003854 + len(hook)] = hook
    print(f"  installed read-only frp-probe-hook @ +0x003854 ({len(hook)} B)")

    # Redirect getvar:partition-type:<name> strcpy @ +0x05319e -> bl 0x4a003854
    orig_bl = bytes(buf[0x05319E:0x0531A2])
    if orig_bl != bytes.fromhex("12f0effb"):
        raise ValueError(f"Unexpected bytes at +0x05319e: {orig_bl.hex()}")
    new_bl = encode_thumb2_bl(0x4A05319E, 0x4A003854)
    buf[0x05319E:0x0531A2] = new_bl
    print(f"  patched +0x05319e: {orig_bl.hex()} -> {new_bl.hex()} (getvar:partition-type -> frp-probe-hook)")

    new_csum = egon_checksum(buf, INNER_LEN)
    struct.pack_into("<I", buf, 0x0C, new_csum)
    assert egon_checksum(buf, INNER_LEN) == new_csum
    print(f"  recomputed eGON checksum: 0x{orig_csum:08x} -> 0x{new_csum:08x}")
    return bytes(buf)


def write_chunked(fel, addr: int, data: bytes):
    for off in range(0, len(data), CHUNK):
        fel.write(addr + off, data[off:off + CHUNK])


def read_chunked(fel, addr: int, length: int) -> bytes:
    out = bytearray()
    for off in range(0, length, CHUNK):
        out += fel.read(addr + off, min(CHUNK, length - off))
    return bytes(out)


def stage(work_dir: str):
    import pyfel

    stock_pkg = os.path.join(work_dir, "stock/u-boot.fex")
    build_dir = os.path.join(work_dir, "build")
    jump_bin = os.path.join(build_dir, "fel-jump-uboot.bin")
    frp_hook_bin = os.path.join(build_dir, "frp-probe-hook.bin")
    out_bin = os.path.join(build_dir, "u-boot-pf1508-fastboot-ro.bin")
    stage_json = os.path.join(work_dir, "uboot-stage-result.json")

    fel = pyfel.Fel()
    ver = fel.version()
    if ver["id"] != EXPECTED_CHIP_ID or ver["scratchpad"] != EXPECTED_SCRATCHPAD:
        raise RuntimeError(f"Unexpected FEL target: id=0x{ver['id']:x} scratchpad=0x{ver['scratchpad']:x}")
    print(f"FEL alive: id=0x{ver['id']:x} scratchpad=0x{ver['scratchpad']:x}")

    dram_para = fel.read(DRAM_PARA_SRAM, 128)
    words = struct.unpack("<32I", dram_para)
    print(f"Live trained dram_para[0..4]: {[hex(w) for w in words[:5]]}")
    if words[0] != 936 or words[1] != 7:
        raise RuntimeError(f"Unexpected dram_para in SRAM 0x63800: {words[:4]}")

    with open(stock_pkg, "rb") as fp:
        pkg = fp.read()
    with open(frp_hook_bin, "rb") as fp:
        hook_bytes = fp.read()

    img = build_image_from_bytes(pkg, hook_bytes, dram_para)
    os.makedirs(build_dir, exist_ok=True)
    with open(out_bin, "wb") as fp:
        fp.write(img)
    sha = hashlib.sha256(img).hexdigest()
    print(f"Wrote {out_bin} ({len(img)} bytes, sha256={sha[:16]}...)")

    t0 = time.time()
    print(f"Uploading {len(img)} bytes to DRAM 0x{UBOOT_BASE:08x}...")
    write_chunked(fel, UBOOT_BASE, img)
    t1 = time.time()
    print(f"Uploaded in {t1 - t0:.2f}s. Reading back for SHA-256 verification...")
    rb = read_chunked(fel, UBOOT_BASE, len(img))
    t2 = time.time()
    rb_sha = hashlib.sha256(rb).hexdigest()
    if rb_sha != sha:
        raise RuntimeError(f"DRAM readback SHA-256 mismatch: {rb_sha} != {sha}")
    print(f"DRAM readback SHA-256 MATCH in {t2 - t1:.2f}s ({rb_sha[:16]}...)")

    with open(jump_bin, "rb") as fp:
        jump = fp.read()
    fel.write(ver["scratchpad"], jump)
    if fel.read(ver["scratchpad"], len(jump)) != jump:
        raise RuntimeError("Jump stub SRAM readback mismatch")
    ver2 = fel.version()
    print(f"Jump stub staged at 0x{ver['scratchpad']:x} ({len(jump)} B verified). FEL still alive (id=0x{ver2['id']:x}).")

    with open(stage_json, "w") as fp:
        json.dump(
            {
                "uboot_base": hex(UBOOT_BASE),
                "length": len(img),
                "sha256": sha,
                "jump_addr": hex(ver["scratchpad"]),
                "fel_alive": True,
            },
            fp,
            indent=2,
        )


def exec_uboot():
    import fb
    import pyfel

    fel = pyfel.Fel()
    ver = fel.version()
    if ver["id"] != EXPECTED_CHIP_ID or ver["scratchpad"] != EXPECTED_SCRATCHPAD:
        raise RuntimeError(f"Unexpected FEL target: id=0x{ver['id']:x} scratchpad=0x{ver['scratchpad']:x}")
    print(f"Executing staged jump stub at 0x{ver['scratchpad']:x} -> U-Boot 0x{UBOOT_BASE:08x} (read-only fastboot)...")
    fel.exec(ver["scratchpad"])
    print("FEL exec sent. Polling for USB Fastboot (1f3a:1010) for up to 15s...")
    deadline = time.time() + 15.0
    dev_eps = None
    while time.time() < deadline:
        time.sleep(0.5)
        try:
            dev_eps = fb.open_dev()
            if dev_eps is not None:
                break
        except Exception:
            pass
    if dev_eps is None:
        print("Fastboot 1f3a:1010 not seen within 15s.", file=sys.stderr)
        sys.exit(1)
    print("SUCCESS: USB Fastboot 1f3a:1010 enumerated!")
    for q in ["getvar:version", "getvar:product", "getvar:max-download-size", "getvar:partition-type:frp"]:
        st, val = fb.cmd(dev_eps, q)
        print(f"  {q:28s} -> {st}: {val}")


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    work_dir = os.environ.get("PF1508_DIR", os.path.join(REPO_ROOT, "diagnostics/pf1508"))
    if mode == "stage":
        stage(work_dir)
    elif mode == "exec":
        exec_uboot()
    else:
        print("Usage: stage-stock-fastboot.py <stage | exec>", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())

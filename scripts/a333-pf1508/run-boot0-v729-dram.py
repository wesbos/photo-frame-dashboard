#!/usr/bin/env python3
"""Chunked (16 KiB) FEL runner for stock PF1508 boot0_sdcard.fex V0.72900 init_DRAM.

Usage:
  python3 scripts/a333-pf1508/run-boot0-v729-dram.py dry     # copy + i2c_init + printf self-test + restore
  python3 scripts/a333-pf1508/run-boot0-v729-dram.py nodst   # V0.72900 init_DRAM (skips NEON dst_test)
  python3 scripts/a333-pf1508/run-boot0-v729-dram.py full    # V0.72900 init_DRAM with unmodified slot-4

All FEL USB writes stay strictly inside proven writable SRAM 0x4c000..0x65fff
plus scratchpad 0x69000. Zero eMMC/storage writes.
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

CHUNK = 0x4000  # 16 KiB safe FEL USB transfer size
EXPECTED_CHIP_ID = 0x00191900
EXPECTED_SCRATCHPAD = 0x00069000
EXPECTED_BOOT0_SHA256 = "79c814c4c579bdf3b3d9f7b84b73b83bd554ba9c363a391b2e875508ab6ee38f"
EXPECTED_BOOT0_LEN = 0x18000


def prepare_boot0_and_para(boot0_bytes: bytes, mode_arg: str):
    """Validate stock boot0_sdcard.fex and return (boot0_img, dram_para_512)."""
    if len(boot0_bytes) != EXPECTED_BOOT0_LEN:
        raise ValueError(f"boot0_sdcard.fex length {len(boot0_bytes)} != {EXPECTED_BOOT0_LEN}")
    got_sha = hashlib.sha256(boot0_bytes).hexdigest()
    if got_sha != EXPECTED_BOOT0_SHA256:
        raise ValueError(
            f"boot0_sdcard.fex SHA-256 mismatch: got {got_sha}, expected {EXPECTED_BOOT0_SHA256}"
        )

    b0 = bytearray(boot0_bytes)
    # Exact slot-4 32 words (offset 0x4f4..0x574), padded to 128 words (512 B)
    slot4_words = list(struct.unpack_from("<32I", b0, 0x4F4))
    if slot4_words[0] != 936 or slot4_words[1] != 7:
        raise ValueError(f"Unexpected slot-4 clk/type: {slot4_words[:2]}")
    if mode_arg == "nodst":
        # Clear tpr14 bit 31 (0x810712f5 -> 0x010712f5) to skip NEON dst_test
        slot4_words[31] &= 0x7FFFFFFF
    dram_para = struct.pack("<32I", *slot4_words) + b"\x00" * (512 - 128)

    # Patch boot0 serial_putc at 0x48278 (file offset 0x4278) -> jump to 0x63a01
    off_putc = 0x48278 - 0x44000
    stub = struct.pack("<HHHHI", 0x4B01, 0x4718, 0xBF00, 0xBF00, 0x00063A01)
    b0[off_putc:off_putc + len(stub)] = stub

    boot0_img = bytes(b0[0x0000:0x174C8])  # 95,432 B (23,858 words) -> 0x4c000..0x634c8
    assert len(boot0_img) == 23858 * 4
    return boot0_img, dram_para


def chunk_write(fel, base: int, data: bytes):
    for off in range(0, len(data), CHUNK):
        fel.write(base + off, data[off:off + CHUNK])


def chunk_read(fel, base: int, length: int) -> bytes:
    out = bytearray()
    for off in range(0, length, CHUNK):
        out += fel.read(base + off, min(CHUNK, length - off))
    return bytes(out)


def main():
    from pyfel import Fel

    mode_arg = sys.argv[1] if len(sys.argv) > 1 else "nodst"
    if mode_arg not in ("dry", "nodst", "full"):
        print("Usage: run-boot0-v729-dram.py [dry|nodst|full]", file=sys.stderr)
        return 2
    mode = 0 if mode_arg == "dry" else 1

    work_dir = os.environ.get("PF1508_DIR", os.path.join(REPO_ROOT, "diagnostics/pf1508"))
    boot0_path = os.path.join(work_dir, "stock/boot0_sdcard.fex")
    build_dir = os.path.join(work_dir, "build")

    with open(boot0_path, "rb") as fp:
        boot0_bytes = fp.read()
    boot0_img, dram_para = prepare_boot0_and_para(boot0_bytes, mode_arg)

    with open(os.path.join(build_dir, "boot0-log-hook.bin"), "rb") as fp:
        hook = fp.read()
    with open(os.path.join(build_dir, "boot0-v729-trampoline.bin"), "rb") as fp:
        tramp = fp.read()
    mode_word = struct.pack("<I", mode)

    fel = Fel()
    if fel.chip_id != EXPECTED_CHIP_ID or fel.scratchpad != EXPECTED_SCRATCHPAD:
        raise RuntimeError(
            f"Unexpected FEL target: id={fel.chip_id:#x} scratchpad={fel.scratchpad:#x} "
            f"(expected {EXPECTED_CHIP_ID:#x} / {EXPECTED_SCRATCHPAD:#x})"
        )
    print(f"FEL connected: id={fel.chip_id:#x} scratchpad={fel.scratchpad:#x} mode={mode_arg}", flush=True)

    for addr, blob, name in [
        (0x4C000, boot0_img, "boot0_staged"),
        (0x63800, dram_para, "dram_para_slot4"),
        (0x63A00, hook, "log_hook"),
        (0x63B3C, mode_word, "mode_flag"),
        (0x69000, tramp, "trampoline"),
    ]:
        chunk_write(fel, addr, blob)
        rb = chunk_read(fel, addr, len(blob))
        if rb != blob:
            raise RuntimeError(f"SRAM readback mismatch on {name}")
        print(f"verified {name:16s}: {len(blob):6d} B @ {addr:#07x}", flush=True)

    fel.exec(0x69000)
    wait_s = 0.5 if mode_arg == "dry" else (2.0 if mode_arg == "nodst" else 6.0)
    print(f"exec acked; waiting {wait_s}s...", flush=True)
    time.sleep(wait_s)

    v = fel.version()
    print(f"FEL ALIVE post-exec: id={v['id']:#x} scratchpad={v['scratchpad']:#x}", flush=True)

    res_words = struct.unpack("<7I", fel.read(0x63B40, 28))
    log_len = min(struct.unpack("<I", fel.read(0x63FFC, 4))[0], 4095)
    log_text = chunk_read(fel, 0x64000, log_len).decode("ascii", "replace") if log_len else ""

    magic, stage, i2c_ret, dram_size_mb, dramc_gar, init_cpsr, init_sp = res_words
    out = {
        "mode": mode_arg,
        "magic": f"{magic:#010x}",
        "stage": stage,
        "i2c_ret": i2c_ret,
        "dram_size_mb": dram_size_mb,
        "dramc_gar_after": f"{dramc_gar:#010x}",
        "init_cpsr": f"{init_cpsr:#010x}",
        "init_sp": f"{init_sp:#010x}",
        "log_len": log_len,
        "log_text": log_text,
    }

    if mode == 1 and dram_size_mb > 0:
        pattern = bytes(range(256)) * 16  # 4 KiB test pattern
        checks = {}
        for test_addr in (0x40000000, 0x4A000000, 0x4B000000):
            fel.write(test_addr, pattern)
            got = fel.read(test_addr, len(pattern))
            checks[f"{test_addr:#x}"] = (got == pattern)
        out["dram_rw_checks"] = checks
        print(f"DRAM RW checks: {checks}", flush=True)

    os.makedirs(work_dir, exist_ok=True)
    out_path = os.path.join(work_dir, f"boot0-v729-{mode_arg}-result.json")
    with open(out_path, "w") as fp:
        json.dump(out, fp, indent=2)

    print(
        f"magic={magic:#010x} stage={stage} i2c_ret={i2c_ret} "
        f"DRAM_SIZE_MB={dram_size_mb} dramc_gar={dramc_gar:#010x} "
        f"init_cpsr={init_cpsr:#010x} init_sp={init_sp:#010x}",
        flush=True,
    )
    if log_text:
        print("=== CAPTURED STOCK V0.72900 LOG ===", flush=True)
        print(log_text, flush=True)
    return 0 if (mode == 0 and stage == 5) or (mode == 1 and dram_size_mb == 2048) else 1


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""Unit tests for the PF1508 A333 unlock helper scripts (host-only, no USB)."""
import hashlib
import importlib.util
import os
import struct
import subprocess
import tempfile
import unittest

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))


def load_mod(filename: str, mod_name: str):
    spec = importlib.util.spec_from_file_location(mod_name, os.path.join(SCRIPT_DIR, filename))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class TestPF1508UnlockScripts(unittest.TestCase):
    def test_encode_thumb2_bl(self):
        mod = load_mod("stage-stock-fastboot.py", "stage_stock_fastboot")
        # Verified encoding used for +0x05319e -> 0x4a003854 (frp-probe-hook)
        bl = mod.encode_thumb2_bl(0x4A05319E, 0x4A003854)
        self.assertEqual(bl, bytes.fromhex("b0f759fb"))
        with self.assertRaises(ValueError):
            mod.encode_thumb2_bl(0x4A000000, 0x4A000001)  # unaligned

    def test_egon_checksum_roundtrip(self):
        mod = load_mod("stage-stock-fastboot.py", "stage_stock_fastboot")
        buf = bytearray(256)
        buf[4:9] = b"uboot"
        struct.pack_into("<I", buf, 0x14, len(buf))
        csum = mod.egon_checksum(buf, len(buf))
        struct.pack_into("<I", buf, 0x0C, csum)
        self.assertEqual(mod.egon_checksum(buf, len(buf)), csum)

    def test_reject_mismatched_boot0_hash(self):
        mod = load_mod("run-boot0-v729-dram.py", "run_boot0_v729_dram")
        with self.assertRaises(ValueError):
            mod.prepare_boot0_and_para(b"\x00" * 0x18000, "nodst")
        with self.assertRaises(ValueError):
            mod.prepare_boot0_and_para(b"\x00" * 16, "nodst")

    def test_reject_mismatched_uboot_hash(self):
        mod = load_mod("stage-stock-fastboot.py", "stage_stock_fastboot")
        with self.assertRaises(ValueError):
            mod.build_image_from_bytes(b"\x00" * 0x105000, b"\x00" * 100, b"\x00" * 128)

    def test_load_verified_frp(self):
        mod = load_mod("flash-frp.py", "flash_frp")
        with tempfile.TemporaryDirectory() as tmp:
            p_unlock = os.path.join(tmp, "frp-unlock.bin")
            b = bytearray(0x80000)
            b[-1] = 1
            with open(p_unlock, "wb") as fp:
                fp.write(b)
            self.assertEqual(
                len(mod.load_verified_frp(p_unlock, mod.EXPECTED_FRP_UNLOCK_SHA256)),
                0x80000,
            )

            p_zero = os.path.join(tmp, "frp-zero.bin")
            with open(p_zero, "wb") as fp:
                fp.write(bytes(0x80000))
            self.assertEqual(
                len(mod.load_verified_frp(p_zero, mod.EXPECTED_FRP_ZERO_SHA256)),
                0x80000,
            )

            b[0] = 0xFF
            with open(p_unlock, "wb") as fp:
                fp.write(b)
            with self.assertRaises(ValueError):
                mod.load_verified_frp(p_unlock, mod.EXPECTED_FRP_UNLOCK_SHA256)

    def test_protobuf_varint_and_custom_parser(self):
        mod = load_mod("extract-ota-boot.py", "extract_ota_boot")
        # Build minimal DeltaArchiveManifest with block_size=4096 and one 'custom' PartitionUpdate
        def varint(n):
            out = bytearray()
            while True:
                b = n & 0x7F
                n >>= 7
                if n:
                    out.append(b | 0x80)
                else:
                    out.append(b)
                    return bytes(out)

        def field_ld(num, data):
            return varint((num << 3) | 2) + varint(len(data)) + data

        def field_v(num, val):
            return varint((num << 3) | 0) + varint(val)

        extent = field_v(1, 0) + field_v(2, 1)
        op = field_v(1, 8) + field_v(2, 128) + field_v(3, 64) + field_ld(6, extent)
        part_info = field_v(1, 4096)
        part_update = field_ld(1, b"custom") + field_ld(7, part_info) + field_ld(8, op)
        manifest = field_v(3, 4096) + field_ld(13, part_update)

        bs, sz, ops = mod.parse_custom_ops(manifest)
        self.assertEqual(bs, 4096)
        self.assertEqual(sz, 4096)
        self.assertEqual(ops, [(8, 128, 64, [(0, 1)])])

    def test_build_helpers_deterministic_outputs(self):
        if subprocess.run(["which", "arm-none-eabi-as"], capture_output=True).returncode != 0:
            self.skipTest("arm-none-eabi-as not installed")
        with tempfile.TemporaryDirectory() as tmp:
            res = subprocess.run(
                ["bash", os.path.join(SCRIPT_DIR, "build-helpers.sh"), tmp],
                capture_output=True,
                text=True,
            )
            self.assertEqual(res.returncode, 0, msg=res.stderr + res.stdout)
            with open(os.path.join(tmp, "vbmeta-disabled.img"), "rb") as fp:
                vb = fp.read()
            self.assertEqual(
                hashlib.sha256(vb).hexdigest(),
                "3e679bb0b8b2e6fb5d94d8316846b7459eead2209cee8f038cbbdda8c6483750",
            )


if __name__ == "__main__":
    unittest.main()

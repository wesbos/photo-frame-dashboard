#!/usr/bin/env python3
"""Offline checks of make-stub-so.py; no device needed.

Parses the generated ELF with the standard library and, when binutils `readelf` is
installed, with readelf too. Also pins the bytes that ran on a frame: the libeasy.so stub
in docs/uhale-systemui-loader-cleanup.md had MD5 a6a04bf1aeba7f1e5faf98d08c3f0269.

Run: python3 scripts/uhale-loader-cleanup/test-make-stub-so.py
"""
import hashlib
import importlib.util
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location("make_stub_so", HERE / "make-stub-so.py")
make_stub_so = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(make_stub_so)

PT_LOAD, PT_DYNAMIC = 1, 2
PF_X = 1
DT_NEEDED, DT_INIT, DT_FINI, DT_INIT_ARRAY, DT_FINI_ARRAY, DT_PREINIT_ARRAY = 1, 12, 13, 25, 26, 32
DT_HASH, DT_STRTAB, DT_SYMTAB, DT_STRSZ, DT_SONAME = 4, 5, 6, 10, 14
HW_TESTED_LIBEASY_MD5 = "a6a04bf1aeba7f1e5faf98d08c3f0269"
HW_TESTED_LIBEASY_SHA256 = "5e2754dbbbe701877979fe129112861d0f4300916f92d08fceecfaebe3813cb7"


def parse(image):
    """Return (header fields, program headers, dynamic entries) of a 32-bit LE ELF."""
    if image[:7] != b"\x7fELF\x01\x01\x01":
        raise AssertionError("not a 32-bit little-endian ELF")
    fields = struct.unpack_from("<2H5I6H", image, 16)
    names = ("type", "machine", "version", "entry", "phoff", "shoff", "flags",
             "ehsize", "phentsize", "phnum", "shentsize", "shnum", "shstrndx")
    header = dict(zip(names, fields))
    phdrs = [
        dict(zip(("type", "offset", "vaddr", "paddr", "filesz", "memsz", "flags", "align"),
                 struct.unpack_from("<8I", image, header["phoff"] + i * header["phentsize"])))
        for i in range(header["phnum"])
    ]
    dynamic = next(p for p in phdrs if p["type"] == PT_DYNAMIC)
    entries = []
    for offset in range(dynamic["offset"], dynamic["offset"] + dynamic["filesz"], 8):
        tag, value = struct.unpack_from("<2I", image, offset)
        entries.append((tag, value))
        if tag == 0:
            break
    return header, phdrs, entries


class StubStructureTests(unittest.TestCase):
    def check_stub(self, soname):
        image = make_stub_so.build(soname)
        header, phdrs, entries = parse(image)
        self.assertEqual(header["type"], 3, "ET_DYN")
        self.assertEqual(header["machine"], 40, "EM_ARM")
        self.assertEqual(header["flags"], 0x05000000, "EABI version 5")
        self.assertEqual(header["entry"], 0)
        self.assertEqual(header["shoff"] + header["shnum"] * header["shentsize"], len(image))
        loads = [p for p in phdrs if p["type"] == PT_LOAD]
        self.assertEqual(len(loads), 2)
        for phdr in phdrs:
            self.assertFalse(phdr["flags"] & PF_X, "no executable segment")
            self.assertLessEqual(phdr["offset"] + phdr["filesz"], len(image))
        for load in loads:
            self.assertEqual(load["offset"] % 0x1000, load["vaddr"] % 0x1000)
        tags = dict(entries)
        for tag in (DT_NEEDED, DT_INIT, DT_FINI, DT_INIT_ARRAY, DT_FINI_ARRAY, DT_PREINIT_ARRAY):
            self.assertNotIn(tag, tags, "nothing runs or loads when the library is opened")
        strtab, strsz = tags[DT_STRTAB], tags[DT_STRSZ]
        name_start = strtab + tags[DT_SONAME]
        name = image[name_start:image.index(b"\0", name_start)].decode("ascii")
        self.assertEqual(name, soname)
        self.assertLessEqual(name_start + len(name) + 1, strtab + strsz)
        nbucket, nchain = struct.unpack_from("<2I", image, tags[DT_HASH])
        self.assertEqual((nbucket, nchain), (1, 1), "only the null symbol")
        self.assertEqual(image[tags[DT_SYMTAB]:tags[DT_SYMTAB] + 16], bytes(16))
        return image

    def test_known_sonames(self):
        for soname in ("libeasy.so", "libunionnn.so"):
            with self.subTest(soname=soname):
                self.check_stub(soname)

    def test_same_bytes_every_run(self):
        self.assertEqual(make_stub_so.build("libeasy.so"), make_stub_so.build("libeasy.so"))

    def test_libeasy_matches_the_bytes_tested_on_a_frame(self):
        image = make_stub_so.build("libeasy.so")
        self.assertEqual(len(image), 4436)
        self.assertEqual(hashlib.md5(image).hexdigest(), HW_TESTED_LIBEASY_MD5)
        self.assertEqual(hashlib.sha256(image).hexdigest(), HW_TESTED_LIBEASY_SHA256)

    def test_rejects_bad_sonames(self):
        for soname in ("", "easy", "libeasy.so.1", "../libeasy.so", "lib/x.so", "libé.so",
                       "lib" + "a" * 65 + ".so", "libeasy.so\n"):
            with self.subTest(soname=soname):
                with self.assertRaises(ValueError):
                    make_stub_so.build(soname)


@unittest.skipUnless(shutil.which("readelf"), "binutils readelf not installed")
class ReadelfTests(unittest.TestCase):
    def test_readelf_accepts_the_stub(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "libeasy.so"
            path.write_bytes(make_stub_so.build("libeasy.so"))
            done = subprocess.run(["readelf", "-h", "-l", "-d", "-S", "-s", "--wide", str(path)],
                                  capture_output=True, text=True, check=False)
        self.assertEqual(done.returncode, 0, done.stderr)
        # The .dynsym section header has sh_info 0 instead of 1. Section headers are not used
        # to load a library, and these exact bytes ran on a frame, so the stub keeps them.
        # Any other warning fails the test.
        known = "local symbol 0 found at index >= .dynsym's sh_info value of 0"
        others = [line for line in done.stderr.splitlines() if line.strip() and known not in line]
        self.assertEqual(others, [], "readelf printed warnings")
        out = done.stdout
        self.assertIn("DYN (Shared object file)", out)
        self.assertIn("Machine:                           ARM", out)
        self.assertIn("Library soname: [libeasy.so]", out)
        self.assertNotIn("(NEEDED)", out)
        self.assertNotIn(" E ", "".join(l for l in out.splitlines(True) if "LOAD" in l))


class CommandLineTests(unittest.TestCase):
    def run_tool(self, *args):
        return subprocess.run([sys.executable, "-I", str(HERE / "make-stub-so.py"), *args],
                              capture_output=True, text=True, check=False)

    def test_writes_once_and_refuses_to_overwrite(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "libeasy.so"
            first = self.run_tool("libeasy.so", str(target))
            self.assertEqual(first.returncode, 0, first.stderr)
            self.assertIn(f"sha256={HW_TESTED_LIBEASY_SHA256}", first.stdout)
            target.write_bytes(b"keep me")
            second = self.run_tool("libeasy.so", str(target))
            self.assertEqual(second.returncode, 1)
            self.assertEqual(target.read_bytes(), b"keep me")

    def test_usage_errors(self):
        self.assertEqual(self.run_tool().returncode, 2)
        with tempfile.TemporaryDirectory() as tmp:
            bad = self.run_tool("easy", str(Path(tmp) / "x.so"))
            self.assertEqual(bad.returncode, 2)
            self.assertFalse((Path(tmp) / "x.so").exists())


if __name__ == "__main__":
    unittest.main()

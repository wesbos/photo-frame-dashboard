#!/usr/bin/env python3
"""Write an empty 32-bit ARM shared library to replace a SystemUI loader library.

On the si006asb firmware in docs/uhale-systemui-loader-cleanup.md, SystemUI's
org.b.c.lib.MainLib loads the library in its static initializer, where an
UnsatisfiedLinkError is not caught: a missing library would crash SystemUI. The
later native call runs inside catch (Throwable). A library that loads and exports
nothing therefore keeps SystemUI running, and the loader stops at one ignored
UnsatisfiedLinkError.

The output holds no code: an ELF header, four program headers, an empty SysV hash
table, the null symbol, the SONAME string and a dynamic section. It needs no
compiler and is the same for the same SONAME on every run.

Usage: make-stub-so.py SONAME OUT_PATH
  SONAME    file name of the library it replaces, for example libeasy.so
  OUT_PATH  where to write the stub; an existing file is not overwritten

Prints the size, SHA-256 and MD5 of the written file.
"""
import hashlib
import re
import struct
import sys

PAGE = 0x1000
EHDR_SIZE, PHDR_SIZE, SHDR_SIZE, SYM_SIZE = 52, 32, 40, 16
ET_DYN, EM_ARM, EF_ARM_EABI5 = 3, 40, 0x05000000
PT_LOAD, PT_DYNAMIC, PT_GNU_STACK = 1, 2, 0x6474E551
PF_W, PF_R = 2, 4
DT_NULL, DT_HASH, DT_STRTAB, DT_SYMTAB, DT_STRSZ, DT_SYMENT, DT_SONAME = 0, 4, 5, 6, 10, 11, 14
SHT_STRTAB, SHT_HASH, SHT_DYNAMIC, SHT_DYNSYM = 3, 5, 6, 11
SHF_WRITE, SHF_ALLOC = 1, 2
SONAME_PATTERN = re.compile(r"lib[A-Za-z0-9_]{1,64}\.so")


def _align(value, to):
    return (value + to - 1) & ~(to - 1)


def build(soname):
    """Return the bytes of the empty library for this SONAME."""
    if not SONAME_PATTERN.fullmatch(soname):
        raise ValueError(f"SONAME must look like libname.so, got {soname!r}")
    phnum = 4
    hash_table = struct.pack("<4I", 1, 1, 0, 0)  # nbucket=1, nchain=1, both empty
    dynsym = bytes(SYM_SIZE)  # only the required null symbol
    dynstr = b"\0" + soname.encode("ascii") + b"\0"

    hash_off = EHDR_SIZE + PHDR_SIZE * phnum
    dynsym_off = _align(hash_off + len(hash_table), 4)
    dynstr_off = dynsym_off + len(dynsym)
    text_end = dynstr_off + len(dynstr)

    dynamic_off = PAGE
    dynamic = b"".join(
        struct.pack("<2I", tag, value)
        for tag, value in (
            (DT_SONAME, 1),
            (DT_HASH, hash_off),
            (DT_STRTAB, dynstr_off),
            (DT_SYMTAB, dynsym_off),
            (DT_STRSZ, len(dynstr)),
            (DT_SYMENT, SYM_SIZE),
            (DT_NULL, 0),
        )
    )

    shstrtab = b"\0.hash\0.dynsym\0.dynstr\0.dynamic\0.shstrtab\0"
    shstrtab_off = dynamic_off + len(dynamic)
    shoff = _align(shstrtab_off + len(shstrtab), 4)

    def name_index(section):
        return shstrtab.index(b"\0" + section + b"\0") + 1

    def shdr(section, kind, flags, addr, offset, size, link=0, addralign=4, entsize=0):
        return struct.pack(
            "<10I", name_index(section), kind, flags, addr, offset, size, link, 0, addralign, entsize
        )

    sections = (
        bytes(SHDR_SIZE),
        shdr(b".hash", SHT_HASH, SHF_ALLOC, hash_off, hash_off, len(hash_table), link=2, entsize=4),
        shdr(b".dynsym", SHT_DYNSYM, SHF_ALLOC, dynsym_off, dynsym_off, len(dynsym), link=3,
             entsize=SYM_SIZE),
        shdr(b".dynstr", SHT_STRTAB, SHF_ALLOC, dynstr_off, dynstr_off, len(dynstr), addralign=1),
        shdr(b".dynamic", SHT_DYNAMIC, SHF_ALLOC | SHF_WRITE, dynamic_off, dynamic_off,
             len(dynamic), link=3, entsize=8),
        shdr(b".shstrtab", SHT_STRTAB, 0, 0, shstrtab_off, len(shstrtab), addralign=1),
    )

    ident = b"\x7fELF" + bytes((1, 1, 1, 0)) + bytes(8)  # ELF32, little endian, version 1
    header = ident + struct.pack(
        "<2H5I6H", ET_DYN, EM_ARM, 1, 0, EHDR_SIZE, shoff, EF_ARM_EABI5,
        EHDR_SIZE, PHDR_SIZE, phnum, SHDR_SIZE, len(sections), len(sections) - 1,
    )

    def phdr(kind, offset, size, flags, palign):
        return struct.pack("<8I", kind, offset, offset, offset, size, size, flags, palign)

    phdrs = (
        phdr(PT_LOAD, 0, text_end, PF_R, PAGE)
        + phdr(PT_LOAD, dynamic_off, len(dynamic), PF_R | PF_W, PAGE)
        + phdr(PT_DYNAMIC, dynamic_off, len(dynamic), PF_R | PF_W, 4)
        + struct.pack("<8I", PT_GNU_STACK, 0, 0, 0, 0, 0, PF_R | PF_W, 4)
    )

    image = bytearray(shoff + SHDR_SIZE * len(sections))
    for offset, blob in (
        (0, header), (EHDR_SIZE, phdrs), (hash_off, hash_table), (dynsym_off, dynsym),
        (dynstr_off, dynstr), (dynamic_off, dynamic), (shstrtab_off, shstrtab),
        (shoff, b"".join(sections)),
    ):
        image[offset:offset + len(blob)] = blob
    return bytes(image)


def main(argv):
    if len(argv) != 3:
        sys.stderr.write(__doc__ or "")
        return 2
    soname, target = argv[1], argv[2]
    try:
        data = build(soname)
    except ValueError as error:
        sys.stderr.write(f"error: {error}\n")
        return 2
    try:
        with open(target, "xb") as handle:
            handle.write(data)
    except FileExistsError:
        sys.stderr.write(f"error: {target} already exists; not overwriting it\n")
        return 1
    sys.stdout.write(
        f"{target} {len(data)} bytes sha256={hashlib.sha256(data).hexdigest()} "
        f"md5={hashlib.md5(data).hexdigest()}\n"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))

#!/usr/bin/env python3
"""Chunked, double-verified full eMMC backup over root USB ADB.

For Allwinner A33 frames (PF1007L and kin) once you have root ADB: it reads the
whole device in chunks, each one hashed twice and kept only if both agree, so a
flaky USB link can never produce a silently corrupt image. It streams the device
into a single gzip and records a per-chunk manifest; the boot partitions are kept
as separate files.

Per chunk, up to --retries times:
  1. read once through `adb exec-out busybox dd` and hash the received bytes on the host,
  2. read again on the frame and hash with `busybox sha256sum`,
  3. keep the chunk only if the byte count is exact, there is no long 0xCC run
     (a failed-read fill pattern), and the two hashes match.

NOTE: the device-side `dd` MUST have its stderr silenced (`2>/dev/null`). Without
it, busybox dd's "N+0 records in/out" lines leak into stdout and corrupt the image
(they add ~31 bytes per chunk). This script does that; do not remove it.

Nothing is ever written to the frame. Requires: adb on PATH, the frame showing as
a single `device` (or set ANDROID_SERIAL), root ADB, and `/sbin/busybox` present.

Examples:
  # auto-detect size, back up boot partitions too, into a new folder:
  python3 -I scripts/adb-emmc-backup.py backups/myframe
  # pin the size yourself (sectors), skip boot partitions:
  python3 -I scripts/adb-emmc-backup.py backups/myframe --sectors 30777344 --no-boot

Output in <dir>: emmc.img.gz, emmc.img.sha256 (uncompressed hash), manifest.json,
and mmcblk0boot0-00.bin / mmcblk0boot1-00.bin unless --no-boot.
"""

import argparse
import gzip
import hashlib
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

BB = "/sbin/busybox"
MiB = 1024 * 1024
SUSPICIOUS = re.compile(b"\xcc{65536}")  # a long 0xCC run = failed-read fill pattern


def adb_base():
    serial = os.environ.get("ANDROID_SERIAL")
    return ["adb"] + (["-s", serial] if serial else [])


def sh(args, binary=True):
    """Run adb with a device-side shell string; return stdout bytes (or text)."""
    p = subprocess.run(adb_base() + args, stdout=subprocess.PIPE,
                       stderr=subprocess.DEVNULL)
    return p.stdout if binary else p.stdout.decode(errors="replace")


def adb_read(dev, skip_mib, count_mib):
    # device-side 2>/dev/null is REQUIRED (see module docstring).
    return sh(["exec-out",
               f"{BB} dd if={dev} bs=1048576 skip={skip_mib} count={count_mib} 2>/dev/null"])


def frame_hash(dev, skip_mib, count_mib):
    out = sh(["exec-out",
              f"{BB} dd if={dev} bs=1048576 skip={skip_mib} count={count_mib} 2>/dev/null "
              f"| {BB} sha256sum"], binary=False).strip()
    return out.split()[0] if out else ""


def grab(dev, skip_mib, count_mib, retries):
    """Read + double-verify one region. Returns (bytes, host_sha256)."""
    expected = count_mib * MiB
    for attempt in range(1, retries + 1):
        data = adb_read(dev, skip_mib, count_mib)
        if len(data) != expected:
            print(f"    attempt {attempt}: got {len(data)} B, expected {expected}; retry")
            continue
        if SUSPICIOUS.search(data):
            print(f"    attempt {attempt}: 0xCC run detected; retry")
            continue
        host = hashlib.sha256(data).hexdigest()
        if host != frame_hash(dev, skip_mib, count_mib):
            print(f"    attempt {attempt}: host/frame hash mismatch; retry")
            continue
        return data, host
    raise SystemExit(f"FATAL: {dev} @ {skip_mib} MiB failed after {retries} attempts")


def require_root_adb():
    ident = sh(["shell", "id"], binary=False)
    if "uid=0" not in ident:
        raise SystemExit(f"FATAL: need root ADB (got: {ident.strip() or 'no device'})")
    if "yes" not in sh(["shell", f"test -x {BB} && echo yes"], binary=False):
        raise SystemExit(f"FATAL: {BB} not found on the frame")


def detect_sectors():
    txt = sh(["shell", "cat /sys/class/block/mmcblk0/size"], binary=False).strip()
    if not txt.isdigit():
        raise SystemExit("could not read eMMC size; pass --sectors")
    return int(txt)


def main():
    ap = argparse.ArgumentParser(description="Double-verified full eMMC backup over root USB ADB.")
    ap.add_argument("output", type=Path, help="new output directory (must not already exist)")
    ap.add_argument("--sectors", type=int, help="eMMC size in 512-byte sectors (default: auto-detect)")
    ap.add_argument("--chunk-mib", type=int, default=256, help="chunk size in MiB (default 256)")
    ap.add_argument("--retries", type=int, default=3, help="per-chunk attempts (default 3)")
    ap.add_argument("--no-boot", action="store_true", help="skip mmcblk0boot0/boot1")
    ap.add_argument("--gzip-level", type=int, default=6, help="gzip level 1-9 (default 6)")
    args = ap.parse_args()

    require_root_adb()
    sectors = args.sectors or detect_sectors()
    if sectors * 512 % MiB:
        raise SystemExit(f"device size {sectors} sectors is not a whole MiB; pass --sectors")
    total_mib = sectors * 512 // MiB

    out = args.output
    out.mkdir(parents=True, exist_ok=False)
    manifest = {"emmc_sectors": sectors}

    if not args.no_boot:
        for name in ("mmcblk0boot0", "mmcblk0boot1"):
            print(f"[{name}] 4 MiB")
            data, h = grab(f"/dev/block/{name}", 0, 4, args.retries)
            (out / f"{name}-00.bin").write_bytes(data)
            manifest[name] = [{"chunk": 0, "bytes": len(data), "sha256": h}]

    whole = hashlib.sha256()
    manifest["mmcblk0"] = []
    gz_path = out / "emmc.img.gz"
    t0 = time.monotonic()
    done = 0
    with gz_path.open("wb") as fobj, gzip.GzipFile(filename="", mode="wb", fileobj=fobj,
                                                   compresslevel=args.gzip_level, mtime=0) as gz:
        idx, off = 0, 0
        while off < total_mib:
            n = min(args.chunk_mib, total_mib - off)
            t = time.monotonic()
            data, h = grab("/dev/block/mmcblk0", off, n, args.retries)
            whole.update(data)
            gz.write(data)
            manifest["mmcblk0"].append({"chunk": idx, "bytes": len(data), "sha256": h})
            done += n
            print(f"[mmcblk0] chunk {idx:02d}  {n} MiB  {time.monotonic()-t:4.1f}s  "
                  f"({done}/{total_mib} MiB)  {h[:12]}")
            idx += 1
            off += n

    img_sha = whole.hexdigest()
    (out / "emmc.img.sha256").write_text(f"{img_sha}  emmc.img\n")
    manifest["emmc_img_sha256"] = img_sha
    (out / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")

    print(f"\nDONE in {time.monotonic()-t0:.0f}s")
    print(f"image sha256 (uncompressed): {img_sha}")
    print(f"gz: {gz_path} ({gz_path.stat().st_size} bytes)")
    print("verify later with:  gzip -dc emmc.img.gz | sha256sum   (must match emmc.img.sha256)")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Extract and SHA-256-verify PF1508 stock boot0_sdcard.fex and u-boot.fex
from the matching vendor Android A/B OTA zip (local file only; no network I/O).

Usage:
  python3 scripts/a333-pf1508/extract-ota-boot.py <path-to-0725-to-1117_update.zip> [out_dir]

Default out_dir: diagnostics/pf1508/stock (ignored by .gitignore).
"""
import hashlib
import io
import lzma
import os
import struct
import sys
import zipfile

EXPECTED_OTA_SHA256 = "fe5c8c84b6fba33d48dca355f22d0eb759a3c58f72c1a25ed0c9d40ff29dc801"
EXPECTED_CUSTOM_SHA256 = "c00ba8ebe2f9b2fc16394007c36beec32d0e7a18a9a0226cfae521b1d7fa409c"
EXPECTED_FILES = {
    "boot0_sdcard.fex": (
        98304,
        "79c814c4c579bdf3b3d9f7b84b73b83bd554ba9c363a391b2e875508ab6ee38f",
    ),
    "u-boot.fex": (
        1212416,
        "7f7279e01af42ee76d9f1307b61372d0da18fdd40130eb18957d1830450d2382",
    ),
}


def _read_varint(buf: bytes, pos: int):
    val = 0
    shift = 0
    while True:
        b = buf[pos]
        pos += 1
        val |= (b & 0x7F) << shift
        if not (b & 0x80):
            return val, pos
        shift += 7


def _iter_fields(buf: bytes):
    pos = 0
    n = len(buf)
    while pos < n:
        tag, pos = _read_varint(buf, pos)
        field_num = tag >> 3
        wire = tag & 7
        if wire == 0:
            val, pos = _read_varint(buf, pos)
            yield field_num, wire, val
        elif wire == 1:
            yield field_num, wire, buf[pos:pos + 8]
            pos += 8
        elif wire == 2:
            length, pos = _read_varint(buf, pos)
            yield field_num, wire, buf[pos:pos + length]
            pos += length
        elif wire == 5:
            yield field_num, wire, buf[pos:pos + 4]
            pos += 4
        else:
            raise ValueError(f"Unsupported protobuf wire type {wire} at {pos}")


def parse_custom_ops(manifest_bytes: bytes):
    """Parse DeltaArchiveManifest to return (block_size, partition_size, ops) for 'custom'."""
    block_size = 4096
    for fnum, wire, val in _iter_fields(manifest_bytes):
        if fnum == 3 and wire == 0:
            block_size = val
        elif fnum == 13 and wire == 2:
            part_name = None
            new_size = None
            ops = []
            for pf, pw, pv in _iter_fields(val):
                if pf == 1 and pw == 2:
                    part_name = pv.decode("utf-8")
                elif pf == 7 and pw == 2:
                    for nf, nw, nv in _iter_fields(pv):
                        if nf == 1 and nw == 0:
                            new_size = nv
                elif pf == 8 and pw == 2:
                    op_type = None
                    data_off = 0
                    data_len = 0
                    dst_extents = []
                    for of, ow, ov in _iter_fields(pv):
                        if of == 1 and ow == 0:
                            op_type = ov
                        elif of == 2 and ow == 0:
                            data_off = ov
                        elif of == 3 and ow == 0:
                            data_len = ov
                        elif of == 6 and ow == 2:
                            start_blk = 0
                            num_blks = 0
                            for ef, ew, ev in _iter_fields(ov):
                                if ef == 1 and ew == 0:
                                    start_blk = ev
                                elif ef == 2 and ew == 0:
                                    num_blks = ev
                            dst_extents.append((start_blk, num_blks))
                    ops.append((op_type, data_off, data_len, dst_extents))
            if part_name == "custom":
                return block_size, new_size, ops
    raise ValueError("No 'custom' partition found in OTA payload manifest")


def extract_custom_partition(ota_zip_path: str) -> bytes:
    """Reconstruct the 'custom' partition bytes from an Android A/B OTA zip."""
    with zipfile.ZipFile(ota_zip_path, "r") as zf:
        with zf.open("payload.bin", "r") as pf:
            magic = pf.read(4)
            if magic != b"CrAU":
                raise ValueError(f"Bad payload.bin magic: {magic!r}")
            version, manifest_len, sig_len = struct.unpack(">QQI", pf.read(20))
            if version != 2:
                raise ValueError(f"Unsupported payload.bin version: {version}")
            manifest = pf.read(manifest_len)
            _sig = pf.read(sig_len)
            data_blob_start = 24 + manifest_len + sig_len
            block_size, new_size, ops = parse_custom_ops(manifest)
            if not new_size:
                raise ValueError("Missing new_partition_info.size for 'custom'")

            out = bytearray(new_size)
            cur_pos = data_blob_start
            for op_type, data_off, data_len, dst_extents in ops:
                if op_type not in (0, 8):  # REPLACE=0, REPLACE_XZ=8
                    raise ValueError(f"Unsupported install op type {op_type} for 'custom'")
                target_pos = data_blob_start + data_off
                if target_pos < cur_pos:
                    raise ValueError("Non-monotonic payload.bin operation offset")
                skip = target_pos - cur_pos
                while skip > 0:
                    chunk = pf.read(min(skip, 1024 * 1024))
                    if not chunk:
                        raise EOFError("Unexpected EOF skipping payload.bin blob")
                    skip -= len(chunk)
                raw = pf.read(data_len)
                if len(raw) != data_len:
                    raise EOFError("Truncated payload.bin operation data")
                cur_pos = target_pos + data_len

                payload_data = lzma.decompress(raw) if op_type == 8 else raw
                src_off = 0
                for start_blk, num_blks in dst_extents:
                    byte_off = start_blk * block_size
                    byte_len = num_blks * block_size
                    end_off = min(byte_off + byte_len, new_size)
                    copy_len = end_off - byte_off
                    out[byte_off:end_off] = payload_data[src_off:src_off + copy_len]
                    src_off += byte_len
            return bytes(out)


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def main():
    if len(sys.argv) < 2:
        print("Usage: extract-ota-boot.py <0725-to-1117_update.zip> [out_dir]", file=sys.stderr)
        return 2

    ota_path = sys.argv[1]
    repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    out_dir = sys.argv[2] if len(sys.argv) > 2 else os.path.join(repo_root, "diagnostics/pf1508/stock")

    ota_sha = sha256_file(ota_path)
    if ota_sha != EXPECTED_OTA_SHA256:
        print(
            f"ERROR: OTA archive SHA-256 mismatch:\n"
            f"  got:      {ota_sha}\n"
            f"  expected: {EXPECTED_OTA_SHA256}\n"
            f"Refusing to extract mismatched firmware.",
            file=sys.stderr,
        )
        return 1
    print(f"OK  OTA archive SHA-256 verified: {ota_sha}")

    custom_bytes = extract_custom_partition(ota_path)
    custom_sha = hashlib.sha256(custom_bytes).hexdigest()
    if custom_sha != EXPECTED_CUSTOM_SHA256:
        print(
            f"ERROR: reconstructed custom.img SHA-256 mismatch:\n"
            f"  got:      {custom_sha}\n"
            f"  expected: {EXPECTED_CUSTOM_SHA256}",
            file=sys.stderr,
        )
        return 1
    print(f"OK  custom.img SHA-256 verified ({len(custom_bytes)} B): {custom_sha}")

    os.makedirs(out_dir, exist_ok=True)
    with zipfile.ZipFile(io.BytesIO(custom_bytes), "r") as cz:
        names = {os.path.basename(n): n for n in cz.namelist()}
        for fname, (exp_size, exp_sha) in EXPECTED_FILES.items():
            if fname not in names:
                print(f"ERROR: {fname} not found inside custom.img", file=sys.stderr)
                return 1
            blob = cz.read(names[fname])
            got_sha = hashlib.sha256(blob).hexdigest()
            if len(blob) != exp_size or got_sha != exp_sha:
                print(
                    f"ERROR: {fname} mismatch: len={len(blob)} (expected {exp_size}), "
                    f"sha256={got_sha} (expected {exp_sha})",
                    file=sys.stderr,
                )
                return 1
            dst = os.path.join(out_dir, fname)
            with open(dst, "wb") as fp:
                fp.write(blob)
            print(f"OK  extracted {dst} ({len(blob)} B, sha256={got_sha})")
    return 0


if __name__ == "__main__":
    sys.exit(main())

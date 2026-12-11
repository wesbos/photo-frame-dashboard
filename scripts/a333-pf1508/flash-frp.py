#!/usr/bin/env python3
"""Guarded frp write/revert and stock oem unlock via live RAM-staged fastboot.

Usage:
  python3 scripts/a333-pf1508/flash-frp.py flash-frp          # 0x00 -> 0x01 (verifies before & after)
  python3 scripts/a333-pf1508/flash-frp.py revert-frp         # Undo: 0x01 -> 0x00 (verifies before & after)
  python3 scripts/a333-pf1508/flash-frp.py reboot-and-unlock  # Reboot to unmodified stock fastboot & run oem unlock

ONLY run after explicit user approval!
"""
import hashlib
import os
import sys
import time

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(os.path.dirname(SCRIPT_DIR))
sys.path.insert(0, SCRIPT_DIR)

EXPECTED_FRP_UNLOCK_SHA256 = "40f5b680536bd76753b2d919793e6366955fb4380efebfa541ded2d229a4f50f"
EXPECTED_FRP_ZERO_SHA256 = "07854d2fef297a06ba81685e660c332de36d5d18d546927d30daad6d7fda1541"
EXPECTED_FRP_LOCKED_STATE = "798800:400:00:0:1"
EXPECTED_FRP_UNLOCKED_STATE = "798800:400:01:1:1"


def read_pkt(ep_in, timeout=15000):
    hdr = bytes(ep_in.read(64, timeout))
    return hdr[:4].decode("ascii", "replace"), hdr[4:].decode("utf-8", "replace").rstrip("\x00\r\n")


def fastboot_download_and_flash(dev_eps, part: str, data: bytes):
    dev, itf, ep_out, ep_in = dev_eps
    cmd_str = f"download:{len(data):08x}"
    ep_out.write(cmd_str.encode(), 5000)
    st, msg = read_pkt(ep_in, 5000)
    print(f"  {cmd_str} -> {st}: {msg}")
    if st != "DATA":
        raise RuntimeError(f"Expected DATA, got {st}:{msg}")

    chunk = 16384
    for off in range(0, len(data), chunk):
        ep_out.write(data[off:off + chunk], 10000)
    st, msg = read_pkt(ep_in, 15000)
    print(f"  download payload ({len(data)} B) -> {st}: {msg}")
    if st != "OKAY":
        raise RuntimeError(f"Download failed: {st}:{msg}")

    ep_out.write(f"flash:{part}".encode(), 5000)
    st, msg = read_pkt(ep_in, 30000)
    print(f"  flash:{part} -> {st}: {msg}")
    if st != "OKAY":
        raise RuntimeError(f"Flash failed: {st}:{msg}")


def load_verified_frp(path: str, expected_sha: str) -> bytes:
    with open(path, "rb") as fp:
        data = fp.read()
    got_sha = hashlib.sha256(data).hexdigest()
    if len(data) != 0x80000 or got_sha != expected_sha:
        raise ValueError(
            f"{path} mismatch: len={len(data)} (expected {0x80000}), "
            f"sha256={got_sha} (expected {expected_sha})"
        )
    return data


def guarded_write_frp(data: bytes, expected_before: str, expected_after: str):
    import fb

    dev_eps = fb.open_dev()
    if dev_eps is None:
        raise RuntimeError("Fastboot device 1f3a:1010 not found")
    st, before = fb.cmd(dev_eps, "getvar:partition-type:frp")
    print(f"Before write: getvar:partition-type:frp -> {st}: {before}")
    if st != "OKAY" or before != expected_before:
        raise RuntimeError(
            f"Refusing write: frp state {before!r} != expected {expected_before!r}"
        )
    fastboot_download_and_flash(dev_eps, "frp", data)
    st, after = fb.cmd(dev_eps, "getvar:partition-type:frp")
    print(f"After write:  getvar:partition-type:frp -> {st}: {after}")
    if st != "OKAY" or after != expected_after:
        raise RuntimeError(
            f"Readback verification failed: got {after!r}, expected {expected_after!r}"
        )


def reboot_and_unlock():
    import fb

    dev_eps = fb.open_dev()
    if dev_eps is None:
        raise RuntimeError("Fastboot device 1f3a:1010 not found")
    dev, itf, ep_out, ep_in = dev_eps
    print("Sending reboot-bootloader to enter 100% unmodified stock fastboot...")
    ep_out.write(b"reboot-bootloader", 5000)
    try:
        st, msg = read_pkt(ep_in, 3000)
        print(f"  reboot-bootloader -> {st}: {msg}")
    except Exception as exc:
        print(f"  reboot-bootloader sent ({exc})")
    time.sleep(3.0)
    print("Polling for unmodified stock fastboot (1f3a:1010) for up to 20s...")
    deadline = time.time() + 20.0
    dev_eps2 = None
    while time.time() < deadline:
        time.sleep(0.5)
        try:
            dev_eps2 = fb.open_dev()
            if dev_eps2 is not None:
                break
        except Exception:
            pass
    if dev_eps2 is None:
        raise RuntimeError("Stock fastboot 1f3a:1010 did not re-enumerate")
    dev2, itf2, ep_out2, ep_in2 = dev_eps2
    ep_out2.write(b"getvar:version", 5000)
    st_chk, msg_chk = read_pkt(ep_in2, 5000)
    print(f"Stock fastboot check getvar:version -> {st_chk}: {msg_chk}")
    print("Running official stock 'oem unlock' (wipes userdata + writes OP-TEE secure_storage)...")
    ep_out2.write(b"oem unlock", 5000)
    st_u, msg_u = read_pkt(ep_in2, 60000)
    print(f"  oem unlock -> {st_u}: {msg_u}")
    if st_u != "OKAY":
        raise RuntimeError(f"oem unlock failed: {st_u}:{msg_u}")
    ep_out2.write(b"getvar:version", 5000)
    st_post, msg_post = read_pkt(ep_in2, 5000)
    print(f"Post-unlock check getvar:version -> {st_post}: {msg_post}")
    if st_post != "OKAY":
        raise RuntimeError(f"Post-unlock getvar:version failed: {st_post}:{msg_post}")


def main():
    action = sys.argv[1] if len(sys.argv) > 1 else ""
    work_dir = os.environ.get("PF1508_DIR", os.path.join(REPO_ROOT, "diagnostics/pf1508"))
    build_dir = os.path.join(work_dir, "build")

    if action == "flash-frp":
        data = load_verified_frp(os.path.join(build_dir, "frp-unlock.bin"), EXPECTED_FRP_UNLOCK_SHA256)
        guarded_write_frp(data, EXPECTED_FRP_LOCKED_STATE, EXPECTED_FRP_UNLOCKED_STATE)
        print("VERIFIED: frp byte 511 is now 0x01 (nonzero=1, LBA 0x798bff).")
        return 0
    if action == "revert-frp":
        data = load_verified_frp(os.path.join(build_dir, "frp-zero.bin"), EXPECTED_FRP_ZERO_SHA256)
        guarded_write_frp(data, EXPECTED_FRP_UNLOCKED_STATE, EXPECTED_FRP_LOCKED_STATE)
        print("VERIFIED: frp reverted to all zeros (byte 511 = 0x00, nonzero=0).")
        return 0
    if action == "reboot-and-unlock":
        reboot_and_unlock()
        return 0
    print("Usage: flash-frp.py <flash-frp | revert-frp | reboot-and-unlock>", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())

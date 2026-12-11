#!/usr/bin/env bash
# Build the PF1508 FEL/U-Boot assembly helpers and deterministic helper images
# into diagnostics/pf1508/build/ (ignored by .gitignore). No binaries are committed.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
OUT_DIR="${1:-$REPO_ROOT/diagnostics/pf1508/build}"
CROSS="${CROSS_COMPILE:-arm-none-eabi-}"

for tool in "${CROSS}as" "${CROSS}ld" "${CROSS}objcopy" python3; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "Missing required tool: $tool" >&2
    exit 1
  fi
done

mkdir -p "$OUT_DIR"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

# 1. Stock V0.72900 returning FEL trampoline (500 B)
"${CROSS}as" -mcpu=cortex-a53 -o "$TMP_DIR/boot0-v729-trampoline.o" "$SCRIPT_DIR/boot0-v729-trampoline.S"
"${CROSS}objcopy" -O binary "$TMP_DIR/boot0-v729-trampoline.o" "$OUT_DIR/boot0-v729-trampoline.bin"

# 2. Thumb serial log capture hook (32 B)
"${CROSS}as" -mcpu=cortex-a53 -mthumb -o "$TMP_DIR/boot0-log-hook.o" "$SCRIPT_DIR/boot0-log-hook.S"
"${CROSS}objcopy" -O binary "$TMP_DIR/boot0-log-hook.o" "$OUT_DIR/boot0-log-hook.bin"

# 3. FEL -> U-Boot 0x4A000000 jump stub (44 B)
"${CROSS}as" -o "$TMP_DIR/fel-jump-uboot.o" "$SCRIPT_DIR/fel-jump-uboot.S"
"${CROSS}objcopy" -O binary "$TMP_DIR/fel-jump-uboot.o" "$OUT_DIR/fel-jump-uboot.bin"

# 4. Read-only frp-probe-hook (100 B; stage-stock-fastboot.py encodes Thumb-2 BL targets)
"${CROSS}as" -mcpu=cortex-a53 -mthumb -o "$TMP_DIR/frp-probe-hook.o" "$SCRIPT_DIR/frp-probe-hook.S"
"${CROSS}ld" -Ttext=0x4a003854 \
  --defsym sunxi_flash_read=0x4a04c6ed \
  --defsym uboot_sprintf=0x4a066c7d \
  -o "$TMP_DIR/frp-probe-hook.elf" "$TMP_DIR/frp-probe-hook.o"
"${CROSS}objcopy" -O binary "$TMP_DIR/frp-probe-hook.elf" "$OUT_DIR/frp-probe-hook.bin"

# 5. Deterministic 512 KiB frp images (unlock and revert) + 4 KiB AVB2 vbmeta-disabled.img
python3 - "$OUT_DIR" <<'PY'
import hashlib, os, struct, sys

out_dir = sys.argv[1]

frp_unlock = bytearray(0x80000)
frp_unlock[-1] = 1
with open(os.path.join(out_dir, "frp-unlock.bin"), "wb") as f:
    f.write(frp_unlock)

frp_zero = bytes(0x80000)
with open(os.path.join(out_dir, "frp-zero.bin"), "wb") as f:
    f.write(frp_zero)

# AVB2 empty vbmeta header with flags=3 (HASHTREE_DISABLED | VERIFICATION_DISABLED)
vbmeta = bytearray(4096)
vbmeta[0:4] = b"AVB0"
struct.pack_into(">II", vbmeta, 4, 1, 0)         # required_libavb_version 1.0
struct.pack_into(">I", vbmeta, 0x78, 3)          # flags = 3
vbmeta[0x80:0x80 + 13] = b"avbtool 1.2.0"
with open(os.path.join(out_dir, "vbmeta-disabled.img"), "wb") as f:
    f.write(vbmeta)

expected = {
    "boot0-v729-trampoline.bin": (500, "9edfdd8df1af67e9b8fcfe00f76a918dd2ad52a890d366c4adb2a9d7464a8268"),
    "boot0-log-hook.bin": (32, "4eb763fb392644eef5b792800b3e9268d392651a5b49d0c9533314c1d0144bb1"),
    "fel-jump-uboot.bin": (44, "0bb4e362d082f97bd53bca4bb7797ad6bb16faa3533894d508858a2e8faac79f"),
    "frp-probe-hook.bin": (100, "e198dba01a52d174d20c44ea1221e66c333448d8f393f99c26ed5902123406ad"),
    "frp-unlock.bin": (524288, "40f5b680536bd76753b2d919793e6366955fb4380efebfa541ded2d229a4f50f"),
    "frp-zero.bin": (524288, "07854d2fef297a06ba81685e660c332de36d5d18d546927d30daad6d7fda1541"),
    "vbmeta-disabled.img": (4096, "3e679bb0b8b2e6fb5d94d8316846b7459eead2209cee8f038cbbdda8c6483750"),
}

for name, (exp_size, exp_sha) in expected.items():
    data = open(os.path.join(out_dir, name), "rb").read()
    got_sha = hashlib.sha256(data).hexdigest()
    assert len(data) == exp_size, f"{name}: size {len(data)} != {exp_size}"
    if got_sha != exp_sha:
        print(f"NOTE: {name} built ({len(data)} B, sha256={got_sha}; reference={exp_sha})")
    else:
        print(f"OK  {name:28s} {len(data):7d} B  {got_sha}")
PY

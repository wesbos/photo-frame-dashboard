# PF1508 (Allwinner A333 / `sun65iw1p1`) USB Bootloader Unlock Scripts

Source-only host tools and ARM/Thumb-2 assembly helpers to unlock the bootloader on a matching
PF1508 frame (`YHK.F-null-A333-1506-D2048-C2-V10-PF1508-OS.0.20260725`, `ro.boot.dramfreq=936`,
`ro.boot.dramsize=2048`, `ro.boot.dram_para_select=4`) 100% over USB with no soldering.

See [`docs/allwinner-a333-pf1508-lineageos.md`](../../docs/allwinner-a333-pf1508-lineageos.md) for
the full guide, hardware checks, safety notices, and LineageOS GSI installation steps.

## Files

| File | Role |
| --- | --- |
| `extract-ota-boot.py` | Extracts and SHA-256-verifies stock `boot0_sdcard.fex` and `u-boot.fex` locally from the pinned vendor OTA zip into `diagnostics/pf1508/stock/` (no network calls) |
| `build-helpers.sh` | Assembles the four `.S` helpers and generates deterministic `frp-unlock.bin`, `frp-zero.bin`, and `vbmeta-disabled.img` into `diagnostics/pf1508/build/` |
| `boot0-v729-trampoline.S` | Returning ARM FEL trampoline that masks BROM IRQs (`cpsid if`), backs up `0x45800..0x46000`, relocates `boot0` to `0x44000`, enables CP10/CP11 with `ISB`, runs stock `V0.72900` `init_DRAM`, restores BROM state, and returns to FEL |
| `boot0-log-hook.S` | Thumb `serial_putc` hook capturing `boot0` console output into SRAM `0x64000` (no UART needed) |
| `fel-jump-uboot.S` | Cache-sync + `cpsid if` jump stub from FEL scratchpad `0x69000` to DRAM `0x4A000000` |
| `frp-probe-hook.S` | Read-only Thumb-2 hook on `getvar:partition-type:<name>` returning `<start_hex>:<size_hex>:<byte511_hex>:<nonzero_hex>:<read_ret>` |
| `pyfel.py` | Pure-Python `pyusb` FEL client (`1f3a:efe8`) |
| `fb.py` | Pure-Python `pyusb` fastboot client (`1f3a:1010`) |
| `run-boot0-v729-dram.py` | Verifies `boot0_sdcard.fex` SHA-256 and runs chunked (16 KiB) RAM-only DRAM init (`dry`, `nodst`, `full`) |
| `stage-stock-fastboot.py` | Verifies `u-boot.fex` SHA-256 and all 8 patch sites, stages read-only RAM U-Boot to `0x4A000000` with SHA-256 readback (`stage`), and boots USB fastboot (`exec`) |
| `flash-frp.py` | Guarded `frp` write (`flash-frp`), guarded undo (`revert-frp`), and unmodified stock bootloader `oem unlock` (`reboot-and-unlock`) |
| `test_pf1508_unlock.py` | Host-only unit tests (`python3 scripts/a333-pf1508/test_pf1508_unlock.py -v`) |

## Safety guards built into the scripts

- No vendor binaries or prebuilt blobs are committed; `extract-ota-boot.py` and `build-helpers.sh`
  write only into the ignored `diagnostics/pf1508/` tree (overrideable via `PF1508_DIR`).
- No script makes network connections.
- `run-boot0-v729-dram.py` refuses any `boot0_sdcard.fex` whose SHA-256 does not match
  `79c814c4c579bdf3b3d9f7b84b73b83bd554ba9c363a391b2e875508ab6ee38f`, or any FEL target other than
  chip `0x00191900` / scratchpad `0x00069000`.
- `stage-stock-fastboot.py` refuses any `u-boot.fex` whose SHA-256 does not match
  `7f7279e01af42ee76d9f1307b61372d0da18fdd40130eb18957d1830450d2382`, checks expected bytes at every
  patch site, verifies the DRAM upload by SHA-256 readback, and NOPs all automatic eMMC-writing
  functions during `exec`.
- `flash-frp.py flash-frp` refuses to write unless live `getvar:partition-type:frp` reports
  `798800:400:00:0:1` (exact LBA, 512 KiB size, last sector all zeros) and checks that readback
  after flashing equals `798800:400:01:1:1`. `flash-frp.py revert-frp` enforces the inverse guard.

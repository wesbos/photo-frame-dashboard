# uhale-loader-cleanup: remove the SystemUI loader, box the frame in

Tools for [the cleanup guide](../../docs/uhale-systemui-loader-cleanup.md). Read the guide first:
it says which frames this is for, the order of the steps and how to undo each one. These
tools write to `/system`. Use them only on a frame whose fingerprint and library hash you have
matched, with a verified backup, and with the owner's approval for each write.

| File | Runs on | What it does |
| --- | --- | --- |
| `uhale-cleanup.sh` | computer (bash, macOS or Linux) | Drives everything over root USB ADB: `check` (read-only), `stage`, `stub`, `guard`, `firewall`, `egress`. Every write needs `-f FINGERPRINT` and a typed `write` |
| `make-stub-so.py` | computer | Writes the empty ARM library (no code, no compiler needed) |
| `art-stub-test.py`, `art-test/` | computer + frame | Runs a test double of the loader class on the frame's own ART and linker, as the shell user, without touching `/system` |
| `device/stub-swap.sh` | frame, as root | Swaps the library for the stub and back, with hash and metadata checks |
| `device/guard.sh`, `device/50-boot-guard.sh` | frame, as root | Boot guard: undoes a `/system` change by itself if the next boot does not complete |
| `device/guard-sim-bootfail.sh`, `device/guard-test-undo.sh` | frame, as root | Test only: a simulated failed boot and a harmless undo, to prove the guard on your frame |
| `device/oem-iptables-init.sh` | frame (netd, at boot) | Egress firewall: LAN, multicast and NTP only |
| `device/firewall-install.sh` | frame, as root | Load the rules live, or install and remove the boot hook |
| `device/egress-check.sh` | frame, as root | LAN works, internet does not, and the reject rule counted it |
| `device/common.sh` | frame | Shared functions for the device scripts |
| `test-make-stub-so.py`, `test-offline.sh` | computer | Offline tests (no frame) |

`stage` copies the device scripts, the stub and the original library into
`/data/local/uhale-cleanup` on the frame. It is created by root with mode `0700`, so nothing
root runs or copies comes from the shell-writable `/data/local/tmp`. Every copy is read back
and compared by SHA-256 on the computer. The original library is also saved on the computer in
`backups/uhale-loader/` (ignored by git).

## Tests

```sh
python3 scripts/uhale-loader-cleanup/test-make-stub-so.py   # ELF structure, readelf, pinned bytes
bash scripts/uhale-loader-cleanup/test-offline.sh           # device scripts and uhale-cleanup.sh
```

`test-offline.sh` runs the device scripts against a fake `/system` and `/data` with stand-ins
for `mount`, `chcon`, `iptables`, `ps` and `adb`. It checks the refusals (wrong payload, unknown
live file, wrong fingerprint, no typed confirmation, someone else's file in the way) as well as
the normal path. It cannot test Android's mount, SELinux, netd, linker or ART. Those were
checked only on the unit in the guide, with the earlier versions of these scripts.

`art-stub-test.py` needs a frame, a JDK and the Android build-tools (`d8`), as for building the
kiosk.

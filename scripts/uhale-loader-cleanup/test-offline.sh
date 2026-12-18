#!/usr/bin/env bash
# Offline tests for the device scripts and uhale-cleanup.sh. No frame is used.
#
# Builds a fake frame under a scratch directory (a fake /system, /data and /proc/mounts) and
# puts small stand-ins for Android commands first on PATH (mount, chcon, getprop, iptables,
# ps, adb, ...). The device scripts run with UHALE_TEST_ROOT pointing at the fake root, under
# dash when it is installed (close to Android's mksh). The host script runs against a fake adb
# that maps /system, /data and /proc into the fake root; its typed confirmations are answered
# through util-linux `script` (Linux only; that part is skipped elsewhere).
#
# What this does NOT test: Android's real mount, SELinux, netd, linker, ART, toolbox ls/ps
# output, SuperSU's su.d runner, or anything about a real frame. See the guide.
#
# Run: bash scripts/uhale-loader-cleanup/test-offline.sh        Last line: ALL PASSED | N FAILED
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
SH=$(command -v dash || command -v sh)
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
FAILS=0
PASSES=0
LAN=192.0.2.10
FP="TEST/si006asb/sp7731g_1h10:6.0/MRA58K/TEST:user/release-keys"
LIBREL=system/priv-app/SystemUI/lib/arm/libeasy.so

pass() { PASSES=$((PASSES + 1)); printf 'ok   %s\n' "$1"; }
fail() { FAILS=$((FAILS + 1)); printf 'FAIL %s\n' "$1"; [ -n "${2:-}" ] && printf '%s\n' "$2" | sed 's/^/     | /'; return 0; }
expect() {  # expect NAME CONDITION_COMMAND...  (uses $OUT for context)
  local name=$1; shift
  if "$@"; then pass "$name"; else fail "$name" "${OUT:-}"; fi
}
last() { printf '%s\n' "$OUT" | awk 'NF{l=$0} END{print l}'; }
lastis() { case "$(last)" in $1) return 0 ;; esac; return 1; }
sha() { sha256sum "$1" | cut -d' ' -f1; }
md5() { md5sum "$1" | cut -d' ' -f1; }

shim() {  # shim NAME BODY: write an executable stand-in into the fake PATH
  printf '#!/bin/sh\nT=%s\nR=%s\n%s\n' "$T" "$R" "$2" > "$BIN/$1"
  chmod 755 "$BIN/$1"
}

fresh() {  # a new fake frame in $T; the original library holds made-up bytes
  T="$WORK/case$((PASSES + FAILS))-$RANDOM"
  R=$T/root
  BIN=$T/bin
  mkdir -p "$R/system/priv-app/SystemUI/lib/arm" "$R/system/bin" "$R/system/etc" "$R/data/local" \
    "$R/proc" "$R/dev" "$BIN" "$T/props" "$T/flags"
  awk 'BEGIN { for (i = 0; i < 4000; i++) printf "%c", (i * 7 + 3) % 251 }' > "$R/$LIBREL"
  echo "/dev/block/platform/by-name/system /system ext4 ro,seclabel,relatime 0 0" > "$R/proc/mounts"
  echo 1 > "$T/props/sys.boot_completed"
  echo running > "$T/props/init.svc.daemonsu"
  echo "$FP" > "$T/props/ro.build.fingerprint"
  echo 0 > "$T/props/captive_portal_detection_enabled"
  echo 1000 > "$T/sysui_pid"
  echo 0 > "$T/rejects"
  shim mount 'echo "mount $*" >> $T/calls
case "$*" in
  *remount,ro*) [ -f $T/flags/mount_busy ] && exit 1; sed -i "s# /system ext4 r[ow],# /system ext4 ro,#" $R/proc/mounts ;;
  *remount,rw*) sed -i "s# /system ext4 r[ow],# /system ext4 rw,#" $R/proc/mounts ;;
esac
exit 0'
  shim chcon '[ -f $T/flags/chcon_fail ] && exit 1; echo "chcon $*" >> $T/calls'
  shim chown 'echo "chown $*" >> $T/calls'
  shim getprop 'cat $T/props/$1 2>/dev/null; exit 0'
  shim reboot 'echo reboot >> $T/calls'
  shim sleep 'exit 0'
  shim id 'echo "uid=0(root) gid=0(root) context=u:r:su:s0"'
  shim getenforce 'echo Enforcing'
  shim pm 'echo "package:com.example.payload  installer=com.android.systemui"'
  shim settings 'cat $T/props/$3 2>/dev/null'
  shim logcat 'echo "W/art: No implementation found for int org.b.c.lib.MainLib.nativeInit() (tried Java_org_b_c_lib_MainLib_nativeInit)"'
  shim ps 'echo "USER PID PPID VSIZE RSS WCHAN PC NAME"; echo "u0_a12 $(cat $T/sysui_pid) 1 0 0 0 0 S com.android.systemui"'
  # Never the shell's own kill: the fake adb below maps a device "kill" to this stand-in.
  shim fakekill 'echo $(( $(cat $T/sysui_pid) + 100 )) > $T/sysui_pid; echo "kill $*" >> $T/calls'
  local ipt='case "$0" in *ip6tables) f=$T/rules_v6 ;; *) f=$T/rules_v4 ;; esac
echo "$(basename $0) $*" >> $T/calls
case "$*" in
  *" -F oem_out"*) : > $f ;;
  *" -A oem_out"*)
    for p in $(cat $T/flags/fail_rule 2>/dev/null); do case "$*" in *"$p"*) exit 1 ;; esac; done
    shift 1; echo "$*" >> $f ;;
  *" -S oem_out"*) echo "-N oem_out"; cat $f 2>/dev/null ;;
  *" -L oem_out"*) echo "Chain oem_out (1 references)"; echo "    pkts bytes target prot opt in out source destination"
    echo "    $(cat $T/rejects) 0 REJECT all -- * * 0.0.0.0/0 0.0.0.0/0 reject-with icmp-port-unreachable" ;;
esac
exit 0'
  shim iptables "$ipt"
  shim ip6tables "$ipt"
  cp "$BIN/iptables" "$R/system/bin/iptables"
  cp "$BIN/ip6tables" "$R/system/bin/ip6tables"
  printf '#!/bin/sh\nshift\nexec "$@"\n' > "$R/system/bin/timeout"
  chmod 755 "$R/system/bin/timeout"
  shim ping '[ -f $T/flags/internet_open ] && exit 0; echo $(( $(cat $T/rejects) + 1 )) > $T/rejects; exit 1'
  shim nc 'host=$3
[ "$host" = '"$LAN"' ] && { [ -f $T/flags/lan_down ] && exit 1; exit 0; }
[ -f $T/flags/internet_open ] && exit 0
echo $(( $(cat $T/rejects) + 1 )) > $T/rejects; exit 1'
  PATH_DEV="$BIN:$PATH"
}

stage_device() {  # what "uhale-cleanup.sh stage" leaves on the frame, made directly
  local s=$R/data/local/uhale-cleanup
  mkdir -m 700 "$s"
  cp "$HERE"/device/*.sh "$s/"
  python3 -I -B "$HERE/make-stub-so.py" libeasy.so "$s/stub.so" >/dev/null
  cp "$R/$LIBREL" "$s/orig.so"
  printf 'LIB=/%s\nORIG_SHA256=%s\nORIG_MD5=%s\nSTUB_SHA256=%s\nSTUB_MD5=%s\n' "$LIBREL" \
    "$(sha "$s/orig.so")" "$(md5 "$s/orig.so")" "$(sha "$s/stub.so")" "$(md5 "$s/stub.so")" > "$s/stub.conf"
  ORIG_SHA=$(sha "$s/orig.so")
  STUB_SHA=$(sha "$s/stub.so")
}

dev() {  # dev SCRIPT ARGS...: run a staged device script on the fake frame
  OUT="$(PATH="$PATH_DEV" UHALE_TEST_ROOT="$R" "$SH" "$R/data/local/uhale-cleanup/$1" "${@:2}" 2>&1)"
}

livesha() { sha "$R/$LIBREL"; }

echo "== stub-swap.sh (device side, $SH)"
fresh; stage_device
dev stub-swap.sh status
expect "status reports the original" eval 'lastis STUB_STATUS && printf "%s" "$OUT" | grep -q ": original,"'
dev stub-swap.sh apply
expect "apply swaps in the stub" eval 'lastis "STUB_OK stub" && [ "$(livesha)" = "$STUB_SHA" ]'
expect "apply leaves no .new or hold file" eval '[ ! -e "$R/$LIBREL.new" ] && [ ! -e "$R/system/.uhale_rw_hold" ]'
expect "apply remounted rw, then ro" eval 'grep -q "remount,rw /system" "$T/calls" && grep -q "remount,ro /system" "$T/calls"'
expect "apply set owner, mode and label" eval 'grep -q "chcon u:object_r:system_file:s0" "$T/calls" && [ "$(stat -c %a "$R/$LIBREL")" = 644 ]'
dev stub-swap.sh apply
expect "apply twice is a no-op" lastis STUB_ALREADY
dev stub-swap.sh undo
expect "undo restores the original" eval 'lastis "STUB_OK original" && [ "$(livesha)" = "$ORIG_SHA" ]'
dev stub-swap.sh ro
expect "ro succeeds when not busy" lastis STUB_RO_OK
touch "$T/flags/mount_busy"
dev stub-swap.sh ro
expect "ro reports busy" lastis "STUB_STOP*"
rm -f "$T/flags/mount_busy"

fresh; stage_device
printf 'x' >> "$R/data/local/uhale-cleanup/stub.so"
dev stub-swap.sh apply
expect "a changed payload is refused, live file untouched" eval 'lastis "STUB_STOP*" && [ "$(livesha)" = "$ORIG_SHA" ]'

fresh; stage_device
printf 'unexpected' > "$R/$LIBREL"
dev stub-swap.sh apply
expect "an unknown live library is refused and kept" eval 'lastis "STUB_STOP*" && [ "$(cat "$R/$LIBREL")" = unexpected ]'

fresh; stage_device
touch "$T/flags/chcon_fail"
dev stub-swap.sh apply
expect "a failed label change stops, cleans up, keeps the original" eval 'lastis "STUB_STOP*" && [ ! -e "$R/$LIBREL.new" ] && [ "$(livesha)" = "$ORIG_SHA" ]'

fresh; stage_device
sed -i 's#^LIB=.*#LIB=/system/lib/libc.so#' "$R/data/local/uhale-cleanup/stub.conf"
dev stub-swap.sh apply
expect "a library outside SystemUI is refused" lastis "STUB_STOP*"

fresh; stage_device
chmod 755 "$R/data/local/uhale-cleanup"
dev stub-swap.sh apply
expect "a staging directory others can enter is refused" eval 'lastis "STUB_STOP*" && [ "$(livesha)" = "$ORIG_SHA" ]'

REAL_LS=$(command -v ls)
fresh; stage_device
shim ls 'case "$*" in "-ld "*/data/local/uhale-cleanup) set -- $('"$REAL_LS"' -ld "$2"); echo "$1 $2 shell $4 $5 $6 $7 $8 $9" ;; *) exec '"$REAL_LS"' "$@" ;; esac'
dev stub-swap.sh apply
expect "a staging directory root does not own is refused" eval 'lastis "STUB_STOP*" && printf "%s" "$OUT" | grep -q "owned by root" && [ "$(livesha)" = "$ORIG_SHA" ]'

fresh; stage_device
shim ls 'case "$*" in "-ld "*) set -- $('"$REAL_LS"' -ld "$2"); echo "$1 $3 $4 2026-11-27 12:00 $2" ;; *) exec '"$REAL_LS"' "$@" ;; esac'
dev stub-swap.sh apply
expect "the owner check reads old toolbox ls output (no link count)" eval 'lastis "STUB_OK stub" && [ "$(livesha)" = "$STUB_SHA" ]'

fresh; stage_device
shim sha256sum 'echo broken'
dev stub-swap.sh apply
expect "MD5 fallback works when no sha256sum works" eval 'lastis "STUB_OK stub" && printf "%s" "$OUT" | grep -q " md5="'
dev stub-swap.sh undo
expect "MD5 fallback undo works" eval 'lastis "STUB_OK original" && [ "$(livesha)" = "$ORIG_SHA" ]'

echo "== guard.sh and 50-boot-guard.sh"
fresh; stage_device
dev guard.sh install
expect "install puts the guard in su.d, mode 700" eval 'lastis GUARD_INSTALL_OK && [ "$(stat -c %a "$R/system/su.d/50-boot-guard.sh")" = 700 ]'
dev guard.sh install
expect "install twice is fine" lastis GUARD_INSTALL_OK
for bad in "abc" "30"; do
  dev guard.sh arm test "$bad" true
  expect "arm refuses limit '$bad'" lastis "GUARD_STOP*"
done
dev guard.sh arm test 120
expect "arm refuses a missing undo command" lastis "GUARD_STOP*"
QARG="it's \$(touch $T/pwned2)"
dev guard.sh arm quoting 90 printf '%s|' "a b;touch $T/pwned" "$QARG"
expect "arm stores each undo argument as one word and runs none of it" eval 'lastis GUARD_ARMED && [ "$("$SH" "$R/data/local/guard/undo.sh")" = "a b;touch $T/pwned|$QARG|" ] && [ ! -e "$T/pwned" ] && [ ! -e "$T/pwned2" ]'
dev guard.sh arm guard-test 90 sh "$R/data/local/uhale-cleanup/guard-test-undo.sh"
expect "arm with a valid undo" lastis GUARD_ARMED
boot() { PATH="$PATH_DEV" UHALE_TEST_ROOT="$R" "$SH" "$R/system/su.d/50-boot-guard.sh"; sleep_real 1; }
sleep_real() { command sleep "$@"; }
waitlog() { local i; for i in $(seq 1 50); do grep -q "$1" "$R/data/local/guard/guard.log" 2>/dev/null && return 0; command sleep 0.1; done; return 1; }
boot
expect "boot that completes: nothing to do, still armed" eval 'waitlog "nothing to do" && [ -f "$R/data/local/guard/armed" ]'
boot
expect "a second run in the same boot does nothing" eval '[ "$(grep -c "boot with guard armed" "$R/data/local/guard/guard.log")" = 1 ]'
rmdir "$R/dev/.uhale-boot-guard.lock"; echo 0 > "$T/props/sys.boot_completed"
boot
expect "failed boot: undo ran, /system written, reboot, fired" eval 'waitlog "rebooting" && grep -q "/system wrote" "$R/data/local/guard/undo_ran" && grep -q reboot "$T/calls" && [ -f "$R/data/local/guard/fired" ] && [ ! -f "$R/data/local/guard/armed" ]'
expect "the test undo leaves no marker in /system" test ! -e "$R/system/etc/uhale-guard-test"
dev guard.sh arm again 90 true
echo 2 > "$R/data/local/guard/tries"
rmdir "$R/dev/.uhale-boot-guard.lock"; : > "$T/calls"
boot
expect "after two tries it gives up without a reboot" eval 'waitlog "giving up" && ! grep -q reboot "$T/calls"'
dev guard.sh uninstall
expect "uninstall removes the guard and the su.d it created" eval 'lastis GUARD_UNINSTALL_OK && [ ! -e "$R/system/su.d" ]'
fresh; stage_device
mkdir -p "$R/system/su.d"; echo "someone else" > "$R/system/su.d/50-boot-guard.sh"
dev guard.sh install
expect "install does not overwrite a different file" eval 'lastis "GUARD_STOP*" && [ "$(cat "$R/system/su.d/50-boot-guard.sh")" = "someone else" ]'

echo "== oem-iptables-init.sh and firewall-install.sh"
fresh; stage_device
PATH="$PATH_DEV" UHALE_TEST_ROOT="$R" "$SH" "$HERE/device/oem-iptables-init.sh"
expect "all rules in: 9 IPv4 and 5 IPv6, REJECT last" eval '[ "$(wc -l < "$T/rules_v4")" = 9 ] && [ "$(wc -l < "$T/rules_v6")" = 5 ] && tail -n1 "$T/rules_v4" | grep -q REJECT && tail -n1 "$T/rules_v6" | grep -q REJECT'
echo "fc00::/7" > "$T/flags/fail_rule"
PATH="$PATH_DEV" UHALE_TEST_ROOT="$R" "$SH" "$HERE/device/oem-iptables-init.sh"
expect "one failed rule: fails open (both chains empty)" eval '[ ! -s "$T/rules_v4" ] && [ ! -s "$T/rules_v6" ]'
rm -f "$T/flags/fail_rule"
dev firewall-install.sh on
expect "on installs an identical hook" eval 'lastis FW_INSTALL_OK && cmp -s "$R/system/bin/oem-iptables-init.sh" "$HERE/device/oem-iptables-init.sh"'
dev firewall-install.sh on
expect "on twice is a no-op" lastis FW_ALREADY
dev firewall-install.sh off
expect "off removes it" eval 'lastis FW_REMOVED_OK && [ ! -e "$R/system/bin/oem-iptables-init.sh" ]'
echo "vendor hook" > "$R/system/bin/oem-iptables-init.sh"
dev firewall-install.sh on
expect "on refuses to replace another hook" eval 'lastis "FW_STOP*" && [ "$(cat "$R/system/bin/oem-iptables-init.sh")" = "vendor hook" ]'
dev firewall-install.sh off
expect "off refuses to remove another hook" eval 'lastis "FW_STOP*" && [ -e "$R/system/bin/oem-iptables-init.sh" ]'

echo "== egress-check.sh"
fresh; stage_device
PATH="$PATH_DEV" UHALE_TEST_ROOT="$R" "$SH" "$HERE/device/oem-iptables-init.sh"
cp "$HERE/device/oem-iptables-init.sh" "$R/system/bin/"
dev egress-check.sh "$LAN" 8123
expect "boxed in: EGRESS_OK" lastis EGRESS_OK
touch "$T/flags/internet_open"
dev egress-check.sh "$LAN" 8123
expect "open internet: EGRESS_FAIL" lastis EGRESS_FAIL
rm -f "$T/flags/internet_open"; echo 1 > "$T/props/captive_portal_detection_enabled"
dev egress-check.sh "$LAN" 8123
expect "captive check on: EGRESS_FAIL" lastis EGRESS_FAIL
echo 0 > "$T/props/captive_portal_detection_enabled"; touch "$T/flags/lan_down"
dev egress-check.sh "$LAN" 8123
expect "no positive control: inconclusive" lastis "EGRESS_INCONCLUSIVE*"
dev egress-check.sh "not-an-ip" 8123
expect "bad arguments: inconclusive" lastis "EGRESS_INCONCLUSIVE*"

echo "== uhale-cleanup.sh (host side, fake adb)"
if ! script --version 2>/dev/null | grep -q util-linux; then
  echo "skipped: needs util-linux script (Linux)"
else
  fresh
  cat > "$BIN/adb" <<EOF
#!/usr/bin/env bash
# Fake adb: maps /system, /data, /proc and /dev into the fake root.
R=$R
while [ \$# -gt 0 ]; do case "\$1" in -d|-e) shift ;; -s) shift 2 ;; *) break ;; esac; done
rw() { sed -E "s#(^|[ '\"=])/(data|system|proc|dev)/#\\1\$R/\\2/#g"; }
cmd=\$1; shift
case "\$cmd" in
  get-state) echo device ;;
  push) cp "\$1" "\$(printf '%s' "\$2" | rw)" ;;
  pull) cp "\$(printf '%s' "\$1" | rw)" "\$2" ;;
  shell) c=\$(printf '%s' "\$*" | rw)
    case "\$c" in kill\ *) c="fakekill \${c#kill }" ;; *kill*) echo "fake adb: refusing \$c" >&2; exit 1 ;; esac
    UHALE_TEST_ROOT=\$R $SH -c "\$c" ;;
  *) exit 1 ;;
esac
EOF
  chmod 755 "$BIN/adb"
  export UHALE_BACKUP_DIR="$T/host-backups"
  host() {  # host ANSWER ARGS...: run the host script, typing ANSWER at its confirmation
    local answer=$1; shift
    local cmd
    printf -v cmd '%q ' bash "$HERE/uhale-cleanup.sh" "$@"
    OUT="$(printf '%s\n' "$answer" | PATH="$PATH_DEV" script -qec "$cmd" /dev/null 2>&1 | tr -d '\r')"
  }
  ORIG_SHA=$(sha "$R/$LIBREL")
  PF103_SHA=5e2c110f9fcdac7de7d6e7539e74e631cf9b039d53b0f17d055d2b18a90cf1dc   # a loader in the guide's table
  UNLISTED=--allow-unlisted-at-own-risk   # the fake library is made-up bytes, not a listed loader
  STUB_SHA=$(python3 -I -B -c 'import hashlib,importlib.util,sys
s=importlib.util.spec_from_file_location("m",sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
print(hashlib.sha256(m.build("libeasy.so")).hexdigest())' "$HERE/make-stub-so.py")
  host write check
  expect "check runs read-only and lists the library" eval 'printf "%s" "$OUT" | grep -q CHECK_DONE && printf "%s" "$OUT" | grep -q "libeasy.so sha256 $ORIG_SHA" && [ ! -e "$R/data/local/uhale-cleanup" ]'
  host write stage "/$LIBREL" "$ORIG_SHA"
  expect "stage without -f is refused" eval 'printf "%s" "$OUT" | grep -q "pass the frame" && [ ! -e "$R/data/local/uhale-cleanup" ]'
  host write -f "OTHER/fingerprint" stage "/$LIBREL" "$ORIG_SHA"
  expect "stage with the wrong fingerprint is refused" eval 'printf "%s" "$OUT" | grep -q "fingerprint is" && [ ! -e "$R/data/local/uhale-cleanup" ]'
  host write -f "$FP" stage "/$LIBREL" "$ORIG_SHA"
  expect "stage refuses a library that is not in the guide's table" eval 'printf "%s" "$OUT" | grep -q "is not a loader in the guide" && [ ! -e "$R/data/local/uhale-cleanup" ]'
  host write -f "$FP" stage "/$LIBREL" "$PF103_SHA"
  expect "a listed loader passes the table check (then the fake bytes stop it)" eval 'printf "%s" "$OUT" | grep -q "is a known loader" && printf "%s" "$OUT" | grep -q "Stop here" && [ ! -e "$R/data/local/uhale-cleanup" ]'
  echo "TEST/otherboard/other_1h10:6.0/MRA58K/TEST:user/release-keys" > "$T/props/ro.build.fingerprint"
  host write -f "TEST/otherboard/other_1h10:6.0/MRA58K/TEST:user/release-keys" stage "/$LIBREL" "$PF103_SHA"
  expect "stage refuses another board, even with a listed loader" eval 'printf "%s" "$OUT" | grep -q "does not contain si006asb" && [ ! -e "$R/data/local/uhale-cleanup" ]'
  echo "$FP" > "$T/props/ro.build.fingerprint"
  host write -f "$FP" stage "/$LIBREL" "$ORIG_SHA" --force
  expect "stage refuses an unknown option" eval 'printf "%s" "$OUT" | grep -q "usage: stage" && [ ! -e "$R/data/local/uhale-cleanup" ]'
  host write -f "$FP" stage "/$LIBREL" "0000000000000000000000000000000000000000000000000000000000000000" "$UNLISTED"
  expect "stage with the wrong library hash is refused" eval 'printf "%s" "$OUT" | grep -q "not 0000.*Stop here" && [ ! -e "$R/data/local/uhale-cleanup" ]'
  host no -f "$FP" stage "/$LIBREL" "$ORIG_SHA" "$UNLISTED"
  expect "stage without the typed answer writes nothing to the frame" eval 'printf "%s" "$OUT" | grep -q "Not confirmed" && [ ! -e "$R/data/local/uhale-cleanup" ]'
  host write -f "$FP" stage "/$LIBREL" "$ORIG_SHA" "$UNLISTED"
  expect "stage with the override warns, copies and verifies everything" eval 'printf "%s" "$OUT" | grep -q "at your own risk" && printf "%s" "$OUT" | grep -q STAGE_OK && cmp -s "$R/data/local/uhale-cleanup/orig.so" "$R/$LIBREL" && [ "$(stat -c %a "$R/data/local/uhale-cleanup")" = 700 ]'
  expect "stage kept a backup on the computer" test -f "$UHALE_BACKUP_DIR/$ORIG_SHA-libeasy.so"
  host write -f "$FP" stub apply
  expect "stub apply swaps, restarts SystemUI and verifies" eval 'printf "%s" "$OUT" | grep -q STUB_APPLY_VERIFIED && [ "$(sha "$R/$LIBREL")" = "$STUB_SHA" ] && grep -q "kill 1000" "$T/calls"'
  host write -f "$FP" stage "/$LIBREL" "$ORIG_SHA" "$UNLISTED"
  expect "stage again after apply uses the computer's backup" eval 'printf "%s" "$OUT" | grep -q STAGE_OK && printf "%s" "$OUT" | grep -q "already the stub"'
  host write -f "$FP" stub undo
  expect "stub undo restores the original" eval 'printf "%s" "$OUT" | grep -q STUB_UNDO_VERIFIED && [ "$(sha "$R/$LIBREL")" = "$ORIG_SHA" ]'
  host write -f "$FP" guard install
  host write -f "$FP" guard arm "q;touch /data/local/pwned" 90 true
  expect "guard arm through adb keeps shell characters as text" eval 'printf "%s" "$OUT" | grep -q GUARD_ARMED && [ ! -e "$R/data/local/pwned" ] && grep -q "^q;touch " "$R/data/local/guard/armed"'
  echo 0 > "$T/props/captive_portal_detection_enabled"
  host write -f "$FP" firewall on
  expect "firewall on through the host script" eval 'printf "%s" "$OUT" | grep -q FW_INSTALL_OK'
  echo 1 > "$T/props/captive_portal_detection_enabled"
  host write -f "$FP" firewall live
  expect "firewall refuses while the captive check is on" eval 'printf "%s" "$OUT" | grep -q captive_portal_detection_enabled'
fi

echo
if [ "$FAILS" = 0 ]; then echo "ALL PASSED ($PASSES checks)"; else echo "$FAILS FAILED ($PASSES passed)"; exit 1; fi

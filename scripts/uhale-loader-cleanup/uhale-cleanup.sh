#!/usr/bin/env bash
# Remove the SystemUI malware loader from a si006asb Uhale frame (Spreadtrum SC7731, Android 6),
# and box the frame in. Guide: docs/uhale-systemui-loader-cleanup.md. Read it first.
#
# Usage: scripts/uhale-loader-cleanup/uhale-cleanup.sh [-s SERIAL] [-f FINGERPRINT] COMMAND
#   -s SERIAL       adb serial of the frame (default: the one USB device, adb -d)
#   -f FINGERPRINT  the frame's exact ro.build.fingerprint; required for every command that writes
#
#   check                          read-only report; changes nothing
#   stage LIB_PATH SHA256 [--allow-unlisted-at-own-risk]
#                                  back up the loader library to backups/uhale-loader/, build the
#                                  stub, copy it, the original and the device scripts into the
#                                  root-only /data/local/uhale-cleanup and verify every copy.
#                                  Refuses a library or board that is not in the guide's table
#                                  unless the last option is given (at your own risk)
#   stub apply|undo                swap the library, restart SystemUI, verify (needs stage)
#   stub status
#   guard install|uninstall|disarm|status|sim on|sim off|simfail
#   guard arm LABEL LIMIT_SECONDS UNDO_COMMAND...
#   firewall live|on|off|status
#   egress LAN_HOST LAN_PORT       is the frame boxed in? (needs the firewall)
#
# Needs root ADB: `adb shell id` must print uid=0. Every write asks you to type "write".
# Every step stops at the first failed check.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
STAGE=/data/local/uhale-cleanup
BACKUP_DIR="${UHALE_BACKUP_DIR:-$ROOT/backups/uhale-loader}"   # ignored by git
DEVICE_FILES=(common.sh stub-swap.sh guard.sh 50-boot-guard.sh guard-sim-bootfail.sh
  guard-test-undo.sh oem-iptables-init.sh firewall-install.sh egress-check.sh)
SYSTEMUI=com.android.systemui
LIB_DIR=/system/priv-app/SystemUI/lib/arm

# SHA-256 of loader libraries that have been reported, and of the stubs make-stub-so.py writes.
KNOWN=(
  "1ea86e2a09d34114df45a801850425b535166f6d42d57a62370e1ffb1b98c522 libunionnn.so loader, Sammix AW105 W26.17.6-11 (issue #279)"
  "5e2c110f9fcdac7de7d6e7539e74e631cf9b039d53b0f17d055d2b18a90cf1dc libeasy.so loader, Uhale PF103 W25.21.2-15"
  "1358e0e47bf8811dc5b780221de5716b61cc2919a0b23ba18fbd59932fb02a32 libunionnn.so empty stub from make-stub-so.py"
  "5e2754dbbbe701877979fe129112861d0f4300916f92d08fceecfaebe3813cb7 libeasy.so empty stub from make-stub-so.py"
)
BOARD="si006asb/sp7731g_1h10:6.0"   # every frame in the guide's table has this in its fingerprint
UNLISTED=--allow-unlisted-at-own-risk

SERIAL="" FINGERPRINT=""
while getopts "s:f:" opt; do
  case $opt in
    s) SERIAL=$OPTARG ;;
    f) FINGERPRINT=$OPTARG ;;
    *) sed -n '2,24p' "$0"; exit 2 ;;
  esac
done
shift $((OPTIND - 1))
if [ -n "$SERIAL" ]; then ADB=(adb -s "$SERIAL"); else ADB=(adb -d); fi
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
RESULT=""

say() { printf '\n==> %s\n' "$*"; }
ok() { printf '    ok: %s\n' "$*"; }
die() { printf '    FAIL: %s\n' "$*" >&2; exit 1; }
dsh() { "${ADB[@]}" shell "$@" | tr -d '\r'; }
host_sha256() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi; }
host_md5() { if command -v md5sum >/dev/null 2>&1; then md5sum "$1" | cut -d' ' -f1; else md5 -q "$1"; fi; }
known() { local k; for k in "${KNOWN[@]}"; do [ "${k%% *}" = "$1" ] && { echo "${k#* }"; return 0; }; done; echo "not in the known list"; }
known_loader() {  # known_loader SHA256 NAME: true for a loader library in the guide's table
  local k
  for k in "${KNOWN[@]}"; do case "$k" in "$1 $2 loader,"*) return 0 ;; esac; done
  return 1
}
pull() { "${ADB[@]}" pull "$1" "$2" >/dev/null 2>&1 || die "could not read $1 from the frame"; }
last_line() { printf '%s\n' "$1" | awk 'NF{l=$0} END{print l}'; }

confirm() {  # every write needs a typed confirmation from the person at the computer
  printf '\nAbout to: %s\n' "$1"
  local answer=""
  read -r -p "Type 'write' to continue: " answer < /dev/tty || answer=""
  [ "$answer" = write ] || { echo "Not confirmed. Nothing written."; exit 1; }
}

need_root() {
  [ "$("${ADB[@]}" get-state 2>/dev/null)" = device ] || die "no authorized frame (adb ${ADB[*]:1} get-state)"
  case "$(dsh id)" in "uid=0("*) ok "root ADB" ;; *) die "adbd is not root; this needs root ADB" ;; esac
}

need_identity() {
  need_root
  [ -n "$FINGERPRINT" ] || die "pass the frame's exact fingerprint with -f (see: check)"
  local fp; fp="$(dsh getprop ro.build.fingerprint)"
  [ "$fp" = "$FINGERPRINT" ] || die "fingerprint is '$fp', not '$FINGERPRINT'"
  ok "fingerprint $fp"
}

need_listed() {  # need_listed NAME SHA256 OPTION: a frame and library from the guide's table, or the override
  local why=""
  [[ "$FINGERPRINT" == *"$BOARD"* ]] || why="the fingerprint does not contain $BOARD"
  known_loader "$2" "$1" || why="${why:+$why; }$1 with sha256 $2 is not a loader in the guide's table"
  if [ -z "$why" ]; then ok "$1 is a known loader on a $BOARD frame"; return 0; fi
  [ "$3" = "$UNLISTED" ] || die "$why. Stop here and report the frame in issue #279 (see the guide)."
  printf '    WARNING: %s.\n    %s was given: going on at your own risk.\n' "$why" "$UNLISTED"
}

dquote() {  # dquote ARGS...: the arguments as single-quoted words for the frame's shell
  local a e out=""
  for a in "$@"; do
    e=${a//\'/\'\\\'\'}
    out+=" '$e'"
  done
  printf '%s' "${out# }"
}

run_device() {  # run_device SCRIPT ARGS...: run a staged script as root; print its output
  local out
  # adb joins its arguments into one line for the frame's shell: quote each so it arrives as given
  out="$(dsh "sh $STAGE/$1 $(dquote "${@:2}")")" || true
  printf '%s\n' "$out" | sed 's/^/    | /'
  RESULT="$(last_line "$out")"
}

systemui_pid() { dsh ps | awk -v n="$SYSTEMUI" '$NF==n {print $2}' | head -n 1; }

cmd_check() {
  need_root
  say "Identity"
  for p in ro.product.model ro.build.fingerprint ro.build.display.id ro.build.version.security_patch; do
    printf '    %s = %s\n' "$p" "$(dsh getprop "$p")"
  done
  printf '    SELinux: %s\n' "$(dsh getenforce)"
  say "SystemUI native libraries ($LIB_DIR)"
  local tmp="$TMP/check"
  mkdir -p "$tmp"
  dsh ls -l "$LIB_DIR/" | sed 's/^/    /' || true
  for f in $(dsh ls "$LIB_DIR/"); do
    case "$f" in *.so) ;; *) continue ;; esac
    pull "$LIB_DIR/$f" "$tmp/$f"
    printf '    %s sha256 %s\n      -> %s\n' "$f" "$(host_sha256 "$tmp/$f")" "$(known "$(host_sha256 "$tmp/$f")")"
  done
  say "Loader class in SystemUI's compiled code"
  dsh "grep -l 'org/b/c/lib/MainLib' /system/priv-app/SystemUI/oat/arm/*.odex /system/priv-app/SystemUI/*.apk 2>/dev/null" \
    | sed 's/^/    names org.b.c.lib.MainLib: /' || true
  say "Loader artifacts in SystemUI's data (names only)"
  dsh "ls -a /data/data/$SYSTEMUI/ /data/data/$SYSTEMUI/files /data/data/$SYSTEMUI/cache 2>/dev/null" | sed 's/^/    /' || true
  say "Apps installed by SystemUI (payloads)"
  dsh pm list packages -3 -i | grep "installer=$SYSTEMUI" | sed 's/^/    /' || echo "    none listed (not proof of a clean frame)"
  say "Boot hooks and firewall"
  printf '    daemonsu service: %s\n' "$(dsh getprop init.svc.daemonsu)"
  dsh "ls -l /system/su.d/ /system/bin/oem-iptables-init.sh 2>&1" | sed 's/^/    /' || true
  printf '    oem_out IPv4 rules: %s\n' "$(dsh "iptables -w -S oem_out | grep -c '^-A'")"
  printf '    captive_portal_detection_enabled: %s\n' "$(dsh settings get global captive_portal_detection_enabled)"
  say "Staging directory"
  dsh "ls -ld $STAGE 2>&1; ls -l $STAGE 2>/dev/null" | sed 's/^/    /' || true
  echo
  echo "CHECK_DONE (read-only; nothing was changed)"
}

cmd_stage() {
  local lib=${1:-} want=${2:-} option=${3:-}
  [[ "$lib" =~ ^$LIB_DIR/lib[A-Za-z0-9_]+\.so$ ]] || die "LIB_PATH must be $LIB_DIR/libNAME.so"
  [[ "$want" =~ ^[0-9a-f]{64}$ ]] || die "SHA256 must be 64 lowercase hex characters"
  [ $# -le 3 ] && { [ -z "$option" ] || [ "$option" = "$UNLISTED" ]; } || die "usage: stage LIB_PATH SHA256 [$UNLISTED]"
  need_identity
  need_listed "$(basename "$lib")" "$want" "$option"
  local name stub_sha orig tmp="$TMP/stage"
  name="$(basename "$lib")"
  mkdir -p "$tmp"
  say "Build the stub for $name"
  python3 -I -B "$HERE/make-stub-so.py" "$name" "$tmp/stub.so" | sed 's/^/    /'
  stub_sha="$(host_sha256 "$tmp/stub.so")"
  say "Back up the original library to the computer"
  mkdir -p "$BACKUP_DIR"
  orig="$BACKUP_DIR/$want-$name"
  pull "$lib" "$tmp/read1"
  pull "$lib" "$tmp/read2"
  cmp -s "$tmp/read1" "$tmp/read2" || die "two reads of $lib differ"
  case "$(host_sha256 "$tmp/read1")" in
    "$want")
      if [ -f "$orig" ]; then cmp -s "$tmp/read1" "$orig" || die "$orig exists and differs"
      else cp "$tmp/read1" "$orig"; fi
      ok "two reads match, sha256 $want, saved $orig" ;;
    "$stub_sha")
      [ -f "$orig" ] && [ "$(host_sha256 "$orig")" = "$want" ] || die "the live file is the stub and there is no verified backup $orig"
      ok "live file is already the stub; using the verified backup $orig" ;;
    *) die "$lib has sha256 $(host_sha256 "$tmp/read1"), not $want. Stop here." ;;
  esac
  printf 'LIB=%s\nORIG_SHA256=%s\nORIG_MD5=%s\nSTUB_SHA256=%s\nSTUB_MD5=%s\n' \
    "$lib" "$want" "$(host_md5 "$orig")" "$stub_sha" "$(host_md5 "$tmp/stub.so")" > "$tmp/stub.conf"
  confirm "create $STAGE (root only) on the frame and copy ${#DEVICE_FILES[@]} scripts, the stub, the original and stub.conf into it"
  local made
  made="$(dsh "if [ -L $STAGE ] || { [ -e $STAGE ] && [ ! -d $STAGE ]; }; then echo NOT_A_DIR; else mkdir -p $STAGE && chown root:root $STAGE && chmod 700 $STAGE && ls -ld $STAGE; fi")"
  case "$made" in drwx------*) ok "$STAGE is root-only" ;; *) die "could not prepare $STAGE: $made" ;; esac
  local f src
  for f in "${DEVICE_FILES[@]}" stub.so orig.so stub.conf; do
    case "$f" in stub.so|stub.conf) src="$tmp/$f" ;; orig.so) src="$orig" ;; *) src="$HERE/device/$f" ;; esac
    "${ADB[@]}" push "$src" "$STAGE/$f" >/dev/null 2>&1 || die "push $f"
    pull "$STAGE/$f" "$tmp/readback"
    [ "$(host_sha256 "$tmp/readback")" = "$(host_sha256 "$src")" ] || die "readback of $f does not match"
  done
  dsh "chown root:root $STAGE/* && chmod 600 $STAGE/*" >/dev/null
  ok "all files read back identical"
  run_device stub-swap.sh status
  [ "$RESULT" = STUB_STATUS ] || die "device status check failed"
  echo; echo STAGE_OK
}

cmd_stub() {
  local action=${1:-}
  case "$action" in apply|undo|status) ;; *) die "usage: stub apply|undo|status" ;; esac
  if [ "$action" = status ]; then need_root; run_device stub-swap.sh status; return; fi
  need_identity
  local conf lib want before
  conf="$(dsh cat "$STAGE/stub.conf")" || die "not staged"
  lib="$(printf '%s\n' "$conf" | sed -n 's/^LIB=//p')"
  if [ "$action" = apply ]; then want="$(printf '%s\n' "$conf" | sed -n 's/^STUB_SHA256=//p')"
  else want="$(printf '%s\n' "$conf" | sed -n 's/^ORIG_SHA256=//p')"; fi
  [[ "$want" =~ ^[0-9a-f]{64}$ ]] || die "stub.conf on the frame is unreadable; run stage again"
  confirm "stub $action: replace $lib on /system, then restart SystemUI"
  run_device stub-swap.sh "$action"
  case "$RESULT" in STUB_OK*|STUB_ALREADY) ;; *) die "device step did not finish: $RESULT" ;; esac
  pull "$lib" "$TMP/live"
  [ "$(host_sha256 "$TMP/live")" = "$want" ] || die "readback on the computer: $lib is not the expected file"
  ok "readback on the computer matches sha256 $want"
  say "Restart SystemUI"
  before="$(systemui_pid)"
  [ -n "$before" ] && dsh kill "$before" >/dev/null || true
  local pid="" i
  for i in $(seq 1 30); do
    sleep 1; pid="$(systemui_pid)"
    [ -n "$pid" ] && [ "$pid" != "$before" ] && break
  done
  [ -n "$pid" ] && [ "$pid" != "$before" ] || die "SystemUI did not come back; run: stub undo"
  sleep 30
  [ "$(systemui_pid)" = "$pid" ] || die "SystemUI is restarting (pid changed after $pid); run: stub undo"
  ok "SystemUI pid $pid stayed up for 30 s"
  if [ "$action" = apply ]; then
    if dsh logcat -d | grep -q "No implementation found for int org.b.c.lib.MainLib.nativeInit"; then
      ok "logcat: the loader's native call failed and was caught, as expected"
    else
      echo "    note: no 'No implementation found ... MainLib.nativeInit' line; this firmware's loader may differ"
    fi
    dsh "grep -E '\\.dex|/app_' /proc/$pid/maps" | sed 's/^/    mapped: /' || true
  fi
  run_device stub-swap.sh ro
  [ "$RESULT" = STUB_RO_OK ] || echo "    note: /system stays read-write until the next reboot"
  echo; echo "STUB_$(printf '%s' "$action" | tr a-z A-Z)_VERIFIED"
}

cmd_guard() {
  case "${1:-}" in
    status) need_root ;;
    install|uninstall|disarm|arm|sim|simfail) need_identity; confirm "guard $*" ;;
    *) die "usage: guard install|uninstall|disarm|status|sim on|sim off|simfail|arm LABEL LIMIT UNDO..." ;;
  esac
  run_device guard.sh "$@"
  case "$RESULT" in GUARD_*_STOP*|GUARD_STOP*) die "$RESULT" ;; esac
}

cmd_firewall() {
  case "${1:-}" in
    status) need_root ;;
    live|on|off)
      need_identity
      if [ "$1" != off ] && [ "$(dsh settings get global captive_portal_detection_enabled)" != 0 ]; then
        die "first run: adb shell settings put global captive_portal_detection_enabled 0 (see the guide)"
      fi
      confirm "firewall $1" ;;
    *) die "usage: firewall live|on|off|status" ;;
  esac
  run_device firewall-install.sh "$1"
  case "$RESULT" in FW_STOP*) die "$RESULT" ;; esac
}

cmd_egress() {
  need_root
  run_device egress-check.sh "${1:-}" "${2:-}"
  [ "$RESULT" = EGRESS_OK ] || exit 1
}

command -v adb >/dev/null 2>&1 || die "adb not found"
case "${1:-}" in
  check) cmd_check ;;
  stage) cmd_stage "${@:2}" ;;
  stub) cmd_stub "${@:2}" ;;
  guard) cmd_guard "${@:2}" ;;
  firewall) cmd_firewall "${@:2}" ;;
  egress) cmd_egress "${@:2}" ;;
  *) sed -n '2,24p' "$0"; exit 2 ;;
esac

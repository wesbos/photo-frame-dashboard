# Shared functions for the device scripts in this folder. Sourced, not run.
# Runs on the frame as root (Android 6 mksh), from the root-only staging directory.
#
# UHALE_TEST_ROOT is for the offline tests only (test-device-scripts.sh): it puts every
# absolute path under a scratch directory. Leave it unset on a frame.

R=${UHALE_TEST_ROOT:-}
STAGE=$R/data/local/uhale-cleanup
HOLD=$R/system/.uhale_rw_hold

stop() { echo "${STOP_TAG:-UHALE}_STOP $1"; exit 1; }

require_root() {
  if [ -z "$R" ]; then
    case "$(id)" in "uid=0("*) ;; *) stop "run this as root (adb shell id must print uid=0)" ;; esac
  fi
  # Root reads its inputs only from a directory that only root can write.
  [ -d "$STAGE" ] && [ ! -L "$STAGE" ] || stop "$STAGE is missing or not a directory"
  case "$(ls -ld "$STAGE")" in
    drwx------*) ;;
    *) stop "$STAGE must be mode 700 (only root can write it)" ;;
  esac
  # Root must also own it. Offline tests: the owner of the fake root stands in for root.
  if [ -z "$R" ]; then root_owner=root; else root_owner=$(ls_owner "$R"); fi
  stage_owner=$(ls_owner "$STAGE")
  [ -n "$stage_owner" ] && [ "$stage_owner" = "$root_owner" ] || stop "$STAGE must be owned by root, not '$stage_owner'"
}

# ls_owner PATH: the owner column of ls -ld PATH. toybox and GNU ls print a link count before
# the owner; the older toolbox ls does not.
ls_owner() {
  set -- $(ls -ld "$1" 2>/dev/null)
  case "$2" in ''|*[!0-9]*) echo "$2" ;; *) echo "$3" ;; esac
}

# /system does not stay read-write by itself on the tested firmware: init restarts the
# firmware's daemonsu launcher every 5 s, and each run remounts /system read-only, so a longer
# job dies half way with "Read-only file system". A file held open for writing makes that
# remount fail with EBUSY. rw_begin opens one on fd 9 and unlinks it at once; rw_end closes
# it and remounts read-only.
rw_begin() {
  n=0
  while :; do
    mount -o remount,rw /system
    if ( : >> "$HOLD" ) 2>/dev/null; then
      exec 9>> "$HOLD"
      rm -f "$HOLD"
      return 0
    fi
    n=$((n + 1))
    [ $n -gt 20 ] && return 1
  done
}

rw_end() {
  sync
  exec 9>&-
  sync
  mount -o remount,ro /system || echo "note: remount read-only failed (busy); see the guide"
}

# Pick a hash tool and prove it works on empty input. Prefers SHA-256; falls back to MD5,
# which Android 6 toybox and vendor busybox builds usually have.
pick_hash() {
  for t in sha256sum "toybox sha256sum" "busybox sha256sum" "/system/bin/busybox sha256sum"; do
    o=$($t < /dev/null 2>/dev/null)
    case "$o" in
      e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855*)
        HASH_TOOL=$t; HASH_ALG=sha256; return 0 ;;
    esac
  done
  for t in md5sum "toybox md5sum" "busybox md5sum" "/system/bin/busybox md5sum"; do
    o=$($t < /dev/null 2>/dev/null)
    case "$o" in
      d41d8cd98f00b204e9800998ecf8427e*) HASH_TOOL=$t; HASH_ALG=md5; return 0 ;;
    esac
  done
  return 1
}

# hsh FILE: print the hash of FILE with the picked tool (empty if unreadable).
hsh() {
  [ -f "$1" ] || return 1
  o=$($HASH_TOOL < "$1" 2>/dev/null) || return 1
  echo "${o%% *}"
}

# matches FILE SHA256 MD5: true when FILE has the expected hash for the picked algorithm.
matches() {
  h=$(hsh "$1") || return 1
  if [ "$HASH_ALG" = sha256 ]; then [ "$h" = "$2" ]; else [ "$h" = "$3" ]; fi
}

# meta FILE: mode, owner and group (ls -l) plus the SELinux label (ls -Z), without the name,
# size or date, so two files can be compared whatever ls the firmware ships.
meta() {
  [ -e "$1" ] || return 1
  set -- "$1" $(ls -l "$1" 2>/dev/null)
  long="$2 $3 $4"
  z=$(ls -Z "$1" 2>/dev/null)
  echo "$long | ${z% *}"
}

# no_cr FILE: true when FILE has no carriage return (a script saved on Windows would not run).
no_cr() {
  cr=$(printf '\r')
  case "$(cat "$1")" in *"$cr"*) return 1 ;; esac
  return 0
}

# shq ARG: ARG as one single-quoted word for sh, so a stored command keeps its arguments as given.
shq() {
  s=$1 q=
  while :; do
    case "$s" in
      *\'*) pre=${s%%\'*}; q="$q$pre'\\''"; s=${s#*\'} ;;
      *) break ;;
    esac
  done
  printf "'%s%s'" "$q" "$s"
}

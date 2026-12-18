#!/system/bin/sh
# Swap SystemUI's loader library for the empty stub, or put the original back.
# Runs on the frame as root, from the staging directory that uhale-cleanup.sh stage made.
#
#   sh stub-swap.sh apply    original -> stub
#   sh stub-swap.sh undo     stub -> original (also safe to run from the boot guard)
#   sh stub-swap.sh status   which file is live, its metadata and the /system mount state
#   sh stub-swap.sh ro       remount /system read-only (after SystemUI has restarted)
#
# Reads stub.conf, stub.so and orig.so from the staging directory. Before writing it checks
# that the live library is exactly the expected original (or stub, for undo) and that the
# payload is exactly the expected file. It writes NAME.new, gives it the original's owner,
# mode and label, checks its hash and metadata, renames it over the live file and reads the
# result back. The directory never lacks the library. Last line: STUB_<RESULT>.
STOP_TAG=STUB
. "$(dirname "$0")/common.sh"
require_root

read_conf() {
  [ -f "$STAGE/stub.conf" ] || stop "no $STAGE/stub.conf (run uhale-cleanup.sh stage)"
  LIB= ORIG_SHA256= ORIG_MD5= STUB_SHA256= STUB_MD5=
  while IFS='=' read -r key value; do
    case "$key" in
      LIB) LIB=$value ;;
      ORIG_SHA256) ORIG_SHA256=$value ;;
      ORIG_MD5) ORIG_MD5=$value ;;
      STUB_SHA256) STUB_SHA256=$value ;;
      STUB_MD5) STUB_MD5=$value ;;
    esac
  done < "$STAGE/stub.conf"
  case "$LIB" in
    /system/priv-app/SystemUI/lib/arm/lib*.so) ;;
    *) stop "LIB '$LIB' is not a SystemUI library path" ;;
  esac
  case "$LIB" in *[!A-Za-z0-9_./-]*|*..*) stop "LIB '$LIB' has unexpected characters" ;; esac
  for v in "$ORIG_SHA256" "$STUB_SHA256"; do
    case "$v" in *[!0-9a-f]*|'') stop "bad SHA-256 in stub.conf" ;; esac
    [ ${#v} = 64 ] || stop "bad SHA-256 length in stub.conf"
  done
  for v in "$ORIG_MD5" "$STUB_MD5"; do
    case "$v" in *[!0-9a-f]*|'') stop "bad MD5 in stub.conf" ;; esac
    [ ${#v} = 32 ] || stop "bad MD5 length in stub.conf"
  done
  [ "$ORIG_SHA256" != "$STUB_SHA256" ] || stop "original and stub hashes are the same"
  L=$R$LIB
}

which_file() {
  if matches "$1" "$STUB_SHA256" "$STUB_MD5"; then echo stub
  elif matches "$1" "$ORIG_SHA256" "$ORIG_MD5"; then echo original
  else echo unknown; fi
}

swap() {  # swap SOURCE_FILE WANT_SHA WANT_MD5 FROM_SHA FROM_MD5 LABEL
  src=$1 want_sha=$2 want_md5=$3 from_sha=$4 from_md5=$5 label=$6
  matches "$src" "$want_sha" "$want_md5" || stop "payload $src is not the expected $label"
  [ -f "$L" ] || stop "$LIB is missing; restore it from your backup first"
  if matches "$L" "$want_sha" "$want_md5"; then
    echo "live library is already the $label"
    echo "STUB_ALREADY"
    exit 0
  fi
  matches "$L" "$from_sha" "$from_md5" || stop "live $LIB is neither the expected original nor the stub"
  before=$(meta "$L") || stop "cannot read the metadata of $LIB"
  rw_begin || stop "cannot hold /system read-write"
  rm -f "$L.new"
  if ! { cat "$src" > "$L.new" && chown root:root "$L.new" && chmod 644 "$L.new" \
      && chcon u:object_r:system_file:s0 "$L.new"; }; then
    rm -f "$L.new"; rw_end; stop "could not write $LIB.new"
  fi
  if ! matches "$L.new" "$want_sha" "$want_md5"; then
    rm -f "$L.new"; rw_end; stop "$LIB.new does not have the expected hash"
  fi
  if [ "$(meta "$L.new")" != "$before" ]; then
    echo "original: $before"
    echo "new:      $(meta "$L.new")"
    rm -f "$L.new"; rw_end; stop "owner, mode or label differ from the original"
  fi
  sync
  mv "$L.new" "$L" || { rm -f "$L.new"; rw_end; stop "rename failed; the old library is still in place"; }
  sync
  rw_end
  matches "$L" "$want_sha" "$want_md5" || stop "readback of $LIB does not match the $label"
  echo "live: $(meta "$L") $HASH_ALG=$(hsh "$L")"
  echo "STUB_OK $label"
}

case "$1" in
  apply|undo|status|ro) ;;
  *) stop "usage: apply|undo|status|ro" ;;
esac
pick_hash || stop "no working sha256sum or md5sum on this frame"
read_conf
case "$1" in
  apply) swap "$STAGE/stub.so" "$STUB_SHA256" "$STUB_MD5" "$ORIG_SHA256" "$ORIG_MD5" stub ;;
  undo) swap "$STAGE/orig.so" "$ORIG_SHA256" "$ORIG_MD5" "$STUB_SHA256" "$STUB_MD5" original ;;
  status)
    echo "hash tool: $HASH_TOOL ($HASH_ALG)"
    if [ -f "$L" ]; then echo "live $LIB: $(which_file "$L"), $(meta "$L")"; else echo "live $LIB: MISSING"; fi
    [ -e "$L.new" ] && echo "leftover: $LIB.new"
    echo "staged stub: $(which_file "$STAGE/stub.so"), staged original: $(which_file "$STAGE/orig.so")"
    grep " /system " "$R/proc/mounts"
    echo "STUB_STATUS" ;;
  ro)
    sync
    mount -o remount,ro /system || stop "still busy: restart SystemUI first, or reboot"
    grep -q " /system [^ ]* ro[, ]" "$R/proc/mounts" || stop "/system is not read-only"
    echo "STUB_RO_OK" ;;
esac

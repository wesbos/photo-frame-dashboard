#!/system/bin/sh
# Manage the boot guard (see 50-boot-guard.sh). Runs on the frame as root, from the staging
# directory that uhale-cleanup.sh stage made.
#
#   sh guard.sh install          copy 50-boot-guard.sh into /system/su.d (inert until armed)
#   sh guard.sh uninstall        disarm, remove it (and the test script) from /system/su.d
#   sh guard.sh arm LABEL LIMIT_SECONDS UNDO_COMMAND...
#                                prepare the undo and arm; LIMIT_SECONDS is at least 60
#   sh guard.sh disarm | status
#   sh guard.sh sim on|off       add or remove the TEST-ONLY guard-sim-bootfail.sh
#   sh guard.sh simfail          make the NEXT boot fail once (needs "sim on")
# Last line: GUARD_<RESULT>.
STOP_TAG=GUARD
. "$(dirname "$0")/common.sh"
require_root
G=$R/data/local/guard
D=$R/system/su.d

put() {  # put NAME: copy $STAGE/NAME to /system/su.d/NAME, mode 0700, checked
  src=$STAGE/$1 dst=$D/$1
  [ -f "$src" ] || stop "no $src"
  no_cr "$src" || stop "$1 has Windows line endings"
  if [ -f "$dst" ]; then
    [ "$(hsh "$dst")" = "$(hsh "$src")" ] && { echo "$1 already installed"; return 0; }
    stop "$dst exists and is not the staged $1; not overwriting it"
  fi
  rw_begin || stop "cannot hold /system read-write"
  if [ ! -d "$D" ]; then
    mkdir "$D" && chown root:root "$D" && chmod 755 "$D" && chcon u:object_r:system_file:s0 "$D" \
      && echo "$D" > "$G/created_sud" || { rw_end; stop "cannot create $D"; }
  fi
  rm -f "$dst.new"
  if ! { cat "$src" > "$dst.new" && chown root:root "$dst.new" && chmod 700 "$dst.new" \
      && chcon u:object_r:system_file:s0 "$dst.new"; }; then
    rm -f "$dst.new"; rw_end; stop "could not write $dst.new"
  fi
  [ "$(hsh "$dst.new")" = "$(hsh "$src")" ] || { rm -f "$dst.new"; rw_end; stop "hash of $1"; }
  sync
  mv "$dst.new" "$dst" || { rm -f "$dst.new"; rw_end; stop "rename $1"; }
  rw_end
  [ "$(hsh "$dst")" = "$(hsh "$src")" ] || stop "readback of $1"
}

remove() {  # remove NAME from /system/su.d
  [ -e "$D/$1" ] || return 0
  rw_begin || stop "cannot hold /system read-write"
  rm -f "$D/$1" "$D/$1.new"
  rw_end
  [ -e "$D/$1" ] && stop "$1 is still there"
  return 0
}

pick_hash || stop "no working sha256sum or md5sum on this frame"
mkdir -p "$G" && chmod 700 "$G" || stop "cannot create $G"
case "$1" in
  install)
    put 50-boot-guard.sh
    [ -n "$(getprop init.svc.daemonsu)" ] || echo "warning: no daemonsu service; su.d may never run"
    ls -l "$D"
    echo GUARD_INSTALL_OK ;;
  uninstall)
    rm -f "$G/armed" "$G/simfail" "$G/tries"
    remove guard-sim-bootfail.sh
    remove 50-boot-guard.sh
    if [ -f "$G/created_sud" ] && [ -d "$D" ] && [ -z "$(ls -A "$D")" ]; then
      rw_begin && rmdir "$D"; rw_end
      rm -f "$G/created_sud"
    fi
    echo GUARD_UNINSTALL_OK ;;
  sim)
    case "$2" in
      on) put guard-sim-bootfail.sh; echo GUARD_SIM_ON ;;
      off) remove guard-sim-bootfail.sh; rm -f "$G/simfail"; echo GUARD_SIM_OFF ;;
      *) stop "usage: sim on|off" ;;
    esac ;;
  arm)
    [ -f "$D/50-boot-guard.sh" ] || stop "guard not installed"
    [ $# -ge 4 ] || stop "usage: arm LABEL LIMIT_SECONDS UNDO_COMMAND..."
    label=$2 limit=$3
    shift 3
    case "$limit" in ''|*[!0-9]*) stop "limit '$limit' is not a number of seconds" ;; esac
    [ "$limit" -ge 60 ] || stop "limit must be at least 60 s"
    rm -f "$G/armed" "$G/fired" "$G/tries"
    undo=
    for a in "$@"; do undo="$undo $(shq "$a")"; done   # each argument stays one word
    printf '%s\n' "${undo# }" > "$G/undo.sh"
    echo "$limit" > "$G/limit"
    [ -s "$G/undo.sh" ] && [ "$(cat "$G/limit")" = "$limit" ] || stop "could not write the undo (is /data full?)"
    echo "$label" > "$G/armed"
    [ -s "$G/armed" ] || { rm -f "$G/armed"; stop "could not write the armed marker"; }
    echo "armed: $label, limit ${limit}s, undo: $(cat "$G/undo.sh")"
    echo GUARD_ARMED ;;
  simfail)
    [ -f "$D/guard-sim-bootfail.sh" ] || stop "sim not installed"
    : > "$G/simfail"
    echo GUARD_SIMFAIL_SET ;;
  disarm)
    rm -f "$G/armed" "$G/simfail" "$G/tries"
    echo GUARD_DISARMED ;;
  status)
    if [ -f "$G/armed" ]; then echo "ARMED: $(cat "$G/armed")"; else echo "not armed"; fi
    [ -f "$G/fired" ] && echo "FIRED: $(cat "$G/fired")"
    ls "$D" 2>/dev/null
    tail -n 8 "$G/guard.log" 2>/dev/null
    echo GUARD_STATUS_OK ;;
  *) stop "usage: install|uninstall|arm|disarm|status|sim on/off|simfail" ;;
esac

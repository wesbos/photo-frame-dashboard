#!/system/bin/sh
# Boot guard: undoes a bad /system change by itself when the next boot does not complete.
#
# Lives in /system/su.d. On the tested firmware, the shipped SuperSU daemon runs
# /system/su.d/* as root at every boot, before and independent of the Android framework.
# It does NOTHING unless /data/local/guard/armed exists. When armed, and sys.boot_completed is
# not 1 within the limit, it runs the prepared /data/local/guard/undo.sh once and reboots.
# "armed" becomes "fired" only after the undo has ended, so a power cut during the undo means
# it is retried at the next boot; after 2 tries it gives up and disarms (no reboot loop).
#
# It only watches sys.boot_completed. A frame that boots but has a crashing SystemUI, a broken
# Home app or no Wi-Fi is not its business. Arm and disarm it with guard.sh.
# UHALE_TEST_ROOT is for the offline tests only.
R=${UHALE_TEST_ROOT:-}
G=$R/data/local/guard
[ -f "$G/armed" ] || exit 0
mkdir "$R/dev/.uhale-boot-guard.lock" 2>/dev/null || exit 0   # one guard per boot (/dev is a fresh tmpfs)
(
  exec >> "$G/guard.log" 2>&1
  echo "== $(date) boot with guard armed: $(cat "$G/armed") [$(id)]"
  LIMIT=$(cat "$G/limit" 2>/dev/null)
  case "$LIMIT" in ''|*[!0-9]*) LIMIT=420 ;; esac
  [ "$LIMIT" -ge 60 ] || LIMIT=420
  t=0
  while [ $t -lt "$LIMIT" ]; do
    if [ "$(getprop sys.boot_completed)" = "1" ]; then
      echo "boot completed after ${t}s: nothing to do"
      exit 0
    fi
    sleep 5
    t=$((t + 5))
  done
  TRIES=$(cat "$G/tries" 2>/dev/null)
  case "$TRIES" in ''|*[!0-9]*) TRIES=0 ;; esac
  TRIES=$((TRIES + 1))
  echo "$TRIES" > "$G/tries"
  if [ $TRIES -gt 2 ] || [ ! -s "$G/undo.sh" ]; then
    echo "boot NOT completed, but giving up (try $TRIES, or no undo script): disarmed"
    mv "$G/armed" "$G/fired"
    exit 0
  fi
  echo "boot NOT completed after ${LIMIT}s: running the undo (try $TRIES)"
  sh "$G/undo.sh"
  echo "undo exit code $?; rebooting"
  mv "$G/armed" "$G/fired"
  sync
  reboot
) &
exit 0

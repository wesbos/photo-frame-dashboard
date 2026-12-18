#!/system/bin/sh
# TEST ONLY. Install it for the guard test and remove it right after (guard.sh sim on|off).
# Simulates a boot that never completes: 10 s after it starts (before a normal boot
# completes) it stops the Android framework, ONCE. The marker is deleted first, so the next
# power cycle always boots normally.
R=${UHALE_TEST_ROOT:-}
G=$R/data/local/guard
[ -f "$G/simfail" ] || exit 0
rm -f "$G/simfail"
(
  sleep 10
  echo "== $(date) simulated boot failure: stopping the framework" >> "$G/guard.log"
  stop
) &
exit 0

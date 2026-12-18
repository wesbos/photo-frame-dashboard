#!/system/bin/sh
# TEST ONLY: a harmless "undo" for the boot-guard test. It proves that the guard's context can
# remount /system and write to it while the framework is down, which a real undo needs.
# It writes one marker file in /system, removes it again, and leaves a note in the guard's
# directory. UHALE_TEST_ROOT is for the offline tests only.
R=${UHALE_TEST_ROOT:-}
F=$R/system/etc/uhale-guard-test
mount -o remount,rw /system
if echo "guard wrote this at $(date)" > "$F" && [ -s "$F" ]; then result=wrote; else result=write-failed; fi
rm -f "$F"
sync
mount -o remount,ro /system
echo "guard-test-undo ran at $(date) as $(id): /system $result" >> "$R/data/local/guard/undo_ran"

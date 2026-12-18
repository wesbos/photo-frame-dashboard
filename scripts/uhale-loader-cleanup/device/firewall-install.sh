#!/system/bin/sh
# Install or remove the egress firewall hook that netd runs at boot. Runs on the frame as root,
# from the staging directory that uhale-cleanup.sh stage made.
#
#   sh firewall-install.sh live     load the rules now, without touching /system (gone at reboot)
#   sh firewall-install.sh on       install staged oem-iptables-init.sh as /system/bin/oem-iptables-init.sh
#   sh firewall-install.sh off      remove it (only if it is the staged file) and flush the rules
#   sh firewall-install.sh status
# Last line: FW_<RESULT>.
STOP_TAG=FW
. "$(dirname "$0")/common.sh"
require_root
S=$STAGE/oem-iptables-init.sh
D=$R/system/bin/oem-iptables-init.sh

pick_hash || stop "no working sha256sum or md5sum on this frame"
[ -f "$S" ] || stop "no staged $S"
no_cr "$S" || stop "staged script has Windows line endings"
case "$1" in
  live)
    sh "$S"
    echo "oem_out now: v4 $(iptables -w -S oem_out | grep -c '^-A') rules, v6 $(ip6tables -w -S oem_out | grep -c '^-A') rules"
    echo FW_LIVE_OK ;;
  on)
    if [ -e "$D" ]; then
      [ "$(hsh "$D")" = "$(hsh "$S")" ] && { echo "already installed"; echo FW_ALREADY; exit 0; }
      stop "$D exists and is not the staged file (firmware hook?); merge by hand"
    fi
    rw_begin || stop "cannot hold /system read-write"
    rm -f "$D.new"
    if ! { cat "$S" > "$D.new" && chown root:shell "$D.new" && chmod 755 "$D.new" \
        && chcon u:object_r:system_file:s0 "$D.new"; }; then
      rm -f "$D.new"; rw_end; stop "could not write $D.new"
    fi
    [ "$(hsh "$D.new")" = "$(hsh "$S")" ] || { rm -f "$D.new"; rw_end; stop "hash mismatch"; }
    sync
    mv "$D.new" "$D" || { rm -f "$D.new"; rw_end; stop "rename"; }
    rw_end
    [ "$(hsh "$D")" = "$(hsh "$S")" ] || stop "readback does not match"
    ls -l "$D"
    echo FW_INSTALL_OK ;;
  off)
    if [ -e "$D" ]; then
      [ "$(hsh "$D")" = "$(hsh "$S")" ] || stop "$D is not the staged file; not removing it"
      rw_begin || stop "cannot hold /system read-write"
      rm -f "$D" "$D.new"
      rw_end
      [ -e "$D" ] && stop "file still there"
    fi
    iptables -w -F oem_out || stop "could not flush the IPv4 rules (they go at the next reboot)"
    ip6tables -w -F oem_out || stop "could not flush the IPv6 rules (they go at the next reboot)"
    echo FW_REMOVED_OK ;;
  status)
    if [ -e "$D" ]; then
      if [ "$(hsh "$D")" = "$(hsh "$S")" ]; then echo "hook: installed (staged file)"; else echo "hook: a different file"; fi
    else
      echo "hook: not installed"
    fi
    echo "oem_out: v4 $(iptables -w -S oem_out | grep -c '^-A') rules, v6 $(ip6tables -w -S oem_out | grep -c '^-A') rules"
    echo "captive_portal_detection_enabled=$(settings get global captive_portal_detection_enabled)"
    echo FW_STATUS ;;
  *) stop "usage: live|on|off|status" ;;
esac

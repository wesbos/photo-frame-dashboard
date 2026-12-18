#!/system/bin/sh
# Egress firewall for a frame that only needs its own LAN: private and link-local addresses,
# multicast, broadcast and NTP are allowed out; everything else is rejected.
#
# Install it as /system/bin/oem-iptables-init.sh. On Android 6, netd runs that file once at
# start if it exists (logcat tag OemIptablesHook), and the chain oem_out is the first rule of
# OUTPUT for IPv4 and IPv6. Inbound traffic and the FORWARD chain are not touched.
#
# Fails OPEN: the REJECT rules go in only after both flushes and every allow rule succeeded.
# After the first failure nothing more is tried and both chains are flushed. Every call is
# capped at 20 s, so even a stuck xtables lock costs netd about a minute, never the boot.
#
# Edit the allow list only here, and keep egress-check.sh's rule counts in step with it.
# UHALE_TEST_ROOT is for the offline tests only.
R=${UHALE_TEST_ROOT:-}
T="$R/system/bin/timeout 20"
I4="$T $R/system/bin/iptables -w"
I6="$T $R/system/bin/ip6tables -w"
ok=1
a4() { [ "$ok" = 1 ] || return 0; $I4 -A oem_out "$@" || ok=0; }
a6() { [ "$ok" = 1 ] || return 0; $I6 -A oem_out "$@" || ok=0; }
$I4 -F oem_out || ok=0
[ "$ok" = 1 ] && { $I6 -F oem_out || ok=0; }
a4 -o lo -j RETURN
a4 -d 10.0.0.0/8 -j RETURN
a4 -d 172.16.0.0/12 -j RETURN
a4 -d 192.168.0.0/16 -j RETURN
a4 -d 169.254.0.0/16 -j RETURN
a4 -d 224.0.0.0/4 -j RETURN
a4 -d 255.255.255.255 -j RETURN
a4 -p udp --dport 123 -j RETURN
a6 -o lo -j RETURN
a6 -d fe80::/10 -j RETURN
a6 -d fc00::/7 -j RETURN
a6 -d ff00::/8 -j RETURN
if [ "$ok" = 1 ]; then
  $I4 -A oem_out -j REJECT --reject-with icmp-port-unreachable || ok=0
fi
if [ "$ok" = 1 ]; then
  $I6 -A oem_out -j REJECT --reject-with icmp6-port-unreachable || ok=0
fi
if [ "$ok" != 1 ]; then
  $I4 -F oem_out
  $I6 -F oem_out
fi
exit 0

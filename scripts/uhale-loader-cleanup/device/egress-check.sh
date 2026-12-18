#!/system/bin/sh
# Is the frame boxed in? Its LAN must work and the internet must not. Runs on the frame as root.
#
#   sh egress-check.sh LAN_HOST LAN_PORT
#     LAN_HOST LAN_PORT  a TCP service on your own network that answers, for example your
#                        dashboard server (192.0.2.10 8123 is only an example). It is the
#                        positive control: it proves the test tool can connect at all.
#
# Without the firewall this prints EGRESS_FAIL: that is the expected "red" run.
# Last line: EGRESS_OK | EGRESS_FAIL | EGRESS_INCONCLUSIVE <why>.
# UHALE_TEST_ROOT is for the offline tests only.
R=${UHALE_TEST_ROOT:-}
host=$1 port=$2
case "$host" in ''|*[!0-9.]*) echo "usage: egress-check.sh LAN_HOST(IPv4) LAN_PORT"; echo "EGRESS_INCONCLUSIVE usage"; exit 2 ;; esac
case "$port" in ''|*[!0-9]*) echo "usage: egress-check.sh LAN_HOST(IPv4) LAN_PORT"; echo "EGRESS_INCONCLUSIVE usage"; exit 2 ;; esac
WANT_V4=9
WANT_V6=5
r=0

# The first netcat that reaches the LAN service is used for the internet tests too.
NC=
for t in nc "toybox nc" "busybox nc" "/system/bin/busybox nc"; do
  if $t -w 3 "$host" "$port" < /dev/null > /dev/null 2>&1; then NC=$t; break; fi
done
if [ -z "$NC" ]; then
  echo "BAD  no netcat could reach $host:$port (is the service up? is it on the LAN?)"
  echo "EGRESS_INCONCLUSIVE no positive control"
  exit 1
fi
echo "ok   LAN tcp $host:$port with '$NC' (pass)"

rejects() {
  line=$(iptables -w -L oem_out -v -n -x 2>/dev/null | grep REJECT)
  set -- $line
  echo "${1:-0}"
}

t() {  # t NAME EXPECT(pass|fail) COMMAND...
  name=$1 want=$2
  shift 2
  if "$@" < /dev/null > /dev/null 2>&1; then got=pass; else got=fail; fi
  if [ "$got" = "$want" ]; then echo "ok   $name ($got)"; else echo "BAD  $name (wanted $want, got $got)"; r=1; fi
}

before=$(rejects)
t "internet ping 1.1.1.1" fail ping -c 1 -W 2 1.1.1.1
t "internet tcp 1.1.1.1:443" fail $NC -w 3 1.1.1.1 443
t "internet tcp 8.8.8.8:53" fail $NC -w 3 8.8.8.8 53
after=$(rejects)
if [ "$after" -gt "$before" ] 2>/dev/null; then
  echo "ok   the REJECT rule counted $((after - before)) packets during the internet tests"
else
  echo "BAD  the REJECT rule did not count the internet tests (before $before, after $after)"
  r=1
fi

N4=$(iptables -w -S oem_out | grep -c "^-A")
N6=$(ip6tables -w -S oem_out | grep -c "^-A")
echo "oem_out rules: v4=$N4 (want $WANT_V4) v6=$N6 (want $WANT_V6)"
[ "$N4" = "$WANT_V4" ] && [ "$N6" = "$WANT_V6" ] || r=1
[ -f "$R/system/bin/oem-iptables-init.sh" ] && echo "ok   boot hook present" || echo "note: no boot hook in /system/bin (rules are live only)"
cp=$(settings get global captive_portal_detection_enabled)
if [ "$cp" = 0 ]; then
  echo "ok   captive_portal_detection_enabled=0"
else
  echo "BAD  captive_portal_detection_enabled=$cp: with the firewall, Wi-Fi may stop joining by itself"
  r=1
fi
[ $r = 0 ] && echo EGRESS_OK || echo EGRESS_FAIL

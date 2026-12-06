#!/bin/sh
# WrtMax firewall (installed as /sbin/wrtmax-firewall).
#   * Port lockdown (iptables, INPUT): HTTP on port 80 only for administration.
#     SSH (22) is blocked unless the timed SSH window is open; 23, 443, 8080 and
#     8443 are always dropped.
#   * Rogue-DHCP guard (ebtables, bridge FORWARD): DHCP server replies (UDP 67->68)
#     are dropped unless they come from the whitelisted upstream router MAC.
#     With no whitelist entry the guard only logs, so it cannot cut off the
#     network's real DHCP service.
# Idempotent: both custom chains are rebuilt from scratch on every run.

IPT=iptables
EBT=ebtables
CH_IN=WRTMAX_IN
CH_FWD=WRTMAX_FWD

say() {
	echo "wrtmax-firewall: $*"
	logger -t wrtmax-firewall "$*" 2>/dev/null
}

# ---------- port lockdown (INPUT) ----------
$IPT -N $CH_IN 2>/dev/null
$IPT -F $CH_IN
while $IPT -D INPUT -j $CH_IN 2>/dev/null; do :; done
$IPT -I INPUT 1 -j $CH_IN

$IPT -A $CH_IN -i lo -j ACCEPT
$IPT -A $CH_IN -m state --state ESTABLISHED,RELATED -j ACCEPT
$IPT -A $CH_IN -p tcp --dport 80 -j ACCEPT

if [ "$(nvram get sshd_enable)" = "1" ]; then
	$IPT -A $CH_IN -p tcp --dport 22 -j ACCEPT
	say "port 22 open (timed SSH window)"
fi

for port in 22 23 443 8080 8443; do
	$IPT -A $CH_IN -p tcp --dport "$port" -j DROP
done
say "INPUT lockdown applied (80 open; 22/23/443/8080/8443 blocked unless SSH window)"

# ---------- rogue-DHCP guard (bridge FORWARD) ----------
if [ "$(nvram get wrtmax_rogue_guard)" != "1" ]; then
	$EBT -t filter -D FORWARD -j $CH_FWD 2>/dev/null
	say "rogue-DHCP guard disabled"
elif ! command -v $EBT >/dev/null 2>&1; then
	say "ebtables not available; rogue-DHCP guard not applied"
else
	$EBT -t filter -N $CH_FWD 2>/dev/null
	$EBT -t filter -F $CH_FWD
	while $EBT -t filter -D FORWARD -j $CH_FWD 2>/dev/null; do :; done
	$EBT -t filter -I FORWARD -j $CH_FWD

	WL=$(nvram get wrtmax_dhcp_whitelist)
	if [ -n "$WL" ]; then
		$EBT -t filter -A $CH_FWD -p IPv4 --ip-proto udp --ip-sport 67 --ip-dport 68 \
			-s "$WL" -j ACCEPT
		$EBT -t filter -A $CH_FWD -p IPv4 --ip-proto udp --ip-sport 67 --ip-dport 68 \
			-j DROP
		say "rogue-DHCP guard enforcing; upstream DHCP MAC $WL allowed"
	else
		$EBT -t filter -A $CH_FWD -p IPv4 --ip-proto udp --ip-sport 67 --ip-dport 68 \
			--log-level warning --log-prefix "WRTMAX-DHCP " -j log
		say "rogue-DHCP guard in log-only mode (set the upstream router MAC to enforce)"
	fi
fi

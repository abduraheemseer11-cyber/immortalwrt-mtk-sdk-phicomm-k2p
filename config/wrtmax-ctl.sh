#!/bin/sh
# WrtMax control helper (installed as /sbin/wrtmax-ctl). Called by the WebUI
# API (httpd) and by first-boot. Subcommands:
#   clients                   list associated Wi-Fi station MACs ("<band> <mac>")
#   survey <ra0|rai0>         run a site survey; print "ch <n> <aps>" then "best <n>"
#   backup                    write /tmp/wrtmax-backup.txt (no admin password)
#   syslog                    last 120 log lines
#   ssh on <1-30>|off         open/close the timed SSH window (dropbear)
#   apply-security            re-apply firewall and spanning-tree settings
#   reboot                    reboot the device

PATH=/sbin:/usr/sbin:/bin:/usr/bin:$PATH
CMD="$1"
[ $# -gt 0 ] && shift

usage() {
	echo "usage: wrtmax-ctl {clients|survey <ifname>|backup|syslog|ssh on <min>|ssh off|apply-security|reboot}" >&2
	exit 2
}

case "$CMD" in
clients)
	for IF in ra0 rai0; do
		BAND=2g
		[ "$IF" = rai0 ] && BAND=5g
		iwpriv "$IF" get_mac_table 2>/dev/null \
			| grep -oE '([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}' \
			| sort -u \
			| while read -r mac; do echo "$BAND $mac"; done
	done
	;;

survey)
	IF="$1"
	case "$IF" in
		ra0)  CANDS="1 6 11" ;;
		rai0) CANDS="36 40 44 48 149 153 157 161" ;;
		*) usage ;;
	esac
	TMP=/tmp/wrtmax-survey.$$
	iwpriv "$IF" set SiteSurvey=1 2>/dev/null
	sleep 8
	iwpriv "$IF" get_site_survey 2>/dev/null \
		| awk '$1 ~ /^[0-9]+$/ { count[$1]++ } END { for (c in count) print "ch", c, count[c] }' \
		| sort -k2 -n > "$TMP"
	BEST=""
	BEST_N=999999
	for ch in $CANDS; do
		n=$(awk -v c="$ch" '$1 == "ch" && $2 == c { print $3 }' "$TMP")
		n=${n:-0}
		if [ "$n" -lt "$BEST_N" ]; then
			BEST="$ch"
			BEST_N="$n"
		fi
	done
	cat "$TMP"
	echo "best ${BEST:-0}"
	rm -f "$TMP"
	;;

backup)
	nvram show 2>/dev/null \
		| grep -E '^(rt_|wl_|lan_|sw_|wrtmax_|time_zone|sshd_)' \
		| grep -v '^http_passwd=' > /tmp/wrtmax-backup.txt
	;;

syslog)
	if [ -f /tmp/syslog.log ]; then
		tail -n 120 /tmp/syslog.log
	else
		logread 2>/dev/null | tail -n 120
	fi
	;;

ssh)
	case "$1" in
	on)
		MIN="$2"
		case "$MIN" in
			""|*[!0-9]*) echo "minutes must be a number" >&2; exit 2 ;;
		esac
		if [ "$MIN" -lt 1 ] || [ "$MIN" -gt 30 ]; then
			echo "minutes must be between 1 and 30" >&2
			exit 2
		fi
		UNTIL=$(( $(date +%s) + MIN * 60 ))
		nvram set sshd_enable=1
		nvram set wrtmax_ssh_until="$UNTIL"
		nvram commit
		/sbin/wrtmax-firewall >/dev/null 2>&1
		/sbin/rc restart_sshd >/dev/null 2>&1
		;;
	off)
		nvram set sshd_enable=0
		nvram set wrtmax_ssh_until=0
		nvram commit
		/sbin/wrtmax-firewall >/dev/null 2>&1
		killall -q dropbear 2>/dev/null
		/sbin/rc restart_sshd >/dev/null 2>&1
		;;
	*) usage ;;
	esac
	;;

apply-security)
	/sbin/wrtmax-firewall
	if [ "$(nvram get lan_stp)" = "1" ]; then
		brctl stp br0 on
	else
		brctl stp br0 off
	fi
	;;

reboot)
	sync
	reboot
	;;

*) usage ;;
esac

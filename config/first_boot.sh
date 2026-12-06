#!/bin/sh
# WrtMax first-boot and enforcement (installed as /sbin/wrtmax-first-boot).
# Runs once per boot from rc, before the stock started_script hook.
# Safe to re-run: every step checks state before changing it.
# Log: /tmp/wrtmax-first-boot.log (also sent to syslog with tag "wrtmax").

LOG=/tmp/wrtmax-first-boot.log
DEFAULTS=/etc_ro/wrtmax/nvram_defaults.txt
SSH_WATCH_PID=/var/run/wrtmax-ssh-watch.pid
WDT_PID=/var/run/wrtmax-wdt.pid

log() {
	echo "$(date '+%F %T') $*" >> "$LOG"
	logger -t wrtmax "$*" 2>/dev/null
}

log "boot: start"

# 1. Wait up to 60 s for the LAN bridge that rc creates.
n=0
while [ ! -d /sys/class/net/br0 ] && [ "$n" -lt 60 ]; do
	sleep 1
	n=$((n + 1))
done
[ -d /sys/class/net/br0 ] || log "warning: br0 not present after 60 s"

# 2. Baseline nvram, applied once per flash (and again after a factory reset,
#    which clears wrtmax_init along with everything else).
if [ "$(nvram get wrtmax_init)" != "1" ]; then
	while IFS= read -r line || [ -n "$line" ]; do
		case "$line" in
			""|\#*) continue ;;
		esac
		nvram set "${line%%=*}=${line#*=}"
	done < "$DEFAULTS"
	nvram set wrtmax_init=1
	nvram commit
	log "first boot: baseline defaults applied"
fi

# 3. Security-critical values enforced on every boot. User choices made in the
#    WebUI (addresses, Wi-Fi, mode) are never overwritten here.
changed=0
if [ "$(nvram get lan_dhcpd_x)" != "0" ]; then
	nvram set lan_dhcpd_x=0
	changed=1
	log "enforced: LAN DHCP server disabled"
fi
if [ "$(nvram get sshd_wopen)" != "0" ]; then
	nvram set sshd_wopen=0
	changed=1
	log "enforced: SSH not exposed on WAN"
fi
if [ "$changed" = "1" ]; then
	nvram commit
fi

# 4. SSH is never left open across a reboot: clear any running window.
if [ "$(nvram get wrtmax_ssh_until)" != "0" ] || [ "$(nvram get sshd_enable)" = "1" ]; then
	/sbin/wrtmax-ctl ssh off
	log "ssh window cleared at boot"
fi

# 5. WAN-as-LAN: in access-point mode the WAN port joins br0 so every physical
#    port behaves as one switched LAN.
if [ "$(nvram get sw_mode)" = "3" ]; then
	WAN_IF=$(nvram get wan_ifname)
	if [ -n "$WAN_IF" ] && [ -d "/sys/class/net/$WAN_IF" ]; then
		if ! brctl show br0 2>/dev/null | sed -n 's/.*[[:space:]]//p' | grep -qx "$WAN_IF"; then
			brctl addif br0 "$WAN_IF" && log "WAN-as-LAN: $WAN_IF bridged into br0"
		fi
	fi
fi

# 6. Spanning tree, driven by the lan_stp toggle (on by default).
if [ "$(nvram get lan_stp)" = "1" ]; then
	brctl stp br0 on
	log "STP enabled on br0"
else
	brctl stp br0 off
	log "STP disabled on br0"
fi

# 7. Kernel tuning for a small-RAM access point.
cat > /etc/sysctl.conf 2>/dev/null <<EOF
vm.min_free_kbytes = 4096
vm.swappiness = 10
EOF
[ -w /proc/sys/vm/min_free_kbytes ] && echo 4096 > /proc/sys/vm/min_free_kbytes
[ -w /proc/sys/vm/swappiness ] && echo 10 > /proc/sys/vm/swappiness
log "sysctl: min_free_kbytes=4096 swappiness=10"

# 8. Services WrtMax must never run (no cwmpd/tr064 in this tree; kill if present).
killall -q cwmpd 2>/dev/null
killall -q tr064 2>/dev/null

# 9. Hardware watchdog feeder, only when the MT7621 watchdog device exists.
if [ -c /dev/watchdog ]; then
	if [ ! -f "$WDT_PID" ] || ! kill -0 "$(cat "$WDT_PID" 2>/dev/null)" 2>/dev/null; then
		( while true; do echo 1 > /dev/watchdog 2>/dev/null; sleep 10; done ) &
		echo $! > "$WDT_PID"
		log "hardware watchdog feeder started"
	fi
else
	log "hardware watchdog device absent; feeder not started"
fi

# 10. Rogue-DHCP guard and port lockdown.
/sbin/wrtmax-firewall >> "$LOG" 2>&1

# 11. SSH window expiry watcher (disables SSH when the timer runs out).
if [ ! -f "$SSH_WATCH_PID" ] || ! kill -0 "$(cat "$SSH_WATCH_PID" 2>/dev/null)" 2>/dev/null; then
	(
		while true; do
			until_ts=$(nvram get wrtmax_ssh_until)
			now=$(date +%s)
			if [ "${until_ts:-0}" -gt 0 ] && [ "$now" -ge "$until_ts" ]; then
				/sbin/wrtmax-ctl ssh off
				log "ssh window expired; SSH disabled"
			fi
			sleep 20
		done
	) &
	echo $! > "$SSH_WATCH_PID"
fi

log "boot: done"

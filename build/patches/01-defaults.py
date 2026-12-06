#!/usr/bin/env python3
"""WrtMax nvram defaults for rt-n56u trunk/user/shared/defaults.c.

usage: 01-defaults.py <path/to/defaults.c>

Each key in OVERRIDES is rewritten in place (every occurrence, so the #if
branches stay consistent). Keys that do not exist upstream are inserted at the
top of router_defaults[]. The script is idempotent and fails loudly when the
anchor line moves or a rewritten value cannot be found afterwards.
"""
import os
import re
import sys

ANCHOR = "struct nvram_pair router_defaults[] = {"

OVERRIDES = [
    # Operation mode 3 = Access Point (Ethernet converter, WAN bridged into br0).
    ("sw_mode", "3"),
    # Static management address; LAN DHCP server and DHCP client both off.
    ("lan_proto_x", "0"),           # 1 = obtain address from upstream DHCP, 0 = static
    ("lan_ipaddr", "192.168.1.20"),
    ("lan_netmask", "255.255.255.0"),
    ("lan_gateway", "192.168.1.1"),
    ("lan_dns_x", "0"),             # 0 = static DNS
    ("lan_dns1", "192.168.1.1"),
    ("lan_dhcpd_x", "0"),           # LAN DHCP server disabled
    ("lan_stp", "1"),               # spanning tree on by default
    # SSH is off by default; the WebUI enables it for a bounded window only.
    ("sshd_enable", "0"),
    ("sshd_wopen", "0"),
    # 2.4 GHz (rt_*): open network, channel 6, 20 MHz, 100 % power, Saudi Arabia.
    ("rt_ssid", "AbduRaheem_2G"),
    ("rt_auth_mode", "open"),
    ("rt_wpa_mode", "0"),
    ("rt_channel", "6"),
    ("rt_HT_BW", "0"),              # 0 = 20 MHz, 1 = 20/40 MHz
    ("rt_TxPower", "100"),
    ("rt_country_code", "SA"),
    ("rt_mode_x", "0"),             # WDS mode 0 = access point only
    # 5 GHz (wl_*): open network, channel 36, 20/40 MHz, 100 % power, Saudi Arabia.
    ("wl_ssid", "AbduRaheem_5G"),
    ("wl_auth_mode", "open"),
    ("wl_wpa_mode", "0"),
    ("wl_channel", "36"),
    ("wl_HT_BW", "1"),              # 1 = 20/40 MHz
    ("wl_TxPower", "100"),
    ("wl_country_code", "SA"),
    ("wl_mode_x", "0"),
    # WrtMax identity and protection state.
    ("wrtmax_brand", "WrtMax"),
    ("wrtmax_support", "776 538 297"),
    ("wrtmax_rogue_guard", "1"),
    ("wrtmax_dhcp_whitelist", ""),
    ("wrtmax_ssh_until", "0"),
    ("wrtmax_init", "0"),
    ("wrtmax_fw_ver", os.environ.get("WRTMAX_VERSION", "dev")),
]


def esc(value):
    return value.replace("\\", "\\\\").replace('"', '\\"')


def entry_pattern(key):
    return re.compile(r'\{\s*"%s"\s*,\s*[^{}]*?\}' % re.escape(key))


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: 01-defaults.py <defaults.c>")
    path = sys.argv[1]
    with open(path, encoding="utf-8", errors="surrogateescape") as fh:
        text = fh.read()

    if text.count(ANCHOR + "\n") != 1:
        sys.exit("anchor '%s' not found exactly once in %s" % (ANCHOR, path))

    missing = []
    for key, value in OVERRIDES:
        text, count = entry_pattern(key).subn('{ "%s", "%s" }' % (key, esc(value)), text)
        if count:
            print("  rewrite %-22s x%d" % (key, count))
        else:
            missing.append((key, value))
            print("  insert  %s" % key)

    if missing:
        block = "".join('\t{ "%s", "%s" },\n' % (k, esc(v)) for k, v in missing)
        text = text.replace(ANCHOR + "\n", ANCHOR + "\n" + block, 1)

    with open(path, "w", encoding="utf-8", errors="surrogateescape") as fh:
        fh.write(text)

    for key, value in OVERRIDES:
        check = r'\{\s*"%s"\s*,\s*"%s"\s*\}' % (re.escape(key), re.escape(esc(value)))
        if not re.search(check, text):
            sys.exit("verification failed for key %s" % key)
    print("defaults.c: %d WrtMax overrides applied" % len(OVERRIDES))


if __name__ == "__main__":
    main()

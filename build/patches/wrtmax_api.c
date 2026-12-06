/*
 * WrtMax management API for the rt-n56u httpd.
 *
 * Included by web_ex.c (see 02-httpd-api.py), so it uses that file's helpers:
 * nvram_safe_get / nvram_set / nvram_commit, notify_rc, get_login_safe and the
 * global auth_nvram_changed from httpd.c. Registered in mime_handlers[] as:
 *
 *   wrtmax.cgi*           GET  a=status|clients|survey|syslog
 *                         POST a=save_wifi|save_lan|save_mode|save_security|
 *                                ssh|password|restore|reboot|factory_reset
 *   wrtmax-backup.txt*    GET  nvram backup (plain text, key=value)
 *
 * Every response is JSON. Failures carry an "error" code that the WebUI maps
 * to a translated message. POST actions require a logged-in session on top of
 * the httpd Basic-auth gate that protects every handler.
 */
#include <stdarg.h>
#include <stdio.h>
#include <string.h>

#define WM_FIELDS	32
#define WM_KEYLEN	32
#define WM_VALLEN	4096
#define WM_BODYLEN	8192
#define WM_RESPLEN	16384

#define WM_FAIL(code)	do { wm_error(code); return; } while (0)

extern int auth_nvram_changed;

static char wm_key[WM_FIELDS][WM_KEYLEN];
static char wm_val[WM_FIELDS][WM_VALLEN];
static int wm_nf;
static char wm_resp[WM_RESPLEN];
static int wm_rlen;
static int wm_posted;

/* ---------- response buffer ---------- */

static void
wm_put(const char *s)
{
	size_t l = strlen(s);

	if (wm_rlen + l >= sizeof(wm_resp) - 1)
		l = sizeof(wm_resp) - 1 - wm_rlen;
	memcpy(wm_resp + wm_rlen, s, l);
	wm_rlen += (int)l;
	wm_resp[wm_rlen] = '\0';
}

static void
wm_putf(const char *fmt, ...)
{
	char tmp[512];
	va_list ap;

	va_start(ap, fmt);
	vsnprintf(tmp, sizeof(tmp), fmt, ap);
	va_end(ap);
	wm_put(tmp);
}

static void
wm_jstr(const char *s)
{
	char one[3];

	wm_put("\"");
	for (; *s; s++) {
		unsigned char c = (unsigned char)*s;

		if (c == '"' || c == '\\') {
			one[0] = '\\';
			one[1] = (char)c;
			one[2] = '\0';
		} else if (c < 0x20) {
			one[0] = ' ';
			one[1] = '\0';
		} else {
			one[0] = (char)c;
			one[1] = '\0';
		}
		wm_put(one);
	}
	wm_put("\"");
}

static void
wm_reset(void)
{
	wm_rlen = 0;
	wm_resp[0] = '\0';
}

static void
wm_error(const char *code)
{
	wm_reset();
	wm_putf("{\"ok\":false,\"error\":\"%s\"}", code);
}

static void
wm_ok(const char *extra)
{
	wm_reset();
	wm_putf("{\"ok\":true%s}", extra);
}

/* ---------- request parsing ---------- */

static void
wm_unescape(char *s)
{
	char *d = s;
	unsigned int c;

	while (*s) {
		if (*s == '+') {
			*d++ = ' ';
			s++;
		} else if (*s == '%' && s[1] && s[2] && sscanf(s + 1, "%2x", &c) == 1) {
			*d++ = (char)c;
			s += 3;
		} else {
			*d++ = *s++;
		}
	}
	*d = '\0';
}

static void
wm_parse(char *s)
{
	char *pair, *eq, *next;

	wm_nf = 0;
	while (s && *s && wm_nf < WM_FIELDS) {
		next = strchr(s, '&');
		if (next)
			*next++ = '\0';
		pair = s;
		eq = strchr(pair, '=');
		if (eq)
			*eq++ = '\0';
		wm_unescape(pair);
		strncpy(wm_key[wm_nf], pair, WM_KEYLEN - 1);
		wm_key[wm_nf][WM_KEYLEN - 1] = '\0';
		if (eq)
			wm_unescape(eq);
		strncpy(wm_val[wm_nf], eq ? eq : "", WM_VALLEN - 1);
		wm_val[wm_nf][WM_VALLEN - 1] = '\0';
		wm_nf++;
		s = next;
	}
}

static const char *
wm_get(const char *key)
{
	int i;

	for (i = 0; i < wm_nf; i++)
		if (strcmp(wm_key[i], key) == 0)
			return wm_val[i];
	return "";
}

/* ---------- validators ---------- */

static int
wm_num(const char *s, int lo, int hi, int *out)
{
	const char *p = s;
	int v = 0;

	if (!*p || strlen(s) > 4)
		return 0;
	for (; *p; p++) {
		if (*p < '0' || *p > '9')
			return 0;
		v = v * 10 + (*p - '0');
	}
	if (v < lo || v > hi)
		return 0;
	*out = v;
	return 1;
}

static int
wm_ipv4(const char *s)
{
	unsigned int a, b, c, d;
	char extra;

	if (sscanf(s, "%u.%u.%u.%u%c", &a, &b, &c, &d, &extra) != 4)
		return 0;
	return a < 256 && b < 256 && c < 256 && d < 256;
}

static int
wm_mask_ok(const char *s)
{
	unsigned int a, b, c, d, m, inv;

	if (!wm_ipv4(s))
		return 0;
	sscanf(s, "%u.%u.%u.%u", &a, &b, &c, &d);
	m = (a << 24) | (b << 16) | (c << 8) | d;
	inv = ~m;
	return (inv & (inv + 1)) == 0;	/* contiguous run of ones */
}

static int
wm_hex(char c)
{
	return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
}

static int
wm_mac(const char *s)
{
	int i;

	if (strlen(s) != 17)
		return 0;
	for (i = 0; i < 17; i++) {
		if (i % 3 == 2) {
			if (s[i] != ':')
				return 0;
		} else if (!wm_hex(s[i])) {
			return 0;
		}
	}
	return 1;
}

static int
wm_text(const char *s, int minlen, int maxlen, int allow_space)
{
	size_t n = strlen(s), i;

	if (n < (size_t)minlen || n > (size_t)maxlen)
		return 0;
	for (i = 0; i < n; i++) {
		unsigned char c = (unsigned char)s[i];

		if (c < 0x20 || c == 0x7f)
			return 0;
		if (c == ' ' && !allow_space)
			return 0;
		if (strchr("\"'\\`;&|<>$", c))
			return 0;
	}
	return 1;
}

static int
wm_country(const char *s)
{
	return strlen(s) == 2 && s[0] >= 'A' && s[0] <= 'Z' && s[1] >= 'A' && s[1] <= 'Z';
}

static int
wm_channel_ok(const char *band, int ch)
{
	static const int g5[] = {
		36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128,
		132, 136, 140, 144, 149, 153, 157, 161, 165
	};
	unsigned int i;

	if (!strcmp(band, "2g"))
		return ch >= 1 && ch <= 13;
	for (i = 0; i < sizeof(g5) / sizeof(g5[0]); i++)
		if (g5[i] == ch)
			return 1;
	return 0;
}

/* Maps a bandwidth in MHz to the nvram HT_BW code (2.4 GHz: 0/1, 5 GHz: 0/1/2). */
static int
wm_bw_code(const char *band, const char *bw, int *code)
{
	int v;

	if (!wm_num(bw, 20, 80, &v))
		return 0;
	if (v == 20)
		*code = 0;
	else if (v == 40)
		*code = 1;
	else if (v == 80 && !strcmp(band, "5g"))
		*code = 2;
	else
		return 0;
	return 1;
}

/* ---------- nvram helpers ---------- */

static void
wm_setk(const char *prefix, const char *suffix, const char *val)
{
	char key[64];

	snprintf(key, sizeof(key), "%s%s", prefix, suffix);
	nvram_set(key, val);
}

static void
wm_reboot_later(void)
{
	system("(sleep 3; reboot) >/dev/null 2>&1 &");
}

/* ---------- POST actions ---------- */

static void
wm_save_wifi(void)
{
	const char *band = wm_get("band");
	int is5 = !strcmp(band, "5g");
	const char *prefix = is5 ? "wl_" : "rt_";
	const char *ssid = wm_get("ssid");
	const char *auth = wm_get("auth");
	const char *psk = wm_get("psk");
	const char *cc = wm_get("country");
	int ch = 0, txp = 0, bw = 0, wpa = 0;
	char chbuf[8], txbuf[8], bwbuf[4];

	if (strcmp(band, "2g") && strcmp(band, "5g"))
		WM_FAIL("bad_band");
	if (!wm_text(ssid, 1, 32, 1))
		WM_FAIL("bad_ssid");
	if (!wm_num(wm_get("channel"), 1, 165, &ch) || !wm_channel_ok(band, ch))
		WM_FAIL("bad_channel");
	if (!wm_bw_code(band, wm_get("bw"), &bw))
		WM_FAIL("bad_bandwidth");
	if (!wm_num(wm_get("txpower"), 1, 100, &txp))
		WM_FAIL("bad_txpower");
	if (!wm_country(cc))
		WM_FAIL("bad_country");
	if (!strcmp(auth, "open")) {
		wpa = 0;
	} else if (!strcmp(auth, "psk")) {
		if (!wm_text(psk, 8, 63, 1))
			WM_FAIL("bad_psk");
		wpa = 2;
	} else {
		WM_FAIL("bad_auth");
	}

	snprintf(chbuf, sizeof(chbuf), "%d", ch);
	snprintf(txbuf, sizeof(txbuf), "%d", txp);
	snprintf(bwbuf, sizeof(bwbuf), "%d", bw);

	wm_setk(prefix, "ssid", ssid);
	wm_setk(prefix, "auth_mode", wpa ? "psk" : "open");
	wm_setk(prefix, "wpa_mode", wpa ? "2" : "0");
	if (wpa)
		wm_setk(prefix, "wpa_psk", psk);
	wm_setk(prefix, "channel", chbuf);
	wm_setk(prefix, "HT_BW", bwbuf);
	wm_setk(prefix, "TxPower", txbuf);
	wm_setk(prefix, "country_code", cc);
	nvram_commit();
	notify_rc(is5 ? "control_wifi_config_wl" : "control_wifi_config_rt");
	wm_ok("");
}

static void
wm_save_lan(void)
{
	const char *ip = wm_get("ip");
	const char *mask = wm_get("mask");
	const char *gw = wm_get("gateway");
	const char *dns = wm_get("dns");

	if (!wm_ipv4(ip))
		WM_FAIL("bad_ip");
	if (!wm_mask_ok(mask))
		WM_FAIL("bad_mask");
	if (gw[0] && !wm_ipv4(gw))
		WM_FAIL("bad_gateway");
	if (dns[0] && !wm_ipv4(dns))
		WM_FAIL("bad_dns");

	/* Static management address; the LAN DHCP server is never enabled from the UI. */
	nvram_set("lan_proto_x", "0");
	nvram_set("lan_dhcpd_x", "0");
	nvram_set("lan_ipaddr", ip);
	nvram_set("lan_netmask", mask);
	nvram_set("lan_gateway", gw);
	nvram_set("lan_dns_x", "0");
	nvram_set("lan_dns1", dns);
	nvram_commit();
	wm_ok(",\"reboot_required\":true");
}

static void
wm_save_mode(void)
{
	const char *m = wm_get("mode");
	const char *code;

	if (!strcmp(m, "ap"))
		code = "0";
	else if (!strcmp(m, "ap_wds"))
		code = "2";
	else if (!strcmp(m, "client"))
		code = "3";
	else if (!strcmp(m, "client_wds"))
		code = "4";
	else
		WM_FAIL("bad_mode");

	nvram_set("sw_mode", "3");
	nvram_set("rt_mode_x", code);
	nvram_set("wl_mode_x", code);
	nvram_commit();
	wm_ok(",\"reboot_required\":true");
}

static void
wm_save_security(void)
{
	const char *guard = wm_get("guard");
	const char *stp = wm_get("stp");
	const char *wl = wm_get("whitelist");

	if (strcmp(guard, "0") && strcmp(guard, "1"))
		WM_FAIL("bad_value");
	if (strcmp(stp, "0") && strcmp(stp, "1"))
		WM_FAIL("bad_value");
	if (wl[0] && !wm_mac(wl))
		WM_FAIL("bad_mac");

	nvram_set("wrtmax_rogue_guard", guard);
	nvram_set("wrtmax_dhcp_whitelist", wl);
	nvram_set("lan_stp", stp);
	nvram_commit();
	system("/sbin/wrtmax-ctl apply-security >/dev/null 2>&1");
	wm_ok("");
}

static void
wm_ssh(void)
{
	const char *on = wm_get("enable");
	char cmd[96];
	int minutes = 0;

	if (!strcmp(on, "1")) {
		if (!wm_num(wm_get("minutes"), 1, 30, &minutes))
			WM_FAIL("bad_minutes");
		snprintf(cmd, sizeof(cmd), "/sbin/wrtmax-ctl ssh on %d >/dev/null 2>&1", minutes);
	} else if (!strcmp(on, "0")) {
		snprintf(cmd, sizeof(cmd), "/sbin/wrtmax-ctl ssh off >/dev/null 2>&1");
	} else {
		WM_FAIL("bad_value");
	}
	system(cmd);
	wm_ok("");
}

static void
wm_password(void)
{
	const char *oldp = wm_get("old");
	const char *newp = wm_get("new");

	if (strcmp(oldp, nvram_safe_get("http_passwd")))
		WM_FAIL("bad_password");
	if (!wm_text(newp, 5, 32, 0))
		WM_FAIL("bad_new_password");

	nvram_set("http_passwd", newp);
	nvram_commit();
	auth_nvram_changed = 1;
	wm_ok("");
}

static int
wm_restore_key_ok(const char *k)
{
	static const char *prefixes[] = { "rt_", "wl_", "lan_", "sw_", "wrtmax_", "time_zone", NULL };
	const char *p;
	int i;

	if (!*k)
		return 0;
	for (i = 0; prefixes[i]; i++)
		if (!strncmp(k, prefixes[i], strlen(prefixes[i])))
			break;
	if (!prefixes[i])
		return 0;
	for (p = k; *p; p++)
		if (!((*p >= 'a' && *p <= 'z') || (*p >= 'A' && *p <= 'Z') ||
		      (*p >= '0' && *p <= '9') || *p == '_'))
			return 0;
	return 1;
}

/* Parses "key=value" lines; pass 0 validates, pass 1 applies. */
static int
wm_restore_pass(char *cfg, int apply)
{
	char *s = cfg, *nl, *eq;
	int lines = 0;

	while (*s) {
		nl = strchr(s, '\n');
		if (nl)
			*nl = '\0';
		if (s[0] && s[0] != '#') {
			size_t l = strlen(s);
			int ok;

			if (l && s[l - 1] == '\r')
				s[l - 1] = '\0';
			eq = strchr(s, '=');
			if (!eq)
				return -1;
			*eq = '\0';
			ok = wm_restore_key_ok(s) && wm_text(eq + 1, 0, 255, 1);
			*eq = '=';
			if (!ok)
				return -1;
			if (apply) {
				*eq = '\0';
				nvram_set(s, eq + 1);
				*eq = '=';
			}
			lines++;
		}
		if (!nl)
			break;
		s = nl + 1;
	}
	return lines;
}

static void
wm_restore(void)
{
	static char cfg[WM_VALLEN];
	int lines;

	strncpy(cfg, wm_get("cfg"), sizeof(cfg) - 1);
	cfg[sizeof(cfg) - 1] = '\0';
	lines = wm_restore_pass(cfg, 0);
	if (lines <= 0)
		WM_FAIL("bad_config");
	strncpy(cfg, wm_get("cfg"), sizeof(cfg) - 1);
	cfg[sizeof(cfg) - 1] = '\0';
	wm_restore_pass(cfg, 1);
	nvram_commit();
	wm_ok(",\"reboot_required\":true");
}

static void
wm_factory_reset(void)
{
	if (strcmp(wm_get("confirm"), "RESET"))
		WM_FAIL("confirm_required");
	nvram_set("restore_defaults", "1");
	nvram_commit();
	wm_reboot_later();
	wm_ok("");
}

/* ---------- GET responses ---------- */

static void
wm_radio_json(const char *band, const char *prefix)
{
	char key[64];

	wm_putf("\"%s\":{", band);
	snprintf(key, sizeof(key), "%sssid", prefix);
	wm_put("\"ssid\":");
	wm_jstr(nvram_safe_get(key));
	snprintf(key, sizeof(key), "%sauth_mode", prefix);
	wm_put(",\"auth\":");
	wm_jstr(nvram_safe_get(key));
	snprintf(key, sizeof(key), "%schannel", prefix);
	wm_put(",\"channel\":");
	wm_jstr(nvram_safe_get(key));
	snprintf(key, sizeof(key), "%sHT_BW", prefix);
	wm_put(",\"bw_code\":");
	wm_jstr(nvram_safe_get(key));
	snprintf(key, sizeof(key), "%sTxPower", prefix);
	wm_put(",\"txpower\":");
	wm_jstr(nvram_safe_get(key));
	snprintf(key, sizeof(key), "%scountry_code", prefix);
	wm_put(",\"country\":");
	wm_jstr(nvram_safe_get(key));
	snprintf(key, sizeof(key), "%sradio_x", prefix);
	wm_put(",\"radio\":");
	wm_jstr(nvram_safe_get(key));
	wm_put("}");
}

static void
wm_status(void)
{
	FILE *fp;
	char line[256], l1[16] = "0", l5[16] = "0", l15[16] = "0";
	unsigned long up = 0, mem_total = 0, mem_free = 0;
	int first = 1;

	fp = fopen("/proc/uptime", "r");
	if (fp) {
		if (fscanf(fp, "%lu", &up) != 1)
			up = 0;
		fclose(fp);
	}
	fp = fopen("/proc/loadavg", "r");
	if (fp) {
		if (fgets(line, sizeof(line), fp))
			sscanf(line, "%15s %15s %15s", l1, l5, l15);
		fclose(fp);
	}
	fp = fopen("/proc/meminfo", "r");
	if (fp) {
		while (fgets(line, sizeof(line), fp)) {
			sscanf(line, "MemTotal: %lu", &mem_total);
			sscanf(line, "MemFree: %lu", &mem_free);
		}
		fclose(fp);
	}

	wm_reset();
	wm_put("{\"ok\":true,\"brand\":\"WrtMax\",\"subtitle\":\"FIRMWARE SOLUTIONS\",\"model\":\"K2P\"");
	wm_put(",\"fw\":");
	wm_jstr(nvram_safe_get("wrtmax_fw_ver"));
	wm_put(",\"sw_mode\":");
	wm_jstr(nvram_safe_get("sw_mode"));
	wm_put(",\"lan_ip\":");
	wm_jstr(nvram_safe_get("lan_ipaddr"));
	wm_put(",\"lan_mask\":");
	wm_jstr(nvram_safe_get("lan_netmask"));
	wm_put(",\"lan_gw\":");
	wm_jstr(nvram_safe_get("lan_gateway"));
	wm_put(",\"lan_dns\":");
	wm_jstr(nvram_safe_get("lan_dns1"));
	wm_put(",\"wds_mode\":");
	wm_jstr(nvram_safe_get("rt_mode_x"));
	wm_put(",\"lan_stp\":");
	wm_jstr(nvram_safe_get("lan_stp"));
	wm_put(",\"lan_dhcpd\":");
	wm_jstr(nvram_safe_get("lan_dhcpd_x"));
	wm_put(",\"rogue_guard\":");
	wm_jstr(nvram_safe_get("wrtmax_rogue_guard"));
	wm_put(",\"dhcp_whitelist\":");
	wm_jstr(nvram_safe_get("wrtmax_dhcp_whitelist"));
	wm_put(",\"ssh_enabled\":");
	wm_jstr(nvram_safe_get("sshd_enable"));
	wm_put(",\"ssh_until\":");
	wm_jstr(nvram_safe_get("wrtmax_ssh_until"));
	wm_putf(",\"uptime\":%lu", up);
	wm_put(",\"load\":[");
	wm_jstr(l1);
	wm_put(",");
	wm_jstr(l5);
	wm_put(",");
	wm_jstr(l15);
	wm_put("]");
	wm_putf(",\"mem_total_kb\":%lu,\"mem_free_kb\":%lu", mem_total, mem_free);
	wm_put(",\"wifi\":{");
	wm_radio_json("2g", "rt_");
	wm_put(",");
	wm_radio_json("5g", "wl_");
	wm_put("}");

	wm_put(",\"arp\":[");
	fp = fopen("/proc/net/arp", "r");
	if (fp) {
		char ip[32], flags[16], mac[32], dev[32];

		if (fgets(line, sizeof(line), fp) == NULL)	/* skip header row */
			line[0] = '\0';
		while (fgets(line, sizeof(line), fp)) {
			if (sscanf(line, "%31s %*s %15s %31s %*s %31s", ip, flags, mac, dev) != 4)
				continue;
			if (!first)
				wm_put(",");
			first = 0;
			wm_put("{\"ip\":");
			wm_jstr(ip);
			wm_put(",\"mac\":");
			wm_jstr(mac);
			wm_put(",\"dev\":");
			wm_jstr(dev);
			wm_put("}");
		}
		fclose(fp);
	}
	wm_put("]}");
}

static void
wm_clients(void)
{
	FILE *fp;
	char line[128], band[8], mac[24];
	int first = 1;

	wm_reset();
	wm_put("{\"ok\":true,\"wifi\":[");
	fp = popen("/sbin/wrtmax-ctl clients 2>/dev/null", "r");
	while (fp && fgets(line, sizeof(line), fp)) {
		if (sscanf(line, "%7s %23s", band, mac) != 2 || !wm_mac(mac))
			continue;
		if (!first)
			wm_put(",");
		first = 0;
		wm_put("{\"band\":");
		wm_jstr(band);
		wm_put(",\"mac\":");
		wm_jstr(mac);
		wm_put("}");
	}
	if (fp)
		pclose(fp);
	wm_put("]}");
}

static void
wm_survey(void)
{
	const char *band = wm_get("band");
	char cmd[96], line[128];
	FILE *fp;
	int ch, n, best = 0, first = 1;

	if (!strcmp(band, "2g"))
		strcpy(cmd, "/sbin/wrtmax-ctl survey ra0 2>/dev/null");
	else if (!strcmp(band, "5g"))
		strcpy(cmd, "/sbin/wrtmax-ctl survey rai0 2>/dev/null");
	else
		WM_FAIL("bad_band");

	wm_reset();
	wm_put("{\"ok\":true,\"channels\":[");
	fp = popen(cmd, "r");
	while (fp && fgets(line, sizeof(line), fp)) {
		if (sscanf(line, "ch %d %d", &ch, &n) == 2) {
			if (!first)
				wm_put(",");
			first = 0;
			wm_putf("{\"ch\":%d,\"aps\":%d}", ch, n);
		} else if (sscanf(line, "best %d", &ch) == 1) {
			best = ch;
		}
	}
	if (fp)
		pclose(fp);
	wm_putf("],\"best\":%d}", best);
}

static void
wm_syslog(void)
{
	FILE *fp;
	char line[256];
	size_t l;
	int first = 1;

	wm_reset();
	wm_put("{\"ok\":true,\"lines\":[");
	fp = popen("/sbin/wrtmax-ctl syslog 2>/dev/null", "r");
	while (fp && fgets(line, sizeof(line), fp)) {
		l = strlen(line);
		while (l && (line[l - 1] == '\n' || line[l - 1] == '\r'))
			line[--l] = '\0';
		if (!first)
			wm_put(",");
		first = 0;
		wm_jstr(line);
	}
	if (fp)
		pclose(fp);
	wm_put("]}");
}

/* ---------- dispatch and httpd entry points ---------- */

static void
wm_dispatch(int posted)
{
	const char *a = wm_get("a");

	wm_reset();
	if (!strcmp(a, "status")) {
		wm_status();
	} else if (!strcmp(a, "clients")) {
		wm_clients();
	} else if (!strcmp(a, "survey")) {
		wm_survey();
	} else if (!strcmp(a, "syslog")) {
		wm_syslog();
	} else if (posted) {
		if (!get_login_safe())
			WM_FAIL("unauthorized");
		if (!strcmp(a, "save_wifi"))
			wm_save_wifi();
		else if (!strcmp(a, "save_lan"))
			wm_save_lan();
		else if (!strcmp(a, "save_mode"))
			wm_save_mode();
		else if (!strcmp(a, "save_security"))
			wm_save_security();
		else if (!strcmp(a, "ssh"))
			wm_ssh();
		else if (!strcmp(a, "password"))
			wm_password();
		else if (!strcmp(a, "restore"))
			wm_restore();
		else if (!strcmp(a, "reboot"))
			wm_reboot_later(), wm_ok("");
		else if (!strcmp(a, "factory_reset"))
			wm_factory_reset();
		else
			WM_FAIL("unknown_action");
	} else {
		WM_FAIL("unknown_action");
	}
}

static void
do_wrtmax_input(const char *url, FILE *stream, int clen, char *boundary)
{
	static char body[WM_BODYLEN];
	int n;

	wm_posted = 1;
	wm_nf = 0;
	if (clen <= 0 || clen >= (int)sizeof(body)) {
		wm_error("body_too_large");
		return;
	}
	n = (int)fread(body, 1, (size_t)clen, stream);
	body[n > 0 ? n : 0] = '\0';
	wm_parse(body);
	wm_dispatch(1);
}

static void
do_wrtmax_output(const char *url, FILE *stream)
{
	static char query[256];
	const char *q;

	if (!wm_posted) {
		wm_nf = 0;
		q = strchr(url, '?');
		if (q) {
			strncpy(query, q + 1, sizeof(query) - 1);
			query[sizeof(query) - 1] = '\0';
			wm_parse(query);
		}
		wm_dispatch(0);
	}
	fputs(wm_resp, stream);
	wm_posted = 0;
	wm_reset();
}

static void
do_wrtmax_backup(const char *url, FILE *stream)
{
	FILE *fp;
	char line[512];

	system("/sbin/wrtmax-ctl backup >/dev/null 2>&1");
	fp = fopen("/tmp/wrtmax-backup.txt", "r");
	if (!fp) {
		fputs("# backup unavailable\n", stream);
		return;
	}
	while (fgets(line, sizeof(line), fp))
		fputs(line, stream);
	fclose(fp);
}

/* WrtMax SPA: navigation, dashboard and the nine configuration sections.
   Plain JavaScript, no framework. Data comes from js/api.js; labels from js/i18n.js. */
(function () {
  'use strict';

  var CH_2G = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
  var CH_5G = [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128,
    132, 136, 140, 144, 149, 153, 157, 161, 165];
  var BW_MHZ = ['20', '40', '80'];
  var WDS_TO_MODE = { '0': 'ap', '2': 'ap_wds', '3': 'client', '4': 'client_wds' };
  var SECTIONS = [
    { id: 'dashboard', icon: '▦', key: 'nav.dashboard' },
    { id: 'network', icon: '⇄', key: 'nav.network' },
    { id: 'wifi2', icon: '◔', key: 'nav.wifi24' },
    { id: 'wifi5', icon: '◑', key: 'nav.wifi5' },
    { id: 'mode', icon: '⚙', key: 'nav.mode' },
    { id: 'security', icon: '⛨', key: 'nav.security' },
    { id: 'dhcp', icon: '⌁', key: 'nav.dhcp' },
    { id: 'system', icon: '☰', key: 'nav.system' },
    { id: 'about', icon: 'ⓘ', key: 'nav.about' }
  ];

  var state = { status: null, clients: null, survey: {}, syslog: null, reboot: false, current: 'dashboard' };
  var el = {};

  function t(key) { return WrtI18n.t(key); }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function errText(err) {
    var key = err && err.code ? 'err.' + err.code : 'err.generic';
    var text = t(key);
    return text !== key ? text : t('err.generic');
  }

  function toast(message, kind) {
    var node = document.createElement('div');
    node.className = 'toast ' + (kind || '');
    node.textContent = message;
    el.toasts.appendChild(node);
    setTimeout(function () { node.remove(); }, 4200);
  }

  function fmtUptime(seconds) {
    var d = Math.floor(seconds / 86400);
    var h = Math.floor((seconds % 86400) / 3600);
    var m = Math.floor((seconds % 3600) / 60);
    if (d) { return d + 'd ' + h + 'h ' + m + 'm'; }
    if (h) { return h + 'h ' + m + 'm'; }
    return m + 'm ' + (seconds % 60) + 's';
  }

  function badge(label, on) {
    return '<span class="badge ' + (on ? 'ok' : 'off') + '">' + esc(label) + '</span>';
  }

  function renderBadges() {
    var s = state.status;
    if (!s) { el.badges.innerHTML = ''; return; }
    el.badges.innerHTML =
      badge(t('status.wifi24') + ': ' + (s.wifi['2g'].ssid || '-'), s.wifi['2g'].radio === '1') +
      badge(t('status.wifi5') + ': ' + (s.wifi['5g'].ssid || '-'), s.wifi['5g'].radio === '1') +
      badge(t('status.lan') + ' ' + s.lan_ip, true) +
      badge(t('status.stp'), s.lan_stp === '1');
  }

  function loading() {
    return '<div class="card"><span class="muted">' + esc(t('common.loading')) + '</span></div>';
  }

  function title(key, right) {
    return '<div class="page-title"><h1>' + esc(t(key)) + '</h1>' + (right || '') + '</div>';
  }

  function field(name, label, value, type, hint, attrs) {
    return '<div class="field"><label for="f-' + name + '">' + esc(label) + '</label>' +
      '<input id="f-' + name + '" name="' + name + '" type="' + (type || 'text') + '" value="' +
      esc(value) + '"' + (attrs || '') + '>' +
      (hint ? '<span class="hint">' + esc(hint) + '</span>' : '') + '</div>';
  }

  function select(name, label, options, selected, hint) {
    var html = options.map(function (o) {
      return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(selected) ? ' selected' : '') +
        '>' + esc(o[1]) + '</option>';
    }).join('');
    return '<div class="field"><label for="f-' + name + '">' + esc(label) + '</label>' +
      '<select id="f-' + name + '" name="' + name + '">' + html + '</select>' +
      (hint ? '<span class="hint">' + esc(hint) + '</span>' : '') + '</div>';
  }

  function form(action, inner, submitKey, hidden) {
    return '<form class="stack" data-action="' + action + '" novalidate>' + (hidden || '') + inner +
      '<div class="actions"><button class="btn" type="submit">' + esc(t(submitKey)) + '</button></div></form>';
  }

  function kv(pairs) {
    return '<dl class="kv">' + pairs.map(function (p) {
      return '<dt>' + esc(t(p[0])) + '</dt><dd>' + esc(p[1]) + '</dd>';
    }).join('') + '</dl>';
  }

  /* ---------- sections ---------- */

  function viewDashboard() {
    var s = state.status;
    if (!s) { return title('nav.dashboard') + loading(); }
    var memUsed = s.mem_total_kb ? Math.round(100 * (s.mem_total_kb - s.mem_free_kb) / s.mem_total_kb) : 0;
    var memFreeMb = Math.floor((s.mem_free_kb || 0) / 1024);
    var wifi = state.clients ? state.clients.wifi : [];
    var wifiRows = wifi.map(function (c) {
      return '<tr><td>' + esc(c.band) + '</td><td>' + esc(c.mac) + '</td></tr>';
    }).join('') || '<tr><td colspan="2" class="muted">' + esc(t('common.none')) + '</td></tr>';
    var arpRows = s.arp.map(function (r) {
      return '<tr><td>' + esc(r.ip) + '</td><td>' + esc(r.mac) + '</td><td>' + esc(r.dev) + '</td></tr>';
    }).join('') || '<tr><td colspan="3" class="muted">' + esc(t('common.none')) + '</td></tr>';

    return title('nav.dashboard', '<button class="btn secondary" type="button" data-act="refresh">' +
      esc(t('common.refresh')) + '</button>') +
      '<div class="grid">' +
      metric(t('dash.uptime'), fmtUptime(s.uptime)) +
      metric(t('dash.load'), s.load.join('  ')) +
      metric(t('dash.memory'), memUsed + '%', memFreeMb + ' MiB ' + t('dash.free')) +
      metric(t('dash.mode'), t('mode.' + (WDS_TO_MODE[s.wds_mode] || 'ap'))) +
      metric(t('dash.uplink'), s.sw_mode === '3' ? t('dash.uplink_bridged') : t('dash.uplink_other')) +
      metric(t('dash.clients_wifi'), String(wifi.length)) +
      metric(t('dash.clients_arp'), String(s.arp.length)) +
      '</div>' +
      '<div class="grid two" style="margin-top:16px">' +
      '<div class="card"><h2>' + esc(t('dash.wifi_clients_title')) + '</h2>' +
      '<div class="table-wrap"><table><thead><tr><th>' + esc(t('wifi.band')) + '</th><th>MAC</th></tr></thead><tbody>' +
      wifiRows + '</tbody></table></div></div>' +
      '<div class="card"><h2>' + esc(t('dash.arp_title')) + '</h2>' +
      '<div class="table-wrap"><table><thead><tr><th>IP</th><th>MAC</th><th>' + esc(t('dash.iface')) +
      '</th></tr></thead><tbody>' + arpRows + '</tbody></table></div></div>' +
      '</div>';
  }

  function metric(label, value, sub) {
    return '<div class="card metric"><div class="label">' + esc(label) + '</div><div class="value">' +
      esc(value) + '</div>' + (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') + '</div>';
  }

  function viewNetwork() {
    var s = state.status;
    if (!s) { return title('nav.network') + loading(); }
    var bridged = s.sw_mode === '3';
    return title('nav.network') +
      '<div class="grid two">' +
      '<div class="card"><h2>' + esc(t('net.lan_title')) + '</h2>' +
      form('save_lan',
        field('ip', t('net.ip'), s.lan_ip, 'text', t('net.ip_hint'), ' inputmode="decimal"') +
        field('mask', t('net.mask'), s.lan_mask, 'text', '', ' inputmode="decimal"') +
        field('gateway', t('net.gateway'), s.lan_gw, 'text', t('net.gateway_hint'), ' inputmode="decimal"') +
        field('dns', t('net.dns'), s.lan_dns, 'text', t('net.dns_hint'), ' inputmode="decimal"') +
        '<p class="note">' + esc(t('net.reboot_note')) + '</p>',
        'common.save') + '</div>' +
      '<div class="card"><h2>' + esc(t('net.bridge_title')) + '</h2>' +
      '<p class="muted">' + esc(t('net.bridge_desc')) + '</p>' +
      kv([['net.wan_status', bridged ? t('net.bridged') : t('net.not_bridged')],
        ['net.dhcp_server', t('net.dhcp_off')],
        ['net.lan_ip', s.lan_ip]]) + '</div>' +
      '</div>';
  }

  function viewWifi(band) {
    var is5 = band === '5g';
    var s = state.status;
    var title2 = t(is5 ? 'nav.wifi5' : 'nav.wifi24');
    if (!s) { return title(is5 ? 'nav.wifi5' : 'nav.wifi24') + loading(); }
    var r = s.wifi[band];
    var channels = (is5 ? CH_5G : CH_2G).map(function (c) { return [String(c), String(c)]; });
    var bwOptions = BW_MHZ.slice(0, is5 ? 3 : 2).map(function (b) { return [b, b + ' MHz']; });
    var bwSelected = BW_MHZ[Number(r.bw_code)] || '20';
    var inner =
      field('ssid', t('wifi.ssid'), r.ssid, 'text', t('wifi.ssid_hint'), ' maxlength="32" required') +
      select('auth', t('wifi.auth'), [['open', t('wifi.auth_open')], ['psk', t('wifi.auth_psk')]],
        r.auth === 'psk' ? 'psk' : 'open', t('wifi.auth_hint')) +
      field('psk', t('wifi.psk'), '', 'password', t('wifi.psk_hint'), ' maxlength="63" autocomplete="new-password"') +
      '<div class="row">' +
      select('channel', t('wifi.channel'), channels, r.channel, t('wifi.channels_hint')) +
      '<div class="field" style="flex:0 0 auto;align-self:flex-end"><button class="btn secondary" type="button" ' +
      'data-act="survey" data-band="' + band + '">' + esc(t('wifi.auto_channel')) + '</button></div>' +
      '</div>' +
      '<div id="survey-' + band + '">' + surveyHtml(band) + '</div>' +
      '<div class="row">' +
      select('bw', t('wifi.bw'), bwOptions, bwSelected) +
      field('txpower', t('wifi.txpower'), r.txpower, 'number', t('wifi.txpower_hint'), ' min="1" max="100"') +
      field('country', t('wifi.country'), r.country, 'text', t('wifi.country_hint'), ' maxlength="2"') +
      '</div>';
    return title(is5 ? 'nav.wifi5' : 'nav.wifi24') +
      '<div class="card" style="max-width:820px">' +
      form('save_wifi', inner, 'wifi.save', '<input type="hidden" name="band" value="' + band + '">') +
      '</div>' +
      '<p class="muted small" style="margin-top:10px">' + esc(title2) + ' · ' + esc(t('wifi.open_note')) + '</p>';
  }

  function surveyHtml(band) {
    var data = state.survey[band];
    if (!data) { return ''; }
    var rows = data.channels.map(function (c) {
      var best = c.ch === data.best;
      return '<tr' + (best ? ' style="font-weight:700"' : '') + '><td>' + c.ch + '</td><td>' + c.aps + '</td><td>' +
        (best ? esc(t('wifi.best')) : '') + '</td></tr>';
    }).join('') || '<tr><td colspan="3" class="muted">' + esc(t('common.none')) + '</td></tr>';
    return '<div class="card" style="margin:6px 0"><h2>' + esc(t('wifi.survey_title')) + '</h2>' +
      '<div class="table-wrap"><table><thead><tr><th>' + esc(t('wifi.channel')) + '</th><th>' +
      esc(t('wifi.aps')) + '</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="actions" style="margin-top:10px"><button class="btn secondary" type="button" data-act="apply-best" data-band="' +
      band + '" data-best="' + esc(data.best) + '">' + esc(t('wifi.apply_best')) + '</button></div></div>';
  }

  function viewMode() {
    var s = state.status;
    if (!s) { return title('nav.mode') + loading(); }
    var current = WDS_TO_MODE[s.wds_mode] || 'ap';
    var modes = ['ap', 'ap_wds', 'client', 'client_wds'];
    var radios = modes.map(function (m) {
      return '<label class="card" style="display:flex;gap:12px;align-items:flex-start;cursor:pointer">' +
        '<input type="radio" name="mode" value="' + m + '" style="width:auto;margin-top:4px"' +
        (m === current ? ' checked' : '') + '><span><strong>' + esc(t('mode.' + m)) + '</strong><br>' +
        '<span class="muted small">' + esc(t('mode.' + m + '_hint')) + '</span></span></label>';
    }).join('');
    return title('nav.mode') +
      '<div class="stack" style="max-width:760px;gap:12px">' +
      '<p class="muted">' + esc(t('mode.intro')) + '</p>' +
      form('save_mode', radios, 'mode.save') +
      '</div>';
  }

  function viewSecurity() {
    var s = state.status;
    if (!s) { return title('nav.security') + loading(); }
    var now = Math.floor(Date.now() / 1000);
    var until = Number(s.ssh_until || 0);
    var remaining = until > now ? Math.ceil((until - now) / 60) : 0;
    var sshState = remaining > 0
      ? t('sec.ssh_remaining').replace('{min}', String(remaining))
      : t('sec.ssh_closed');
    var ports = [['80', t('sec.open')], ['22', t('sec.blocked_unless_window')], ['23', t('sec.blocked')],
      ['443', t('sec.blocked')], ['8080', t('sec.blocked')], ['8443', t('sec.blocked')]];
    var portRows = ports.map(function (p) {
      return '<tr><td>' + p[0] + '</td><td>' + esc(p[1]) + '</td></tr>';
    }).join('');
    return title('nav.security') +
      '<div class="grid two">' +
      '<div class="card"><h2>' + esc(t('sec.title')) + '</h2>' +
      form('save_security',
        select('stp', t('sec.stp'), [['1', t('common.on')], ['0', t('common.off')]], s.lan_stp, t('sec.stp_hint')) +
        select('guard', t('sec.guard'), [['1', t('common.on')], ['0', t('common.off')]], s.rogue_guard, t('sec.guard_hint')) +
        field('whitelist', t('sec.whitelist'), s.dhcp_whitelist, 'text', t('sec.whitelist_hint'), ' maxlength="17" placeholder="aa:bb:cc:dd:ee:ff"'),
        'sec.save') + '</div>' +
      '<div class="card"><h2>' + esc(t('sec.ports_title')) + '</h2>' +
      '<div class="table-wrap"><table><thead><tr><th>' + esc(t('sec.port')) + '</th><th>' + esc(t('sec.port_state')) +
      '</th></tr></thead><tbody>' + portRows + '</tbody></table></div></div>' +
      '<div class="card"><h2>' + esc(t('sec.ssh_title')) + '</h2>' +
      '<p class="muted">' + esc(t('sec.ssh_desc')) + '</p>' +
      '<p><strong>' + esc(sshState) + '</strong></p>' +
      '<div class="row"><div class="field"><label for="f-minutes">' + esc(t('sec.ssh_minutes')) + '</label>' +
      '<select id="f-minutes">' + [5, 10, 15, 30].map(function (m) {
        return '<option value="' + m + '"' + (m === 30 ? ' selected' : '') + '>' + m + ' min</option>';
      }).join('') + '</select></div>' +
      '<div class="field" style="flex:0 0 auto"><button class="btn" type="button" data-act="ssh-on">' +
      esc(t('sec.ssh_enable')) + '</button></div>' +
      '<div class="field" style="flex:0 0 auto"><button class="btn secondary" type="button" data-act="ssh-off">' +
      esc(t('sec.ssh_disable')) + '</button></div></div>' +
      '</div>' +
      '</div>';
  }

  function viewDhcp() {
    var s = state.status;
    if (!s) { return title('nav.dhcp') + loading(); }
    return title('nav.dhcp') +
      '<div class="grid two">' +
      '<div class="card"><h2>' + esc(t('dhcp.lan_title')) + '</h2>' +
      kv([['dhcp.server_v4', s.lan_dhcpd === '0' ? t('common.disabled') : t('common.enabled')],
        ['dhcp.server_v6', t('common.disabled')],
        ['dhcp.gateway', s.lan_gw],
        ['dhcp.dns', s.lan_dns]]) + '</div>' +
      '<div class="card"><h2>' + esc(t('dhcp.upstream_title')) + '</h2>' +
      '<p class="muted">' + esc(t('dhcp.upstream_desc')) + '</p>' +
      '<p class="note">' + esc(t('dhcp.guard_note')) + '</p></div>' +
      '</div>';
  }

  function viewSystem() {
    var s = state.status;
    var logHtml = state.syslog ? '<pre class="note" style="white-space:pre-wrap;overflow-x:auto;max-height:360px">' +
      esc(state.syslog.join('\n')) + '</pre>' : '';
    return title('nav.system') +
      '<div class="grid two">' +
      '<div class="card"><h2>' + esc(t('sys.pw_title')) + '</h2>' +
      form('password',
        '<div class="field"><label for="f-old">' + esc(t('sys.old')) + '</label><input id="f-old" name="old" type="password" autocomplete="current-password" required></div>' +
        '<div class="field"><label for="f-new">' + esc(t('sys.new')) + '</label><input id="f-new" name="new" type="password" autocomplete="new-password" maxlength="32" required><span class="hint">' + esc(t('sys.new_hint')) + '</span></div>' +
        '<div class="field"><label for="f-confirm">' + esc(t('sys.confirm_new')) + '</label><input id="f-confirm" name="confirm" type="password" autocomplete="new-password" maxlength="32" required></div>',
        'sys.pw_change') + '</div>' +
      '<div class="card"><h2>' + esc(t('sys.log_title')) + '</h2>' +
      '<button class="btn secondary" type="button" data-act="syslog">' + esc(t('sys.log_load')) + '</button>' +
      '<div style="margin-top:10px">' + logHtml + '</div></div>' +
      '<div class="card"><h2>' + esc(t('sys.backup_title')) + '</h2>' +
      '<p class="muted small">' + esc(t('sys.backup_note')) + '</p>' +
      '<a class="btn secondary" href="wrtmax-backup.txt" download="wrtmax-backup.txt">' + esc(t('sys.backup_btn')) + '</a></div>' +
      '<div class="card"><h2>' + esc(t('sys.restore_title')) + '</h2>' +
      form('restore',
        '<div class="field"><label for="f-cfg">' + esc(t('sys.restore_hint')) + '</label>' +
        '<textarea id="f-cfg" name="cfg" spellcheck="false" placeholder="sw_mode=3"></textarea></div>',
        'sys.restore_btn') + '</div>' +
      '<div class="card"><h2>' + esc(t('sys.reboot_title')) + '</h2>' +
      '<button class="btn secondary" type="button" data-act="reboot">' + esc(t('sys.reboot_btn')) + '</button></div>' +
      '<div class="card"><h2>' + esc(t('sys.factory_title')) + '</h2>' +
      '<p class="muted small">' + esc(t('sys.factory_warn')) + '</p>' +
      form('factory_reset',
        '<div class="field"><label for="f-confirm-word">' + esc(t('sys.factory_confirm_word')) + '</label>' +
        '<input id="f-confirm-word" name="confirm" autocomplete="off" placeholder="RESET"></div>',
        'sys.factory_btn') + '</div>' +
      '</div>' +
      (s ? '' : '');
  }

  function viewAbout() {
    var s = state.status || {};
    return title('nav.about') +
      '<div class="grid two">' +
      '<div class="card logo-block"><img data-logo src="assets/logo.svg" alt="WrtMax Firmware Solutions">' +
      '<div><h2>WrtMax</h2><p class="muted">' + esc(t('about.subtitle')) + '</p>' +
      '<p>' + esc(t('about.support')) + ': <a href="tel:776538297">776 538 297</a></p></div></div>' +
      '<div class="card"><h2>' + esc(t('about.system_title')) + '</h2>' +
      kv([['about.fw', s.fw || '-'], ['about.model', 'Phicomm K2P'],
        ['about.hw', t('about.hw_value')], ['about.base', 'rt-n56u (Padavan)']]) +
      '</div></div>';
  }

  var VIEWS = {
    dashboard: viewDashboard,
    network: viewNetwork,
    wifi2: function () { return viewWifi('2g'); },
    wifi5: function () { return viewWifi('5g'); },
    mode: viewMode,
    security: viewSecurity,
    dhcp: viewDhcp,
    system: viewSystem,
    about: viewAbout
  };

  /* ---------- rendering and navigation ---------- */

  function renderNav() {
    el.nav.innerHTML = SECTIONS.map(function (s) {
      return '<button class="nav-item" type="button" data-section="' + s.id + '"' +
        (s.id === state.current ? ' aria-current="page"' : '') + '><span class="nav-icon" aria-hidden="true">' +
        s.icon + '</span><span>' + esc(t(s.key)) + '</span></button>';
    }).join('');
  }

  function renderMain() {
    el.main.innerHTML = VIEWS[state.current]();
    WrtI18n.apply(el.main);
    el.reboot.hidden = !state.reboot;
    document.title = 'WrtMax · ' + t(SECTIONS.filter(function (s) { return s.id === state.current; })[0].key);
  }

  function go(section, fromHash) {
    if (!VIEWS[section]) { section = 'dashboard'; }
    state.current = section;
    if (!fromHash && location.hash !== '#' + section) {
      history.replaceState(null, '', '#' + section);
    }
    renderNav();
    renderMain();
    window.scrollTo(0, 0);
    closeSidebar();
    if (section === 'dashboard') { loadClients(); }
  }

  function openSidebar(open) {
    el.sidebar.classList.toggle('open', open);
    el.scrim.classList.toggle('show', open);
  }

  function closeSidebar() { openSidebar(false); }

  function handleError(err) {
    if (err && err.code === 'unauthorized') {
      location.href = 'login.html';
      return;
    }
    toast(errText(err), 'err');
  }

  function refreshStatus() {
    return WrtApi.get('status').then(function (d) {
      state.status = d;
      renderBadges();
      if (state.current === 'dashboard' || state.current === 'security') { renderMain(); }
    }).catch(handleError);
  }

  function loadClients() {
    return WrtApi.get('clients').then(function (d) {
      state.clients = d;
      if (state.current === 'dashboard') { renderMain(); }
    }).catch(function () { /* non-fatal: the dashboard shows what it has */ });
  }

  function runSurvey(band, button) {
    var label = button.textContent;
    button.disabled = true;
    button.textContent = t('wifi.survey_running');
    return WrtApi.get('survey', { band: band }).then(function (d) {
      state.survey[band] = d;
      var holder = document.getElementById('survey-' + band);
      if (holder) { holder.innerHTML = surveyHtml(band); WrtI18n.apply(holder); }
      toast(t('wifi.survey_done'), 'ok');
    }).catch(handleError).then(function () {
      button.disabled = false;
      button.textContent = label;
    });
  }

  function collectForm(form) {
    var data = {};
    new FormData(form).forEach(function (value, key) { data[key] = value; });
    return data;
  }

  function submitForm(form) {
    var action = form.getAttribute('data-action');
    var data = collectForm(form);
    if (action === 'password' && data.new !== data.confirm) {
      toast(t('sys.pw_mismatch'), 'err');
      return;
    }
    if (action === 'factory_reset' && data.confirm !== 'RESET') {
      toast(t('err.confirm_required'), 'err');
      return;
    }
    if (action === 'restore' && !data.cfg) {
      toast(t('err.bad_config'), 'err');
      return;
    }
    var button = form.querySelector('button[type="submit"]');
    if (button) { button.disabled = true; }
    WrtApi.post(action, data).then(function (d) {
      if (action === 'password') { form.reset(); }
      if (d.reboot_required) { state.reboot = true; }
      toast(t('common.saved'), 'ok');
      if (action === 'factory_reset') { toast(t('sys.factory_done'), 'ok'); }
      return refreshStatus();
    }).catch(handleError).then(function () {
      if (button) { button.disabled = false; }
      if (state.reboot) { el.reboot.hidden = false; }
    });
  }

  function doAction(act, target) {
    if (act === 'refresh') {
      refreshStatus();
      loadClients();
    } else if (act === 'survey') {
      runSurvey(target.getAttribute('data-band'), target);
    } else if (act === 'apply-best') {
      var band = target.getAttribute('data-band');
      var select = document.getElementById('f-channel');
      if (select) { select.value = target.getAttribute('data-best'); }
      toast(t('wifi.applied'), 'ok');
    } else if (act === 'ssh-on' || act === 'ssh-off') {
      var minutes = document.getElementById('f-minutes');
      var params = act === 'ssh-on' ? { enable: '1', minutes: minutes ? minutes.value : '30' } : { enable: '0' };
      WrtApi.post('ssh', params).then(function () {
        toast(act === 'ssh-on' ? t('sec.ssh_opened') : t('sec.ssh_closed_toast'), 'ok');
        return refreshStatus();
      }).catch(handleError);
    } else if (act === 'syslog') {
      WrtApi.get('syslog').then(function (d) {
        state.syslog = d.lines;
        renderMain();
      }).catch(handleError);
    } else if (act === 'reboot') {
      if (window.confirm(t('common.reboot_confirm'))) {
        WrtApi.post('reboot').then(function () { toast(t('sys.rebooting'), 'ok'); }).catch(handleError);
      }
    }
  }

  function bindEvents() {
    document.addEventListener('click', function (ev) {
      var sectionBtn = ev.target.closest('[data-section]');
      if (sectionBtn) { go(sectionBtn.getAttribute('data-section')); return; }
      var actBtn = ev.target.closest('[data-act]');
      if (actBtn) {
        if (actBtn.getAttribute('data-act') === 'reboot-now') {
          doAction('reboot', actBtn);
        } else {
          doAction(actBtn.getAttribute('data-act'), actBtn);
        }
      }
    });
    document.addEventListener('submit', function (ev) {
      var form = ev.target.closest('form[data-action]');
      if (form) {
        ev.preventDefault();
        submitForm(form);
      }
    });
    el.burger.addEventListener('click', function () {
      openSidebar(!el.sidebar.classList.contains('open'));
    });
    el.scrim.addEventListener('click', closeSidebar);
    el.langBtn.addEventListener('click', function () { WrtI18n.toggle(); });
    el.themeBtn.addEventListener('click', function () { WrtTheme.toggle(); });
    window.addEventListener('hashchange', function () {
      var target = location.hash.slice(1);
      if (target !== state.current) { go(target, true); }
    });
    window.addEventListener('wrt:lang', function () {
      renderNav();
      renderBadges();
      renderMain();
    });
  }

  function start() {
    el.nav = document.getElementById('nav');
    el.main = document.getElementById('main');
    el.badges = document.getElementById('badges');
    el.toasts = document.getElementById('toasts');
    el.sidebar = document.getElementById('sidebar');
    el.scrim = document.getElementById('scrim');
    el.burger = document.getElementById('burger');
    el.reboot = document.getElementById('reboot-banner');
    el.langBtn = document.getElementById('lang-toggle');
    el.themeBtn = document.getElementById('theme-toggle');

    bindEvents();
    WrtI18n.init().then(function () {
      var initial = location.hash.slice(1);
      state.current = VIEWS[initial] ? initial : 'dashboard';
      renderNav();
      renderMain();
      return refreshStatus();
    }).then(function () {
      if (state.current === 'dashboard') { loadClients(); }
      setInterval(refreshStatus, 15000);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();

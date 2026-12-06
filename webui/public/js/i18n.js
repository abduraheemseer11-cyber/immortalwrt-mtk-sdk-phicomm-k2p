/* Arabic / English dictionaries. The chosen language is kept in localStorage; the
   dictionaries are fetched from locales/*.json and cached in localStorage so a
   reload works offline. Arabic switches the document to RTL and enables rtl.css. */
(function () {
  'use strict';

  var KEY = 'wrtmax.lang';
  var LANGS = ['en', 'ar'];
  var dict = {};
  var lang = 'en';
  var memory = {};

  function storageGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function storageSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* storage unavailable */ }
  }

  function loadDict(code) {
    if (memory[code]) {
      return Promise.resolve(memory[code]);
    }
    return fetch('locales/' + code + '.json', { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) { throw new Error('dictionary ' + code + ' HTTP ' + res.status); }
        return res.json();
      })
      .then(function (data) {
        memory[code] = data;
        storageSet('wrtmax.dict.' + code, JSON.stringify(data));
        return data;
      })
      .catch(function () {
        var cached = storageGet('wrtmax.dict.' + code);
        if (cached) {
          memory[code] = JSON.parse(cached);
          return memory[code];
        }
        return {};
      });
  }

  function t(key) {
    return Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : key;
  }

  function applyDom(root) {
    (root || document).querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    (root || document).querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
    });
    (root || document).querySelectorAll('[data-i18n-title]').forEach(function (el) {
      el.setAttribute('title', t(el.getAttribute('data-i18n-title')));
    });
  }

  function setLang(code) {
    lang = LANGS.indexOf(code) >= 0 ? code : 'en';
    return loadDict(lang).then(function (data) {
      dict = data;
      var root = document.documentElement;
      root.setAttribute('lang', lang);
      root.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
      var rtl = document.getElementById('rtl-css');
      if (rtl) { rtl.disabled = lang !== 'ar'; }
      storageSet(KEY, lang);
      applyDom(document);
      var btn = document.getElementById('lang-toggle');
      if (btn) { btn.textContent = lang === 'ar' ? 'EN' : 'عربي'; }
      window.dispatchEvent(new CustomEvent('wrt:lang', { detail: lang }));
      return lang;
    });
  }

  function initialLang() {
    var saved = storageGet(KEY);
    if (saved && LANGS.indexOf(saved) >= 0) { return saved; }
    return (navigator.language || '').toLowerCase().indexOf('ar') === 0 ? 'ar' : 'en';
  }

  window.WrtI18n = {
    t: t,
    apply: applyDom,
    setLang: setLang,
    current: function () { return lang; },
    init: function () { return setLang(initialLang()); },
    toggle: function () { return setLang(lang === 'ar' ? 'en' : 'ar'); }
  };
})();

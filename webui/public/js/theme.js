/* Light/dark theme: swaps the palette stylesheet and the matching logo.
   Loaded synchronously in <head> so the first paint already has the right theme. */
(function () {
  'use strict';

  var KEY = 'wrtmax.theme';

  function stored() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }

  function save(value) {
    try { localStorage.setItem(KEY, value); } catch (e) { /* private mode: keep going */ }
  }

  function systemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function apply(theme) {
    var root = document.documentElement;
    var link = document.getElementById('theme-css');
    root.setAttribute('data-theme', theme);
    if (link) {
      link.setAttribute('href', 'css/theme-' + theme + '.css');
    }
    document.querySelectorAll('img[data-logo]').forEach(function (img) {
      img.setAttribute('src', theme === 'dark' ? 'assets/logo-dark.svg' : 'assets/logo.svg');
    });
    var btn = document.getElementById('theme-toggle');
    if (btn) {
      btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
      btn.textContent = theme === 'dark' ? '☀' : '☾';
    }
    window.dispatchEvent(new CustomEvent('wrt:theme', { detail: theme }));
  }

  function current() {
    return stored() || systemTheme();
  }

  window.WrtTheme = {
    current: current,
    apply: apply,
    toggle: function () {
      var next = current() === 'dark' ? 'light' : 'dark';
      save(next);
      apply(next);
      return next;
    }
  };

  apply(current());
  document.addEventListener('DOMContentLoaded', function () { apply(current()); });
})();

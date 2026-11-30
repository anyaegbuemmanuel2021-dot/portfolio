/* Shared public-site theme controller. Keeps the selected theme consistent across page navigation. */
(function () {
  'use strict';

  var root = document.documentElement;
  var toggle = document.getElementById('themeToggle');

  function readTheme() {
    try {
      var saved = localStorage.getItem('theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch (error) {}
    var current = root.getAttribute('data-theme');
    return current === 'light' || current === 'dark' ? current : 'dark';
  }

  function applyTheme(theme, persist) {
    theme = theme === 'light' ? 'light' : 'dark';
    root.setAttribute('data-theme', theme);
    if (persist) {
      try { localStorage.setItem('theme', theme); } catch (error) {}
    }
    if (toggle) {
      var nextTheme = theme === 'dark' ? 'light' : 'dark';
      var label = 'Switch to ' + nextTheme + ' mode';
      toggle.setAttribute('aria-label', label);
      toggle.setAttribute('title', label);
      var icon = toggle.querySelector('i');
      if (icon) icon.className = 'fa-solid fa-' + (nextTheme === 'light' ? 'sun' : 'moon') + ' emoji-replacement-icon';
    }
  }

  applyTheme(readTheme(), false);
  if (toggle) {
    toggle.addEventListener('click', function () {
      applyTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', true);
    });
  }
})();

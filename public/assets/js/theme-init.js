(function () {
  'use strict';
  try {
    var saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') document.documentElement.setAttribute('data-theme', saved);
  } catch (_) { /* Storage can be unavailable in private browsing. */ }
}());

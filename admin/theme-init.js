// Apply the saved public-site theme before the admin dashboard paints. Same-origin and CSP-safe.
(function () {
  'use strict';
  try {
    var theme = localStorage.getItem('theme');
    if (theme === 'light' || theme === 'dark') document.documentElement.setAttribute('data-theme', theme);
  } catch (_) { /* Storage may be unavailable; CSS uses the system preference. */ }
}());

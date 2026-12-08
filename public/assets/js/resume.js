(function () {
  'use strict';

  var button = document.getElementById('printResume');
  if (button) button.addEventListener('click', function () { window.print(); });

  // Use the same admin-managed active CV URL as the rest of the portfolio.
  var download = document.getElementById('downloadResume');
  if (!download) return;

  fetch('/api/content', { headers: { Accept: 'application/json' } })
    .then(function (response) {
      if (!response.ok) throw new Error('Could not load the active CV');
      return response.json();
    })
    .then(function (payload) {
      var cvUrl = payload && payload.data && payload.data.biography && payload.data.biography.cv_url;
      if (typeof cvUrl !== 'string' || !cvUrl.trim()) return;

      var parsed;
      try { parsed = new URL(cvUrl, window.location.origin); } catch (error) { return; }
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return;

      // Legacy biographies can still contain a direct Cloudinary raw URL.
      // Route those through our same-origin media endpoint so the server can
      // validate that this is the active CV and issue an attachment redirect.
      var downloadUrl = parsed.href;
      if (parsed.hostname === 'res.cloudinary.com') {
        var parts = parsed.pathname.split('/').filter(Boolean);
        if (parts.length < 4 || parts[1] !== 'raw' || parts[2] !== 'upload' || parsed.search || parsed.hash) return;
        var key;
        try { key = decodeURIComponent(parts.slice(3).join('/')); } catch (error) { return; }
        if (!key) return;
        downloadUrl = '/api/media/file?key=' + encodeURIComponent(key);
      }

      download.href = downloadUrl;
      download.setAttribute('download', 'Anyaegbu-Emmanuel-Ikenna-CV.pdf');
      download.setAttribute('aria-label', 'Download Anyaegbu Emmanuel Ikenna CV as a PDF');
      download.hidden = false;
    })
    .catch(function () {
      // Keep the action hidden rather than showing a broken download link.
    });
})();

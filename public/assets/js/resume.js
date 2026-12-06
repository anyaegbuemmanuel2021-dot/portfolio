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

      download.href = parsed.href;
      download.setAttribute('download', 'Anyaegbu-Emmanuel-Ikenna-CV.pdf');
      download.setAttribute('aria-label', 'Download Anyaegbu Emmanuel Ikenna CV as a PDF');
      download.hidden = false;
    })
    .catch(function () {
      // Keep the action hidden rather than showing a broken download link.
    });
})();

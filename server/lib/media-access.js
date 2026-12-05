export function isActivePublicCv({ key, cvUrl, siteUrl }) {
  if (!key || !cvUrl || !siteUrl) return false;
  try {
    const site = new URL(siteUrl);
    const cv = new URL(String(cvUrl), site);
    if (cv.origin !== site.origin || cv.pathname !== '/api/media/file') return false;
    if (cv.searchParams.get('key') !== key) return false;
    return true;
  } catch {
    return false;
  }
}

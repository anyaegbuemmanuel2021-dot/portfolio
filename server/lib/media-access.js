export function isActivePublicCv({ key, cvUrl, siteUrl, cloudName }) {
  if (!key || !cvUrl || !siteUrl) return false;
  try {
    const site = new URL(siteUrl);
    const cv = new URL(String(cvUrl), site);
    if (cv.origin === site.origin && cv.pathname === '/api/media/file') {
      return cv.searchParams.get('key') === key;
    }

    // Cloudinary raw PDFs are delivered from this exact account and resource
    // path. Match the complete storage key so no other private document can
    // become public merely by sharing the Cloudinary host.
    if (!cloudName || cv.protocol !== 'https:' || cv.hostname !== 'res.cloudinary.com') return false;
    if (cv.username || cv.password || cv.port || cv.search || cv.hash) return false;
    return cv.pathname === `/${cloudName}/raw/upload/${key}`;
  } catch {
    return false;
  }
}

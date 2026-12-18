// Reads the GA4 property ID from an analytics.google.com URL. GA4 puts it in the hash:
// .../analytics/web/#/p250316790/reports/... or #/a78728237p250316790/admin/...
export function propertyIdFromUrl(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.hostname !== 'analytics.google.com') return null;
  const m = /(?:^|\/)(?:a\d+)?(?:w\d+)?p(\d+)(?=\/|$|\?|&)/.exec(u.hash.replace(/^#/, ''));
  return m ? m[1] : null;
}

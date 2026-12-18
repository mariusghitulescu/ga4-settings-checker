// Host helpers shared by S2, D1, D2 and D6.
import { MULTI_PART_SUFFIXES, PREVIEW_HOSTS, DEV_LABELS } from './data/hosts.js';

export function hostOf(uri) {
  if (!uri) return '';
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(uri) ? uri : `https://${uri}`).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function isIp(host) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || /^\[.*\]$/.test(host);
}

/** example.com for www.shop.example.com; example.co.uk for a.example.co.uk. Approximate (no full PSL). */
export function registrableDomain(host) {
  const h = String(host || '').toLowerCase().replace(/\.$/, '');
  if (!h || isIp(h) || !h.includes('.')) return h;
  const labels = h.split('.');
  const suffix = MULTI_PART_SUFFIXES.find((s) => h === s || h.endsWith(`.${s}`));
  const keep = suffix ? suffix.split('.').length + 1 : 2;
  return labels.slice(-keep).join('.');
}

/** host equals domain or is a subdomain of it. */
export function within(host, domain) {
  const h = String(host || '').toLowerCase();
  return !!domain && (h === domain || h.endsWith(`.${domain}`));
}

/** The registrable domains of every web stream's defaultUri. */
export function siteDomains(streams) {
  const out = new Set();
  for (const s of streams || []) {
    if (s.type !== 'WEB_DATA_STREAM') continue;
    const d = registrableDomain(hostOf(s.webStreamData?.defaultUri));
    if (d) out.add(d);
  }
  return [...out];
}

/**
 * Why a hostName doesn't look like the live site, or null if it does.
 * own: the site's registrable domains.
 */
export function strayHostReason(host, own) {
  const h = String(host || '').toLowerCase();
  if (!h || h === '(not set)') return null;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.test')) return 'local development';
  if (isIp(h)) return 'an IP address';
  if (h.endsWith('.translate.goog')) return 'Google Translate proxy';
  const labels = h.split('.');
  const isOwn = own.some((d) => within(h, d));
  const sub = labels.slice(0, labels.length - registrableDomain(h).split('.').length);
  if (sub.some((l) => DEV_LABELS.includes(l) || DEV_LABELS.some((d) => l.startsWith(`${d}-`) || l.endsWith(`-${d}`)))) {
    return 'staging or dev host';
  }
  if (isOwn) return null;
  if (PREVIEW_HOSTS.some((p) => within(h, p))) return 'preview, cache or tunnel host';
  return 'not one of your stream domains';
}

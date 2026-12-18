// Personal data in page URLs (D5). The fetch layer runs every pageLocation through redactUrl before
// the value is kept anywhere, so the report can name a parameter but can never show its value.
import { PII_PARAMS } from './data/pii-params.js';

const EMAIL = /[a-z0-9._%+-]+(?:@|%40)[a-z0-9.-]+\.[a-z]{2,}/gi;
const PII_SET = new Set(PII_PARAMS);

/** Server-side filter for the pageLocation report: an @ (raw or encoded) or a PII parameter name. */
export function piiRegex() {
  const names = PII_PARAMS.map((n) => n.replace(/[-]/g, '\\-')).join('|');
  return `(@|%40|[?&#](${names})=)`;
}

/** Keep the parameter names, drop every value, and replace email addresses anywhere with [email]. */
export function redactUrl(url) {
  const text = String(url ?? '');
  const cut = text.search(/[?#]/);
  const path = (cut < 0 ? text : text.slice(0, cut)).replace(EMAIL, '[email]');
  if (cut < 0) return path;
  const rest = text.slice(cut);
  const redacted = rest.replace(/([?&#;])([^=&#;]*)(=[^&#;]*)?/g, (_m, sep, key, val) => {
    const k = key.replace(EMAIL, '[email]');
    return val === undefined ? `${sep}${k}` : `${sep}${k}=`;
  });
  return new RegExp(EMAIL.source, 'i').test(rest) ? `${path}${redacted}#[email-in-query]` : `${path}${redacted}`;
}

/** What a redacted URL gives away: an email somewhere, and which PII parameter names it carries. */
export function piiInUrl(redacted) {
  const text = String(redacted ?? '');
  const email = text.includes('[email]') || text.includes('[email-in-query]');
  const params = [];
  const cut = text.search(/[?#]/);
  if (cut >= 0) {
    for (const m of text.slice(cut).matchAll(/[?&#;]([^=&#;]+)=/g)) {
      let name;
      try {
        name = decodeURIComponent(m[1]).toLowerCase();
      } catch {
        name = m[1].toLowerCase();
      }
      if (PII_SET.has(name) && !params.includes(name)) params.push(name);
    }
  }
  return { email, params };
}

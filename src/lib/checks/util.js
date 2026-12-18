// Small helpers for the check modules. Pure: no chrome.*, no fetch.

/** The data of a context source, e.g. val(ctx, 'admin.property'). Only call after `needs` passed. */
export function val(ctx, path) {
  const r = path.split('.').reduce((o, k) => o?.[k], ctx);
  return r?.ok ? r.data : undefined;
}

export const pass = (message) => ({ severity: 'pass', message });
export const info = (message, details) => ({ severity: 'info', message, details });
export const warn = (message, details) => ({ severity: 'warn', message, details });
export const error = (message, details) => ({ severity: 'error', message, details });
export const unavailable = (message, details) => ({ severity: 'unavailable', message, details });

export function share(part, whole) {
  return whole > 0 ? part / whole : 0;
}

export function pct(part, whole) {
  const p = share(part, whole) * 100;
  return `${p >= 10 || p === 0 ? Math.round(p) : p.toFixed(1)}%`;
}

export function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/** Enum value to words: TWO_MONTHS -> "2 months" style labels where we know them. */
const RETENTION = {
  TWO_MONTHS: '2 months',
  FOURTEEN_MONTHS: '14 months',
  TWENTY_SIX_MONTHS: '26 months',
  THIRTY_EIGHT_MONTHS: '38 months',
  FIFTY_MONTHS: '50 months',
};
export const retentionLabel = (v) => RETENTION[v] || v || 'not set';

export function webStreams(ctx) {
  return (val(ctx, 'admin.streams') || []).filter((s) => s.type === 'WEB_DATA_STREAM');
}

export function streamLabel(s) {
  const id = s.name.split('/').pop();
  const where = s.webStreamData?.defaultUri || s.androidAppStreamData?.packageName || s.iosAppStreamData?.bundleId;
  return `${s.displayName || id}${where ? ` (${where})` : ''}`;
}

/** Rows of a gathered Data API table as [dimension value, first metric]. */
export function pairs(ctx, key) {
  return (val(ctx, `data.${key}`)?.rows || []).map((r) => [r.d[0], r.m[0]]);
}

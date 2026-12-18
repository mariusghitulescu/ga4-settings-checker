// Check engine: runChecks(context) => report. Pure: no chrome.*, no fetch, no clock.
import { propertyChecks } from './checks/property.js';
import { streamChecks } from './checks/streams.js';
import { eventChecks } from './checks/events.js';
import { linkChecks } from './checks/links.js';
import { dataChecks } from './checks/data.js';
import { MANUAL_ITEMS } from './checks/manual.js';
import { MIN_SESSIONS } from './data/limits.js';

export const SECTIONS = [
  { key: 'P', title: 'Property settings', checks: propertyChecks },
  { key: 'S', title: 'Data streams', checks: streamChecks },
  { key: 'E', title: 'Events and definitions', checks: eventChecks },
  { key: 'L', title: 'Links', checks: linkChecks },
  { key: 'D', title: 'Data symptoms (last 28 days)', checks: dataChecks },
];

export const ALL_CHECKS = SECTIONS.flatMap((s) => s.checks);

export const SEVERITIES = ['error', 'warn', 'info', 'unavailable', 'manual'];

const NAMES = {
  admin: {
    property: 'property settings', retention: 'data retention settings', streams: 'data streams', keyEvents: 'key events',
    customDimensions: 'custom dimensions', customMetrics: 'custom metrics', googleAdsLinks: 'Google Ads links',
    signals: 'Google signals settings (v1alpha)', reportingIdentity: 'reporting identity (v1alpha)',
    attribution: 'attribution settings (v1alpha)', userProvidedData: 'user-provided data settings (v1alpha)',
    bigQueryLinks: 'BigQuery links (v1alpha)', dataSharing: 'account data sharing settings',
  },
};

function source(ctx, path) {
  return path.split('.').reduce((o, k) => o?.[k], ctx);
}

function describe(path) {
  const [group, key] = path.split('.');
  return NAMES[group]?.[key] || (group === 'data' ? `Data API report "${key}"` : path);
}

/**
 * Runs every check. Returns { findings, passed } where each finding is
 * { id, section, title, severity, message, details? } and each pass is { id, section, title, message }.
 */
export function runChecks(ctx) {
  const findings = [];
  const passed = [];
  const web = ctx.data?.webSessions;
  const skipData = ctx.data?.channels?.ok && typeof web === 'number' && web < MIN_SESSIONS;

  for (const section of SECTIONS) {
    if (section.key === 'D' && skipData) {
      findings.push({
        id: 'D',
        section: 'D',
        title: 'Data symptoms (D1 to D9)',
        severity: 'unavailable',
        message: web === 0 && ctx.data.sessions > 0
          ? 'Skipped: no web sessions in the last 28 days, and these checks are about website tagging.'
          : `Skipped: only ${web} web ${web === 1 ? 'session' : 'sessions'} in the last 28 days. The data checks need at least ${MIN_SESSIONS} to say anything useful.`,
      });
      continue;
    }
    for (const check of section.checks) {
      const base = { id: check.id, section: section.key, title: check.title };
      const failed = (check.needs || []).filter((p) => !source(ctx, p)?.ok);
      if (failed.length) {
        findings.push({
          ...base,
          severity: 'unavailable',
          message: `Couldn't check: ${failed.map((p) => `${describe(p)} failed to load (${source(ctx, p)?.error || 'missing'})`).join('; ')}.`,
        });
        continue;
      }
      let out;
      try {
        out = check.run(ctx);
      } catch (e) {
        out = [{ severity: 'unavailable', message: `Couldn't check: the check failed (${e?.message || e}).` }];
      }
      const real = out.filter((f) => f.severity !== 'pass');
      if (real.length) {
        for (const f of real) findings.push({ ...base, severity: f.severity, message: f.message, ...(f.details?.length ? { details: f.details } : {}) });
      } else {
        passed.push({ ...base, message: out[0]?.message || 'OK' });
      }
    }
  }
  for (const m of MANUAL_ITEMS) findings.push({ id: m.id, section: m.id[0], title: m.title, severity: 'manual', message: m.message });
  return { findings, passed };
}

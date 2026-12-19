// Report helpers shared by the side panel and the CLI: grouping, fix links, Markdown.
import { SEVERITIES } from './engine.js';

export const FIX_BASE = 'https://marius.digital/tools/ga4-settings-checker/';
export const UTM = 'utm_source=ga4-settings-checker&utm_medium=extension';

export const SEVERITY_LABELS = {
  error: 'Errors',
  warn: 'Warnings',
  info: 'Worth knowing',
  unavailable: "Couldn't check",
  manual: 'Check by hand',
};

export function fixUrl(id) {
  return `${FIX_BASE}?${UTM}#${String(id).toLowerCase()}`;
}

export function adminUrl(propertyId) {
  return `https://analytics.google.com/analytics/web/#/p${propertyId}/admin`;
}

export function groupBySeverity(findings) {
  const groups = Object.fromEntries(SEVERITIES.map((s) => [s, []]));
  for (const f of findings) (groups[f.severity] ||= []).push(f);
  return groups;
}

export function counts(findings) {
  const g = groupBySeverity(findings);
  return Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.length]));
}

const n = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** "1 error, 2 warnings, 6 worth knowing, 33 passed, 0 couldn't check" */
export function summaryLine({ findings, passed }) {
  const c = counts(findings);
  return `${n(c.error, 'error')}, ${n(c.warn, 'warning')}, ${c.info} worth knowing, ${passed.length} passed, ${c.unavailable} couldn't check`;
}

const md = (s) => String(s ?? '').replace(/([`*[\]<>|])/g, '\\$1');

/**
 * meta: { propertyId, propertyName, accountName, generatedAt (ISO string) }
 */
export function toMarkdown({ findings, passed }, meta) {
  const date = (meta.generatedAt || '').slice(0, 10);
  const name = meta.propertyName ? `${md(meta.propertyName)} (${meta.propertyId})` : `property ${meta.propertyId}`;
  const lines = [`# GA4 settings check: ${name}`, ''];
  lines.push(`Checked ${date}${meta.accountName ? `, account ${md(meta.accountName)}` : ''}, with [Settings Checker for GA4](${FIX_BASE}?${UTM.replace('extension', 'report')}). Data checks cover the last 28 days.`, '');
  lines.push(`${summaryLine({ findings, passed })}.`, '');
  const groups = groupBySeverity(findings);
  for (const sev of SEVERITIES) {
    const list = groups[sev];
    if (!list.length) continue;
    lines.push(`## ${SEVERITY_LABELS[sev]} (${list.length})`, '');
    for (const f of list) {
      lines.push(`- **${f.id} ${md(f.title)}**: ${md(f.message)} [How to fix](${fixUrl(f.id)})`);
      for (const d of f.details || []) lines.push(`  - ${md(d)}`);
    }
    lines.push('');
  }
  if (passed.length) {
    lines.push(`## Passed (${passed.length})`, '');
    for (const p of passed) lines.push(`- ${p.id} ${md(p.title)}: ${md(p.message)}`);
    lines.push('');
  }
  return lines.join('\n');
}

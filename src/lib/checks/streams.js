// S: data streams. Per-stream settings come from v1alpha and fail per stream; a check reports what
// it could read and lists the streams it couldn't.
import { val, pass, info, warn, unavailable, webStreams, streamLabel, plural } from './util.js';
import { hostOf, registrableDomain } from '../domains.js';
import { piiParamsFound } from './data.js';

const EM_FEATURES = {
  scrollsEnabled: 'scrolls',
  outboundClicksEnabled: 'outbound clicks',
  siteSearchEnabled: 'site search',
  formInteractionsEnabled: 'form interactions',
  videoEngagementEnabled: 'video engagement',
  fileDownloadsEnabled: 'file downloads',
  pageChangesEnabled: 'page changes based on browser history',
};

/**
 * Run fn(stream, settings) for every stream that has `key` loaded. Collects what fn returns, then
 * adds a note for the streams where the call failed. If every stream failed: one "couldn't check".
 */
function perStream(ctx, streams, key, fn) {
  const failed = [];
  const out = [];
  let read = 0;
  for (const s of streams) {
    const r = ctx.streamSettings?.[s.name]?.[key];
    if (!r?.ok) {
      failed.push(`${streamLabel(s)}: ${r?.error || 'not loaded'}`);
      continue;
    }
    read++;
    const v = fn(s, r.data);
    if (v) out.push(v);
  }
  return { out, failed, read };
}

function finish({ out, failed, read }, makeFinding, passMessage) {
  if (!read && failed.length) return [unavailable(`Couldn't read this for any stream.`, failed)];
  if (!read) return [pass('No streams this applies to (see S1).')];
  const findings = out.length ? makeFinding(out) : [pass(passMessage)];
  if (failed.length) findings.push(unavailable(`Couldn't read ${plural(failed.length, 'stream')}.`, failed));
  return findings;
}

const isAllOff = (em) => em.streamEnabled && !Object.keys(EM_FEATURES).some((k) => em[k]);

export const streamChecks = [
  {
    id: 'S1',
    title: 'Web data stream',
    needs: ['admin.streams'],
    run(ctx) {
      const all = val(ctx, 'admin.streams');
      if (!webStreams(ctx).length) {
        return [info(all.length ? 'No web data stream: this looks like an app-only property, so the web checks are skipped.' : 'This property has no data streams at all, so it collects nothing.')];
      }
      return [pass(`${plural(webStreams(ctx).length, 'web stream')}, ${plural(all.length - webStreams(ctx).length, 'app stream')}.`)];
    },
  },
  {
    id: 'S2',
    title: 'One web stream per site',
    needs: ['admin.streams'],
    run(ctx) {
      const groups = {};
      for (const s of webStreams(ctx)) {
        const d = registrableDomain(hostOf(s.webStreamData?.defaultUri));
        if (d) (groups[d] ||= []).push(s);
      }
      const dupes = Object.entries(groups).filter(([, list]) => list.length > 1);
      if (dupes.length) {
        return dupes.map(([domain, list]) => warn(
          `${list.length} web streams point at ${domain}. One site should send to one web stream; split streams split users and sessions, and each stream has its own settings to keep in step.`,
          list.map(streamLabel),
        ));
      }
      return [pass('No two web streams share a domain.')];
    },
  },
  {
    id: 'S3',
    title: 'Enhanced measurement',
    needs: ['admin.streams'],
    run(ctx) {
      const res = perStream(ctx, webStreams(ctx), 'enhanced', (s, em) => {
        if (!em.streamEnabled) return { s, off: true };
        if (isAllOff(em)) return { s, off: false };
        return null;
      });
      return finish(res, (out) => out.map(({ s, off }) => warn(off
        ? `Enhanced measurement is off on ${streamLabel(s)}: no automatic scroll, outbound click, site search, file download or video events.`
        : `Enhanced measurement is on for ${streamLabel(s)}, but every event inside it is switched off, so it collects nothing extra.`)),
      'Enhanced measurement is on.');
    },
  },
  {
    id: 'S4',
    title: 'Page views on history changes',
    needs: ['admin.streams'],
    run(ctx) {
      const res = perStream(ctx, webStreams(ctx), 'enhanced', (s, em) => (em.streamEnabled && !isAllOff(em) && !em.pageChangesEnabled ? s : null));
      return finish(res, (out) => [info(
        `"Page changes based on browser history events" is off. Fine on a normal website, but a single-page app then misses page views on route changes.`,
        out.map(streamLabel),
      )], 'Page views on history changes are on, or enhanced measurement is off (see S3).');
    },
  },
  {
    id: 'S5',
    title: 'Site search parameters',
    needs: ['admin.streams'],
    run(ctx) {
      const res = perStream(ctx, webStreams(ctx), 'enhanced', (s, em) => (em.streamEnabled && em.siteSearchEnabled
        ? `${streamLabel(s)}: ${em.searchQueryParameter || '(default list)'}`
        : null));
      const events = ctx.data?.events?.ok ? ctx.data.events.data.rows : null;
      const searches = events ? events.filter((r) => r.d[0] === 'view_search_results').reduce((n, r) => n + r.m[0], 0) : null;
      return finish(res, (out) => {
        if (searches) return [pass(`Site search is on and recorded ${plural(searches, 'search', 'searches')} in 28 days. Parameters: ${out.join('; ')}.`)];
        const lead = searches === 0
          ? 'Site search tracking is on but recorded no searches in 28 days. Either the site has no search, or its search uses a query parameter that isn\'t in the list.'
          : 'Site search tracking is on and reads these query parameters. If your search uses another one (for example ?term=), searches go unrecorded.';
        return [info(lead, out)];
      }, 'Site search tracking is off.');
    },
  },
  {
    id: 'S6',
    title: 'Email redaction',
    needs: ['admin.streams'],
    run(ctx) {
      const res = perStream(ctx, webStreams(ctx), 'redaction', (s, r) => (r.emailRedactionEnabled ? null : s));
      return finish(res, (out) => [warn(
        'Email redaction is off. Email addresses that end up in page URLs are personal data, which Google\'s terms forbid sending; redaction removes them before they are stored, at no cost.',
        out.map(streamLabel),
      )], 'Email redaction is on.');
    },
  },
  {
    id: 'S7',
    title: 'Query parameter redaction',
    needs: ['admin.streams'],
    run(ctx) {
      const found = piiParamsFound(ctx);
      const res = perStream(ctx, webStreams(ctx), 'redaction', (s, r) => {
        if (!r.queryParameterRedactionEnabled) return { s, keys: [] };
        const keys = (r.queryParameterKeys || []).map((k) => k.toLowerCase());
        const missing = found.filter((p) => !keys.includes(p));
        return missing.length ? { s, keys, missing } : null;
      });
      return finish(res, (out) => {
        if (found.length) {
          return [warn(
            `Personal-data parameters were found in page URLs (${found.join(', ')}; see D5), and query parameter redaction doesn't remove them. Add them to the redaction list as a safety net while you fix the source.`,
            out.map(({ s }) => streamLabel(s)),
          )];
        }
        if (ctx.data?.pii?.ok) return [pass('Query parameter redaction is off; fine for now, since D5 found no personal data in page URLs.')];
        return [info(
          'Query parameter redaction is off. D5 couldn\'t scan page URLs, so this can\'t tell whether you need it; it\'s the safety net if a form ever puts personal data in a URL.',
          out.map(({ s }) => streamLabel(s)),
        )];
      }, 'Query parameter redaction is on.');
    },
  },
  {
    id: 'S8',
    title: 'Measurement Protocol secrets',
    needs: ['admin.streams'],
    run(ctx) {
      const res = perStream(ctx, val(ctx, 'admin.streams'), 'mpSecrets', (s, secrets) => (secrets.length
        ? `${streamLabel(s)}: ${secrets.map((x) => x.displayName || '(unnamed)').join(', ')}`
        : null));
      return finish(res, (out) => [info(
        'Measurement Protocol secrets exist. Anyone holding one can send events into this property, so delete the ones nothing uses any more.',
        out,
      )], 'No Measurement Protocol secrets.');
    },
  },
  {
    id: 'S9',
    title: 'Create and modify event rules',
    needs: ['admin.streams'],
    run(ctx) {
      const streams = val(ctx, 'admin.streams');
      const create = perStream(ctx, streams, 'createRules', (s, rules) => (rules.length
        ? `${streamLabel(s)}: creates ${rules.map((r) => r.destinationEvent).join(', ')}`
        : null));
      const edit = perStream(ctx, webStreams(ctx), 'editRules', (s, rules) => (rules.length
        ? `${streamLabel(s)}: modifies via ${rules.map((r) => r.displayName || r.name.split('/').pop()).join(', ')}`
        : null));
      const merged = { out: [...create.out, ...edit.out], failed: [...create.failed, ...edit.failed], read: create.read + edit.read };
      return finish(merged, (out) => [info(
        'Events are created or changed inside GA4 after collection. They don\'t show up in the tag or in Tag Assistant, which surprises whoever debugs tracking later.',
        out,
      )], 'No create or modify event rules.');
    },
  },
];

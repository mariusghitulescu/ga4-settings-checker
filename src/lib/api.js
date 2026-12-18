// Fetch layer. Gathers every API response the checks need into one context object.
// Read-only: only GET on the Admin API, and runReport-style POSTs on the Data API (which read).
// Every call fails on its own: a failed call is stored as { ok: false, error } and the checks that
// need it report "couldn't check". Runs in the extension and in Node (scripts/run-checks.mjs).
import { redactUrl } from './pii.js';
import {
  CORE_REPORTS, detailReports, probeRequest, customDimensionApiName, toTable, withDates, BATCH_SIZE, MAX_PROBE_CALLS,
} from './reports.js';
import { MIN_SESSIONS } from './data/limits.js';

const ADMIN = 'https://analyticsadmin.googleapis.com';
const DATA = 'https://analyticsdata.googleapis.com/v1beta';
const RETRY = new Set([429, 500, 502, 503, 504]);

export class AuthError extends Error {}

const ok = (data, status = 200) => ({ ok: true, status, data });
const fail = (status, error) => ({ ok: false, status, error });

/**
 * getToken(): Promise<string>, throws when the user isn't signed in.
 * dropToken(token): forget a token the API rejected (chrome.identity.removeCachedAuthToken).
 */
export function createClient({ getToken, dropToken, fetchImpl = globalThis.fetch, sleep = defaultSleep, maxAttempts = 4 }) {
  let tokenPromise = null;
  const token = () => (tokenPromise ||= Promise.resolve().then(getToken));

  async function call(url, { method = 'GET', body } = {}) {
    let renewed = false;
    for (let attempt = 1; ; attempt++) {
      let t;
      try {
        t = await token();
      } catch (e) {
        tokenPromise = null;
        throw new AuthError(e?.message || 'Not signed in');
      }
      let res;
      try {
        res = await fetchImpl(url, {
          method,
          headers: { authorization: `Bearer ${t}`, ...(body ? { 'content-type': 'application/json' } : {}) },
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch (e) {
        if (attempt < maxAttempts) {
          await sleep(backoff(attempt));
          continue;
        }
        return fail(0, `Network error: ${e?.message || e}`);
      }
      if (res.status === 401 && !renewed) {
        // Revoked or expired: forget the cached token and try once more with a fresh one.
        renewed = true;
        attempt--;
        tokenPromise = null;
        if (dropToken) await dropToken(t);
        continue;
      }
      if (RETRY.has(res.status) && attempt < maxAttempts) {
        await sleep(backoff(attempt, res.headers?.get?.('retry-after')));
        continue;
      }
      const text = await res.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : {};
      } catch {
        /* not JSON */
      }
      if (res.ok) return ok(json ?? {}, res.status);
      if (res.status === 401) throw new AuthError(json?.error?.message || 'Google rejected the sign-in');
      return fail(res.status, json?.error?.message || `HTTP ${res.status}`);
    }
  }

  async function list(path, key) {
    const items = [];
    let pageToken = '';
    for (let page = 0; page < 20; page++) {
      const sep = path.includes('?') ? '&' : '?';
      const r = await call(`${ADMIN}/${path}${sep}pageSize=200${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`);
      if (!r.ok) return r;
      items.push(...(r.data[key] || []));
      pageToken = r.data.nextPageToken;
      if (!pageToken) break;
    }
    return ok(items);
  }

  return {
    call,
    list,
    admin: (path) => call(`${ADMIN}/${path}`),
    data: (path, body) => call(`${DATA}/${path}`, body ? { method: 'POST', body } : {}),
  };
}

export function backoff(attempt, retryAfter) {
  const s = Number(retryAfter);
  if (s > 0) return Math.min(s, 30) * 1000;
  return Math.min(8000, 500 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 250);
}

function quiet(p) {
  p.catch(() => {});
  return p;
}

function defaultSleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/** accountSummaries.list, flattened for the property picker. */
export async function listProperties(client) {
  const r = await client.list('v1beta/accountSummaries', 'accountSummaries');
  if (!r.ok) return r;
  const props = [];
  for (const a of r.data) {
    for (const p of a.propertySummaries || []) {
      props.push({
        id: p.property.replace('properties/', ''),
        name: p.displayName,
        account: a.displayName,
        type: p.propertyType || 'PROPERTY_TYPE_ORDINARY',
      });
    }
  }
  return ok(props);
}

/** Run tasks with at most n in flight. */
function pool(n) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= n || !queue.length) return;
    active++;
    const { fn, resolve } = queue.shift();
    fn().then(resolve, (e) => resolve(Promise.reject(e))).finally(() => {
      active--;
      next();
    });
  };
  return (fn) => new Promise((resolve) => {
    queue.push({ fn, resolve });
    next();
  });
}

/**
 * Gather everything for one property. onProgress(done, total) is optional.
 * Throws only AuthError; every other failure is recorded in the context.
 */
export async function gatherContext(client, propertyId, { onProgress = () => {}, now = new Date() } = {}) {
  const id = String(propertyId).replace(/^properties\//, '');
  if (!/^\d+$/.test(id)) throw new Error(`Not a GA4 property ID: ${propertyId}`);
  const P = `properties/${id}`;
  const run = pool(6);
  let done = 0;
  let total = 0;
  const task = (fn) => {
    total++;
    onProgress(done, total);
    const p = run(fn).then(
      (r) => r,
      (e) => {
        if (e instanceof AuthError) throw e;
        return fail(0, `Unexpected error: ${e?.message || e}`);
      },
    ).finally(() => {
      done++;
      onProgress(done, total);
    });
    p.catch(() => {}); // an AuthError surfaces where the result is awaited, not as an unhandled rejection
    return p;
  };
  const admin = (path) => task(() => client.admin(path));
  const list = (path, key) => task(() => client.list(path, key));

  const ctx = { propertyId: id, generatedAt: now.toISOString(), admin: {}, streamSettings: {}, data: {} };

  // Phase 1: property-level settings, the stream list, and the first Data API batch.
  const phase1 = {
    property: admin(`v1beta/${P}`),
    retention: admin(`v1beta/${P}/dataRetentionSettings`),
    streams: list(`v1beta/${P}/dataStreams`, 'dataStreams'),
    keyEvents: list(`v1beta/${P}/keyEvents`, 'keyEvents'),
    customDimensions: list(`v1beta/${P}/customDimensions`, 'customDimensions'),
    customMetrics: list(`v1beta/${P}/customMetrics`, 'customMetrics'),
    googleAdsLinks: list(`v1beta/${P}/googleAdsLinks`, 'googleAdsLinks'),
    signals: admin(`v1alpha/${P}/googleSignalsSettings`),
    reportingIdentity: admin(`v1alpha/${P}/reportingIdentitySettings`),
    attribution: admin(`v1alpha/${P}/attributionSettings`),
    userProvidedData: admin(`v1alpha/${P}/userProvidedDataSettings`),
    bigQueryLinks: list(`v1alpha/${P}/bigQueryLinks`, 'bigqueryLinks'),
  };
  const metadata = task(() => client.data(`${P}/metadata`));
  const core = task(() => batch(client, P, CORE_REPORTS));

  for (const [k, p] of Object.entries(phase1)) ctx.admin[k] = await p;

  // Phase 2: things that need phase 1 (account ID, stream names, session count, dimension list).
  const property = ctx.admin.property;
  const account = property.ok ? property.data.account || property.data.parent : null;
  const sharing = account?.startsWith('accounts/')
    ? admin(`v1beta/${account}/dataSharingSettings`)
    : Promise.resolve(fail(0, property.ok ? 'The property has no parent account' : 'Property settings failed to load'));

  const streamJobs = [];
  for (const s of ctx.admin.streams.ok ? ctx.admin.streams.data : []) {
    const web = s.type === 'WEB_DATA_STREAM';
    const S = s.name;
    const jobs = {
      mpSecrets: quiet(list(`v1beta/${S}/measurementProtocolSecrets`, 'measurementProtocolSecrets').then(stripSecrets)),
      createRules: list(`v1alpha/${S}/eventCreateRules`, 'eventCreateRules'),
      ...(web && {
        enhanced: admin(`v1alpha/${S}/enhancedMeasurementSettings`),
        redaction: admin(`v1alpha/${S}/dataRedactionSettings`),
        editRules: list(`v1alpha/${S}/eventEditRules`, 'eventEditRules'),
      }),
    };
    streamJobs.push(quiet(Promise.all(Object.entries(jobs).map(async ([k, p]) => [k, await p])).then((e) => [S, Object.fromEntries(e)])));
  }

  const coreResult = await core;
  for (const key of Object.keys(CORE_REPORTS)) ctx.data[key] = coreResult.ok ? ok(coreResult.data[key]) : coreResult;

  const totals = ctx.data.channels.ok ? sessionTotals(ctx.data.channels.data) : { all: null, web: null };
  ctx.data.sessions = totals.all;
  ctx.data.webSessions = totals.web;
  const detail = detailReports();
  const sessions = totals.web;
  if (sessions !== null && sessions >= MIN_SESSIONS) {
    const r = await task(() => batch(client, P, detail));
    for (const key of Object.keys(detail)) ctx.data[key] = r.ok ? ok(key === 'pii' ? redactRows(r.data[key]) : r.data[key]) : r;
  } else {
    const why = sessions === null ? ctx.data.channels.error : `Only ${sessions} web sessions in 28 days`;
    for (const key of Object.keys(detail)) ctx.data[key] = fail(0, why);
  }

  ctx.data.customDims = await probeCustomDimensions(client, P, ctx.admin.customDimensions, await metadata, task);

  ctx.admin.dataSharing = await sharing;
  for (const [name, settings] of await Promise.all(streamJobs)) ctx.streamSettings[name] = settings;
  return ctx;
}

/** batchRunReports for up to 5 named requests; returns ok({ name: table }). */
async function batch(client, P, named) {
  const keys = Object.keys(named);
  if (keys.length > BATCH_SIZE) throw new Error('batchRunReports takes at most 5 requests');
  const r = await client.data(`${P}:batchRunReports`, { requests: keys.map((k) => withDates(named[k])) });
  if (!r.ok) return r;
  const reports = r.data.reports || [];
  return ok(Object.fromEntries(keys.map((k, i) => [k, toTable(reports[i])])));
}

/** channels rows are [platform, channel group]: all sessions, and web sessions. */
export function sessionTotals(table) {
  let all = 0;
  let web = 0;
  for (const r of table.rows) {
    all += r.m[0];
    if (r.d[0] === 'web') web += r.m[0];
  }
  return { all, web };
}

/** pageLocation values are redacted here, before they're stored anywhere. */
function redactRows(table) {
  return { ...table, rows: table.rows.map((r) => ({ ...r, d: r.d.map(redactUrl) })) };
}

/** Measurement Protocol secrets: keep the name only, never secretValue. */
function stripSecrets(r) {
  if (!r.ok) return r;
  return ok(r.data.map((s) => ({ name: s.name, displayName: s.displayName })));
}

/** E3: which custom dimensions have no value other than (not set) in 28 days. */
async function probeCustomDimensions(client, P, cdResult, metaResult, task) {
  if (!cdResult.ok) return cdResult;
  if (!metaResult.ok) return fail(metaResult.status, metaResult.error);
  const known = new Set((metaResult.data.dimensions || []).map((d) => d.apiName));
  const notInReports = [];
  const probe = [];
  for (const cd of cdResult.data) {
    const api = customDimensionApiName(cd);
    if (!api) continue;
    if (!known.has(api)) notInReports.push(cd.parameterName);
    else probe.push(cd);
  }
  // Group by scope so one incompatible metric can't fail a batch of other scopes.
  const byScope = {};
  for (const cd of probe) (byScope[cd.scope] ||= []).push(cd);
  const chunks = [];
  for (const group of Object.values(byScope)) for (let i = 0; i < group.length; i += BATCH_SIZE) chunks.push(group.slice(i, i + BATCH_SIZE));
  const run = chunks.slice(0, MAX_PROBE_CALLS);
  const skipped = chunks.slice(MAX_PROBE_CALLS).flat().map((cd) => cd.parameterName);

  const results = await Promise.all(run.map((chunk) =>
    task(() => batch(client, P, Object.fromEntries(chunk.map((cd, i) => [i, probeRequest(cd)])))).then((r) =>
      chunk.map((cd, i) => ({
        parameterName: cd.parameterName,
        scope: cd.scope,
        ok: r.ok,
        error: r.ok ? undefined : r.error,
        hasValues: r.ok ? r.data[i].rows.length > 0 : undefined,
        distinctValues: r.ok ? r.data[i].rowCount : undefined,
      }))),
  ));
  return ok({ probed: results.flat(), skipped, notInReports });
}

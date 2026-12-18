import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient, gatherContext, listProperties, AuthError } from '../src/lib/api.js';
import { runChecks } from '../src/lib/engine.js';
import { MAX_PROBE_CALLS } from '../src/lib/reports.js';
import { fakeFetch, apiReport } from './fixtures.mjs';

const noSleep = async () => {};
const client = (fetchImpl, extra = {}) => createClient({ getToken: async () => 'tok', fetchImpl, sleep: noSleep, ...extra });

test('retries 429 and 5xx with backoff, then succeeds', async () => {
  const f = fakeFetch((_u, _b, n) => (n < 3 ? { status: n === 1 ? 503 : 429, json: {} } : { status: 200, json: { a: 1 } }));
  const r = await client(f).admin('v1beta/properties/1');
  assert.deepEqual(r, { ok: true, status: 200, data: { a: 1 } });
  assert.equal(f.calls.length, 3);
});

test('gives up after the last attempt and records the error', async () => {
  const f = fakeFetch(() => ({ status: 503, json: { error: { message: 'The service is currently unavailable.' } } }));
  const r = await client(f).admin('v1beta/x');
  assert.equal(r.ok, false);
  assert.equal(r.error, 'The service is currently unavailable.');
  assert.equal(f.calls.length, 4);
});

test('401: drops the cached token and retries once with a fresh one', async () => {
  const tokens = ['old', 'new'];
  const dropped = [];
  const f = fakeFetch((_u, _b, n) => (n === 1 ? { status: 401, json: {} } : { status: 200, json: { ok: 1 } }));
  const c = createClient({ getToken: async () => tokens.shift(), dropToken: async (t) => dropped.push(t), fetchImpl: f, sleep: noSleep });
  const r = await c.admin('v1beta/x');
  assert.equal(r.ok, true);
  assert.deepEqual(dropped, ['old']);
  assert.deepEqual(f.calls.map((c) => c.auth), ['Bearer old', 'Bearer new']);
});

test('401 twice, or no token at all, is an AuthError', async () => {
  const f = fakeFetch(() => ({ status: 401, json: { error: { message: 'Invalid Credentials' } } }));
  await assert.rejects(client(f, { dropToken: async () => {} }).admin('v1beta/x'), AuthError);
  const c = createClient({ getToken: async () => { throw new Error('OAuth2 not granted or revoked.'); }, fetchImpl: fakeFetch(() => ({ status: 200 })), sleep: noSleep });
  await assert.rejects(c.admin('v1beta/x'), /not granted/);
});

test('listProperties follows page tokens and flattens accounts', async () => {
  const f = fakeFetch((u) => (u.includes('pageToken=p2')
    ? { status: 200, json: { accountSummaries: [{ displayName: 'B', propertySummaries: [{ property: 'properties/2', displayName: 'Two' }] }] } }
    : { status: 200, json: { nextPageToken: 'p2', accountSummaries: [{ displayName: 'A', propertySummaries: [{ property: 'properties/1', displayName: 'One', propertyType: 'PROPERTY_TYPE_ORDINARY' }] }] } }));
  const r = await listProperties(client(f));
  assert.deepEqual(r.data.map((p) => `${p.account}/${p.name}/${p.id}`), ['A/One/1', 'B/Two/2']);
});

/** A fake GA4 with one web stream, where every v1alpha call fails. */
function fakeGa4({ sessions = 1000, customDims = 1, alphaFails = true } = {}) {
  const S = 'properties/7/dataStreams/70';
  const dimsList = Array.from({ length: customDims }, (_, i) => ({ parameterName: `p${i}`, scope: 'EVENT' }));
  return fakeFetch((url, body) => {
    const u = url.replace(/\?.*$/, '');
    if (alphaFails && u.includes('/v1alpha/')) return { status: 404, json: { error: { message: 'Method not found.' } } };
    const admin = {
      'v1beta/properties/7': { name: 'properties/7', displayName: 'Seven', account: 'accounts/3', timeZone: 'Europe/Paris', currencyCode: 'EUR', propertyType: 'PROPERTY_TYPE_ORDINARY' },
      'v1beta/properties/7/dataRetentionSettings': { eventDataRetention: 'TWO_MONTHS', userDataRetention: 'FOURTEEN_MONTHS' },
      'v1beta/properties/7/dataStreams': { dataStreams: [{ name: S, type: 'WEB_DATA_STREAM', displayName: 'Web', webStreamData: { defaultUri: 'https://seven.example' } }] },
      'v1beta/properties/7/keyEvents': { keyEvents: [{ eventName: 'purchase' }] },
      'v1beta/properties/7/customDimensions': { customDimensions: dimsList },
      'v1beta/properties/7/customMetrics': {},
      'v1beta/properties/7/googleAdsLinks': {},
      'v1beta/accounts/3/dataSharingSettings': { name: 'accounts/3/dataSharingSettings' },
      [`v1beta/${S}/measurementProtocolSecrets`]: { measurementProtocolSecrets: [{ name: `${S}/measurementProtocolSecrets/1`, displayName: 'crm', secretValue: 'SUPER-SECRET-VALUE' }] },
    };
    const path = u.replace('https://analyticsadmin.googleapis.com/', '');
    if (u.startsWith('https://analyticsadmin.googleapis.com/') && admin[path]) return { status: 200, json: admin[path] };
    if (u.endsWith('/metadata')) return { status: 200, json: { dimensions: dimsList.map((d) => ({ apiName: `customEvent:${d.parameterName}` })) } };
    if (u.endsWith(':batchRunReports')) {
      const reports = body.requests.map((req) => {
        const dim = req.dimensions?.map((d) => d.name).join(',') || '';
        if (dim === 'platform,sessionDefaultChannelGroup') return apiReport([['web', 'Direct', sessions]], 2);
        if (dim === 'eventName') return apiReport([['page_view', 10]]);
        if (dim === 'pageLocation') return apiReport([['https://seven.example/x?email=jo%40x.com&n=5', 2]]);
        if (dim.startsWith('customEvent:')) return apiReport([]);
        return apiReport([]);
      });
      return { status: 200, json: { reports } };
    }
    return undefined;
  });
}

test('gatherContext: failed v1alpha calls are recorded, the run completes, checks grey out', async () => {
  const f = fakeGa4();
  const ctx = await gatherContext(client(f), '7');
  assert.equal(ctx.admin.attribution.ok, false);
  assert.equal(ctx.admin.attribution.error, 'Method not found.');
  assert.equal(ctx.admin.property.ok, true);
  assert.equal(ctx.data.webSessions, 1000);
  const report = runChecks(ctx);
  const sevOf = (id) => report.findings.filter((x) => x.id === id).map((x) => x.severity);
  assert.deepEqual(sevOf('P9'), ['unavailable']);
  assert.deepEqual(sevOf('S3'), ['unavailable']);
  assert.deepEqual(sevOf('P1'), ['warn']);
  assert.deepEqual(sevOf('D5'), ['error']);
  assert.ok(f.calls.every((c) => c.method === 'GET' || /:batchRunReports$/.test(c.url)), 'read-only: GETs and report queries only');
});

test('gatherContext never keeps a Measurement Protocol secret or a PII value', async () => {
  const ctx = await gatherContext(client(fakeGa4()), 'properties/7');
  const json = JSON.stringify(ctx);
  assert.doesNotMatch(json, /SUPER-SECRET-VALUE|secretValue/);
  assert.doesNotMatch(json, /jo%40x\.com|jo@x\.com|n=5/);
  assert.match(json, /"displayName":"crm"/);
});

test('gatherContext skips the detail batch under 100 web sessions', async () => {
  const f = fakeGa4({ sessions: 40 });
  const ctx = await gatherContext(client(f), '7');
  assert.equal(ctx.data.pii.ok, false);
  assert.match(ctx.data.pii.error, /Only 40 web sessions/);
  const batches = f.calls.filter((c) => c.url.endsWith(':batchRunReports'));
  assert.ok(!batches.some((c) => c.body.requests.some((r) => r.dimensions?.[0]?.name === 'pageLocation')));
});

test('E3 probes: 5 dimensions per call, capped, the rest listed as skipped', async () => {
  const f = fakeGa4({ customDims: 23 });
  const ctx = await gatherContext(client(f), '7');
  const probeCalls = f.calls.filter((c) => c.url.endsWith(':batchRunReports') && c.body.requests[0].dimensions?.[0]?.name.startsWith('customEvent:'));
  assert.equal(probeCalls.length, MAX_PROBE_CALLS);
  assert.ok(probeCalls.every((c) => c.body.requests.length <= 5));
  assert.equal(ctx.data.customDims.data.probed.length, 20);
  assert.deepEqual(ctx.data.customDims.data.skipped, ['p20', 'p21', 'p22']);
});

test('every Data API request covers the last 28 complete days', async () => {
  const f = fakeGa4();
  await gatherContext(client(f), '7');
  for (const c of f.calls.filter((x) => x.body)) {
    for (const r of c.body.requests) assert.deepEqual(r.dateRanges, [{ startDate: '28daysAgo', endDate: 'yesterday' }]);
  }
});

test('gatherContext rejects anything that is not a property ID', async () => {
  await assert.rejects(gatherContext(client(fakeGa4()), 'G-ABC123'), /Not a GA4 property ID/);
});

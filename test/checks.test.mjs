import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runChecks, ALL_CHECKS } from '../src/lib/engine.js';
import { healthy, ok, failed, table, STREAM } from './fixtures.mjs';

const run = (ctx) => runChecks(ctx);
const of = (report, id) => report.findings.filter((f) => f.id === id);
const sev = (report, id) => of(report, id).map((f) => f.severity);
const passed = (report, id) => report.passed.some((p) => p.id === id);
const text = (report, id) => of(report, id).map((f) => [f.message, ...(f.details || [])].join(' | ')).join(' || ');

test('a healthy property: no errors or warnings, only the always-on notes', () => {
  const r = run(healthy());
  const notable = r.findings.filter((f) => !['manual'].includes(f.severity));
  assert.deepEqual(notable.map((f) => `${f.id}:${f.severity}`), ['P4:info', 'P7:info', 'P11:info']);
  assert.equal(r.findings.filter((f) => f.severity === 'manual').length, 7);
  assert.equal(r.passed.length, ALL_CHECKS.length - 3);
});

test('every check id is unique and matches its section', () => {
  const ids = ALL_CHECKS.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[PSELD]\d+$/);
});

// --- missing boolean means false ---------------------------------------------------------------

test('empty redaction settings mean every redaction is off (S6 warn)', () => {
  const ctx = healthy();
  ctx.streamSettings[STREAM].redaction = ok({ name: `${STREAM}/dataRedactionSettings` });
  const r = run(ctx);
  assert.deepEqual(sev(r, 'S6'), ['warn']);
  assert.ok(passed(r, 'S7'), 'S7 passes: D5 ran and found nothing');
});

test('enhanced measurement on but every feature omitted means all off (S3 warn, no S4 duplicate)', () => {
  const ctx = healthy();
  ctx.streamSettings[STREAM].enhanced = ok({ streamEnabled: true, searchQueryParameter: 'q,s' });
  const r = run(ctx);
  assert.deepEqual(sev(r, 'S3'), ['warn']);
  assert.match(text(r, 'S3'), /every event inside it is switched off/);
  assert.ok(passed(r, 'S4'));
});

test('enhanced measurement omitted streamEnabled means off (S3 warn)', () => {
  const ctx = healthy();
  ctx.streamSettings[STREAM].enhanced = ok({});
  const r = run(ctx);
  assert.match(text(r, 'S3'), /Enhanced measurement is off/);
});

test('data sharing: missing fields are off', () => {
  const ctx = healthy();
  ctx.admin.dataSharing = ok({ name: 'accounts/9/dataSharingSettings' });
  const r = run(ctx);
  assert.match(text(r, 'P11'), /0 of 4/);
  assert.match(text(r, 'P11'), /Technical support: off/);
});

test('user-provided data: missing field is off, true is noted', () => {
  assert.ok(passed(run(healthy()), 'P10'));
  const ctx = healthy();
  ctx.admin.userProvidedData = ok({ userProvidedDataCollectionEnabled: true });
  assert.deepEqual(sev(run(ctx), 'P10'), ['info']);
});

// --- failed calls -----------------------------------------------------------------------------

test('a failed v1alpha call greys out only the checks that need it', () => {
  const ctx = healthy();
  ctx.admin.attribution = failed('Method not found.');
  ctx.admin.userProvidedData = failed('Method not found.');
  const r = run(ctx);
  for (const id of ['P8', 'P9', 'P10']) {
    assert.deepEqual(sev(r, id), ['unavailable'], id);
    assert.match(text(r, id), /Method not found/);
  }
  assert.ok(passed(r, 'P1'));
  assert.ok(passed(r, 'D1'));
});

test('a failed per-stream call: unavailable when every stream fails, a note when some do', () => {
  const ctx = healthy();
  ctx.streamSettings[STREAM].enhanced = failed('Requested entity was not found.');
  assert.deepEqual(sev(run(ctx), 'S3'), ['unavailable']);

  const two = healthy();
  const S2 = 'properties/1/dataStreams/11';
  two.admin.streams.data.push({ name: S2, type: 'WEB_DATA_STREAM', displayName: 'Blog', webStreamData: { defaultUri: 'https://blog.other.example' } });
  two.streamSettings[S2] = { ...two.streamSettings[STREAM], redaction: failed('The caller does not have permission', 403) };
  two.streamSettings[S2].redaction = failed('The caller does not have permission', 403);
  two.streamSettings[STREAM].redaction = ok({});
  const r = run(two);
  assert.deepEqual(sev(r, 'S6'), ['warn', 'unavailable']);
});

test('a failed Data API batch greys out the data checks, not the settings checks', () => {
  const ctx = healthy();
  for (const k of ['channels', 'sources', 'hosts', 'landingNotSet', 'events']) ctx.data[k] = failed('Quota exceeded', 429);
  ctx.data.sessions = null;
  ctx.data.webSessions = null;
  const r = run(ctx);
  for (const id of ['D1', 'D3', 'D4', 'D7', 'E1', 'E7']) assert.deepEqual(sev(r, id), ['unavailable'], id);
  assert.ok(passed(r, 'P1'));
  assert.ok(passed(r, 'E4'));
});

test('a check that throws becomes "couldn\'t check", not a crash', () => {
  const ctx = healthy();
  ctx.admin.keyEvents = ok(null);
  const r = run(ctx);
  assert.deepEqual(sev(r, 'E2'), ['unavailable']);
});

// --- small properties -------------------------------------------------------------------------

test('under 100 web sessions: section D is one skipped entry', () => {
  const ctx = healthy();
  ctx.data.sessions = 60;
  ctx.data.webSessions = 60;
  ctx.data.channels = ok(table([['web', 'Direct', 60]], 2));
  ctx.data.sources = ok(table([['paypal.com', 30]]));
  const r = run(ctx);
  const d = r.findings.filter((f) => f.section === 'D');
  assert.equal(d.length, 1);
  assert.equal(d[0].id, 'D');
  assert.equal(d[0].severity, 'unavailable');
  assert.match(d[0].message, /only 60 web sessions/);
});

test('under 100 sessions: dead key events and empty dimensions are notes, not warnings', () => {
  const ctx = healthy();
  ctx.data.sessions = 3;
  ctx.data.webSessions = 3;
  ctx.data.events = ok(table([['page_view', 4]]));
  ctx.data.customDims = ok({ probed: [{ parameterName: 'author', scope: 'EVENT', ok: true, hasValues: false, distinctValues: 0 }], skipped: [], notInReports: [] });
  const r = run(ctx);
  assert.deepEqual(sev(r, 'E1'), ['info', 'info']);
  assert.match(text(r, 'E1'), /Only 3 sessions/);
  assert.deepEqual(sev(r, 'E3'), ['info']);
});

test('app-only property: S1 note, D skipped as web-only', () => {
  const ctx = healthy();
  ctx.admin.streams = ok([{ name: 'properties/1/dataStreams/20', type: 'IOS_APP_DATA_STREAM', displayName: 'App', iosAppStreamData: { bundleId: 'com.x' } }]);
  ctx.streamSettings = { 'properties/1/dataStreams/20': { mpSecrets: ok([]), createRules: ok([]) } };
  ctx.data.webSessions = 0;
  ctx.data.channels = ok(table([['iOS', 'Direct', 1000]], 2));
  const r = run(ctx);
  assert.deepEqual(sev(r, 'S1'), ['info']);
  assert.match(of(r, 'D')[0].message, /no web sessions/);
  for (const id of ['S3', 'S4', 'S5', 'S6', 'S7']) assert.ok(passed(r, id), id);
});

// --- P ----------------------------------------------------------------------------------------

test('P1/P2: two-month retention', () => {
  const ctx = healthy();
  ctx.admin.retention = ok({ eventDataRetention: 'TWO_MONTHS', userDataRetention: 'TWO_MONTHS' });
  const r = run(ctx);
  assert.deepEqual(sev(r, 'P1'), ['warn']);
  assert.deepEqual(sev(r, 'P2'), ['warn']);
});

test('P3, P4, P5: category, currency note, property type', () => {
  const ctx = healthy();
  delete ctx.admin.property.data.industryCategory;
  ctx.admin.property.data.timeZone = 'Europe/Bucharest';
  ctx.admin.property.data.propertyType = 'PROPERTY_TYPE_SUBPROPERTY';
  const r = run(ctx);
  assert.deepEqual(sev(r, 'P3'), ['info']);
  assert.match(text(r, 'P4'), /USD with a time zone outside the Americas/);
  assert.match(text(run(healthy()), 'P4'), /^Time zone America\/New_York, currency USD\. [^]*want\.$/);
  assert.match(text(r, 'P5'), /subproperty/);
});

test('P6/P7: signals on with blended identity', () => {
  const ctx = healthy();
  ctx.admin.signals = ok({ state: 'GOOGLE_SIGNALS_ENABLED' });
  const r = run(ctx);
  assert.match(text(r, 'P6'), /Blended[^]*Device-based/);
  assert.match(text(r, 'P7'), /Blended/);
});

test('P8: export scope never chosen matters only with an Ads link', () => {
  assert.ok(passed(run(healthy()), 'P8'));
  const ctx = healthy();
  ctx.admin.googleAdsLinks = ok([{ customerId: '1234567890' }]);
  const r = run(ctx);
  assert.deepEqual(sev(r, 'P8'), ['warn']);
  assert.match(text(r, 'L2'), /123-456-7890/);
});

test('P9: shortened lookback windows', () => {
  const ctx = healthy();
  ctx.admin.attribution.data.acquisitionConversionEventLookbackWindow = 'ACQUISITION_CONVERSION_EVENT_LOOKBACK_WINDOW_7_DAYS';
  const r = run(ctx);
  assert.deepEqual(sev(r, 'P9'), ['info']);
  assert.match(text(r, 'P9'), /Data-driven[^]*7 days/);
});

// --- S ----------------------------------------------------------------------------------------

test('S2: two web streams on one domain', () => {
  const ctx = healthy();
  ctx.admin.streams.data.push({ name: 'properties/1/dataStreams/11', type: 'WEB_DATA_STREAM', displayName: 'Shop 2', webStreamData: { defaultUri: 'https://shop.example' } });
  const r = run(ctx);
  assert.deepEqual(sev(r, 'S2'), ['warn']);
  assert.match(text(r, 'S2'), /shop\.example/);
});

test('S4: page changes off', () => {
  const ctx = healthy();
  ctx.streamSettings[STREAM].enhanced = ok({ streamEnabled: true, scrollsEnabled: true });
  assert.deepEqual(sev(run(ctx), 'S4'), ['info']);
});

test('S5: site search on, judged by whether searches are recorded', () => {
  const ctx = healthy();
  ctx.streamSettings[STREAM].enhanced.data.siteSearchEnabled = true;
  ctx.streamSettings[STREAM].enhanced.data.searchQueryParameter = 'q,s';
  const r = run(ctx);
  assert.deepEqual(sev(r, 'S5'), ['info']);
  assert.match(text(r, 'S5'), /no searches/);
  ctx.data.events.data.rows.push({ d: ['view_search_results'], m: [12] });
  assert.ok(passed(run(ctx), 'S5'));
});

test('S7: escalates to a warning when D5 finds personal-data parameters', () => {
  const ctx = healthy();
  ctx.data.pii = ok(table([['https://www.shop.example/thanks?email=&order=', 4]]));
  const r = run(ctx);
  assert.deepEqual(sev(r, 'S7'), ['warn']);
  assert.match(text(r, 'S7'), /email/);
  ctx.data.pii = failed('Only 50 web sessions in 28 days', 0);
  assert.deepEqual(sev(run(ctx), 'S7'), ['info']);
});

test('S8: lists secret names and never a secret value', () => {
  const ctx = healthy();
  ctx.streamSettings[STREAM].mpSecrets = ok([{ name: `${STREAM}/measurementProtocolSecrets/1`, displayName: 'server events' }]);
  const r = run(ctx);
  assert.deepEqual(sev(r, 'S8'), ['info']);
  assert.match(text(r, 'S8'), /server events/);
});

test('S9: create and modify rules', () => {
  const ctx = healthy();
  ctx.streamSettings[STREAM].createRules = ok([{ name: 'x/1', destinationEvent: 'purchased' }]);
  ctx.streamSettings[STREAM].editRules = ok([{ name: 'x/2', displayName: 'rename lead' }]);
  const r = run(ctx);
  assert.match(text(r, 'S9'), /creates purchased[^]*rename lead/);
});

// --- E ----------------------------------------------------------------------------------------

test('E1: dead custom key event warns; dead default purchase is a note', () => {
  const ctx = healthy();
  ctx.data.events = ok(table([['page_view', 5000]]));
  const r = run(ctx);
  assert.deepEqual(of(r, 'E1').map((f) => [f.severity, f.details?.[0] ?? f.message.includes('purchase')]), [['warn', 'generate_lead'], ['info', true]]);
});

test('E2: only default key events', () => {
  const ctx = healthy();
  ctx.admin.keyEvents = ok([{ eventName: 'purchase' }]);
  assert.deepEqual(sev(run(ctx), 'E2'), ['info']);
});

test('E3: empty custom dimension, plus skipped and not-yet-reportable ones', () => {
  const ctx = healthy();
  ctx.data.customDims = ok({
    probed: [{ parameterName: 'author', scope: 'EVENT', ok: true, hasValues: false, distinctValues: 0 }],
    skipped: ['x21'],
    notInReports: ['brand_new'],
  });
  const r = run(ctx);
  assert.deepEqual(sev(r, 'E3'), ['warn', 'unavailable', 'info']);
});

test('E4/E6: near the quotas, standard and 360', () => {
  const ctx = healthy();
  ctx.admin.customDimensions = ok(Array.from({ length: 40 }, (_, i) => ({ parameterName: `p${i}`, scope: 'EVENT' })));
  ctx.admin.customMetrics = ok(Array.from({ length: 40 }, (_, i) => ({ parameterName: `m${i}` })));
  let r = run(ctx);
  assert.deepEqual(sev(r, 'E4'), ['warn']);
  assert.deepEqual(sev(r, 'E6'), ['warn']);
  ctx.admin.property.data.serviceLevel = 'GOOGLE_ANALYTICS_360';
  r = run(ctx);
  assert.ok(passed(r, 'E4'));
  assert.ok(passed(r, 'E6'));
});

test('E5: measured cardinality wins over the name; the name is the fallback', () => {
  const ctx = healthy();
  ctx.admin.customDimensions = ok([
    { parameterName: 'form_id', scope: 'EVENT' },
    { parameterName: 'search_term', scope: 'EVENT' },
    { parameterName: 'order_id', scope: 'EVENT' },
  ]);
  ctx.data.customDims = ok({
    probed: [
      { parameterName: 'form_id', scope: 'EVENT', ok: true, hasValues: true, distinctValues: 3 },
      { parameterName: 'search_term', scope: 'EVENT', ok: true, hasValues: true, distinctValues: 900 },
    ],
    skipped: ['order_id'],
    notInReports: [],
  });
  const r = run(ctx);
  const details = of(r, 'E5')[0].details;
  assert.equal(details.length, 2);
  assert.match(details[0], /search_term[^]*900/);
  assert.match(details[1], /order_id[^]*name suggests/);
});

test('E7/E8/E9: duplicate names, naming style, too many names', () => {
  const ctx = healthy();
  ctx.data.events = ok(table([['page_view', 9], ['purchase', 1], ['generate_lead', 1], ['Sign_Up', 3], ['sign_up', 2], ['signup', 1], ['(other)', 5]]));
  const r = run(ctx);
  assert.match(text(r, 'E7'), /Sign_Up \/ sign_up \/ signup/);
  assert.deepEqual(of(r, 'E8')[0].details, ['Sign_Up']);
  ctx.data.events = ok({ ...table(Array.from({ length: 460 }, (_, i) => [`e${i}`, 1])), rowCount: 460 });
  assert.deepEqual(sev(run(ctx), 'E9'), ['info']); // web streams have no cap
  ctx.admin.streams = ok([...ctx.admin.streams.data, { name: 'properties/1/dataStreams/9', type: 'ANDROID_APP_DATA_STREAM' }]);
  assert.deepEqual(sev(run(ctx), 'E9'), ['warn']); // app streams: 500 per app user
});

// --- L ----------------------------------------------------------------------------------------

test('L1: no BigQuery link, or a link that exports nothing', () => {
  const ctx = healthy();
  ctx.admin.bigQueryLinks = ok([]);
  assert.deepEqual(sev(run(ctx), 'L1'), ['info']);
  ctx.admin.bigQueryLinks = ok([{ project: 'projects/5' }]);
  assert.match(text(run(ctx), 'L1'), /no export/);
});

test('L3 and M1-M6 are the manual list', () => {
  const r = run(healthy());
  assert.deepEqual(r.findings.filter((f) => f.severity === 'manual').map((f) => f.id), ['L3', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6']);
});

// --- D ----------------------------------------------------------------------------------------

test('D1: own domain as a source at 1% or more', () => {
  const ctx = healthy();
  ctx.data.sources = ok(table([['google', 900], ['checkout.shop.example', 15], ['shop.example', 5]]));
  const r = run(ctx);
  assert.deepEqual(sev(r, 'D1'), ['warn']);
  assert.match(text(r, 'D1'), /2\.0%/);
  ctx.data.sources = ok(table([['google', 990], ['shop.example', 5]]));
  assert.ok(passed(run(ctx), 'D1'));
});

test('D2: payment and login hosts at any share, subdomains included', () => {
  const ctx = healthy();
  ctx.data.sources = ok(table([['google', 900], ['checkout.stripe.com', 2], ['accounts.google.com', 1], ['notpaypal.com', 4]]));
  const r = run(ctx);
  assert.deepEqual(sev(r, 'D2'), ['warn']);
  assert.equal(of(r, 'D2')[0].details.length, 2);
});

test('D3/D4/D7: shares of web sessions', () => {
  const ctx = healthy();
  ctx.data.landingNotSet = ok(table([['(not set)', 60]]));
  ctx.data.channels = ok(table([['web', 'Direct', 750], ['web', 'Unassigned', 60], ['web', 'Organic Search', 190], ['Android', 'Direct', 5000]], 2));
  const r = run(ctx);
  assert.deepEqual(sev(r, 'D3'), ['warn']);
  assert.deepEqual(sev(r, 'D4'), ['warn']);
  assert.deepEqual(sev(r, 'D7'), ['info']);
  ctx.data.webSessions = 400;
  assert.ok(passed(run(ctx), 'D7'), 'D7 needs 500 sessions');
});

test('D5: names the parameter and counts, never a value', () => {
  const ctx = healthy();
  ctx.data.pii = ok(table([
    ['https://www.shop.example/thanks?email=&order=', 4],
    ['https://www.shop.example/u/[email]/', 2],
    ['https://www.shop.example/a?Phone=&x=', 1],
    ['https://www.shop.example/@handle', 9],
  ]));
  const r = run(ctx);
  assert.deepEqual(sev(r, 'D5'), ['error']);
  const t = text(r, 'D5');
  assert.match(t, /email addresses: 1 URL, 2 events/);
  assert.match(t, /\?email=: 1 URL, 4 events/);
  assert.match(t, /\?phone=: 1 URL, 1 event/);
  assert.doesNotMatch(t, /@|handle/);
});

test('D6: dev, staging, proxy and unknown hosts; a stale default URL hint', () => {
  const ctx = healthy();
  ctx.data.hosts = ok(table([
    ['www.shop.example', 900], ['localhost', 3], ['127.0.0.1', 1], ['staging.shop.example', 4],
    ['www-shop-example.translate.goog', 2], ['my-shop.pages.dev', 1], ['copycat.example', 1], ['(not set)', 5],
  ]));
  const r = run(ctx);
  const d = of(r, 'D6')[0].details.join('\n');
  for (const h of ['localhost', '127.0.0.1', 'staging.shop.example', 'translate.goog', 'my-shop.pages.dev', 'copycat.example']) assert.match(d, new RegExp(h.replace(/\./g, '\\.')));
  assert.doesNotMatch(d, /www\.shop\.example:|not set/);
  ctx.data.hosts = ok(table([['new-brand.example', 950], ['www.shop.example', 50]]));
  assert.match(text(run(ctx), 'D6'), /Most traffic comes from new-brand\.example/);
});

test('D8/D9: purchases without transaction IDs or revenue', () => {
  const ctx = healthy();
  ctx.data.purchasesNoTransactionId = ok(table([['(not set)', 3]]));
  ctx.data.purchases = ok(table([[20, 0]], 0));
  const r = run(ctx);
  assert.match(text(r, 'D8'), /3 purchases of 20/);
  assert.deepEqual(sev(r, 'D9'), ['warn']);
  ctx.data.purchases = ok(table([[0, 0]], 0));
  assert.ok(passed(run(ctx), 'D8'));
  assert.ok(passed(run(ctx), 'D9'));
});

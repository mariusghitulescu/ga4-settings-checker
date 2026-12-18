import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redactUrl, piiInUrl, piiRegex } from '../src/lib/pii.js';
import { registrableDomain, strayHostReason, hostOf } from '../src/lib/domains.js';
import { propertyIdFromUrl } from '../src/lib/ga-url.js';
import { fixUrl, toMarkdown } from '../src/lib/report.js';
import { runChecks } from '../src/lib/engine.js';
import { healthy, ok, table } from './fixtures.mjs';

test('redactUrl drops every query value and masks emails anywhere', () => {
  assert.equal(redactUrl('https://a.example/p?email=jo%40x.com&utm_source=nl'), 'https://a.example/p?email=&utm_source=#[email-in-query]');
  assert.equal(redactUrl('https://a.example/u/jo@x.com/edit?tab=1'), 'https://a.example/u/[email]/edit?tab=');
  assert.equal(redactUrl('https://a.example/p?flag&x=1#frag=2'), 'https://a.example/p?flag&x=#frag=');
  assert.equal(redactUrl('https://a.example/plain'), 'https://a.example/plain');
  for (const u of ['https://a.example/?q=secret-value', 'https://a.example/?token=abc123']) assert.doesNotMatch(redactUrl(u), /secret-value|abc123/);
});

test('piiInUrl finds PII parameter names and masked emails', () => {
  assert.deepEqual(piiInUrl('https://a.example/?E-Mail=&name=&tel='), { email: false, params: ['e-mail', 'tel'] });
  assert.deepEqual(piiInUrl('https://a.example/[email]/'), { email: true, params: [] });
  assert.deepEqual(piiInUrl('https://a.example/?x=#[email-in-query]'), { email: true, params: [] });
  assert.ok(new RegExp(piiRegex(), 'i').test('https://a.example/?email=1'));
  assert.ok(new RegExp(piiRegex(), 'i').test('https://a.example/?a=jo%40x.com'));
  assert.ok(!new RegExp(piiRegex(), 'i').test('https://a.example/?telescope=1'));
});

test('domain helpers', () => {
  assert.equal(hostOf('https://www.Shop.example/path'), 'www.shop.example');
  assert.equal(hostOf('shop.example'), 'shop.example');
  assert.equal(registrableDomain('a.b.shop.co.uk'), 'shop.co.uk');
  assert.equal(registrableDomain('www.trickspanda.com'), 'trickspanda.com');
  assert.equal(registrableDomain('foo.pages.dev'), 'foo.pages.dev');
  const own = ['shop.example'];
  assert.equal(strayHostReason('www.shop.example', own), null);
  assert.equal(strayHostReason('dev.shop.example', own), 'staging or dev host');
  assert.equal(strayHostReason('shop-staging.shop.example', own), 'staging or dev host');
  assert.equal(strayHostReason('marius.dev', own), 'not one of your stream domains');
  assert.equal(strayHostReason('x.workers.dev', own), 'preview, cache or tunnel host');
  assert.equal(strayHostReason('(not set)', own), null);
  assert.equal(strayHostReason('my.workers.dev', ['my.workers.dev']), null, 'a site that lives on a platform host is its own domain');
});

test('propertyIdFromUrl reads the p<digits> segment of the GA4 hash', () => {
  assert.equal(propertyIdFromUrl('https://analytics.google.com/analytics/web/#/p250316790/reports/intelligenthome'), '250316790');
  assert.equal(propertyIdFromUrl('https://analytics.google.com/analytics/web/#/a78728237p250316790/admin/streams/table/'), '250316790');
  assert.equal(propertyIdFromUrl('https://analytics.google.com/analytics/web/?authuser=1#/p383803738/reports/explorer?params=x'), '383803738');
  assert.equal(propertyIdFromUrl('https://analytics.google.com/analytics/web/#/'), null);
  assert.equal(propertyIdFromUrl('https://example.com/#/p123/'), null);
  assert.equal(propertyIdFromUrl('not a url'), null);
});

test('fix links use the check ID as a lowercase anchor', () => {
  assert.equal(fixUrl('S6'), 'https://marius.digital/tools/ga4-settings-checker/?utm_source=ga4-settings-checker&utm_medium=extension#s6');
});

test('Markdown report: grouped, linked, and free of PII values', () => {
  const ctx = healthy();
  ctx.admin.retention = ok({ eventDataRetention: 'TWO_MONTHS', userDataRetention: 'FOURTEEN_MONTHS' });
  ctx.data.pii = ok(table([['https://www.shop.example/?email=', 2]]));
  const md = toMarkdown(runChecks(ctx), { propertyId: '1', propertyName: 'Shop | *main*', accountName: 'Acme', generatedAt: ctx.generatedAt });
  assert.match(md, /^# GA4 settings check: Shop \\\| \\\*main\\\* \(1\)/);
  assert.match(md, /Checked 2026-12-18, account Acme/);
  assert.match(md, /1 error, 2 warnings, /);
  assert.match(md, /## Errors \(1\)\n\n- \*\*D5 Personal data in page URLs\*\*/);
  assert.match(md, /- \*\*P1 Event data retention\*\*: .*\[How to fix\]\(https:\/\/marius\.digital\/tools\/ga4-settings-checker\/\?utm_source=ga4-settings-checker&utm_medium=extension#p1\)/);
  assert.match(md, /## Passed \(\d+\)/);
});

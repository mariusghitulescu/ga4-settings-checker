#!/usr/bin/env node
// Runs the extension's own fetch layer and check engine against a real property, in Node.
// Usage: GA_TOKEN=<access token with analytics.readonly> node scripts/run-checks.mjs <propertyId> [--json] [--list]
//   --list   list the properties the token can see (accountSummaries.list)
//   --json   print the gathered context and report as JSON instead of Markdown
// The token is read from the environment only and never printed.
import { createClient, gatherContext, listProperties } from '../src/lib/api.js';
import { runChecks } from '../src/lib/engine.js';
import { toMarkdown } from '../src/lib/report.js';

const args = process.argv.slice(2);
const token = process.env.GA_TOKEN;
if (!token) {
  console.error('Set GA_TOKEN to an OAuth access token with the analytics.readonly scope.');
  process.exit(2);
}
const client = createClient({ getToken: async () => token });

if (args.includes('--list')) {
  const r = await listProperties(client);
  if (!r.ok) throw new Error(r.error);
  for (const p of r.data) console.log(`${p.id}\t${p.account} / ${p.name}`);
  process.exit(0);
}

const id = args.find((a) => /^\d+$/.test(a));
if (!id) {
  console.error('Usage: node scripts/run-checks.mjs <propertyId> [--json] | --list');
  process.exit(2);
}

const started = Date.now();
let calls = 0;
const ctx = await gatherContext(client, id, { onProgress: (_d, t) => (calls = t) });
const report = runChecks(ctx);
const property = ctx.admin.property.ok ? ctx.admin.property.data : {};

if (args.includes('--json')) {
  console.log(JSON.stringify({ context: ctx, report }, null, 2));
} else {
  console.log(toMarkdown(report, { propertyId: id, propertyName: property.displayName, generatedAt: ctx.generatedAt }));
  console.error(`${calls} API calls, ${((Date.now() - started) / 1000).toFixed(1)} s, ${ctx.data.sessions ?? '?'} sessions in 28 days`);
}

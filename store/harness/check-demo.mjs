// Runs the real fetch layer and check engine on the demo property and prints the report summary.
// Usage: node store/harness/check-demo.mjs [--md]
import { createClient, gatherContext } from '../../src/lib/api.js';
import { runChecks } from '../../src/lib/engine.js';
import { summaryLine, toMarkdown } from '../../src/lib/report.js';
import { demoFetch, DEMO_PROPERTY } from './demo-ga4.js';

const client = createClient({ getToken: async () => 'demo', fetchImpl: demoFetch(), sleep: async () => {} });
const ctx = await gatherContext(client, DEMO_PROPERTY);
const report = runChecks(ctx);
if (process.argv.includes('--md')) {
  console.log(toMarkdown(report, { propertyId: DEMO_PROPERTY, propertyName: ctx.admin.property.data.displayName, accountName: 'Demo Store', generatedAt: ctx.generatedAt }));
} else {
  console.log(summaryLine(report));
  for (const f of report.findings) console.log(f.severity.padEnd(11), f.id.padEnd(4), f.title, f.details ? `| ${f.details.join(' | ')}` : '');
}

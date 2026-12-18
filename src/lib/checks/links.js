// L: product links.
import { val, pass, info } from './util.js';

export const linkChecks = [
  {
    id: 'L1',
    title: 'BigQuery export',
    needs: ['admin.bigQueryLinks'],
    run(ctx) {
      const links = val(ctx, 'admin.bigQueryLinks');
      if (!links.length) {
        return [info('No BigQuery link. The daily export is free (you pay only for BigQuery storage and queries, usually cents) and is the only way to keep raw, unsampled, unthresholded data beyond the retention period. It isn\'t retroactive, so start it early.')];
      }
      const exporting = links.filter((l) => l.dailyExportEnabled || l.streamingExportEnabled || l.freshDailyExportEnabled);
      if (!exporting.length) {
        return [info('A BigQuery link exists but no export (daily, fresh daily or streaming) is switched on, so nothing is exported.', links.map((l) => l.project))];
      }
      const kinds = exporting.map((l) => `${l.project}: ${[l.dailyExportEnabled && 'daily', l.freshDailyExportEnabled && 'fresh daily', l.streamingExportEnabled && 'streaming'].filter(Boolean).join(', ')}`);
      return [pass(`Exporting to BigQuery (${kinds.join('; ')}).`)];
    },
  },
  {
    id: 'L2',
    title: 'Google Ads links',
    needs: ['admin.googleAdsLinks'],
    run(ctx) {
      const links = val(ctx, 'admin.googleAdsLinks');
      if (!links.length) return [pass('No Google Ads account is linked.')];
      return [info(
        `Linked to ${links.length === 1 ? 'one Google Ads account' : `${links.length} Google Ads accounts`}. Check each one is still yours and still in use; see P8 for which key events Ads receives.`,
        links.map((l) => formatCustomerId(l.customerId)),
      )];
    },
  },
];

function formatCustomerId(id) {
  const s = String(id || '');
  return /^\d{10}$/.test(s) ? `${s.slice(0, 3)}-${s.slice(3, 6)}-${s.slice(6)}` : s || '(unknown)';
}

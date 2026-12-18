// D: data symptoms from the Data API, last 28 days. The engine skips the whole section below
// MIN_SESSIONS sessions. Shares are shares of sessions.
import { val, pass, info, warn, error, pairs, pct, share, plural } from './util.js';
import { siteDomains, within, strayHostReason } from '../domains.js';
import { piiInUrl } from '../pii.js';
import { PAYMENT_HOSTS } from '../data/payment-hosts.js';

const sessions = (ctx) => ctx.data?.webSessions || 0;
const own = (ctx) => siteDomains(val(ctx, 'admin.streams'));

/** D5's result, shared with S7: PII parameter names (never values) and the email row count. */
export function piiScan(ctx) {
  const rows = val(ctx, 'data.pii')?.rows || [];
  const params = new Map();
  let emailRows = 0;
  let emailEvents = 0;
  for (const r of rows) {
    const hit = piiInUrl(r.d[0]);
    if (hit.email) {
      emailRows++;
      emailEvents += r.m[0];
    }
    for (const p of hit.params) {
      const cur = params.get(p) || { urls: 0, events: 0 };
      params.set(p, { urls: cur.urls + 1, events: cur.events + r.m[0] });
    }
  }
  return { params, emailRows, emailEvents };
}

export function piiParamsFound(ctx) {
  return [...piiScan(ctx).params.keys()];
}

function sourceShare(ctx, match) {
  const total = sessions(ctx);
  const hits = pairs(ctx, 'sources').filter(([src]) => match(String(src).toLowerCase()));
  return { hits, sum: hits.reduce((s, [, n]) => s + n, 0), total };
}

/** Web sessions in one default channel group (channels rows are [platform, channel group]). */
function webChannel(ctx, name) {
  const rows = val(ctx, 'data.channels')?.rows || [];
  return rows.filter((r) => r.d[0] === 'web' && r.d[1] === name).reduce((s, r) => s + r.m[0], 0);
}

const shareLines = (hits, total) => hits.map(([k, n]) => `${k}: ${plural(n, 'session')} (${pct(n, total)})`);

export const dataChecks = [
  {
    id: 'D1',
    title: 'Self-referrals',
    needs: ['admin.streams', 'data.channels', 'data.sources'],
    run(ctx) {
      const domains = own(ctx);
      if (!domains.length) return [pass('No web stream domain to compare against.')];
      const { hits, sum, total } = sourceShare(ctx, (src) => domains.some((d) => within(src, d)));
      if (share(sum, total) >= 0.01) {
        return [warn(`${pct(sum, total)} of sessions have your own domain as their source. Visits are restarting mid-visit, usually because a subdomain or second domain isn't in "Configure your domains" or the tag runs with different settings on some pages.`, shareLines(hits, total))];
      }
      return [pass(sum ? `Your own domain is the source of ${pct(sum, total)} of sessions, under 1%.` : 'No self-referrals.')];
    },
  },
  {
    id: 'D2',
    title: 'Payment and login referrals',
    needs: ['data.channels', 'data.sources'],
    run(ctx) {
      const { hits, total } = sourceShare(ctx, (src) => PAYMENT_HOSTS.some((h) => within(src, h)));
      if (hits.length) {
        return [warn('Visitors coming back from a payment or sign-in page start a new session with that site as the source, so it takes the credit for the sale or sign-up. List these under "List unwanted referrals".', shareLines(hits, total))];
      }
      return [pass('No payment or login sites among session sources.')];
    },
  },
  {
    id: 'D3',
    title: 'Sessions without a landing page',
    needs: ['data.channels', 'data.landingNotSet'],
    run(ctx) {
      const n = pairs(ctx, 'landingNotSet').reduce((s, [, v]) => s + v, 0);
      const total = sessions(ctx);
      if (share(n, total) >= 0.05) {
        return [warn(`${pct(n, total)} of sessions have landing page (not set): they start without a page_view. Common causes: consent mode pings before consent, Measurement Protocol hits, or events firing before the config tag.`)];
      }
      return [pass(`Landing page (not set): ${pct(n, total)} of sessions.`)];
    },
  },
  {
    id: 'D4',
    title: 'Unassigned traffic',
    needs: ['data.channels'],
    run(ctx) {
      const n = webChannel(ctx, 'Unassigned');
      const total = sessions(ctx);
      if (share(n, total) >= 0.05) {
        return [warn(`${pct(n, total)} of sessions are in the Unassigned channel: GA4 couldn't place them in any channel, usually because of non-standard utm_medium values or Measurement Protocol traffic.`)];
      }
      return [pass(`Unassigned: ${pct(n, total)} of sessions.`)];
    },
  },
  {
    id: 'D5',
    title: 'Personal data in page URLs',
    needs: ['data.pii'],
    run(ctx) {
      const { params, emailRows, emailEvents } = piiScan(ctx);
      const lines = [];
      if (emailRows) lines.push(`email addresses: ${plural(emailRows, 'URL')}, ${plural(emailEvents, 'event')}`);
      for (const [p, c] of params) lines.push(`?${p}=: ${plural(c.urls, 'URL')}, ${plural(c.events, 'event')}`);
      if (lines.length) {
        return [error('Page URLs sent to GA4 contain personal data. That breaks Google\'s terms and can get the property\'s data deleted. Stop the form or link from putting it in the URL, and turn on redaction (S6, S7) meanwhile. Values are not shown here.', lines)];
      }
      return [pass('No email addresses or personal-data parameters in page URLs.')];
    },
  },
  {
    id: 'D6',
    title: 'Unexpected hostnames',
    needs: ['admin.streams', 'data.channels', 'data.hosts'],
    run(ctx) {
      const domains = own(ctx);
      const total = sessions(ctx);
      const stray = [];
      let main = null;
      for (const [host, n] of pairs(ctx, 'hosts')) {
        const why = strayHostReason(host, domains);
        if (!why) continue;
        stray.push(`${host}: ${plural(n, 'session')} (${pct(n, total)}), ${why}`);
        if (share(n, total) >= 0.5 && why === 'not one of your stream domains') main = host;
      }
      if (stray.length) {
        const shown = stray.slice(0, 15);
        if (stray.length > 15) shown.push(`and ${stray.length - 15} more`);
        const hint = main ? ` Most traffic comes from ${main}: if that is the live site, the web stream's default URL is out of date (it drives these checks, not data collection).` : '';
        return [warn(`Data arrives from hosts that aren't your live site: dev and staging copies, translation proxies, or someone else's site carrying your tag. GA4 can't say whether a data filter already drops these, so check them and add a filter or fix the tag.${hint}`, shown)];
      }
      return [pass('Every hostname belongs to your stream domains.')];
    },
  },
  {
    id: 'D7',
    title: 'Direct traffic share',
    needs: ['data.channels'],
    run(ctx) {
      const n = webChannel(ctx, 'Direct');
      const total = sessions(ctx);
      if (total >= 500 && share(n, total) >= 0.7) {
        return [info(`${pct(n, total)} of sessions are Direct. That is rarely real: look for lost referrers (redirects, apps, https to http), consent banners that drop campaign data, or bot traffic.`)];
      }
      return [pass(`Direct: ${pct(n, total)} of sessions.`)];
    },
  },
  {
    id: 'D8',
    title: 'Purchases without a transaction ID',
    needs: ['data.purchases', 'data.purchasesNoTransactionId'],
    run(ctx) {
      const [purchases] = val(ctx, 'data.purchases').rows[0]?.m || [0];
      if (!purchases) return [pass('No purchases in 28 days.')];
      const missing = pairs(ctx, 'purchasesNoTransactionId').reduce((s, [, v]) => s + v, 0);
      if (missing > 0) {
        return [warn(`${plural(missing, 'purchase')} of ${purchases} had no transaction_id. GA4 can't deduplicate them, so a refreshed or revisited thank-you page counts the sale again.`)];
      }
      return [pass(`All ${plural(purchases, 'purchase')} carry a transaction ID.`)];
    },
  },
  {
    id: 'D9',
    title: 'Purchases without revenue',
    needs: ['data.purchases'],
    run(ctx) {
      const [purchases, revenue] = val(ctx, 'data.purchases').rows[0]?.m || [0, 0];
      if (!purchases) return [pass('No purchases in 28 days.')];
      if (!revenue) {
        return [warn(`${plural(purchases, 'purchase')} but zero revenue. The purchase event is missing value or currency (both are required for revenue).`)];
      }
      return [pass(`${plural(purchases, 'purchase')} with revenue recorded.`)];
    },
  },
];

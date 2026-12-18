// Data API requests, kept small: Data API tokens are a per-property, per-hour quota.
// Every report covers the last 28 complete days.
import { piiRegex } from './pii.js';

export const DATE_RANGES = [{ startDate: '28daysAgo', endDate: 'yesterday' }];
export const BATCH_SIZE = 5; // batchRunReports takes at most 5 requests
export const MAX_PROBE_CALLS = 4; // E3: at most 4 batches, so 20 custom dimensions

const dims = (...names) => names.map((name) => ({ name }));
const mets = (...names) => names.map((name) => ({ name }));
const notSet = { inListFilter: { values: ['(not set)', ''] } };

const WEB = { filter: { fieldName: 'platform', stringFilter: { matchType: 'EXACT', value: 'web' } } };
const webAnd = (filter) => ({ andGroup: { expressions: [WEB, filter] } });

/**
 * First batch: everything the gate (sessions) and most D and E checks need. Section D is about
 * web tagging, so its reports count web sessions only; channels keeps platform to give both totals.
 */
export const CORE_REPORTS = {
  channels: { dimensions: dims('platform', 'sessionDefaultChannelGroup'), metrics: mets('sessions'), limit: 300 },
  sources: { dimensions: dims('sessionSource'), metrics: mets('sessions'), dimensionFilter: WEB, limit: 2500 },
  hosts: { dimensions: dims('hostName'), metrics: mets('sessions'), dimensionFilter: WEB, limit: 500 },
  landingNotSet: {
    dimensions: dims('landingPage'),
    metrics: mets('sessions'),
    dimensionFilter: webAnd({ filter: { fieldName: 'landingPage', inListFilter: { values: ['(not set)'] } } }),
    limit: 5,
  },
  events: { dimensions: dims('eventName'), metrics: mets('eventCount'), limit: 1000 },
};

/** Second batch: only run when the property has enough sessions for section D. */
export function detailReports() {
  return {
    pii: {
      dimensions: dims('pageLocation'),
      metrics: mets('eventCount'),
      dimensionFilter: {
        filter: { fieldName: 'pageLocation', stringFilter: { matchType: 'PARTIAL_REGEXP', value: piiRegex(), caseSensitive: false } },
      },
      limit: 1000,
    },
    purchases: { metrics: mets('ecommercePurchases', 'purchaseRevenue'), limit: 1 },
    purchasesNoTransactionId: {
      dimensions: dims('transactionId'),
      metrics: mets('ecommercePurchases'),
      dimensionFilter: { filter: { fieldName: 'transactionId', ...notSet } },
      limit: 5,
    },
  };
}

const SCOPE_PREFIX = { EVENT: 'customEvent', USER: 'customUser', ITEM: 'customItem' };
const SCOPE_METRICS = {
  EVENT: mets('eventCount'),
  USER: mets('eventCount'),
  ITEM: mets('itemsViewed', 'itemsAddedToCart', 'itemsPurchased'),
};

export function customDimensionApiName(cd) {
  const prefix = SCOPE_PREFIX[cd.scope];
  return prefix ? `${prefix}:${cd.parameterName}` : null;
}

/** E3 probe: does this custom dimension have any value other than (not set) in 28 days? */
export function probeRequest(cd) {
  const name = customDimensionApiName(cd);
  return {
    dimensions: dims(name),
    metrics: SCOPE_METRICS[cd.scope],
    dimensionFilter: { notExpression: { filter: { fieldName: name, ...notSet } } },
    limit: 1,
  };
}

/** A Data API report as plain rows: { d: [dimension values], m: [numbers] }, plus totals. */
export function toTable(report) {
  const rows = (report?.rows || []).map((r) => ({
    d: (r.dimensionValues || []).map((v) => v.value ?? ''),
    m: (r.metricValues || []).map((v) => Number(v.value) || 0),
  }));
  const total = report?.totals?.[0]?.metricValues?.map((v) => Number(v.value) || 0) ?? null;
  return { rows, rowCount: report?.rowCount ?? rows.length, totals: total };
}

export function withDates(req) {
  return { dateRanges: DATE_RANGES, ...req };
}

// Fixture contexts for the check engine, and a fake fetch for the fetch layer.

export const ok = (data) => ({ ok: true, status: 200, data });
export const failed = (error = 'Requested entity was not found.', status = 404) => ({ ok: false, status, error });

/** rows: arrays of dimension values followed by metric numbers; nDims says where metrics start. */
export function table(rows, nDims = 1) {
  return {
    rows: rows.map((r) => ({ d: r.slice(0, nDims).map(String), m: r.slice(nDims).map(Number) })),
    rowCount: rows.length,
    totals: null,
  };
}

export const STREAM = 'properties/1/dataStreams/10';

/** A property where every check passes (P4, P7 and P11 are always "worth knowing"). */
export function healthy() {
  return {
    propertyId: '1',
    generatedAt: '2026-12-18T10:00:00.000Z',
    admin: {
      property: ok({
        name: 'properties/1', displayName: 'Shop', account: 'accounts/9', industryCategory: 'SHOPPING',
        timeZone: 'America/New_York', currencyCode: 'USD', serviceLevel: 'GOOGLE_ANALYTICS_STANDARD', propertyType: 'PROPERTY_TYPE_ORDINARY',
      }),
      retention: ok({ eventDataRetention: 'FOURTEEN_MONTHS', userDataRetention: 'FOURTEEN_MONTHS', resetUserDataOnNewActivity: true }),
      streams: ok([{ name: STREAM, type: 'WEB_DATA_STREAM', displayName: 'Shop web', webStreamData: { measurementId: 'G-X', defaultUri: 'https://www.shop.example' } }]),
      keyEvents: ok([{ eventName: 'purchase' }, { eventName: 'generate_lead', custom: true, deletable: true }]),
      customDimensions: ok([{ parameterName: 'author', displayName: 'Author', scope: 'EVENT' }]),
      customMetrics: ok([]),
      googleAdsLinks: ok([]),
      signals: ok({ state: 'GOOGLE_SIGNALS_DISABLED' }),
      reportingIdentity: ok({ reportingIdentity: 'BLENDED' }),
      attribution: ok({
        acquisitionConversionEventLookbackWindow: 'ACQUISITION_CONVERSION_EVENT_LOOKBACK_WINDOW_30_DAYS',
        otherConversionEventLookbackWindow: 'OTHER_CONVERSION_EVENT_LOOKBACK_WINDOW_90_DAYS',
        reportingAttributionModel: 'PAID_AND_ORGANIC_CHANNELS_DATA_DRIVEN',
        adsWebConversionDataExportScope: 'NOT_SELECTED_YET',
      }),
      userProvidedData: ok({ name: 'properties/1/userProvidedDataSettings' }),
      bigQueryLinks: ok([{ project: 'projects/5', dailyExportEnabled: true }]),
      dataSharing: ok({ name: 'accounts/9/dataSharingSettings', sharingWithGoogleSupportEnabled: true }),
    },
    streamSettings: {
      [STREAM]: {
        enhanced: ok({ streamEnabled: true, scrollsEnabled: true, outboundClicksEnabled: true, pageChangesEnabled: true, fileDownloadsEnabled: true }),
        redaction: ok({ emailRedactionEnabled: true }),
        mpSecrets: ok([]),
        createRules: ok([]),
        editRules: ok([]),
      },
    },
    data: {
      sessions: 1000,
      webSessions: 1000,
      channels: ok(table([['web', 'Organic Search', 600], ['web', 'Direct', 300], ['web', 'Referral', 100]], 2)),
      sources: ok(table([['google', 600], ['(direct)', 300], ['news.example', 100]])),
      hosts: ok(table([['www.shop.example', 990], ['shop.example', 10]])),
      landingNotSet: ok(table([])),
      events: ok(table([['page_view', 5000], ['session_start', 1000], ['purchase', 20], ['generate_lead', 5]])),
      pii: ok(table([])),
      purchases: ok(table([[20, 1500]], 0)),
      purchasesNoTransactionId: ok(table([])),
      customDims: ok({ probed: [{ parameterName: 'author', scope: 'EVENT', ok: true, hasValues: true, distinctValues: 12 }], skipped: [], notInReports: [] }),
    },
  };
}

/**
 * A fake fetch. handler(url, body) returns { status, json } or undefined (404).
 * Records every call in .calls.
 */
export function fakeFetch(handler) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    calls.push({ url, method: opts.method || 'GET', body, auth: opts.headers?.authorization });
    const r = (await handler(url, body, calls.length)) || { status: 404, json: { error: { code: 404, message: 'Requested entity was not found.' } } };
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: { get: () => null },
      text: async () => JSON.stringify(r.json ?? {}),
    };
  };
  fn.calls = calls;
  return fn;
}

/** A Data API report in the API's own shape. */
export function apiReport(rows, nDims = 1) {
  return {
    rows: rows.map((r) => ({
      dimensionValues: r.slice(0, nDims).map((value) => ({ value: String(value) })),
      metricValues: r.slice(nDims).map((value) => ({ value: String(value) })),
    })),
    rowCount: rows.length,
  };
}

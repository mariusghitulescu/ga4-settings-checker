// A fake Google Analytics Admin API and Data API for the store screenshots: one fictional
// property, "Demo Store – GA4", with a believable mix of problems. Same response shapes as the
// real APIs, so the real fetch layer (src/lib/api.js) and check engine run on it unchanged.
// Works in the browser (panel.html) and in Node (check-demo.mjs).
// Every ID, host and name here is made up; example.com/.org/.net are reserved for examples.

export const DEMO_PROPERTY = '412345678';
const P = `properties/${DEMO_PROPERTY}`;
const ACCOUNT = 'accounts/200100';
const STREAM = `${P}/dataStreams/7012345678`;

const ACCOUNT_SUMMARIES = {
  accountSummaries: [
    {
      account: ACCOUNT,
      displayName: 'Demo Store',
      propertySummaries: [
        { property: P, displayName: 'Demo Store – GA4', propertyType: 'PROPERTY_TYPE_ORDINARY' },
        { property: 'properties/412345679', displayName: 'Demo Store – Staging', propertyType: 'PROPERTY_TYPE_ORDINARY' },
      ],
    },
    {
      account: 'accounts/200200',
      displayName: 'Example Agency',
      propertySummaries: [
        { property: 'properties/398765432', displayName: 'Example Blog – GA4', propertyType: 'PROPERTY_TYPE_ORDINARY' },
        { property: 'properties/387654321', displayName: 'Example Docs – GA4', propertyType: 'PROPERTY_TYPE_ORDINARY' },
      ],
    },
  ],
};

const CUSTOM_DIMENSIONS = [
  { parameterName: 'product_category', displayName: 'Product category', scope: 'EVENT' },
  { parameterName: 'customer_tier', displayName: 'Customer tier', scope: 'USER' },
  { parameterName: 'coupon_code', displayName: 'Coupon code', scope: 'EVENT' },
];

const ADMIN = {
  'v1beta/accountSummaries': ACCOUNT_SUMMARIES,
  [`v1beta/${P}`]: {
    name: P,
    displayName: 'Demo Store – GA4',
    account: ACCOUNT,
    industryCategory: 'SHOPPING',
    timeZone: 'Europe/London',
    currencyCode: 'GBP',
    serviceLevel: 'GOOGLE_ANALYTICS_STANDARD',
    propertyType: 'PROPERTY_TYPE_ORDINARY',
  },
  [`v1beta/${P}/dataRetentionSettings`]: { eventDataRetention: 'TWO_MONTHS', userDataRetention: 'FOURTEEN_MONTHS', resetUserDataOnNewActivity: true },
  [`v1beta/${P}/dataStreams`]: {
    dataStreams: [{ name: STREAM, type: 'WEB_DATA_STREAM', displayName: 'Demo Store web', webStreamData: { measurementId: 'G-DEMO12345', defaultUri: 'https://www.example.com' } }],
  },
  [`v1beta/${P}/keyEvents`]: {
    keyEvents: [
      { name: `${P}/keyEvents/1`, eventName: 'purchase' },
      { name: `${P}/keyEvents/2`, eventName: 'generate_lead', custom: true, deletable: true },
      { name: `${P}/keyEvents/3`, eventName: 'newsletter_signup', custom: true, deletable: true },
    ],
  },
  [`v1beta/${P}/customDimensions`]: { customDimensions: CUSTOM_DIMENSIONS },
  [`v1beta/${P}/customMetrics`]: {},
  [`v1beta/${P}/googleAdsLinks`]: { googleAdsLinks: [{ name: `${P}/googleAdsLinks/1`, customerId: '1234567890' }] },
  [`v1alpha/${P}/googleSignalsSettings`]: { state: 'GOOGLE_SIGNALS_ENABLED' },
  [`v1alpha/${P}/reportingIdentitySettings`]: { reportingIdentity: 'BLENDED' },
  [`v1alpha/${P}/attributionSettings`]: {
    acquisitionConversionEventLookbackWindow: 'ACQUISITION_CONVERSION_EVENT_LOOKBACK_WINDOW_30_DAYS',
    otherConversionEventLookbackWindow: 'OTHER_CONVERSION_EVENT_LOOKBACK_WINDOW_90_DAYS',
    reportingAttributionModel: 'PAID_AND_ORGANIC_CHANNELS_DATA_DRIVEN',
    adsWebConversionDataExportScope: 'PAID_AND_ORGANIC_CHANNELS',
  },
  [`v1alpha/${P}/userProvidedDataSettings`]: { name: `${P}/userProvidedDataSettings` },
  [`v1alpha/${P}/bigQueryLinks`]: {},
  [`v1beta/${ACCOUNT}/dataSharingSettings`]: {
    name: `${ACCOUNT}/dataSharingSettings`,
    sharingWithGoogleSupportEnabled: true,
    sharingWithGoogleAssignedSalesEnabled: false,
    sharingWithGoogleProductsEnabled: true,
    sharingWithOthersEnabled: true,
  },
  [`v1alpha/${STREAM}/enhancedMeasurementSettings`]: {
    streamEnabled: true, scrollsEnabled: true, outboundClicksEnabled: true, siteSearchEnabled: true, formInteractionsEnabled: false,
    videoEngagementEnabled: true, fileDownloadsEnabled: true, pageChangesEnabled: true, searchQueryParameter: 'q,s,search,query,keyword',
  },
  [`v1alpha/${STREAM}/dataRedactionSettings`]: { emailRedactionEnabled: true, queryParameterRedactionEnabled: false },
  // The fetch layer drops secretValue before anything else sees it; this one is fake anyway.
  [`v1beta/${STREAM}/measurementProtocolSecrets`]: {
    measurementProtocolSecrets: [{ name: `${STREAM}/measurementProtocolSecrets/1`, displayName: 'crm-sync', secretValue: 'demo-not-a-real-secret' }],
  },
  [`v1alpha/${STREAM}/eventCreateRules`]: {},
  [`v1alpha/${STREAM}/eventEditRules`]: {},
};

const report = (rows, nDims = 1) => ({
  rows: rows.map((r) => ({
    dimensionValues: r.slice(0, nDims).map((value) => ({ value: String(value) })),
    metricValues: r.slice(nDims).map((value) => ({ value: String(value) })),
  })),
  rowCount: rows.length,
});

// Last 28 days, web sessions: 17,900.
const REPORTS = {
  'platform,sessionDefaultChannelGroup': report([
    ['web', 'Organic Search', 7940], ['web', 'Direct', 4310], ['web', 'Paid Search', 1820], ['web', 'Referral', 1460],
    ['web', 'Unassigned', 1140], ['web', 'Email', 690], ['web', 'Organic Social', 540],
  ], 2),
  sessionSource: report([
    ['google', 9120], ['(direct)', 4310], ['newsletter', 690], ['bing', 640], ['l.facebook.com', 380], ['partner-blog.example.org', 1846],
    ['www.example.com', 236], ['checkout.example.com', 118], ['paypal.com', 164], ['checkout.stripe.com', 52], ['duckduckgo.com', 344],
  ]),
  hostName: report([['www.example.com', 17602], ['staging.example.com', 198], ['www-example-com.translate.goog', 64], ['localhost', 36]]),
  landingPage: report([['(not set)', 310]]),
  eventName: report([
    ['page_view', 96400], ['user_engagement', 61200], ['scroll', 40100], ['view_item', 22400], ['session_start', 17900],
    ['first_visit', 9800], ['click', 5300], ['add_to_cart', 3900], ['view_search_results', 2180], ['begin_checkout', 1210],
    ['add_payment_info', 640], ['purchase', 286], ['file_download', 120], ['generate_lead', 74],
  ]),
  // Real values go in; src/lib/api.js redacts them before they are stored or shown.
  pageLocation: report([
    ['https://www.example.com/newsletter/confirm?email=jane.doe%40example.org&src=footer', 31],
    ['https://www.example.com/account/reset?token=a1b2c3&email=sam%40example.net', 9],
    ['https://www.example.com/checkout/thanks?first_name=Sam&order=1042', 4],
  ]),
  '': report([[286, 21540.5]], 0), // purchases: ecommercePurchases, purchaseRevenue
  transactionId: report([]),
};
const DISTINCT = { 'customEvent:product_category': 38, 'customUser:customer_tier': 3, 'customEvent:coupon_code': 64 };

function dataReport(req) {
  const dims = (req.dimensions || []).map((d) => d.name).join(',');
  if (dims in DISTINCT) return { ...report([['x', 1]]), rowCount: DISTINCT[dims] };
  return REPORTS[dims] || report([]);
}

function answer(url, body) {
  const path = url.replace(/\?.*$/, '');
  if (path.startsWith('https://analyticsadmin.googleapis.com/')) {
    const json = ADMIN[path.slice('https://analyticsadmin.googleapis.com/'.length)];
    return json ? { status: 200, json } : null;
  }
  if (path.endsWith(`${P}/metadata`)) {
    return { status: 200, json: { dimensions: CUSTOM_DIMENSIONS.map((d) => ({ apiName: `${d.scope === 'USER' ? 'customUser' : 'customEvent'}:${d.parameterName}` })) } };
  }
  if (path.endsWith(`${P}:batchRunReports`)) return { status: 200, json: { reports: body.requests.map(dataReport) } };
  return null;
}

/** A fetch() for the two Google APIs. delay: ms per call, so the progress bar moves like the real thing. */
export function demoFetch({ delay = 0 } = {}) {
  return async (url, opts = {}) => {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    const r = answer(String(url), opts.body ? JSON.parse(opts.body) : undefined)
      || { status: 404, json: { error: { code: 404, message: 'Requested entity was not found.' } } };
    return { ok: r.status < 300, status: r.status, headers: { get: () => null }, text: async () => JSON.stringify(r.json) };
  };
}

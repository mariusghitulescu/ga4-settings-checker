// Quotas from Google's help pages ("Configuration limits"), not from the API.
// warnAt is about 80% of the limit.
export const CUSTOM_DIMENSION_LIMITS = {
  GOOGLE_ANALYTICS_STANDARD: { EVENT: 50, USER: 25, ITEM: 10 },
  GOOGLE_ANALYTICS_360: { EVENT: 125, USER: 100, ITEM: 25 },
};
export const CUSTOM_DIMENSION_WARN_AT = {
  GOOGLE_ANALYTICS_STANDARD: { EVENT: 40, USER: 20, ITEM: 8 },
  GOOGLE_ANALYTICS_360: { EVENT: 100, USER: 80, ITEM: 20 },
};
export const CUSTOM_METRIC_LIMITS = { GOOGLE_ANALYTICS_STANDARD: 50, GOOGLE_ANALYTICS_360: 125 };
export const CUSTOM_METRIC_WARN_AT = { GOOGLE_ANALYTICS_STANDARD: 40, GOOGLE_ANALYTICS_360: 100 };

// Distinct event names per web stream. Past the limit new names are dropped.
export const EVENT_NAME_LIMIT = 500;
export const EVENT_NAME_WARN_AT = 450;

// E5: parameter names whose values are usually unique per hit.
export const HIGH_CARDINALITY_EXACT = ['id', 'session_id', 'timestamp', 'url', 'link_url', 'page_location', 'gclid', 'page_referrer', 'client_id', 'transaction_id'];
export const HIGH_CARDINALITY_SUFFIXES = ['_id', '_url', '_timestamp', '_time'];
// E5 with data: distinct values in 28 days at or above this count as high-cardinality.
// Google's definition is over 500 values in a single day; 28 days of 500 is a softer, cheaper proxy.
export const HIGH_CARDINALITY_VALUES = 500;

// Section D is skipped below this many sessions in 28 days.
export const MIN_SESSIONS = 100;

# GA4 Settings Checker: the checklist

What the extension checks on one GA4 property, using only `analytics.readonly`. This file is the
spec: every check has an ID, the API call that feeds it, the rule, a severity and the reason.
The check IDs are stable: the "how to fix" links on marius.digital use them as anchors.

Severities: **error** (data is wrong or a policy is broken), **warn** (data is being lost or
skewed), **info** (worth knowing, not necessarily wrong), **manual** (the API can't read it, so
the extension tells the user where to look).

API ground truth (probed 2026-12-18 with a service-account token on three real properties, plus
the Admin API reference):

- Booleans that are `false` are **omitted** from responses (e.g. an empty
  `dataRedactionSettings` means every redaction is off). Treat a missing field as `false`.
  Also true of `enhancedMeasurementSettings`: unturnedlord.com returns only `streamEnabled: true`,
  and its Data API shows no `scroll`, `click` or `file_download` events, so every feature is off.
- Many settings live **only in v1alpha** (Signals, attribution, enhanced measurement, redaction,
  reporting identity, user-provided data, BigQuery links). v1alpha can change without notice, so
  a failed v1alpha call must grey out that check ("couldn't check"), never break the run.
- The API returns transient 503s (seen on `dataRetentionSettings`). Retry with backoff.
- `accessBindings` needs `analytics.manage.users.readonly`. Out of scope: we ask for one scope.
- `measurementProtocolSecrets.list` needs Editor on the property: a Viewer gets 403 "The caller
  does not have permission" (seen on The Garden Perch), so S8 says "couldn't check".
- The stream-level v1alpha settings (`enhancedMeasurementSettings`, `dataRedactionSettings`,
  `eventEditRules`) return 404 on app streams; they're fetched for web streams only.
- `bigQueryLinks.list` returns its items under `bigqueryLinks` (lower-case q).
- Field names and enum values below are checked against the v1alpha and v1beta discovery documents.
- Both APIs answer CORS preflights for `chrome-extension://` origins, so the extension needs no host
  permission for them.
- Measurement Protocol secrets come back with `secretValue`. **Never display, log or store it.**
- Not in the API at all: data filters, internal traffic rules, unwanted referrals, cross-domain
  domains, session timeout, the Search Console link. These become **manual** checks, and some
  are inferred from data instead (D1, D2, D5).

Admin API base: `https://analyticsadmin.googleapis.com/{v1beta|v1alpha}/`.
Data API: `https://analyticsdata.googleapis.com/v1beta/properties/{id}:batchRunReports` (at most 5
requests per call; `returnPropertyQuota` goes inside each request, not at the top level).

## P: property settings

| ID | Source | Rule | Sev | Why |
|---|---|---|---|---|
| P1 | v1beta `properties/{id}/dataRetentionSettings` | `eventDataRetention` = `TWO_MONTHS` | warn | Explorations can't look back further than 2 months. The default on new properties, and rarely changed. Fix: 14 months (standard) or higher (360). Raising it also covers data not yet deleted (support.google.com/analytics/answer/7667196). |
| P2 | same | `userDataRetention` = `TWO_MONTHS` | warn | Same limit for user-level data. |
| P3 | v1beta `properties/{id}` | `industryCategory` missing/`INDUSTRY_CATEGORY_UNSPECIFIED` | info | Benchmarking needs it. |
| P4 | same | always | info | Show `timeZone` and `currencyCode` for the user to confirm. Flag `USD` when the time zone is outside the Americas as "check this is intended". Both affect every report and can't be fixed retroactively. |
| P5 | same | `propertyType` ≠ `PROPERTY_TYPE_ORDINARY` | info | Subproperty or roll-up: some checks below don't apply; say so. |
| P6 | v1alpha `properties/{id}/googleSignalsSettings` | `state` = `GOOGLE_SIGNALS_ENABLED` | info | With Signals on and reporting identity Blended, small properties hit data thresholding (rows hidden). Suggest checking with Device-based identity. |
| P7 | v1alpha `properties/{id}/reportingIdentitySettings` | always | info | Show Blended / Observed / Device-based. Used by P6. |
| P8 | v1alpha `properties/{id}/attributionSettings` | `adsWebConversionDataExportScope` = `NOT_SELECTED_YET` **and** a Google Ads link exists (L2) | warn | Key events aren't shared with Google Ads the way the user expects until this is chosen. |
| P9 | same | lookback windows below the defaults (acquisition 30 days, other 90 days) | info | Shortened windows drop credit silently. Show the model too. |
| P10 | v1alpha `properties/{id}/userProvidedDataSettings` | `userProvidedDataCollectionEnabled` true | info | Fine, but the site's privacy policy must disclose it. Missing method → "couldn't check". |
| P11 | v1beta `accounts/{acct}/dataSharingSettings` | always | info | List what's shared with Google: `sharingWithGoogleProductsEnabled`, `sharingWithOthersEnabled`, `sharingWithGoogleSupportEnabled`, `sharingWithGoogleAssignedSalesEnabled` (names from the discovery doc), plus any other boolean that comes back true. Every account read so far returned none of them, i.e. all off; not yet compared with the UI. |

## S: data streams

| ID | Source | Rule | Sev | Why |
|---|---|---|---|---|
| S1 | v1beta `properties/{id}/dataStreams` | no `WEB_DATA_STREAM` | info | App-only property; web checks skipped. |
| S2 | same | two or more web streams whose `defaultUri` share a registrable domain | warn | One site should use one web stream. Split streams split users and sessions. |
| S3 | v1alpha `.../dataStreams/{s}/enhancedMeasurementSettings` | `streamEnabled` false, **or** `streamEnabled` true with every feature off | warn | No automatic scrolls, outbound clicks, site search, downloads, video. |
| S4 | same | `pageChangesEnabled` false (only when S3 doesn't fire) | info | Single-page apps then miss page views on route changes. |
| S5 | same + Data API `eventName` | `siteSearchEnabled` true and no `view_search_results` in 28 days | info | Show `searchQueryParameter`: either the site has no search or it uses a parameter not in the list. With searches recorded it passes. |
| S6 | v1alpha `.../dataRedactionSettings` | `emailRedactionEnabled` false (missing) | warn | Email addresses in URLs are personal data, which Google's terms ban. Redaction is a free safety net. |
| S7 | same | `queryParameterRedactionEnabled` false (or on but missing a parameter D5 found) | info / warn | Warn when D5 finds PII parameters the redaction doesn't cover. Passes when D5 ran and found none; info only when D5 couldn't run. |
| S8 | v1beta `.../measurementProtocolSecrets` | any exist | info | List names and count only. Old, unused secrets let anyone who has one send fake events. |
| S9 | v1alpha `.../eventCreateRules`, `.../eventEditRules` | any exist | info | List them. They change events after collection, which surprises whoever debugs the tag. |

## E: events and definitions

| ID | Source | Rule | Sev | Why |
|---|---|---|---|---|
| E1 | v1beta `properties/{id}/keyEvents` + Data API `eventName`/`eventCount`, 28 days | a key event with 0 events | warn | Dead key event: renamed event or broken tag. Key events without `custom: true` are GA4's defaults (`purchase`, and on app properties `first_open`, `in_app_purchase`, `app_store_subscription_*`): info. Under 100 sessions: info. |
| E2 | v1beta `keyEvents` | only the default `purchase`, nothing custom | info | No conversions defined. |
| E3 | v1beta `customDimensions` + Data API `customEvent:{param}` (`customUser:`, `customItem:`) | a dimension with no rows other than `(not set)` in 28 days | warn | Wasted slot, or the parameter name doesn't match what the tag sends. Batched 5 per call, grouped by scope, at most 4 calls (20 dimensions). Only dimensions listed in the property's Data API `metadata` are probed; the rest are "not in reports yet". Item scope uses item metrics (`itemsViewed`, `itemsAddedToCart`, `itemsPurchased`) and is untested on a real property. Under 100 sessions: info. |
| E4 | v1beta `customDimensions` | event-scoped ≥ 40 of 50, user-scoped ≥ 20 of 25, item ≥ 8 of 10 (360: 125/100/25) | warn | Near the quota. Limits are from Google's help pages, not the API. |
| E5 | same + E3's probe | 500+ distinct values in 28 days (the probe's `rowCount`); for dimensions E3 didn't probe, a parameter name that looks unique per hit (`*_id`, `*_url`, `id`, `session_id`, `timestamp`, `url`, `link_url`, `page_location`, `gclid`, …) | info | High-cardinality dimensions push rows into `(other)` in standard reports. The name alone flagged `form_id`, `step_id` and `funnel_id`, which have a handful of values, so measured data wins. |
| E6 | v1beta `customMetrics` | ≥ 40 of 50 | warn | Near the quota. |
| E7 | Data API `eventName`, 28 days | two names equal ignoring case and separators (`Sign_Up`, `sign_up`, `signup`) | warn | One action counted under several names. |
| E8 | same | names not in `snake_case`, or with spaces | info | GA4's own naming. Mixed styles cause E7. |
| E9 | same | ≥ 450 distinct event names | warn if the property has an app stream, else info | App streams: 500 distinct names per app user, then new names are dropped. Web streams have no cap (support.google.com/analytics/answer/9267744), but hundreds of names means a tag builds names from data. |

## L: links

| ID | Source | Rule | Sev | Why |
|---|---|---|---|---|
| L1 | v1alpha `properties/{id}/bigQueryLinks` | none | info | The daily export is free and is the only way to keep raw, unthresholded, unsampled data. |
| L2 | v1beta `properties/{id}/googleAdsLinks` | any exist | info | List linked customer IDs. Feeds P8. No link passes. |
| L3 | (not in API) | always | manual | Search Console link: check under Admin → Product links. |

## D: data symptoms (Data API, last 28 days)

Skip the whole section with a note when the property has fewer than 100 **web** sessions in 28 days.
Percentages are shares of web sessions: every report here is filtered to `platform = web`. Without
that filter an app property scored 100% landing page `(not set)` (D3) and 100% Direct (D7).

| ID | Report | Rule | Sev | Why |
|---|---|---|---|---|
| D1 | `sessionSource` | the site's own domain (any stream's `defaultUri` host, its subdomains, `www.`) as a source, ≥ 1% | warn | Self-referrals: cross-domain or a subdomain isn't configured, and sessions restart mid-visit. Fix: configure your domains / unwanted referrals (manual, M3/M4). |
| D2 | `sessionSource` | a payment or login host (paypal.com, stripe.com, checkout.stripe.com, klarna.com, mollie.com, adyen.com, accounts.google.com, appleid.apple.com, …; keep the list in one file) at any share | warn | The return from checkout starts a new session and steals the sale's credit. Fix: unwanted referrals. |
| D3 | `landingPage`, filtered to `(not set)` | `(not set)` ≥ 5% | warn | Sessions without a page view: consent-mode pings, Measurement Protocol, or a tag that fires events before `page_view`. |
| D4 | `sessionDefaultChannelGroup` | `Unassigned` ≥ 5% | warn | Broken or non-standard UTMs. |
| D5 | `pageLocation`, filtered server-side by a regex for `@`, `%40` or a PII parameter name (up to 1,000 rows), values redacted in the fetch layer before they're stored | an email address (also `%40`-encoded) or a query parameter named `email`, `e-mail`, `phone`, `tel`, `mobile`, `firstname`, `lastname`, `address`, `token`, `password` | error | Personal data in GA4 breaks Google's terms and can get the property deleted. Show the parameter name and count, **never the value**. |
| D6 | `hostName` | hosts that aren't a stream's domain or its subdomains: `localhost`, IPs, `*.staging.*`, `*.translate.goog`, preview and dev hosts, unknown domains | warn | Dev and staging traffic, or someone else's site carrying your tag. The API can't read data filters, so this is how we catch missing ones. When one unknown host has ≥ 50% of sessions, say the stream's default URL is probably stale (quiz.joynap.app: stream URL `quiz.pebby.app`, 95% of sessions on `quiz.joynap.app`). |
| D7 | `sessionDefaultChannelGroup` | `Direct` ≥ 70% with ≥ 500 sessions | info | Usually lost referrers, consent or bot traffic, rarely real. |
| D8 | `ecommercePurchases` total, and `transactionId` filtered to `(not set)`/empty × `ecommercePurchases` | `(not set)` transaction ID on any purchase | warn | Purchases can't be deduplicated, so a refreshed thank-you page counts twice. |
| D9 | `purchaseRevenue` vs purchase count | purchases > 0 and revenue = 0 | warn | `value` or `currency` is missing from the purchase event. |

## M: manual (not in the API)

Shown as a short list at the end, each with one line on what to look for. Link to the property's
admin home; deep admin URLs are unverified.

| ID | What to check |
|---|---|
| M1 | Data filters: the internal-traffic filter is **Active**, not left in Testing. |
| M2 | Internal traffic rules: your office or home IP is defined. |
| M3 | Unwanted referrals: payment and login providers are listed (see D2). |
| M4 | Configure your domains: every domain of the site is listed (see D1). |
| M5 | Session timeout: the default 30 minutes suits the site. |
| M6 | Consent mode: tags wait for consent where the law needs it (the extension can't see the site's tags). |

## Out of scope for v1

User and permission audits (need a second scope), audiences, channel-group edits, change
history, server-side tagging, anything that writes to the property.

## Changes after building and running on 13 real properties (2026-12-18)

- Verified: booleans are omitted in `enhancedMeasurementSettings` too. S3 also fires when the
  stream is on but every feature is off (unturnedlord.com).
- `bigQueryLinks` items are under `bigqueryLinks`. MP secrets need Editor. Stream-level v1alpha
  calls 404 on app streams. Data-sharing field names taken from the discovery document.
- Section D: every report filtered to `platform = web`, gated on web sessions (app property false
  positives on D3 and D7). D3 uses `landingPage`. D5 filters server-side, so it sees the long tail,
  not just the top 1,000 URLs.
- E1 treats every key event without `custom: true` as a default; E1 and E3 drop to info under 100
  sessions (two sites with 1 session each warned about dead key events and empty dimensions).
- E5 measures cardinality from E3's probe before falling back on the name.
- S5 and S7 use data so they stop firing on every property: S5 checks for `view_search_results`,
  S7 passes when D5 found nothing.
- L2 passes when there is no Ads link (was "always info").
- D6 names a likely stale stream default URL.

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
- Many settings live **only in v1alpha** (Signals, attribution, enhanced measurement, redaction,
  reporting identity, user-provided data, BigQuery links). v1alpha can change without notice, so
  a failed v1alpha call must grey out that check ("couldn't check"), never break the run.
- The API returns transient 503s (seen on `dataRetentionSettings`). Retry with backoff.
- `accessBindings` needs `analytics.manage.users.readonly`. Out of scope: we ask for one scope.
- Measurement Protocol secrets come back with `secretValue`. **Never display, log or store it.**
- Not in the API at all: data filters, internal traffic rules, unwanted referrals, cross-domain
  domains, session timeout, the Search Console link. These become **manual** checks, and some
  are inferred from data instead (D1, D2, D5).

Admin API base: `https://analyticsadmin.googleapis.com/{v1beta|v1alpha}/`.
Data API: `https://analyticsdata.googleapis.com/v1beta/properties/{id}:runReport`.

## P: property settings

| ID | Source | Rule | Sev | Why |
|---|---|---|---|---|
| P1 | v1beta `properties/{id}/dataRetentionSettings` | `eventDataRetention` = `TWO_MONTHS` | warn | Explorations can't look back further than 2 months. The default on new properties, and rarely changed. Fix: 14 months (standard) or higher (360). |
| P2 | same | `userDataRetention` = `TWO_MONTHS` | warn | Same limit for user-level data. |
| P3 | v1beta `properties/{id}` | `industryCategory` missing/`INDUSTRY_CATEGORY_UNSPECIFIED` | info | Benchmarking needs it. |
| P4 | same | always | info | Show `timeZone` and `currencyCode` for the user to confirm. Flag `USD` when the time zone is outside the Americas as "check this is intended". Both affect every report and can't be fixed retroactively. |
| P5 | same | `propertyType` ≠ `PROPERTY_TYPE_ORDINARY` | info | Subproperty or roll-up: some checks below don't apply; say so. |
| P6 | v1alpha `properties/{id}/googleSignalsSettings` | `state` = `GOOGLE_SIGNALS_ENABLED` | info | With Signals on and reporting identity Blended, small properties hit data thresholding (rows hidden). Suggest checking with Device-based identity. |
| P7 | v1alpha `properties/{id}/reportingIdentitySettings` | always | info | Show Blended / Observed / Device-based. Used by P6. |
| P8 | v1alpha `properties/{id}/attributionSettings` | `adsWebConversionDataExportScope` = `NOT_SELECTED_YET` **and** a Google Ads link exists (L2) | warn | Key events aren't shared with Google Ads the way the user expects until this is chosen. |
| P9 | same | lookback windows below the defaults (acquisition 30 days, other 90 days) | info | Shortened windows drop credit silently. Show the model too. |
| P10 | v1alpha `properties/{id}/userProvidedDataSettings` | `userProvidedDataCollectionEnabled` true | info | Fine, but the site's privacy policy must disclose it. Missing method → "couldn't check". |
| P11 | v1beta `accounts/{acct}/dataSharingSettings` | always | info | List what's shared with Google. Field names are unverified; show whatever booleans come back. |

## S: data streams

| ID | Source | Rule | Sev | Why |
|---|---|---|---|---|
| S1 | v1beta `properties/{id}/dataStreams` | no `WEB_DATA_STREAM` | info | App-only property; web checks skipped. |
| S2 | same | two or more web streams whose `defaultUri` share a registrable domain | warn | One site should use one web stream. Split streams split users and sessions. |
| S3 | v1alpha `.../dataStreams/{s}/enhancedMeasurementSettings` | `streamEnabled` false | warn | No automatic scrolls, outbound clicks, site search, downloads, video. |
| S4 | same | `pageChangesEnabled` false | info | Single-page apps then miss page views on route changes. |
| S5 | same | `siteSearchEnabled` true | info | Show `searchQueryParameter`. The default list misses custom parameters. |
| S6 | v1alpha `.../dataRedactionSettings` | `emailRedactionEnabled` false (missing) | warn | Email addresses in URLs are personal data, which Google's terms ban. Redaction is a free safety net. |
| S7 | same | `queryParameterRedactionEnabled` false | info | Suggest redacting known PII parameters. Escalates when D5 finds some. |
| S8 | v1beta `.../measurementProtocolSecrets` | any exist | info | List names and count only. Old, unused secrets let anyone who has one send fake events. |
| S9 | v1alpha `.../eventCreateRules`, `.../eventEditRules` | any exist | info | List them. They change events after collection, which surprises whoever debugs the tag. |

## E: events and definitions

| ID | Source | Rule | Sev | Why |
|---|---|---|---|---|
| E1 | v1beta `properties/{id}/keyEvents` + Data API `eventName`/`eventCount`, 28 days | a key event with 0 events | warn | Dead key event: renamed event or broken tag. Exception: the auto-created `purchase` on a non-shop site is info. |
| E2 | v1beta `keyEvents` | only the default `purchase`, nothing custom | info | No conversions defined. |
| E3 | v1beta `customDimensions` + Data API `customEvent:{param}` (or `customUser:`) | a dimension with no rows other than `(not set)` in 28 days | warn | Wasted slot, or the parameter name doesn't match what the tag sends. Batch these (`batchRunReports`, 5 per call) and cap the number of calls. |
| E4 | v1beta `customDimensions` | event-scoped ≥ 40 of 50, user-scoped ≥ 20 of 25, item ≥ 8 of 10 (360: 125/100/25) | warn | Near the quota. Limits are from Google's help pages, not the API. |
| E5 | same | a parameter name that looks unique per hit (`*_id`, `id`, `session_id`, `timestamp`, `url`, `link_url`, `page_location`, `gclid`) | info | High-cardinality dimensions push rows into `(other)` in standard reports. |
| E6 | v1beta `customMetrics` | ≥ 40 of 50 | warn | Near the quota. |
| E7 | Data API `eventName`, 28 days | two names equal ignoring case and separators (`Sign_Up`, `sign_up`, `signup`) | warn | One action counted under several names. |
| E8 | same | names not in `snake_case`, or with spaces | info | GA4's own naming. Mixed styles cause E7. |
| E9 | same | ≥ 450 distinct event names | warn | The limit is 500 per stream. Past it, new events are dropped. |

## L: links

| ID | Source | Rule | Sev | Why |
|---|---|---|---|---|
| L1 | v1alpha `properties/{id}/bigQueryLinks` | none | info | The daily export is free and is the only way to keep raw, unthresholded, unsampled data. |
| L2 | v1beta `properties/{id}/googleAdsLinks` | always | info | List linked customer IDs. Feeds P8. |
| L3 | (not in API) | always | manual | Search Console link: check under Admin → Product links. |

## D: data symptoms (Data API, last 28 days)

Skip the whole section with a note when the property has fewer than 100 sessions in 28 days.
Percentages are shares of sessions.

| ID | Report | Rule | Sev | Why |
|---|---|---|---|---|
| D1 | `sessionSource` | the site's own domain (any stream's `defaultUri` host, its subdomains, `www.`) as a source, ≥ 1% | warn | Self-referrals: cross-domain or a subdomain isn't configured, and sessions restart mid-visit. Fix: configure your domains / unwanted referrals (manual, M3/M4). |
| D2 | `sessionSource` | a payment or login host (paypal.com, stripe.com, checkout.stripe.com, klarna.com, mollie.com, adyen.com, accounts.google.com, appleid.apple.com, …; keep the list in one file) at any share | warn | The return from checkout starts a new session and steals the sale's credit. Fix: unwanted referrals. |
| D3 | `landingPagePlusQueryString` (or `landingPage`) | `(not set)` ≥ 5% | warn | Sessions without a page view: consent-mode pings, Measurement Protocol, or a tag that fires events before `page_view`. |
| D4 | `sessionDefaultChannelGroup` | `Unassigned` ≥ 5% | warn | Broken or non-standard UTMs. |
| D5 | `pageLocation` (top 1,000 rows) | an email address (also `%40`-encoded) or a query parameter named `email`, `e-mail`, `phone`, `tel`, `mobile`, `firstname`, `lastname`, `address`, `token`, `password` | error | Personal data in GA4 breaks Google's terms and can get the property deleted. Show the parameter name and count, **never the value**. |
| D6 | `hostName` | hosts that aren't a stream's domain or its subdomains: `localhost`, IPs, `*.staging.*`, `*.translate.goog`, preview and dev hosts, unknown domains | warn | Dev and staging traffic, or someone else's site carrying your tag. The API can't read data filters, so this is how we catch missing ones. |
| D7 | `sessionDefaultChannelGroup` | `Direct` ≥ 70% with ≥ 500 sessions | info | Usually lost referrers, consent or bot traffic, rarely real. |
| D8 | `transactionId` × `ecommercePurchases`, only if `purchase` fired | `(not set)` transaction ID on any purchase | warn | Purchases can't be deduplicated, so a refreshed thank-you page counts twice. |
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

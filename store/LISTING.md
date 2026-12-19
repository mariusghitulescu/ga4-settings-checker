# Store listing copy

Paste-ready text for the Chrome Web Store. The upload is `build/ga4-settings-checker-<version>.zip` (`npm run build`).
Graphics are in `store/assets/`: five screenshots (1280x800), the small promo tile (440x280) and the marquee
(1400x560). Re-render with `store/harness/make-assets.sh`.

## Name

**Proposed store name: "Settings Checker for GA4"** (the manifest `name` while in development: "GA4 Settings Checker").

Why: the Chrome Web Store's impersonation and trademark rules are wary of names that read like a Google product. "GA4
Settings Checker" starts with Google's product name, as if it were Google's own checker. "Settings Checker for GA4"
uses the name only to say what the tool works with, the form Google's own branding guidelines accept for third-party
tools ("for Google Analytics"). Keep "Google" out of the name, and don't use Google's logo or the GA4 orange in the
icon or screenshots. Before upload, set `name` in `manifest.base.json` to the chosen name and `short_name` to
"GA4 Checker" or similar.

## Store listing tab

**Summary** comes from the manifest `description` (117 of 132 chars).

**Description:**

```
Audit a Google Analytics 4 property in one click, and see what to fix first.

Open the side panel on any GA4 page and it checks that property. Anywhere else, pick one from your list of properties. In a few seconds you get a report grouped by severity, with one line on what was found and why it matters, and a "How to fix" link for each finding.

What it checks
- Property settings: data retention, time zone and currency, industry category, Google signals and thresholding, reporting identity, attribution model and lookback windows, user-provided data, account data sharing.
- Data streams: enhanced measurement (including "on, but every event switched off"), page views on history changes, site search, email and query parameter redaction, Measurement Protocol secrets, create and modify event rules.
- Events and definitions: key events that never fire, custom dimensions with no data, high-cardinality dimensions, custom dimension and metric quotas, duplicate and inconsistent event names, and runaway event-name counts.
- Links: BigQuery export and Google Ads links.
- Last 28 days of data: self-referrals, payment and login sites stealing conversions, sessions without a landing page, Unassigned traffic, personal data in page URLs, staging and stray hostnames, Direct traffic share, purchases without a transaction ID or revenue.
- What the API can't see (data filters, internal traffic, unwanted referrals, cross-domain, session timeout, Search Console, consent mode) is listed for checking by hand.

Made for consultants and in-house analysts
- "Copy as Markdown" copies the whole report, ready to paste into a client doc or a ticket.
- Checks that couldn't run say so and why. A partial result is never passed off as a clean one.

Read-only and private
- One permission scope: read-only access to Google Analytics. It never changes a setting.
- No backend, no analytics, no remote code. The only requests go from your browser to Google's Analytics Admin API and Analytics Data API.
- Results stay in the side panel. It stores only the last property you checked.
- Measurement Protocol secret values and personal data found in URLs are never shown or stored.

Each check is explained on marius.digital, with the fix.

Not affiliated with or endorsed by Google. Google Analytics is a trademark of Google LLC.
```

**Category:** Developer Tools (alternative: Workflow & Planning). **Language:** English.
**Homepage URL:** https://www.marius.digital/tools/ga4-settings-checker/
**Support URL:** https://www.marius.digital/tools/ga4-settings-checker/#support
**Privacy policy URL** (Privacy tab): https://www.marius.digital/tools/ga4-settings-checker/privacy/

## Privacy tab

**Single purpose:**

```
Check one Google Analytics 4 property's configuration, read-only, and show what to fix, with a link to an explanation of each finding.
```

**Permission justifications:**

`identity`:
```
Signs the user in with Google (chrome.identity.getAuthToken) to get a read-only token for the Google Analytics Admin API and Data API, the only way to read the property's settings. The single scope is analytics.readonly.
```

`sidePanel`:
```
The report is shown in Chrome's side panel, so the user can keep the Google Analytics tab open next to it while fixing what it finds.
```

`storage`:
```
Remembers the ID of the last property the user checked, so the picker preselects it next time. Nothing else is stored; reports are not saved.
```

Host permission `https://analytics.google.com/*`:
```
Lets the side panel read the address of the active analytics.google.com tab, which contains the GA4 property ID (for example #/p123456789/), so it can offer to check the property the user is looking at. The extension injects no scripts and reads no page content. It does not request the tabs permission, so it cannot see the address of any other site.
```

**Remote code:** No, I am not using remote code.

**Data usage:** tick **Authentication information** only. The extension handles the user's Google sign-in token
(through `chrome.identity`) and sends it only to Google's Analytics APIs. It never reaches the developer and is never
stored by the extension. Ticking it is the conservative reading, which avoids a rejection for under-declaring. Leave
everything else unticked: report data stays in the side panel and is never sent anywhere. Tick all three certifications.

## Distribution tab

Free, Public, all regions.

## Test instructions

```
Needs a Google account with at least Viewer access to a GA4 property. If the test account has none, add Google's public demo account (Google Merchandise Store), which gives Viewer access to a real GA4 property: https://support.google.com/analytics/answer/6367342

1. Click the toolbar button to open the side panel, then click "Sign in with Google" and allow read-only Google Analytics access.
2. Either open a property on analytics.google.com and choose "Check this property", or pick a property from the list.
3. The report appears in a few seconds. Each finding has a "How to fix" link to marius.digital. "Copy as Markdown" copies the report.

The extension is read-only: it never changes a Google Analytics setting.
```

# GA4 Settings Checker

A Chrome extension that audits one Google Analytics 4 property's configuration, read-only, and links each finding to a
"how to fix" note on [marius.digital](https://marius.digital/tools/ga4-settings-checker/).

**Install:** Chrome Web Store (not published yet).

- **On analytics.google.com:** open the side panel from the toolbar button. It reads the property ID from the tab's URL
  and offers to check that property.
- **Anywhere else:** pick a property from the list of every GA4 property your Google account can see.

About 40 checks in five groups: property settings (retention, time zone, signals, attribution), data streams (enhanced
measurement, redaction, Measurement Protocol secrets), events and definitions (dead key events, empty custom dimensions,
quotas, naming), links (BigQuery, Google Ads), and symptoms in the last 28 days of data (self-referrals, payment
referrals, personal data in URLs, stray hostnames, missing transaction IDs). Settings the API can't read are listed for
checking by hand. Every check, its source and its rule: `CHECKLIST.md`. "Copy as Markdown" copies the whole report.

It asks for one scope, `analytics.readonly`, and makes no write calls. It has no backend and no analytics, and it loads
no remote code. Its only requests go to Google's Analytics Admin API and Analytics Data API, straight from your browser.
Results stay in the side panel. The only thing it stores is the last property you checked. Measurement Protocol secret
values and personal data found in URLs are never shown or kept: the fetch layer drops them before anything else sees
them.

Links carry `utm_source=ga4-settings-checker&utm_medium=extension`. The link in a copied Markdown report uses
`utm_medium=report`.

## Layout

- `src/lib/api.js`: the fetch layer. It gathers every response into one context object, retries 429 and 5xx with
  backoff, and records a failed call instead of throwing, so one failure only greys out the checks that need it.
- `src/lib/checks/*.js`: the check engine, one module per section, pure `(context) => findings`. No `chrome.*` or
  `fetch`.
- `src/lib/data/*.js`: the fixed lists (payment hosts, PII parameter names, quotas, preview hosts).
- `src/sidepanel.*`: the UI, plain DOM. `src/lib/auth.js` wraps `chrome.identity`.
- `scripts/run-checks.mjs`: the same fetch layer and engine in Node, for testing against real properties.

## Build

    npm test
    node build.mjs

This writes `build/chrome/` (load unpacked) and `build/ga4-settings-checker-<version>.zip` (store upload). Bump
`version` in `manifest.base.json` before every upload. Icon sources are `icons/icon.svg` and
`icons/icon-16.svg`; `store/harness/make-assets.sh` re-renders the icons, store screenshots and promo tiles.

`build.config.json` holds the two values tied to the store item: `oauthClientId` and `key`. With `key` set, the
unpacked build keeps it, so it gets the store's extension ID, and the store zip leaves it out (the store rejects it).

Try it unpacked: open `chrome://extensions`, turn on Developer mode, choose "Load unpacked" and pick `build/chrome`.
Sign-in only works once the OAuth client exists and the extension ID matches it (below). `chrome.identity.getAuthToken`
needs Chrome itself, signed in to a Google account. Edge and other Chromium browsers don't support it.

## Check real properties from the command line

    GA_TOKEN=<access token with analytics.readonly> node scripts/run-checks.mjs <propertyId>
    GA_TOKEN=... node scripts/run-checks.mjs --list         # properties the token can see
    GA_TOKEN=... node scripts/run-checks.mjs <id> --json    # the gathered context and the findings

Any token with the scope works: a service account added as a Viewer, or `gcloud auth print-access-token` with the
scope. The token is read from the environment only. A run is about 20 to 30 API calls and 3 to 10 Data API requests.

## Steps only Marius can do

1. **Get the item ID and pin it.** Upload a first draft of `build/ga4-settings-checker-1.0.0.zip` in the Chrome Web
   Store developer dashboard. Don't submit it for review. On the item's Package tab, choose "View public key" and copy
   the key, without the BEGIN and END lines, into `key` in `build.config.json`. Note the item ID: it becomes the
   extension ID. The key is public, so it is safe to commit. Never commit a `.pem` private key.
2. **Create the OAuth client.** In Google Cloud project `mariusdigital`, enable the Google Analytics Admin API and the
   Google Analytics Data API. Configure the OAuth consent screen (External; app name, support email, the
   `https://www.googleapis.com/auth/analytics.readonly` scope, homepage, privacy policy). Then create an OAuth client
   ID of type "Chrome Extension" with the item ID from step 1.
3. **Put the client ID into the build.** Set `oauthClientId` in `build.config.json`, then run `node build.mjs`. Load
   `build/chrome` unpacked and check that its ID on `chrome://extensions` matches the item ID.
4. **Test.** While the consent screen is in Testing, add up to 100 test users. Sign in from the side panel, then check
   a property from the analytics.google.com tab and one from the picker.
5. **Verify the scope.** Submit the consent screen for verification. `analytics.readonly` is believed to be a
   sensitive scope, which needs a privacy policy URL, a homepage and a demo video, but not the paid security
   assessment. Homepage: `https://marius.digital/tools/ga4-settings-checker/`. Privacy policy:
   `https://marius.digital/tools/ga4-settings-checker/privacy/`. Both pages must exist first, and the "how to fix"
   anchors (`#p1` to `#m6`, plus `#d` for the skipped data section) should be on the homepage. Then upload the store
   build and submit it, using `store/LISTING.md`.

## Licence

MIT, see `LICENSE`.

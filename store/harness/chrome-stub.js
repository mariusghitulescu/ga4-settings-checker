// Just enough of chrome.* for src/sidepanel.js to run in a normal tab: identity, storage, tabs,
// runtime. tabUrl is the address of the "active tab" the panel sees; without the tabs permission
// Chrome only reveals it on analytics.google.com, so any other tab comes back without a url.
export function installChrome({ tabUrl = null, signedIn = true, lastPropertyId = null } = {}) {
  const store = lastPropertyId ? { lastPropertyId } : {};
  const event = () => ({ addListener() {}, removeListener() {}, hasListener: () => false });
  globalThis.chrome = {
    identity: {
      async getAuthToken({ interactive } = {}) {
        if (!signedIn && !interactive) throw new Error('The user is not signed in.');
        signedIn = true;
        return { token: 'demo-token', grantedScopes: ['https://www.googleapis.com/auth/analytics.readonly'] };
      },
      async removeCachedAuthToken() {},
      async clearAllCachedAuthTokens() {},
    },
    storage: {
      local: {
        async get(keys) {
          const list = keys == null ? Object.keys(store) : [].concat(keys);
          return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, store[k]]));
        },
        async set(items) {
          Object.assign(store, items);
        },
      },
    },
    tabs: {
      async query() {
        return [tabUrl ? { id: 1, active: true, url: tabUrl } : { id: 1, active: true }];
      },
      onActivated: event(),
      onUpdated: event(),
    },
    runtime: { id: 'demo', getURL: (p) => new URL(p, location.origin + '/src/').href, onMessage: event() },
  };
}

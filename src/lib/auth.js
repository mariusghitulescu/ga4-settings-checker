// chrome.identity wrapper. Chrome caches the token; a revoked or expired one is removed and
// replaced once (see createClient in api.js).
export async function getToken(interactive) {
  const r = await chrome.identity.getAuthToken({ interactive });
  const token = typeof r === 'string' ? r : r?.token;
  if (!token) throw new Error('Not signed in');
  return token;
}

export async function dropToken(token) {
  await chrome.identity.removeCachedAuthToken({ token });
}

export async function signOut() {
  await chrome.identity.clearAllCachedAuthTokens();
}

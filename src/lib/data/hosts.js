// Domain helpers' fixed lists: multi-part public suffixes (so 'shop.example.co.uk' groups under
// 'example.co.uk') and hosting platforms whose subdomains are previews, not the live site.
// Not the full Public Suffix List: just the common ones. A miss only makes S2/D1/D6 less precise.
export const MULTI_PART_SUFFIXES = [
  'co.uk', 'org.uk', 'me.uk', 'ac.uk', 'gov.uk', 'ltd.uk', 'plc.uk',
  'com.au', 'net.au', 'org.au', 'co.nz', 'org.nz', 'co.za', 'co.jp', 'ne.jp', 'or.jp',
  'com.br', 'com.mx', 'com.ar', 'com.co', 'com.tr', 'com.cn', 'com.hk', 'com.sg', 'com.my',
  'co.in', 'co.id', 'co.il', 'co.kr', 'com.ua', 'com.pl', 'com.ro', 'com.es', 'com.pt', 'co.at',
  'github.io', 'pages.dev', 'workers.dev', 'netlify.app', 'vercel.app', 'herokuapp.com',
  'web.app', 'firebaseapp.com', 'blogspot.com', 'wordpress.com', 'myshopify.com', 'translate.goog',
];

// Hosts that are previews, caches or tunnels. Matched as the host or a subdomain of it.
export const PREVIEW_HOSTS = [
  'pages.dev', 'workers.dev', 'netlify.app', 'vercel.app', 'herokuapp.com', 'ngrok.io',
  'ngrok-free.app', 'ngrok.app', 'loca.lt', 'trycloudflare.com', 'wpengine.com', 'wpenginepowered.com',
  'kinsta.cloud', 'wpcomstaging.com', 'cloudwaysapps.com', 'webcache.googleusercontent.com',
  'translate.goog', 'web.archive.org', 'archive.org', 'gitpod.io', 'github.dev', 'codesandbox.io',
  'stackblitz.io', 'webflow.io', 'framer.app', 'myshopify.com', 'shopifypreview.com', 'firebaseapp.com', 'web.app',
];

// Subdomain labels that mean a non-production copy of the site.
export const DEV_LABELS = ['staging', 'stage', 'stg', 'dev', 'develop', 'development', 'test', 'testing', 'preview', 'sandbox', 'uat', 'qa', 'local'];

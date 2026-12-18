// L3 and M1-M6: settings the API can't read. Shown as a static list for the user to check by hand.
export const MANUAL_ITEMS = [
  { id: 'L3', title: 'Search Console link', message: 'Admin, Product links, Search Console links: link the site\'s Search Console property to get the Search Console reports in GA4.' },
  { id: 'M1', title: 'Data filters', message: 'Admin, Data collection and modification, Data filters: the internal-traffic filter should be Active, not left in Testing.' },
  { id: 'M2', title: 'Internal traffic rules', message: 'Admin, Data streams, your stream, Configure tag settings, Define internal traffic: your office or home IP is listed.' },
  { id: 'M3', title: 'Unwanted referrals', message: 'Configure tag settings, List unwanted referrals: payment and login providers are listed (see D2).' },
  { id: 'M4', title: 'Configure your domains', message: 'Configure tag settings, Configure your domains: every domain of the site is listed (see D1).' },
  { id: 'M5', title: 'Session timeout', message: 'Configure tag settings, Adjust session timeout: the default 30 minutes suits how people use the site.' },
  { id: 'M6', title: 'Consent mode', message: 'Tags wait for consent where the law requires it. This extension can\'t see the site\'s tags; use Tag Assistant to check.' },
];

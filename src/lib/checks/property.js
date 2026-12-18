// P: property settings.
import { val, pass, info, warn, retentionLabel } from './util.js';

const AMERICAS = /^(America|US|Canada|Brazil|Chile|Mexico|Pacific\/Honolulu|Atlantic\/Bermuda)\b/;

const IDENTITY = { BLENDED: 'Blended', OBSERVED: 'Observed', DEVICE_BASED: 'Device-based' };
const MODEL = {
  PAID_AND_ORGANIC_CHANNELS_DATA_DRIVEN: 'Data-driven',
  PAID_AND_ORGANIC_CHANNELS_LAST_CLICK: 'Paid and organic last click',
  GOOGLE_PAID_CHANNELS_LAST_CLICK: 'Google paid channels last click',
};
const days = (v) => Number(/_(\d+)_DAYS$/.exec(v || '')?.[1]) || null;

export const propertyChecks = [
  {
    id: 'P1',
    title: 'Event data retention',
    needs: ['admin.retention'],
    run(ctx) {
      const v = val(ctx, 'admin.retention').eventDataRetention;
      if (v === 'TWO_MONTHS') {
        return [warn('Event data is kept for 2 months, so Explorations and funnels can\'t look back further than that. Set it to 14 months (the most on standard GA4). Raising it also applies to data already collected, as long as it hasn\'t been deleted yet.')];
      }
      return [pass(`Event data is kept for ${retentionLabel(v)}.`)];
    },
  },
  {
    id: 'P2',
    title: 'User data retention',
    needs: ['admin.retention'],
    run(ctx) {
      const v = val(ctx, 'admin.retention').userDataRetention;
      if (v === 'TWO_MONTHS') {
        return [warn('User-level data is kept for 2 months, which limits user and cohort Explorations to that window. Set it to 14 months.')];
      }
      return [pass(`User data is kept for ${retentionLabel(v)}.`)];
    },
  },
  {
    id: 'P3',
    title: 'Industry category',
    needs: ['admin.property'],
    run(ctx) {
      const v = val(ctx, 'admin.property').industryCategory;
      if (!v || v === 'INDUSTRY_CATEGORY_UNSPECIFIED') {
        return [info('No industry category is set, so benchmarking in the Home and Reports pages has no peer group to compare you with.')];
      }
      return [pass(`Industry category: ${v.toLowerCase().replace(/_/g, ' ')}.`)];
    },
  },
  {
    id: 'P4',
    title: 'Time zone and currency',
    needs: ['admin.property'],
    run(ctx) {
      const p = val(ctx, 'admin.property');
      const tz = p.timeZone || 'not set';
      const cur = p.currencyCode || 'not set';
      const usdOutside = cur === 'USD' && p.timeZone && !AMERICAS.test(p.timeZone);
      return [info(
        `Time zone ${tz}, currency ${cur}. Both shape every report and can't be fixed for past data, so confirm they're what you want.${usdOutside ? ' The currency is USD with a time zone outside the Americas: check that is intended.' : ''}`,
      )];
    },
  },
  {
    id: 'P5',
    title: 'Property type',
    needs: ['admin.property'],
    run(ctx) {
      const t = val(ctx, 'admin.property').propertyType;
      if (t && t !== 'PROPERTY_TYPE_ORDINARY') {
        const kind = t === 'PROPERTY_TYPE_SUBPROPERTY' ? 'a subproperty' : t === 'PROPERTY_TYPE_ROLLUP' ? 'a roll-up property' : t;
        return [info(`This is ${kind}. Its data comes from other properties, so stream, tagging and data checks may not apply or may describe the source properties instead.`)];
      }
      return [pass('Ordinary property.')];
    },
  },
  {
    id: 'P6',
    title: 'Google signals',
    needs: ['admin.signals'],
    run(ctx) {
      const s = val(ctx, 'admin.signals');
      if (s.state === 'GOOGLE_SIGNALS_ENABLED') {
        const identity = val(ctx, 'admin.reportingIdentity')?.reportingIdentity;
        const blended = !identity || identity === 'BLENDED';
        return [info(`Google signals is on${blended ? ' and reporting identity is Blended' : ''}. On smaller properties this triggers data thresholding: rows with few users are hidden. If reports look incomplete, compare with reporting identity set to Device-based.`)];
      }
      return [pass('Google signals is off, so it causes no thresholding.')];
    },
  },
  {
    id: 'P7',
    title: 'Reporting identity',
    needs: ['admin.reportingIdentity'],
    run(ctx) {
      const v = val(ctx, 'admin.reportingIdentity').reportingIdentity;
      return [info(`Reporting identity: ${IDENTITY[v] || v || 'not set'}. It decides how users are counted across devices; you can switch it any time and reports update retroactively.`)];
    },
  },
  {
    id: 'P8',
    title: 'Key events shared with Google Ads',
    needs: ['admin.attribution', 'admin.googleAdsLinks'],
    run(ctx) {
      const scope = val(ctx, 'admin.attribution').adsWebConversionDataExportScope;
      const links = val(ctx, 'admin.googleAdsLinks');
      if (scope === 'NOT_SELECTED_YET' && links.length) {
        return [warn('Google Ads is linked, but which channels may receive credit for key events shared with Ads has never been chosen (Admin, Attribution settings). Until it is, Ads may not get the conversions you expect.')];
      }
      if (!links.length) return [pass('No Google Ads link, so the Ads export scope doesn\'t matter.')];
      return [pass(`Channels that can get credit in Ads: ${scope === 'GOOGLE_PAID_CHANNELS' ? 'Google paid channels' : 'paid and organic'}.`)];
    },
  },
  {
    id: 'P9',
    title: 'Attribution model and lookback windows',
    needs: ['admin.attribution'],
    run(ctx) {
      const a = val(ctx, 'admin.attribution');
      const acq = days(a.acquisitionConversionEventLookbackWindow);
      const other = days(a.otherConversionEventLookbackWindow);
      const model = MODEL[a.reportingAttributionModel] || a.reportingAttributionModel || 'not set';
      const summary = `Model: ${model}. Lookback: ${acq ?? '?'} days for acquisition key events, ${other ?? '?'} days for the rest.`;
      if ((acq && acq < 30) || (other && other < 90)) {
        return [info(`${summary} That is shorter than the defaults (30 and 90 days), so key events after the window lose their credit without any warning.`)];
      }
      return [pass(summary)];
    },
  },
  {
    id: 'P10',
    title: 'User-provided data collection',
    needs: ['admin.userProvidedData'],
    run(ctx) {
      const u = val(ctx, 'admin.userProvidedData');
      if (u.userProvidedDataCollectionEnabled) {
        const auto = u.automaticallyDetectedDataCollectionEnabled ? ', including automatic detection on forms' : '';
        return [info(`User-provided data collection is on${auto}. That's allowed, but your privacy policy must say you send hashed user data to Google.`)];
      }
      return [pass('User-provided data collection is off.')];
    },
  },
  {
    id: 'P11',
    title: 'Account data sharing',
    needs: ['admin.dataSharing'],
    run(ctx) {
      const s = val(ctx, 'admin.dataSharing');
      const labels = {
        sharingWithGoogleProductsEnabled: 'Google products and services',
        sharingWithOthersEnabled: 'Modeling contributions and business insights',
        sharingWithGoogleSupportEnabled: 'Technical support',
        sharingWithGoogleAssignedSalesEnabled: 'Recommendations for your business',
      };
      const lines = Object.entries(labels).map(([k, label]) => `${label}: ${s[k] ? 'on' : 'off'}`);
      for (const [k, v] of Object.entries(s)) {
        if (typeof v === 'boolean' && !(k in labels) && v) lines.push(`${k}: on`);
      }
      const on = Object.keys(labels).filter((k) => s[k]).length;
      return [info(`The account shares data with Google in ${on} of 4 areas. These are account-wide choices; make sure they match what your privacy policy says.`, lines)];
    },
  },
];

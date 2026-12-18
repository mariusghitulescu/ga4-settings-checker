// E: events and definitions.
import { val, pass, info, warn, unavailable, pairs, plural } from './util.js';
import {
  CUSTOM_DIMENSION_LIMITS, CUSTOM_DIMENSION_WARN_AT, CUSTOM_METRIC_LIMITS, CUSTOM_METRIC_WARN_AT,
  EVENT_NAME_LIMIT, EVENT_NAME_WARN_AT, HIGH_CARDINALITY_EXACT, HIGH_CARDINALITY_SUFFIXES,
  HIGH_CARDINALITY_VALUES, MIN_SESSIONS,
} from '../data/limits.js';

const level = (ctx) => (val(ctx, 'admin.property')?.serviceLevel === 'GOOGLE_ANALYTICS_360' ? 'GOOGLE_ANALYTICS_360' : 'GOOGLE_ANALYTICS_STANDARD');

/** Event names seen in 28 days, without GA4's (other) and (not set) rows. */
function eventCounts(ctx) {
  return new Map(pairs(ctx, 'events').filter(([n]) => n && !n.startsWith('(')));
}

/** Under MIN_SESSIONS sessions, "no data" is more likely no traffic than a broken tag. */
function lowTraffic(ctx) {
  const n = ctx.data?.sessions;
  return typeof n === 'number' && n < MIN_SESSIONS ? n : null;
}
const lowTrafficNote = (n) => `Only ${plural(n, 'session')} in 28 days, so this may just be low traffic. `;

const normalise = (n) => n.toLowerCase().replace(/[\s_\-.]+/g, '');

export const eventChecks = [
  {
    id: 'E1',
    title: 'Key events that never fire',
    needs: ['admin.keyEvents', 'data.events'],
    run(ctx) {
      const counts = eventCounts(ctx);
      const dead = val(ctx, 'admin.keyEvents').filter((k) => !counts.get(k.eventName));
      const custom = dead.filter((k) => k.custom).map((k) => k.eventName);
      const defaults = dead.filter((k) => !k.custom).map((k) => k.eventName);
      const out = [];
      if (custom.length) {
        const low = lowTraffic(ctx);
        const msg = `${plural(custom.length, 'key event')} had no events in 28 days. Usually the event was renamed or the tag broke, so conversions are silently missing.`;
        out.push(low === null ? warn(msg, custom) : info(lowTrafficNote(low) + msg, custom));
      }
      if (defaults.length) {
        out.push(info(`GA4's default key ${defaults.length === 1 ? 'event' : 'events'} ${defaults.join(', ')} never fired in 28 days. Fine if the site doesn't do that (for example no online sales).`));
      }
      return out.length ? out : [pass('Every key event fired in the last 28 days.')];
    },
  },
  {
    id: 'E2',
    title: 'Custom key events',
    needs: ['admin.keyEvents'],
    run(ctx) {
      const custom = val(ctx, 'admin.keyEvents').filter((k) => k.custom);
      if (!custom.length) {
        return [info('Only GA4\'s default key events exist. Mark the actions that matter to the business (sign-ups, leads, clicks to buy) as key events, or the conversion reports stay empty.')];
      }
      return [pass(`${plural(custom.length, 'custom key event')}: ${custom.map((k) => k.eventName).join(', ')}.`)];
    },
  },
  {
    id: 'E3',
    title: 'Custom dimensions without data',
    needs: ['admin.customDimensions', 'data.customDims'],
    run(ctx) {
      const { probed, skipped, notInReports } = val(ctx, 'data.customDims');
      const empty = probed.filter((p) => p.ok && !p.hasValues).map((p) => `${p.parameterName} (${p.scope.toLowerCase()})`);
      const failed = probed.filter((p) => !p.ok).map((p) => `${p.parameterName}: ${p.error}`);
      const out = [];
      if (empty.length) {
        const low = lowTraffic(ctx);
        const msg = `${plural(empty.length, 'custom dimension')} had no value other than (not set) in 28 days. Either the slot is wasted or the parameter name doesn't match what the tag sends (names are case-sensitive). Ignore any you registered in the last few days.`;
        out.push(low === null ? warn(msg, empty) : info(lowTrafficNote(low) + msg, empty));
      }
      if (failed.length) out.push(unavailable(`Couldn't query ${plural(failed.length, 'custom dimension')}.`, failed));
      if (skipped.length) {
        out.push(unavailable(`Not checked, to keep Data API use low: ${plural(skipped.length, 'custom dimension')}.`, skipped));
      }
      if (notInReports.length) {
        out.push(info('Not available in reports yet (new dimensions take up to 48 hours), so not checked.', notInReports));
      }
      if (!empty.length) out.unshift(pass(probed.length ? `All ${plural(probed.length - failed.length, 'checked dimension')} have data.` : 'No custom dimensions to check.'));
      return out;
    },
  },
  {
    id: 'E4',
    title: 'Custom dimension quota',
    needs: ['admin.customDimensions'],
    run(ctx) {
      const lvl = level(ctx);
      const counts = { EVENT: 0, USER: 0, ITEM: 0 };
      for (const cd of val(ctx, 'admin.customDimensions')) if (cd.scope in counts) counts[cd.scope]++;
      const near = Object.keys(counts).filter((s) => counts[s] >= CUSTOM_DIMENSION_WARN_AT[lvl][s]);
      const summary = Object.keys(counts).map((s) => `${s.toLowerCase()}-scoped ${counts[s]} of ${CUSTOM_DIMENSION_LIMITS[lvl][s]}`);
      if (near.length) {
        return [warn(`Close to the custom dimension limit (${near.map((s) => s.toLowerCase()).join(', ')}). At the limit you must archive one before adding another; archived slots don't free up straight away.`, summary)];
      }
      return [pass(`Custom dimensions: ${summary.join(', ')}.`)];
    },
  },
  {
    id: 'E5',
    title: 'High-cardinality custom dimensions',
    needs: ['admin.customDimensions'],
    run(ctx) {
      // Measured where E3 probed the dimension (distinct values in 28 days), guessed from the name otherwise.
      const measured = new Map((val(ctx, 'data.customDims')?.probed || []).filter((p) => p.ok).map((p) => [p.parameterName, p.distinctValues]));
      const hits = [];
      for (const cd of val(ctx, 'admin.customDimensions')) {
        const label = `${cd.parameterName} (${cd.scope.toLowerCase()})`;
        if (measured.has(cd.parameterName)) {
          const n = measured.get(cd.parameterName);
          if (n >= HIGH_CARDINALITY_VALUES) hits.push(`${label}: ${n} distinct values in 28 days`);
          continue;
        }
        const p = (cd.parameterName || '').toLowerCase();
        if (HIGH_CARDINALITY_EXACT.includes(p) || HIGH_CARDINALITY_SUFFIXES.some((x) => p.endsWith(x))) hits.push(`${label}: the name suggests a unique value per hit`);
      }
      if (hits.length) {
        return [info('These custom dimensions have, or look likely to have, a different value on almost every hit. GA4 calls a dimension high-cardinality above 500 values a day, and standard reports then fold rows into (other). Use them in Explorations or BigQuery, or drop them if nobody reads them.', hits)];
      }
      return [pass('No custom dimension looks high-cardinality.')];
    },
  },
  {
    id: 'E6',
    title: 'Custom metric quota',
    needs: ['admin.customMetrics'],
    run(ctx) {
      const lvl = level(ctx);
      const n = val(ctx, 'admin.customMetrics').length;
      if (n >= CUSTOM_METRIC_WARN_AT[lvl]) {
        return [warn(`${n} of ${CUSTOM_METRIC_LIMITS[lvl]} custom metrics are used. At the limit you must archive one before adding another.`)];
      }
      return [pass(`Custom metrics: ${n} of ${CUSTOM_METRIC_LIMITS[lvl]}.`)];
    },
  },
  {
    id: 'E7',
    title: 'Duplicate event names',
    needs: ['data.events'],
    run(ctx) {
      const groups = new Map();
      for (const name of eventCounts(ctx).keys()) {
        const k = normalise(name);
        groups.set(k, [...(groups.get(k) || []), name]);
      }
      const dupes = [...groups.values()].filter((g) => g.length > 1).map((g) => g.join(' / '));
      if (dupes.length) {
        return [warn('The same action seems to be counted under several event names, which splits its numbers across reports. Pick one name and fix the tags (or merge with a modify-event rule).', dupes)];
      }
      return [pass('No event names differ only in case or separators.')];
    },
  },
  {
    id: 'E8',
    title: 'Event naming style',
    needs: ['data.events'],
    run(ctx) {
      const bad = [...eventCounts(ctx).keys()].filter((n) => !/^[a-z][a-z0-9_]*$/.test(n));
      if (bad.length) {
        const shown = bad.slice(0, 20);
        if (bad.length > shown.length) shown.push(`and ${bad.length - shown.length} more`);
        return [info(`${plural(bad.length, 'event name')} aren't in snake_case, GA4's own style. Mixed styles are how duplicates (E7) start.`, shown)];
      }
      return [pass('All event names are snake_case.')];
    },
  },
  {
    id: 'E9',
    title: 'Distinct event names',
    needs: ['data.events'],
    run(ctx) {
      const t = val(ctx, 'data.events');
      const n = Math.max(t.rowCount || 0, eventCounts(ctx).size);
      if (n >= EVENT_NAME_WARN_AT) {
        const hasApp = (val(ctx, 'admin.streams') || []).some((s) => s.type !== 'WEB_DATA_STREAM');
        if (hasApp) {
          return [warn(`${n} distinct event names in 28 days. App streams are capped at ${EVENT_NAME_LIMIT} distinct names per app user; past that, new names are dropped. Usually a tag builds names from data (screen names, IDs).`)];
        }
        return [info(`${n} distinct event names in 28 days. Web streams have no cap on distinct names, but this many usually means a tag builds names from data (page titles, IDs), which makes reports unreadable. Put the varying part in a parameter instead.`)];
      }
      return [pass(`${n} distinct event names in 28 days.`)];
    },
  },
];

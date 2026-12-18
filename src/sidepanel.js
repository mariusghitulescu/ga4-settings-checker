// Side panel: pick a property, run the fetch layer and the check engine, show the report.
import { createClient, gatherContext, listProperties, AuthError } from './lib/api.js';
import { getToken, dropToken } from './lib/auth.js';
import { runChecks } from './lib/engine.js';
import { propertyIdFromUrl } from './lib/ga-url.js';
import { fixUrl, groupBySeverity, toMarkdown, summaryLine, SEVERITY_LABELS, FIX_BASE, UTM, adminUrl } from './lib/report.js';
import { SEVERITIES } from './lib/engine.js';

const $ = (id) => document.getElementById(id);
const client = createClient({ getToken: () => getToken(false), dropToken });

let properties = [];
let tabPropertyId = null;
let current = null; // { id, report, meta }
let running = false;

$('home-link').href = `${FIX_BASE}?${UTM}`;

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

function show(id, on) {
  $(id).hidden = !on;
}

function propertyLabel(id) {
  const p = properties.find((x) => x.id === id);
  return p ? `${p.name} (${id})` : `Property ${id}`;
}

async function init() {
  try {
    await getToken(false);
    await signedIn();
  } catch {
    show('auth', true);
  }
}

$('signin').addEventListener('click', async () => {
  show('auth-error', false);
  try {
    await getToken(true);
    show('auth', false);
    await signedIn();
  } catch (e) {
    $('auth-error').textContent = `Sign-in failed: ${e?.message || e}`;
    show('auth-error', true);
  }
});

async function signedIn() {
  show('target', true);
  await Promise.all([loadProperties(), detectTab()]);
  chrome.tabs.onActivated.addListener(detectTab);
  chrome.tabs.onUpdated.addListener((_id, change, tab) => {
    if (change.url && tab.active) detectTab();
  });
}

async function loadProperties() {
  const picker = $('picker');
  let r;
  try {
    r = await listProperties(client);
  } catch (e) {
    return authLost(e);
  }
  picker.replaceChildren();
  if (!r.ok) {
    picker.append(el('option', { value: '', text: 'Could not load properties' }));
    $('target-error').textContent = r.error;
    show('target-error', true);
    return;
  }
  properties = r.data;
  if (!properties.length) {
    picker.append(el('option', { value: '', text: 'No GA4 properties on this Google account' }));
    return;
  }
  const byAccount = new Map();
  for (const p of properties) byAccount.set(p.account, [...(byAccount.get(p.account) || []), p]);
  for (const [account, list] of byAccount) {
    const group = el('optgroup', { label: account });
    for (const p of list) group.append(el('option', { value: p.id, text: `${p.name} (${p.id})` }));
    picker.append(group);
  }
  const { lastPropertyId } = await chrome.storage.local.get('lastPropertyId');
  const preferred = tabPropertyId || lastPropertyId;
  if (preferred && properties.some((p) => p.id === preferred)) picker.value = preferred;
  renderTabCard();
}

async function detectTab() {
  let tab;
  try {
    [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  } catch {
    tab = null;
  }
  tabPropertyId = tab?.url ? propertyIdFromUrl(tab.url) : null;
  renderTabCard();
}

function renderTabCard() {
  show('tab-property', !!tabPropertyId);
  $('picker-label').textContent = tabPropertyId ? 'Or pick another property' : 'Pick a property';
  if (tabPropertyId) $('tab-property-name').textContent = propertyLabel(tabPropertyId);
}

$('check-tab').addEventListener('click', () => tabPropertyId && run(tabPropertyId));
$('check-picked').addEventListener('click', () => $('picker').value && run($('picker').value));
$('rerun').addEventListener('click', () => current && run(current.id));

function setBusy(on) {
  running = on;
  for (const id of ['check-tab', 'check-picked', 'rerun', 'copy-md']) $(id).disabled = on;
  show('progress', on);
}

async function run(id) {
  if (running) return;
  setBusy(true);
  show('results', false);
  $('bar-fill').style.width = '0';
  $('progress-text').textContent = `Reading ${propertyLabel(id)}…`;
  try {
    const ctx = await gatherContext(client, id, {
      onProgress(done, total) {
        $('bar-fill').style.width = `${Math.round((done / Math.max(total, 1)) * 100)}%`;
        $('progress-text').textContent = `Reading settings and reports… ${done} of ${total}`;
      },
    });
    const report = runChecks(ctx);
    const prop = ctx.admin.property;
    const summary = properties.find((p) => p.id === id);
    const meta = {
      propertyId: id,
      propertyName: prop.ok ? prop.data.displayName : summary?.name,
      accountName: summary?.account,
      generatedAt: ctx.generatedAt,
    };
    current = { id, report, meta, propertyError: prop.ok ? null : prop.error };
    await chrome.storage.local.set({ lastPropertyId: id });
    render();
  } catch (e) {
    if (e instanceof AuthError) authLost(e);
    else {
      $('target-error').textContent = `The check failed: ${e?.message || e}`;
      show('target-error', true);
    }
  } finally {
    setBusy(false);
  }
}

function authLost(e) {
  show('auth', true);
  $('auth-error').textContent = `Please sign in again (${e?.message || e}).`;
  show('auth-error', true);
}

function render() {
  const { report, meta, propertyError } = current;
  $('result-title').textContent = `${meta.propertyName || 'Property'} (${meta.propertyId})`;
  const g = groupBySeverity(report.findings);
  $('result-summary').textContent = summaryLine(report);
  $('result-banner').textContent = propertyError ? `Couldn't read this property: ${propertyError}` : '';
  show('result-banner', !!propertyError);

  const groups = $('groups');
  groups.replaceChildren();
  for (const sev of SEVERITIES) {
    const list = g[sev];
    if (!list.length) continue;
    const open = sev === 'error' || sev === 'warn' || sev === 'info';
    const box = el('details', { class: `group sev-${sev}` });
    box.open = open;
    box.append(el('summary', {}, el('span', { text: SEVERITY_LABELS[sev] }), el('span', { class: 'count', text: String(list.length) })));
    for (const f of list) box.append(findingNode(f, sev));
    if (sev === 'manual') {
      box.append(el('p', { class: 'muted' }, 'Open ', el('a', { href: adminUrl(meta.propertyId), target: '_blank', rel: 'noopener', text: 'this property\'s Admin' }), ' to check these.'));
    }
    groups.append(box);
  }
  if (report.passed.length) {
    const box = el('details', { class: 'group sev-pass' });
    box.append(el('summary', {}, el('span', { text: 'Passed' }), el('span', { class: 'count', text: String(report.passed.length) })));
    for (const p of report.passed) {
      box.append(el('div', { class: 'finding' },
        el('div', { class: 'finding-title' }, el('span', { class: 'finding-id', text: p.id }), p.title),
        el('p', { text: p.message })));
    }
    groups.append(box);
  }
  show('results', true);
}

function findingNode(f) {
  const node = el('div', { class: 'finding' },
    el('div', { class: 'finding-title' }, el('span', { class: 'finding-id', text: f.id }), f.title),
    el('p', { text: f.message }));
  if (f.details?.length) node.append(el('ul', {}, ...f.details.map((d) => el('li', { text: d }))));
  node.append(el('a', { class: 'fix', href: fixUrl(f.id), target: '_blank', rel: 'noopener', text: 'How to fix' }));
  return node;
}

$('copy-md').addEventListener('click', async () => {
  if (!current) return;
  const btn = $('copy-md');
  try {
    await navigator.clipboard.writeText(toMarkdown(current.report, current.meta));
    btn.textContent = 'Copied';
  } catch {
    btn.textContent = 'Copy failed';
  }
  setTimeout(() => (btn.textContent = 'Copy as Markdown'), 1500);
});

init();

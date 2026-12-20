// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// The "who is tracking you" page. Opt-in: it needs permission to read cookies
// for all sites, asks for it only when the button is pressed, and can give it back.

import { showFeedbackLinks, showVersion } from '../version.js';
import { createMatcher } from '../lib/cookie-db.js';
import { buildReport, compareWithLast, firstSeen, snapshot, summariseComparison, trackerIndex } from '../lib/report.js';
import { currentLanguage, defaultLanguage, LANGUAGES, localise, setLanguage } from '../panel/i18n.js';

const $ = (id) => document.getElementById(id);
showVersion($('version'), $('update'));
showFeedbackLinks($('report-bug'), $('request-feature'));
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text; // textContent only: names come from websites
  return node;
};
const t = (node) => (node.setAttribute('data-t', ''), node);
const load = async (path) => (await fetch(chrome.runtime.getURL(path))).json();

const ALL_SITES = { origins: ['<all_urls>'] };
const HISTORY_LIMIT = 60;
const match = createMatcher(await load('data/cookies.json'));
const byDomain = trackerIndex(await load('data/trackers.json'));
const date = (ms) => (ms ? new Date(ms).toLocaleDateString(currentLanguage(), { year: 'numeric', month: 'short', day: 'numeric' }) : '');

let report = null;

async function removeCookies(cookies) {
  let removed = 0;
  for (const c of cookies) {
    const url = `http${c.secure ? 's' : ''}://${c.domain.replace(/^\./, '')}${c.path}`;
    const details = { url, name: c.name, storeId: c.storeId };
    if (c.partitionKey) details.partitionKey = c.partitionKey;
    if (await chrome.cookies.remove(details).catch(() => null)) removed++;
  }
  return removed;
}

async function show({ remember = true } = {}) {
  // An empty partitionKey asks for cookies both with and without a partition.
  const cookies = await chrome.cookies.getAll({ partitionKey: {} }).catch(() => chrome.cookies.getAll({}));
  report = buildReport(cookies, match, byDomain);
  let { reportHistory: history = [] } = await chrome.storage.local.get('reportHistory');

  $('ask').hidden = true;
  $('report').hidden = false;
  $('stat-companies').textContent = report.companies.length.toLocaleString();
  $('stat-sites').textContent = report.trackingSites.toLocaleString();
  $('stat-cookies').textContent = report.tracking.toLocaleString();
  $('compare').textContent = summariseComparison(compareWithLast(report, history));
  $('remove-all').hidden = !report.tracking;

  $('companies').replaceChildren(
    ...report.companies.map((company) => {
      const row = el('tr');
      const name = el('td');
      name.append(el('span', 'company', company.company));
      if (company.advertising) name.append(t(el('span', 'badge', 'advertising')));
      for (const example of company.examples.slice(0, 2)) name.append(t(el('span', 'what', example.description)));
      const remove = t(el('button', 'btn', 'Remove'));
      remove.type = 'button';
      remove.addEventListener('click', async () => {
        const removed = await removeCookies(company.cookies);
        await show({ remember: false });
        say(`Removed ${removed} cookies from ${company.company}.`);
      });
      const action = el('td');
      action.append(remove);
      row.append(name, el('td', '', String(company.sites)), el('td', '', String(company.cookies.length)), el('td', '', date(firstSeen(company.company, history))), el('td', '', date(company.keptUntil)), action);
      return row;
    }),
  );

  // Remember names and counts (nothing else) so the next check can say who is still there.
  if (remember) {
    history = [...history, snapshot(report)].slice(-HISTORY_LIMIT);
    await chrome.storage.local.set({ reportHistory: history });
  }
  $('result').hidden = true;
  localise();
}

function say(text) {
  $('result').hidden = false;
  $('result').textContent = text;
  localise();
}

$('start').addEventListener('click', async () => {
  // Chrome shows its own prompt; the user can refuse.
  if (await chrome.permissions.request(ALL_SITES).catch(() => false)) show();
});
$('refresh').addEventListener('click', () => show());
$('remove-all').addEventListener('click', async () => {
  const removed = await removeCookies(report.companies.flatMap((c) => c.cookies));
  await show({ remember: false });
  say(`Removed ${removed} tracking cookies. You stay signed in to your sites.`);
});
$('stop').addEventListener('click', async () => {
  await chrome.storage.local.set({ autoDecline: false });
  await chrome.permissions.remove(ALL_SITES).catch(() => {});
  await chrome.runtime.sendMessage({ type: 'applyAutoDecline' }).catch(() => {});
  $('report').hidden = true;
  $('ask').hidden = false;
});

for (const [code, name] of Object.entries(LANGUAGES)) $('language').append(new Option(name, code));
$('language').addEventListener('change', async () => {
  await chrome.storage.local.set({ language: $('language').value });
  await setLanguage($('language').value);
  if (report) await show({ remember: false });
  localise();
});
await setLanguage((await chrome.storage.local.get('language')).language ?? defaultLanguage());
$('language').value = currentLanguage();

// Already allowed (from an earlier visit): show the report straight away.
if (await chrome.permissions.contains(ALL_SITES)) show();
else localise();

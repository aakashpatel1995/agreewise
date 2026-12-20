// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// The side panel. It asks the current tab what the site has stored, explains
// each item from the bundled cookie database, and shows what is new since the
// panel first looked.

import { showFeedbackLinks, showVersion } from '../version.js';
import { createMatcher } from '../lib/cookie-db.js';
import { explainItems, groupByCategory, isTracking, itemKey, newSince, removalRequest, summariseNew, summariseRetention } from '../lib/stored.js';
import { collectPageStorage, listConsentFrames, removeStored } from '../inject/collect.js';
import { readTcf } from '../inject/tcf.js';
import { describeBanner } from '../lib/banner.js';
import { CONSENT_COOKIES, readConsentRecord, summariseConsentRecord } from '../lib/consent-record.js';
import { describeTcf, summariseTcf } from '../lib/tcf.js';
import { extractPolicy, listLinks } from '../inject/policy.js';
import { findPolicyLinks, looksLikePolicy, splitSections, TOPICS } from '../lib/policy.js';
import { aiStatus, answerQuestions, detectLanguage, explainSection, glance, startModels, summarise, translate, usable } from '../ai.js';
import { dataTypesMentioned, tiles } from '../lib/glance.js';
import { describeBreach, findBreaches, summariseBreaches } from '../lib/breaches.js';
import { currentLanguage, defaultLanguage, LANGUAGES, localise, setLanguage } from './i18n.js';

const $ = (id) => document.getElementById(id);
showVersion($('version'), $('update'));
showFeedbackLinks($('report-bug'), $('request-feature'));
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text; // textContent only: names come from web pages
  return node;
};

const match = createMatcher(await (await fetch(chrome.runtime.getURL('data/cookies.json'))).json());
// Known data breaches, bundled with the extension. Sites are compared with it here; no lookup is sent.
const breachData = await (await fetch(chrome.runtime.getURL('data/breaches.json'))).json().catch(() => null);

const MAX_BREACHES_SHOWN = 3;
function renderBreaches(hostname) {
  const found = findBreaches(hostname, breachData);
  $('breach').hidden = !found;
  if (!found) return;
  $('breach-summary').textContent = summariseBreaches(found);
  const rows = found.breaches.slice(0, MAX_BREACHES_SHOWN).map((breach) => {
    const { when, what, leaked } = describeBreach(breach);
    const li = el('li');
    const line = el('span');
    line.append(mark(el('span', 'when', when)), ': ', mark(el('span', '', what)));
    li.append(line);
    if (leaked) li.append(mark(el('span', 'leaked', `Leaked: ${leaked}`)));
    return li;
  });
  const more = found.breaches.length - MAX_BREACHES_SHOWN;
  if (more > 0) rows.push(mark(el('li', 'note', more === 1 ? 'And 1 earlier breach.' : `And ${more} earlier breaches.`)));
  $('breach-list').replaceChildren(...rows);
  $('breach-checked').textContent = `Checked on your device against a list from ${breachData.updated}; nothing was looked up online.`;
}


async function currentTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function showNoAccess(message) {
  $('report').hidden = true;
  $('no-access').hidden = false;
  $('no-access-text').textContent = message;
  localise();
}

/** Ask the page what it has stored. Returns null when we have no access to the tab. */
async function readStored(tab) {
  let raw;
  try {
    [{ result: raw }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: collectPageStorage, args: [CONSENT_COOKIES] });
  } catch {
    return null; // no activeTab grant for this tab, or a page extensions cannot touch
  }
  if (!raw) return null;

  // chrome.cookies also sees cookies that page scripts cannot (HttpOnly), but
  // only when the extension has permission for the site. Add what it returns.
  try {
    const seen = new Set(raw.cookies.map((c) => c.name));
    for (const c of await chrome.cookies.getAll({ url: raw.url })) {
      if (seen.has(c.name)) continue;
      raw.cookies.push({
        name: c.name,
        domain: c.domain,
        expires: c.expirationDate ? c.expirationDate * 1000 : null,
        httpOnly: c.httpOnly,
      });
    }
  } catch {}
  return raw;
}

let shownItems = []; // what the list currently shows, for the remove buttons

/** Delete items from the site, then look again and say what is left. */
async function removeItems(items, label) {
  const tab = await currentTab();
  if (!tab || !items.length) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: removeStored, args: [removalRequest(items)] });
  } catch {
    return;
  }
  // Cookies hidden from page scripts can only be removed through Chrome, and
  // only on sites the extension has been given permission for.
  for (const item of items.filter((i) => i.kind === 'cookie')) {
    for (const scheme of ['https', 'http']) {
      await chrome.cookies.remove({ url: `${scheme}://${item.domain.replace(/^\./, '')}/`, name: item.name }).catch(() => {});
    }
  }
  const wanted = new Set(items.map(itemKey));
  await analyse();
  const left = shownItems.filter((item) => wanted.has(itemKey(item))).length;
  $('remove-note').hidden = false;
  $('remove-note').textContent = left
    ? `Removed ${items.length - left} ${label}. ${left} could not be removed: the site protects them from page scripts, or sets them again straight away.`
    : `Removed ${items.length} ${label}. The site may set them again when you browse on.`;
  localise($('stored'));
}

$('remove-tracking').addEventListener('click', () => removeItems(shownItems.filter(isTracking), 'tracking items'));
$('remove-all').addEventListener('click', () => {
  // Removing everything signs you out, so it takes a second click.
  if ($('remove-all').dataset.armed) {
    delete $('remove-all').dataset.armed;
    removeItems(shownItems, 'items');
  } else {
    $('remove-all').dataset.armed = '1';
    $('remove-all').textContent = 'Click again to remove everything (this signs you out here)';
    localise($('stored'));
  }
});

function renderStored(items, added) {
  shownItems = items;
  $('stored-retention').textContent = summariseRetention(items);
  $('remove-tracking').hidden = !items.some(isTracking);
  $('remove-all').hidden = !items.length;
  delete $('remove-all').dataset.armed;
  $('remove-all').textContent = 'Remove everything';
  $('remove-note').hidden = true;
  const addedKeys = new Set(added.map(itemKey));
  const groups = groupByCategory(items);

  $('stored-summary').textContent = items.length
    ? `${items.length} item${items.length === 1 ? '' : 's'} stored: ` +
      groups.map((g) => `${g.items.length} ${g.label.toLowerCase()}`).join(', ') + '.'
    : 'This site has not stored anything on your device yet.';

  $('stored-groups').replaceChildren(
    ...groups.map((group) => {
      const details = el('details');
      const summary = el('summary');
      summary.append(
        el('span', `dot ${group.category.toLowerCase()}`),
        el('span', 'label', group.label),
        el('span', 'count', String(group.items.length)),
      );
      summary.querySelector('.label').setAttribute('data-t', '');
      const explain = el('p', 'explain', group.explain);
      explain.setAttribute('data-t', '');

      const list = el('ul');
      for (const item of group.items) {
        const li = el('li');
        const name = el('span', 'item-name', item.name);
        if (addedKeys.has(itemKey(item))) name.append(el('span', 'badge-new', 'new'));
        const desc = el('span', 'item-desc', item.description || 'No description available.');
        desc.setAttribute('data-t', '');
        const meta = el('span', 'item-meta', [item.kindLabel, item.company, `kept ${item.lifetime}`].filter(Boolean).join(' · '));
        li.append(name, desc, meta);
        list.append(li);
      }
      details.append(summary, explain, list);
      return details;
    }),
  );
}

// ---- The banner: what it asks, and declining it ----

let shownTabId = null; // the tab the panel is currently describing
const LOOK_FOR_MS = 8000; // how long we say "looking" before saying "none found"
let lookingSince = 0;
let lookTimer;
let lookingAt = ''; // tab and address the search was started for
let declineFrame = 0; // the frame the banner was found in
let reachOrigins = []; // addresses of frames we would need permission for
const bannerKey = (tabId) => `banner:${tabId}`;

async function renderBanner() {
  if (shownTabId === null) return;
  const key = bannerKey(shownTabId);
  const { [key]: state } = await chrome.storage.session.get(key);
  const { text, canDecline, hiddenOnly } = describeBanner(state, { gaveUp: Date.now() - lookingSince >= LOOK_FOR_MS });
  $('banner-status').textContent = text;
  $('decline').hidden = !canDecline;
  declineFrame = state?.frameId ?? 0;

  // Hidden but not declined: the banner is probably in a frame we may not enter. Offer to ask.
  reachOrigins = [];
  if (hiddenOnly) {
    try {
      [{ result: reachOrigins = [] }] = await chrome.scripting.executeScript({ target: { tabId: shownTabId }, func: listConsentFrames });
    } catch {}
  }
  $('reach-box').hidden = !reachOrigins.length;
  if (reachOrigins.length) {
    $('reach-text').textContent = `The banner sits inside a frame from another address (${reachOrigins.map((o) => new URL(o).hostname).join(', ')}). Chrome will ask whether Agreewise may act there.`;
  } else if (hiddenOnly) {
    $('banner-status').textContent += ' Reload the page to bring it back, then use its own buttons.';
  }
  localise($('banner'));
}

async function renderTcf(tab) {
  let raw = null;
  try {
    [{ result: raw }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'MAIN', func: readTcf });
  } catch {}
  const tcf = describeTcf(raw);
  $('tcf').hidden = !tcf;
  if (!tcf) return;
  $('tcf-summary').textContent = summariseTcf(tcf);
  $('tcf-purposes').hidden = !tcf.gdprApplies;
  $('tcf-purposes').replaceChildren(
    ...[...tcf.purposes, ...tcf.specialFeatures].map((purpose) => {
      const li = el('li');
      const label = el('span', 'purpose-label', purpose.label);
      label.setAttribute('data-t', '');
      li.append(label);
      if (tcf.answered) {
        const state = purpose.allowed ? 'allowed' : purpose.legitimateInterest ? 'on without asking' : 'refused';
        const badge = el('span', `purpose-state${state === 'refused' ? '' : ' on'}`, state);
        badge.setAttribute('data-t', '');
        li.append(badge);
      }
      const explain = el('span', 'item-desc', purpose.explain);
      explain.setAttribute('data-t', '');
      li.append(explain);
      return li;
    }),
  );
}

/** Start the banner finder in the page (does nothing if it is already running there). */
async function startBannerFinder(tab) {
  if (lookingAt !== `${tab.id}:${tab.url}`) {
    lookingAt = `${tab.id}:${tab.url}`;
    lookingSince = Date.now();
    clearTimeout(lookTimer);
    lookTimer = setTimeout(renderBanner, LOOK_FOR_MS + 50);
  }
  try {
    // All frames we are allowed into: with one-tab access that is the page itself
    // and frames from the same address.
    await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['build/decline.js'] });
  } catch {}
}

$('decline').addEventListener('click', async () => {
  if (shownTabId === null) return;
  $('decline').hidden = true;
  $('banner-status').textContent = 'Declining…';
  // Tell the frame holding the banner, then the page around it.
  if (declineFrame !== 0) await chrome.tabs.sendMessage(shownTabId, { type: 'optOut' }, { frameId: declineFrame }).catch(() => {});
  await chrome.tabs.sendMessage(shownTabId, { type: 'optOut' }, { frameId: 0 }).catch(() => {});
});

$('reach').addEventListener('click', async () => {
  const tab = await currentTab();
  if (!tab || !reachOrigins.length) return;
  // Chrome shows its own prompt naming these addresses; the user can refuse.
  const granted = await chrome.permissions.request({ origins: reachOrigins.map((o) => `${o}/*`) }).catch(() => false);
  if (!granted) {
    $('reach-text').textContent = 'Access was not allowed, so the banner could not be declined. You can answer it yourself on the page, or press the button to try again.';
    localise($('reach-box'));
    return;
  }
  await chrome.runtime.sendMessage({ type: 'reachBanner', tabId: tab.id });
  lookingSince = Date.now();
  clearTimeout(lookTimer);
  lookTimer = setTimeout(renderBanner, LOOK_FOR_MS + 50);
  await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['build/decline.js'] }).catch(() => {});
});

// "Decline automatically on every site": needs the user's permission for all sites.
const ALL_SITES = { origins: ['<all_urls>'] };
$('auto').checked = Boolean((await chrome.storage.local.get('autoDecline')).autoDecline) && (await chrome.permissions.contains(ALL_SITES));
$('auto').addEventListener('change', async () => {
  const wanted = $('auto').checked;
  // Chrome shows its own permission prompt here; the user can still say no.
  const granted = wanted ? await chrome.permissions.request(ALL_SITES).catch(() => false) : false;
  await chrome.storage.local.set({ autoDecline: wanted && granted });
  if (!wanted) await chrome.permissions.remove(ALL_SITES).catch(() => {});
  const { on } = await chrome.runtime.sendMessage({ type: 'applyAutoDecline' });
  $('auto').checked = on;
});

chrome.storage.session.onChanged.addListener((changes) => {
  if (shownTabId === null || !changes[bannerKey(shownTabId)]) return;
  renderBanner();
  // After a decision the stored cookies and the framework's answer may have changed.
  const now = changes[bannerKey(shownTabId)].newValue;
  if (now?.lifecycle === 'done' && changes[bannerKey(shownTabId)].oldValue?.lifecycle !== 'done') {
    // Sites take a moment to write their cookies and record the answer, so look twice.
    setTimeout(analyse, 600);
    setTimeout(analyse, 3500);
  }
});

// ---- The privacy policy ----

const POLICY_CACHE_DAYS = 14;
let policy = null; // { url, sameOrigin } for the tab being shown
let thisPage = null; // the page itself, for "Explain this page"
let shownPolicyPage = ''; // the page the policy section was last worked out for

const inPage = async (tab, func, args = []) => {
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args });
  return result;
};

function showPolicyResult(result) {
  $('policy-result').hidden = false;

  // At a glance. Tiles show "…" until the model has answered them.
  $('policy-tiles').replaceChildren(
    ...tiles(result.glance).map((tile) => {
      const box = el('div', `tile ${result.glance ? tile.tone : 'pending'}`);
      box.append(result.glance ? mark(el('span', 'answer', tile.answer)) : el('span', 'answer', '…'), mark(el('span', 'question', tile.label)));
      return box;
    }),
  );
  $('policy-tiles').hidden = result.glance === null; // null = this device cannot answer them
  $('policy-glance-note').hidden = !result.glanceNote;
  $('policy-glance-note').textContent = result.glanceNote ?? '';
  $('policy-kept').hidden = !result.glance?.retention;
  $('policy-kept').textContent = result.glance?.retention ? `Kept for: ${result.glance.retention}` : '';
  const mentions = result.mentions ?? [];
  $('policy-collects').hidden = !mentions.length;
  $('policy-chips').replaceChildren(...mentions.map((label) => mark(el('span', 'chip', label))));

  $('policy-points').replaceChildren(...(result.points ?? []).map((point) => mark(el('li', '', point))));

  const findings = [];
  for (const [topic, label] of Object.entries(TOPICS)) {
    for (const [i, finding] of (result.findings[topic] ?? []).entries()) {
      if (i === 0) findings.push(mark(el('p', 'finding-topic', label)));
      findings.push(mark(el('p', '', finding.answer)));
      findings.push(el('blockquote', '', `“${finding.quote}”`)); // the policy's own words: never translated
    }
  }
  if (!findings.length) findings.push(mark(el('p', 'note', result.findingsNote ?? 'The model found nothing it could back up with a quote.')));
  else if (result.findingsNote) findings.push(mark(el('p', 'note', result.findingsNote)));
  $('policy-findings').replaceChildren(...findings);

  $('policy-sections').replaceChildren(
    ...result.sections.map((section, index) => {
      const details = el('details');
      const summary = el('summary');
      summary.append(mark(el('span', 'label', section.title)));
      const body = mark(el('p', 'section-explained', section.explained ?? ''));
      details.append(summary, body);
      details.addEventListener('toggle', async () => {
        if (!details.open || body.dataset.en || body.textContent) return;
        body.textContent = 'Reading this section…';
        localise(details);
        try {
          body.textContent = await explainSection(section.text);
          result.sections[index].explained = body.textContent;
        } catch {
          body.textContent = 'This section could not be explained on this device.';
        }
        localise(details);
      });
      return details;
    }),
  );
}

/** Mark an element as translatable and return it. */
function mark(node) {
  node.setAttribute('data-t', '');
  return node;
}

async function findPolicy(tab) {
  policy = null;
  thisPage = null;
  $('explain-page').hidden = true;
  $('policy-result').hidden = true;
  $('policy-working').hidden = true;
  $('policy-url').textContent = '';
  $('policy-link').hidden = true;
  $('explain').hidden = true;

  let page;
  try {
    page = await inPage(tab, listLinks);
  } catch {
    $('policy-status').textContent = 'We could not look at this page for a privacy policy. Refresh the page and click the Agreewise icon again.';
    localise($('policy'));
    return;
  }
  if (looksLikePolicy(page.url, page.title)) policy = { url: page.url, sameOrigin: true };
  else [policy = null] = findPolicyLinks(page.links, page.url);

  thisPage = { url: page.url, sameOrigin: true };
  const ai = await showAiStatus();
  if (jobFor(policy?.url) || jobFor(thisPage.url)) return renderJobs(); // already asked for: show how it stands
  // Any page can be explained (terms, a licence, a contract), not only a linked policy.
  $('explain-page').hidden = !usable(ai.summarizer) || policy?.url === page.url;
  if (!policy) {
    $('policy-status').textContent = usable(ai.summarizer)
      ? 'We could not find a link to a privacy policy on this page. If this page itself is the text you want explained, use the button below.'
      : 'We could not find a link to a privacy policy on this page.';
    return;
  }
  $('policy-link').hidden = false;
  $('policy-url').textContent = policy.url;
  $('policy-url').href = policy.url;

  if (!policy.sameOrigin) {
    $('policy-status').textContent = 'This site keeps its privacy policy on another website. Open the link, then click the Agreewise icon there to have it explained.';
    return;
  }

  const { [`policy:${policy.url}`]: cached } = await chrome.storage.local.get(`policy:${policy.url}`);
  if (cached && Date.now() - cached.at < POLICY_CACHE_DAYS * 86_400_000) {
    $('policy-status').textContent = 'Explained earlier on this device.';
    showPolicyResult(cached);
    return;
  }

  if (!usable(ai.summarizer)) {
    $('policy-status').textContent = 'We found the privacy policy, but this device cannot run Chrome’s on-device AI, so we cannot summarise it here. Everything above still works.';
    return;
  }
  $('policy-status').textContent =
    ai.summarizer === 'available'
      ? 'We found the privacy policy. It will be read and explained on your device; nothing is sent anywhere.'
      : 'We found the privacy policy. The first time, Chrome needs to download its on-device AI model (a large, one-time download). After that nothing is sent anywhere.';
  $('explain').hidden = false;
}

/** One line saying what Chrome's on-device AI can do here. Not translated: it is for troubleshooting. */
async function showAiStatus() {
  const ai = await aiStatus();
  const word = { available: 'ready', downloadable: 'needs a one-time download', downloading: 'downloading', unavailable: 'not supported on this device', missing: 'not in this browser' };
  $('ai-status').textContent = `On-device AI: summaries ${word[ai.summarizer]}; detailed answers ${word[ai.prompt]}; translation ${word[ai.translator]}.`;
  return ai;
}

// ---- The queue ----
// Explaining is slow and the on-device model handles one text at a time, so
// requests line up. You can ask for several pages; each is read in turn, its
// result is kept, and it is shown whenever the panel is looking at that page.

const jobs = []; // { url, state: 'waiting' | 'working' | 'done' | 'failed', progress, started, sections, lang, result, error }
let models = null; // the on-device models, started once and shared by every job
let queueRunning = false;
let batchStarted = 0; // when the queue last went from idle to busy

const jobFor = (url) => jobs.find((job) => job.url === url);
const activeJob = (url) => {
  const job = jobFor(url);
  return job && (job.state === 'waiting' || job.state === 'working') ? job : null;
};
/** The text the policy section is about right now: the linked policy if it has a job, else this page, else the policy. */
const shownTarget = () => [policy, thisPage].find((t) => t && jobFor(t.url)) ?? policy ?? thisPage;

/** A short reason for a failed model step, for troubleshooting. */
const reason = (error) => (error?.name === 'TimeoutError' ? `no answer while ${error.step}` : `${error?.name || 'error'}${error?.message ? `: ${error.message}` : ''}`);

const failureText = (error) =>
  error.message === 'unreachable'
    ? `The site did not let us fetch that page${error.status ? ` (it answered with error ${error.status})` : ''}. Open the link yourself, then click the Agreewise icon there.`
    : error.message === 'empty'
      ? 'We opened that page but found no readable text on it. Some sites only build the text after the page loads: open the link yourself, wait for it to appear, then click the Agreewise icon there.'
      : error.message === 'unreadable'
        ? 'We could not read that page. Refresh it and click the Agreewise icon again.'
        : error.name === 'TimeoutError'
      ? `The on-device AI did not answer while ${error.step}. It may still be downloading its model in the background (this can take a long time on the first use), or this computer may not have enough memory. You can try again in a few minutes.`
      : `The on-device AI could not finish (${error.name || 'error'}${error.message ? `: ${error.message}` : ''}). You can try again.`;

const clockText = (since) => {
  const seconds = Math.floor((Date.now() - since) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};
setInterval(() => {
  const job = activeJob(shownTarget()?.url);
  if (job) $('policy-elapsed').textContent = clockText(job.started);
}, 1000);

/** Draw the policy section from the job (if any) for the page being shown, and the list of everything queued. */
function renderJobs() {
  const target = shownTarget();
  const job = target && jobFor(target.url);

  if (job) {
    $('policy-link').hidden = false;
    $('policy-url').textContent = job.url;
    $('policy-url').href = job.url;
    const busy = job.state === 'waiting' || job.state === 'working';
    $('policy-working').hidden = !busy;
    $('explain').hidden = busy || job.state === 'done' || target !== policy;
    $('explain-page').hidden = busy || job.state === 'done' || target === policy;
    if (busy) {
      const ahead = jobs.filter((j) => j.state === 'waiting' || j.state === 'working').indexOf(job);
      $('policy-progress').textContent = job.state === 'working' ? job.progress : ahead === 1 ? 'Waiting in line: 1 text ahead of this one' : `Waiting in line: ${ahead} texts ahead of this one`;
      $('policy-elapsed').textContent = clockText(job.started);
      $('policy-status').textContent = 'Being read and explained on your device. You can carry on browsing; the result is kept for this page.';
    } else if (job.state === 'failed') {
      $('policy-status').textContent = failureText(job.error);
    } else {
      $('policy-status').textContent = job.result.language === 'en' ? 'Read and explained on your device.' : 'Read and explained on your device. The text was translated first, so quotes are translations.';
    }
    if (job.result) showPolicyResult(job.result);
    else $('policy-result').hidden = true;
  }

  // The line-up: shown while anything is waiting or being read, with what finished in this run.
  const busyNow = jobs.some((j) => j.state === 'waiting' || j.state === 'working');
  const listed = jobs.filter((j) => j.state === 'waiting' || j.state === 'working' || j.finishedAt >= batchStarted);
  $('policy-queue').hidden = !busyNow || listed.length < 2;
  $('policy-queue-list').replaceChildren(
    ...listed.map((j) => {
      const li = el('li');
      const where = new URL(j.url);
      li.append(el('span', 'queue-url', where.hostname + where.pathname), mark(el('span', `queue-state ${j.state}`, { waiting: 'waiting', working: 'working now', done: 'done', failed: 'could not finish' }[j.state])));
      return li;
    }),
  );
  localise($('policy'));
}

/** Read one queued text with the on-device models. */
async function runJob(job) {
  job.state = 'working';
  const progress = (text) => {
    job.progress = text;
    renderJobs();
  };
  const onDownload = (fraction) => progress(`Downloading the on-device model: ${Math.round(fraction * 100)}%`);
  try {
    let sections = job.sections;
    // The on-device model works best in English, so other languages are translated first.
    progress('Checking the language');
    const language = await detectLanguage(sections.map((s) => s.text).join('\n'), job.lang);
    if (language !== 'en') {
      const translated = [];
      for (const [i, section] of sections.entries()) {
        progress(`Translating the text, section ${i + 1} of ${sections.length}`);
        translated.push({ title: await translate(section.title, language, 'en', onDownload), text: await translate(section.text, language, 'en', onDownload) });
      }
      sections = translated;
    }
    const text = sections.map((s) => `${s.title}\n${s.text}`).join('\n');

    // The kinds of data named in the text need no AI, so they are shown at once.
    job.result = { at: Date.now(), url: job.url, language, mentions: dataTypesMentioned(text), points: [], findings: {}, sections };
    progress('Waiting for the summary model');
    const { points, digest } = await summarise(text, { onProgress: progress, onDownload, models });
    job.result.points = points;
    renderJobs();

    // The yes/no tiles: one quick question round over the summary.
    if (models.session) {
      progress('Filling in the overview');
      try {
        job.result.glance = await glance(`${points.join('\n')}\n${digest}`.slice(0, 5000), { models });
      } catch (error) {
        job.result.glance = null;
        job.result.glanceNote = `The quick overview could not be filled in (${reason(error)}). The summary below is still complete.`;
      }
    } else {
      job.result.glance = null;
      job.result.glanceNote = 'The quick overview needs a part of Chrome’s on-device AI that this computer does not have. The summary below is still complete.';
    }
    renderJobs();

    if (models.session) {
      try {
        job.result.findings = await answerQuestions(text, {
          onProgress: progress,
          onDownload,
          models,
          onFindings: (soFar) => {
            job.result.findings = soFar;
            renderJobs();
          },
        });
        if (job.result.findings.skipped) job.result.findingsNote = `${job.result.findings.skipped} part(s) of the text could not be checked, so some details may be missing.`;
      } catch (error) {
        // The summary above still stands; say why the details are missing.
        job.result.findingsNote = `The detailed answers could not be produced (${reason(error)}).`;
      }
    } else {
      job.result.findingsNote = 'Detailed answers need a part of Chrome’s on-device AI that this computer does not have.';
    }
    await chrome.storage.local.set({ [`policy:${job.url}`]: job.result }).catch(() => {});
    job.state = 'done';
  } catch (error) {
    job.state = 'failed';
    job.error = error;
    if (error.name === 'TimeoutError' || error.name === 'NotAllowedError') models = null; // start them afresh on the next click
  }
  job.sections = null; // the full text is no longer needed
  job.finishedAt = Date.now();
  renderJobs();
}

async function runQueue() {
  if (queueRunning) return;
  queueRunning = true;
  batchStarted = Date.now();
  try {
    for (let job; (job = jobs.find((j) => j.state === 'waiting' && j.sections)); ) await runJob(job);
  } finally {
    queueRunning = false;
    showAiStatus();
  }
}

/** A click on an "explain" button: add that text to the queue. */
async function explainPolicy(target = policy) {
  if (!target) return;
  if (activeJob(target.url)) return renderJobs(); // already in the queue: just show where it stands

  // Everything up to the first "await" runs in the same instant as the click.
  // Chrome only lets a model download begin while the click still counts as
  // "just happened", so the models are started here.
  let startError = null;
  try {
    models ??= startModels(() => {});
  } catch (error) {
    startError = error;
  }
  const old = jobs.indexOf(jobFor(target.url));
  if (old >= 0) jobs.splice(old, 1); // asking again after a failure or an earlier result
  const job = { url: target.url, state: 'waiting', progress: 'Fetching the text', started: Date.now(), sections: null };
  jobs.push(job);
  renderJobs();

  // Read the page's text now, while the panel still has access to this tab.
  try {
    if (startError) throw startError;
    const tab = await currentTab();
    if (!tab) throw new Error('unreadable');
    const page = await inPage(tab, extractPolicy, [target.url]);
    if (page?.error === 'fetch-failed') throw Object.assign(new Error('unreachable'), { status: page.status });
    if (!page || page.error) throw new Error('unreadable');
    const sections = page.blocks?.length ? splitSections(page.blocks) : [];
    if (!sections.length) throw new Error('empty');
    job.sections = sections;
    job.lang = page.lang;
  } catch (error) {
    job.state = 'failed';
    job.error = error;
  }
  renderJobs();
  runQueue();
}

$('explain').addEventListener('click', () => explainPolicy(policy));
$('explain-page').addEventListener('click', () => explainPolicy(thisPage));

// ---- Language ----

for (const [code, name] of Object.entries(LANGUAGES)) $('language').append(new Option(name, code));
$('language').addEventListener('change', async () => {
  // Choosing a language is a click, which Chrome requires before it downloads a language model.
  await chrome.storage.local.set({ language: $('language').value });
  await setLanguage($('language').value);
  localise();
});
await setLanguage((await chrome.storage.local.get('language')).language ?? defaultLanguage());
$('language').value = currentLanguage();

async function analyse() {
  const tab = await currentTab();
  if (!tab) return;
  const raw = await readStored(tab);
  if (!raw) {
    shownTabId = null;
    showNoAccess('Click the Agreewise icon in the toolbar while you are on a website, and it will explain that site here.');
    return;
  }

  const origin = new URL(raw.url).origin;
  $('no-access').hidden = true;
  $('report').hidden = false;
  $('site').textContent = new URL(raw.url).hostname;
  renderBreaches(new URL(raw.url).hostname);

  const items = explainItems(raw, match);

  // The first look at a site in a tab is the baseline; later looks are compared with it.
  const baselineKey = `baseline:${tab.id}:${origin}`;
  let { [baselineKey]: baseline } = await chrome.storage.session.get(baselineKey);
  const firstLook = !baseline;
  if (firstLook) {
    baseline = items.map(itemKey);
    await chrome.storage.session.set({ [baselineKey]: baseline });
  }
  const added = newSince(items, baseline);

  renderStored(items, added);
  $('stored-new').hidden = firstLook;
  $('stored-new').textContent = summariseNew(added);

  // An answer given on an earlier visit: say so, and offer to take it back.
  const record = readConsentRecord(raw.consent ?? {});
  $('answered-box').hidden = !record;
  $('answered').textContent = summariseConsentRecord(record);

  shownTabId = tab.id;
  await startBannerFinder(tab);
  await Promise.all([renderBanner(), renderTcf(tab)]);
  // Look for the policy again, unless this page's explanation is on screen or being written.
  const pageKeyOf = (url) => url.split('#')[0];
  // Leave the section alone while it shows this same page's result or progress.
  const keep = shownPolicyPage === pageKeyOf(raw.url) && (!$('policy-result').hidden || !$('policy-working').hidden);
  if (!keep) {
    await findPolicy(tab);
    shownPolicyPage = pageKeyOf(raw.url);
  }
  localise();
}

$('recheck').addEventListener('click', analyse);
$('ask-again').addEventListener('click', async () => {
  const tab = await currentTab();
  if (!tab) return;
  // Deleting the site's record of the answer makes its banner appear again after a reload.
  const names = CONSENT_COOKIES.map((name) => ({ kind: 'cookie', name }));
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: removeStored, args: [removalRequest(names)] }).catch(() => {});
  for (const name of CONSENT_COOKIES) await chrome.cookies.remove({ url: tab.url, name }).catch(() => {});
  lookingAt = '';
  await chrome.tabs.reload(tab.id);
});
$('open-report').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('src/report/report.html') }));

// Look again when the toolbar icon is clicked, the user switches tab, or the page reloads.
chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === 'analyse') analyse();
});
chrome.tabs.onActivated.addListener(analyse);
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.status === 'complete' && tab.active) analyse();
});

analyse();

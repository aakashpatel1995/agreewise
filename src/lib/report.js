// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Builds the "who has been tracking me" report from the browser's whole
// cookie list. Pure functions: the page in src/report/ supplies the cookies.

const DAY = 86_400_000;

// Cookies that keep you signed in. The cookie database files some of these
// under advertising, but removing them would sign you out, so they are never
// counted as tracking and never removed by the report.
const SIGN_IN = /^(__Secure-|__Host-)?([13]P)?(SID|HSID|SSID|APISID|SAPISID|LSID|OSID|SIDCC|SIDTS|PSID|PSIDTS|PSIDCC|PAPISID)$|^(ACCOUNT_CHOOSER|c_user|xs|li_at|auth_token|ct0|sessionid|session_id|JSESSIONID|PHPSESSID|connect\.sid)$/i;

const TRACKING_CATEGORIES = new Set(['Marketing', 'Analytics', 'Advertising', 'Social', 'Session replay']);
const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu', 'ne', 'or']);

/** "news.example.co.uk" -> "example.co.uk". A simple rule, good enough for grouping. */
export function siteOf(host) {
  const labels = host.replace(/^\./, '').split('.');
  if (labels.length <= 2) return labels.join('.');
  const keep = labels.at(-1).length === 2 && SECOND_LEVEL.has(labels.at(-2)) ? 3 : 2;
  return labels.slice(-keep).join('.');
}

/** domain -> { company, category } from data/trackers.json ({ company: { category: [domains] } }). */
export function trackerIndex(trackers) {
  const index = new Map();
  for (const [company, categories] of Object.entries(trackers ?? {})) {
    for (const [category, domains] of Object.entries(categories)) for (const domain of domains) index.set(domain, { company, category });
  }
  return (host) => {
    const labels = host.replace(/^\./, '').split('.');
    for (let i = 0; i < labels.length - 1; i++) {
      const hit = index.get(labels.slice(i).join('.'));
      if (hit) return hit;
    }
    return null;
  };
}

/**
 * @param cookies   chrome.cookies.getAll({}) result
 * @param match     createMatcher() from cookie-db.js (by cookie name)
 * @param byDomain  trackerIndex() (by the cookie's domain), used when the name is unknown
 * @returns { total, sites, tracking, trackingSites, companies: [...] }
 *   company = { company, cookies: [chrome cookie], sites, advertising, firstSeen, keptUntil, examples: [{ name, description }] }
 */
export function buildReport(cookies, match, byDomain = () => null) {
  const companies = new Map();
  const trackingSites = new Set();
  let tracking = 0;
  for (const cookie of cookies) {
    if (SIGN_IN.test(cookie.name)) continue;
    const byName = match(cookie.name);
    const info = byName && TRACKING_CATEGORIES.has(byName.category) ? byName : byDomain(cookie.domain);
    if (!info || !TRACKING_CATEGORIES.has(info.category)) continue;
    tracking++;
    const site = siteOf(cookie.domain);
    trackingSites.add(site);
    const name = info.company || byDomain(cookie.domain)?.company || 'Other trackers';
    const entry = companies.get(name) ?? { company: name, cookies: [], sites: new Set(), advertising: 0, keptUntil: 0, examples: new Map() };
    entry.cookies.push(cookie);
    entry.sites.add(site);
    if (info.category !== 'Analytics') entry.advertising++;
    entry.keptUntil = Math.max(entry.keptUntil, (cookie.expirationDate ?? 0) * 1000);
    if (info.description && entry.examples.size < 3) entry.examples.set(cookie.name, info.description);
    companies.set(name, entry);
  }
  return {
    total: cookies.length,
    sites: new Set(cookies.map((c) => siteOf(c.domain))).size,
    tracking,
    trackingSites: trackingSites.size,
    companies: [...companies.values()]
      .map((c) => ({ ...c, sites: c.sites.size, examples: [...c.examples].map(([name, description]) => ({ name, description })) }))
      .sort((a, b) => b.sites - a.sites || b.cookies.length - a.cookies.length),
  };
}

/** What to remember about a report, to compare with next time. Names and counts only. */
export function snapshot(report, now = Date.now()) {
  return { at: now, tracking: report.tracking, companies: Object.fromEntries(report.companies.map((c) => [c.company, c.cookies.length])) };
}

/**
 * Compare with the previous snapshot.
 * @returns null if there is none, else { days, still: [names], fresh: [names], gone: [names], firstSeen: { company: time } }
 */
export function compareWithLast(report, history) {
  const last = history?.at(-1);
  if (!last) return null;
  const now = new Set(report.companies.map((c) => c.company));
  const before = new Set(Object.keys(last.companies));
  return {
    days: Math.max(0, Math.round((Date.now() - last.at) / DAY)),
    still: [...now].filter((c) => before.has(c)),
    fresh: [...now].filter((c) => !before.has(c)),
    gone: [...before].filter((c) => !now.has(c)),
  };
}

/** For each company, the first time any of our checks saw it. Chrome does not tell extensions when a cookie was set. */
export function firstSeen(company, history, now = Date.now()) {
  const first = history?.find((snap) => Object.hasOwn(snap.companies, company));
  return first ? first.at : now;
}

export function summariseComparison(diff) {
  if (!diff) return 'This is your first check. Come back later to see who is still tracking you.';
  const when = diff.days === 0 ? 'earlier today' : diff.days === 1 ? 'yesterday' : `${diff.days} days ago`;
  const parts = [`${diff.still.length} still tracking you`, `${diff.fresh.length} new`, `${diff.gone.length} gone`];
  return `Since your last check ${when}: ${parts.join(', ')}.`;
}

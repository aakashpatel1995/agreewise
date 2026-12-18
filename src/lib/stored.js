// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Turns the raw list of what a site stores into the grouped, explained view
// the panel shows. Pure functions: no browser APIs, so they are easy to test.

export const CATEGORY_ORDER = ['Marketing', 'Analytics', 'Personalization', 'Functional', 'Security', 'Unknown'];

// Our own plain-language explanation of each category.
export const CATEGORY_INFO = {
  Marketing: {
    label: 'Advertising and tracking',
    explain: 'Follows what you look at so adverts can be aimed at you, on this site and on others.',
  },
  Analytics: {
    label: 'Measuring visitors',
    explain: 'Counts visits and records how people use the site. Usually run by another company.',
  },
  Personalization: {
    label: 'Remembering preferences',
    explain: 'Remembers choices you made, such as language or region.',
  },
  Functional: {
    label: 'Making the site work',
    explain: 'Needed for basics such as staying signed in or keeping items in your basket.',
  },
  Security: {
    label: 'Security',
    explain: 'Protects the site and your account, for example against fake sign-ins.',
  },
  Unknown: {
    label: 'Purpose unknown',
    explain: 'Not in our database. The site has not told us what these are for.',
  },
};

const KIND_LABEL = {
  cookie: 'Cookie',
  local: 'Saved in browser storage',
  session: 'Saved until you close the tab',
  indexeddb: 'Browser database',
};

/** "13 months", "3 days", "until you close the browser". */
export function describeLifetime(expires, now = Date.now()) {
  if (!expires) return 'until you close the browser';
  const days = (expires - now) / 86_400_000;
  if (days < 0) return 'expired';
  if (days < 1) return 'less than a day';
  if (days < 60) return `${Math.round(days)} day${Math.round(days) === 1 ? '' : 's'}`;
  if (days < 730) return `${Math.round(days / 30.4)} months`;
  return `${Math.round(days / 365)} years`;
}

/** Stable identity of one stored thing, used to compare before and after. */
export const itemKey = (item) => `${item.kind}:${item.domain ?? ''}:${item.name}`;

/**
 * @param raw      { cookies: [{name, domain, expires, httpOnly}], local: [names], session: [names], idb: [names] }
 * @param match    the function from createMatcher()
 * @returns a flat list of explained items
 */
export function explainItems(raw, match, now = Date.now()) {
  const items = [];
  const add = (kind, name, extra = {}) => {
    const info = match(name);
    items.push({
      kind,
      kindLabel: KIND_LABEL[kind],
      name,
      category: info?.category ?? 'Unknown',
      company: info?.company ?? '',
      description: info?.description ?? '',
      ...extra,
    });
  };
  for (const c of raw.cookies ?? []) {
    add('cookie', c.name, {
      domain: c.domain ?? '',
      lifetime: describeLifetime(c.expires, now),
      // Days until the browser deletes it; 0 for cookies that go when the browser closes.
      days: c.expires ? Math.max(0, (c.expires - now) / 86_400_000) : 0,
      httpOnly: Boolean(c.httpOnly),
    });
  }
  for (const name of raw.local ?? []) add('local', name, { lifetime: 'until you clear it' });
  for (const name of raw.session ?? []) add('session', name, { lifetime: 'until you close the tab' });
  for (const name of raw.idb ?? []) add('indexeddb', name, { lifetime: 'until you clear it' });
  return items;
}

/** Group items by category, in display order, skipping empty categories. */
export function groupByCategory(items) {
  return CATEGORY_ORDER.map((category) => ({
    category,
    ...CATEGORY_INFO[category],
    items: items.filter((item) => item.category === category),
  })).filter((group) => group.items.length);
}

/** Items present now that were not in the earlier snapshot (a list of itemKey strings). */
export function newSince(items, baselineKeys) {
  const before = new Set(baselineKeys);
  return items.filter((item) => !before.has(itemKey(item)));
}

/** "14 new since you opened this panel: 9 advertising and tracking, 5 measuring visitors." */
export function summariseNew(added) {
  if (!added.length) return 'Nothing new has been stored since you opened this panel.';
  const parts = groupByCategory(added).map((g) => `${g.items.length} ${g.label.toLowerCase()}`);
  return `${added.length} new since you opened this panel: ${parts.join(', ')}.`;
}

/**
 * How long the site keeps things on this device, in one or two sentences.
 * Cookies carry an expiry date set by the site; browser storage has none and
 * stays until someone clears it.
 */
export function summariseRetention(items) {
  if (!items.length) return '';
  const cookies = items.filter((item) => item.kind === 'cookie');
  const forever = items.filter((item) => item.kind === 'local' || item.kind === 'indexeddb').length;
  const parts = [];
  const longest = cookies.reduce((best, item) => (item.days > (best?.days ?? 0) ? item : best), null);
  if (longest) parts.push(`The longest-lived cookie (${longest.name}) is kept for ${longest.lifetime}.`);
  const overYear = cookies.filter((item) => item.days > 365).length;
  const overMonth = cookies.filter((item) => item.days > 31 && item.days <= 365).length;
  const counts = [];
  if (overYear) counts.push(`${overYear} for more than a year`);
  if (overMonth) counts.push(`${overMonth} for more than a month`);
  if (forever) counts.push(`${forever} with no end date, until you remove them`);
  if (counts.length) parts.push(`Kept: ${counts.join(', ')}.`);
  return parts.join(' ');
}

/** The items a "remove tracking" click should delete. */
export const isTracking = (item) => item.category === 'Marketing' || item.category === 'Analytics';

/** Shape a list of items for src/inject/collect.js removeStored(). */
export function removalRequest(items) {
  const names = (kind) => items.filter((item) => item.kind === kind).map((item) => item.name);
  return { cookies: names('cookie'), local: names('local'), session: names('session'), idb: names('indexeddb') };
}

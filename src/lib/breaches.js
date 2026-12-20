// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Known data breaches of the site being looked at, from the bundled list
// (data/breaches.json, compiled from Have I Been Pwned). Pure functions: the
// comparison happens on the device and no lookup is sent anywhere.

/**
 * Breaches recorded for a hostname. "mail.example.com" also matches a breach
 * listed for "example.com". Returns { domain, breaches } or null.
 */
export function findBreaches(hostname, data) {
  const labels = String(hostname || '').toLowerCase().replace(/\.$/, '').split('.').filter(Boolean);
  // Try the full name first, then drop labels from the left, never going below two labels.
  for (let i = 0; i <= labels.length - 2; i += 1) {
    const domain = labels.slice(i).join('.');
    const breaches = data?.byDomain?.[domain];
    if (breaches?.length) return { domain, breaches };
  }
  return null;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2013-10-04" -> "October 2013". */
export function breachMonth(date) {
  const [year, month] = String(date).split('-').map(Number);
  return MONTHS[month - 1] ? `${MONTHS[month - 1]} ${year}` : String(year || '');
}

/** 152445165 -> "152 million", 4300 -> "4,300". */
export function roughCount(n) {
  if (!(n > 0)) return '';
  if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace(/\.0$/, '')} billion`;
  if (n >= 1e6) return `${n >= 1e7 ? Math.round(n / 1e6) : (n / 1e6).toFixed(1).replace(/\.0$/, '')} million`;
  return n.toLocaleString('en-US');
}

/** One breach in plain words: { when, what, leaked }. */
export function describeBreach(breach) {
  const count = roughCount(breach.accounts);
  return {
    when: breachMonth(breach.date),
    what: `${count ? `${count} accounts were affected` : 'The number of accounts affected is not known'}${breach.unverified ? ' (this breach has not been confirmed)' : ''}.`,
    leaked: (breach.data ?? []).join(', '),
  };
}

/** The headline for a site's breaches. */
export function summariseBreaches(found) {
  if (!found) return '';
  const n = found.breaches.length;
  const latest = breachMonth(found.breaches[0].date);
  return n === 1 ? `${found.domain} had a known data breach in ${latest}.` : `${found.domain} has had ${n} known data breaches, the latest in ${latest}.`;
}

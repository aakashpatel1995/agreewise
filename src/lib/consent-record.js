// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Reads the record a site keeps of the answer you already gave to its cookie
// banner. The common banner tools store that answer in a cookie of their own;
// these are the only cookies whose contents Agreewise reads.

// Cookie names that hold a consent answer. Used to read them, and to forget
// them when you want the site to ask again.
export const CONSENT_COOKIES = [
  'OptanonConsent', 'OptanonAlertBoxClosed', // OneTrust
  'CookieConsent', // Cookiebot
  'cookieyes-consent', // CookieYes
  'cc_cookie', // cookieconsent (open source)
  'euconsent-v2', 'eupubconsent-v2', 'consentUUID', 'didomi_token', 'usprivacy', // standard framework and others
];

const decode = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};
const validDate = (value) => {
  const time = new Date(value).getTime();
  return Number.isFinite(time) && time > 0 ? time : null;
};

const ONETRUST_GROUPS = { C0001: 'Making the site work', C0002: 'Measuring visitors', C0003: 'Remembering preferences', C0004: 'Advertising and tracking', C0005: 'Social media' };
const NAMED = {
  necessary: 'Making the site work', functional: 'Remembering preferences', preferences: 'Remembering preferences',
  statistics: 'Measuring visitors', analytics: 'Measuring visitors', performance: 'Measuring visitors',
  marketing: 'Advertising and tracking', advertisement: 'Advertising and tracking', targeting: 'Advertising and tracking',
};

/**
 * @param cookies  { name: value } for the names in CONSENT_COOKIES that exist
 * @returns null if no answer is recorded, else
 *   { tool, answeredAt: ms | null, choices: [{ label, allowed }] }  (choices may be empty)
 */
export function readConsentRecord(cookies) {
  const merge = (pairs) => {
    // Several of a tool's categories can map to one of our labels; allowed if any is.
    const byLabel = new Map();
    for (const [label, allowed] of pairs) byLabel.set(label, byLabel.get(label) || allowed);
    return [...byLabel].map(([label, allowed]) => ({ label, allowed }));
  };

  if (cookies.OptanonAlertBoxClosed || /(^|&)groups=/.test(decode(cookies.OptanonConsent ?? ''))) {
    const groups = new URLSearchParams(cookies.OptanonConsent ?? '').get('groups') ?? '';
    const pairs = groups.split(',').map((g) => g.split(':')).filter(([id]) => ONETRUST_GROUPS[id]).map(([id, on]) => [ONETRUST_GROUPS[id], on === '1']);
    // Without "AlertBoxClosed" the banner has not been answered yet; the groups are only defaults.
    if (!cookies.OptanonAlertBoxClosed) return null;
    return { tool: 'OneTrust', answeredAt: validDate(decode(cookies.OptanonAlertBoxClosed)), choices: merge(pairs) };
  }

  if (cookies.CookieConsent) {
    const value = decode(cookies.CookieConsent);
    const pairs = [...value.matchAll(/(necessary|preferences|statistics|marketing):(true|false)/g)].map(([, key, on]) => [NAMED[key], on === 'true']);
    const utc = value.match(/utc:(\d{10,})/);
    if (pairs.length) return { tool: 'Cookiebot', answeredAt: utc ? Number(utc[1]) : null, choices: merge(pairs) };
  }

  if (cookies['cookieyes-consent']) {
    const value = decode(cookies['cookieyes-consent']);
    if (/consent:(yes|no)/.test(value)) {
      const pairs = [...value.matchAll(/(necessary|functional|analytics|performance|advertisement):(yes|no)/g)].map(([, key, on]) => [NAMED[key], on === 'yes']);
      return { tool: 'CookieYes', answeredAt: null, choices: merge(pairs) };
    }
  }

  if (cookies.cc_cookie) {
    try {
      const data = JSON.parse(decode(cookies.cc_cookie));
      const accepted = new Set(data.categories ?? data.level ?? []);
      const pairs = ['necessary', 'analytics', 'marketing'].map((key) => [NAMED[key], accepted.has(key) || (key === 'marketing' && (accepted.has('ads') || accepted.has('targeting')))]);
      return { tool: 'cookieconsent', answeredAt: validDate(data.consentTimestamp ?? data.consent_date), choices: merge(pairs) };
    } catch {
      return { tool: 'cookieconsent', answeredAt: null, choices: [] };
    }
  }

  const other = ['euconsent-v2', 'eupubconsent-v2', 'consentUUID', 'didomi_token'].find((name) => cookies[name]);
  return other ? { tool: '', answeredAt: null, choices: [] } : null;
}

/** One or two plain sentences about the answer already given. */
export function summariseConsentRecord(record, now = Date.now()) {
  if (!record) return '';
  let text = 'You have already answered this site’s cookie banner';
  if (record.answeredAt) {
    const days = Math.max(0, Math.floor((now - record.answeredAt) / 86_400_000));
    text += days === 0 ? ' today' : days === 1 ? ' yesterday' : ` ${days} days ago`;
  }
  text += '.';
  const allowed = record.choices.filter((c) => c.allowed).map((c) => c.label.toLowerCase());
  const refused = record.choices.filter((c) => !c.allowed).map((c) => c.label.toLowerCase());
  if (allowed.length) text += ` You allowed: ${allowed.join(', ')}.`;
  if (refused.length) text += ` You refused: ${refused.join(', ')}.`;
  if (!record.choices.length) text += ' The site keeps a record of your answer, but not in a form we can read here.';
  return text;
}

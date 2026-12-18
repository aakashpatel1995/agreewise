// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// The "at a glance" block: a few tiles and chips that can be read in seconds.
// Pure functions; the panel draws the result.

// Kinds of personal data, and the words that give them away in a policy.
// Found by plain text search, so it needs no AI and appears at once.
const DATA_TYPES = [
  ['Name', /\b(full name|first name|last name|your name)\b/i],
  ['Email address', /\be-?mail address(es)?\b/i],
  ['Phone number', /\b(phone|telephone|mobile) numbers?\b/i],
  ['Home address', /\b(postal|mailing|home|billing|delivery|shipping) address(es)?\b/i],
  ['Payment details', /\b(credit card|debit card|payment (card|details|information)|bank account)\b/i],
  ['IP address', /\bIP address(es)?\b/i],
  ['Location', /\b(geo-?location|precise location|location data|GPS)\b/i],
  ['Device details', /\b(device (identifier|id|information|type)|browser type|operating system|user agent)\b/i],
  ['Pages you visit', /\b(pages (you )?(visit|view)(ed)?|browsing (history|activity|behaviou?r)|clickstream|usage data)\b/i],
  ['Cookies', /\bcookies?\b/i],
  ['Photos or files', /\b(photos?|images?|videos?|files?) (you )?(upload|submit|post)/i],
  ['Contacts', /\b(contact list|address book|your contacts)\b/i],
  ['Messages', /\b(messages|communications|correspondence) (you )?(send|with us)/i],
  ['Health data', /\b(health|medical) (data|information|condition)/i],
  ['Biometrics', /\b(biometric|face (scan|recognition)|fingerprint)\b/i],
  ['Age or birth date', /\b(date of birth|birth ?date|your age)\b/i],
  ['Government ID', /\b(passport|driver'?s licen[cs]e|social security|national id)/i],
  ['Social media profile', /\b(social (media|network) (account|profile)|sign in with (google|facebook|apple))/i],
];

/** The kinds of data a text mentions, in the order above. */
export function dataTypesMentioned(text) {
  return DATA_TYPES.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}

// The yes/no questions shown as tiles. `bad` says which answer is the one to notice.
export const VERDICTS = {
  ads: { label: 'Used for advertising', bad: 'yes' },
  shared: { label: 'Shared with other companies', bad: 'yes' },
  sold: { label: 'Sold', bad: 'yes' },
  deletable: { label: 'You can ask to delete it', bad: 'no' },
};
const ANSWERS = new Set(['yes', 'no', 'not_stated']);

/** JSON Schema the on-device model must follow for the tiles. */
export const GLANCE_SCHEMA = {
  type: 'object',
  required: [...Object.keys(VERDICTS), 'retention'],
  additionalProperties: false,
  properties: {
    ...Object.fromEntries(Object.keys(VERDICTS).map((key) => [key, { type: 'string', enum: [...ANSWERS] }])),
    retention: { type: 'string' },
  },
};

/** Make whatever the model returned safe to show: unknown answers become "not stated". */
export function normaliseGlance(raw) {
  const verdicts = {};
  for (const key of Object.keys(VERDICTS)) verdicts[key] = ANSWERS.has(raw?.[key]) ? raw[key] : 'not_stated';
  let retention = typeof raw?.retention === 'string' ? raw.retention.trim() : '';
  if (/^(not[ _]stated|unknown|n\/a|none)\.?$/i.test(retention) || retention.length > 60) retention = '';
  return { verdicts, retention };
}

/** How one tile should look: { label, answer: 'Yes' | 'No' | 'Not stated', tone: 'warn' | 'ok' | 'muted' }. */
export function tiles(glance) {
  return Object.entries(VERDICTS).map(([key, { label, bad }]) => {
    const value = glance?.verdicts?.[key] ?? 'not_stated';
    return {
      label,
      answer: value === 'yes' ? 'Yes' : value === 'no' ? 'No' : 'Not stated',
      tone: value === 'not_stated' ? 'muted' : value === bad ? 'warn' : 'ok',
    };
  });
}

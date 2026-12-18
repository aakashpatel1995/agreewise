// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

import test from 'node:test';
import assert from 'node:assert/strict';
import { readConsentRecord, summariseConsentRecord } from '../../src/lib/consent-record.js';

const now = Date.parse('2026-12-18T12:00:00Z');

test('no record', () => {
  assert.equal(readConsentRecord({}), null);
  assert.equal(summariseConsentRecord(null), '');
  // OneTrust writes default groups before you answer; that is not an answer.
  assert.equal(readConsentRecord({ OptanonConsent: 'groups=C0001%3A1%2CC0004%3A1' }), null);
});

test('OneTrust: date and categories', () => {
  const record = readConsentRecord({
    OptanonAlertBoxClosed: '2026-12-15T09:00:00.000Z',
    OptanonConsent: 'isGpcEnabled=0&groups=C0001%3A1%2CC0002%3A1%2CC0004%3A0&version=202401',
  });
  assert.equal(record.tool, 'OneTrust');
  assert.equal(
    summariseConsentRecord(record, now),
    'You have already answered this site’s cookie banner 3 days ago. You allowed: making the site work, measuring visitors. You refused: advertising and tracking.',
  );
});

test('Cookiebot, CookieYes and cookieconsent', () => {
  const bot = readConsentRecord({ CookieConsent: "{stamp:%27x%27%2Cnecessary:true%2Cpreferences:false%2Cstatistics:false%2Cmarketing:true%2Cutc:1765972800000}" });
  assert.equal(bot.tool, 'Cookiebot');
  assert.deepEqual(bot.choices.filter((c) => c.allowed).map((c) => c.label), ['Making the site work', 'Advertising and tracking']);
  assert.equal(bot.answeredAt, 1765972800000);

  const yes = readConsentRecord({ 'cookieyes-consent': 'consentid:abc,consent:yes,action:yes,necessary:yes,functional:no,analytics:yes,performance:no,advertisement:no' });
  assert.equal(yes.choices.find((c) => c.label === 'Measuring visitors').allowed, true); // analytics yes, performance no
  assert.equal(yes.choices.find((c) => c.label === 'Advertising and tracking').allowed, false);

  const cc = readConsentRecord({ cc_cookie: encodeURIComponent(JSON.stringify({ categories: ['necessary'], consentTimestamp: '2026-12-18T08:00:00Z' })) });
  assert.match(summariseConsentRecord(cc, now), /today\. You allowed: making the site work\. You refused: measuring visitors, advertising and tracking\./);
});

test('a record we cannot read is still reported', () => {
  assert.match(summariseConsentRecord(readConsentRecord({ 'euconsent-v2': 'CPxyz' })), /keeps a record of your answer, but not in a form we can read/);
  assert.match(summariseConsentRecord(readConsentRecord({ cc_cookie: 'necessary' })), /already answered/);
});

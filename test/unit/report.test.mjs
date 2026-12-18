// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatcher } from '../../src/lib/cookie-db.js';
import { buildReport, compareWithLast, firstSeen, siteOf, snapshot, summariseComparison, trackerIndex } from '../../src/lib/report.js';

const match = createMatcher({
  categories: ['Functional', 'Security', 'Personalization', 'Analytics', 'Marketing'],
  exact: { _ga: [3, 'Google', 'ID used to identify users', ''], _fbp: [4, 'Facebook', 'Used for advertising', ''], SAPISID: [4, 'Google', 'x', ''], lang: [0, '', 'Language', ''] },
  prefix: {},
});
const byDomain = trackerIndex({ PubMatic: { Advertising: ['pubmatic.com'] }, Sentry: { 'Error monitoring': ['sentry.io'] } });
const cookie = (name, domain, days = 30) => ({ name, domain, path: '/', secure: true, expirationDate: Date.now() / 1000 + days * 86400 });

test('siteOf', () => {
  assert.equal(siteOf('.news.example.com'), 'example.com');
  assert.equal(siteOf('shop.example.co.uk'), 'example.co.uk');
  assert.equal(siteOf('google.co.in'), 'google.co.in');
  assert.equal(siteOf('localhost'), 'localhost');
});

test('buildReport groups trackers by company and never counts sign-in cookies', () => {
  const report = buildReport(
    [
      cookie('_ga', '.shop.com'), cookie('_ga', '.news.com'), cookie('_fbp', '.shop.com'),
      cookie('SAPISID', '.google.com'), cookie('__Secure-1PSID', '.google.com'), cookie('lang', '.shop.com'),
      cookie('KADUSERCOOKIE', '.pubmatic.com'), cookie('sentryid', '.sentry.io'), cookie('unknown', '.blog.org'),
    ],
    match,
    byDomain,
  );
  assert.equal(report.total, 9);
  assert.equal(report.tracking, 4);
  assert.equal(report.trackingSites, 3);
  assert.deepEqual(report.companies.map((c) => [c.company, c.cookies.length, c.sites]), [['Google', 2, 2], ['Facebook', 1, 1], ['PubMatic', 1, 1]]);
  assert.equal(report.companies[0].advertising, 0);
  assert.equal(report.companies[1].advertising, 1);
  assert.ok(!report.companies.flatMap((c) => c.cookies).some((c) => /SID/.test(c.name)));
});

test('comparison with the last check', () => {
  const first = buildReport([cookie('_ga', '.a.com'), cookie('_fbp', '.a.com')], match, byDomain);
  assert.equal(compareWithLast(first, []), null);
  assert.match(summariseComparison(null), /first check/);
  const history = [snapshot(first, Date.now() - 3 * 86_400_000)];
  const second = buildReport([cookie('_ga', '.a.com'), cookie('x', '.pubmatic.com')], match, byDomain);
  const diff = compareWithLast(second, history);
  assert.deepEqual([diff.still, diff.fresh, diff.gone], [['Google'], ['PubMatic'], ['Facebook']]);
  assert.equal(summariseComparison(diff), 'Since your last check 3 days ago: 1 still tracking you, 1 new, 1 gone.');
  assert.equal(firstSeen('Google', history), history[0].at);
  assert.equal(firstSeen('PubMatic', history, 42), 42);
});

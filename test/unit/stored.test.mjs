// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatcher } from '../../src/lib/cookie-db.js';
import { describeLifetime, explainItems, groupByCategory, isTracking, itemKey, newSince, removalRequest, summariseNew, summariseRetention } from '../../src/lib/stored.js';

const db = {
  categories: ['Functional', 'Security', 'Personalization', 'Analytics', 'Marketing'],
  exact: { _ga: [3, 'Google', 'ID used to identify users', '2 years'], _fbp: [4, 'Meta', 'Used for advertising', '3 months'] },
  prefix: { _ga_: [3, 'Google', 'Persists session state', '2 years'], _gat: [3, 'Google', 'Throttles requests', '1 minute'], _gat_gtag_: [3, 'Google', 'Throttles gtag', '1 minute'] },
};
const match = createMatcher(db);

test('exact names win, then the longest prefix', () => {
  assert.equal(match('_ga').description, 'ID used to identify users');
  assert.equal(match('_ga_ABC123').description, 'Persists session state');
  assert.equal(match('_gat_gtag_UA_1').description, 'Throttles gtag');
  assert.equal(match('_gat_x').description, 'Throttles requests');
  assert.equal(match('mystery'), null);
  assert.equal(match('constructor'), null); // not fooled by built-in property names
});

test('describeLifetime', () => {
  const now = 1_000_000_000_000;
  const day = 86_400_000;
  assert.equal(describeLifetime(null, now), 'until you close the browser');
  assert.equal(describeLifetime(now + day / 2, now), 'less than a day');
  assert.equal(describeLifetime(now + day, now), '1 day');
  assert.equal(describeLifetime(now + 30 * day, now), '30 days');
  assert.equal(describeLifetime(now + 395 * day, now), '13 months');
  assert.equal(describeLifetime(now + 1100 * day, now), '3 years');
});

test('items are explained, grouped in display order, and unknowns kept', () => {
  const items = explainItems({ cookies: [{ name: '_ga' }, { name: '_fbp' }, { name: 'mystery' }], local: ['cart'], session: [], idb: ['db1'] }, match);
  assert.equal(items.length, 5);
  const groups = groupByCategory(items);
  assert.deepEqual(groups.map((g) => [g.category, g.items.length]), [['Marketing', 1], ['Analytics', 1], ['Unknown', 3]]);
  assert.equal(items.find((i) => i.name === 'cart').kindLabel, 'Saved in browser storage');
});

test('new-since comparison and its summary', () => {
  const before = explainItems({ cookies: [{ name: 'mystery' }] }, match);
  const after = explainItems({ cookies: [{ name: 'mystery' }, { name: '_ga' }, { name: '_fbp' }] }, match);
  const added = newSince(after, before.map(itemKey));
  assert.deepEqual(added.map((i) => i.name), ['_ga', '_fbp']);
  assert.equal(summariseNew(added), '2 new since you opened this panel: 1 advertising and tracking, 1 measuring visitors.');
  assert.equal(summariseNew([]), 'Nothing new has been stored since you opened this panel.');
});

test('retention summary and removal request', () => {
  const now = 1_000_000_000_000;
  const day = 86_400_000;
  const items = explainItems(
    { cookies: [{ name: '_ga', expires: now + 395 * day }, { name: '_fbp', expires: now + 90 * day }, { name: 'sid' }], local: ['cart'], session: ['tmp'], idb: ['db1'] },
    match,
    now,
  );
  assert.equal(
    summariseRetention(items),
    'The longest-lived cookie (_ga) is kept for 13 months. Kept: 1 for more than a year, 1 for more than a month, 2 with no end date, until you remove them.',
  );
  assert.equal(summariseRetention([]), '');
  assert.deepEqual(removalRequest(items.filter(isTracking)), { cookies: ['_ga', '_fbp'], local: [], session: [], idb: [] });
  assert.deepEqual(removalRequest(items).local, ['cart']);
});

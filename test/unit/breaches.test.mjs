// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { breachMonth, describeBreach, findBreaches, roughCount, summariseBreaches } from '../../src/lib/breaches.js';

const data = {
  byDomain: {
    'example.com': [
      { title: 'Example', date: '2021-06-01', accounts: 1200000, data: ['Email addresses', 'Passwords'] },
      { title: 'Example (old)', date: '2013-10-04', accounts: 152445165, data: ['Email addresses'], unverified: true },
    ],
  },
};

test('findBreaches matches the site and its subdomains, and nothing else', () => {
  assert.equal(findBreaches('example.com', data).domain, 'example.com');
  assert.equal(findBreaches('www.example.com', data).breaches.length, 2);
  assert.equal(findBreaches('Mail.Shop.Example.com.', data).domain, 'example.com');
  assert.equal(findBreaches('notexample.com', data), null);
  assert.equal(findBreaches('example.com.evil.org', data), null);
  assert.equal(findBreaches('com', data), null);
  assert.equal(findBreaches('localhost', data), null);
  assert.equal(findBreaches('', data), null);
  assert.equal(findBreaches('example.com', undefined), null);
});

test('breaches are described in plain words', () => {
  assert.equal(breachMonth('2013-10-04'), 'October 2013');
  assert.equal(roughCount(152445165), '152 million');
  assert.equal(roughCount(1200000), '1.2 million');
  assert.equal(roughCount(4300), '4,300');
  assert.equal(roughCount(2500000000), '2.5 billion');
  assert.deepEqual(describeBreach(data.byDomain['example.com'][0]), { when: 'June 2021', what: '1.2 million accounts were affected.', leaked: 'Email addresses, Passwords' });
  assert.match(describeBreach(data.byDomain['example.com'][1]).what, /has not been confirmed/);
  assert.equal(summariseBreaches(findBreaches('example.com', data)), 'example.com has had 2 known data breaches, the latest in June 2021.');
  assert.equal(summariseBreaches({ domain: 'a.com', breaches: [{ date: '2019-05-01' }] }), 'a.com had a known data breach in May 2019.');
});

test('the bundled breach list is well formed', async () => {
  const bundled = JSON.parse(await readFile(new URL('../../data/breaches.json', import.meta.url), 'utf8'));
  const domains = Object.keys(bundled.byDomain);
  assert.ok(domains.length > 500, `only ${domains.length} sites`);
  assert.match(bundled.updated, /^\d{4}-\d{2}-\d{2}$/);
  for (const d of domains) assert.ok(d === d.toLowerCase() && d.includes('.') && !d.startsWith('www.'), d);
  const adobe = findBreaches('www.adobe.com', bundled);
  assert.ok(adobe && adobe.breaches[0].data.length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(adobe.breaches[0].date));
});

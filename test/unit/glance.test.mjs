// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

import test from 'node:test';
import assert from 'node:assert/strict';
import { dataTypesMentioned, normaliseGlance, tiles } from '../../src/lib/glance.js';

test('dataTypesMentioned finds the kinds of data a policy names', () => {
  const text = 'We collect your email address, IP address, browser type and the pages you visit using cookies. We do not collect payment details… except your credit card when you buy.';
  assert.deepEqual(dataTypesMentioned(text), ['Email address', 'Payment details', 'IP address', 'Device details', 'Pages you visit', 'Cookies']);
  assert.deepEqual(dataTypesMentioned('Nothing relevant here.'), []);
  assert.deepEqual(dataTypesMentioned('We may ship to your delivery address.'), ['Home address']);
});

test('normaliseGlance only lets known answers through', () => {
  const g = normaliseGlance({ ads: 'yes', shared: 'maybe', sold: 'no', retention: ' 2 years ' });
  assert.deepEqual(g.verdicts, { ads: 'yes', shared: 'not_stated', sold: 'no', deletable: 'not_stated' });
  assert.equal(g.retention, '2 years');
  assert.equal(normaliseGlance({ retention: 'Not stated.' }).retention, '');
  assert.equal(normaliseGlance(null).verdicts.ads, 'not_stated');
});

test('tiles: the worrying answer is flagged, whichever way round the question is', () => {
  const t = tiles(normaliseGlance({ ads: 'yes', shared: 'no', sold: 'not_stated', deletable: 'no' }));
  assert.deepEqual(t.map((x) => [x.answer, x.tone]), [['Yes', 'warn'], ['No', 'ok'], ['Not stated', 'muted'], ['No', 'warn']]);
  assert.equal(tiles(normaliseGlance({ deletable: 'yes' }))[3].tone, 'ok');
  assert.equal(tiles(undefined).length, 4);
});

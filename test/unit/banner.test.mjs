// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

import test from 'node:test';
import assert from 'node:assert/strict';
import { describeBanner, productName } from '../../src/lib/banner.js';
import { describeTcf, summariseTcf } from '../../src/lib/tcf.js';

test('productName tidies rule names', () => {
  assert.equal(productName('com_onetrust'), 'onetrust');
  assert.equal(productName('cookieconsent2-legacy'), 'cookieconsent2 legacy');
  assert.equal(productName('HEURISTIC'), '');
});

test('describeBanner covers each state', () => {
  assert.deepEqual(describeBanner(undefined), { text: 'Looking for a cookie banner…', canDecline: false });
  assert.equal(describeBanner({ lifecycle: 'nothingDetected' }).text, 'No cookie banner that we recognise on this page.');
  assert.equal(describeBanner({ lifecycle: 'cmpDetected', cmp: 'osano' }).canDecline, false);
  assert.equal(describeBanner({ lifecycle: 'started' }).text, 'Looking for a cookie banner…');
  assert.equal(describeBanner({ lifecycle: 'started' }, { gaveUp: true }).text, 'No cookie banner that we recognise on this page.');
  assert.equal(describeBanner({ lifecycle: 'openPopupDetected', popup: true }, { gaveUp: true }).canDecline, true);
  assert.equal(describeBanner({ lifecycle: 'openPopupDetected', cmp: 'osano', popup: true }).canDecline, true);
  assert.match(describeBanner({ lifecycle: 'done', cmp: 'osano', popup: true, result: true, clicked: true, verified: true }).text, /^Declined \(made by osano\)\. We checked/);
  assert.equal(describeBanner({ lifecycle: 'done', cmp: 'osano', popup: true, result: true, clicked: true }).text, 'Declined (made by osano).');
  // A banner that was only hidden must never be reported as declined.
  const hidden = describeBanner({ lifecycle: 'done', popup: true, result: true, clicked: false });
  assert.match(hidden.text, /was hidden, but we could not press/);
  assert.equal(hidden.hiddenOnly, true);
  assert.match(describeBanner({ lifecycle: 'started', wantDecline: true }).text, /Looking inside/);
  assert.match(describeBanner({ lifecycle: 'started', wantDecline: true }, { gaveUp: true }).text, /still could not reach/);
  assert.match(describeBanner({ lifecycle: 'done', popup: true, result: false }).text, /could not decline/);
});

test('describeTcf: no framework, unanswered, answered', () => {
  assert.equal(describeTcf(null), null);
  assert.equal(describeTcf({ present: false }), null);

  const open = describeTcf({ present: true, eventStatus: 'cmpuishown', vendorCount: 812 });
  assert.equal(open.answered, false);
  assert.equal(open.purposes.length, 11);
  assert.match(summariseTcf(open), /on behalf of 812 companies/);

  assert.match(summariseTcf(describeTcf({ present: true, eventStatus: 'tcloaded', gdprApplies: false })), /do not apply to your visit/);

  const answered = describeTcf({
    present: true,
    eventStatus: 'useractioncomplete',
    purposeConsents: { 1: true, 2: false },
    purposeLegitimateInterests: { 2: true, 7: true },
    vendorConsents: { 5: true, 6: false },
    vendorCount: 10,
  });
  assert.equal(answered.purposes[0].allowed, true);
  assert.equal(answered.purposes[1].legitimateInterest, true);
  assert.equal(
    summariseTcf(answered),
    'Your current answer allows 1 of 11 purposes and 1 of 10 companies. 2 more are switched on under "legitimate interest", which means without asking you. You can object to those in the banner\'s settings.',
  );
});

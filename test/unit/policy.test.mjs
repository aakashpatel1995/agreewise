// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

import test from 'node:test';
import assert from 'node:assert/strict';
import { checkFindings, chunkText, findPolicyLinks, looksLikePolicy, parseKeyPoints, splitSections, verifyQuote } from '../../src/lib/policy.js';

test('finds the policy link in several languages and ranks it first', () => {
  const page = 'https://shop.example/de/';
  const links = [
    { href: '/de/agb', text: 'AGB' },
    { href: '/de/cookies', text: 'Cookie-Einstellungen' },
    { href: '/de/datenschutz', text: 'Datenschutzerklärung' },
    { href: 'https://other.example/privacy', text: 'Privacy' },
    { href: 'javascript:void(0)', text: 'Privacy' },
  ];
  const found = findPolicyLinks(links, page);
  assert.equal(found[0].url, 'https://shop.example/de/datenschutz');
  assert.equal(found[0].sameOrigin, true);
  assert.equal(found[1].url, 'https://other.example/privacy');
  assert.equal(found.at(-1).url, 'https://shop.example/de/cookies');
  assert.equal(found.length, 3);

  assert.equal(findPolicyLinks([{ href: '/p', text: 'プライバシーポリシー' }], 'https://a.jp/')[0].url, 'https://a.jp/p');
  assert.deepEqual(findPolicyLinks([{ href: '/about', text: 'About' }], 'https://a.jp/'), []);
});

test('looksLikePolicy', () => {
  assert.equal(looksLikePolicy('https://a.com/legal/privacy-policy'), true);
  assert.equal(looksLikePolicy('https://a.com/x', 'Politique de confidentialité'), true);
  assert.equal(looksLikePolicy('https://a.com/products'), false);
  assert.equal(looksLikePolicy('https://github.com/someone/project/blob/main/LICENSE'), true);
  assert.equal(looksLikePolicy('https://a.com/terms-of-service'), true);
  assert.equal(looksLikePolicy('https://a.com/determination'), false); // "terms" inside another word
});

test('splitSections groups paragraphs under headings and drops empty ones', () => {
  const long = 'We collect your email address and the pages you visit on this site.';
  const sections = splitSections([
    { tag: 'h1', text: 'Privacy' },
    { tag: 'h2', text: 'What we collect' },
    { tag: 'p', text: long },
    { tag: 'li', text: 'Your name' },
    { tag: 'h2', text: 'Empty' },
    { tag: 'h2', text: 'Sharing' },
    { tag: 'p', text: long },
  ]);
  assert.deepEqual(sections.map((s) => s.title), ['What we collect', 'Sharing']);
  assert.equal(sections[0].text, `${long}\nYour name`);
});

test('chunkText keeps paragraphs whole and never exceeds the limit', () => {
  const para = 'word '.repeat(100).trim(); // 499 chars
  const chunks = chunkText([para, para, para].join('\n'), 1100);
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0], `${para}\n${para}`);
  const huge = chunkText('A sentence that repeats. '.repeat(400), 1000);
  assert.ok(huge.length > 5 && huge.every((c) => c.length <= 1000));
});

test('verifyQuote accepts real quotes and rejects invented ones', () => {
  const text = 'We keep your order history for seven years.\nWe don’t sell   your data.';
  assert.equal(verifyQuote('we keep your order history for seven years', text), true);
  assert.equal(verifyQuote("We don't sell your data.", text), true); // quote marks and spacing differ
  assert.equal(verifyQuote('We sell your data to anyone.', text), false);
  assert.equal(verifyQuote('We keep', text), false); // too short to prove anything
  assert.equal(verifyQuote(undefined, text), false);
});

test('checkFindings drops unknown topics, unproven answers and repeats', () => {
  const text = 'We keep your order history for seven years. We share your email address with advertising partners.';
  const out = checkFindings(
    [
      { topic: 'retention', answer: 'Orders are kept for seven years.', quote: 'We keep your order history for seven years.' },
      { topic: 'retention', answer: 'Again.', quote: 'We keep your order history for seven years.' },
      { topic: 'sold', answer: 'They sell everything.', quote: 'We sell all of your personal data.' },
      { topic: 'nonsense', answer: 'x', quote: 'We keep your order history for seven years.' },
      { topic: 'shared', answer: 'Email goes to advertisers.', quote: 'We share your email address with advertising partners.' },
    ],
    text,
  );
  assert.deepEqual(Object.keys(out), ['retention', 'shared']);
  assert.equal(out.retention.length, 1);
});

test('parseKeyPoints', () => {
  assert.deepEqual(parseKeyPoints('- One\n* Two\n\n• Three'), ['One', 'Two', 'Three']);
});

test('withTimeout names the step that hung, and waits while a download is busy', async () => {
  const { withTimeout } = await import('../../src/ai.js');
  assert.equal(await withTimeout(Promise.resolve(7), 50, 'x'), 7);
  await assert.rejects(withTimeout(new Promise(() => {}), 20, 'writing the summary'), (e) => e.name === 'TimeoutError' && e.step === 'writing the summary');
  let busy = 2;
  const startedAt = Date.now();
  await assert.rejects(withTimeout(new Promise(() => {}), 20, 'x', () => busy-- > 0));
  assert.ok(Date.now() - startedAt >= 55);
});

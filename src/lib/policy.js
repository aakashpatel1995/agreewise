// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Finding a privacy policy and preparing its text. Pure functions, no browser APIs.

// "Privacy" in the languages we are most likely to meet. Matched against link
// text and link addresses, lower-cased.
const PRIVACY_WORDS = [
  'privacy', 'datenschutz', 'confidentialit', 'privacidad', 'privacidade', 'riservatezza', 'prywatno',
  'integritet', 'personvern', 'tietosuoja', 'privatliv', 'soukrom', 'adatvéd', 'adatved', 'gizlilik',
  'конфиденциальн', 'приватн', 'プライバシー', '個人情報', '隐私', '隱私', '개인정보', 'خصوصية', 'गोपनीयता', 'פרטיות',
  'data-protection', 'data protection', 'protection des données', 'protección de datos',
];
const COOKIE_WORDS = ['cookie'];

const has = (text, words) => words.some((w) => text.includes(w));

// Other legal pages worth explaining when you are looking at one.
const LEGAL_WORDS = ['terms', 'conditions', 'licence', 'license', 'legal', 'tos', 'eula', 'agb', 'nutzungsbedingungen', 'cgu', 'cookie'];

/** Does this page itself look like a privacy policy, terms or licence? */
export function looksLikePolicy(url, title = '') {
  let path = '';
  try {
    path = decodeURIComponent(new URL(url).pathname).toLowerCase();
  } catch {}
  const words = path.split(/[^a-z0-9\u00c0-\uffff]+/);
  return has(path, PRIVACY_WORDS) || has(title.toLowerCase(), PRIVACY_WORDS) || LEGAL_WORDS.some((w) => words.includes(w));
}

/**
 * @param links    [{ href, text }] from the page
 * @param pageUrl  the page's address
 * @returns the best candidates first: [{ url, sameOrigin }]
 */
export function findPolicyLinks(links, pageUrl) {
  const origin = new URL(pageUrl).origin;
  const best = new Map();
  for (const { href, text = '' } of links) {
    let url;
    try {
      url = new URL(href, pageUrl);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol)) continue;
    url.hash = '';
    const label = text.toLowerCase();
    const address = decodeURIComponent(url.pathname + url.search).toLowerCase();
    let score = 0;
    if (has(label, PRIVACY_WORDS)) score += 4;
    if (has(address, PRIVACY_WORDS)) score += 3;
    if (!score && (has(label, COOKIE_WORDS) || has(address, COOKIE_WORDS))) score = 1;
    if (!score) continue;
    const sameOrigin = url.origin === origin;
    if (sameOrigin) score += 1; // we can read same-site pages without extra permission
    if (score > (best.get(url.href)?.score ?? 0)) best.set(url.href, { url: url.href, sameOrigin, score });
  }
  return [...best.values()].sort((a, b) => b.score - a.score).map(({ url, sameOrigin }) => ({ url, sameOrigin }));
}

/**
 * @param blocks  [{ tag: 'h2' | 'p' | ..., text }] in page order
 * @returns [{ title, text }], one per heading
 */
export function splitSections(blocks, fallbackTitle = 'Privacy policy') {
  const sections = [];
  let current = { title: fallbackTitle, parts: [] };
  for (const { tag, text } of blocks) {
    if (/^h[1-4]$/.test(tag)) {
      sections.push(current);
      current = { title: text, parts: [] };
    } else {
      current.parts.push(text);
    }
  }
  sections.push(current);
  return sections
    .map(({ title, parts }) => ({ title, text: parts.join('\n') }))
    .filter((section) => section.text.length >= 40);
}

/** Split text into pieces of at most `max` characters, breaking between paragraphs, then sentences. */
export function chunkText(text, max = 3000) {
  const pieces = [];
  for (const paragraph of text.split(/\n+/)) {
    if (paragraph.length <= max) pieces.push(paragraph);
    else pieces.push(...(paragraph.match(/[^.!?。]+[.!?。]*\s*/g) ?? [paragraph]).flatMap((s) => s.match(new RegExp(`[\\s\\S]{1,${max}}`, 'g'))));
  }
  const chunks = [];
  let current = '';
  for (const piece of pieces) {
    if (current && current.length + piece.length + 1 > max) {
      chunks.push(current);
      current = '';
    }
    current += (current ? '\n' : '') + piece;
  }
  if (current.trim()) chunks.push(current);
  return chunks;
}

const normalise = (s) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

/**
 * Is `quote` really in `text`? Used to throw away anything the AI model
 * claims a policy says but cannot point to.
 */
export function verifyQuote(quote, text) {
  const q = normalise(quote ?? '').replace(/^["'…. ]+|["'…. ]+$/g, '');
  return q.length >= 12 && normalise(text).includes(q);
}

// The questions we answer about every policy.
export const TOPICS = {
  collected: 'What they collect about you',
  purpose: 'Why they collect it',
  shared: 'Who they share it with',
  sold: 'Whether they sell it',
  retention: 'How long they keep it',
  rights: 'Your rights',
  optout: 'How to opt out or delete your data',
};

/**
 * Keep only findings that have a known topic and a quote found in the policy;
 * drop repeats; at most `perTopic` per topic.
 * @returns { [topic]: [{ answer, quote }] }
 */
export function checkFindings(findings, text, perTopic = 3) {
  const out = {};
  const seen = new Set();
  for (const f of findings ?? []) {
    if (!Object.hasOwn(TOPICS, f?.topic) || !f.answer || !verifyQuote(f.quote, text)) continue;
    const key = `${f.topic}:${normalise(f.quote)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    (out[f.topic] ??= []).length < perTopic && out[f.topic].push({ answer: String(f.answer).trim(), quote: String(f.quote).trim() });
  }
  return out;
}

/** Summarizer "key-points" output is one point per line starting with "-" or "*". */
export function parseKeyPoints(text) {
  return (text ?? '').split('\n').map((line) => line.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean);
}

// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Everything that uses Chrome's built-in, on-device AI lives in this file.
// Nothing here talks to a server: the models run on the user's computer.
//
//   Summarizer        short summaries            (Gemini Nano)
//   LanguageModel     questions with JSON output (Gemini Nano, "Prompt API")
//   Translator        translation, 39 languages  (small per-language models)
//   LanguageDetector  which language is this?
//
// Docs: https://developer.chrome.com/docs/ai/built-in-apis
// These APIs only exist in pages (not service workers), so the panel calls them.

import { checkFindings, chunkText, parseKeyPoints, TOPICS } from './lib/policy.js';
import { GLANCE_SCHEMA, normaliseGlance } from './lib/glance.js';

const CHUNK = 3000; // characters per piece, as Chrome's summarisation guide suggests
const MAX_QUESTION_CHUNKS = 8; // question-answering is slow; read at most ~24,000 characters

const api = (name) => globalThis[name];
const TEXT_EN = { expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] };

/** For each API: 'missing' | 'unavailable' | 'downloadable' | 'downloading' | 'available'. */
export async function aiStatus() {
  const check = async (name, options) => {
    if (!api(name)) return 'missing';
    try {
      return await api(name).availability(options);
    } catch {
      return 'unavailable';
    }
  };
  return {
    summarizer: await check('Summarizer', { type: 'key-points', format: 'plain-text', length: 'medium', expectedInputLanguages: ['en'], outputLanguage: 'en' }),
    prompt: await check('LanguageModel', TEXT_EN),
    translator: api('Translator') ? 'available' : 'missing', // per language pair; checked when used
    detector: await check('LanguageDetector'),
  };
}

export const usable = (state) => state === 'available' || state === 'downloadable' || state === 'downloading';

// Passed to create(): reports model download progress (0 to 1).
const monitor = (onDownload) => (m) => m.addEventListener('downloadprogress', (e) => onDownload?.(e.loaded));

/** Reject with a named error if `promise` takes longer than `ms`. `stillBusy()` true postpones it (a download in progress). */
export function withTimeout(promise, ms, step, stillBusy = () => false) {
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (stillBusy()) return void (timer = setTimeout(tick, ms));
      const error = new Error(`Timed out: ${step}`);
      error.name = 'TimeoutError';
      error.step = step;
      reject(error);
    };
    let timer = setTimeout(tick, ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

const SUMMARY_BASE = { format: 'plain-text', expectedInputLanguages: ['en'], outputLanguage: 'en', sharedContext: 'This is a website privacy policy or legal text. Explain it for an ordinary reader.' };

/**
 * Start the models. Call this directly inside the click handler, before any
 * waiting: Chrome only allows a model download to begin while it still
 * counts the click as "just happened".
 * @returns { points, session } promises to pass to summarise() and answerQuestions()
 */
export function startModels(onDownload) {
  let lastProgress = 0;
  const watch = (fraction) => {
    lastProgress = Date.now();
    onDownload?.(fraction);
  };
  const downloading = () => Date.now() - lastProgress < 30_000;
  const guard = (promise, step) => {
    const guarded = withTimeout(promise, 90_000, step, downloading);
    guarded.catch(() => {}); // reported where it is awaited
    return guarded;
  };
  return {
    points: guard(api('Summarizer').create({ ...SUMMARY_BASE, type: 'key-points', length: 'medium', monitor: monitor(watch) }), 'starting the summary model'),
    session: api('LanguageModel')
      ? guard(api('LanguageModel').create({ ...TEXT_EN, initialPrompts: [{ role: 'system', content: SYSTEM_PROMPT }], monitor: monitor(watch) }), 'starting the question model')
      : null,
  };
}

/** Best guess at the language of some text, e.g. "en". Falls back to `hint`. */
export async function detectLanguage(text, hint = '') {
  try {
    const detector = await api('LanguageDetector').create();
    const [top] = await detector.detect(text.slice(0, 2000));
    if (top?.detectedLanguage && top.detectedLanguage !== 'und' && top.confidence > 0.5) return top.detectedLanguage;
  } catch {}
  return hint.split('-')[0].toLowerCase() || 'en';
}

const translators = new Map();
/** A translator for one language pair, created once and reused. Throws if the pair is unsupported. */
async function translatorFor(from, to, onDownload) {
  const key = `${from}>${to}`;
  if (!translators.has(key)) {
    translators.set(key, api('Translator').create({ sourceLanguage: from, targetLanguage: to, monitor: monitor(onDownload) }));
    translators.get(key).catch(() => translators.delete(key));
  }
  return translators.get(key);
}

export async function translate(text, from, to, onDownload) {
  if (from === to || !text.trim()) return text;
  const translator = await translatorFor(from, to, onDownload);
  const out = [];
  for (const piece of chunkText(text, 1500)) out.push(await translator.translate(piece));
  return out.join('\n');
}

/**
 * Summarise English text into key points. Returns { points: [strings], digest }. Long text is summarised
 * piece by piece, then the pieces' summaries are summarised ("summary of summaries").
 */
export async function summarise(text, { onProgress, onDownload, models } = {}) {
  const base = SUMMARY_BASE;
  const pointsMaker = await (models?.points ?? api('Summarizer').create({ ...base, type: 'key-points', length: 'medium', monitor: monitor(onDownload) }));
  try {
    let current = text;
    let partsMaker;
    while (current.length > CHUNK * 1.3) {
      partsMaker ??= await api('Summarizer').create({ ...base, type: 'tldr', length: 'long' });
      const chunks = chunkText(current, CHUNK);
      const parts = [];
      for (const [i, chunk] of chunks.entries()) {
        onProgress?.(`Reading part ${i + 1} of ${chunks.length}`);
        parts.push(await withTimeout(partsMaker.summarize(chunk), 180_000, `reading part ${i + 1}`));
      }
      const joined = parts.join('\n');
      if (joined.length >= current.length) break; // not getting shorter; stop rather than loop
      current = joined;
    }
    partsMaker?.destroy?.();
    onProgress?.('Writing the summary');
    let points = [];
    try {
      points = parseKeyPoints(await withTimeout(pointsMaker.summarize(current.slice(0, CHUNK * 2)), 180_000, 'writing the summary'));
    } catch {
      // Too long for one pass on this device: fall through to the shorter text below.
    }
    // Never come back empty-handed: if the model gave no list, use the part summaries as they are.
    if (!points.length) points = current.split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 8);
    // `digest` is the shortened text the points were written from; the tiles are answered from it.
    return { points, digest: current.slice(0, CHUNK * 2) };
  } finally {
    if (!models?.points) pointsMaker.destroy?.(); // shared models are kept for the next text in the queue
  }
}

/** One short paragraph explaining one section of the policy. */
export async function explainSection(text) {
  const maker = await api('Summarizer').create({
    type: 'tldr', length: 'medium', format: 'plain-text', expectedInputLanguages: ['en'], outputLanguage: 'en',
    sharedContext: 'This is one section of a website privacy policy. Say plainly what it means for the reader.',
  });
  try {
    return (await maker.summarize(text.slice(0, CHUNK * 2))).trim();
  } finally {
    maker.destroy?.();
  }
}

// The model must answer in this shape, and every answer must carry a quote.
const FINDINGS_SCHEMA = {
  type: 'object',
  required: ['findings'],
  additionalProperties: false,
  properties: {
    findings: {
      type: 'array',
      maxItems: 6,
      items: {
        type: 'object',
        required: ['topic', 'answer', 'quote'],
        additionalProperties: false,
        properties: { topic: { type: 'string', enum: Object.keys(TOPICS) }, answer: { type: 'string' }, quote: { type: 'string' } },
      },
    },
  },
};

const SYSTEM_PROMPT = `You read excerpts of website privacy policies and report what they say, for ordinary readers.
For the excerpt you are given, list findings. Each finding has:
- "topic": one of ${Object.entries(TOPICS).map(([id, label]) => `"${id}" (${label})`).join(', ')}
- "answer": one short plain sentence saying what the policy states. No legal jargon.
- "quote": a sentence copied EXACTLY, word for word, from the excerpt that proves the answer.
Only report what the excerpt actually says. If it says nothing relevant, return an empty list.`;

/**
 * The yes/no tiles: one short question round over the summary, so it is quick.
 * @returns { verdicts: { ads, shared, sold, deletable }, retention }
 */
export async function glance(digest, { models } = {}) {
  const session = await (models?.session ?? api('LanguageModel').create({ ...TEXT_EN, initialPrompts: [{ role: 'system', content: SYSTEM_PROMPT }] }));
  const turn = await session.clone();
  try {
    const reply = await withTimeout(
      turn.prompt(
        `From this summary of a privacy policy, answer each question with "yes", "no" or "not_stated". Answer "not_stated" unless the summary clearly says so.
- ads: is personal data used for advertising or marketing?
- shared: is personal data shared with other companies or partners?
- sold: is personal data sold?
- deletable: can the user ask for their data to be deleted?
- retention: how long is data kept, in at most five words (for example "2 years"), or "not_stated".

Summary:
${digest}`,
        { responseConstraint: GLANCE_SCHEMA },
      ),
      120_000,
      'filling in the overview',
    );
    return normaliseGlance(JSON.parse(reply));
  } finally {
    turn.destroy?.();
    if (!models?.session) session.destroy?.();
  }
}

/**
 * Ask the on-device model what the policy says about each topic.
 * Answers whose quote is not really in the policy are thrown away.
 * @returns { [topic]: [{ answer, quote }] }
 */
export async function answerQuestions(text, { onProgress, onDownload, onFindings, models } = {}) {
  const session = await (models?.session ?? api('LanguageModel').create({ ...TEXT_EN, initialPrompts: [{ role: 'system', content: SYSTEM_PROMPT }], monitor: monitor(onDownload) }));
  const findings = [];
  let failed = 0;
  let skipped = 0;
  let lastError = null;
  try {
    const chunks = chunkText(text, CHUNK).slice(0, MAX_QUESTION_CHUNKS);
    for (const [i, chunk] of chunks.entries()) {
      onProgress?.(`Checking the details, part ${i + 1} of ${chunks.length}`);
      const turn = await session.clone(); // each excerpt starts fresh, so the context never fills up
      try {
        const reply = await withTimeout(turn.prompt(`Excerpt:\n${chunk}`, { responseConstraint: FINDINGS_SCHEMA }), 120_000, 'checking the details');
        findings.push(...(JSON.parse(reply).findings ?? []));
        onFindings?.(checkFindings(findings, text));
      } catch (error) {
        // A piece the model could not handle is skipped, not fatal.
        failed += 1;
        lastError = error;
      } finally {
        turn.destroy?.();
      }
    }
    // If no piece could be handled at all, that is a failure to report, not "nothing found".
    if (failed === chunks.length && lastError) throw lastError;
    skipped = failed;
  } finally {
    if (!models?.session) session.destroy?.();
  }
  const checked = checkFindings(findings, text);
  // Not enumerable, so it is not saved or drawn as a topic.
  Object.defineProperty(checked, 'skipped', { value: skipped, enumerable: false });
  return checked;
}

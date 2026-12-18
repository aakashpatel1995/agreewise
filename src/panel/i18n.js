// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Shows the panel in the user's language by translating its English text on
// the device with Chrome's Translator. Translations are remembered in
// chrome.storage.local so each sentence is translated only once.

import { translate } from '../ai.js';

// The languages Chrome's on-device Translator supports today.
export const LANGUAGES = {
  en: 'English', ar: 'العربية', bg: 'Български', bn: 'বাংলা', cs: 'Čeština', da: 'Dansk', de: 'Deutsch', el: 'Ελληνικά',
  es: 'Español', fi: 'Suomi', fr: 'Français', he: 'עברית', hi: 'हिन्दी', hr: 'Hrvatski', hu: 'Magyar', id: 'Bahasa Indonesia',
  it: 'Italiano', ja: '日本語', kn: 'ಕನ್ನಡ', ko: '한국어', lt: 'Lietuvių', mr: 'मराठी', nl: 'Nederlands', no: 'Norsk', pl: 'Polski',
  pt: 'Português', ro: 'Română', ru: 'Русский', sk: 'Slovenčina', sl: 'Slovenščina', sv: 'Svenska', ta: 'தமிழ்', te: 'తెలుగు',
  th: 'ไทย', tr: 'Türkçe', uk: 'Українська', vi: 'Tiếng Việt', zh: '中文 (简体)', 'zh-Hant': '中文 (繁體)',
};
const RTL = new Set(['ar', 'he']);

let lang = 'en';
let memory = {}; // English text -> translated text, for the current language
let saveTimer;

export const currentLanguage = () => lang;

/** The browser's language if we support it, otherwise English. */
export function defaultLanguage() {
  const ui = chrome.i18n.getUILanguage();
  if (ui === 'zh-TW' || ui === 'zh-HK') return 'zh-Hant';
  const short = ui.split('-')[0];
  return Object.hasOwn(LANGUAGES, short) ? short : 'en';
}

export async function setLanguage(code) {
  lang = Object.hasOwn(LANGUAGES, code) ? code : 'en';
  const key = `tr:${lang}`;
  memory = lang === 'en' ? {} : ((await chrome.storage.local.get(key))[key] ?? {});
  document.documentElement.lang = lang;
  document.documentElement.dir = RTL.has(lang) ? 'rtl' : 'ltr';
}

/** Translate one English string into the current language. Returns English if that fails. */
export async function tr(english) {
  if (lang === 'en' || !english.trim()) return english;
  if (memory[english]) return memory[english];
  try {
    memory[english] = await translate(english, 'en', lang);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => chrome.storage.local.set({ [`tr:${lang}`]: memory }), 500);
    return memory[english];
  } catch {
    return english;
  }
}

/**
 * Translate every element marked data-t. The rest of the panel always writes
 * English; this remembers that English text on the element and swaps in the
 * translation, so it is safe to call after every change.
 */
export async function localise(root = document) {
  for (const node of root.querySelectorAll('[data-t]')) {
    // If the text is not what we last put there, the panel wrote new English.
    if (node.textContent !== node.dataset.shown) node.dataset.en = node.textContent;
    const shown = await tr(node.dataset.en ?? '');
    if (node.dataset.en === undefined || !node.isConnected) continue;
    node.textContent = shown;
    node.dataset.shown = shown;
  }
}

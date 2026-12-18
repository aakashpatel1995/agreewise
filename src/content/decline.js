// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Content script: finds the site's cookie banner and, when asked, declines it.
// All the banner knowledge comes from DuckDuckGo's autoconsent library.
// This file is bundled into build/decline.js by scripts/build.mjs.
import AutoConsent from '@duckduckgo/autoconsent';

// The panel may inject this more than once into the same page; run only once.
// A copy left over from before an update is cut off from the extension and no
// longer counts, so a fresh copy may start beside it.
if (!globalThis.__agreewiseDecline?.()) {
  globalThis.__agreewiseDecline = () => Boolean(chrome.runtime?.id);

  // After the extension is reloaded or updated, pages that are already open
  // still hold this old script, cut off from the extension. Sending from it
  // then throws "Extension context invalidated", so check first and stay quiet.
  const connected = () => Boolean(chrome.runtime?.id);
  const send = (message) => {
    if (!connected()) return Promise.resolve();
    try {
      return chrome.runtime.sendMessage(message).catch(() => {});
    } catch {
      return Promise.resolve();
    }
  };

  // With no config passed, autoconsent asks the service worker for its
  // settings and rules ("init"), then reports what it finds.
  const consent = new AutoConsent(send);

  const FOR_AUTOCONSENT = new Set(['initResp', 'evalResp', 'optOut', 'selfTest']);
  chrome.runtime.onMessage.addListener((message) => {
    if (!FOR_AUTOCONSENT.has(message?.type)) return;
    try {
      // May return a promise; a failure inside a banner rule must not surface as a page error.
      Promise.resolve(consent.receiveMessageCallback(message)).catch(() => {});
    } catch {}
  });
}

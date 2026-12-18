// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Content script: finds the site's cookie banner and, when asked, declines it.
// All the banner knowledge comes from DuckDuckGo's autoconsent library.
// This file is bundled into build/decline.js by scripts/build.mjs.
import AutoConsent from '@duckduckgo/autoconsent';

// The panel may inject this more than once into the same page; run only once.
if (!globalThis.__agreewiseDecline) {
  globalThis.__agreewiseDecline = true;

  // With no config passed, autoconsent asks the service worker for its
  // settings and rules ("init"), then reports what it finds.
  const consent = new AutoConsent((message) => chrome.runtime.sendMessage(message).catch(() => {}));

  const FOR_AUTOCONSENT = new Set(['initResp', 'evalResp', 'optOut', 'selfTest']);
  chrome.runtime.onMessage.addListener((message) => {
    if (FOR_AUTOCONSENT.has(message?.type)) consent.receiveMessageCallback(message);
  });
}

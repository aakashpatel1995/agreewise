// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Service worker.
//
// 1. Clicking the toolbar icon gives the extension temporary access to that
//    one tab (Chrome's "activeTab" permission) and opens the side panel,
//    which does the explaining (src/panel/panel.js).
// 2. It is the go-between for the banner-declining content script
//    (src/content/decline.js): it hands over the rules, runs the few snippets
//    that must execute in the page's own world, and records what was found in
//    chrome.storage.session under "banner:<tabId>" for the panel to show.

import { filterCompactRules, evalSnippets } from '../build/autoconsent-bg.js';

chrome.action.onClicked.addListener((tab) => {
  // Must be called straight away: opening a panel is only allowed while
  // Chrome still considers the click "in progress".
  chrome.sidePanel.open({ windowId: tab.windowId });
  // If the panel was already open, tell it to look at this tab again.
  chrome.runtime.sendMessage({ type: 'analyse', tabId: tab.id }).catch(() => {});
});

const AUTOCONSENT_CONFIG = {
  enabled: true,
  autoAction: null, // never act by itself: wait for the user's click
  disabledCmps: [],
  enablePrehide: false, // do not hide the banner before the user has decided
  enableCosmeticRules: true,
  enableGeneratedRules: true,
  detectRetries: 20,
  isMainWorld: false,
  prehideTimeout: 2000,
  enableHeuristicDetection: false,
  enablePopupMutationObserver: false,
  visualTest: false,
  logs: { lifecycle: false, rulesteps: false, detectionsteps: false, evals: false, errors: false, messages: false, waits: false },
  performanceLoggingEnabled: false,
  heuristicPopupSearchTimeout: 100,
  enableHeuristicHitTest: false,
  heuristicMode: 'off',
};

let rulesPromise;
const loadRules = () => (rulesPromise ??= fetch(chrome.runtime.getURL('build/rules.json')).then((r) => r.json()));

export const bannerKey = (tabId) => `banner:${tabId}`;

// Updates are applied one after another so two messages cannot overwrite each other.
let queue = Promise.resolve();
function updateBanner(tabId, change) {
  queue = queue.catch(() => {}).then(async () => {
    const key = bannerKey(tabId);
    const { [key]: current = {} } = await chrome.storage.session.get(key);
    await chrome.storage.session.set({ [key]: change === null ? { lifecycle: 'started' } : { ...current, ...change } });
  });
  return queue;
}

// ---- Optional: decline on every site without being asked each time ----
// Off by default. Turning it on in the panel asks Chrome for access to all
// sites; turning it off gives that access back.

const AUTO_SCRIPT_ID = 'agreewise-auto-decline';

async function applyAutoDecline() {
  const { autoDecline } = await chrome.storage.local.get('autoDecline');
  const allowed = await chrome.permissions.contains({ origins: ['<all_urls>'] });
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [AUTO_SCRIPT_ID] });
  if (registered.length) await chrome.scripting.unregisterContentScripts({ ids: [AUTO_SCRIPT_ID] });
  if (autoDecline && allowed) {
    await chrome.scripting.registerContentScripts([
      { id: AUTO_SCRIPT_ID, matches: ['http://*/*', 'https://*/*'], js: ['build/decline.js'], runAt: 'document_start', allFrames: true },
    ]);
  }
  return Boolean(autoDecline && allowed);
}

chrome.runtime.onInstalled.addListener(applyAutoDecline);
chrome.runtime.onStartup.addListener(applyAutoDecline);
// If the user removes the permission in Chrome's own settings, stop.
chrome.permissions.onRemoved.addListener(applyAutoDecline);

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const tabId = sender.tab?.id;
  if (tabId === undefined) {
    // From the panel, not from a page.
    if (msg?.type === 'reachBanner') {
      // The user just allowed us into the banner's frame: look again, and decline as soon as it is found.
      updateBanner(msg.tabId, { lifecycle: 'started', popup: false, result: undefined, clicked: false, verified: undefined, wantDecline: true }).then(() => sendResponse({ ok: true }));
      return true;
    }
    if (msg?.type === 'applyAutoDecline') {
      applyAutoDecline().then((on) => sendResponse({ on }), () => sendResponse({ on: false }));
      return true; // the answer comes later
    }
    return;
  }
  const frameId = sender.frameId;
  const reply = (message) => chrome.tabs.sendMessage(tabId, message, { frameId }).catch(() => {});

  switch (msg?.type) {
    case 'init':
      if (frameId === 0) updateBanner(tabId, null); // a new page: forget the last one
      Promise.all([loadRules(), chrome.storage.local.get('autoDecline'), chrome.permissions.contains({ origins: ['<all_urls>'] })]).then(([rules, { autoDecline }, allowed]) =>
        reply({
          type: 'initResp',
          config: { ...AUTOCONSENT_CONFIG, autoAction: autoDecline && allowed ? 'optOut' : null },
          rules: { autoconsent: [], compact: filterCompactRules(rules, { url: sender.url, mainFrame: frameId === 0 }) },
        }),
      );
      break;
    case 'eval':
      // Only snippets that ship inside the extension can run; never code from a message.
      if (!Object.hasOwn(evalSnippets, msg.snippetId)) {
        reply({ type: 'evalResp', id: msg.id, result: false });
        break;
      }
      chrome.scripting
        .executeScript({ target: { tabId, frameIds: [frameId] }, world: 'MAIN', func: evalSnippets[msg.snippetId] })
        .then(([r]) => reply({ type: 'evalResp', id: msg.id, result: r?.result }))
        .catch(() => reply({ type: 'evalResp', id: msg.id, result: false }));
      break;
    case 'cmpDetected':
      updateBanner(tabId, { cmp: msg.cmp, lifecycle: 'cmpDetected' });
      break;
    case 'popupFound':
      chrome.storage.session.get(bannerKey(tabId)).then(({ [bannerKey(tabId)]: state = {} }) => {
        // A banner inside a frame is the real one; the top page may only hold its wrapper.
        const useFrame = frameId !== 0 || !state.frameId;
        updateBanner(tabId, { popup: true, lifecycle: 'openPopupDetected', ...(useFrame ? { cmp: msg.cmp, frameId } : {}), ...(frameId !== 0 ? { wantDecline: false } : {}) });
        if (state.wantDecline && frameId !== 0) reply({ type: 'optOut' });
      });
      break;
    case 'optOutResult':
      chrome.storage.session.get(bannerKey(tabId)).then(({ [bannerKey(tabId)]: state = {} }) => {
        // One success is enough; a later failure elsewhere on the page does not undo it.
        updateBanner(tabId, { result: state.result === true || msg.result, ...(msg.result && msg.scheduleSelfTest ? { selfTest: frameId } : {}) });
      });
      break;
    case 'autoconsentDone':
      chrome.storage.session.get(bannerKey(tabId)).then(({ [bannerKey(tabId)]: state = {} }) => {
        // "clicked" = a real button was pressed. Without it the banner was only hidden.
        const clicked = state.clicked || (msg.totalClicks > 0 && !msg.isCosmetic);
        return updateBanner(tabId, { clicked, lifecycle: 'done' });
      }).then(async () => {
        const { [bannerKey(tabId)]: state } = await chrome.storage.session.get(bannerKey(tabId));
        if (typeof state?.selfTest === 'number') chrome.tabs.sendMessage(tabId, { type: 'selfTest' }, { frameId: state.selfTest }).catch(() => {});
      });
      break;
    case 'selfTestResult':
      updateBanner(tabId, { verified: msg.result });
      break;
    case 'report':
      // Periodic status; we use it to learn "looked everywhere, found nothing".
      if (msg.mainFrame && msg.state?.lifecycle === 'nothingDetected') updateBanner(tabId, { lifecycle: 'nothingDetected' });
      if (msg.mainFrame && msg.state?.lifecycle === 'runningOptOut') updateBanner(tabId, { lifecycle: 'runningOptOut' });
      break;
  }
});

chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove(bannerKey(tabId)));

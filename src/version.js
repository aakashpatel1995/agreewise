// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Shows which version is installed, and whether a newer one is waiting.
//
// The check is Chrome's own: chrome.runtime.requestUpdateCheck() asks the
// store this extension was installed from. Agreewise contacts no server itself.
// Installed from the store, Chrome also updates extensions by itself within
// a few hours; this only lets the user see it and apply it sooner.

const CHECK_EVERY_MS = 12 * 60 * 60 * 1000;

/** Is version `a` newer than `b`? Versions are dotted numbers, e.g. "1.4.0". */
export function isNewer(a, b) {
  const x = String(a).split('.').map(Number);
  const y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}

/**
 * Fill `versionEl` with "v1.2.3". If a newer version is available, show
 * `updateEl` (a button) which applies it when clicked.
 */
export async function showVersion(versionEl, updateEl) {
  const current = chrome.runtime.getManifest().version;
  versionEl.textContent = `v${current}`;

  let { updateReady, updateCheckedAt = 0 } = await chrome.storage.local.get(['updateReady', 'updateCheckedAt']);
  if (Date.now() - updateCheckedAt > CHECK_EVERY_MS) {
    await chrome.storage.local.set({ updateCheckedAt: Date.now() });
    try {
      const result = await chrome.runtime.requestUpdateCheck();
      if (result?.status === 'update_available') {
        updateReady = result.version;
        await chrome.storage.local.set({ updateReady });
      }
    } catch {
      // Not installed from a store, or Chrome is limiting checks: nothing to show.
    }
  }

  if (updateReady && isNewer(updateReady, current)) {
    updateEl.hidden = false;
    updateEl.textContent = `Update to v${updateReady}`;
    updateEl.title = 'A newer version has been downloaded. Click to start using it.';
    updateEl.addEventListener('click', () => chrome.runtime.reload());
  } else {
    updateEl.hidden = true;
    if (updateReady) chrome.storage.local.remove('updateReady'); // already on it
  }
}

const ISSUES = 'https://github.com/aakashpatel1995/agreewise/issues/new';

/** Point the "report a bug" and "suggest a feature" links at the project's public issue forms. Only the version is filled in. */
export function showFeedbackLinks(bugEl, featureEl) {
  const version = chrome.runtime.getManifest().version;
  if (bugEl) bugEl.href = `${ISSUES}?template=bug_report.yml&version=${encodeURIComponent(version)}`;
  if (featureEl) featureEl.href = `${ISSUES}?template=feature_request.yml`;
}

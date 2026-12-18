// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Runs in the page's own JavaScript world (world: 'MAIN') to ask the site's
// consent framework what it is requesting. Passed to
// chrome.scripting.executeScript, so it must be one self-contained function.
export function readTcf() {
  if (typeof window.__tcfapi !== 'function') return { present: false };
  const withTimeout = (run, ms) =>
    new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), ms);
      try {
        run((value) => {
          clearTimeout(timer);
          resolve(value);
        });
      } catch {
        clearTimeout(timer);
        resolve(null);
      }
    });

  const tcData = withTimeout((done) => {
    window.__tcfapi('addEventListener', 2, (data, ok) => {
      if (!ok || !data) return done(null);
      // We only want one reading, so stop listening straight away.
      try { window.__tcfapi('removeEventListener', 2, () => {}, data.listenerId); } catch {}
      done(data);
    });
  }, 2000);
  // Optional command: the site's own copy of the list of companies.
  const vendorList = withTimeout((done) => {
    window.__tcfapi('getVendorList', 2, (list, ok) => done(ok ? list : null));
  }, 2000);

  return Promise.all([tcData, vendorList]).then(([data, list]) => ({
    present: true,
    eventStatus: data?.eventStatus ?? null,
    gdprApplies: data?.gdprApplies ?? null,
    purposeConsents: data?.purpose?.consents ?? {},
    purposeLegitimateInterests: data?.purpose?.legitimateInterests ?? {},
    specialFeatureOptins: data?.specialFeatureOptins ?? {},
    vendorConsents: data?.vendor?.consents ?? {},
    vendorCount: list?.vendors ? Object.keys(list.vendors).length : null,
  }));
}

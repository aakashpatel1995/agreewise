// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Turns the banner state the service worker records into words for the panel.

/** Rule names look like "com_onetrust" or "Complianz banner"; tidy them for display. */
export function productName(cmp) {
  if (!cmp) return '';
  if (cmp.startsWith('HEURISTIC')) return '';
  return cmp.replace(/^(com|auto)_/i, '').replace(/[_-]+/g, ' ').trim();
}

/**
 * @param state   { lifecycle, cmp, popup, result, clicked, verified, wantDecline } or undefined
 * @param gaveUp  true once we have waited long enough to say "none found"
 * @returns { text, canDecline, hiddenOnly? }
 */
export function describeBanner(state, { gaveUp = false } = {}) {
  const none = { text: 'No cookie banner that we recognise on this page.', canDecline: false };
  if (!state || !state.lifecycle) return gaveUp ? none : { text: 'Looking for a cookie banner…', canDecline: false };
  const name = productName(state.cmp);
  const from = name ? ` (made by ${name})` : '';

  if (state.wantDecline) {
    return gaveUp
      ? { text: 'We still could not reach the banner. Reload the page and use its own buttons.', canDecline: false }
      : { text: 'Looking inside the banner’s frame…', canDecline: false };
  }
  if (state.result === true) {
    // Hidden is not declined: say so, and let the panel offer to reach the banner.
    if (!state.clicked) return { text: `The banner${from} was hidden, but we could not press its “reject” button, so nothing has been declined yet.`, canDecline: false, hiddenOnly: true };
    return {
      text: state.verified
        ? `Declined${from}. We checked afterwards and the site recorded your refusal.`
        : `Declined${from}.`,
      canDecline: false,
    };
  }
  if (state.result === false) return { text: `We could not decline this banner${from}. Please use its own buttons.`, canDecline: false };
  if (state.lifecycle === 'runningOptOut') return { text: 'Declining…', canDecline: false };
  if (state.popup) return { text: `A cookie banner is showing${from}. We know how to decline it.`, canDecline: true };
  if (state.cmp) return { text: `This site uses a consent tool${from}, but no banner is showing right now.`, canDecline: false };
  // The finder keeps retrying for a long time; after a few seconds we stop saying "looking".
  if (state.lifecycle === 'nothingDetected' || gaveUp) return none;
  return { text: 'Looking for a cookie banner…', canDecline: false };
}

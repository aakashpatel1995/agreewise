// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Turns the raw answer of a site's consent framework (IAB TCF) into a summary.
import { PURPOSES, SPECIAL_FEATURES } from './purposes.js';

const trueIds = (map) => Object.entries(map ?? {}).filter(([, on]) => on).map(([id]) => Number(id));

/**
 * @param raw  what src/inject/tcf.js returned, or null
 * @returns null when the site has no framework, otherwise
 *   { answered, vendorCount, allowedVendors, purposes: [{id,label,explain,allowed,legitimateInterest}], specialFeatures: [...] }
 */
export function describeTcf(raw) {
  if (!raw?.present) return null;
  const consent = new Set(trueIds(raw.purposeConsents));
  const li = new Set(trueIds(raw.purposeLegitimateInterests));
  const features = new Set(trueIds(raw.specialFeatureOptins));

  return {
    // "useractioncomplete" = you just answered; "tcloaded" = an earlier answer was loaded.
    answered: raw.eventStatus === 'useractioncomplete' || raw.eventStatus === 'tcloaded',
    gdprApplies: raw.gdprApplies !== false,
    vendorCount: raw.vendorCount ?? null,
    allowedVendors: trueIds(raw.vendorConsents).length,
    purposes: Object.entries(PURPOSES).map(([id, info]) => ({
      id: Number(id),
      ...info,
      allowed: consent.has(Number(id)),
      legitimateInterest: li.has(Number(id)),
    })),
    specialFeatures: Object.entries(SPECIAL_FEATURES).map(([id, info]) => ({
      id: Number(id),
      ...info,
      allowed: features.has(Number(id)),
    })),
  };
}

/** One or two sentences for the top of the banner section. */
export function summariseTcf(tcf) {
  if (!tcf) return '';
  if (!tcf.gdprApplies) {
    return 'This site uses the standard consent system, but says European consent rules do not apply to your visit, so it does not ask you.';
  }
  const companies = tcf.vendorCount ? `${tcf.vendorCount} companies` : 'a list of partner companies';
  if (!tcf.answered) {
    return `This banner asks on behalf of ${companies}. "Accept all" would allow every purpose below.`;
  }
  const allowed = tcf.purposes.filter((p) => p.allowed).length;
  const li = tcf.purposes.filter((p) => !p.allowed && p.legitimateInterest).length;
  let text = `Your current answer allows ${allowed} of ${tcf.purposes.length} purposes`;
  text += tcf.vendorCount ? ` and ${tcf.allowedVendors} of ${tcf.vendorCount} companies.` : '.';
  if (li) text += ` ${li} more are switched on under "legitimate interest", which means without asking you. You can object to those in the banner's settings.`;
  return text;
}

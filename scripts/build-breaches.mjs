// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Downloads the public list of known data breaches from Have I Been Pwned
// (CC BY 4.0) and writes data/breaches.json, which ships inside the extension.
// The extension itself never contacts Have I Been Pwned: sites are compared
// with this bundled copy on the user's device.
// Run with: npm run build:data
import { writeFile } from 'node:fs/promises';

const SOURCE = 'https://haveibeenpwned.com/api/v3/breaches';
const response = await fetch(SOURCE, { headers: { 'user-agent': 'agreewise-build' } });
if (!response.ok) throw new Error(`Have I Been Pwned answered ${response.status}`);
const all = await response.json();
if (!Array.isArray(all) || all.length < 500) throw new Error(`unexpected breach list (${all?.length} entries)`);

// Keep breaches of a named website. Left out: entries without a site, made-up
// breaches, retired ones, and collections that are not a breach of one site
// (spam lists, malware and password-stealer logs).
const byDomain = {};
let kept = 0;
for (const b of all) {
  const domain = String(b.Domain || '').toLowerCase().replace(/^www\./, '');
  if (!domain || b.IsFabricated || b.IsRetired || b.IsSpamList || b.IsMalware || b.IsStealerLog) continue;
  (byDomain[domain] ??= []).push({
    title: b.Title,
    date: b.BreachDate, // YYYY-MM-DD
    accounts: b.PwnCount,
    data: b.DataClasses ?? [],
    ...(b.IsVerified ? {} : { unverified: true }),
  });
  kept += 1;
}
for (const list of Object.values(byDomain)) list.sort((a, b) => b.date.localeCompare(a.date));

const sorted = Object.fromEntries(Object.entries(byDomain).sort(([a], [b]) => a.localeCompare(b)));
// "updated" is the day the source list last changed, not the day this script ran,
// so running it again without upstream changes leaves the file exactly as it was.
const updated = all.map((b) => String(b.ModifiedDate > b.AddedDate ? b.ModifiedDate : b.AddedDate)).sort().at(-1).slice(0, 10);
const out = { source: 'Have I Been Pwned', licence: 'CC BY 4.0', updated, byDomain: sorted };
await writeFile(new URL('../data/breaches.json', import.meta.url), `${JSON.stringify(out)}\n`);
console.log(`data/breaches.json: ${kept} breaches on ${Object.keys(sorted).length} sites (of ${all.length} listed)`);

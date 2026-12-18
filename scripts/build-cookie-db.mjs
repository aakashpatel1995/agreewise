// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Downloads the Open Cookie Database (Apache-2.0) and compiles it into
// data/cookies.json, the lookup table the extension ships.
// Run with: npm run build:data
//
// Source: https://github.com/jkwakman/Open-Cookie-Database

import { writeFile } from 'node:fs/promises';

const SOURCE = 'https://raw.githubusercontent.com/jkwakman/Open-Cookie-Database/master/open-cookie-database.json';
const CATEGORIES = ['Functional', 'Security', 'Personalization', 'Analytics', 'Marketing'];

const response = await fetch(SOURCE);
if (!response.ok) throw new Error(`${SOURCE}: HTTP ${response.status}`);
const rows = Object.values(await response.json()).flat();

const exact = {};
const prefix = {};
for (const row of rows) {
  const name = row.cookie?.trim();
  if (!name) continue;
  // The database has a handful of "Necessary" rows; that is our "Functional".
  const category = CATEGORIES.indexOf(row.category === 'Necessary' ? 'Functional' : row.category);
  if (category < 0) continue;
  // [category index, company, description, retention]
  const entry = [category, row.dataController?.trim() ?? '', row.description?.trim() ?? '', row.retentionPeriod?.trim() ?? ''];
  // wildcardMatch "1" means the name is a prefix: "_ga_" covers "_ga_ABC123".
  const table = String(row.wildcardMatch) === '1' ? prefix : exact;
  table[name] ??= entry; // first entry wins when a name is listed twice
}

const out = { categories: CATEGORIES, exact, prefix };
await writeFile(new URL('../data/cookies.json', import.meta.url), JSON.stringify(out));
console.log(`cookies: ${Object.keys(exact).length} exact names, ${Object.keys(prefix).length} prefixes`);

// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Looks a cookie or storage-key name up in the compiled Open Cookie Database
// (data/cookies.json, built by scripts/build-cookie-db.mjs).

/**
 * @param db  the parsed data/cookies.json
 * @returns a function: name -> { category, company, description, retention } | null
 */
export function createMatcher(db) {
  // Longest prefix first, so "_gat_gtag_" wins over "_gat".
  const prefixes = Object.keys(db.prefix).sort((a, b) => b.length - a.length);
  const unpack = ([category, company, description, retention]) => ({
    category: db.categories[category],
    company,
    description,
    retention,
  });

  return (name) => {
    if (Object.hasOwn(db.exact, name)) return unpack(db.exact[name]);
    const prefix = prefixes.find((p) => name.startsWith(p));
    return prefix ? unpack(db.prefix[prefix]) : null;
  };
}

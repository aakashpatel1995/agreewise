// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Bundles the one third-party library the extension uses, DuckDuckGo's
// autoconsent (MPL-2.0), which knows how to decline cookie banners.
// Run with: npm run build
//
// Output goes to build/ (not committed):
//   build/decline.js         content script, injected into the page
//   build/autoconsent-bg.js  two helpers the service worker imports
//   build/rules.json         the banner rules, sent to the content script
import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const out = (name) => fileURLToPath(new URL(`build/${name}`, root));
await mkdir(new URL('build/', root), { recursive: true });

await build({
  entryPoints: [fileURLToPath(new URL('src/content/decline.js', root))],
  bundle: true,
  format: 'iife',
  target: 'chrome138',
  outfile: out('decline.js'),
});

await build({
  stdin: {
    contents: "export { filterCompactRules, evalSnippets } from '@duckduckgo/autoconsent';",
    resolveDir: fileURLToPath(root),
  },
  bundle: true,
  format: 'esm',
  target: 'chrome138',
  outfile: out('autoconsent-bg.js'),
});

const require = createRequire(import.meta.url);
await copyFile(require.resolve('@duckduckgo/autoconsent/rules/compact-rules.json'), out('rules.json'));
console.log('build/ written');
